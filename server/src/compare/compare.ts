/**
 * Comparisons: a few options — products, tools, vendors, plans, candidates — side by side on the same
 * criteria. Each option has a card; the table puts the criteria in rows and the options in columns.
 * Every value is typed by its criterion and can carry where it came from. A comparison lives in its
 * item's data; every change replaces it and tells the open tabs.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { type Item, setItemData } from '../spaces.ts'
import { pagePreviewImage } from './preview.ts'

export const CRITERION_TYPES = ['text', 'number', 'money', 'percent', 'rating', 'yes_no'] as const
export type CriterionType = (typeof CRITERION_TYPES)[number]

export type Criterion = {
  /** Its id in values: lowercase letters, digits and _ ("price", "battery_hours"). */
  key: string
  label: string
  type: CriterionType
  /** Rows with the same group sit together under it: "Pricing", "Performance". */
  group?: string
  /** What a number is in: "GB", "hours", "per month". */
  unit?: string
  /** money: an ISO code, "USD". */
  currency?: string
  /** rating: what it is out of (5 when not given). */
  max?: number
  /** Which way is better, so the table can mark the best in the row. */
  better?: 'higher' | 'lower'
  /** Shown on the cards too, not only in the table. */
  highlight?: boolean
  /** What it means or how it was measured. */
  note?: string
}

export type CellValue = string | number | boolean | null
/** One option's value on one criterion; null is "not found". `image` is a picture of this value: the case, the colour, the screen. */
export type Cell = { value: CellValue; note?: string; source?: string; image?: string }

export type Option = {
  id: string
  title: string
  subtitle?: string
  /** A second label beside the pick's, as reviewers use them: "Budget pick", "Runner-up", "Upgrade pick". */
  badge?: string
  /** Who or what it suits, in a few words: "small teams on a budget". */
  best_for?: string
  image?: string
  url?: string
  link_label?: string
  summary?: string
  pros?: string[]
  cons?: string[]
  /** The one the agent recommends, with `why`. */
  pick?: boolean
  why?: string
  values: Record<string, Cell>
}

export type CompareData = { subtitle?: string; verdict?: string; criteria: Criterion[]; options: Option[] }

export const MAX_OPTIONS = 12
export const MAX_CRITERIA = 40

const bad = (message: string) => new HTTPException(400, { message })
const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
/** A web address, or nothing when none was given; anything else is refused with what was given. */
const web = (v: unknown, what: string) => {
  const s = str(v, 2000)
  if (s && !/^https?:\/\//i.test(s)) throw bad(`${what} "${s.slice(0, 80)}" is not a web address; it starts with http:// or https://.`)
  return s
}
const list = (v: unknown, max: number) => {
  const out = Array.isArray(v) ? v.map((x) => str(x, 200)).filter((x): x is string => !!x).slice(0, max) : []
  return out.length ? out : undefined
}
const compact = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

const KEY = /^[a-z][a-z0-9_]{0,39}$/
export const keyFrom = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'c_$1').slice(0, 40) || 'criterion'

export function cleanCriterion(raw: Record<string, unknown>): Criterion {
  const label = str(raw.label, 80)
  if (!label) throw bad('Every criterion needs a label.')
  const key = str(raw.key, 40) ?? keyFrom(label)
  if (!KEY.test(key)) throw bad(`Criterion key "${key}" must be lowercase letters, digits and _, starting with a letter.`)
  const type = (raw.type ?? 'text') as CriterionType
  if (!CRITERION_TYPES.includes(type)) throw bad(`Criterion "${label}" has type "${String(raw.type)}"; use one of ${CRITERION_TYPES.join(', ')}.`)
  const better = raw.better === 'higher' || raw.better === 'lower' ? raw.better : undefined
  if (better && type === 'text') throw bad(`Criterion "${label}" is text, so it has no better direction; give better only on numbers, money, percents, ratings and yes/no.`)
  if (raw.max !== undefined && raw.max !== null && (typeof raw.max !== 'number' || raw.max <= 0 || raw.max > 100)) throw bad(`Criterion "${label}" has max ${JSON.stringify(raw.max)}; a rating is out of a number from 1 to 100 (5 when left out).`)
  const max = typeof raw.max === 'number' ? raw.max : undefined
  const currency = str(raw.currency, 10)?.toUpperCase()
  if (type === 'money' && currency && !/^[A-Z]{3}$/.test(currency)) throw bad(`Criterion "${label}" has currency "${currency}"; give an ISO code: USD, EUR, GBP, INR.`)
  return compact({
    key,
    label,
    type,
    group: str(raw.group, 60),
    unit: type === 'number' ? str(raw.unit, 30) : undefined,
    currency: type === 'money' ? (currency ?? 'USD') : undefined,
    max: type === 'rating' ? (max ?? 5) : undefined,
    better,
    highlight: raw.highlight === true || undefined,
    note: str(raw.note, 300),
  })
}

export function cleanCriteria(raw: Array<Record<string, unknown>>): Criterion[] {
  if (raw.length > MAX_CRITERIA) throw bad(`A comparison holds up to ${MAX_CRITERIA} criteria.`)
  const out = raw.map(cleanCriterion)
  const keys = new Set<string>()
  for (const c of out) {
    if (keys.has(c.key)) throw bad(`Two criteria have the key "${c.key}".`)
    keys.add(c.key)
  }
  return out
}

/** A value checked against its criterion's type; the error says what the criterion takes. */
function cleanValue(c: Criterion, value: unknown, where: string): CellValue {
  if (value === null || value === undefined) return null
  const need = (what: string) => bad(`${where}: "${c.label}" is ${c.type === 'yes_no' ? 'yes/no' : c.type}, so give ${what}, or null when you did not find it (you gave ${JSON.stringify(value)}).`)
  switch (c.type) {
    case 'text':
      if (typeof value === 'number' || typeof value === 'boolean') return String(value)
      if (typeof value !== 'string' || !value.trim()) throw need('text')
      return value.trim().slice(0, 300)
    case 'yes_no':
      if (typeof value !== 'boolean') throw need('true or false')
      return value
    case 'rating':
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > (c.max ?? 5)) throw need(`a number from 0 to ${c.max ?? 5}`)
      return value
    case 'percent':
      if (typeof value !== 'number' || !Number.isFinite(value)) throw need('a number (12.5 for 12.5%)')
      return value
    default:
      if (typeof value !== 'number' || !Number.isFinite(value)) throw need(c.type === 'money' ? `a number in ${c.currency ?? 'USD'} (19.99)` : 'a number')
      return value
  }
}

/** One cell as given: a bare value, or { value, note, source }. */
export function cleanCell(c: Criterion, raw: unknown, where: string): Cell {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const r = raw as Record<string, unknown>
    return compact({ value: cleanValue(c, r.value, where), note: str(r.note, 200), source: web(r.source, `${where}: the source of "${c.label}"`), image: web(r.image, `${where}: the image of "${c.label}"`) })
  }
  return { value: cleanValue(c, raw, where) }
}

function cleanValues(criteria: Criterion[], raw: unknown, title: string): Record<string, Cell> {
  if (raw === undefined) return {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw bad(`${title}: values is an object of criterion key → value.`)
  const byKey = new Map(criteria.map((c) => [c.key, c]))
  const out: Record<string, Cell> = {}
  for (const [key, v] of Object.entries(raw as Record<string, unknown>)) {
    const c = byKey.get(key)
    if (!c) throw bad(`${title}: no criterion "${key}". The criteria are: ${criteria.map((x) => x.key).join(', ') || 'none yet'}.`)
    out[key] = cleanCell(c, v, title)
  }
  return out
}

export function cleanOption(raw: Record<string, unknown>, criteria: Criterion[], id = typeof raw.id === 'string' && raw.id ? raw.id : `op_${nanoid(8)}`): Option {
  const title = str(raw.title, 120)
  if (!title) throw bad('Every option needs a title.')
  const pick = raw.pick === true
  return compact({
    id,
    title,
    subtitle: str(raw.subtitle, 160),
    badge: str(raw.badge, 24),
    best_for: str(raw.best_for, 80),
    image: web(raw.image, `${title}: image`),
    url: web(raw.url, `${title}: url`),
    link_label: str(raw.link_label, 40),
    summary: str(raw.summary, 600),
    pros: list(raw.pros, 8),
    cons: list(raw.cons, 8),
    pick: pick || undefined,
    why: pick ? str(raw.why, 400) : undefined,
    values: cleanValues(criteria, raw.values, title),
  })
}

export function cleanOptions(raw: Array<Record<string, unknown>>, criteria: Criterion[]): Option[] {
  const out = raw.map((o) => cleanOption(o, criteria))
  checkOptions(out)
  return out
}

/** What every saved comparison holds to: the size limits, unique ids, at most one pick. */
export function checkOptions(options: Option[]) {
  if (options.length > MAX_OPTIONS) throw bad(`A comparison holds up to ${MAX_OPTIONS} options.`)
  const ids = new Set<string>()
  for (const o of options) {
    if (ids.has(o.id)) throw bad(`Two options have the id ${o.id}.`)
    ids.add(o.id)
  }
  const picks = options.filter((o) => o.pick)
  if (picks.length > 1) throw bad(`Only one option can be the pick; ${picks.map((o) => o.title).join(' and ')} both are.`)
}

export function compareData(item: Item): CompareData {
  const d = item.data as Partial<CompareData>
  return {
    subtitle: typeof d.subtitle === 'string' ? d.subtitle : undefined,
    verdict: typeof d.verdict === 'string' ? d.verdict : undefined,
    criteria: Array.isArray(d.criteria) ? d.criteria : [],
    options: Array.isArray(d.options) ? d.options : [],
  }
}

/** Saves a comparison; values for criteria that no longer exist are dropped. The open tabs show the change at once. */
export function saveCompare(item: Item, data: CompareData) {
  if (data.criteria.length > MAX_CRITERIA) throw bad(`A comparison holds up to ${MAX_CRITERIA} criteria.`)
  checkOptions(data.options)
  const keys = new Set(data.criteria.map((c) => c.key))
  const options = data.options.map((o) => ({ ...o, values: Object.fromEntries(Object.entries(o.values).filter(([k]) => keys.has(k))) }))
  setItemData(item.id, compact({ subtitle: data.subtitle?.slice(0, 300) || undefined, verdict: data.verdict?.slice(0, 1000) || undefined, criteria: data.criteria, options }))
}

/** The option a comment or an edit points at: its id, or its number in the comparison's order (1 = first). */
export function findOption(data: CompareData, ref: string | number): Option {
  const option = typeof ref === 'number' ? data.options[ref - 1] : data.options.find((o) => o.id === ref)
  if (!option) throw bad(`No option ${ref} in this comparison. read_compare lists them with their ids.`)
  return option
}

export function findCriterion(data: CompareData, key: string): Criterion {
  const c = data.criteria.find((x) => x.key === key)
  if (!c) throw bad(`No criterion "${key}". The criteria are: ${data.criteria.map((x) => x.key).join(', ') || 'none yet'}.`)
  return c
}

const fieldsOf = (old: object, fields: Record<string, unknown>, keep: string[]) => {
  const merged: Record<string, unknown> = { ...old }
  for (const [k, v] of Object.entries(fields)) if (!keep.includes(k)) merged[k] = v === '' || v === null ? undefined : v
  return merged
}
const at = <T,>(list: T[], items: T[], index?: number) => {
  const i = index === undefined ? list.length : Math.max(0, Math.min(index, list.length))
  return [...list.slice(0, i), ...items, ...list.slice(i)]
}

/** Every value still fits its criterion (after a criterion's type changed), and values of removed criteria go. */
function refit(d: CompareData): CompareData {
  const byKey = new Map(d.criteria.map((c) => [c.key, c]))
  return { ...d, options: d.options.map((o) => ({ ...o, values: Object.fromEntries(Object.entries(o.values).filter(([k]) => byKey.has(k)).map(([k, v]) => [k, cleanCell(byKey.get(k)!, v, o.title)])) })) }
}

/** New criteria, after the others or at `index`; keys left out are made from the labels. */
export function addCriteria(d: CompareData, raws: Array<Record<string, unknown>>, index?: number): CompareData {
  const taken = d.criteria.map((c) => c.key)
  const added = raws.map((raw) => {
    const label = String(raw.label ?? '')
    let key = typeof raw.key === 'string' && raw.key ? raw.key : keyFrom(label)
    if (!(typeof raw.key === 'string' && raw.key)) for (let n = 2; taken.includes(key); n++) key = `${keyFrom(label).slice(0, 36)}_${n}`
    taken.push(key)
    return cleanCriterion({ ...raw, key })
  })
  const criteria = at(d.criteria, added, index)
  cleanCriteria(criteria)
  return { ...d, criteria }
}

/** One criterion changed: the fields given replace its own, "" clears one. Its values must still fit a new type. */
export function changeCriterion(d: CompareData, key: string, fields: Record<string, unknown>): CompareData {
  const old = findCriterion(d, key)
  const next = cleanCriterion(fieldsOf(old, fields, ['key']))
  return refit({ ...d, criteria: d.criteria.map((c) => (c.key === old.key ? next : c)) })
}

export function removeCriteria(d: CompareData, keys: string[]): CompareData {
  for (const k of keys) findCriterion(d, k)
  return refit({ ...d, criteria: d.criteria.filter((c) => !keys.includes(c.key)) })
}

/** A criterion moved before another (null: last). */
export function moveCriterion(d: CompareData, key: string, before: string | null): CompareData {
  const c = findCriterion(d, key)
  if (before) findCriterion(d, before)
  const rest = d.criteria.filter((x) => x.key !== key)
  return { ...d, criteria: at(rest, [c], before ? rest.findIndex((x) => x.key === before) : rest.length) }
}

/** Marking an option the pick moves the pick there: the one before is the pick no more. */
const onePick = (options: Option[], pickId?: string) => (pickId ? options.map((o) => (o.id === pickId || !o.pick ? o : compact({ ...o, pick: undefined, why: undefined }))) : options)

/** New options, after the others or at `index`. */
export function addOptions(d: CompareData, raws: Array<Record<string, unknown>>, index?: number): CompareData {
  const added = raws.map((o) => cleanOption(o, d.criteria))
  const picks = added.filter((o) => o.pick)
  if (picks.length > 1) throw bad(`Only one option can be the pick; ${picks.map((o) => o.title).join(' and ')} both are.`)
  const options = at(onePick(d.options, picks[0]?.id ?? undefined), added, index)
  checkOptions(options)
  return { ...d, options }
}

/** One option changed: fields replace its own ("" clears one), values merge by criterion key. pick: true moves the pick here. */
export function changeOption(d: CompareData, id: string, fields: Record<string, unknown>): CompareData {
  const old = findOption(d, id)
  const merged = fieldsOf(old, fields, ['id', 'values'])
  merged.values = { ...old.values, ...((fields.values as Record<string, unknown>) ?? {}) }
  const next = cleanOption(merged, d.criteria, old.id)
  const options = onePick(d.options.map((o) => (o.id === old.id ? next : o)), next.pick ? next.id : undefined)
  return { ...d, options }
}

export function removeOptions(d: CompareData, ids: string[]): CompareData {
  for (const id of ids) findOption(d, id)
  return { ...d, options: d.options.filter((o) => !ids.includes(o.id)) }
}

/** An option moved before another (null: last). */
export function moveOption(d: CompareData, id: string, before: string | null): CompareData {
  const o = findOption(d, id)
  if (before) findOption(d, before)
  const rest = d.options.filter((x) => x.id !== id)
  return { ...d, options: at(rest, [o], before ? rest.findIndex((x) => x.id === before) : rest.length) }
}

/** One value set (value null: looked and not found), with its note and source. */
export function setValue(d: CompareData, option: string, criterion: string, cell: { value: unknown; note?: unknown; source?: unknown; image?: unknown }): CompareData {
  const o = findOption(d, option)
  const c = findCriterion(d, criterion)
  const value = cleanCell(c, cell, o.title)
  return { ...d, options: d.options.map((x) => (x.id === o.id ? { ...x, values: { ...x.values, [c.key]: value } } : x)) }
}

/** One value taken out: back to not looked at ("—"). */
export function clearValue(d: CompareData, option: string, criterion: string): CompareData {
  const o = findOption(d, option)
  const c = findCriterion(d, criterion)
  return { ...d, options: d.options.map((x) => (x.id === o.id ? { ...x, values: Object.fromEntries(Object.entries(x.values).filter(([k]) => k !== c.key)) } : x)) }
}

/**
 * Options that have a page and no picture get the picture their page offers for previews, when the option
 * is new or its page changed (a picture someone removed stays removed). Returns the titles that got one.
 */
export async function fillImages(before: CompareData | null, d: CompareData): Promise<{ data: CompareData; filled: string[] }> {
  const was = new Map((before?.options ?? []).map((o) => [o.id, o]))
  const want = d.options.filter((o) => o.url && !o.image && (!was.has(o.id) || was.get(o.id)!.url !== o.url))
  if (!want.length) return { data: d, filled: [] }
  const found = new Map((await Promise.all(want.map(async (o) => [o.id, await pagePreviewImage(o.url!)] as const))).filter(([, img]) => img))
  return {
    data: { ...d, options: d.options.map((o) => (found.has(o.id) ? { ...o, image: found.get(o.id) } : o)) },
    filled: d.options.filter((o) => found.has(o.id)).map((o) => o.title),
  }
}

/** What people do in the comparison's forms, applied to it as it is now. */
export type Op =
  | { op: 'add_option'; option: Record<string, unknown>; index?: number }
  | { op: 'change_option'; id: string; fields: Record<string, unknown> }
  | { op: 'delete_option'; id: string }
  | { op: 'move_option'; id: string; before: string | null }
  | { op: 'add_criterion'; criterion: Record<string, unknown>; index?: number }
  | { op: 'change_criterion'; key: string; fields: Record<string, unknown> }
  | { op: 'delete_criterion'; key: string }
  | { op: 'move_criterion'; key: string; before: string | null }
  | { op: 'set_value'; option: string; criterion: string; value: unknown; note?: string; source?: string; image?: string }
  | { op: 'clear_value'; option: string; criterion: string }
  | { op: 'text'; field: 'subtitle' | 'verdict'; text: string }

export function applyOps(d: CompareData, ops: Op[]): CompareData {
  let next = d
  for (const o of ops) {
    if (o.op === 'add_option') next = addOptions(next, [o.option], o.index)
    else if (o.op === 'change_option') next = changeOption(next, o.id, o.fields)
    else if (o.op === 'delete_option') next = removeOptions(next, [o.id])
    else if (o.op === 'move_option') next = moveOption(next, o.id, o.before)
    else if (o.op === 'add_criterion') next = addCriteria(next, [o.criterion], o.index)
    else if (o.op === 'change_criterion') next = changeCriterion(next, o.key, o.fields)
    else if (o.op === 'delete_criterion') next = removeCriteria(next, [o.key])
    else if (o.op === 'move_criterion') next = moveCriterion(next, o.key, o.before)
    else if (o.op === 'set_value') next = setValue(next, o.option, o.criterion, o)
    else if (o.op === 'clear_value') next = clearValue(next, o.option, o.criterion)
    else next = { ...next, [o.field]: o.text.trim() || undefined }
  }
  return next
}

/** The ids of the best option(s) on each criterion that has a better direction; ties all count. */
export function bestByCriterion(data: CompareData): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  for (const c of data.criteria) {
    if (!c.better) continue
    const scored = data.options
      .map((o) => ({ id: o.id, v: o.values[c.key]?.value }))
      .map(({ id, v }) => ({ id, n: typeof v === 'number' ? v : typeof v === 'boolean' ? Number(v) : null }))
      .filter((x): x is { id: string; n: number } => x.n !== null)
    if (scored.length < 2) continue
    const top = c.better === 'higher' ? Math.max(...scored.map((x) => x.n)) : Math.min(...scored.map((x) => x.n))
    const best = scored.filter((x) => x.n === top).map((x) => x.id)
    if (best.length < scored.length) out[c.key] = best
  }
  return out
}

/** What is missing: per criterion, the options with no value yet, those looked up and not found (null), and values with no source. */
export function gaps(data: CompareData) {
  return data.criteria
    .map((c) => ({
      criterion: c.key,
      no_value: data.options.filter((o) => !o.values[c.key]).map((o) => o.title),
      not_found: data.options.filter((o) => o.values[c.key] && o.values[c.key].value === null).map((o) => o.title),
      no_source: data.options.filter((o) => o.values[c.key] && o.values[c.key].value !== null && !o.values[c.key].source).map((o) => o.title),
    }))
    .filter((g) => g.no_value.length || g.not_found.length || g.no_source.length)
}
