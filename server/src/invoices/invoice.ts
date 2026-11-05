/**
 * Invoices: the bill a team sends a client — who it is from and who it is to, its number, the day it was issued
 * and the day it is due, the price lines with their totals, how to pay (bank details) and a note. The item keeps all
 * of it; each space numbers its invoices (INV-0001, INV-0002…) in invoice_numbers. The client reads it on its
 * published page. When the money arrives, a person (or an agent told so) marks it paid: the day, the amount and a
 * note are kept in invoice_payments (one per invoice), and its terms stop changing. A space can keep its invoices
 * listed in a sheet or a database, one row each (invoices/list.ts).
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import type { Actor } from '../auth.ts'
import { db, now } from '../db.ts'
import { emitSpace } from '../events.ts'
import { type Item, listItems, setItemData } from '../spaces.ts'

export type InvoiceLine = { id: string; item: string; description?: string; quantity: number; unit_price: number; unit?: string }
export type InvoiceParty = { company?: string; contact?: string; email?: string; address?: string }
export type InvoiceData = {
  number: string
  from: InvoiceParty
  client: InvoiceParty
  issued: string
  due: string
  lines: InvoiceLine[]
  currency: string
  discount_percent?: number
  tax_percent?: number
  /** How to pay, in Markdown: bank details, a payment link. */
  payment?: string
  /** A closing note, in Markdown: thanks, terms, a reference. */
  notes?: string
}
export type Totals = { subtotal: number; discount: number; tax: number; total: number }
export type Payment = { id: string; paid_on: string; amount: number; currency: string; note: string | null; marked_by: string | null; created_at: number }
export type InvoiceStatus = 'draft' | 'sent' | 'overdue' | 'paid'

export type LineInput = { item?: string; description?: string | null; quantity?: number; unit_price?: number; unit?: string | null }
export type PartyInput = { company?: string | null; contact?: string | null; email?: string | null; address?: string | null }
export type InvoiceChanges = {
  number?: string
  from?: PartyInput
  client?: PartyInput
  issued?: string
  due?: string
  currency?: string
  discount_percent?: number | null
  tax_percent?: number | null
  payment?: string | null
  notes?: string | null
  add_lines?: Array<LineInput & { after?: string }>
  change_lines?: Array<LineInput & { line: string }>
  remove_lines?: string[]
  order_lines?: string[]
}

const MAX_LINES = 200
const MAX_TEXT = 20_000
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const bad = (message: string) => new HTTPException(400, { message })
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const cents = (n: number) => Math.round(n * 100) / 100
/** Today in UTC, the day a due day is read against. */
export const today = () => new Date().toISOString().slice(0, 10)
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10)

function day(raw: string, what: string): string {
  const m = DAY.exec(raw.trim())
  const t = m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN
  if (!m || Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== raw.trim()) throw bad(`${what} is a day as YYYY-MM-DD ("2026-12-15"); "${raw}" is not one.`)
  return raw.trim()
}
function percent(v: number, what: string): number {
  if (!Number.isFinite(v) || v < 0 || v > 100) throw bad(`${what} is a percent from 0 to 100; ${v} is not.`)
  return cents(v)
}
function amount(v: number, what: string): number {
  if (!Number.isFinite(v) || v < 0) throw bad(`${what} is a number of 0 or more; ${v} is not.`)
  return v
}
function currencyOf(v: string): string {
  const c = v.trim().toUpperCase()
  if (!/^[A-Z]{3}$/.test(c)) throw bad(`currency is a three-letter code ("USD", "EUR", "GBP"); "${v}" is not one.`)
  try {
    new Intl.NumberFormat('en', { style: 'currency', currency: c })
  } catch {
    throw bad(`"${c}" is not a currency code.`)
  }
  return c
}

export function totals(d: Pick<InvoiceData, 'lines' | 'discount_percent' | 'tax_percent'>): Totals {
  const subtotal = cents(d.lines.reduce((s, l) => s + l.quantity * l.unit_price, 0))
  const discount = cents((subtotal * (d.discount_percent ?? 0)) / 100)
  const tax = cents(((subtotal - discount) * (d.tax_percent ?? 0)) / 100)
  return { subtotal, discount, tax, total: cents(subtotal - discount + tax) }
}

/** The invoice as kept, with every part in place. */
export function invoiceData(item: Item): InvoiceData {
  const d = item.data as Partial<InvoiceData>
  const issued = d.issued ?? new Date(item.created_at).toISOString().slice(0, 10)
  return {
    number: d.number ?? '',
    from: d.from ?? {},
    client: d.client ?? {},
    issued,
    due: d.due ?? addDays(issued, 30),
    lines: d.lines ?? [],
    currency: d.currency ?? 'USD',
    ...(d.discount_percent ? { discount_percent: d.discount_percent } : {}),
    ...(d.tax_percent ? { tax_percent: d.tax_percent } : {}),
    ...(d.payment ? { payment: d.payment } : {}),
    ...(d.notes ? { notes: d.notes } : {}),
  }
}

/** The space's next invoice number, INV-0001 first, kept per space. */
export function nextNumber(spaceId: string): string {
  const n = db.transaction(() => {
    const r = db.prepare('SELECT last FROM invoice_numbers WHERE space_id = ?').get(spaceId) as { last: number } | undefined
    const next = (r?.last ?? 0) + 1
    db.prepare('INSERT INTO invoice_numbers (space_id, last) VALUES (?, ?) ON CONFLICT(space_id) DO UPDATE SET last = excluded.last').run(spaceId, next)
    return next
  })()
  return `INV-${String(n).padStart(4, '0')}`
}

// ---- paid ----

export function paymentOf(itemId: string): Payment | null {
  return (db.prepare('SELECT id, paid_on, amount, currency, note, marked_by, created_at FROM invoice_payments WHERE item_id = ?').get(itemId) as Payment | undefined) ?? null
}

/** Whether it is on the web now (read here, not from publish.ts, which calls into invoices). */
export const isOnWeb = (itemId: string) => !!(db.prepare('SELECT published_at FROM items WHERE id = ?').get(itemId) as { published_at: number | null } | undefined)?.published_at

export function statusOf(item: Item): InvoiceStatus {
  if (paymentOf(item.id)) return 'paid'
  if (invoiceData(item).due < today()) return 'overdue'
  return isOnWeb(item.id) ? 'sent' : 'draft'
}

const actorName = (actor: Actor) => (actor.agent ? `${actor.agent} (agent)` : actor.user.name)

/** The money arrived: the day (today by default) and a note; its terms stop changing. */
export function markPaid(item: Item, actor: Actor, input: { paid_on?: string; note?: string }): Payment {
  if (paymentOf(item.id)) throw new HTTPException(409, { message: 'This invoice is marked paid already.' })
  const d = invoiceData(item)
  const sum = totals(d)
  if (!d.lines.length || sum.total <= 0) throw bad('Nothing to pay: the invoice has no price lines, or its total is 0.')
  const paidOn = input.paid_on?.trim() ? day(input.paid_on, 'paid_on') : today()
  db.prepare('INSERT INTO invoice_payments (id, item_id, paid_on, amount, currency, note, marked_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
    `pay_${nanoid(10)}`, item.id, paidOn, sum.total, d.currency, str(input.note, 300) || null, actorName(actor), now(),
  )
  emitSpace(item.space_id, { type: 'invoice', itemId: item.id })
  return paymentOf(item.id)!
}

/** Marked paid by mistake: it is unpaid again and can change. */
export function unmarkPaid(item: Item) {
  if (!paymentOf(item.id)) throw new HTTPException(409, { message: 'This invoice is not marked paid.' })
  db.prepare('DELETE FROM invoice_payments WHERE item_id = ?').run(item.id)
  emitSpace(item.space_id, { type: 'invoice', itemId: item.id })
}

// ---- making and changing it ----

const newLine = (l: LineInput, i: number): InvoiceLine => {
  const item = str(l.item, 200)
  if (!item) throw bad(`Price line ${i + 1} needs an item ("Team plan, 40 seats").`)
  const description = str(l.description, 1000)
  const unit = str(l.unit, 40)
  return { id: `ln_${nanoid(8)}`, item, ...(description ? { description } : {}), quantity: amount(l.quantity ?? 1, `quantity of "${item}"`), unit_price: amount(l.unit_price ?? 0, `unit_price of "${item}"`), ...(unit ? { unit } : {}) }
}
function findLine(list: InvoiceLine[], id: string): InvoiceLine {
  const x = list.find((e) => e.id === id)
  if (!x) throw bad(`No line ${id}; read_invoice lists the ids.`)
  return x
}

function party(base: InvoiceParty, input: PartyInput | undefined, what: string): InvoiceParty {
  const out = { ...base }
  if (!input) return out
  for (const k of ['company', 'contact', 'email', 'address'] as const) {
    if (input[k] === undefined) continue
    const v = str(input[k], k === 'address' ? 400 : 200)
    if (k === 'email' && v && !EMAIL.test(v)) throw bad(`${what} email "${v}" is not an email address.`)
    if (v) out[k] = v
    else delete out[k]
  }
  return out
}

function changed(d: InvoiceData, c: InvoiceChanges): InvoiceData {
  const out: InvoiceData = { ...d, from: { ...d.from }, client: { ...d.client }, lines: [...d.lines] }
  if (c.number !== undefined) {
    const v = str(c.number, 40)
    if (!v) throw bad('An invoice keeps a number ("INV-0007").')
    out.number = v
  }
  out.from = party(out.from, c.from, 'from')
  out.client = party(out.client, c.client, 'client')
  if (c.issued !== undefined) out.issued = day(c.issued, 'issued')
  if (c.due !== undefined) out.due = day(c.due, 'due')
  if (out.due < out.issued) throw bad(`due (${out.due}) is before issued (${out.issued}).`)
  if (c.currency !== undefined) out.currency = currencyOf(c.currency)
  if (c.discount_percent !== undefined) {
    if (c.discount_percent === null || c.discount_percent === 0) delete out.discount_percent
    else out.discount_percent = percent(c.discount_percent, 'discount_percent')
  }
  if (c.tax_percent !== undefined) {
    if (c.tax_percent === null || c.tax_percent === 0) delete out.tax_percent
    else out.tax_percent = percent(c.tax_percent, 'tax_percent')
  }
  for (const k of ['payment', 'notes'] as const) {
    if (c[k] === undefined) continue
    const v = str(c[k], MAX_TEXT)
    if (v) out[k] = v
    else delete out[k]
  }
  ;(c.add_lines ?? []).forEach((l, i) => {
    const add = newLine(l, i)
    if (!l.after) return void out.lines.push(add)
    out.lines.splice(out.lines.indexOf(findLine(out.lines, l.after)) + 1, 0, add)
  })
  for (const ch of c.change_lines ?? []) {
    const at = out.lines.indexOf(findLine(out.lines, ch.line))
    const next = { ...out.lines[at] }
    if (ch.item !== undefined) {
      next.item = str(ch.item, 200)
      if (!next.item) throw bad('A price line keeps its item.')
    }
    for (const k of ['description', 'unit'] as const) {
      if (ch[k] === undefined) continue
      const v = str(ch[k], k === 'unit' ? 40 : 1000)
      if (v) next[k] = v
      else delete next[k]
    }
    if (ch.quantity !== undefined) next.quantity = amount(ch.quantity, `quantity of "${next.item}"`)
    if (ch.unit_price !== undefined) next.unit_price = amount(ch.unit_price, `unit_price of "${next.item}"`)
    out.lines[at] = next
  }
  if (c.remove_lines?.length) {
    for (const id of c.remove_lines) findLine(out.lines, id)
    out.lines = out.lines.filter((l) => !c.remove_lines!.includes(l.id))
  }
  if (c.order_lines) {
    const ids = c.order_lines
    if (ids.length !== out.lines.length || new Set(ids).size !== ids.length || ids.some((id) => !out.lines.some((e) => e.id === id))) throw bad(`order_lines lists every line id once (${out.lines.length} of them).`)
    out.lines = ids.map((id) => out.lines.find((e) => e.id === id)!)
  }
  if (out.lines.length > MAX_LINES) throw bad(`An invoice has at most ${MAX_LINES} price lines.`)
  return out
}

/** The newest invoice in the space: a new one starts with its sender, currency and how to pay, typed once. */
function lastInvoice(spaceId: string, except: string): InvoiceData | null {
  const last = listItems(spaceId)
    .filter((i) => i.type === 'invoice' && i.id !== except)
    .sort((a, b) => b.created_at - a.created_at)[0]
  return last ? invoiceData(last) : null
}

/** A new invoice's data: its number, today, due in 30 days, the space's last sender and payment details, then `input`. */
export function newInvoice(item: Item, input: InvoiceChanges & { lines?: LineInput[] }): InvoiceData {
  const last = lastInvoice(item.space_id, item.id)
  const issued = today()
  const start: InvoiceData = {
    number: nextNumber(item.space_id),
    from: last?.from ?? {},
    client: {},
    issued,
    due: addDays(issued, 30),
    lines: [],
    currency: last?.currency ?? 'USD',
    ...(last?.payment ? { payment: last.payment } : {}),
  }
  return changed(start, { ...input, add_lines: input.lines ?? input.add_lines })
}

/** Changes an invoice; once marked paid, its terms stay as they were paid (the title still changes). */
export function updateInvoice(item: Item, c: InvoiceChanges): InvoiceData {
  const paid = paymentOf(item.id)
  if (paid && Object.keys(c).length) throw new HTTPException(409, { message: `This invoice was marked paid on ${paid.paid_on}, so it no longer changes. Undo Mark paid first if it was a mistake.` })
  const next = changed(invoiceData(item), c)
  setItemData(item.id, next as unknown as Record<string, unknown>)
  emitSpace(item.space_id, { type: 'invoice', itemId: item.id })
  return next
}

/** A copy for another space: its terms and payment details, with a new number there; never its payment. */
export function copyInvoice(data: Record<string, unknown>, spaceId: string): Record<string, unknown> {
  return { ...data, number: nextNumber(spaceId) }
}

export const invoiceItem = (item: Item) => {
  if (item.type !== 'invoice') throw new HTTPException(400, { message: `${item.id} is a ${item.type}, not an invoice.` })
  return item
}
