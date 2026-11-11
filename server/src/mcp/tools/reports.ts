/** Reports: a free-form page of words, live numbers, charts, tables and the space's other items — make one, read it, change it, see it. */
import { viewerOf } from '../../auth.ts'
import { z } from 'zod'
import { PALETTES, SCALES } from '../../dashboards/dashboard.ts'
import { createReportItem, itemUrl } from '../../items.ts'
import { renderView } from '../../render/view.ts'
import { BLOCK_KINDS, blockName, cleanReportLook, editBlocks, MAX_BLOCKS, tidyBlocks, reportData, type ReportData, type ResolvedBlock, resolveReport, saveReport, TOTALS } from '../../reports/report.ts'
import { getItem, type Item, requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const FILTER_OPS = ['is', 'is_not', 'contains', 'not_contains', 'gt', 'gte', 'lt', 'lte', 'empty', 'not_empty'] as const

const database = z
  .object({
    item: z.string().describe('The database, by its item id in this space.'),
    table: z.string().describe('The table, by its name or id.'),
    fields: z.array(z.string()).optional().describe('The fields it reads, in order. Charts and tables: the first labels the rows, the rest are the values (number fields for charts). number: the field whose value it shows — with total, the field totalled over every record.'),
    group_by: z.string().optional().describe('One row per value of this field (a stage, an owner, a region), each number field in fields totalled in that group — "Pipeline by stage". A select field keeps its choices\' order.'),
    total: z.enum(TOTALS).optional().describe('How a group, or a number block, totals: sum (default), avg, min, max, or count (how many records).'),
    filters: z.array(z.object({ field: z.string(), op: z.enum(FILTER_OPS), value: z.union([z.string(), z.number(), z.boolean()]).optional() })).optional().describe('Only the records that pass all of these.'),
    sort: z.array(z.object({ field: z.string(), desc: z.boolean().optional() })).optional(),
    limit: z.number().int().min(1).max(500).optional().describe('At most this many rows (after grouping and sorting).'),
  })
  .describe('Instead of sheet and range: a table of a database in this space. It is read live, like a sheet.')

const blockFields = {
  kind: z
    .enum(BLOCK_KINDS)
    .describe(
      'text (Markdown: a heading, paragraphs, lists, links — the report\'s words); callout (Markdown set apart: the key finding, a caveat); image (a picture: url, caption); artifact (another item of this space shown in the page, live: a database, Kanban board, timeline, diagram, map, calendar, poll, comparison, stock or weather chart, catalog or dashboard — others show as a row that opens them); divider (a line across the page); ' +
        'and the data kinds, read live from a sheet range or a database table: number (one headline figure), bar, line, area, pie, histogram, boxplot, scatter, heatmap, treemap, sunburst, sankey, table. Pick a chart by the question, as in guide topic "dashboards".',
    ),
  w: z.number().int().min(1).max(12).optional().describe('Width in columns of 12. Blocks sit side by side in the order given and wrap to the next row: number 3 (four to a row), charts 6 (two to a row), text, table, artifact and image 12 when not given. A chart at 7 beside text at 5 reads as a figure with its explanation.'),
  new_row: z.boolean().optional().describe('Start a new row with this block, even if there is room beside the one before.'),
  text: z.string().optional().describe('text, callout: Markdown. A text block opens a section with "## Heading" and says what the numbers next to it mean; keep paragraphs short.'),
  url: z.string().optional().describe('image: a picture in the space (add_asset, find_images) or a full https:// address.'),
  caption: z.string().optional().describe('image: a line under it.'),
  item: z.string().optional().describe('artifact: the item to show, by its id in this space.'),
  link: z.boolean().optional().describe('artifact: true shows a row that opens it, instead of the item itself.'),
  title: z.string().optional().describe('Data kinds: what it shows, or on a chart the finding: "Pipeline doubled since July".'),
  note: z.string().optional().describe('Data kinds: a line under the title — the period, the unit, the source.'),
  sheet: z.string().optional().describe('Data kinds: a spreadsheet in this space, by its item id (or give database).'),
  range: z.string().optional().describe('Data kinds, with sheet: the cells, laid out as for a dashboard tile (guide topic "dashboards", A Tile\'s Fields): number one cell; charts a header row and a label column; table a header and rows.'),
  database: database.optional(),
  compare_range: z.string().optional().describe('number, from a sheet: the cell to compare with; shows the change.'),
  compare_label: z.string().optional().describe('number: what the comparison is: "vs Q3".'),
  better: z.enum(['higher', 'lower']).optional().describe('number: which way is good.'),
  trend_range: z.string().optional().describe('number, from a sheet: a row or column of numbers drawn as a small line under it.'),
  series_in: z.enum(['columns', 'rows']).optional().describe('line, bar, area: each series is a column (default) or a row.'),
  stacked: z.boolean().optional().describe('bar, area: series stacked.'),
  horizontal: z.boolean().optional().describe('bar: bars run sideways (rankings, long labels).'),
  bins: z.number().int().min(2).max(50).optional().describe('histogram: about how many bins.'),
  h: z.number().int().min(40).max(3000).optional().describe('Height in px. Left out, a block is as tall as what it shows (charts 340, items 470); people resize any block from its edges.'),
  x: z.number().int().min(0).max(11).optional().describe('Column to start in (0–11), with y, to place a block exactly; left out, it follows the block before it in rows of 12.'),
  y: z.number().int().min(0).optional().describe('Row to start in (8 px each), with x.'),
}
const block = z.object(blockFields)
const blockChange = z.object({
  id: z.string().describe('The block, by the id read_report gives.'),
  ...blockFields,
  kind: z.enum(BLOCK_KINDS).optional(),
  better: z.enum(['higher', 'lower', '']).optional(),
  series_in: z.enum(['columns', 'rows', '']).optional(),
  h: z.union([z.number().int().min(40).max(3000), z.literal('')]).optional(),
  database: z.union([database, z.literal('')]).optional(),
})
const look = z
  .object({
    palette: z.enum([...PALETTES, '']).optional().describe('The charts\' color scheme: artifacts (default), tableau10, category10, set2, okabe-ito (the most colorblind-safe).'),
    scale: z.enum([...SCALES, '']).optional().describe('The scale heatmaps use: scheme (default), blues, greens, viridis, cividis.'),
    font: z.string().optional().describe('A Google Fonts family for all its text ("IBM Plex Sans"); "" for the default.'),
  })
  .describe('How it looks. Each part given replaces that part; "" sets it back.')

/** A block as the agent reads it: its setup, and what it shows now in a few values. */
function summary(b: ResolvedBlock) {
  const r = b as ResolvedBlock & { data?: { kind: string } & Record<string, unknown>; error?: string; problems?: string[]; target?: { type: string; title: string } | null; data_from?: { kind: string; title: string } }
  const { data, data_from, target, ...rest } = r
  const shows = (() => {
    if (!data) return undefined
    if (data.kind === 'number') return { value: data.text }
    if (data.kind === 'table') return { header: data.header, rows: (data.rows as unknown[]).length }
    if (data.kind === 'chart') return { points: (data.categories as unknown[]).length, series: (data.series as Array<{ name: string }>).map((s) => s.name) }
    return { kind: data.kind }
  })()
  return { ...rest, ...(data_from ? { reads: `${data_from.kind} ${data_from.title}` } : {}), ...(b.kind === 'artifact' ? { shows_item: target ? `${target.type} "${target.title}"` : 'gone' } : {}), ...(shows ? { shows } : {}) }
}

function checks(item: Item, blocks: ResolvedBlock[]): string[] {
  const out: string[] = []
  if (!blocks.length) out.push('It has no blocks yet.')
  for (const b of blocks) {
    const r = b as ResolvedBlock & { error?: string; problems?: string[]; target?: { id: string; title: string } | null }
    if (r.error) out.push(`"${blockName(b)}" shows an error: ${r.error}`)
    for (const p of r.problems ?? []) out.push(`"${blockName(b)}": ${p}`)
    if ((b.kind === 'text' || b.kind === 'callout') && !b.text?.trim()) out.push(`A ${b.kind} block (${b.id}) is empty; write in it or remove it.`)
    if (b.kind === 'artifact' && !r.target) out.push(`An artifact block (${b.id}) shows an item that is gone; remove it.`)
    if (b.kind === 'artifact' && r.target && item.published && !getItem(r.target.id)?.published)
      out.push(`"${r.target.title}" is not published, so the report's public page leaves it out until its owner publishes it too.`)
  }
  const numbers = blocks.filter((b) => b.kind === 'number')
  const wide = numbers.filter((b) => b.w > 6)
  if (wide.length) out.push(`Number blocks wider than half the page: ${wide.map((b) => `"${blockName(b)}"`).join(', ')}. Headline numbers sit three or four to a row (w 3 or 4).`)
  if (blocks[0] && blocks[0].kind !== 'text' && blocks[0].kind !== 'number' && blocks[0].kind !== 'callout' && blocks[0].kind !== 'image')
    out.push('It opens with a chart or an item. Open with a short text block (what this report finds) or the headline numbers; the title and subtitle are already above it.')
  return out
}

function edit(item: Item, data: ReportData) {
  saveReport(item, data)
  const resolved = resolveReport({ ...item, data: data as unknown as Record<string, unknown> })
  return { ok: true, url: itemUrl(PUBLIC_URL, item), blocks: resolved.blocks.map((b) => ({ id: b.id, kind: b.kind, name: blockName(b), w: b.w })), checks: checks(item, resolved.blocks) }
}

export function registerReportTools({ server, actor }: ToolContext) {
  server.registerTool(
    'create_report',
    {
      description:
        'Make a report in a space: one free-form page that reads like a published research report — words, headline numbers, charts, tables, pictures and the space\'s other items (databases, boards, timelines, diagrams, maps…) in any order, side by side or full width on 12 columns. ' +
        'Nothing in it is copied: every number, chart and table reads a range of one of the space\'s sheets or a table of one of its databases, and changes when they do; an artifact block shows that item itself. Use the space\'s sheets and databases, or make new ones for it first (create_sheet, create_database). ' +
        'Read guide topic "reports" first; check it with render_report.',
      inputSchema: {
        space_id: z.string(),
        title: z.string().describe('The report\'s title: what it is about, "State of the pipeline, Q4 2026".'),
        subtitle: z.string().optional().describe('One or two sentences under the title: what it covers and what it finds.'),
        byline: z.string().optional().describe('Who and when: "Northwind Research · November 2026".'),
        look: look.optional(),
        blocks: z.array(block).max(MAX_BLOCKS).describe('In reading order.'),
      },
    },
    run((a: { space_id: string; title: string; subtitle?: string; byline?: string; look?: Record<string, unknown>; blocks: Array<Record<string, unknown>> }) => {
      requireSpace(a.space_id, actor, 'edit')
      const item = createReportItem(a.space_id, actor, a.title, a)
      const resolved = resolveReport(item)
      return { item_id: item.id, url: itemUrl(PUBLIC_URL, item), blocks: resolved.blocks.map((b) => ({ id: b.id, kind: b.kind, name: blockName(b), w: b.w })), checks: checks(item, resolved.blocks) }
    }),
  )

  server.registerTool(
    'read_report',
    {
      description: 'A report as it is now: subtitle, byline, look, and each block in order with its id (what update_report and comment take), kind, width, what it reads (sheet and range, or database table) and what it shows now, and any error or problem.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'report')
      const r = resolveReport(item)
      return { item_id: item.id, title: item.title, subtitle: r.subtitle ?? null, byline: r.byline ?? null, look: r.look, url: itemUrl(PUBLIC_URL, item), blocks: r.blocks.map(summary), checks: checks(item, r.blocks) }
    }),
  )

  server.registerTool(
    'update_report',
    {
      description:
        'Change a report. Any of: title, subtitle, byline, look; add_blocks (at the end, or after the block `after` names); change_blocks (by id: the fields you give replace those fields, "" clears one); remove_blocks (ids); order_blocks (every id, in the new order); tidy (every row filled to the 12 columns). Applied in that order; read_report first to get the ids.',
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        subtitle: z.string().optional(),
        byline: z.string().optional(),
        look: look.optional(),
        add_blocks: z.array(block).optional(),
        after: z.string().optional().describe('add_blocks go after this block id (default: at the end).'),
        change_blocks: z.array(blockChange).optional(),
        remove_blocks: z.array(z.string()).optional(),
        order_blocks: z.array(z.string()).optional(),
        tidy: z.boolean().optional().describe('true: every row filled to the 12 columns, in reading order — after removing or resizing blocks leaves a gap.'),
      },
    },
    run((a: { item_id: string; title?: string; subtitle?: string; byline?: string; look?: Record<string, unknown>; add_blocks?: Array<Record<string, unknown>>; after?: string; change_blocks?: Array<Record<string, unknown> & { id: string }>; remove_blocks?: string[]; order_blocks?: string[]; tidy?: boolean }) => {
      const { item } = requireItem(a.item_id, actor, 'edit')
      expectKind(item, 'report')
      const data = reportData(item)
      const edited = editBlocks(item, data, { add: a.add_blocks, after: a.after, change: a.change_blocks, remove: a.remove_blocks, order: a.order_blocks }).blocks
      const blocks = a.tidy ? tidyBlocks(edited) : edited
      const lookNow = a.look ? cleanReportLook({ ...data.look, ...a.look }) : data.look
      const out = edit(item, { subtitle: a.subtitle !== undefined ? a.subtitle : data.subtitle, byline: a.byline !== undefined ? a.byline : data.byline, look: lookNow, blocks })
      if (a.title?.trim()) updateItem(item.id, { title: a.title })
      return out
    }),
  )

  server.registerTool(
    'render_report',
    {
      description: 'See a report as people do: screenshots from the top at 1280 px, three screens at a time, plus checks — blocks showing an error (a range or table that no longer reads), cells that are not numbers, items that are gone or not published — and errors the page hit.',
      inputSchema: { item_id: z.string(), from_screen: z.number().int().min(1).optional().describe('First screen to show, default 1.') },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, from_screen }: { item_id: string; from_screen?: number }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'report')
        const height = 900
        const r = await renderView(item, viewerOf(actor), { width: 1280, height, max: 3, fromY: ((from_screen ?? 1) - 1) * height })
        const resolved = resolveReport(item)
        return withImages(
          { url: itemUrl(PUBLIC_URL, item), blocks: resolved.blocks.length, screens: Math.ceil(r.height / height), checks: checks(item, resolved.blocks), page_errors: r.page_errors, ...(r.more_below !== undefined ? { more_below_from_screen: Math.floor(r.more_below / height) + 1 } : {}) },
          r.images.map((img) => ({ caption: `Screen ${Math.floor(img.y / height) + 1}:`, jpeg: img.jpeg })),
        )
      } catch (err) {
        return failure(err)
      }
    },
  )
}
