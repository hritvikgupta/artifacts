/**
 * Dashboards and reports: tiles on a 12-column grid — headline numbers, charts, tables and text — whose
 * numbers come from ranges in the space's spreadsheets. The chart kinds are the forms the data-visualization
 * skill picks by question (guides/dashboards.md); the web app draws them with ECharts. The tiles live in the item's data; their numbers
 * are read from the sheets each time the dashboard is opened, so a change to a sheet shows on every
 * dashboard that reads it (a saved sheet tells the open tabs; see onSaved below).
 */
import { bin, quantile, thresholdSturges } from 'd3-array'
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { fontHref, googleFamily } from '../design/fonts.ts'
import { emitSpace } from '../events.ts'
import { sheets } from '../sheets/engine.ts'
import { getItem, type Item, setItemData } from '../spaces.ts'

export const TILE_KINDS = ['number', 'line', 'bar', 'area', 'pie', 'histogram', 'boxplot', 'scatter', 'heatmap', 'treemap', 'sunburst', 'sankey', 'table', 'text'] as const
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
  /** histogram: how many bins; left out, Sturges' rule picks it from the count. */
  bins?: number
  /** text: Markdown — the report's words between the numbers. */
  text?: string
  x: number
  y: number
  w: number
  h: number
}

/**
 * How the dashboard looks, set in its Customize panel or by an agent: the categorical color scheme (the
 * named palettes the data-visualization skill lists), the sequential scale heatmaps use, the font, whether
 * headline numbers show their trend line, and whether tables have a search bar.
 */
export const PALETTES = ['artifacts', 'tableau10', 'category10', 'set2', 'okabe-ito'] as const
export const SCALES = ['scheme', 'blues', 'greens', 'viridis', 'cividis'] as const
export type DashboardLook = { palette?: (typeof PALETTES)[number]; scale?: (typeof SCALES)[number]; font?: string; trends?: false; search?: true }

export type DashboardData = { subtitle?: string; look?: DashboardLook; tiles: Tile[] }

export const COLS = 12
/** Grid rows: a tile h rows tall is h × 36 px plus the 8 px gaps between its rows (8 rows = 344 px). */
export const MAX_ROWS = 24
export const MAX_TILES = 40
/** The size a tile gets when none is given, in grid columns and rows. Number and table tiles are sized by what they show (see fit). */
const DEFAULT_SIZE: Record<TileKind, { w: number; h: number }> = {
  number: { w: 3, h: 3 },
  line: { w: 6, h: 8 },
  bar: { w: 6, h: 8 },
  area: { w: 6, h: 8 },
  pie: { w: 4, h: 8 },
  histogram: { w: 6, h: 8 },
  boxplot: { w: 6, h: 8 },
  scatter: { w: 6, h: 8 },
  heatmap: { w: 6, h: 8 },
  treemap: { w: 6, h: 8 },
  sunburst: { w: 4, h: 8 },
  sankey: { w: 8, h: 8 },
  table: { w: 6, h: 8 },
  text: { w: 12, h: 4 },
}
/** Rows a tile needs to hold `px` of content without empty space under it. */
const rowsFor = (px: number) => Math.ceil((px + 8) / 44)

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
  if (kind === 'histogram') tile.bins = int(raw.bins, 2, 50)
  // A range GridCraft cannot read is an error now, while the agent is here to fix it.
  for (const r of [tile.range, tile.compare_range, tile.trend_range]) if (r) readRange(tile.sheet, r)
  return compact(fit(tile))
}

/**
 * A number tile is as tall as what it shows: its title, the figure and the change (3 rows), and the trend
 * line under them (4 rows; a taller tile gives the trend line the room). A table without a height given is
 * as tall as its rows (title and padding 44 px, a note 16, the header 30, each row 29, up to twenty rows),
 * so neither leaves empty space.
 */
function fit(tile: Tile): Tile {
  if (tile.kind === 'number') return { ...tile, h: tile.trend_range ? 4 : 3 }
  if (tile.kind === 'table' && tile.h === -1) {
    const rows = Math.min(20, Math.max(1, trim(readRange(tile.sheet!, tile.range!)).values.length - 1))
    return { ...tile, h: Math.min(MAX_ROWS, rowsFor(tableHeight(rows, !!tile.note))) }
  }
  return tile
}

/** The px a table of `rows` rows needs, its title and header included (see TableTile in the web app). */
export const tableHeight = (rows: number, note: boolean) => 44 + (note ? 16 : 0) + 30 + rows * 29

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
  return { subtitle: typeof d.subtitle === 'string' ? d.subtitle : undefined, look: d.look && typeof d.look === 'object' ? d.look : undefined, tiles: Array.isArray(d.tiles) ? d.tiles : [] }
}

/** A look as given, checked; null or "" on a part clears it back to the default. */
export function cleanDashboardLook(raw: Record<string, unknown> | undefined): DashboardLook | undefined {
  if (!raw) return undefined
  const given = (k: string) => raw[k] !== undefined && raw[k] !== null && raw[k] !== ''
  if (given('palette') && !PALETTES.includes(raw.palette as never)) throw bad(`palette is one of ${PALETTES.join(', ')} (got ${String(raw.palette)}).`)
  if (given('scale') && !SCALES.includes(raw.scale as never)) throw bad(`scale is one of ${SCALES.join(', ')} (got ${String(raw.scale)}).`)
  const font = str(raw.font, 80)
  const family = font ? googleFamily(font) : null
  if (font && !family) throw bad(`"${font}" is not a Google Fonts family (find_fonts lists them).`)
  const look = compact<DashboardLook>({
    palette: given('palette') && raw.palette !== 'artifacts' ? (raw.palette as DashboardLook['palette']) : undefined,
    scale: given('scale') && raw.scale !== 'scheme' ? (raw.scale as DashboardLook['scale']) : undefined,
    font: family?.family,
    trends: raw.trends === false ? false : undefined,
    search: raw.search === true ? true : undefined,
  })
  return Object.keys(look).length ? look : undefined
}

/**
 * When the trend lines are turned on or off: each headline number at its own height (3 or 4 rows, not one
 * stretched by its row or resized by hand) becomes as tall as it now shows — 4 rows with its trend line, 3
 * without. A number that grew pushes what is under it down; then every tile moves up as far as it can, so
 * a number that shrank leaves no empty row.
 */
export function fitNumbers(tiles: Tile[], look: DashboardLook | undefined): Tile[] {
  const sized = tiles.map((t) => (t.kind === 'number' && (t.h === 3 || t.h === 4) ? { ...t, h: t.trend_range && look?.trends !== false ? 4 : 3 } : t))
  if (sized.every((t, i) => t.h === tiles[i].h)) return tiles
  const placed = flow([...sized].sort((a, b) => a.y - b.y || a.x - b.x))
  const up: Tile[] = []
  for (const t of placed) {
    let y = t.y
    while (y > 0 && !up.some((p) => t.x < p.x + p.w && p.x < t.x + t.w && y - 1 < p.y + p.h && p.y < y - 1 + t.h)) y--
    up.push({ ...t, y })
  }
  const byId = new Map(up.map((t) => [t.id, t]))
  return tiles.map((t) => byId.get(t.id)!)
}

export function saveDashboard(item: Item, data: DashboardData) {
  if (data.tiles.length > MAX_TILES) throw bad(`A dashboard holds up to ${MAX_TILES} tiles.`)
  setItemData(item.id, compact({ subtitle: data.subtitle?.slice(0, 300) || undefined, look: data.look, tiles: data.tiles }))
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
  | { kind: 'bins'; name: string; bins: Array<{ x0: number; x1: number; count: number }>; sample: string[] }
  | { kind: 'boxes'; boxes: Box[]; sample: string[] }
  | { kind: 'points'; x_name: string; y_name: string; groups: Array<{ name: string; points: Point[] }> }
  | { kind: 'matrix'; x: string[]; y: string[]; cells: Array<[number, number, number | null, string]> }
  | { kind: 'tree'; nodes: TreeNode[]; sample: string[] }
  | { kind: 'flows'; nodes: string[]; links: Array<{ source: string; target: string; value: number; text: string }> }
  | { kind: 'text' }
/** A box of a box plot: Tukey's five numbers, whiskers at the last values within 1.5 × IQR, and the outliers past them. */
export type Box = { name: string; n: number; low: number; q1: number; median: number; q3: number; high: number; outliers: number[] }
export type Point = { x: number; y: number; x_text: string; y_text: string; label?: string }
export type TreeNode = { name: string; value?: number; text?: string; children?: TreeNode[] }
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

/** The columns of a block with a header row: each column's name, its numbers, and the text people see. */
function columns(g: Grid) {
  const header = g.values[0] ?? []
  return header.map((h, c) => {
    const cells = g.values.slice(1).map((r) => r[c] ?? null)
    const texts = g.text.slice(1).map((r) => r?.[c] ?? '')
    const filled = cells.filter((v) => v !== null && v !== '')
    return {
      name: label(h, g.text[0]?.[c]) || `Column ${c + 1}`,
      cells,
      texts,
      numbers: cells.map(num),
      numeric: filled.length > 0 && filled.every((v) => num(v) !== null),
      words: filled.length > 0 && filled.every((v) => typeof v === 'string'),
    }
  })
}

const noun = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** histogram: one column of raw values (one row per thing measured), counted into bins (d3-array). */
function binsData(tile: Tile, g: Grid): { data: TileData; problems: string[] } {
  const problems: string[] = []
  const cols = columns(g).filter((c) => c.numbers.some((v) => v !== null))
  const col = cols[0]
  if (!col) return { data: { kind: 'bins', name: '', bins: [], sample: [] }, problems: ['No numbers to count: the range needs a header row and a column of raw values under it, one row per thing measured.'] }
  if (cols.length > 1) problems.push(`A histogram counts one column; the range has ${cols.length} (${cols.map((c) => c.name).join(', ')}). Only "${col.name}" is drawn. A box plot compares several.`)
  const values = col.numbers.filter((v): v is number => v !== null)
  const words = col.cells.filter((v) => v !== null && v !== '' && num(v) === null).length
  if (words) problems.push(`${col.name}: ${noun(words, 'cell')} not a number, left out.`)
  if (values.length < 20) problems.push(`${noun(values.length, 'value')}; a histogram shows a shape from about 20 up. Give it the raw rows, not a summary.`)
  const bins = bin().thresholds(tile.bins ?? thresholdSturges)(values)
  return {
    data: { kind: 'bins', name: col.name, bins: bins.map((b) => ({ x0: b.x0!, x1: b.x1!, count: b.length })), sample: col.texts.filter(Boolean).slice(0, 50) },
    problems,
  }
}

/** boxplot: each column of raw values is one box, named by its header. */
function boxesData(g: Grid): { data: TileData; problems: string[] } {
  const problems: string[] = []
  const boxes: Box[] = []
  const sample: string[] = []
  for (const col of columns(g)) {
    const values = col.numbers.filter((v): v is number => v !== null).sort((a, b) => a - b)
    if (!values.length) continue
    if (values.length < 5) problems.push(`${col.name}: ${noun(values.length, 'value')}; a box needs five or more.`)
    const q1 = quantile(values, 0.25)!
    const q3 = quantile(values, 0.75)!
    const fence = 1.5 * (q3 - q1)
    const inside = values.filter((v) => v >= q1 - fence && v <= q3 + fence)
    boxes.push({ name: col.name, n: values.length, low: inside[0], q1, median: quantile(values, 0.5)!, q3, high: inside.at(-1)!, outliers: values.filter((v) => v < q1 - fence || v > q3 + fence) })
    sample.push(...col.texts.filter(Boolean).slice(0, 20))
  }
  if (!boxes.length) problems.push('No numbers: the range needs a header row naming each group and the raw values under it, one column per group.')
  if (boxes.length > 12) problems.push(`${boxes.length} boxes; past twelve the labels crowd. Split it, or keep the groups people compare.`)
  return { data: { kind: 'boxes', boxes, sample }, problems }
}

/** scatter: the first two number columns are x and y; a column of words before them names each point, one after them groups the points. */
function pointsData(g: Grid): { data: TileData; problems: string[] } {
  const cols = columns(g)
  const nums = cols.map((c, i) => ({ c, i })).filter(({ c }) => c.numeric)
  const empty: TileData = { kind: 'points', x_name: '', y_name: '', groups: [] }
  if (nums.length < 2) return { data: empty, problems: ['A scatter needs a header row and two columns of numbers: x, then y (a column of names before them labels the points; one after them groups them).'] }
  const [x, y] = nums
  const name = cols.slice(0, x.i).findLast((c) => c.words)
  const group = cols.slice(y.i + 1).find((c) => c.words)
  const groups = new Map<string, Point[]>()
  let missing = 0
  x.c.numbers.forEach((xv, r) => {
    const yv = y.c.numbers[r]
    if (xv === null || yv === null) return void missing++
    const key = group ? label(group.cells[r], group.texts[r]) || 'Other' : ''
    groups.set(key, [...(groups.get(key) ?? []), { x: xv, y: yv, x_text: label(x.c.cells[r], x.c.texts[r]), y_text: label(y.c.cells[r], y.c.texts[r]), ...(name ? { label: label(name.cells[r], name.texts[r]) } : {}) }])
  })
  const problems: string[] = []
  const count = [...groups.values()].reduce((s, p) => s + p.length, 0)
  if (missing) problems.push(`${noun(missing, 'row')} without both numbers, left out.`)
  if (count < 3) problems.push(`${noun(count, 'point')}; a scatter shows a relationship from a dozen or so.`)
  if (count > 10000) problems.push(`${count} points; past 10,000 aggregate in the sheet.`)
  if (groups.size > 8) problems.push(`${groups.size} groups; past eight they cannot get their own color and shape. Fold the smallest into "Other" in the sheet.`)
  return { data: { kind: 'points', x_name: x.c.name, y_name: y.c.name, groups: [...groups].map(([n, points]) => ({ name: n, points })) }, problems }
}

/** heatmap: a cross table — the header row names the columns, the first column the rows, numbers inside. */
function matrixData(g: Grid): { data: TileData; problems: string[] } {
  const x = (g.values[0] ?? []).slice(1).map((v, c) => label(v, g.text[0]?.[c + 1]))
  const body = g.values.slice(1)
  const y = body.map((r, i) => label(r[0], g.text[i + 1]?.[0]))
  const cells: Array<[number, number, number | null, string]> = []
  let words = 0
  body.forEach((r, yi) =>
    x.forEach((_, xi) => {
      const v = r[xi + 1] ?? null
      if (v !== null && v !== '' && num(v) === null) words++
      cells.push([xi, yi, num(v), num(v) === null ? '' : label(v, g.text[yi + 1]?.[xi + 1])])
    }),
  )
  const problems: string[] = []
  if (!cells.some((c) => c[2] !== null)) problems.push('No numbers: the range needs a header row naming the columns, a first column naming the rows, and numbers inside.')
  if (words) problems.push(`${noun(words, 'cell')} not a number, drawn empty.`)
  if (x.length > 31 || y.length > 31) problems.push(`${x.length} × ${y.length} cells; past about 30 a side the labels cannot be read. Aggregate in the sheet.`)
  return { data: { kind: 'matrix', x, y, cells }, problems }
}

/** treemap, sunburst: columns of words are the levels (outermost first), the last number column the size of each row. */
function treeData(g: Grid): { data: TileData; problems: string[] } {
  const cols = columns(g)
  const valueAt = cols.findLastIndex((c) => c.numeric)
  const levels = cols.slice(0, Math.max(0, valueAt)).filter((c) => !c.numeric)
  if (valueAt < 0 || !levels.length) return { data: { kind: 'tree', nodes: [], sample: [] }, problems: ['The range needs a header row, one or more columns of names (outermost level first: Region, then Country) and a column of numbers last.'] }
  const value = cols[valueAt]
  const root: TreeNode = { name: '', children: [] }
  const problems: string[] = []
  let negative = 0
  value.numbers.forEach((v, r) => {
    if (v === null) return
    if (v < 0) return void negative++
    const path = levels.map((l) => label(l.cells[r], l.texts[r])).filter(Boolean)
    if (!path.length) return
    let node = root
    for (const name of path) {
      node.children ??= []
      let next = node.children.find((n) => n.name === name)
      if (!next) node.children.push((next = { name }))
      node = next
    }
    node.value = (node.value ?? 0) + v
    node.text = node.text === undefined ? label(value.cells[r], value.texts[r]) : undefined
  })
  if (negative) problems.push(`${noun(negative, 'row')} with a negative size, left out: a part of a whole cannot be negative.`)
  if (!root.children?.length) problems.push('No rows with a name and a number.')
  return { data: { kind: 'tree', nodes: root.children ?? [], sample: value.texts.filter(Boolean).slice(0, 50) }, problems }
}

/** sankey: one row per flow — from (words), to (words), and how much (a number). */
function flowsData(g: Grid): { data: TileData; problems: string[] } {
  const cols = columns(g)
  const [from, to] = cols.filter((c) => c.words)
  const value = cols.find((c) => c.numeric)
  if (!from || !to || !value) return { data: { kind: 'flows', nodes: [], links: [] }, problems: ['A sankey needs a header row and one row per flow: from, to (names) and how much (a number).'] }
  const links: Array<{ source: string; target: string; value: number; text: string }> = []
  value.numbers.forEach((v, r) => {
    const source = label(from.cells[r], from.texts[r])
    const target = label(to.cells[r], to.texts[r])
    if (v !== null && v > 0 && source && target) links.push({ source, target, value: v, text: label(value.cells[r], value.texts[r]) })
  })
  // A flow back to where it came from cannot be drawn left to right; name the loop so the sheet can be fixed.
  const next = new Map<string, string[]>()
  for (const l of links) next.set(l.source, [...(next.get(l.source) ?? []), l.target])
  const seen = new Set<string>()
  const path: string[] = []
  const loop = (n: string): string[] | null => {
    if (path.includes(n)) return [...path.slice(path.indexOf(n)), n]
    if (seen.has(n)) return null
    seen.add(n)
    path.push(n)
    for (const t of next.get(n) ?? []) {
      const found = loop(t)
      if (found) return found
    }
    path.pop()
    return null
  }
  for (const n of next.keys()) {
    const found = loop(n)
    if (found) throw bad(`The flows go in a circle (${found.join(' → ')}); a sankey's flows run one way. Name the stages apart in the sheet ("Signup" and "Signup (return)").`)
  }
  const nodes = [...new Set(links.flatMap((l) => [l.source, l.target]))]
  const problems = links.length ? [] : ['No flows: rows need a from, a to and a number above zero.']
  if (nodes.length > 40) problems.push(`${nodes.length} stages; past about 40 the labels crowd. Fold the small ones into "Other" in the sheet.`)
  return { data: { kind: 'flows', nodes, links }, problems }
}

export function resolveTile(tile: Tile): ResolvedTile {
  if (tile.kind === 'text') return { ...tile, data: { kind: 'text' } }
  const sheet = tile.sheet ? getItem(tile.sheet) : null
  if (!sheet || sheet.type !== 'sheet') return { ...tile, error: 'Its spreadsheet is gone.' }
  try {
    const g = readRange(sheet.id, tile.range!)
    const compare = tile.kind === 'number' && tile.compare_range ? readRange(sheet.id, tile.compare_range) : undefined
    const trend = tile.kind === 'number' && tile.trend_range ? readRange(sheet.id, tile.trend_range) : undefined
    return tileFromGrid(tile, g, { compare, trend })
  } catch (err) {
    return { ...tile, error: (err as Error).message }
  }
}

/**
 * What a tile shows from the cells it reads: a range of a sheet, or anything laid out the same way (a
 * report's block reading a database table). `compare` and `trend` are a number tile's other cells.
 */
export function tileFromGrid(tile: Tile, grid: Grid, more: { compare?: Grid; trend?: Grid } = {}): ResolvedTile {
  try {
    const g = trim(grid)
    if (tile.kind === 'number') {
      const problems: string[] = []
      const v = g.values[0]?.[0] ?? null
      if (num(v) === null) problems.push(`${g.sheet}!${g.range.split('!').pop()} is not a number (${label(v, g.text[0]?.[0]) || 'empty'}).`)
      const data: TileData = { kind: 'number', value: num(v), text: label(v, g.text[0]?.[0]) }
      if (more.compare) {
        const cv = more.compare.values[0]?.[0] ?? null
        if (num(cv) === null) problems.push(`The compare cell ${tile.compare_range} is not a number.`)
        data.compare = { value: num(cv), text: label(cv, more.compare.text[0]?.[0]) }
      }
      if (more.trend) {
        data.trend = trim(more.trend).values.flat().map(num)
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
    const { data, problems } =
      tile.kind === 'histogram' ? binsData(tile, g)
      : tile.kind === 'boxplot' ? boxesData(g)
      : tile.kind === 'scatter' ? pointsData(g)
      : tile.kind === 'heatmap' ? matrixData(g)
      : tile.kind === 'treemap' || tile.kind === 'sunburst' ? treeData(g)
      : tile.kind === 'sankey' ? flowsData(g)
      : chartData(tile, g)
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
  return { subtitle: data.subtitle, look: data.look ?? {}, font_href: data.look?.font ? fontHref([data.look.font]) : null, sources, tiles: data.tiles.map(resolveTile) }
}

/**
 * The dashboard as its public page shows it: the tiles and their numbers, and nothing of where the numbers
 * come from — no sheets, no ranges, no problems naming cells. A tile that can't be read says only that.
 */
export function publicDashboard(resolved: Pick<ReturnType<typeof resolveDashboard>, 'tiles'> & Record<string, unknown>) {
  const { sources: _s, ...rest } = resolved
  return {
    ...rest,
    sources: [],
    tiles: rest.tiles.map(({ sheet: _sheet, range: _range, compare_range: _c, trend_range: _t, problems: _p, error, ...t }) => ({ ...t, ...(error ? { error: 'This tile can\'t be shown.' } : {}) })),
  }
}

/** A dashboard's own data on its public page: its tiles without the sheets and ranges they read. */
export function publicDashboardData(data: Record<string, unknown>) {
  const tiles = Array.isArray(data.tiles) ? (data.tiles as Array<Record<string, unknown>>) : []
  return { ...data, tiles: tiles.map(({ sheet: _sheet, range: _range, compare_range: _c, trend_range: _t, ...t }) => t) }
}

// A saved sheet tells its space, so open dashboards read their numbers again.
sheets.onSaved((itemId) => {
  const item = getItem(itemId)
  if (item) emitSpace(item.space_id, { type: 'sheet', itemId })
})
