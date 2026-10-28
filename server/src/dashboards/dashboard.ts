/**
 * Dashboards and reports: tiles on a 12-column grid — headline numbers, charts, tables and text — whose
 * numbers come from ranges in the space's spreadsheets. The tiles live in the item's data; their numbers
 * are read from the sheets each time the dashboard is opened, so a change to a sheet shows on every
 * dashboard that reads it (a saved sheet tells the open tabs; see onSaved below).
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { emitSpace } from '../events.ts'
import { sheets } from '../sheets/engine.ts'
import { getItem, type Item, setItemData } from '../spaces.ts'

export const TILE_KINDS = ['number', 'line', 'bar', 'area', 'pie', 'table', 'text'] as const
export type TileKind = (typeof TILE_KINDS)[number]

export type Tile = {
  id: string
  kind: TileKind
  title: string
  /** A short line under the title: what it counts, the period, the source. */
  note?: string
  /** Where its numbers are: a spreadsheet item in the same space, and a range on it ("Revenue!B2:E14"; no tab = the first). */
  sheet?: string
  range?: string
  /** number: the cell to compare it with ("vs Q3"), and which way is good. */
  compare_range?: string
  compare_label?: string
  better?: 'higher' | 'lower'
  /** number: a row or column of numbers drawn as a small line under it. */
  trend_range?: string
  /** charts: whether each series is a column of the range (default) or a row. */
  series_in?: 'columns' | 'rows'
  /** bar and area: series stacked on each other. */
  stacked?: boolean
  /** bar: bars run sideways (long labels, rankings). */
  horizontal?: boolean
  /** text: Markdown — the report's words between the numbers. */
  text?: string
  x: number
  y: number
  w: number
  h: number
}

export type DashboardData = { subtitle?: string; tiles: Tile[] }

export const COLS = 12
/** Grid rows: a tile h rows tall is h × 28 px plus the 16 px gaps between its rows (8 rows = 336 px). */
export const MAX_ROWS = 24
export const MAX_TILES = 40
/** The size a tile gets when none is given, in grid columns and rows. Number and table tiles are sized by what they show (see fit). */
const DEFAULT_SIZE: Record<TileKind, { w: number; h: number }> = {
  number: { w: 3, h: 3 },
  line: { w: 6, h: 8 },
  bar: { w: 6, h: 8 },
  area: { w: 6, h: 8 },
  pie: { w: 4, h: 8 },
  table: { w: 6, h: 8 },
  text: { w: 12, h: 4 },
}
/** Rows a tile needs to hold `px` of content without empty space under it. */
const rowsFor = (px: number) => Math.ceil((px + 16) / 44)

const bad = (message: string) => new HTTPException(400, { message })
const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
const int = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : undefined)
const compact = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

/** A tile as given, checked: its kind's fields, a sheet in this space for every kind but text. */
export function cleanTile(raw: Record<string, unknown>, spaceId: string, id = typeof raw.id === 'string' && raw.id ? raw.id : `tl_${nanoid(8)}`): Tile {
  const title = str(raw.title, 120)
  if (!title) throw bad('Every tile needs a title.')
  const kind = raw.kind as TileKind
  if (!TILE_KINDS.includes(kind)) throw bad(`Tile "${title}" has kind "${String(raw.kind)}"; use one of ${TILE_KINDS.join(', ')}.`)
  const size = DEFAULT_SIZE[kind]
  const w = int(raw.w, 1, COLS) ?? size.w
  const tile: Tile = {
    id,
    kind,
    title,
    note: str(raw.note, 200),
    x: int(raw.x, 0, COLS - 1) ?? -1,
    y: int(raw.y, 0, 1000) ?? -1,
    w,
    h: int(raw.h, 1, MAX_ROWS) ?? (kind === 'table' ? -1 : size.h),
  }
  if (kind === 'text') {
    tile.text = str(raw.text, 6000)
    if (!tile.text) throw bad(`Text tile "${title}" needs text (Markdown).`)
    return compact(tile)
  }
  tile.sheet = str(raw.sheet, 40)
  tile.range = str(raw.range, 120)
  if (!tile.sheet || !tile.range) throw bad(`Tile "${title}" needs sheet (a spreadsheet's item id in this space) and range ("Tab!B2:E14").`)
  const sheet = getItem(tile.sheet)
  if (!sheet || sheet.space_id !== spaceId || sheet.type !== 'sheet') throw bad(`Tile "${title}": ${tile.sheet} is not a spreadsheet in this space. get_space lists the space's items.`)
  if (kind === 'number') {
    tile.compare_range = str(raw.compare_range, 120)
    tile.compare_label = tile.compare_range ? str(raw.compare_label, 60) : undefined
    tile.better = raw.better === 'higher' || raw.better === 'lower' ? raw.better : undefined
    tile.trend_range = str(raw.trend_range, 120)
  }
  if (kind === 'line' || kind === 'bar' || kind === 'area') tile.series_in = raw.series_in === 'rows' ? 'rows' : undefined
  if (kind === 'bar' || kind === 'area') tile.stacked = raw.stacked === true || undefined
  if (kind === 'bar') tile.horizontal = raw.horizontal === true || undefined
  // A range GridCraft cannot read is an error now, while the agent is here to fix it.
  for (const r of [tile.range, tile.compare_range, tile.trend_range]) if (r) readRange(tile.sheet, r)
  return compact(fit(tile))
}

/**
 * A number tile is as tall as what it shows: its title, the figure and the change (112 px, 3 rows), and
 * the trend line under them (154 px, 4 rows). A table without a height given is as tall as its rows
 * (title, padding and border 54 px, a note 17, the header 32, each row 32.5, up to twenty rows), so neither
 * leaves empty space.
 */
function fit(tile: Tile): Tile {
  if (tile.kind === 'number') return { ...tile, h: tile.trend_range ? 4 : 3 }
  if (tile.kind === 'table' && tile.h === -1) {
    const rows = Math.min(20, Math.max(1, trim(readRange(tile.sheet!, tile.range!)).values.length - 1))
    return { ...tile, h: Math.min(MAX_ROWS, rowsFor(54 + (tile.note ? 17 : 0) + 32 + rows * 32.5)) }
  }
  return tile
}

/**
 * Places the tiles on the grid. A tile keeps its place when it has one that overlaps no tile placed before
 * it. A tile that lost its place to a new size looks for room from its old row down. The rest go below,
 * in rows (see pack).
 */
export function flow(tiles: Tile[]): Tile[] {
  const placed: Tile[] = []
  const taken = (x: number, y: number, w: number, h: number) => placed.some((p) => x < p.x + p.w && p.x < x + w && y < p.y + p.h && p.y < y + h)
  const out: Array<Tile | undefined> = tiles.map((t) => {
    if (t.x < 0 || t.y < 0 || t.x + t.w > COLS || taken(t.x, t.y, t.w, t.h)) return undefined
    placed.push(t)
    return t
  })
  tiles.forEach((t, i) => {
    if (out[i] || t.y < 0) return
    for (let y = t.y; !out[i]; y++) {
      for (let x = 0; x + t.w <= COLS && !out[i]; x++) {
        if (!taken(x, y, t.w, t.h)) {
          out[i] = { ...t, x, y }
          placed.push(out[i])
        }
      }
    }
  })
  const rest = pack(tiles.filter((_, i) => !out[i]), Math.max(0, ...placed.map((p) => p.y + p.h)))
  return tiles.map((t, i) => out[i] ?? rest.shift()!)
}

/**
 * Tiles in reading order, in rows from `top` down: a row takes tiles while they fit in the 12 columns, then
 * is widened to fill them (each tile by its share of the row) and its tiles take the tallest one's height,
 * so no row has empty space at its end or under a shorter tile.
 */
export function pack(tiles: Tile[], top = 0): Tile[] {
  const out: Tile[] = []
  let row: Tile[] = []
  let y = top
  const close = () => {
    if (!row.length) return
    const used = row.reduce((s, t) => s + t.w, 0)
    const share = row.map((t) => ((COLS - used) * t.w) / used)
    const widths = row.map((t, i) => t.w + Math.floor(share[i]))
    let left = COLS - widths.reduce((a, b) => a + b, 0)
    for (const i of row.map((_, i) => i).sort((a, b) => (share[b] % 1) - (share[a] % 1))) if (left-- > 0) widths[i]++
    const h = Math.max(...row.map((t) => t.h))
    let x = 0
    row.forEach((t, i) => {
      out.push({ ...t, x, y, w: widths[i], h })
      x += widths[i]
    })
    y += h
    row = []
  }
  for (const t of tiles) {
    if (row.reduce((s, r) => s + r.w, 0) + t.w > COLS) close()
    row.push(t)
  }
  close()
  return out
}

export function cleanTiles(raw: Array<Record<string, unknown>>, spaceId: string, keep: Tile[] = []): Tile[] {
  if (keep.length + raw.length > MAX_TILES) throw bad(`A dashboard holds up to ${MAX_TILES} tiles.`)
  const tiles = flow([...keep, ...raw.map((t) => cleanTile(t, spaceId))])
  const ids = new Set<string>()
  for (const t of tiles) {
    if (ids.has(t.id)) throw bad(`Two tiles have the id ${t.id}.`)
    ids.add(t.id)
  }
  return tiles
}

export function dashboardData(item: Item): DashboardData {
  const d = item.data as Partial<DashboardData>
  return { subtitle: typeof d.subtitle === 'string' ? d.subtitle : undefined, tiles: Array.isArray(d.tiles) ? d.tiles : [] }
}

export function saveDashboard(item: Item, data: DashboardData) {
  if (data.tiles.length > MAX_TILES) throw bad(`A dashboard holds up to ${MAX_TILES} tiles.`)
  setItemData(item.id, compact({ subtitle: data.subtitle?.slice(0, 300) || undefined, tiles: data.tiles }))
}

export function findTile(data: DashboardData, ref: string | number): Tile {
  const tile = typeof ref === 'number' ? data.tiles[ref - 1] : data.tiles.find((t) => t.id === ref)
  if (!tile) throw bad(`No tile ${ref} on this dashboard. read_dashboard lists them with their ids.`)
  return tile
}

// ---- reading the numbers ----

type Raw = string | number | boolean | null | { error: string }
export type Grid = { range: string; sheet: string; values: Raw[][]; text: string[][] }

/** A range's values and the text people see in those cells ("$1,234", "12%"), read from the sheet as it is now. */
export function readRange(sheetId: string, range: string): Grid {
  const call = (formatted: boolean) => {
    const out = sheets.tool(sheetId, 'dashboard', 'Artifacts', 'read_range', { range, formatted })
    const text = out.result.map((r) => r.text).join('\n')
    if (out.isError) throw bad(`Can't read ${range}: ${text.replace(/^read_range: /, '')}`)
    return JSON.parse(text) as { range: string; sheet: string; values: Raw[][] }
  }
  const values = call(false)
  const text = call(true).values as string[][]
  return { range: values.range, sheet: values.sheet, values: values.values, text }
}

const num = (v: Raw) => (typeof v === 'number' ? v : null)
/** A cell as people see it in the sheet; a number the sheet shows bare ("128400") gets thousands separators. */
const label = (v: Raw, t: string | undefined) => {
  if (typeof v === 'number' && (t === undefined || t === '' || /^-?\d+(\.\d+)?$/.test(t))) return v.toLocaleString('en-US', { maximumFractionDigits: 6 })
  return t !== undefined && t !== '' ? t : v === null ? '' : typeof v === 'object' ? v.error : String(v)
}

export type Series = { name: string; values: Array<number | null>; text: string[] }
/** What a tile shows, from its ranges; `problems` are what a reader would see wrong. */
export type TileData =
  | { kind: 'number'; value: number | null; text: string; compare?: { value: number | null; text: string }; trend?: Array<number | null> }
  | { kind: 'chart'; categories: string[]; series: Series[] }
  | { kind: 'table'; header: string[]; rows: string[][]; numeric: boolean[] }
  | { kind: 'text' }
export type ResolvedTile = Tile & { data?: TileData; error?: string; problems?: string[] }

const transpose = <T,>(m: T[][]) => (m[0] ?? []).map((_, c) => m.map((row) => row[c]))
/** Rows and columns that are empty all the way through are trimmed from the end (a range drawn too big). */
function trim(g: Grid): Grid {
  const empty = (v: Raw) => v === null || v === ''
  let rows = g.values.length
  while (rows > 0 && g.values[rows - 1].every(empty)) rows--
  let cols = g.values[0]?.length ?? 0
  while (cols > 0 && g.values.slice(0, rows).every((r) => empty(r[cols - 1]))) cols--
  return { ...g, values: g.values.slice(0, rows).map((r) => r.slice(0, cols)), text: g.text.slice(0, rows).map((r) => r.slice(0, cols)) }
}

function chartData(tile: Tile, g: Grid): { data: TileData; problems: string[] } {
  let values = g.values
  let text = g.text
  if (tile.series_in === 'rows') [values, text] = [transpose(values), transpose(text)]
  const problems: string[] = []
  // The first row names the series and the first column labels the points, when they are words.
  const hasHeader = values[0]?.slice(1).some((v) => typeof v === 'string') ?? false
  const hasLabels = values.slice(hasHeader ? 1 : 0).some((r) => typeof r[0] === 'string')
  const body = values.slice(hasHeader ? 1 : 0)
  const bodyText = text.slice(hasHeader ? 1 : 0)
  const first = hasLabels ? 1 : 0
  const width = values[0]?.length ?? 0
  const categories = body.map((r, i) => (hasLabels ? label(r[0], bodyText[i]?.[0]) : String(i + 1)))
  const series: Series[] = []
  for (let c = first; c < width; c++) {
    const vals = body.map((r) => num(r[c]))
    const name = hasHeader ? label(values[0][c], text[0]?.[c]) : `Series ${c - first + 1}`
    const bad = body.filter((r) => r[c] !== null && r[c] !== '' && num(r[c]) === null).length
    if (bad) problems.push(`${name}: ${bad} cell${bad === 1 ? '' : 's'} not a number (${body.map((r, i) => (num(r[c]) === null && r[c] !== null && r[c] !== '' ? label(r[c], bodyText[i]?.[c]) : null)).filter(Boolean).slice(0, 3).join(', ')}).`)
    series.push({ name, values: vals, text: body.map((r, i) => (num(r[c]) === null ? '' : label(r[c], bodyText[i]?.[c]))) })
  }
  if (!series.length || series.every((s) => s.values.every((v) => v === null))) problems.push('No numbers to draw: the range needs a column of numbers (with a header row of series names and a first column of labels).')
  if (tile.kind === 'pie' && series.length > 1) problems.push(`A pie shows one series; the range has ${series.length} (${series.map((s) => s.name).join(', ')}). Only the first is drawn.`)
  if (tile.kind === 'pie' && series[0]?.values.some((v) => v !== null && v < 0)) problems.push('A pie cannot show negative values.')
  if (tile.kind !== 'pie' && series.length > 8) problems.push(`${series.length} series; past eight they cannot get their own color. Split the chart or fold the smallest into "Other".`)
  if (tile.kind === 'pie' && categories.length > 5) problems.push(`${categories.length} slices; a pie reads with up to five. Use a bar chart, or fold the smallest into "Other" in the sheet.`)
  return { data: { kind: 'chart', categories, series: tile.kind === 'pie' ? series.slice(0, 1) : series }, problems }
}

export function resolveTile(tile: Tile): ResolvedTile {
  if (tile.kind === 'text') return { ...tile, data: { kind: 'text' } }
  const sheet = tile.sheet ? getItem(tile.sheet) : null
  if (!sheet || sheet.type !== 'sheet') return { ...tile, error: 'Its spreadsheet is gone.' }
  try {
    const g = trim(readRange(sheet.id, tile.range!))
    if (tile.kind === 'number') {
      const problems: string[] = []
      const v = g.values[0]?.[0] ?? null
      if (num(v) === null) problems.push(`${g.sheet}!${g.range.split('!').pop()} is not a number (${label(v, g.text[0]?.[0]) || 'empty'}).`)
      const data: TileData = { kind: 'number', value: num(v), text: label(v, g.text[0]?.[0]) }
      if (tile.compare_range) {
        const c = readRange(sheet.id, tile.compare_range)
        const cv = c.values[0]?.[0] ?? null
        if (num(cv) === null) problems.push(`The compare cell ${tile.compare_range} is not a number.`)
        data.compare = { value: num(cv), text: label(cv, c.text[0]?.[0]) }
      }
      if (tile.trend_range) {
        const t = trim(readRange(sheet.id, tile.trend_range))
        data.trend = t.values.flat().map(num)
        if (data.trend.filter((x) => x !== null).length < 2) problems.push(`The trend ${tile.trend_range} has fewer than two numbers.`)
      }
      return { ...tile, data, problems }
    }
    if (tile.kind === 'table') {
      const header = (g.text[0] ?? []).map(String)
      const rows = g.text.slice(1)
      const numeric = header.map((_, c) => g.values.slice(1).some((r) => typeof r[c] === 'number'))
      const problems = rows.length ? [] : ['The range has a header row and nothing under it.']
      if (rows.length > 50) problems.push(`${rows.length} rows; a table tile shows them all in a scroll. Fifteen or fewer read at a glance.`)
      return { ...tile, data: { kind: 'table', header, rows, numeric }, problems }
    }
    const { data, problems } = chartData(tile, g)
    return { ...tile, data, problems }
  } catch (err) {
    return { ...tile, error: (err as Error).message }
  }
}

/** The tiles with what they show now, and the spreadsheets they read (what people open to see the numbers behind). */
export function resolveDashboard(item: Item) {
  const data = dashboardData(item)
  const sources = [...new Set(data.tiles.map((t) => t.sheet).filter((id): id is string => !!id))]
    .map((id) => getItem(id))
    .filter((s): s is Item => !!s && s.type === 'sheet')
    .map((s) => ({ id: s.id, title: s.title }))
  return { subtitle: data.subtitle, sources, tiles: data.tiles.map(resolveTile) }
}

// A saved sheet tells its space, so open dashboards read their numbers again.
sheets.onSaved((itemId) => {
  const item = getItem(itemId)
  if (item) emitSpace(item.space_id, { type: 'sheet', itemId })
})
