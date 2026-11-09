/**
 * Reports: one free-form page an agent lays out from the space's real data — headings and paragraphs,
 * headline numbers, charts and tables, other artifacts of the space shown in the page, pictures and
 * callouts — in any order, side by side or full width on a 12-column page. Nothing in it is a copy:
 * every number, chart and table is read from a spreadsheet range or a database table each time the
 * report is opened, so it changes when they do (the dashboard engine draws them), and an artifact block
 * shows that item itself. The report's own data is only its layout and its words.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { safeAddress } from '../../../shared/wiki-blocks.ts'
import { cleanDashboardLook, cleanTile, type DashboardLook, type Grid, resolveTile, type ResolvedTile, type Tile, TILE_KINDS, type TileKind, tileFromGrid } from '../dashboards/dashboard.ts'
import { context, type Field, type Filter, findField, findTable, passesFilter, recordsOf, tablesOf, type Value, valueText } from '../databases/database.ts'
import { fontHref } from '../design/fonts.ts'
import { getItem, type Item, setItemData } from '../spaces.ts'

/** The data kinds are the dashboard's tiles; the rest are the page's own. */
export const DATA_KINDS = TILE_KINDS.filter((k) => k !== 'text') as Array<Exclude<TileKind, 'text'>>
export const BLOCK_KINDS = ['text', 'callout', 'image', 'artifact', 'divider', ...DATA_KINDS] as const
export type BlockKind = (typeof BLOCK_KINDS)[number]
export const TOTALS = ['sum', 'avg', 'min', 'max', 'count'] as const

/** Where a data block's numbers come from when it is a database table rather than a sheet range. */
export type DatabaseSource = {
  /** The database item, in this space. */
  item: string
  table: string
  /** The fields, in order: the first labels the rows (or is the value, for a number). */
  fields: string[]
  /** One row per value of this field, with `total` of each number field (or the count) in that group. */
  group_by?: string
  total?: (typeof TOTALS)[number]
  filters?: Filter[]
  sort?: Array<{ field: string; desc?: boolean }>
  limit?: number
}

export type Block = {
  id: string
  kind: BlockKind
  /** Columns of 12 it spans; blocks sit side by side in the order given, and wrap. */
  w: number
  /** Starts a new row even if there is room beside the block before it. */
  new_row?: true
  /** text, callout: Markdown. */
  text?: string
  /** image: the picture; caption under it. */
  url?: string
  caption?: string
  /** artifact: the item shown, in this space; link: a row that opens it instead of the item itself. */
  item?: string
  link?: true
  /** Data blocks: the tile's own fields (title, note, sheet, range and the kind's options)… */
  title?: string
  note?: string
  sheet?: string
  range?: string
  compare_range?: string
  compare_label?: string
  better?: 'higher' | 'lower'
  trend_range?: string
  series_in?: 'columns' | 'rows'
  stacked?: boolean
  horizontal?: boolean
  bins?: number
  /** …or a database table instead of sheet and range. */
  database?: DatabaseSource
  /** Height in px; left out, the block is as tall as what it shows (charts 340, items 470). */
  h?: number
  /** Where people put it on the page: column (0–11) and row (8 px each). Left out, it follows the block before it. */
  x?: number
  y?: number
}

export type ReportData = { subtitle?: string; byline?: string; look?: DashboardLook; blocks: Block[] }

export const MAX_BLOCKS = 80
const DEFAULT_W: Record<BlockKind, number> = { text: 12, callout: 12, image: 12, artifact: 12, divider: 12, number: 3, table: 12, pie: 6, sunburst: 6, line: 6, bar: 6, area: 6, histogram: 6, boxplot: 6, scatter: 6, heatmap: 6, treemap: 6, sankey: 12 }

const bad = (message: string) => new HTTPException(400, { message })
const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
const int = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : undefined)
const compact = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T
const isData = (k: BlockKind): k is Exclude<TileKind, 'text'> => (DATA_KINDS as string[]).includes(k)

/** A block's name in a message: its title, or what it is. */
export const blockName = (b: Pick<Block, 'kind' | 'title' | 'text' | 'caption'>) =>
  b.title ?? (b.kind === 'text' || b.kind === 'callout' ? `${b.kind} "${(b.text ?? '').replace(/[#*_>`\n]+/g, ' ').trim().slice(0, 40)}…"` : b.caption ? `image "${b.caption.slice(0, 40)}"` : b.kind)

function cleanSource(raw: unknown, spaceId: string, title: string, kind: BlockKind): DatabaseSource {
  const s = (raw ?? {}) as Record<string, unknown>
  const id = str(s.item, 40)
  const dbItem = id ? getItem(id) : null
  if (!dbItem || dbItem.space_id !== spaceId || dbItem.type !== 'database') throw bad(`"${title}": database.item ${id ?? '(none)'} is not a database in this space. get_space lists the space's items.`)
  const table = findTable(tablesOf(dbItem.id), str(s.table, 120) ?? '')
  const fields = Array.isArray(s.fields) ? s.fields.map((f) => findField(table, String(f)).name) : []
  const group = str(s.group_by, 120)
  const total = TOTALS.includes(s.total as never) ? (s.total as DatabaseSource['total']) : undefined
  if (s.total !== undefined && !total) throw bad(`"${title}": database.total is one of ${TOTALS.join(', ')}.`)
  const group_by = group ? findField(table, group).name : undefined
  if (!fields.length && !(total === 'count')) throw bad(`"${title}": database.fields lists the fields it reads, in order (or give total "count" to count records).`)
  const numberOf = (name: string) => table.fields.find((f) => f.name === name)!.type === 'number'
  if (group_by && total !== 'count' && !fields.some((f) => f !== group_by && numberOf(f))) throw bad(`"${title}": grouped by ${group_by}, it needs a number field in database.fields to total, or total "count".`)
  if (kind === 'number' && !group_by && total !== 'count' && fields[0] && !numberOf(fields[0])) throw bad(`"${title}": a number block reads a number field (${fields[0]} is ${table.fields.find((f) => f.name === fields[0])!.type}).`)
  const filters = Array.isArray(s.filters)
    ? (s.filters as Array<Record<string, unknown>>).map((f) => ({ field: findField(table, String(f.field)).name, op: f.op as Filter['op'], ...(f.value !== undefined ? { value: f.value } : {}) }))
    : undefined
  const sort = Array.isArray(s.sort) ? (s.sort as Array<Record<string, unknown>>).map((x) => ({ field: findField(table, String(x.field)).name, ...(x.desc === true ? { desc: true } : {}) })) : undefined
  return compact({ item: dbItem.id, table: table.name, fields, group_by, total, filters: filters?.length ? filters : undefined, sort: sort?.length ? sort : undefined, limit: int(s.limit, 1, 500) })
}

/** A block as given, checked: its kind's fields, and that what it reads or shows is in this space. */
export function cleanBlock(raw: Record<string, unknown>, spaceId: string, reportId: string | null, id = typeof raw.id === 'string' && raw.id ? raw.id : `rb_${nanoid(8)}`): Block {
  const kind = raw.kind as BlockKind
  if (!BLOCK_KINDS.includes(kind)) throw bad(`A block has kind "${String(raw.kind)}"; use one of ${BLOCK_KINDS.join(', ')}.`)
  const w = int(raw.w, 1, 12) ?? DEFAULT_W[kind]
  const x = int(raw.x, 0, 11)
  const y = int(raw.y, 0, 100000)
  const base: Block = { id, kind, w: x !== undefined ? Math.min(w, 12 - x) : w, new_row: raw.new_row === true ? true : undefined, x, y: x !== undefined ? y : undefined, h: int(raw.h, 40, 3000) }
  if (kind === 'divider') return compact(base)
  if (kind === 'text' || kind === 'callout') {
    // People may clear a block's words and type new ones; an empty block shows nothing on the public page.
    if (typeof raw.text !== 'string') throw bad(`A ${kind} block needs text (Markdown).`)
    return { ...compact(base), text: raw.text.replace(/\s+$/, '').slice(0, 20000) }
  }
  if (kind === 'image') {
    const url = str(raw.url, 2000)
    if (!url || !safeAddress(url)) throw bad(`An image block needs url: a full https:// address, or the url add_asset returned.`)
    return compact({ ...base, url, caption: str(raw.caption, 300) })
  }
  if (kind === 'artifact') {
    const itemId = str(raw.item, 40)
    const other = itemId ? getItem(itemId) : null
    if (!other || other.space_id !== spaceId) throw bad(`An artifact block's item ${itemId ?? '(none)'} is not an item in this space. get_space lists them.`)
    if (other.id === reportId) throw bad('A report can\'t show itself.')
    return compact({ ...base, item: other.id, link: raw.link === true ? true : undefined })
  }
  // A data block: the dashboard's tile checks, reading a sheet range or a database table.
  const title = str(raw.title, 120)
  if (!title) throw bad(`Every ${kind} block needs a title.`)
  if (raw.database !== undefined && raw.database !== null && raw.database !== '') {
    const database = cleanSource(raw.database, spaceId, title, kind)
    const block: Block = compact({
      ...base,
      title,
      note: str(raw.note, 200),
      database,
      series_in: kind === 'line' || kind === 'bar' || kind === 'area' ? (raw.series_in === 'rows' ? 'rows' as const : undefined) : undefined,
      stacked: (kind === 'bar' || kind === 'area') && raw.stacked === true ? true : undefined,
      horizontal: kind === 'bar' && raw.horizontal === true ? true : undefined,
      bins: kind === 'histogram' ? int(raw.bins, 2, 50) : undefined,
    })
    // What can't be read is an error now, while the agent is here to fix it.
    const r = resolveBlock(block)
    if ('error' in r && r.error) throw bad(`"${title}": ${r.error}`)
    return block
  }
  const tile = cleanTile({ ...raw, kind, title, x: 0, y: 0, w, h: undefined }, spaceId, id)
  return compact({
    ...base,
    title: tile.title,
    note: tile.note,
    sheet: tile.sheet,
    range: tile.range,
    compare_range: tile.compare_range,
    compare_label: tile.compare_label,
    better: tile.better,
    trend_range: tile.trend_range,
    series_in: tile.series_in,
    stacked: tile.stacked,
    horizontal: tile.horizontal,
    bins: tile.bins,
  })
}

export function cleanBlocks(raw: Array<Record<string, unknown>>, spaceId: string, reportId: string | null): Block[] {
  if (raw.length > MAX_BLOCKS) throw bad(`A report holds up to ${MAX_BLOCKS} blocks.`)
  return raw.map((b) => cleanBlock(b, spaceId, reportId))
}

export function reportData(item: Item): ReportData {
  const d = item.data as Partial<ReportData>
  return {
    subtitle: typeof d.subtitle === 'string' ? d.subtitle : undefined,
    byline: typeof d.byline === 'string' ? d.byline : undefined,
    look: d.look && typeof d.look === 'object' ? d.look : undefined,
    blocks: Array.isArray(d.blocks) ? d.blocks : [],
  }
}

export const cleanReportLook = cleanDashboardLook

export function saveReport(item: Item, data: ReportData) {
  if (data.blocks.length > MAX_BLOCKS) throw bad(`A report holds up to ${MAX_BLOCKS} blocks.`)
  setItemData(item.id, compact({ subtitle: data.subtitle?.slice(0, 400) || undefined, byline: data.byline?.slice(0, 200) || undefined, look: data.look, blocks: data.blocks }))
}

/** A change to a report's blocks, as agents and people make it: each step checks what it is given. */
export type BlocksEdit = {
  /** New blocks, after the block `after` names (default: at the end). */
  add?: Array<Record<string, unknown>>
  after?: string
  /** By id: the fields given replace those fields; "" or null clears one. */
  change?: Array<Record<string, unknown> & { id: string }>
  remove?: string[]
  /** Every id once, in the new order. */
  order?: string[]
}

export function editBlocks(item: Item, data: ReportData, edit: BlocksEdit): { blocks: Block[]; added: Block[] } {
  let blocks: Block[] = [...data.blocks]
  let added: Block[] = []
  if (edit.add?.length) {
    added = cleanBlocks(edit.add, item.space_id, item.id)
    const at = edit.after ? blocks.indexOf(findBlock({ ...data, blocks }, edit.after)) + 1 : blocks.length
    // Added after a block that has a place: right under it, where people see it appear.
    const prev = blocks[at - 1]
    if (prev?.y !== undefined) added = added.map((b, i) => (b.x === undefined ? { ...b, x: 0, y: prev.y! + 1 + i } : b))
    blocks = [...blocks.slice(0, at), ...added, ...blocks.slice(at)]
  }
  for (const c of edit.change ?? []) {
    const old = findBlock({ ...data, blocks }, c.id)
    const merged: Record<string, unknown> = { ...old }
    for (const [k, v] of Object.entries(c)) merged[k] = v === '' && k !== 'text' ? undefined : v === null ? undefined : v
    // A block that now reads a sheet no longer reads a database, and the other way round.
    if (typeof c.sheet === 'string' && c.sheet) merged.database = undefined
    if (c.database && typeof c.database === 'object') merged.sheet = merged.range = merged.compare_range = merged.trend_range = undefined
    const next = cleanBlock(merged, item.space_id, item.id, old.id)
    blocks = blocks.map((b) => (b.id === old.id ? next : b))
  }
  if (edit.remove?.length) {
    for (const id of edit.remove) findBlock({ ...data, blocks }, id)
    blocks = blocks.filter((b) => !edit.remove!.includes(b.id))
  }
  if (edit.order) {
    const byId = new Map(blocks.map((b) => [b.id, b]))
    if (edit.order.length !== blocks.length || edit.order.some((id) => !byId.has(id))) throw bad('The order lists every block id once, in the new order.')
    blocks = edit.order.map((id) => {
      const { x: _x, y: _y, ...rest } = byId.get(id)!
      return rest
    })
  }
  return { blocks, added }
}

/**
 * Tidy: the blocks in their reading order, each row filled to the 12 columns. Rows are as people see them
 * (a block starts a new row when it asks to or doesn't fit); a row that ends short has its blocks widened in
 * proportion, so nothing leaves a gap. The rows then flow on their own, so no block needs to ask for one.
 */
export function tidyBlocks(blocks: Block[]): Block[] {
  const rows: Block[][] = []
  // Reading order is the page's order: top to bottom, then left to right where people placed blocks.
  const placed = blocks.every((b) => b.y !== undefined) ? [...blocks].sort((a, b) => a.y! - b.y! || (a.x ?? 0) - (b.x ?? 0)) : blocks
  for (const b of placed) {
    const row = rows.at(-1)
    const used = row?.reduce((n, x) => n + x.w, 0) ?? 12
    const apart = !!row && b.y !== undefined && row[0].y !== undefined && Math.abs(b.y - row[0].y) >= 4
    if (!row || apart || b.new_row || b.kind === 'divider' || row[0].kind === 'divider' || used + b.w > 12) rows.push([b])
    else row.push(b)
  }
  return rows.flatMap((row) => {
    const sum = row.reduce((n, x) => n + x.w, 0)
    const widths = row.map((x) => Math.max(1, Math.round((x.w * 12) / sum)))
    widths[widths.length - 1] += 12 - widths.reduce((n, w) => n + w, 0)
    return row.map((x, i) => {
      const { new_row: _n, x: _x, y: _y, ...rest } = x
      return { ...rest, w: Math.max(1, Math.min(12, widths[i])) }
    })
  })
}

export function findBlock(data: ReportData, ref: string): Block {
  const b = data.blocks.find((x) => x.id === ref)
  if (!b) throw bad(`No block ${ref} in this report. read_report lists them: ${data.blocks.map((x) => x.id).join(', ') || 'none'}.`)
  return b
}

// ---- a database table as cells ----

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

/**
 * A database table laid out as a sheet range would be — a header row, then a row per record, or per group
 * with each number field totalled — so every kind of block reads it the way it reads a sheet.
 */
export function databaseGrid(src: DatabaseSource, kind: BlockKind): Grid {
  const dbItem = getItem(src.item)
  if (!dbItem || dbItem.type !== 'database') throw new Error('Its database is gone.')
  const table = findTable(tablesOf(dbItem.id), src.table)
  const ctx = context(dbItem)
  const field = (name: string) => findField(table, name)
  const text = (f: Field, v: Value) => (typeof v === 'number' ? formatNumber(f, v) : valueText(f, v, ctx))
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
  const where = `${dbItem.title} · ${table.name}`
  const fields = src.fields.map(field)
  const how = src.total ?? 'sum'
  const numbers = (list: typeof records, f: Field) => list.map(({ get }) => get(f)).filter((v): v is number => typeof v === 'number')

  // One figure: a total over every record that passes, or the first record's value.
  if (kind === 'number' && !src.group_by) {
    const f = fields[0] ?? null
    const value = src.total ? total(how, f && how !== 'count' ? numbers(records, f) : records.map(() => 1)) : f ? records[0]?.get(f) ?? null : null
    const v = typeof value === 'number' ? value : null
    return { range: how, sheet: where, values: [[v]], text: [[v === null ? '' : formatNumber(how === 'count' ? null : f, v)]] }
  }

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
    const shown = order.filter((k) => groups.has(k))
    const totals = how === 'count' ? [] : fields.filter((f) => f.id !== g.id && f.type === 'number')
    const header = [g.name, ...(how === 'count' ? ['Count'] : totals.map((f) => f.name))]
    let rows = shown.map((k) => {
      const list = groups.get(k)!
      const vals = how === 'count' ? [list.length] : totals.map((f) => total(how, numbers(list, f)))
      return { k, vals }
    })
    if (src.limit) rows = rows.slice(0, src.limit)
    return {
      range: `${how} by ${g.name}`,
      sheet: where,
      values: [header, ...rows.map((r) => [r.k, ...r.vals])],
      text: [header, ...rows.map((r) => [r.k, ...r.vals.map((v, i) => (v === null ? '' : formatNumber(how === 'count' ? null : totals[i], v)))])],
    }
  }

  const list = src.limit ? records.slice(0, src.limit) : records.slice(0, 500)
  const header = fields.map((f) => f.name)
  return {
    range: table.name,
    sheet: where,
    values: [header, ...list.map(({ get }) => fields.map((f) => { const v = get(f); return typeof v === 'number' || typeof v === 'boolean' || v === null ? v : valueText(f, v, ctx) }))],
    text: [header, ...list.map(({ get }) => fields.map((f) => text(f, get(f))))],
  }
}

// ---- resolving: what each block shows now ----

/** An artifact block: what it shows, or null when its item is gone. */
export type ArtifactTarget = { id: string; type: Item['type']; title: string } | null
export type ResolvedBlock =
  | (Block & { kind: 'text' | 'callout' | 'image' | 'divider' })
  | (Block & { kind: 'artifact'; target: ArtifactTarget })
  | (Block & ResolvedTile & { data_from?: { kind: 'sheet' | 'database'; id: string; title: string } })

/** The tile a data block is, for the dashboard engine. */
const asTile = (b: Block): Tile => ({ ...b, kind: b.kind as TileKind, title: b.title ?? '', x: 0, y: 0, w: b.w, h: 8 }) as Tile

export function resolveBlock(b: Block): ResolvedBlock {
  if (b.kind === 'artifact') {
    const other = b.item ? getItem(b.item) : null
    return { ...b, kind: 'artifact', target: other ? { id: other.id, type: other.type, title: other.title } : null }
  }
  if (!isData(b.kind)) return b as ResolvedBlock
  const tile = asTile(b)
  if (b.database) {
    const dbItem = getItem(b.database.item)
    try {
      const r = tileFromGrid(tile, databaseGrid(b.database, b.kind))
      return { ...b, ...r, x: b.x, y: b.y, h: b.h, data_from: dbItem ? { kind: 'database', id: dbItem.id, title: dbItem.title } : undefined } as ResolvedBlock
    } catch (err) {
      return { ...b, ...tile, x: b.x, y: b.y, h: b.h, error: (err as Error).message } as ResolvedBlock
    }
  }
  const sheet = b.sheet ? getItem(b.sheet) : null
  return { ...b, ...resolveTile(tile), x: b.x, y: b.y, h: b.h, data_from: sheet ? { kind: 'sheet', id: sheet.id, title: sheet.title } : undefined } as ResolvedBlock
}

/** The report with what each block shows now, and the sheets and databases its numbers come from. */
export function resolveReport(item: Item) {
  const data = reportData(item)
  const blocks = data.blocks.map(resolveBlock)
  const seen = new Map<string, { id: string; title: string; type: 'sheet' | 'database' }>()
  for (const b of blocks) if ('data_from' in b && b.data_from && !seen.has(b.data_from.id)) seen.set(b.data_from.id, { id: b.data_from.id, title: b.data_from.title, type: b.data_from.kind })
  return { subtitle: data.subtitle, byline: data.byline, look: data.look ?? {}, font_href: data.look?.font ? fontHref([data.look.font]) : null, sources: [...seen.values()], blocks }
}

/**
 * The report as its public page shows it: the words, the numbers and the pictures, and nothing of where
 * the numbers come from — no sheets, ranges, tables or problems naming cells. A block that can't be read
 * says only that. An artifact block keeps the item's id; the page links it only if that item is published.
 */
export function publicReport(resolved: ReturnType<typeof resolveReport>) {
  return {
    subtitle: resolved.subtitle,
    byline: resolved.byline,
    look: resolved.look,
    font_href: resolved.font_href,
    sources: [],
    blocks: resolved.blocks.map((b) => {
      const { sheet: _s, range: _r, compare_range: _c, trend_range: _t, database: _d, ...rest } = b as Block & { problems?: string[]; error?: string; data_from?: unknown }
      const { problems: _p, data_from: _f, error, ...out } = rest as typeof rest & { problems?: string[]; error?: string; data_from?: unknown }
      return { ...out, ...(error ? { error: 'This can\'t be shown.' } : {}) }
    }),
  }
}

/** The items a report shows or reads, for copying: its sheets, databases and artifacts. */
export function reportSources(data: ReportData) {
  const sheets = new Set<string>()
  const databases = new Set<string>()
  for (const b of data.blocks) {
    if (b.sheet) sheets.add(b.sheet)
    if (b.database) databases.add(b.database.item)
  }
  return { sheets: [...sheets], databases: [...databases] }
}
