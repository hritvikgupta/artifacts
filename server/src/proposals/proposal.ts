/**
 * Proposals: a quote a team sends a client — who it is for, an opening note, sections (scope, timeline,
 * terms) in Markdown, a price table with its totals, and the day it is good until. The item keeps all of
 * it. The client accepts it on its published page, without an account: their name, title and email, and
 * the published version they accepted, are kept in proposal_acceptances (one per proposal). A proposal
 * can be linked to a deal — a record of a database in the same space — and accepting it sets that
 * record's field (its stage) to the value given ("Won"), so the CRM and its Kanban board move with it.
 * An accepted proposal's terms no longer change.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import type { Actor } from '../auth.ts'
import { applyOps, findField, findTable, primaryOf, recordsOf, tablesOf, valueText, type Field, type Table } from '../databases/database.ts'
import { db, now } from '../db.ts'
import { emitSpace } from '../events.ts'
import { getItem, type Item, listItems, requireItem, setItemData } from '../spaces.ts'

export type ProposalSection = { id: string; title: string; body: string }
export type ProposalLine = { id: string; item: string; description?: string; quantity: number; unit_price: number; unit?: string }
/** What accepting sets: a record of a database in the space, one of its fields (a stage), and the value it takes. */
export type ProposalDeal = { database: string; table: string; record: string; field: string; value: string }
export type ProposalClient = { company?: string; contact?: string; email?: string }
export type ProposalData = {
  client: ProposalClient
  intro?: string
  sections: ProposalSection[]
  lines: ProposalLine[]
  currency: string
  discount_percent?: number
  tax_percent?: number
  valid_until?: string
  deal?: ProposalDeal
}
export type Totals = { subtotal: number; discount: number; tax: number; total: number }
export type Acceptance = { id: string; name: string; title: string | null; email: string; total: number; currency: string; deal_note: string | null; accepted_at: number }

/** Changes as an agent or the page gives them; every part optional. */
export type SectionInput = { title?: string; body?: string }
export type LineInput = { item?: string; description?: string | null; quantity?: number; unit_price?: number; unit?: string | null }
export type DealInput = { database: string; table?: string; record: string; field?: string; value?: string }
export type ProposalChanges = {
  client?: { company?: string | null; contact?: string | null; email?: string | null }
  intro?: string | null
  currency?: string
  discount_percent?: number | null
  tax_percent?: number | null
  valid_until?: string | null
  add_sections?: Array<SectionInput & { after?: string }>
  change_sections?: Array<SectionInput & { section: string }>
  remove_sections?: string[]
  order_sections?: string[]
  add_lines?: Array<LineInput & { after?: string }>
  change_lines?: Array<LineInput & { line: string }>
  remove_lines?: string[]
  order_lines?: string[]
  deal?: DealInput | null
}

const MAX_SECTIONS = 50
const MAX_LINES = 200
const MAX_TEXT = 20_000
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const bad = (message: string) => new HTTPException(400, { message })
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const cents = (n: number) => Math.round(n * 100) / 100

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

/** The proposal as kept, with every part in place. */
export function proposalData(item: Item): ProposalData {
  const d = item.data as Partial<ProposalData>
  return {
    client: d.client ?? {},
    ...(d.intro ? { intro: d.intro } : {}),
    sections: d.sections ?? [],
    lines: d.lines ?? [],
    currency: d.currency ?? 'USD',
    ...(d.discount_percent ? { discount_percent: d.discount_percent } : {}),
    ...(d.tax_percent ? { tax_percent: d.tax_percent } : {}),
    ...(d.valid_until ? { valid_until: d.valid_until } : {}),
    ...(d.deal ? { deal: d.deal } : {}),
  }
}

export function totals(d: Pick<ProposalData, 'lines' | 'discount_percent' | 'tax_percent'>): Totals {
  const subtotal = cents(d.lines.reduce((s, l) => s + l.quantity * l.unit_price, 0))
  const discount = cents((subtotal * (d.discount_percent ?? 0)) / 100)
  const tax = cents(((subtotal - discount) * (d.tax_percent ?? 0)) / 100)
  return { subtotal, discount, tax, total: cents(subtotal - discount + tax) }
}

/** The proposal as its published page shows it: never which database its deal is in. */
export function publicProposal(data: Record<string, unknown>): Record<string, unknown> {
  const { deal: _deal, ...rest } = data
  return rest
}

// ---- the acceptance ----

type AcceptanceRow = { id: string; name: string; title: string | null; email: string; total: number; currency: string; deal_note: string | null; created_at: number }

export function acceptanceOf(itemId: string): Acceptance | null {
  const r = db.prepare('SELECT id, name, title, email, total, currency, deal_note, created_at FROM proposal_acceptances WHERE item_id = ?').get(itemId) as AcceptanceRow | undefined
  return r ? { id: r.id, name: r.name, title: r.title, email: r.email, total: r.total, currency: r.currency, deal_note: r.deal_note, accepted_at: r.created_at } : null
}

/** Today in UTC, the day a "valid until" is read against. */
const today = () => new Date().toISOString().slice(0, 10)
export const expired = (d: Pick<ProposalData, 'valid_until'>) => !!d.valid_until && d.valid_until < today()

/**
 * The client accepts the published version (`published`, its title and data as the page shows them).
 * The deal it is linked to (read from the proposal now: the page never sees it) takes its new value;
 * when that fails, the acceptance still stands and says why.
 */
export function acceptProposal(item: Item, published: { title: string; data: Record<string, unknown> }, input: { name: string; title?: string; email: string }, from: { visitor: string | null; address: string | null }): Acceptance {
  const name = str(input.name, 120)
  const email = str(input.email, 200)
  if (!name) throw bad('Type your name to accept.')
  if (!EMAIL.test(email)) throw bad('Type the email address you can be reached at.')
  const shown = { ...(published.data as Partial<ProposalData>), client: (published.data.client as ProposalClient) ?? {}, sections: (published.data.sections as ProposalSection[]) ?? [], lines: (published.data.lines as ProposalLine[]) ?? [], currency: (published.data.currency as string) ?? 'USD' } as ProposalData
  if (expired(shown)) throw new HTTPException(409, { message: `This proposal was good until ${shown.valid_until}. Ask the sender for a new one.` })
  if (acceptanceOf(item.id)) throw new HTTPException(409, { message: 'This proposal was accepted already.' })
  const sum = totals(shown)
  const id = `pa_${nanoid(10)}`
  const t = now()
  try {
    db.prepare('INSERT INTO proposal_acceptances (id, item_id, name, title, email, total, currency, accepted, deal_note, visitor, address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)').run(
      id, item.id, name, str(input.title, 120) || null, email, sum.total, shown.currency, JSON.stringify({ title: published.title, data: publicProposal(published.data), totals: sum }), from.visitor, from.address, t,
    )
  } catch (err) {
    if (String(err).includes('UNIQUE')) throw new HTTPException(409, { message: 'This proposal was accepted already.' })
    throw err
  }
  const note = moveDeal(item)
  if (note) db.prepare('UPDATE proposal_acceptances SET deal_note = ? WHERE id = ?').run(note, id)
  emitSpace(item.space_id, { type: 'proposal', itemId: item.id })
  return acceptanceOf(item.id)!
}

/** Sets the linked deal's field to its value; what happened, in a line (null with no deal). */
function moveDeal(item: Item): string | null {
  const deal = proposalData(item).deal
  if (!deal) return null
  try {
    const dbItem = getItem(deal.database)
    if (!dbItem || dbItem.type !== 'database' || dbItem.space_id !== item.space_id) return 'The deal was not updated: its database is gone.'
    const table = findTable(tablesOf(dbItem.id), deal.table)
    const field = findField(table, deal.field)
    const record = recordsOf(table.id).find((r) => r.id === deal.record)
    if (!record) return 'The deal was not updated: its record is gone.'
    applyOps(dbItem, [{ op: 'update_records', table: table.id, records: [{ id: record.id, values: { [field.id]: deal.value } }] }], null)
    return `Set ${field.name} to ${deal.value} on ${labelOf(table, record.values)} in ${dbItem.title}.`
  } catch (err) {
    return `The deal was not updated: ${(err as Error).message}`
  }
}

const labelOf = (table: Table, values: Record<string, unknown>) => {
  const first = primaryOf(table)
  return (first ? valueText(first, (values[first.id] ?? null) as never, { people: () => [], labels: () => new Map() }) : '') || 'Untitled'
}

// ---- the deal ----

/** The linked deal as people read it, and whether it can still be set. */
export function dealView(item: Item) {
  const deal = proposalData(item).deal
  if (!deal) return null
  const dbItem = getItem(deal.database)
  const base = { database: deal.database, table: deal.table, record: deal.record, field: deal.field, value: deal.value }
  if (!dbItem || dbItem.type !== 'database') return { ...base, problem: 'Its database is gone.' }
  try {
    const table = findTable(tablesOf(dbItem.id), deal.table)
    const field = findField(table, deal.field)
    const record = recordsOf(table.id).find((r) => r.id === deal.record)
    if (!record) return { ...base, database_title: dbItem.title, table_name: table.name, field_name: field.name, problem: 'Its record is gone.' }
    const now = record.values[field.id]
    return { ...base, database_title: dbItem.title, table_name: table.name, field_name: field.name, record_label: labelOf(table, record.values), current: typeof now === 'string' ? now : null }
  } catch (err) {
    return { ...base, database_title: dbItem.title, problem: (err as Error).message }
  }
}

/** A deal as given, checked: a database the actor can edit in this space, its table, record, field and value. */
function cleanDeal(item: Item, actor: Actor, input: DealInput): ProposalDeal {
  const { item: dbItem } = requireItem(input.database, actor, 'edit')
  if (dbItem.type !== 'database') throw bad(`${input.database} is not a database: a deal is a record of a database in this space.`)
  if (dbItem.space_id !== item.space_id) throw bad('The deal\'s database is in another space; link one in this space.')
  const tables = tablesOf(dbItem.id)
  const table = input.table ? findTable(tables, input.table) : tables.length === 1 ? tables[0] : null
  if (!table) throw bad(`${dbItem.title} has ${tables.length} tables (${tables.map((t) => t.name).join(', ')}): say which one with table.`)
  const records = recordsOf(table.id)
  const want = input.record.trim()
  const record = records.find((r) => r.id === want) ?? records.find((r) => labelOf(table, r.values).toLowerCase() === want.toLowerCase())
  if (!record) throw bad(`${table.name} has no record "${want}" (give its id from list_records, or its first field exactly).`)
  const selects = table.fields.filter((f) => f.type === 'select')
  const field: Field | undefined = input.field ? findField(table, input.field) : (selects.find((f) => /stage|status/i.test(f.name)) ?? selects[0])
  if (!field) throw bad(`${table.name} has no choice field to set; name the field with field.`)
  if (field.type !== 'select' && field.type !== 'text') throw bad(`${field.name} is a ${field.type} field; accepting sets a choice (select) or text field.`)
  const choices = field.choices ?? []
  const value = input.value?.trim() || (field.type === 'select' ? choices.find((c) => /^won$/i.test(c)) : undefined)
  if (!value) throw bad(`Say which value accepting sets ${field.name} to${choices.length ? ` (one of ${choices.join(', ')})` : ''}.`)
  if (field.type === 'select' && !choices.includes(value)) throw bad(`${field.name} has no choice "${value}"; its choices are ${choices.join(', ')}.`)
  return { database: dbItem.id, table: table.id, record: record.id, field: field.id, value }
}

/** The databases of the space a deal can be in, with their tables, choice fields and records (for the page's picker). */
export function connectable(item: Item, actor: Actor) {
  const editable = (id: string) => {
    try {
      requireItem(id, actor, 'edit')
      return true
    } catch {
      return false
    }
  }
  return listItems(item.space_id)
    .filter((i) => i.type === 'database' && editable(i.id))
    .map((dbItem) => ({
      id: dbItem.id,
      title: dbItem.title,
      tables: tablesOf(dbItem.id).map((t) => ({
        id: t.id,
        name: t.name,
        fields: t.fields.filter((f) => f.type === 'select').map((f) => ({ id: f.id, name: f.name, choices: f.choices ?? [] })),
        records: recordsOf(t.id).slice(0, 500).map((r) => ({ id: r.id, label: labelOf(t, r.values) })),
      })),
    }))
}

// ---- changing it ----

const section = (s: SectionInput, i: number): ProposalSection => {
  const title = str(s.title, 200)
  if (!title) throw bad(`Section ${i + 1} needs a title ("Scope", "Timeline", "Terms").`)
  return { id: `sec_${nanoid(8)}`, title, body: str(s.body, MAX_TEXT) }
}
const line = (l: LineInput, i: number): ProposalLine => {
  const item = str(l.item, 200)
  if (!item) throw bad(`Price line ${i + 1} needs an item ("Team plan, 40 seats").`)
  const description = str(l.description, 1000)
  const unit = str(l.unit, 40)
  return { id: `ln_${nanoid(8)}`, item, ...(description ? { description } : {}), quantity: amount(l.quantity ?? 1, `quantity of "${item}"`), unit_price: amount(l.unit_price ?? 0, `unit_price of "${item}"`), ...(unit ? { unit } : {}) }
}
function find<T extends { id: string }>(list: T[], id: string, what: string): T {
  const x = list.find((e) => e.id === id)
  if (!x) throw bad(`No ${what} ${id}; read_proposal lists the ids.`)
  return x
}
function insertAfter<T extends { id: string }>(list: T[], add: T, after: string | undefined, what: string) {
  if (!after) return list.push(add)
  const at = list.findIndex((e) => e.id === after)
  if (at < 0) throw bad(`No ${what} ${after} to put it after.`)
  list.splice(at + 1, 0, add)
}
function reorder<T extends { id: string }>(list: T[], ids: string[], what: string): T[] {
  if (ids.length !== list.length || new Set(ids).size !== ids.length || ids.some((id) => !list.some((e) => e.id === id))) throw bad(`order_${what}s lists every ${what} id once (${list.length} of them).`)
  return ids.map((id) => list.find((e) => e.id === id)!)
}

/**
 * A new proposal's data, checked: from nothing, or from `base` (another proposal's terms, copyFrom). Sections or
 * lines given replace the base's; every other part given replaces that part.
 */
export function newProposal(item: Pick<Item, 'id' | 'space_id'> & Partial<Item>, actor: Actor | null, input: Omit<ProposalChanges, 'change_sections' | 'remove_sections' | 'order_sections' | 'change_lines' | 'remove_lines' | 'order_lines'> & { sections?: SectionInput[]; lines?: LineInput[] }, base?: ProposalData): ProposalData {
  const start: ProposalData = base
    ? { ...base, ...(input.sections ? { sections: [] } : {}), ...(input.lines ? { lines: [] } : {}), ...(input.client ? { client: {} } : {}) }
    : { client: {}, sections: [], lines: [], currency: 'USD' }
  return changed(start, item as Item, actor, { ...input, add_sections: input.sections ?? input.add_sections, add_lines: input.lines ?? input.add_lines })
}

/**
 * Another proposal's terms, to start a new version from: its client, note, sections, lines, currency, discount
 * and tax; its deal when the new one is in the same space (that database is there); its last day only when it has
 * not passed. Never its acceptance.
 */
export function copyFrom(from: Item, spaceId: string): ProposalData {
  const d = proposalData(from)
  const { deal, valid_until, ...rest } = d
  return { ...rest, ...(deal && from.space_id === spaceId ? { deal } : {}), ...(valid_until && !expired(d) ? { valid_until } : {}) }
}

function changed(d: ProposalData, item: Item, actor: Actor | null, c: ProposalChanges): ProposalData {
  const out: ProposalData = { ...d, client: { ...d.client }, sections: [...d.sections], lines: [...d.lines] }
  if (c.client) {
    for (const k of ['company', 'contact', 'email'] as const) {
      if (c.client[k] === undefined) continue
      const v = str(c.client[k], 200)
      if (k === 'email' && v && !EMAIL.test(v)) throw bad(`client email "${v}" is not an email address.`)
      if (v) out.client[k] = v
      else delete out.client[k]
    }
  }
  if (c.intro !== undefined) {
    const v = str(c.intro, MAX_TEXT)
    if (v) out.intro = v
    else delete out.intro
  }
  if (c.currency !== undefined) out.currency = currencyOf(c.currency)
  if (c.discount_percent !== undefined) {
    if (c.discount_percent === null || c.discount_percent === 0) delete out.discount_percent
    else out.discount_percent = percent(c.discount_percent, 'discount_percent')
  }
  if (c.tax_percent !== undefined) {
    if (c.tax_percent === null || c.tax_percent === 0) delete out.tax_percent
    else out.tax_percent = percent(c.tax_percent, 'tax_percent')
  }
  if (c.valid_until !== undefined) {
    if (c.valid_until === null || c.valid_until === '') delete out.valid_until
    else out.valid_until = day(c.valid_until, 'valid_until')
  }
  ;(c.add_sections ?? []).forEach((s, i) => insertAfter(out.sections, section(s, i), (s as { after?: string }).after, 'section'))
  for (const ch of c.change_sections ?? []) {
    const at = out.sections.indexOf(find(out.sections, ch.section, 'section'))
    const s = out.sections[at]
    const title = ch.title !== undefined ? str(ch.title, 200) : s.title
    if (!title) throw bad('A section keeps a title.')
    out.sections[at] = { ...s, title, ...(ch.body !== undefined ? { body: str(ch.body, MAX_TEXT) } : {}) }
  }
  if (c.remove_sections?.length) {
    for (const id of c.remove_sections) find(out.sections, id, 'section')
    out.sections = out.sections.filter((s) => !c.remove_sections!.includes(s.id))
  }
  if (c.order_sections) out.sections = reorder(out.sections, c.order_sections, 'section')
  ;(c.add_lines ?? []).forEach((l, i) => insertAfter(out.lines, line(l, i), (l as { after?: string }).after, 'line'))
  for (const ch of c.change_lines ?? []) {
    const at = out.lines.indexOf(find(out.lines, ch.line, 'line'))
    const l = out.lines[at]
    const next = { ...l }
    if (ch.item !== undefined) {
      next.item = str(ch.item, 200)
      if (!next.item) throw bad('A price line keeps its item.')
    }
    if (ch.description !== undefined) {
      const v = str(ch.description, 1000)
      if (v) next.description = v
      else delete next.description
    }
    if (ch.unit !== undefined) {
      const v = str(ch.unit, 40)
      if (v) next.unit = v
      else delete next.unit
    }
    if (ch.quantity !== undefined) next.quantity = amount(ch.quantity, `quantity of "${next.item}"`)
    if (ch.unit_price !== undefined) next.unit_price = amount(ch.unit_price, `unit_price of "${next.item}"`)
    out.lines[at] = next
  }
  if (c.remove_lines?.length) {
    for (const id of c.remove_lines) find(out.lines, id, 'line')
    out.lines = out.lines.filter((l) => !c.remove_lines!.includes(l.id))
  }
  if (c.order_lines) out.lines = reorder(out.lines, c.order_lines, 'line')
  if (c.deal !== undefined) {
    if (c.deal === null) delete out.deal
    else if (!actor) throw bad('Only someone in the space links a deal.')
    else out.deal = cleanDeal(item, actor, c.deal)
  }
  if (out.sections.length > MAX_SECTIONS) throw bad(`A proposal has at most ${MAX_SECTIONS} sections.`)
  if (out.lines.length > MAX_LINES) throw bad(`A proposal has at most ${MAX_LINES} price lines.`)
  return out
}

/** Changes a proposal; once accepted, its terms stay as they were accepted. */
export function updateProposal(item: Item, actor: Actor, c: ProposalChanges): ProposalData {
  const accepted = acceptanceOf(item.id)
  if (accepted && Object.keys(c).length) {
    throw new HTTPException(409, { message: `${accepted.name} accepted this proposal on ${new Date(accepted.accepted_at).toISOString().slice(0, 10)}, so its terms no longer change. Make a new version of it to offer new terms.` })
  }
  const next = changed(proposalData(item), item, actor, c)
  setItemData(item.id, next as unknown as Record<string, unknown>)
  emitSpace(item.space_id, { type: 'proposal', itemId: item.id })
  return next
}

/** Everything the page and agents read: the proposal, its totals, the acceptance and the linked deal. */
export function resolveProposal(item: Item) {
  const data = proposalData(item)
  return { data, totals: totals(data), expired: expired(data), acceptance: acceptanceOf(item.id), deal: dealView(item) }
}

/** What to fix before it goes to the client. `pub`: whether it is published, and whether it changed since. */
export function proposalChecks(item: Item, pub: { published: boolean; changed?: boolean }): string[] {
  const { data, totals: sum, deal, acceptance } = resolveProposal(item)
  const out: string[] = []
  if (!data.client.company) out.push('No client: give client.company (and contact, email).')
  if (!data.lines.length) out.push('No price lines: add_lines, or the total is 0.')
  else if (sum.total === 0) out.push('The total is 0: check the quantities and unit prices.')
  if (!data.sections.length) out.push('No sections: a proposal usually has the scope, the timeline and the terms.')
  for (const s of data.sections) if (!s.body.trim()) out.push(`Section "${s.title}" is empty.`)
  if (!data.valid_until) out.push('No valid_until: say how long the offer stands.')
  else if (expired(data) && !acceptance) out.push(`It expired on ${data.valid_until}: the client can no longer accept it. Set a new valid_until.`)
  if (deal && 'problem' in deal && deal.problem) out.push(`The linked deal: ${deal.problem}`)
  if (!acceptance) {
    if (!pub.published) out.push('Not published yet: the client accepts on its published page. When the person asks, publish it (publish_item) and give them the link to send.')
    else if (pub.changed) out.push('Changed since it was published: the client still sees, and accepts, the published version. When the person asks, publish the changes (publish_item).')
  }
  return out
}

/** A copy for another space: its terms, without the deal (that database is not there) or the acceptance. */
export function copyData(data: Record<string, unknown>): Record<string, unknown> {
  return publicProposal(data)
}

export const proposalItem = (itemId: string, actor: Actor, need: 'view' | 'edit' = 'view') => {
  const { item } = requireItem(itemId, actor, need)
  if (item.type !== 'proposal') throw new HTTPException(400, { message: `${itemId} is a ${item.type}, not a proposal.` })
  return item
}
