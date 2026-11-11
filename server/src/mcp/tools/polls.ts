/** Polls: a question, options, people's votes kept in a sheet or a database table — make one, read its results, change it, see it. */
import { viewerOf } from '../../auth.ts'
import { z } from 'zod'
import { createPollItem, itemUrl } from '../../items.ts'
import { applyPollOps, cleanOptions, cleanSettings, moveVotes, type OptionInput, type PollOp, pollData, pollResults, type Settings } from '../../polls/polls.ts'
import { connectVotes, type VotesToInput } from '../../polls/target.ts'
import { renderView } from '../../render/view.ts'
import { type Item, requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const option = z.object({
  title: z.string().describe('The choice, short: "Lisbon", "Option B: annual pricing", "Ship on Friday".'),
  description: z.string().optional().describe('A line or two under it: what it means, what it costs, the trade-off.'),
  image: z.string().optional().describe('A picture of it (a venue, a design, a product): an http(s) image address, or one add_asset gave.'),
  url: z.string().optional().describe('Its page: the venue, the product, the design file, the proposal.'),
})
const settings = {
  description: z.string().optional().describe('Under the question: the context people need to choose — what is being decided, by when, what happens with the result.'),
  multiple: z.boolean().optional().describe('People may pick more than one option (default: one).'),
  max_choices: z.number().int().min(1).optional().describe('With multiple: at most this many each.'),
  anonymous: z.boolean().optional().describe('Show only how many voted for each option, never who (the votes\' Who is left blank). Set it before anyone votes.'),
  open_options: z.boolean().optional().describe('Anyone who can vote may add an option of their own (an idea board).'),
  closes_at: z.string().optional().describe('When voting ends: an ISO time "2026-11-05T17:00:00Z", or a day "2026-11-05" (its end, UTC).'),
}
const votesTo = z
  .object({
    sheet: z.string().optional().describe('A spreadsheet in this space.'),
    tab: z.string().optional().describe('With sheet: the tab (made when missing; left out, a new "Votes" tab).'),
    database: z.string().optional().describe('Or a database in this space.'),
    table: z.string().optional().describe('With database: the table, by name or id (its missing fields are added; left out, a new "Votes" table).'),
  })
  .describe('Where the votes are kept, one row (or record) per vote: Voted at (UTC), Who, Option, Voter ID. Left out, a new spreadsheet "<question> — votes" of its own.')

/** The results as an agent reads them: each option with its votes and voters, the leaders, the totals, where the votes are. */
function results(item: Item) {
  const r = pollResults(item, null)
  return {
    item_id: item.id,
    question: item.title,
    url: itemUrl(PUBLIC_URL, item),
    ...(r.description ? { description: r.description } : {}),
    open: r.open,
    ...(r.closed ? { closed: true } : {}),
    ...(r.closes_at ? { closes_at: r.closes_at } : {}),
    how: `${r.multiple ? `several choices each${r.max_choices ? ` (up to ${r.max_choices})` : ''}` : 'one choice each'}${r.anonymous ? ', anonymous' : ''}${r.open_options ? ', people may add options' : ''}`,
    votes_in: r.votes_in ? { [r.votes_in.kind]: r.votes_in.item_id, title: r.votes_in.item_title, [r.votes_in.kind === 'sheet' ? 'tab' : 'table']: r.votes_in.where } : 'nowhere yet: a new sheet is made at the first vote, or give votes_to',
    voters: r.voters,
    leaders: r.leaders.map((id) => r.options.find((o) => o.id === id)!.title),
    options: r.options.map((o) => ({
      id: o.id,
      title: o.title,
      ...(o.description ? { description: o.description } : {}),
      ...(o.url ? { url: o.url } : {}),
      ...(o.image ? { image: o.image } : {}),
      votes: o.votes,
      share: r.voters ? `${Math.round((o.votes / r.voters) * 100)}%` : '0%',
      ...(o.voters ? { voters: o.voters.map((v) => v.name) } : {}),
      ...(o.added_by ? { added_by_a_person: true } : {}),
    })),
    ...(r.problems.length ? { problems: r.problems } : {}),
  }
}

/** What to fix before people vote. */
function checks(item: Item): string[] {
  const d = pollData(item)
  const out = [...pollResults(item, null).problems]
  if (d.options.length < 2) out.push(`It has ${d.options.length} option${d.options.length === 1 ? '' : 's'}; a poll needs at least two${d.open_options ? ' (people may add theirs, but give the first ones)' : ''}.`)
  if (d.multiple && d.max_choices && d.max_choices >= d.options.length) out.push(`max_choices ${d.max_choices} is not below the number of options (${d.options.length}): it limits nothing.`)
  if (d.closes_at && Date.parse(d.closes_at) <= Date.now() && !d.closed) out.push(`closes_at ${d.closes_at} has passed: the poll is closed.`)
  return out
}

export function registerPollTools({ server, actor }: ToolContext) {
  server.registerTool(
    'create_poll',
    {
      description:
        'Make a poll in a space: a question (the title) and options people vote on — one each, or several — with the results live as they vote: counts, shares and who voted for what (unless anonymous). The votes are kept in a spreadsheet or a database table of the space (votes_to; left out, a new sheet of its own), a row per vote, where people see and use them like any other data. For a team decision, a date, a venue, a name, a priority; with open_options, an idea board. People vote; you read the results with read_poll. Read guide topic "polls" first; check it with render_poll.',
      inputSchema: {
        space_id: z.string(),
        title: z.string().describe('The question, as people will read it: "Where should we hold the Q1 offsite?"'),
        options: z.array(option).max(50).describe('The choices, in the order they show.'),
        votes_to: votesTo.optional(),
        ...settings,
      },
    },
    run(async (a: { space_id: string; title: string; options: OptionInput[]; votes_to?: VotesToInput } & Settings) => {
      requireSpace(a.space_id, actor, 'edit')
      const { space_id, title, options: given, votes_to, ...rest } = a
      const options = cleanOptions(given)
      const data = { ...cleanSettings(rest), options }
      const votes = await connectVotes(space_id, actor, title, options.map((o) => o.title), votes_to)
      const item = createPollItem(space_id, actor, title, { ...data, votes })
      return { ...results(item), checks: checks(item) }
    }),
  )

  server.registerTool(
    'read_poll',
    {
      description: 'A poll as it is now, counted from its votes: the question, whether it is open, where the votes are kept, and each option with its id (what update_poll and comment take), its votes, its share of the voters and who voted for it (names; none when anonymous), the leaders and how many people voted; problems with the votes (rows for no option, a votes tab that is gone).',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'poll')
      return results(item)
    }),
  )

  server.registerTool(
    'update_poll',
    {
      description:
        'Change a poll. Any of: title (the question); description, multiple, max_choices, anonymous (before the first vote), open_options, closes_at (null to clear); closed (true ends voting now, false opens it again); add_options; change_options (by id: title, description, image, url; "" clears one — a new title renames its votes too); remove_options (their votes are deleted with them); move_options (to a 0-based place); clear_votes (deletes everyone\'s votes, to start over — only when the person asks); votes_to (where votes go from now on; the votes so far are copied there). Applied in that order. People\'s votes are theirs: never vote for them.',
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        description: z.string().nullable().optional(),
        multiple: z.boolean().optional(),
        max_choices: z.number().int().min(1).nullable().optional(),
        anonymous: z.boolean().optional(),
        open_options: z.boolean().optional(),
        closes_at: z.string().nullable().optional(),
        closed: z.boolean().optional(),
        add_options: z.array(option).optional(),
        change_options: z.array(z.object({ id: z.string(), changes: option.partial() })).optional(),
        remove_options: z.array(z.string()).optional(),
        move_options: z.array(z.object({ id: z.string(), to: z.number().int().min(0) })).optional(),
        clear_votes: z.boolean().optional(),
        votes_to: votesTo.optional(),
      },
    },
    run(async (a: { item_id: string; title?: string; add_options?: OptionInput[]; change_options?: Array<{ id: string; changes: OptionInput }>; remove_options?: string[]; move_options?: Array<{ id: string; to: number }>; clear_votes?: boolean; votes_to?: VotesToInput } & Settings) => {
      const fresh = () => {
        const { item } = requireItem(a.item_id, actor, 'edit')
        expectKind(item, 'poll')
        return item
      }
      const item = fresh()
      const set: Settings = Object.fromEntries((['description', 'multiple', 'max_choices', 'anonymous', 'open_options', 'closes_at', 'closed'] as const).filter((k) => a[k] !== undefined).map((k) => [k, a[k]]))
      const ops: PollOp[] = [
        ...(Object.keys(set).length ? [{ op: 'set' as const, ...set }] : []),
        ...(a.add_options?.length ? [{ op: 'add_options' as const, options: a.add_options }] : []),
        ...(a.change_options ?? []).map((c): PollOp => ({ op: 'change_option', id: c.id, changes: c.changes })),
        ...(a.remove_options?.length ? [{ op: 'remove_options' as const, ids: a.remove_options }] : []),
        ...(a.move_options ?? []).map((m): PollOp => ({ op: 'move_option', id: m.id, to: m.to })),
        ...(a.clear_votes ? [{ op: 'clear_votes' as const }] : []),
      ]
      if (ops.length) applyPollOps(item, ops)
      if (a.title?.trim()) updateItem(item.id, { title: a.title })
      if (a.votes_to) {
        const now = fresh()
        moveVotes(now, await connectVotes(now.space_id, actor, now.title, pollData(now).options.map((o) => o.title), a.votes_to))
      }
      const now = fresh()
      return { ...results(now), checks: checks(now) }
    }),
  )

  server.registerTool(
    'render_poll',
    {
      description: 'See a poll as people do: a screenshot of the question, the options with their pictures, and the results bars as they stand, plus checks (fewer than two options, a closing time passed, a limit that limits nothing, problems with the votes) and errors the page hit.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id }: { item_id: string }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'poll')
        const r = await renderView(item, viewerOf(actor), { params: {}, width: 1280, height: 860, max: 2 })
        const shots = r.images.map((img, i) => ({ caption: `The poll${r.images.length > 1 ? `, part ${i + 1}` : ''}:`, jpeg: img.jpeg }))
        return withImages({ url: itemUrl(PUBLIC_URL, item), checks: checks(item), page_errors: r.page_errors }, shots)
      } catch (err) {
        return failure(err)
      }
    },
  )
}
