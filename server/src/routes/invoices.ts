/**
 * Invoices in the app: the invoice with its totals, payment and its space's list; an editor's changes; marking it
 * paid (and undoing that); and where the space lists its invoices (a sheet or a database, one row each).
 */
import { Hono } from 'hono'
import { z } from 'zod'
import { requireActor } from '../auth.ts'
import { invoiceData, invoiceItem, markPaid, unmarkPaid, updateInvoice } from '../invoices/invoice.ts'
import { connectList, disconnectList, listTargets, syncRow } from '../invoices/list.ts'
import { resolveInvoice } from '../invoices/read.ts'
import { publishState } from '../publish.ts'
import { type Item, requireItem, requireSpace } from '../spaces.ts'
import { body } from './util.ts'

export const invoiceRoutes = new Hono()

const party = z.object({ company: z.string().max(200).nullable().optional(), contact: z.string().max(200).nullable().optional(), email: z.string().max(200).nullable().optional(), address: z.string().max(400).nullable().optional() })
const line = z.object({
  item: z.string().max(200).optional(),
  description: z.string().max(1000).nullable().optional(),
  quantity: z.number().optional(),
  unit_price: z.number().optional(),
  unit: z.string().max(40).nullable().optional(),
})
const changes = z.object({
  number: z.string().max(40).optional(),
  from: party.optional(),
  client: party.optional(),
  issued: z.string().max(10).optional(),
  due: z.string().max(10).optional(),
  currency: z.string().max(3).optional(),
  discount_percent: z.number().nullable().optional(),
  tax_percent: z.number().nullable().optional(),
  payment: z.string().max(20_000).nullable().optional(),
  notes: z.string().max(20_000).nullable().optional(),
  add_lines: z.array(line.extend({ after: z.string().optional() })).max(200).optional(),
  change_lines: z.array(line.extend({ line: z.string() })).max(200).optional(),
  remove_lines: z.array(z.string()).max(200).optional(),
  order_lines: z.array(z.string()).max(200).optional(),
})

type Actor = ReturnType<typeof requireActor>
const invoiceOf = (id: string, actor: Actor, need: 'view' | 'edit' = 'view') => invoiceItem(requireItem(id, actor, need).item)

/** The invoice as the page reads it, with its published state: on the web or not, and changed since. */
async function info(item: Item) {
  const p = await publishState(item)
  return { ...resolveInvoice(item), published: { published: p.published, slug: p.slug, changed: p.changed } }
}

invoiceRoutes.get('/items/:id/invoice', async (c) => c.json(await info(invoiceOf(c.req.param('id'), requireActor(c)))))

invoiceRoutes.patch('/items/:id/invoice', async (c) => {
  const actor = requireActor(c)
  const item = invoiceOf(c.req.param('id'), actor, 'edit')
  const before = invoiceData(item).number
  updateInvoice(item, await body(c, changes))
  const now = invoiceOf(item.id, actor)
  syncRow(now, before)
  return c.json(await info(now))
})

/** The money arrived: the day (today by default) and a note. */
invoiceRoutes.post('/items/:id/invoice/paid', async (c) => {
  const actor = requireActor(c)
  const item = invoiceOf(c.req.param('id'), actor, 'edit')
  markPaid(item, actor, await body(c, z.object({ paid_on: z.string().max(10).optional(), note: z.string().max(300).optional() })))
  syncRow(item)
  return c.json(await info(invoiceOf(item.id, actor)))
})

/** Marked paid by mistake. */
invoiceRoutes.delete('/items/:id/invoice/paid', async (c) => {
  const actor = requireActor(c)
  const item = invoiceOf(c.req.param('id'), actor, 'edit')
  unmarkPaid(item)
  syncRow(item)
  return c.json(await info(invoiceOf(item.id, actor)))
})

/** The sheets and databases of the space a list can go in. */
invoiceRoutes.get('/spaces/:id/invoice-list/targets', (c) => {
  const actor = requireActor(c)
  const { space } = requireSpace(c.req.param('id'), actor, 'edit')
  return c.json(listTargets(space.id, actor))
})

/** Where the space lists its invoices: a new database, a sheet, or a database (and its table). */
invoiceRoutes.put('/spaces/:id/invoice-list', async (c) => {
  const actor = requireActor(c)
  const { space } = requireSpace(c.req.param('id'), actor, 'edit')
  const b = await body(c, z.object({ sheet: z.string().optional(), database: z.string().optional(), table: z.string().optional() }))
  return c.json(connectList(space.id, actor, b))
})

/** The space stops listing invoices. */
invoiceRoutes.delete('/spaces/:id/invoice-list', (c) => {
  const actor = requireActor(c)
  const { space } = requireSpace(c.req.param('id'), actor, 'edit')
  disconnectList(space.id)
  return c.json({ ok: true })
})
