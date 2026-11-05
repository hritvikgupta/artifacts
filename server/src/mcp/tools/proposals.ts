/** Proposals: a quote for a client that they accept on its published page — make one, read it, change it, see it. */
import { z } from 'zod'
import { createProposalItem, itemUrl, type ProposalChanges } from '../../items.ts'
import { acceptanceOf, proposalChecks, proposalItem, resolveProposal, updateProposal } from '../../proposals/proposal.ts'
import { publishState } from '../../publish.ts'
import { renderView } from '../../render/view.ts'
import { type Item, requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const client = z
  .object({
    company: z.string().optional().describe('The client company: "Redfern Logistics".'),
    contact: z.string().optional().describe('The person it is addressed to: "Ruth Okafor, Head of Operations".'),
    email: z.string().optional().describe('Their email, shown on the proposal.'),
  })
  .describe('Who it is for.')
const section = {
  title: z.string().describe('Its heading: "Scope", "What you get", "Timeline", "Terms".'),
  body: z.string().describe('Markdown: short paragraphs, lists, bold, links, a table when it helps.'),
}
const line = {
  item: z.string().describe('What it is: "Team plan, 120 seats", "Onboarding sessions".'),
  description: z.string().describe('A line under it: what is included.'),
  quantity: z.number().min(0).describe('How many (default 1).'),
  unit_price: z.number().min(0).describe('The price of one, in the proposal\'s currency.'),
  unit: z.string().describe('What one is: "seat / year", "session", "month".'),
}
const terms = {
  intro: z.string().describe('The opening note to the client, Markdown: why this, what it solves for them.'),
  currency: z.string().describe('ISO code: "USD" (default), "EUR", "GBP".'),
  discount_percent: z.number().min(0).max(100).describe('A discount on the subtotal, in percent.'),
  tax_percent: z.number().min(0).max(100).describe('Tax on the subtotal after the discount, in percent.'),
  valid_until: z.string().describe('The last day the client can accept it (YYYY-MM-DD).'),
}
const deal = z
  .object({
    database: z.string().describe('A database item in this space (the CRM).'),
    table: z.string().optional().describe('Its table, by name or id (needed when it has more than one): "Deals".'),
    record: z.string().describe('The deal: its record id from list_records, or its first field exactly.'),
    field: z.string().optional().describe('The field accepting sets (default: a choice field named Stage or Status).'),
    value: z.string().optional().describe('What it becomes (default: the choice "Won").'),
  })
  .describe('The deal this proposal is for: accepting it sets the deal\'s stage, so the CRM and its Kanban board move.')

/** The proposal as an agent reads it, with what to fix (checks). */
async function readable(item: Item) {
  const r = resolveProposal(item)
  const pub = await publishState(item)
  return {
    item_id: item.id,
    title: item.title,
    url: itemUrl(PUBLIC_URL, item),
    published: pub.published ? `${PUBLIC_URL}/p/${pub.slug}` : null,
    ...(pub.published ? { published_is_current: !pub.changed } : {}),
    client: r.data.client,
    ...(r.data.intro ? { intro: r.data.intro } : {}),
    sections: r.data.sections,
    lines: r.data.lines.map((l) => ({ ...l, amount: Math.round(l.quantity * l.unit_price * 100) / 100 })),
    currency: r.data.currency,
    ...(r.data.discount_percent ? { discount_percent: r.data.discount_percent } : {}),
    ...(r.data.tax_percent ? { tax_percent: r.data.tax_percent } : {}),
    totals: r.totals,
    valid_until: r.data.valid_until ?? null,
    expired: r.expired,
    deal: r.deal,
    accepted: r.acceptance,
    checks: proposalChecks(item, pub),
  }
}

export function registerProposalTools({ server, actor }: ToolContext) {
  server.registerTool(
    'create_proposal',
    {
      description:
        'Make a proposal (a quote) in a space for a client: who it is for, an opening note, sections (scope, timeline, terms) in Markdown, a price table with quantities and unit prices (Artifacts adds up the subtotal, discount, tax and total), and the last day it stands. The client accepts it on its published page with their name, title and email, no account needed; link it to the deal (a record in a CRM database of the space) and accepting sets the deal\'s stage to Won. Once accepted its terms no longer change: copy_of starts a new version from it. Read guide topic "proposals" first; check it with render_proposal; publish_item gives the link to send.',
      inputSchema: {
        space_id: z.string(),
        title: z.string().describe('What it offers: "Fleet plan for Redfern Logistics", "Website redesign proposal".'),
        copy_of: z.string().optional().describe('A proposal to start from (a new version of an accepted one, or the same offer for another client): its client, note, sections, price lines, currency, discount and tax, its deal in the same space, and its last day if it has not passed. Every other part given here replaces that part; sections or lines given replace all of its sections or lines.'),
        client: client.optional(),
        intro: terms.intro.optional(),
        sections: z.array(z.object(section)).max(50).optional(),
        lines: z.array(z.object({ item: line.item, description: line.description.optional(), quantity: line.quantity.optional(), unit_price: line.unit_price, unit: line.unit.optional() })).max(200).optional(),
        currency: terms.currency.optional(),
        discount_percent: terms.discount_percent.optional(),
        tax_percent: terms.tax_percent.optional(),
        valid_until: terms.valid_until.optional(),
        deal: deal.optional(),
      },
    },
    run(async ({ space_id, title, copy_of, ...input }: { space_id: string; title: string; copy_of?: string } & Parameters<typeof createProposalItem>[3]) => {
      requireSpace(space_id, actor, 'edit')
      const from = copy_of ? proposalItem(copy_of, actor) : undefined
      return readable(createProposalItem(space_id, actor, title, input, from))
    }),
  )

  server.registerTool(
    'read_proposal',
    {
      description: 'A proposal as it is now: the client, the note, its sections and price lines with their ids (what update_proposal and comment take), the totals, the last day it stands, the deal it is linked to, its published link and whether that page shows the latest version (published_is_current), whether the client accepted it (who, when, for what total, and what became of the deal), and checks: what to fix.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'proposal')
      return readable(item)
    }),
  )

  server.registerTool(
    'update_proposal',
    {
      description:
        'Change a proposal: the title, client, note, currency, discount, tax and last day; add sections and price lines (after a given id, or at the end); change them (only the parts given; null or "" clears one); remove them (only when the person asked); order them (every id once); link the deal (null unlinks it). Applied in that order. Once the client accepted it, it no longer changes: create_proposal with copy_of makes a new version. A published proposal\'s page keeps the version published last: after a change, the client sees it only once it is published again (publish_item, when the person asks).',
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        client: z.object({ company: z.string().nullable().optional(), contact: z.string().nullable().optional(), email: z.string().nullable().optional() }).optional(),
        intro: terms.intro.nullable().optional(),
        currency: terms.currency.optional(),
        discount_percent: terms.discount_percent.nullable().optional(),
        tax_percent: terms.tax_percent.nullable().optional(),
        valid_until: terms.valid_until.nullable().optional(),
        add_sections: z.array(z.object({ ...section, after: z.string().optional().describe('The section it goes after; left out, at the end.') })).max(50).optional(),
        change_sections: z.array(z.object({ section: z.string().describe('Its id.'), title: section.title.optional(), body: section.body.optional() })).max(50).optional(),
        remove_sections: z.array(z.string()).max(50).optional(),
        order_sections: z.array(z.string()).max(50).optional().describe('Every section id once, in the new order.'),
        add_lines: z.array(z.object({ item: line.item, description: line.description.optional(), quantity: line.quantity.optional(), unit_price: line.unit_price, unit: line.unit.optional(), after: z.string().optional().describe('The line it goes after; left out, at the end.') })).max(200).optional(),
        change_lines: z.array(z.object({ line: z.string().describe('Its id.'), item: line.item.optional(), description: line.description.nullable().optional(), quantity: line.quantity.optional(), unit_price: line.unit_price.optional(), unit: line.unit.nullable().optional() })).max(200).optional(),
        remove_lines: z.array(z.string()).max(200).optional(),
        order_lines: z.array(z.string()).max(200).optional().describe('Every line id once, in the new order.'),
        deal: deal.nullable().optional(),
      },
    },
    run((a: { item_id: string; title?: string } & ProposalChanges) => {
      const { item_id, title, ...changes } = a
      const { item } = requireItem(item_id, actor, 'edit')
      expectKind(item, 'proposal')
      if (Object.keys(changes).length) {
        const accepted = acceptanceOf(item.id)
        if (accepted) throw new Error(`${accepted.name} accepted this proposal on ${new Date(accepted.accepted_at).toISOString().slice(0, 10)}, so its terms no longer change (the title still can). For new terms, make a new version: create_proposal with copy_of "${item.id}" and a new title.`)
        updateProposal(item, actor, changes)
      }
      if (title?.trim()) updateItem(item_id, { title })
      return readable(requireItem(item_id, actor).item)
    }),
  )

  server.registerTool(
    'render_proposal',
    {
      description: 'See a proposal as people do: screenshots of the page from the top (its client, sections, price table and totals), plus checks — no client, no price lines, a total of 0, empty sections, no last day or one that passed, a linked deal that is gone, not published yet or changed since — and errors the page hit.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id }: { item_id: string }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'proposal')
        const r = await renderView(item, actor.user.id, { width: 1280, height: 900, max: 3 })
        return withImages({ ...(await readable(item)), page_errors: r.page_errors }, r.images.map((img, i) => ({ caption: `Screen ${i + 1}:`, jpeg: img.jpeg })))
      } catch (err) {
        return failure(err)
      }
    },
  )
}
