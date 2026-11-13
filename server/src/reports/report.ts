/**
 * Reports: a page of HTML, CSS and JavaScript that shows the space's real data, laid out the way the story
 * needs (an agent writes it, from an Open Design template when one fits). Its sources name where its data
 * comes from — a range of a spreadsheet, a table of a database (filtered, grouped, totalled), or any other
 * item of the space: a dashboard's tiles, a Kanban board's cards, a calendar's events, a poll's results, a
 * timeline, a comparison, a form's responses. Each time the report opens, Artifacts reads them as they are
 * and hands them to the page as `window.ARTIFACTS.data`, so the page always shows the numbers as they are now;
 * nothing in it is a copy. Its files are a live code item (people read and edit them together, with
 * versions), as a working page's are.
 */
import { HTTPException } from 'hono/http-exception'
import { JSDOM } from 'jsdom'
import { composePage, PAGE_ENTRY } from '../../../shared/page-compose.ts'
import type { Actor } from '../auth.ts'
import { inlineImages } from '../assets/images.ts'
import { resolveCalendar } from '../calendars/calendar.ts'
import { readFiles } from '../code/files.ts'
import type { Files } from '../code/versions.ts'
import { compareData } from '../compare/compare.ts'
import { readRange, resolveDashboard } from '../dashboards/dashboard.ts'
import { context, type Field, type Filter, findField, findTable, passesFilter, recordsOf, snapshot, tablesOf, type Value, valueText } from '../databases/database.ts'
import { responses } from '../forms/form.ts'
import { invoiceData } from '../invoices/invoice.ts'
import { itemUrl } from '../items.ts'
import { resolveKanban } from '../kanbans/kanban.ts'
import { publicResults } from '../polls/polls.ts'
import { getItem, type Item, setItemData } from '../spaces.ts'
import { timelineData } from '../timelines/timeline.ts'
import { readBlocks } from '../wiki/wiki.ts'

export const TOTALS = ['sum', 'avg', 'min', 'max', 'count'] as const
export const MAX_SOURCES = 40
/** A source the page gets is at most this much JSON; past it, the source says to read less. */
const MAX_SOURCE_JSON = 600_000

/** A database table read as a sheet range would be: these fields, maybe filtered, sorted, grouped and totalled. */
export type DatabaseSource = {
  /** The database item, in this space. */
  item: string
  table: string
  /** The fields, in order: with group_by, the first labels the groups and the number fields are totalled. */
  fields: string[]
  /** One row per value of this field, with `total` of each number field (or the count) in that group. */
  group_by?: string
  total?: (typeof TOTALS)[number]
  filters?: Filter[]
  sort?: Array<{ field: string; desc?: boolean }>
  limit?: number
}

/** Where one named piece of the report's data comes from. */
export type ReportSource = { name: string; note?: string } & ({ sheet: string; range: string } | { database: DatabaseSource } | { item: string })

export type ReportData = { sources: ReportSource[] }

const bad = (message: string) => new HTTPException(400, { message })
const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
const int = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : undefined)
const compact = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T
const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,59}$/

/** Kinds a report can read whole, as an `item` source. */
export const ITEM_SOURCE_KINDS = ['dashboard', 'kanban', 'calendar', 'poll', 'timeline', 'compare', 'form', 'invoice', 'wiki', 'database', 'map', 'catalog', 'diagram', 'stock', 'weather'] as const

function cleanDatabaseSource(raw: unknown, spaceId: string, name: string): DatabaseSource {
  const s = (raw ?? {}) as Record<string, unknown>
  const id = str(s.item, 40)
  const dbItem = id ? getItem(id) : null
  if (!dbItem || dbItem.space_id !== spaceId || dbItem.type !== 'database') throw bad(`Source "${name}": database.item ${id ?? '(none)'} is not a database in this space. get_space lists the space's items.`)
  const table = findTable(tablesOf(dbItem.id), str(s.table, 120) ?? '')
  const fields = Array.isArray(s.fields) ? s.fields.map((f) => findField(table, String(f)).name) : []
  const total = TOTALS.includes(s.total as never) ? (s.total as DatabaseSource['total']) : undefined
  if (s.total !== undefined && !total) throw bad(`Source "${name}": database.total is one of ${TOTALS.join(', ')}.`)
  const group = str(s.group_by, 120)
  const group_by = group ? findField(table, group).name : undefined
  if (!fields.length && total !== 'count') throw bad(`Source "${name}": database.fields lists the fields it reads, in order (or give total "count" to count records).`)
  const numberOf = (n: string) => table.fields.find((f) => f.name === n)!.type === 'number'
  if (group_by && total !== 'count' && !fields.some((f) => f !== group_by && numberOf(f))) throw bad(`Source "${name}": grouped by ${group_by}, it needs a number field in database.fields to total, or total "count".`)
  const filters = Array.isArray(s.filters)
    ? (s.filters as Array<Record<string, unknown>>).map((f) => ({ field: findField(table, String(f.field)).name, op: f.op as Filter['op'], ...(f.value !== undefined ? { value: f.value } : {}) }))
    : undefined
  const sort = Array.isArray(s.sort) ? (s.sort as Array<Record<string, unknown>>).map((x) => ({ field: findField(table, String(x.field)).name, ...(x.desc === true ? { desc: true } : {}) })) : undefined
  return compact({ item: dbItem.id, table: table.name, fields, group_by, total, filters: filters?.length ? filters : undefined, sort: sort?.length ? sort : undefined, limit: int(s.limit, 1, 5000) })
}

/** One source as given, checked: a unique name, and that what it reads is in this space and can be read now. */
export function cleanSource(raw: Record<string, unknown>, spaceId: string, reportId: string | null): ReportSource {
  const name = str(raw.name, 60)
  if (!name || !NAME.test(name)) throw bad(`Every source needs a name the page uses in JavaScript: letters, digits and "_", starting with a letter (window.ARTIFACTS.data.${'revenue'}). Got "${String(raw.name ?? '')}".`)
  const note = str(raw.note, 300)
  const given = ['sheet', 'database', 'item'].filter((k) => raw[k] !== undefined && raw[k] !== null && raw[k] !== '')
  if (given.length !== 1) throw bad(`Source "${name}" reads exactly one of: sheet (with range), database (a table), item (another item of the space).`)
  let src: ReportSource
  if (given[0] === 'sheet') {
    const sheetId = str(raw.sheet, 40)
    const sheet = sheetId ? getItem(sheetId) : null
    if (!sheet || sheet.space_id !== spaceId || sheet.type !== 'sheet') throw bad(`Source "${name}": sheet ${sheetId} is not a spreadsheet in this space.`)
    const range = str(raw.range, 200)
    if (!range) throw bad(`Source "${name}": give range, as the sheet names it: "Revenue!A1:E13" (a header row, then the rows).`)
    src = compact({ name, note, sheet: sheet.id, range })
  } else if (given[0] === 'database') {
    src = compact({ name, note, database: cleanDatabaseSource(raw.database, spaceId, name) })
  } else {
    const id = str(raw.item, 40)
    const other = id ? getItem(id) : null
    if (!other || other.space_id !== spaceId) throw bad(`Source "${name}": item ${id} is not an item in this space. get_space lists them.`)
    if (other.id === reportId || other.type === 'report') throw bad(`Source "${name}": a report reads the items a report is made from, not a report.`)
    if (other.type === 'sheet') throw bad(`Source "${name}": a spreadsheet is read by range: { name, sheet: "${other.id}", range: "Sheet1!A1:D20" }.`)
    if (!(ITEM_SOURCE_KINDS as readonly string[]).includes(other.type)) throw bad(`Source "${name}": a ${other.type} can't be read as data; a report reads ${ITEM_SOURCE_KINDS.join(', ')}, and sheets by range.`)
    src = compact({ name, note, item: other.id })
  }
  // What can't be read is an error now, while the agent is here to fix it.
  const v = resolveSource(src)
  if ('error' in v) throw bad(`Source "${name}": ${v.error}`)
  return src
}

export function cleanSources(raw: Array<Record<string, unknown>>, spaceId: string, reportId: string | null): ReportSource[] {
  if (raw.length > MAX_SOURCES) throw bad(`A report reads up to ${MAX_SOURCES} sources.`)
  const out = raw.map((s) => cleanSource(s, spaceId, reportId))
  const names = out.map((s) => s.name)
  const twice = names.find((n, i) => names.indexOf(n) !== i)
  if (twice) throw bad(`Two sources are called "${twice}"; each name is used once.`)
  return out
}

export function reportData(item: Item): ReportData {
  const d = item.data as Partial<ReportData>
  return { sources: Array.isArray(d.sources) ? d.sources : [] }
}

export function saveReportSources(item: Item, sources: ReportSource[]) {
  setItemData(item.id, { ...item.data, sources })
}

// ---- reading a source ----

/** A number as its field shows it: currency, percent, or plain with its decimals. */
function formatNumber(field: Field | null, v: number): string {
  const d = field?.decimals
  if (field?.format === 'currency') {
    try {
      return v.toLocaleString('en-US', { style: 'currency', currency: field.currency || 'USD', maximumFractionDigits: d ?? 0, minimumFractionDigits: d ?? 0 })
    } catch {
      return v.toLocaleString('en-US', { maximumFractionDigits: d ?? 2 })
    }
  }
  if (field?.format === 'percent') return `${(v * 100).toLocaleString('en-US', { maximumFractionDigits: d ?? 1 })}%`
  return v.toLocaleString('en-US', { maximumFractionDigits: d ?? 2 })
}

function total(kind: NonNullable<DatabaseSource['total']>, values: number[]): number | null {
  if (kind === 'count') return values.length
  if (!values.length) return null
  if (kind === 'sum') return values.reduce((a, b) => a + b, 0)
  if (kind === 'avg') return values.reduce((a, b) => a + b, 0) / values.length
  return kind === 'min' ? Math.min(...values) : Math.max(...values)
}

type Cell = string | number | boolean | null
/** A table of data as the page gets it: a header, the rows (numbers as numbers), the rows as people see them, and each row as an object. */
type Table = { columns: string[]; rows: Cell[][]; text: string[][]; records: Array<Record<string, Cell>> }

const tableOf = (values: unknown[][], text: string[][]): Table => {
  const columns = (text[0] ?? []).map((h, i) => String(h || values[0]?.[i] || `Column ${i + 1}`))
  const rows = values.slice(1).map((r) => columns.map((_, i) => {
    const v = r[i]
    return v === undefined ? null : v !== null && typeof v === 'object' ? String((v as { error?: string }).error ?? '') : (v as Cell)
  }))
  // A number the sheet shows bare ("128400") gets thousands separators, as a dashboard shows it.
  const shown = (v: Cell, t: string | undefined) => (typeof v === 'number' && (t === undefined || t === '' || /^-?\d+(\.\d+)?$/.test(t)) ? v.toLocaleString('en-US', { maximumFractionDigits: 6 }) : (t ?? (v === null ? '' : String(v))))
  return { columns, rows, text: rows.map((r, ri) => columns.map((_, i) => shown(r[i], text[ri + 1]?.[i]))), records: rows.map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i]]))) }
}

/** A database table read as a sheet range would be: a header, then a row per record, or per group with each number field totalled. */
function databaseTable(src: DatabaseSource): Table & { total?: number | null; total_text?: string } {
  const dbItem = getItem(src.item)
  if (!dbItem || dbItem.type !== 'database') throw new Error('Its database is gone.')
  const table = findTable(tablesOf(dbItem.id), src.table)
  const ctx = context(dbItem)
  const field = (name: string) => findField(table, name)
  let records = recordsOf(table.id).map((r) => ({ r, get: (f: Field) => r.values[f.id] ?? null }))
  for (const flt of src.filters ?? []) {
    const f = field(flt.field)
    records = records.filter(({ get }) => passesFilter(flt, f, get(f), valueText(f, get(f), ctx)))
  }
  for (const s of [...(src.sort ?? [])].reverse()) {
    const f = field(s.field)
    records = [...records].sort((a, b) => {
      const x = a.get(f)
      const y = b.get(f)
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : valueText(f, x, ctx).localeCompare(valueText(f, y, ctx), 'en', { numeric: true })
      return s.desc ? -c : c
    })
  }
  const fields = src.fields.map(field)
  const how = src.total ?? 'sum'
  const numbers = (list: typeof records, f: Field) => list.map(({ get }) => get(f)).filter((v): v is number => typeof v === 'number')
  const cell = (f: Field, v: Value): Cell => (typeof v === 'number' || typeof v === 'boolean' || v === null ? v : valueText(f, v, ctx))
  const shown = (f: Field | null, v: Value): string => (v === null ? '' : typeof v === 'number' ? formatNumber(f, v) : f ? valueText(f, v, ctx) : String(v))

  if (src.group_by) {
    const g = field(src.group_by)
    const order: string[] = [...(g.type === 'select' ? (g.choices ?? []) : [])]
    const groups = new Map<string, typeof records>()
    for (const rec of records) {
      const key = valueText(g, rec.get(g), ctx) || '(none)'
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push(rec)
      if (!order.includes(key)) order.push(key)
    }
    const totals = how === 'count' ? [] : fields.filter((f) => f.id !== g.id && f.type === 'number')
    const header = [g.name, ...(how === 'count' ? ['Count'] : totals.map((f) => f.name))]
    let rows = order.filter((k) => groups.has(k)).map((k) => {
      const list = groups.get(k)!
      return [k, ...(how === 'count' ? [list.length] : totals.map((f) => total(how, numbers(list, f))))] as Cell[]
    })
    if (src.limit) rows = rows.slice(0, src.limit)
    const text = [header, ...rows.map((r) => r.map((v, i) => (i === 0 ? String(v) : v === null ? '' : formatNumber(how === 'count' ? null : totals[i - 1], v as number))))]
    return tableOf([header, ...rows], text)
  }
  const list = records.slice(0, src.limit ?? 5000)
  const header = fields.map((f) => f.name)
  const out: Table & { total?: number | null; total_text?: string } = tableOf(
    [header, ...list.map(({ get }) => fields.map((f) => cell(f, get(f))))],
    [header, ...list.map(({ get }) => fields.map((f) => shown(f, get(f))))],
  )
  if (src.total) {
    // The total is of the first number field named (a count needs none).
    const f = fields.find((x) => x.type === 'number') ?? null
    const t = total(how, f && how !== 'count' ? numbers(records, f) : records.map(() => 1))
    out.total = t
    out.total_text = t === null ? '' : formatNumber(how === 'count' ? null : f, t)
  }
  return out
}

/** Another item of the space as data: what it shows, read as it is now. */
function itemContent(item: Item): unknown {
  switch (item.type) {
    case 'dashboard': {
      const d = resolveDashboard(item)
      return { subtitle: d.subtitle, tiles: d.tiles.map(({ id: _id, x: _x, y: _y, w: _w, h: _h, sheet: _s, range: _r, compare_range: _c, trend_range: _t, ...t }) => t) }
    }
    case 'kanban':
      return resolveKanban(item)
    case 'calendar':
      return resolveCalendar(item)
    case 'poll':
      return { ...(item.data as object), results: publicResults(item) }
    case 'timeline':
      return timelineData(item)
    case 'compare':
      return compareData(item)
    case 'form':
      return { form: item.data, responses: responses(item.id).map((r) => ({ by: r.user_name, at: new Date(r.created_at).toISOString(), answers: r.data })) }
    case 'invoice':
      return invoiceData(item)
    case 'wiki':
      return { blocks: readBlocks(item.id) }
    case 'database':
      return snapshot(item)
    default:
      return item.data
  }
}

export type SourceValue =
  | ({ kind: 'sheet'; from: string; range: string } & Table)
  | ({ kind: 'database'; from: string; table: string } & Table)
  | { kind: Item['type']; from: string; content: unknown }

export function resolveSource(src: ReportSource): SourceValue | { error: string } {
  try {
    let v: SourceValue
    if ('sheet' in src) {
      const sheet = getItem(src.sheet)
      if (!sheet || sheet.type !== 'sheet') return { error: 'Its spreadsheet is gone.' }
      const grid = readRange(sheet.id, src.range)
      v = { kind: 'sheet', from: sheet.title, range: grid.range, ...tableOf(grid.values as unknown[][], grid.text) }
    } else if ('database' in src) {
      const dbItem = getItem(src.database.item)
      if (!dbItem) return { error: 'Its database is gone.' }
      v = { kind: 'database', from: dbItem.title, table: src.database.table, ...databaseTable(src.database) }
    } else {
      const other = getItem(src.item)
      if (!other) return { error: 'That item is gone.' }
      v = { kind: other.type, from: other.title, content: itemContent(other) }
    }
    const size = JSON.stringify(v).length
    if (size > MAX_SOURCE_JSON) return { error: `It comes to ${Math.round(size / 1000)} KB of data; read less of it (a smaller range, fields, filters, group_by or limit).` }
    return v
  } catch (err) {
    return { error: (err as Error).message }
  }
}

/** Everything the page gets: each source's data by its name, and the ones that could not be read. */
export function resolveReport(item: Item, opts: { links?: boolean } = {}) {
  const { sources } = reportData(item)
  const data: Record<string, SourceValue> = {}
  const errors: Record<string, string> = {}
  const about: Record<string, { reads: string; title: string; url?: string; note?: string }> = {}
  for (const s of sources) {
    const v = resolveSource(s)
    if ('error' in v) errors[s.name] = v.error
    else data[s.name] = v
    const of = getItem('sheet' in s ? s.sheet : 'database' in s ? s.database.item : s.item)
    about[s.name] = compact({
      reads: 'sheet' in s ? `${of?.title ?? 'a sheet'} · ${s.range}` : 'database' in s ? `${of?.title ?? 'a database'} · ${s.database.table}` : `${of?.title ?? 'an item'} (${of?.type ?? 'gone'})`,
      title: of?.title ?? '',
      url: opts.links !== false && of ? itemUrl(process.env.PUBLIC_URL ?? 'http://localhost:5710', of) : undefined,
      note: s.note,
    })
  }
  return { read_at: new Date().toISOString(), data, errors, sources: about }
}

/** What the public page gets: the data, with no links into the space and nothing that names cells. */
export function publicReportData(resolved: ReturnType<typeof resolveReport>) {
  return {
    read_at: resolved.read_at,
    data: resolved.data,
    errors: Object.fromEntries(Object.keys(resolved.errors).map((k) => [k, 'This can\'t be shown.'])),
    sources: Object.fromEntries(Object.entries(resolved.sources).map(([k, s]) => [k, compact({ title: s.title, note: s.note })])),
  }
}

/** The script that gives the page its data: `window.ARTIFACTS`. "<" is written as \u003c so the data can't end the script. */
export const dataScript = (payload: unknown) => `window.ARTIFACTS = ${JSON.stringify(payload).replace(/</g, '\\u003c')};`

/** The report as one HTML document: its files written in, the space's images inlined, and its data set before anything else runs. */
export function composeReport(files: Files, spaceId: string, payload: unknown) {
  const doc = new JSDOM(files[PAGE_ENTRY] ?? '').window.document
  const script = doc.createElement('script')
  script.setAttribute('data-artifacts', 'data')
  script.textContent = dataScript(payload)
  doc.head.prepend(script)
  return inlineImages(composePage(doc, files), spaceId)
}

/** The report as people see it now: its page with the data read as it is. */
export async function reportPage(item: Item, _actor?: Actor) {
  const resolved = resolveReport(item)
  return { html: composeReport(await readFiles(item.id), item.space_id, resolved), resolved }
}

/** The items a report reads, for copying: its sheets and databases. */
export function reportSourceItems(data: ReportData) {
  const sheets = new Set<string>()
  const databases = new Set<string>()
  for (const s of data.sources) {
    if ('sheet' in s) sheets.add(s.sheet)
    if ('database' in s) databases.add(s.database.item)
  }
  return { sheets: [...sheets], databases: [...databases] }
}

/** A starter report someone adds themselves: the standard look, its sources, and how to ask for the report. */
export const STARTER_REPORT = (title: string) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title.replace(/[<&]/g, '')}</title>
  <link rel="stylesheet" href="theme.css">
</head>
<body>
  <main class="report">
    <header>
      <h1>${title.replace(/[<&]/g, '')}</h1>
    </header>
    <p class="lead muted">No report here yet. Ask the agent in the chat: what the report is about, and which sheets, databases or dashboards it should read.</p>
    <ul id="sources" class="muted"></ul>
  </main>
  <script>
    const list = document.getElementById('sources')
    for (const [name, s] of Object.entries(window.ARTIFACTS.sources)) {
      const li = document.createElement('li')
      li.textContent = name + ': ' + s.reads
      list.append(li)
    }
  </script>
</body>
</html>
`
