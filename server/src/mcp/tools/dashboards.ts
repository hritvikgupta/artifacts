/** Dashboards and reports: tiles reading the space's sheets — make one, read it, change it, see it. */
import { viewerOf } from '../../auth.ts'
import { z } from 'zod'
import { cleanDashboardLook, cleanTile, cleanTiles, COLS, dashboardData, type DashboardData, findTile, flow, pack, resolveDashboard, type ResolvedTile, fitNumbers, PALETTES, saveDashboard, SCALES, tableHeight, type Tile, TILE_KINDS } from '../../dashboards/dashboard.ts'
import { createDashboardItem, itemUrl } from '../../items.ts'
import { renderView } from '../../render/view.ts'
import { type Item, requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const tileFields = {
  kind: z
    .enum(TILE_KINDS)
    .describe(
      'Pick by the question (guide topic "dashboards", Chart Selection): number (one headline figure, a KPI); bar (how values compare); line (change over time); area (parts of a total over time, with stacked); pie (part of one whole, five parts or fewer); histogram or boxplot (the distribution: spread, outliers, shape); scatter (the relationship between two measures); heatmap (a value across two categories: day × hour, region × product); treemap or sunburst (hierarchy, part-to-whole by level); sankey (flows from stage to stage); table (exact values); text (a written report\'s words, beside or under the charts they explain — never a heading).',
    ),
  title: z.string().describe('What it shows, in sentence case: "Revenue by month"; or, on a chart, the finding: "Revenue up 24% since January".'),
  note: z.string().optional().describe('A short line under the title: the period and unit ("USD, Jan–Jun 2026").'),
  sheet: z.string().optional().describe('Every kind but text: a spreadsheet in this space, by its item id.'),
  range: z
    .string()
    .optional()
    .describe(
      'Every block has a header row. number: one cell ("Summary!B2"). line, bar, area: first row names the series, first column labels the points ("Revenue!A1:D13"). pie: labels and one column of values. histogram: one column of raw values, one row per thing measured. boxplot: one column of raw values per group. scatter: x and y columns of numbers; a column of names before them labels the points, a column after them groups them. heatmap: a cross table — header row names the columns, first column the rows, numbers inside. treemap, sunburst: columns of names, outermost level first, then a column of sizes. sankey: one row per flow — from, to, how much. table: header and rows. No tab = the first.',
    ),
  compare_range: z.string().optional().describe('number: the cell to compare with (last period, the target); shows the change.'),
  compare_label: z.string().optional().describe('number: what the comparison is: "vs Q3", "vs target".'),
  better: z.enum(['higher', 'lower']).optional().describe('number: which way is good, so the change is colored right.'),
  trend_range: z.string().optional().describe('number: a row or column of numbers drawn as a small line under it (the last 12 months).'),
  series_in: z.enum(['columns', 'rows']).optional().describe('line, bar, area: each series is a column of the range (default) or a row.'),
  stacked: z.boolean().optional().describe('bar, area: series stacked (parts of a total).'),
  horizontal: z.boolean().optional().describe('bar: bars run sideways (long labels, rankings).'),
  bins: z.number().int().min(2).max(50).optional().describe('histogram: about how many bins; left out, Sturges\' rule picks it from the count.'),
  text: z.string().optional().describe('text: Markdown — headings, short paragraphs, lists.'),
  w: z.number().int().min(1).max(12).optional().describe('Width in columns of 12 (number 3, charts 6, pie 4, text 12 when not given). Tiles go in rows in the order given; a row that ends short of 12 is widened to fill it.'),
  h: z.number().int().min(1).max(24).optional().describe('Height in grid rows of 44 px (charts 8 when not given, text 4). Number tiles size themselves (3 rows, 4 with a trend); a table without h is as tall as its rows. The tiles of a row take the tallest one\'s height.'),
  x: z.number().int().min(0).max(11).optional().describe('Column to start in, with y; left out, the tile goes in the rows (see w).'),
  y: z.number().int().min(0).optional().describe('Row to start in, with x.'),
}
const tile = z.object(tileFields)
const look = z
  .object({
    palette: z.enum([...PALETTES, '']).optional().describe('The color scheme of the series: artifacts (default), tableau10, category10, set2, okabe-ito (the most colorblind-safe).'),
    scale: z.enum([...SCALES, '']).optional().describe('The sequential scale heatmaps use: scheme (default: the scheme\'s first color, light to dark), blues, greens, viridis, cividis.'),
    font: z.string().optional().describe('A Google Fonts family for all its text ("IBM Plex Sans"); "" for the default (Inter).'),
    trends: z.boolean().optional().describe('false hides the trend line on every headline number (those tiles shrink to fit); true shows them again.'),
    search: z.boolean().optional().describe('true puts a search bar on every table tile.'),
  })
  .describe('How it looks; people change the same in its Customize panel. Each part given replaces that part; "" sets it back to the default.')
const tileChange = z.object({
  id: z.string().describe('The tile, by the id read_dashboard gives.'),
  ...tileFields,
  kind: z.enum(TILE_KINDS).optional(),
  title: z.string().optional(),
  better: z.enum(['higher', 'lower', '']).optional(),
  series_in: z.enum(['columns', 'rows', '']).optional(),
  h: z.union([z.number().int().min(1).max(24), z.literal('')]).optional().describe('Height in grid rows; "" on a table: as tall as its rows.'),
})

/** A tile as the agent reads it: its setup, and what it shows now, in a few values. */
function summary(t: ResolvedTile) {
  const shows = (() => {
    const d = t.data
    if (!d) return undefined
    if (d.kind === 'number') return { value: d.text, ...(d.compare ? { compare: d.compare.text } : {}), ...(d.trend ? { trend_points: d.trend.length } : {}) }
    if (d.kind === 'chart') return { points: d.categories.length, first: d.categories[0], last: d.categories.at(-1), series: d.series.map((s) => ({ name: s.name, last: s.text.at(-1) })) }
    if (d.kind === 'table') return { header: d.header, rows: d.rows.length }
    if (d.kind === 'bins') return { column: d.name, values: d.bins.reduce((n, b) => n + b.count, 0), bins: d.bins.length, from: d.bins[0]?.x0, to: d.bins.at(-1)?.x1 }
    if (d.kind === 'boxes') return { boxes: d.boxes.map((b) => ({ name: b.name, n: b.n, median: b.median, q1: b.q1, q3: b.q3, outliers: b.outliers.length })) }
    if (d.kind === 'points') return { x: d.x_name, y: d.y_name, groups: d.groups.map((g) => ({ name: g.name || undefined, points: g.points.length })) }
    if (d.kind === 'matrix') return { columns: d.x.length, rows: d.y.length, empty_cells: d.cells.filter((c) => c[2] === null).length }
    if (d.kind === 'tree') return { top_level: d.nodes.map((n) => n.name).slice(0, 12), nodes: d.nodes.length }
    if (d.kind === 'flows') return { stages: d.nodes.length, flows: d.links.length }
    return undefined
  })()
  const { data: _data, ...rest } = t
  return { ...rest, ...(shows ? { shows } : {}) }
}

/** Grid cells left empty between tiles, by row: a dashboard reads best with its rows filled. */
function holes(tiles: Tile[]) {
  const bottom = Math.max(0, ...tiles.map((t) => t.y + t.h))
  const out: string[] = []
  for (let y = 0; y < bottom; y++) {
    const free: number[] = []
    for (let x = 0; x < COLS; x++) if (!tiles.some((t) => x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h)) free.push(x)
    if (free.length) out.push(`row ${y}: columns ${free[0]}–${free.at(-1)! + 1} of 12 empty`)
  }
  return out
}

function checks(resolved: ResolvedTile[], look?: { trends?: false }): string[] {
  const out: string[] = []
  if (!resolved.length) out.push('It has no tiles yet.')
  for (const t of resolved) {
    if (t.error) out.push(`"${t.title}" shows an error: ${t.error}`)
    for (const p of t.problems ?? []) out.push(`"${t.title}": ${p}`)
  }
  const h = holes(resolved)
  if (h.length) out.push(`Empty space: ${h.slice(0, 4).join('; ')}${h.length > 4 ? ` (and ${h.length - 4} more rows)` : ''}. Widen tiles or add one so each row fills the 12 columns.`)
  const numbers = resolved.filter((t) => t.kind === 'number')
  if (numbers.length > 8) out.push(`${numbers.length} number tiles; four to six headline numbers read at a glance.`)
  const wide = numbers.filter((t) => t.w > 6)
  if (wide.length) out.push(`Number tiles wider than half the grid: ${wide.map((t) => `"${t.title}" (${t.w} columns)`).join(', ')}. Headline numbers sit three or four to a row; a lone one in a row gets stretched.`)
  const tall = numbers.filter((t) => t.h > 4)
  if (tall.length) out.push(`Number tiles ${tall.map((t) => `"${t.title}" (${t.h} rows)`).join(', ')} are as tall as the charts in their row, mostly empty. Give the headline numbers a row of their own, before the charts.`)
  const mixed = [...new Set(numbers.map((t) => t.y))].filter((y) => {
    if (look?.trends === false) return false
    const row = numbers.filter((t) => t.y === y)
    return row.some((t) => t.trend_range) && row.some((t) => !t.trend_range)
  })
  for (const y of mixed) out.push(`In the row of ${numbers.filter((t) => t.y === y).map((t) => `"${t.title}"`).join(', ')}, some have a trend line and some do not, so those without have empty space under them. Give each a trend_range, or none.`)
  const roomy = resolved.filter((t) => t.kind === 'table' && t.data?.kind === 'table' && t.h > Math.ceil((tableHeight(t.data.rows.length, !!t.note) + 8) / 44) + 1)
  if (roomy.length) out.push(`Tables taller than their rows: ${roomy.map((t) => `"${t.title}"`).join(', ')}, with empty space under the last row. Leave h out (the table sizes itself) or put it beside a chart of the same height.`)
  const opening = resolved.filter((t) => t.y === 0)
  if (opening.some((t) => t.kind === 'text')) out.push('The first row holds a text tile, which reads as a heading. Artifacts already shows the title and subtitle above the tiles; open with the headline numbers, and put the words beside or under the chart they explain (or in each tile\'s title and note).')
  return out
}

function edit(item: Item, data: DashboardData) {
  saveDashboard(item, data)
  const resolved = resolveDashboard({ ...item, data: data as unknown as Record<string, unknown> }).tiles
  return { ok: true, url: itemUrl(PUBLIC_URL, item), tiles: resolved.map((t) => ({ id: t.id, title: t.title, kind: t.kind, at: { x: t.x, y: t.y, w: t.w, h: t.h } })), checks: checks(resolved, data.look) }
}

export function registerDashboardTools({ server, actor }: ToolContext) {

  server.registerTool(
    'create_dashboard',
    {
      description:
        'Make a dashboard or report in a space: tiles on a 12-column grid — headline numbers (with the change vs a period and a trend line), bar, line, area, pie, histogram, box plot, scatter, heatmap, treemap, sunburst and sankey charts, tables, and text in Markdown. You write no code: you fill the tiles, Artifacts draws them. Every number comes from a range in one of the space\'s spreadsheets and stays live: when the sheet changes, the dashboard shows it. ' +
        'The numbers go in a sheet first (create_sheet, or the space\'s sheet), laid out as the blocks the tiles read; then point each tile at its range. Tiles go in rows in the order given, each row filled to the 12 columns: headline numbers first, then charts, then tables. People drag and resize the tiles and comment on a tile. Read guide topic "dashboards" first; check it with render_dashboard.',
      inputSchema: {
        space_id: z.string(),
        title: z.string(),
        subtitle: z.string().optional().describe('One line: what it covers and when it was last true — "Q4 2026 to date, from the Finance model".'),
        look: look.optional(),
        tiles: z.array(tile).max(40).describe('In reading order; tiles without x and y are placed left to right where they fit.'),
      },
    },
    run((a: { space_id: string; title: string; subtitle?: string; look?: Record<string, unknown>; tiles: Array<Record<string, unknown>> }) => {
      requireSpace(a.space_id, actor, 'edit')
      const item = createDashboardItem(a.space_id, actor, a.title, a)
      const all = resolveDashboard(item)
      const resolved = all.tiles
      return { item_id: item.id, url: itemUrl(PUBLIC_URL, item), tiles: resolved.map((t) => ({ id: t.id, title: t.title, kind: t.kind, at: { x: t.x, y: t.y, w: t.w, h: t.h } })), checks: checks(resolved, all.look) }
    }),
  )

  server.registerTool(
    'read_dashboard',
    {
      description: 'A dashboard as it is now: subtitle, look, and each tile in order with its id (what update_dashboard and comment take), kind, sheet and ranges, place on the grid (x, y, w, h — people may have moved them), what it shows now from the sheets, and any error or problem.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'dashboard')
      const resolved = resolveDashboard(item)
      return { item_id: item.id, title: item.title, subtitle: resolved.subtitle ?? null, look: resolved.look, url: itemUrl(PUBLIC_URL, item), tiles: resolved.tiles.map(summary), checks: checks(resolved.tiles, resolved.look) }
    }),
  )

  server.registerTool(
    'update_dashboard',
    {
      description:
        'Change a dashboard. Any of: title, subtitle, look (color scheme, heatmap scale, font, trend lines on headline numbers, search bar on tables); add_tiles (in rows under the others, or at x and y); change_tiles (by id: the fields you give replace those fields, "" clears one; give x, y, w, h to move or resize); remove_tiles (ids); order_tiles (every id: lays all tiles out again in that order, in full rows); tidy (true: lays all tiles out again in their reading order, in full rows — after removing or resizing tiles leaves gaps). Applied in that order; read_dashboard first to get the ids.',
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        subtitle: z.string().optional(),
        look: look.optional(),
        add_tiles: z.array(tile).optional(),
        change_tiles: z.array(tileChange).optional(),
        remove_tiles: z.array(z.string()).optional(),
        order_tiles: z.array(z.string()).optional(),
        tidy: z.boolean().optional(),
      },
    },
    run((a: { item_id: string; title?: string; subtitle?: string; look?: Record<string, unknown>; add_tiles?: Array<Record<string, unknown>>; change_tiles?: Array<Record<string, unknown> & { id: string }>; remove_tiles?: string[]; order_tiles?: string[]; tidy?: boolean }) => {
      const { item } = requireItem(a.item_id, actor, 'edit')
      expectKind(item, 'dashboard')
      const data = dashboardData(item)
      let tiles = [...data.tiles]
      if (a.add_tiles) tiles = cleanTiles(a.add_tiles, item.space_id, tiles)
      for (const c of a.change_tiles ?? []) {
        const old = findTile({ ...data, tiles }, c.id)
        const merged: Record<string, unknown> = { ...old }
        for (const [k, v] of Object.entries(c)) merged[k] = v === '' ? undefined : v
        // A new size without a new place keeps the place if it still fits; otherwise it is placed again.
        const next = cleanTile(merged, item.space_id, old.id)
        if (next.x + next.w > COLS) next.x = -1
        tiles = flow(tiles.map((t) => (t.id === old.id ? next : t)))
      }
      if (a.remove_tiles?.length) {
        for (const id of a.remove_tiles) findTile({ ...data, tiles }, id)
        tiles = tiles.filter((t) => !a.remove_tiles!.includes(t.id))
      }
      if (a.order_tiles) {
        const byId = new Map(tiles.map((t) => [t.id, t]))
        if (a.order_tiles.length !== tiles.length || a.order_tiles.some((id) => !byId.has(id))) throw new Error('order_tiles lists every tile id once, in the new order (read_dashboard gives them).')
        tiles = flow(a.order_tiles.map((id) => ({ ...byId.get(id)!, x: -1, y: -1 })))
      }
      if (a.tidy) tiles = pack([...tiles].sort((p, q) => p.y - q.y || p.x - q.x))
      const lookNow = a.look ? cleanDashboardLook({ ...data.look, ...a.look }) : data.look
      if (a.look?.trends !== undefined) tiles = fitNumbers(tiles, lookNow)
      const out = edit(item, { subtitle: a.subtitle !== undefined ? a.subtitle : data.subtitle, look: lookNow, tiles })
      if (a.title?.trim()) updateItem(item.id, { title: a.title })
      return out
    }),
  )

  server.registerTool(
    'render_dashboard',
    {
      description:
        'See a dashboard as people do: screenshots from the top at 1280 px, plus checks — tiles showing an error (a range that no longer reads), cells that are not numbers, pies with too many slices, charts with too many series or groups, histograms and box plots with too few values, sankey flows that loop, empty space in the grid — and errors the page hit.',
      inputSchema: { item_id: z.string(), from_screen: z.number().int().min(1).optional().describe('First screen to show, default 1.') },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, from_screen }: { item_id: string; from_screen?: number }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'dashboard')
        const height = 900
        const r = await renderView(item, viewerOf(actor), { width: 1280, height, max: 3, fromY: ((from_screen ?? 1) - 1) * height })
        const all = resolveDashboard(item)
        const resolved = all.tiles
        return withImages(
          { url: itemUrl(PUBLIC_URL, item), tiles: resolved.length, screens: Math.ceil(r.height / height), checks: checks(resolved, all.look), page_errors: r.page_errors, ...(r.more_below !== undefined ? { more_below_from_screen: Math.floor(r.more_below / height) + 1 } : {}) },
          r.images.map((img) => ({ caption: `Screen ${Math.floor(img.y / height) + 1}:`, jpeg: img.jpeg })),
        )
      } catch (err) {
        return failure(err)
      }
    },
  )

}
