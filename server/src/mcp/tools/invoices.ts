/** Invoices: make one, read it, change it, mark it paid, see it; and where the space lists its invoices. */
import { viewerOf } from '../../auth.ts'
import { z } from 'zod'
import { createInvoiceItem, type InvoiceChanges, itemUrl, type LineInput } from '../../items.ts'
import { invoiceData, markPaid, paymentOf, unmarkPaid, updateInvoice } from '../../invoices/invoice.ts'
import { connectList, disconnectList, syncRow } from '../../invoices/list.ts'
import { invoiceChecks, resolveInvoice } from '../../invoices/read.ts'
import { publishState } from '../../publish.ts'
import { renderView } from '../../render/view.ts'
import { type Item, requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const partyFields = (who: 'from' | 'client') => ({
  company: z.string().describe(who === 'from' ? 'Your company, as the client pays it.' : 'The client company: "Redfern Logistics".'),
  contact: z.string().describe(who === 'from' ? 'Who to ask about it.' : 'The person who approves it: "Ruth Okafor, Head of Operations".'),
  email: z.string().describe('An email, shown on the invoice.'),
  address: z.string().describe('The postal address, on one line ("200 Market St, San Francisco, CA 94105").'),
})
const party = (who: 'from' | 'client') => {
  const f = partyFields(who)
  return z.object({ company: f.company.optional(), contact: f.contact.optional(), email: f.email.optional(), address: f.address.optional() })
}
const partyChange = (who: 'from' | 'client') => {
  const f = partyFields(who)
  return z.object({ company: f.company.nullable().optional(), contact: f.contact.nullable().optional(), email: f.email.nullable().optional(), address: f.address.nullable().optional() })
}
const line = {
  item: z.string().describe('What it is: "Team plan, 120 seats", "Design work".'),
  description: z.string().describe('A line under it: the period, what is included.'),
  quantity: z.number().min(0).describe('How many (default 1).'),
  unit_price: z.number().min(0).describe("The price of one, in the invoice's currency."),
  unit: z.string().describe('What one is: "seat / year", "hour", "month".'),
}
const terms = {
  number: z.string().describe('Its number; a new invoice is numbered for you (INV-0001, INV-0002… per space).'),
  issued: z.string().describe('The day it is issued (YYYY-MM-DD; default today).'),
  due: z.string().describe('The day it is due (YYYY-MM-DD; default 30 days after issued).'),
  currency: z.string().describe('ISO code: "USD" (default), "EUR", "GBP".'),
  discount_percent: z.number().min(0).max(100).describe('A discount on the subtotal, in percent.'),
  tax_percent: z.number().min(0).max(100).describe('Tax on the subtotal after the discount, in percent.'),
  payment: z.string().describe("How to pay, in Markdown: bank, account and routing numbers, the reference to quote. A new invoice starts with the space's last one."),
  notes: z.string().describe('A closing note, in Markdown: thanks, late-payment terms.'),
}

/** The invoice as an agent reads it, with its status and what to fix (checks). */
async function readable(item: Item) {
  const r = resolveInvoice(item)
  const pub = await publishState(item)
  return {
    item_id: item.id,
    title: item.title,
    url: itemUrl(PUBLIC_URL, item),
    published: pub.published ? `${PUBLIC_URL}/p/${pub.slug}` : null,
    ...(pub.published ? { published_is_current: !pub.changed } : {}),
    status: r.status,
    number: r.data.number,
    from: r.data.from,
    client: r.data.client,
    issued: r.data.issued,
    due: r.data.due,
    lines: r.data.lines.map((l) => ({ ...l, amount: Math.round(l.quantity * l.unit_price * 100) / 100 })),
    currency: r.data.currency,
    ...(r.data.discount_percent ? { discount_percent: r.data.discount_percent } : {}),
    ...(r.data.tax_percent ? { tax_percent: r.data.tax_percent } : {}),
    totals: r.totals,
    payment: r.data.payment ?? null,
    notes: r.data.notes ?? null,
    paid: r.payment,
    listed_in: r.list,
    checks: invoiceChecks(item, pub),
  }
}

export function registerInvoiceTools({ server, actor }: ToolContext) {
  server.registerTool(
    'create_invoice',
    {
      description:
        'Make an invoice in a space: who it is from and to, its number (given for you), the day issued and the day due, price lines with quantities and unit prices (Artifacts adds up the subtotal, discount, tax and total), how to pay (bank details) and a note. The client reads it on its published page; when the money arrives, update_invoice with paid marks it paid. When the space lists its invoices in a sheet or database (list_invoices_in), its row is written there. Read guide topic "invoices" first; check it with render_invoice; publish_item gives the link to send.',
      inputSchema: {
        space_id: z.string(),
        title: z.string().describe('What people find it by: "Invoice: Redfern Logistics, November".'),
        number: terms.number.optional(),
        from: party('from').optional().describe("Who it is from (you). A new invoice starts with the space's last one."),
        client: party('client').optional().describe('Who pays it.'),
        issued: terms.issued.optional(),
        due: terms.due.optional(),
        lines: z.array(z.object({ item: line.item, description: line.description.optional(), quantity: line.quantity.optional(), unit_price: line.unit_price, unit: line.unit.optional() })).max(200).optional(),
        currency: terms.currency.optional(),
        discount_percent: terms.discount_percent.optional(),
        tax_percent: terms.tax_percent.optional(),
        payment: terms.payment.optional(),
        notes: terms.notes.optional(),
      },
    },
    run(async ({ space_id, title, ...input }: { space_id: string; title: string } & InvoiceChanges & { lines?: LineInput[] }) => {
      requireSpace(space_id, actor, 'edit')
      return readable(createInvoiceItem(space_id, actor, title, input))
    }),
  )

  server.registerTool(
    'read_invoice',
    {
      description: 'An invoice as it is now: its status (draft, sent, overdue, paid), number, who it is from and to, the days issued and due, its price lines with their ids (what update_invoice and comment take), the totals, how to pay, the note, when it was paid (the day, the amount, who marked it), where the space lists its invoices, its published link and whether that page shows the latest version, and checks: what to fix.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'invoice')
      return readable(item)
    }),
  )

  server.registerTool(
    'update_invoice',
    {
      description:
        'Change an invoice: the title, number, who it is from and to, the days issued and due, currency, discount, tax, how to pay and the note; add price lines (after a given id, or at the end), change them (only the parts given; null or "" clears one), remove them (only when the person asked), order them (every id once). paid marks it paid when the person says the money arrived (the day, default today, and a note such as the transfer reference): its terms then stop changing. paid: null undoes it (a mistake). Its row in the space\'s invoice list follows. A published invoice\'s page keeps the version published last: after a change, the client sees it only once it is published again (publish_item, when the person asks).',
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        number: terms.number.optional(),
        from: partyChange('from').optional(),
        client: partyChange('client').optional(),
        issued: terms.issued.optional(),
        due: terms.due.optional(),
        currency: terms.currency.optional(),
        discount_percent: terms.discount_percent.nullable().optional(),
        tax_percent: terms.tax_percent.nullable().optional(),
        payment: terms.payment.nullable().optional(),
        notes: terms.notes.nullable().optional(),
        add_lines: z.array(z.object({ item: line.item, description: line.description.optional(), quantity: line.quantity.optional(), unit_price: line.unit_price, unit: line.unit.optional(), after: z.string().optional().describe('The line it goes after; left out, at the end.') })).max(200).optional(),
        change_lines: z.array(z.object({ line: z.string().describe('Its id.'), item: line.item.optional(), description: line.description.nullable().optional(), quantity: line.quantity.optional(), unit_price: line.unit_price.optional(), unit: line.unit.nullable().optional() })).max(200).optional(),
        remove_lines: z.array(z.string()).max(200).optional(),
        order_lines: z.array(z.string()).max(200).optional().describe('Every line id once, in the new order.'),
        paid: z.object({ paid_on: z.string().optional().describe('The day the money arrived (YYYY-MM-DD; default today).'), note: z.string().optional().describe('The transfer reference, how it was paid.') }).nullable().optional().describe('Mark it paid, only when the person says the money arrived; null undoes it.'),
      },
    },
    run(async (a: { item_id: string; title?: string; paid?: { paid_on?: string; note?: string } | null } & InvoiceChanges) => {
      const { item_id, title, paid, ...changes } = a
      const { item } = requireItem(item_id, actor, 'edit')
      expectKind(item, 'invoice')
      const before = invoiceData(item).number
      if (paid === null) unmarkPaid(item)
      if (Object.keys(changes).length) {
        const p = paymentOf(item.id)
        if (p) throw new Error(`This invoice was marked paid on ${p.paid_on}, so its terms no longer change (the title still can). If that was a mistake, give paid: null first.`)
        updateInvoice(item, changes)
      }
      if (paid) markPaid(requireItem(item_id, actor).item, actor, paid)
      if (title?.trim()) updateItem(item_id, { title })
      const now = requireItem(item_id, actor).item
      syncRow(now, before)
      return readable(now)
    }),
  )

  server.registerTool(
    'list_invoices_in',
    {
      description:
        "Where a space lists its invoices, one row each — Number, Client, Amount, Due, Status (Draft, Sent, Paid) — kept up to date as invoices change, are published and are marked paid. Give nothing for a new database named Invoices; sheet for a spreadsheet of the space (its Invoices tab, made if missing); or database (and table) for a database of the space (the table given gets the missing fields; without table, a new Invoices table). Every invoice of the space is written there at once. off: true stops listing (the rows stay). Only when the person asks where invoices should be listed.",
      inputSchema: {
        space_id: z.string(),
        sheet: z.string().optional().describe('A spreadsheet item of the space.'),
        database: z.string().optional().describe('A database item of the space.'),
        table: z.string().optional().describe("The database's table, by name or id."),
        off: z.boolean().optional().describe('Stop listing invoices.'),
      },
    },
    run(({ space_id, off, ...input }: { space_id: string; sheet?: string; database?: string; table?: string; off?: boolean }) => {
      requireSpace(space_id, actor, 'edit')
      if (off) {
        disconnectList(space_id)
        return { listed_in: null }
      }
      return { listed_in: connectList(space_id, actor, input) }
    }),
  )

  server.registerTool(
    'render_invoice',
    {
      description: 'See an invoice as people do: a screenshot of the page (its sender, client, dates, lines, totals and how to pay), plus checks — no sender, client or payment details, no price lines, a total of 0, overdue, an invoice list that cannot be written, not published yet or changed since — and errors the page hit.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id }: { item_id: string }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'invoice')
        const r = await renderView(item, viewerOf(actor), { width: 1280, height: 900, max: 2 })
        return withImages({ ...(await readable(item)), page_errors: r.page_errors }, r.images.map((img, i) => ({ caption: `Screen ${i + 1}:`, jpeg: img.jpeg })))
      } catch (err) {
        return failure(err)
      }
    },
  )
}
