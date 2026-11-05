/**
 * Proposals in the app: the proposal with its totals, acceptance and linked deal; an editor's changes;
 * and the databases a deal can be in. Accepting happens on the published page (routes/public.ts).
 */
import { Hono } from 'hono'
import { z } from 'zod'
import { requireActor } from '../auth.ts'
import { createProposalItem } from '../items.ts'
import { connectable, proposalItem, resolveProposal, updateProposal } from '../proposals/proposal.ts'
import { publishState } from '../publish.ts'
import { type Item, requireSpace } from '../spaces.ts'
import { body } from './util.ts'

export const proposalRoutes = new Hono()

const section = z.object({ title: z.string().max(200).optional(), body: z.string().max(20_000).optional() })
const line = z.object({
  item: z.string().max(200).optional(),
  description: z.string().max(1000).nullable().optional(),
  quantity: z.number().optional(),
  unit_price: z.number().optional(),
  unit: z.string().max(40).nullable().optional(),
})
const changes = z.object({
  client: z.object({ company: z.string().max(200).nullable().optional(), contact: z.string().max(200).nullable().optional(), email: z.string().max(200).nullable().optional() }).optional(),
  intro: z.string().max(20_000).nullable().optional(),
  currency: z.string().max(3).optional(),
  discount_percent: z.number().nullable().optional(),
  tax_percent: z.number().nullable().optional(),
  valid_until: z.string().max(10).nullable().optional(),
  add_sections: z.array(section.extend({ after: z.string().optional() })).max(50).optional(),
  change_sections: z.array(section.extend({ section: z.string() })).max(50).optional(),
  remove_sections: z.array(z.string()).max(50).optional(),
  order_sections: z.array(z.string()).max(50).optional(),
  add_lines: z.array(line.extend({ after: z.string().optional() })).max(200).optional(),
  change_lines: z.array(line.extend({ line: z.string() })).max(200).optional(),
  remove_lines: z.array(z.string()).max(200).optional(),
  order_lines: z.array(z.string()).max(200).optional(),
  deal: z.object({ database: z.string(), table: z.string().optional(), record: z.string(), field: z.string().optional(), value: z.string().optional() }).nullable().optional(),
})

/** The proposal as the page reads it, with its published state: on the web or not, and changed since. */
async function info(item: Item) {
  const p = await publishState(item)
  return { ...resolveProposal(item), published: { published: p.published, slug: p.slug, changed: p.changed } }
}

proposalRoutes.get('/items/:id/proposal', async (c) => c.json(await info(proposalItem(c.req.param('id'), requireActor(c)))))

proposalRoutes.patch('/items/:id/proposal', async (c) => {
  const actor = requireActor(c)
  const item = proposalItem(c.req.param('id'), actor, 'edit')
  updateProposal(item, actor, await body(c, changes))
  return c.json(await info(proposalItem(item.id, actor)))
})

/** A new version in the same space: its terms (and deal), a new draft to change and publish. */
proposalRoutes.post('/items/:id/proposal/copy', async (c) => {
  const actor = requireActor(c)
  const from = proposalItem(c.req.param('id'), actor)
  requireSpace(from.space_id, actor, 'edit')
  const copy = createProposalItem(from.space_id, actor, `${from.title} (new version)`.slice(0, 200), {}, from)
  return c.json({ item_id: copy.id, space_id: copy.space_id })
})

/** The databases a deal can be in: their tables, choice fields and records. */
proposalRoutes.get('/items/:id/proposal/deals', (c) => {
  const actor = requireActor(c)
  return c.json(connectable(proposalItem(c.req.param('id'), actor, 'edit'), actor))
})
