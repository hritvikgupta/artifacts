/**
 * Timelines and roadmaps: phases holding tasks and milestones on dates, with who owns them, how far along
 * they are and what waits on what. The entries live in the item's data; the browser draws them as a Gantt
 * chart (SVAR React Gantt, MIT) and a list by date. People drag bars to new dates, set progress and draw
 * dependencies through small operations applied here.
 */
import { HTTPException } from 'hono/http-exception'
import { type Item, setItemData } from '../spaces.ts'

export const ENTRY_KINDS = ['phase', 'task', 'milestone'] as const
export const STATUSES = ['planned', 'active', 'done', 'at_risk', 'blocked'] as const

export type Entry = {
  /** Its id, what dependencies, edits and comments name: lowercase letters, digits, _ and -. */
  id: string
  title: string
  kind: (typeof ENTRY_KINDS)[number]
  /** YYYY-MM-DD. A milestone is on its start date. */
  start: string
  /** YYYY-MM-DD, the last day (inclusive). A phase with entries in it spans them. */
  end?: string
  /** The phase it belongs to, by id. */
  phase?: string
  /** A phase whose dates were not given: they are its entries' span, worked out again on every change. */
  auto?: boolean
  /** 0–100. */
  progress?: number
  status?: (typeof STATUSES)[number]
  owner?: string
  note?: string
  url?: string
}
/** `to` starts after `from` finishes. */
export type Dependency = { from: string; to: string }
export type TimelineData = { subtitle?: string; entries: Entry[]; dependencies: Dependency[] }

export const MAX_ENTRIES = 200
const ID = /^[a-z0-9][a-z0-9_-]{0,39}$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const bad = (message: string) => new HTTPException(400, { message })
const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
const compact = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T
export const idFrom = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'entry'

/** A real calendar day as YYYY-MM-DD, or an error that says what was given. */
export function day(v: unknown, what: string): string {
  if (typeof v !== 'string' || !DATE.test(v)) throw bad(`${what} must be a date as YYYY-MM-DD (got ${JSON.stringify(v)}).`)
  const d = new Date(`${v}T00:00:00Z`)
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) throw bad(`${what}: ${v} is not a day on the calendar.`)
  return v
}

export function cleanEntry(raw: Record<string, unknown>): Entry {
  const title = str(raw.title, 120)
  if (!title) throw bad('Every entry needs a title.')
  const id = str(raw.id, 40) ?? idFrom(title)
  if (!ID.test(id)) throw bad(`Entry id "${id}" must be lowercase letters, digits, _ and -.`)
  const kind = (raw.kind ?? 'task') as Entry['kind']
  if (!ENTRY_KINDS.includes(kind)) throw bad(`"${title}" has kind "${String(raw.kind)}"; use one of ${ENTRY_KINDS.join(', ')}.`)
  const status = raw.status === undefined ? undefined : (raw.status as Entry['status'])
  if (status !== undefined && !STATUSES.includes(status)) throw bad(`"${title}" has status "${String(raw.status)}"; use one of ${STATUSES.join(', ')}.`)
  // A phase may leave its dates out: it then spans its entries (see spans).
  const auto = kind === 'phase' && (raw.start === undefined || raw.auto === true)
  const start = auto && raw.start === undefined ? '' : day(raw.start, `"${title}" start`)
  let end = kind === 'milestone' || raw.end === undefined ? undefined : day(raw.end, `"${title}" end`)
  if (kind === 'task' && !end) end = start
  if (end && start && end < start) throw bad(`"${title}" ends (${end}) before it starts (${start}).`)
  const progress = typeof raw.progress === 'number' ? Math.round(Math.min(100, Math.max(0, raw.progress))) : undefined
  const url = str(raw.url, 2000)
  if (url && !/^https?:\/\//i.test(url)) throw bad(`"${title}" has url "${url.slice(0, 80)}"; a link starts with http:// or https://.`)
  return compact({
    id,
    title,
    kind,
    start,
    end,
    phase: kind === 'phase' ? undefined : str(raw.phase, 40),
    auto: auto || undefined,
    progress: kind === 'milestone' ? undefined : progress,
    status,
    owner: str(raw.owner, 60),
    note: str(raw.note, 300),
    url,
  })
}

/** A phase without dates of its own (auto) spans exactly its entries; one with dates keeps them, widened to its entries. */
export function spans(entries: Entry[]): Entry[] {
  return entries.map((e) => {
    if (e.kind !== 'phase') return e
    const inside = entries.filter((x) => x.phase === e.id && x.start)
    if (!inside.length) {
      if (!e.start || (e.auto && !e.end)) throw bad(`Phase "${e.title}" has no dates and nothing in it; give it start and end, or put entries in it.`)
      return { ...e, end: e.end ?? e.start }
    }
    const start = inside.map((x) => x.start).sort()[0]
    const end = inside.map((x) => x.end ?? x.start).sort().at(-1)!
    if (e.auto) return { ...e, start, end }
    return { ...e, start: e.start && e.start <= start ? e.start : start, end: e.end && e.end >= end ? e.end : end }
  })
}

export function checkTimeline(d: TimelineData) {
  if (d.entries.length > MAX_ENTRIES) throw bad(`A timeline holds up to ${MAX_ENTRIES} entries.`)
  const ids = new Map<string, Entry>()
  for (const e of d.entries) {
    if (ids.has(e.id)) throw bad(`Two entries have the id "${e.id}".`)
    ids.set(e.id, e)
  }
  for (const e of d.entries) {
    if (!e.phase) continue
    const p = ids.get(e.phase)
    if (!p || p.kind !== 'phase') throw bad(`"${e.title}" is in phase "${e.phase}", which is not a phase here. The phases are: ${d.entries.filter((x) => x.kind === 'phase').map((x) => x.id).join(', ') || 'none'}.`)
  }
  for (const dep of d.dependencies) {
    for (const end of [dep.from, dep.to]) if (!ids.has(end)) throw bad(`A dependency goes ${dep.from} → ${dep.to}, but there is no entry "${end}".`)
    if (dep.from === dep.to) throw bad(`"${dep.from}" cannot depend on itself.`)
  }
  // A loop of dependencies (a waits on b, b waits on a) can never start.
  const next = new Map<string, string[]>()
  for (const dep of d.dependencies) next.set(dep.from, [...(next.get(dep.from) ?? []), dep.to])
  const done = new Set<string>()
  const visit = (id: string, path: string[]) => {
    if (path.includes(id)) throw bad(`The dependencies go round in a loop: ${[...path.slice(path.indexOf(id)), id].join(' → ')}. Remove one of them.`)
    if (done.has(id)) return
    for (const to of next.get(id) ?? []) visit(to, [...path, id])
    done.add(id)
  }
  for (const id of next.keys()) visit(id, [])
}

export function timelineData(item: Item): TimelineData {
  const d = item.data as Partial<TimelineData>
  return { subtitle: typeof d.subtitle === 'string' ? d.subtitle : undefined, entries: Array.isArray(d.entries) ? d.entries : [], dependencies: Array.isArray(d.dependencies) ? d.dependencies : [] }
}

export function saveTimeline(item: Item, d: TimelineData) {
  const next = { ...d, entries: spans(d.entries) }
  checkTimeline(next)
  setItemData(item.id, compact({ subtitle: next.subtitle?.slice(0, 300) || undefined, entries: next.entries, dependencies: next.dependencies }))
}

export function findEntry(d: TimelineData, ref: string | number): Entry {
  const e = typeof ref === 'number' ? d.entries[ref - 1] : d.entries.find((x) => x.id === ref)
  if (!e) throw bad(`No entry ${ref} on this timeline. read_timeline lists them by id.`)
  return e
}

/** An id for a new entry: from its title, made unique on this timeline ("design", "design-2"). */
export function freeId(d: TimelineData, title: string, want?: string): string {
  const base = want ?? idFrom(title)
  if (want || !d.entries.some((e) => e.id === base)) return base
  let n = 2
  while (d.entries.some((e) => e.id === `${base.slice(0, 36)}-${n}`)) n++
  return `${base.slice(0, 36)}-${n}`
}

/** New entries, after the others or at `index` (0 = first); ids left out are made from the titles. */
export function addEntries(d: TimelineData, raws: Array<Record<string, unknown>>, index?: number): TimelineData {
  let next = d
  const added: Entry[] = []
  for (const raw of raws) {
    const e = cleanEntry({ ...raw, id: freeId({ ...next, entries: [...next.entries, ...added] }, String(raw.title ?? ''), typeof raw.id === 'string' && raw.id ? raw.id : undefined) })
    added.push(e)
  }
  const at = index === undefined ? next.entries.length : Math.max(0, Math.min(index, next.entries.length))
  next = { ...next, entries: [...next.entries.slice(0, at), ...added, ...next.entries.slice(at)] }
  return next
}

/** One entry changed: the fields given replace its own, "" (or null) clears one. Dates given for a phase are its own from then on. */
export function changeEntry(d: TimelineData, id: string, fields: Record<string, unknown>): TimelineData {
  const old = findEntry(d, id)
  const merged: Record<string, unknown> = { ...old }
  for (const [k, v] of Object.entries(fields)) if (k !== 'id') merged[k] = v === '' || v === null ? undefined : v
  if (fields.start !== undefined || fields.end !== undefined) delete merged.auto
  const changed = cleanEntry(merged)
  // A phase that becomes a task or milestone lets go of its entries.
  const entries = d.entries.map((e) => (e.id === old.id ? changed : old.kind === 'phase' && changed.kind !== 'phase' && e.phase === old.id ? { ...e, phase: undefined } : e))
  return { ...d, entries }
}

/** Entries taken off with their dependencies; a removed phase's entries stay, outside any phase. */
export function removeEntries(d: TimelineData, ids: string[]): TimelineData {
  for (const id of ids) findEntry(d, id)
  const gone = new Set(ids)
  return {
    ...d,
    entries: d.entries.filter((e) => !gone.has(e.id)).map((e) => (e.phase && gone.has(e.phase) ? { ...e, phase: undefined } : e)),
    dependencies: d.dependencies.filter((x) => !gone.has(x.from) && !gone.has(x.to)),
  }
}

/** An entry put in another phase ("" or null: none) and/or before another entry (null: last). */
export function moveEntry(d: TimelineData, id: string, to: { phase?: string | null; before?: string | null }): TimelineData {
  const e = findEntry(d, id)
  const moved: Entry = to.phase === undefined || e.kind === 'phase' ? e : compact({ ...e, phase: to.phase || undefined })
  const rest = d.entries.filter((x) => x.id !== id)
  if (to.before !== undefined && to.before !== null) findEntry(d, to.before)
  const at = to.before ? rest.findIndex((x) => x.id === to.before) : to.before === null ? rest.length : d.entries.indexOf(e)
  return { ...d, entries: [...rest.slice(0, at), moved, ...rest.slice(at)] }
}

const shiftDay = (v: string, days: number) => new Date(Date.parse(`${v}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)

/** Entries moved by a number of days (negative: earlier), each with everything that waits on it when `withDependents`. */
export function shiftEntries(d: TimelineData, id: string, days: number, withDependents = false): TimelineData {
  findEntry(d, id)
  const ids = new Set([id])
  if (withDependents) {
    const queue = [id]
    while (queue.length) {
      const from = queue.shift()
      for (const dep of d.dependencies) {
        if (dep.from !== from || ids.has(dep.to)) continue
        ids.add(dep.to)
        queue.push(dep.to)
      }
    }
  }
  // A phase moves with its entries.
  for (const e of d.entries) if (e.phase && ids.has(e.phase)) ids.add(e.id)
  return {
    ...d,
    entries: d.entries.map((e) => {
      if (!ids.has(e.id) || (e.kind === 'phase' && e.auto)) return e
      return compact({ ...e, start: shiftDay(e.start, days), end: e.end ? shiftDay(e.end, days) : undefined })
    }),
  }
}

/** What people do on the chart and in the entry form, applied to the timeline as it is now. */
export type Op =
  | { op: 'dates'; id: string; start: string; end?: string }
  | { op: 'progress'; id: string; progress: number }
  | { op: 'link'; from: string; to: string }
  | { op: 'unlink'; from: string; to: string }
  | { op: 'add'; entry: Record<string, unknown>; index?: number }
  | { op: 'change'; id: string; fields: Record<string, unknown> }
  | { op: 'delete'; id: string }
  | { op: 'move'; id: string; phase?: string | null; before?: string | null }

export function applyOps(d: TimelineData, ops: Op[]): TimelineData {
  let next = d
  for (const o of ops) {
    if (o.op === 'dates') {
      const start = day(o.start, 'start')
      const end = o.end === undefined ? undefined : day(o.end, 'end')
      next = { ...next, entries: next.entries.map((e) => (e.id === o.id && e.kind !== 'phase' ? { ...e, start, ...(e.kind === 'milestone' ? {} : { end: end && end >= start ? end : start }) } : e)) }
    } else if (o.op === 'progress') next = { ...next, entries: next.entries.map((e) => (e.id === o.id && e.kind !== 'milestone' ? { ...e, progress: Math.round(Math.min(100, Math.max(0, o.progress))) } : e)) }
    else if (o.op === 'link') {
      if (o.from !== o.to && !next.dependencies.some((x) => x.from === o.from && x.to === o.to)) next = { ...next, dependencies: [...next.dependencies, { from: o.from, to: o.to }] }
    } else if (o.op === 'unlink') next = { ...next, dependencies: next.dependencies.filter((x) => !(x.from === o.from && x.to === o.to)) }
    else if (o.op === 'add') next = addEntries(next, [o.entry], o.index)
    else if (o.op === 'change') next = changeEntry(next, o.id, o.fields)
    else if (o.op === 'delete') next = removeEntries(next, [o.id])
    else next = moveEntry(next, o.id, o)
  }
  return next
}

/** Facts worth fixing before people read it; each says what to change. */
export function timelineChecks(d: TimelineData, today = new Date().toISOString().slice(0, 10)): string[] {
  const out: string[] = []
  if (!d.entries.length) out.push('It has no entries yet.')
  const byId = new Map(d.entries.map((e) => [e.id, e]))
  for (const dep of d.dependencies) {
    const a = byId.get(dep.from)
    const b = byId.get(dep.to)
    if (a && b && b.start <= (a.end ?? a.start)) out.push(`"${b.title}" starts ${b.start}, before "${a.title}" (which it waits on) finishes ${a.end ?? a.start}.`)
  }
  const late = d.entries.filter((e) => e.kind !== 'phase' && (e.end ?? e.start) < today && e.status !== 'done' && (e.progress ?? 0) < 100)
  if (late.length) out.push(`Past their end date and not done: ${late.slice(0, 8).map((e) => `"${e.title}" (${e.end ?? e.start})`).join(', ')}. Mark them done or move them.`)
  const loose = d.entries.filter((e) => e.kind !== 'phase' && !e.phase)
  if (loose.length && d.entries.some((e) => e.kind === 'phase')) out.push(`Not in any phase: ${loose.slice(0, 8).map((e) => `"${e.title}"`).join(', ')}.`)
  const empty = d.entries.filter((e) => e.kind === 'phase' && !d.entries.some((x) => x.phase === e.id))
  if (empty.length) out.push(`Phases with nothing in them: ${empty.map((e) => `"${e.title}"`).join(', ')}.`)
  const long = d.entries.filter((e) => e.kind === 'task' && e.end && (Date.parse(e.end) - Date.parse(e.start)) / 86_400_000 + 1 > 56)
  if (long.length) out.push(`Tasks longer than eight weeks: ${long.slice(0, 6).map((e) => `"${e.title}"`).join(', ')}. Split each into the steps people check off, or make it a phase.`)
  const noOwner = d.entries.filter((e) => e.kind === 'task' && !e.owner).length
  if (noOwner && noOwner === d.entries.filter((e) => e.kind === 'task').length && noOwner > 2) out.push('No task has an owner; say who does each.')
  return out
}
