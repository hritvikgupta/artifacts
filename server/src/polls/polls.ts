/**
 * Polls: a question (the item's title), its options and people's votes — as Slack's and Teams' polls, or
 * Loop's voting table when people may add options of their own. The question, options and settings live in
 * the item's data; the votes in a spreadsheet tab or a database table of the space (polls/votes.ts), a row per
 * vote, and are counted from there each time the poll is read. Anyone who can comment on a poll votes on it;
 * editors and agents change it.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import type { Actor } from '../auth.ts'
import { emitSpace } from '../events.ts'
import { type Item, listMembers, setItemData } from '../spaces.ts'
import { type NewVote, readVotes, renameVotes, syncChoices, type VoteRow, type VotesPlace, type VotesTo, voterId, voteTime, writeVotes } from './votes.ts'

export type PollOption = {
  id: string
  title: string
  /** A line or two under it: what it means, what it costs, who proposed it. */
  description?: string
  /** A picture of it: an http(s) image, or an upload of the space. */
  image?: string
  /** Its page: a venue, a product, a design, a document. */
  url?: string
  /** Who added it, when people may add options. */
  added_by?: string
}
export type PollData = {
  description?: string
  options: PollOption[]
  /** People may pick more than one option (up to max_choices, when given). */
  multiple?: boolean
  max_choices?: number
  /** Only how many voted for each option shows, never who; the votes' Who is left blank. */
  anonymous?: boolean
  /** Anyone who can vote may add an option (an idea board, Loop's voting table). */
  open_options?: boolean
  /** No more votes: closed by hand, or from closes_at on (ISO time). */
  closed?: boolean
  closes_at?: string
  /** Where the votes are kept. */
  votes?: VotesTo
}

export const MAX_OPTIONS = 50
const bad = (message: string) => new HTTPException(400, { message })
const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const link = (v: unknown, what: string, uploads: boolean) => {
  const s = str(v, 2000)
  if (s === undefined) return undefined
  if (/^https?:\/\/\S+$/i.test(s) || (uploads && /^\/api\/uploads\/f_[\w-]+$/.test(s))) return s
  throw bad(`${what} "${s}" is not ${uploads ? 'an http(s) address or an upload of this space' : 'an http(s) address'}.`)
}

export function pollData(item: Item): PollData {
  const d = item.data as Partial<PollData>
  return {
    ...(typeof d.description === 'string' ? { description: d.description } : {}),
    options: Array.isArray(d.options) ? d.options : [],
    ...(d.multiple ? { multiple: true } : {}),
    ...(d.multiple && typeof d.max_choices === 'number' ? { max_choices: d.max_choices } : {}),
    ...(d.anonymous ? { anonymous: true } : {}),
    ...(d.open_options ? { open_options: true } : {}),
    ...(d.closed ? { closed: true } : {}),
    ...(typeof d.closes_at === 'string' ? { closes_at: d.closes_at } : {}),
    ...(d.votes && typeof d.votes === 'object' ? { votes: d.votes } : {}),
  }
}

/** Open for votes: not closed by hand, and its closing time not passed. */
export const isOpen = (data: PollData) => !data.closed && !(data.closes_at && Date.parse(data.closes_at) <= Date.now())

export function findOption(data: PollData, ref: string | number): PollOption {
  const o = typeof ref === 'number' ? data.options[ref - 1] : (data.options.find((x) => x.id === ref) ?? data.options.find((x) => same(x.title, String(ref))))
  if (!o) throw bad(`No option "${ref}" in this poll. Its options: ${data.options.map((x) => `${x.title} (${x.id})`).join(', ') || 'none'}.`)
  return o
}

export type OptionInput = { title?: string; description?: string | null; image?: string | null; url?: string | null }

/** An option as given, checked; `base` is the option it changes ("" or null clears a field). */
function cleanOption(input: OptionInput, data: PollData, base?: PollOption): PollOption {
  const title = input.title === undefined ? base?.title : str(input.title, 200)
  if (!title) throw bad('Every option needs a title.')
  if (data.options.some((o) => o.id !== base?.id && same(o.title, title))) throw bad(`There is already an option "${title}".`)
  const pick = <K extends 'description' | 'image' | 'url'>(key: K, clean: (v: unknown) => string | undefined) => (input[key] === undefined ? base?.[key] : clean(input[key]))
  const out: PollOption = { id: base?.id ?? `opt_${nanoid(8)}`, title }
  const description = pick('description', (v) => str(v, 1000))
  const image = pick('image', (v) => link(v, 'The picture', true))
  const url = pick('url', (v) => link(v, 'The link', false))
  if (description) out.description = description
  if (image) out.image = image
  if (url) out.url = url
  if (base?.added_by) out.added_by = base.added_by
  return out
}

/** The options as given for a new poll, checked. */
export function cleanOptions(input: OptionInput[]): PollOption[] {
  const data: PollData = { options: [] }
  if (input.length > MAX_OPTIONS) throw bad(`A poll holds up to ${MAX_OPTIONS} options.`)
  for (const o of input) data.options.push(cleanOption(o, data))
  return data.options
}

/** A time to close at: an ISO time, or a day (closing at its end, UTC). */
function closingTime(v: unknown): string | undefined {
  if (v === null || v === undefined || v === '') return undefined
  const s = String(v).trim()
  const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(s) ? `${s}T23:59:59Z` : s)
  if (Number.isNaN(t)) throw bad(`closes_at "${s}" is not a time (give it as 2026-11-05T17:00:00Z, or a day as 2026-11-05).`)
  return new Date(t).toISOString()
}

export type Settings = { description?: string | null; multiple?: boolean; max_choices?: number | null; anonymous?: boolean; open_options?: boolean; closed?: boolean; closes_at?: string | null }

/** A new poll's settings, checked (the same rules as changing them, with no votes yet). */
export function cleanSettings(input: Settings): Omit<PollData, 'options' | 'votes'> {
  const data: PollData = { options: [] }
  applySettings(data, input, [])
  const { options: _o, ...rest } = data
  return rest
}

function applySettings(data: PollData, o: Settings, rows: VoteRow[]) {
  if (o.description !== undefined) data.description = str(o.description, 2000)
  if (o.multiple !== undefined) data.multiple = o.multiple || undefined
  if (o.max_choices !== undefined) data.max_choices = o.max_choices === null ? undefined : Math.max(1, Math.min(MAX_OPTIONS, Math.round(o.max_choices)))
  if (!data.multiple) delete data.max_choices
  // A tighter limit than votes already cast would leave them over it: the votes go first (clear_votes).
  if (o.multiple !== undefined || o.max_choices !== undefined) {
    const most = Math.max(0, ...[...countBy(rows, (r) => r.voter).values()])
    const limit = data.multiple ? (data.max_choices ?? Infinity) : 1
    if (most > limit) throw bad(`Someone picked ${most} options; a poll takes ${limit === 1 ? 'one choice' : `up to ${limit}`} only before votes like that (clear_votes first to start over).`)
  }
  if (o.anonymous !== undefined && !!o.anonymous !== !!data.anonymous && rows.length) {
    throw bad(o.anonymous ? 'People have voted where others could see it; a poll is made anonymous before its first vote (clear_votes first to start over).' : 'People voted anonymously; their names stay unknown, so the poll stays anonymous (clear_votes first to start over).')
  }
  if (o.anonymous !== undefined) data.anonymous = o.anonymous || undefined
  if (o.open_options !== undefined) data.open_options = o.open_options || undefined
  if (o.closed !== undefined) data.closed = o.closed || undefined
  if (o.closes_at !== undefined) data.closes_at = closingTime(o.closes_at)
}

const countBy = <T,>(list: T[], key: (x: T) => string) => {
  const m = new Map<string, number>()
  for (const x of list) m.set(key(x), (m.get(key(x)) ?? 0) + 1)
  return m
}

export type PollOp =
  | ({ op: 'set' } & Settings)
  | { op: 'add_options'; options: OptionInput[]; at?: number }
  | { op: 'change_option'; id: string; changes: OptionInput }
  | { op: 'remove_options'; ids: string[] }
  | { op: 'move_option'; id: string; to: number }
  | { op: 'clear_votes' }

/** The votes as they are, or none when the poll has nowhere to keep them yet. */
function votesOf(data: PollData): VoteRow[] {
  return data.votes ? readVotes(data.votes).rows : []
}
function needVotes(data: PollData): VotesTo {
  if (!data.votes) throw bad('This poll has nowhere to keep votes: connect a sheet or a database table (Votes in, or update_poll votes_to).')
  return data.votes
}

/**
 * Applies an editor's (or an agent's) changes in order; returns the ids of options added. The votes follow
 * the options: an option renamed renames its votes, an option removed takes its votes with it.
 */
export function applyPollOps(item: Item, ops: PollOp[]): { added: string[] } {
  const data = pollData(item)
  const rows = votesOf(data)
  const added: string[] = []
  const renamed: Array<[string, string]> = []
  const gone: string[] = []
  let clear = false
  for (const o of ops) {
    if (o.op === 'set') {
      applySettings(data, o, clear ? [] : rows.filter((r) => !gone.some((g) => same(g, r.option))))
    } else if (o.op === 'add_options') {
      if (data.options.length + o.options.length > MAX_OPTIONS) throw bad(`A poll holds up to ${MAX_OPTIONS} options.`)
      const made = o.options.map((x) => {
        const option = cleanOption(x, data)
        data.options.push(option)
        return option
      })
      // In place (at a 0-based position) when asked.
      if (o.at !== undefined) {
        data.options = data.options.filter((x) => !made.includes(x))
        data.options.splice(Math.max(0, Math.min(data.options.length, o.at)), 0, ...made)
      }
      added.push(...made.map((m) => m.id))
    } else if (o.op === 'change_option') {
      const old = findOption(data, o.id)
      const next = cleanOption(o.changes, data, old)
      if (next.title !== old.title) renamed.push([old.title, next.title])
      data.options[data.options.indexOf(old)] = next
    } else if (o.op === 'remove_options') {
      for (const id of o.ids) {
        const old = findOption(data, id)
        data.options = data.options.filter((x) => x !== old)
        gone.push(old.title)
      }
    } else if (o.op === 'move_option') {
      const old = findOption(data, o.id)
      const rest = data.options.filter((x) => x !== old)
      rest.splice(Math.max(0, Math.min(rest.length, o.to)), 0, old)
      data.options = rest
    } else if (o.op === 'clear_votes') {
      clear = true
    }
  }
  if (data.votes) {
    const remove = clear ? rows : rows.filter((r) => gone.some((g) => same(g, r.option)))
    if (remove.length) writeVotes(item.id, data.votes, { remove }, clear ? 'clear votes' : 'remove options')
    for (const [from, to] of renamed) if (!clear) renameVotes(item.id, data.votes, from, to)
  }
  savePoll(item, data)
  if (data.votes) syncChoices(data.votes, data.options.map((x) => x.title))
  emitSpace(item.space_id, { type: 'poll', itemId: item.id })
  return { added }
}

/**
 * Where the votes go from now on. The votes cast so far are copied there (and stay where they were too), so
 * the counts carry on.
 */
export function moveVotes(item: Item, to: VotesTo) {
  const data = pollData(item)
  const before = data.votes ? votesOf(data) : []
  if (before.length) writeVotes(item.id, to, { add: before.map(({ ref: _r, ...v }) => v) }, 'votes copied')
  savePoll(item, { ...data, votes: to })
  syncChoices(to, data.options.map((x) => x.title))
  emitSpace(item.space_id, { type: 'poll', itemId: item.id })
}

export function savePoll(item: Item, data: PollData) {
  setItemData(item.id, {
    ...(data.description ? { description: data.description } : {}),
    options: data.options.map((o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined))),
    ...(data.multiple ? { multiple: true } : {}),
    ...(data.multiple && data.max_choices ? { max_choices: data.max_choices } : {}),
    ...(data.anonymous ? { anonymous: true } : {}),
    ...(data.open_options ? { open_options: true } : {}),
    ...(data.closed ? { closed: true } : {}),
    ...(data.closes_at ? { closes_at: data.closes_at } : {}),
    ...(data.votes ? { votes: data.votes } : {}),
  })
}

/** A person's options in a poll, all at once: what they pick replaces what they had picked ([] takes their votes back). */
export function vote(item: Item, actor: Actor, optionIds: string[]) {
  const data = pollData(item)
  if (!isOpen(data)) throw bad('This poll is closed.')
  const to = needVotes(data)
  const picked = [...new Set(optionIds)].map((id) => findOption(data, id))
  if (!data.multiple && picked.length > 1) throw bad('This poll takes one choice.')
  if (data.multiple && data.max_choices && picked.length > data.max_choices) throw bad(`This poll takes up to ${data.max_choices} choices.`)
  const me = voterId(item.id, actor.user.id)
  const mine = readVotes(to).rows.filter((r) => r.voter === me)
  const had = mine.map((r) => r.option.toLowerCase()).sort().join('\n')
  if (had === picked.map((o) => o.title.toLowerCase()).sort().join('\n')) return
  const at = voteTime()
  const add: NewVote[] = picked.map((o) => ({ at, who: data.anonymous ? '' : actor.user.name, option: o.title, voter: me }))
  writeVotes(item.id, to, { remove: mine, add }, picked.length ? `vote: ${picked.map((o) => o.title).join(', ')}` : 'vote taken back')
  emitSpace(item.space_id, { type: 'poll', itemId: item.id })
}

/** An option someone who can vote adds, when the poll takes people's options. */
export function suggestOption(item: Item, actor: Actor, input: OptionInput): PollOption {
  const data = pollData(item)
  if (!data.open_options) throw bad('This poll does not take new options.')
  if (!isOpen(data)) throw bad('This poll is closed.')
  if (data.options.length >= MAX_OPTIONS) throw bad(`A poll holds up to ${MAX_OPTIONS} options.`)
  const option = { ...cleanOption({ title: input.title, description: input.description }, data), added_by: actor.user.id }
  savePoll(item, { ...data, options: [...data.options, option] })
  if (data.votes) syncChoices(data.votes, [...data.options, option].map((x) => x.title))
  emitSpace(item.space_id, { type: 'poll', itemId: item.id })
  return option
}

type Voter = { id: string; name: string; color: string }

/**
 * The poll as people see it, counted from its votes as they are now: each option with its votes and (unless
 * anonymous) who cast them, the leaders, how many people voted, what `viewer` picked, where the votes are
 * kept, and what is wrong with them (rows for no option, a votes tab that is gone).
 */
export function pollResults(item: Item, viewer: string | null) {
  const data = pollData(item)
  const problems: string[] = []
  let rows: VoteRow[] = []
  let place: VotesPlace | null = null
  if (!data.votes) problems.push('Votes have nowhere to go: connect a sheet or a database table (Votes in).')
  else {
    try {
      ;({ rows, place } = readVotes(data.votes))
    } catch (err) {
      problems.push((err as Error).message)
    }
  }
  const optionOf = (r: VoteRow) => data.options.find((o) => same(o.title, r.option))
  const counted = rows.filter((r) => optionOf(r) && r.voter)
  const stray = rows.filter((r) => !optionOf(r) || !r.voter)
  if (stray.length) problems.push(`${stray.length} row${stray.length === 1 ? '' : 's'} of the votes ${stray.length === 1 ? 'is' : 'are'} not counted: ${[...new Set(stray.map((r) => (r.voter ? `"${r.option || 'no option'}" is not an option` : 'no Voter ID')))].slice(0, 3).join('; ')}.`)
  // One vote per person and option, however many rows say it.
  const seen = new Set<string>()
  const votes = counted.filter((r) => {
    const k = `${r.voter}\n${optionOf(r)!.id}`
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
  const members = new Map(listMembers(item.space_id).map((m) => [voterId(item.id, m.id), m]))
  const by = new Map<string, Voter[]>()
  for (const r of votes) {
    const m = members.get(r.voter)
    const id = optionOf(r)!.id
    by.set(id, [...(by.get(id) ?? []), { id: m?.id ?? r.voter, name: r.who || m?.name || 'Someone', color: m?.color ?? '#8a8f98' }])
  }
  const options = data.options.map((o) => ({ ...o, votes: by.get(o.id)?.length ?? 0, ...(data.anonymous ? {} : { voters: by.get(o.id) ?? [] }) }))
  const top = Math.max(0, ...options.map((o) => o.votes))
  const me = viewer ? voterId(item.id, viewer) : null
  const { votes: _to, ...settings } = data
  return {
    ...settings,
    open: isOpen(data),
    voters: new Set(votes.map((r) => r.voter)).size,
    votes_cast: votes.length,
    options,
    leaders: top ? options.filter((o) => o.votes === top).map((o) => o.id) : [],
    mine: me ? [...new Set(votes.filter((r) => r.voter === me).map((r) => optionOf(r)!.id))] : [],
    votes_in: place,
    problems,
  }
}

/** The counts only, as a published page shows them: nobody's name leaves the space. */
export function publicResults(item: Item) {
  const r = pollResults(item, null)
  return { voters: r.voters, votes: r.votes_cast, leaders: r.leaders, open: r.open, counts: Object.fromEntries(r.options.map((o) => [o.id, o.votes])) }
}
