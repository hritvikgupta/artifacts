/**
 * Reports: a document page of HTML on Artifacts' standard report look (theme.css: its components, over a theme
 * of fonts and colors). Make one, name its sources — sheet ranges, database tables, dashboards and other
 * items — when it shows data, read it with the data its page is given, change its files, sources and theme,
 * and run it.
 */
import { z } from 'zod'
import { editFiles } from '../../code/files.ts'
import { renderPage } from '../../code/page.ts'
import { createReportItem } from '../../items.ts'
import { readFiles } from '../../code/files.ts'
import { DEFAULT_THEME, THEME_FILE, THEME_NAMES, themeCss, themeOf } from '../../reports/theme.ts'
import { cleanSources, ITEM_SOURCE_KINDS, reportData, reportPage, resolveReport, saveReportSources, TOTALS } from '../../reports/report.ts'
import { getItem, type Item, requireItem, requireSpace } from '../../spaces.ts'
import { expectKind, failure, itemRef, run, type ToolContext, withImages } from '../util.ts'
import { asFiles, edit, editAnswer, type EditInput, file, readOut, toEdits } from './code.ts'

const filter = z.object({
  field: z.string(),
  op: z.enum(['is', 'is_not', 'contains', 'not_contains', 'gt', 'gte', 'lt', 'lte', 'empty', 'not_empty']),
  value: z.union([z.string(), z.number(), z.boolean()]).optional(),
})

const source = z.object({
  name: z.string().describe('What the page calls it: window.ARTIFACTS.data.<name>. Letters, digits and "_", starting with a letter: "revenue", "pipeline_by_stage".'),
  note: z.string().optional().describe('What it is, for people reading the sources ("USD, closed deals only").'),
  sheet: z.string().optional().describe('A spreadsheet of the space (its item id), read by range.'),
  range: z.string().optional().describe('With sheet: "Revenue!A1:E13" — a header row, then the rows.'),
  database: z
    .object({
      item: z.string().describe('The database item.'),
      table: z.string(),
      fields: z.array(z.string()).describe('The fields, in order. With group_by, the first is the group and the number fields are totalled.'),
      group_by: z.string().optional(),
      total: z.enum(TOTALS).optional().describe('sum, avg, min, max of each number field per group, or count (records per group). Without group_by: one total over all records, given as total and total_text.'),
      filters: z.array(filter).optional(),
      sort: z.array(z.object({ field: z.string(), desc: z.boolean().optional() })).optional(),
      limit: z.number().int().min(1).max(5000).optional(),
    })
    .optional()
    .describe('A table of a database of the space, read as a sheet range would be.'),
  item: z.string().optional().describe(`Another item of the space, read whole as it is now: ${ITEM_SOURCE_KINDS.join(', ')}. A dashboard gives its tiles with their numbers; a Kanban board its columns and cards; a calendar its events; a poll its results; a form its responses.`),
})
type SourceInput = z.infer<typeof source>

/** A preview of what each source gives the page: enough to write the page against, not all of it. */
function preview(item: Item) {
  const r = resolveReport(item)
  const data: Record<string, unknown> = {}
  for (const [name, v] of Object.entries(r.data)) {
    if ('columns' in v) {
      const { rows, text, records: _rec, ...rest } = v
      data[name] = { ...rest, row_count: rows.length, first_rows: text.slice(0, 12), first_rows_raw: rows.slice(0, 3), ...(rows.length > 12 ? { more_rows: rows.length - 12 } : {}) }
    } else {
      const json = JSON.stringify(v.content)
      data[name] = { kind: v.kind, from: v.from, content: v.content }
    }
  }
  return { read_at: r.read_at, sources: r.sources, data, ...(Object.keys(r.errors).length ? { errors: r.errors } : {}) }
}

const SHAPE = `The page gets window.ARTIFACTS = { read_at, data: { <name>: … }, errors: { <name>: why }, sources: { <name>: { reads, title, url, note } } } before any of its scripts run. ` +
  'A sheet or database source is { kind, from, columns, rows (numbers as numbers), text (as people see them: "$1,234", "12%"), records (each row as an object by column) }; another item is { kind, from, content }. ' +
  'Draw from it in JavaScript (a chart library from a CDN, or your own SVG and tables); never type its numbers into the HTML.'

/** Whether a report is on the standard look. */
function lookOf(files: Record<string, string>, html: string): Record<string, unknown> {
  const index = files['index.html'] ?? ''
  if (!Object.hasOwn(files, THEME_FILE) || !/href=["']theme\.css["']/.test(index)) return { look: { must_fix: 'This report is not on the standard look: index.html does not link theme.css. Put <link rel="stylesheet" href="theme.css"> in its head and write its content with the classes of guide topic "reports".' } }
  const theme = themeOf(files[THEME_FILE])
  return {
    look: `On the standard look${theme ? `, theme "${theme}"` : ' (its theme has been changed by hand)'}.`,
    ...(/<main[^>]*class="[^"]*\breport\b/.test(html) ? {} : { wrapper: 'The content is not inside <main class="report">; the page column, spacing and phone layout come from it.' }),
  }
}

export function registerReportTools({ server, actor }: ToolContext) {
  const report = (itemId: string, role?: Parameters<typeof requireItem>[2]) => {
    const { item } = requireItem(itemId, actor, role)
    expectKind(item, 'report')
    return item
  }

  server.registerTool(
    'create_report',
    {
      description:
        'Make a report: a document people read and share — a briefing, an explainer, a research write-up, a product spec, a proposal, an investor update, a quarterly or campaign review. It is one HTML page on Artifacts\' standard report look: theme.css (added for you; link it with <link rel="stylesheet" href="theme.css">) gives the title and meta line, headline numbers, figures for charts and diagrams, cards, panels, tables and the rest, as a kit you compose freely: any arrangement of pictures, charts, numbers, cards and text the content needs, with your own HTML and CSS (on its tokens) for what the kit lacks. ' +
        'theme picks its fonts and colors. A written report cites what it relies on in the page; a report that shows the space\'s numbers names them in sources (a sheet range, a database table, or another item) and draws them from window.ARTIFACTS. ' +
        SHAPE +
        ' Read guide topic "reports" first: it has the classes, with the HTML of each block. Give the head and the first finished part; update_report adds the rest, a section a call. Run it with render_report once it is whole.',
      inputSchema: {
        space_id: z.string(),
        title: z.string(),
        sources: z.array(source).max(40).optional(),
        theme: z.enum(THEME_NAMES as [string, ...string[]]).optional().describe(`Its fonts and colors. Default ${DEFAULT_THEME}. Guide topic "reports" says what each is for.`),
        html: z.string().describe('index.html: a whole document that links theme.css. Its head and first finished part; update_report adds the rest.'),
        files: z.array(file).max(50).optional().describe('Files beside it: app.js, JSON, SVG. theme.css is added for you.'),
        message: z.string().optional(),
      },
    },
    run((a: { space_id: string; title: string; sources?: SourceInput[]; theme?: string; html: string; files?: Array<{ path: string; content: string }>; message?: string }) => {
      requireSpace(a.space_id, actor, 'edit')
      const files = asFiles([{ path: 'index.html', content: a.html }, ...(a.files ?? [])])
      const item = createReportItem(a.space_id, actor, a.title, { files, sources: a.sources as Array<Record<string, unknown>> | undefined, message: a.message ?? 'Created', theme: a.theme })
      return {
        ...itemRef(item),
        version: 1,
        files: [...new Set([...Object.keys(files), THEME_FILE])],
        theme: Object.hasOwn(files, THEME_FILE) ? themeOf(files[THEME_FILE]) : (a.theme ?? DEFAULT_THEME),
        sources: reportData(item).sources.map((s) => s.name),
        next: 'read_report shows what each source gives the page. Review it, then one render_report (errors, layout at both widths, the whole page, sources that could not be read).',
      }
    }),
  )

  server.registerTool(
    'read_report',
    {
      description:
        'A report as it is now: its files (people\'s live edits included; numbered: true puts line numbers in front), its version, its sources, and what each source gives the page now — columns and the first rows of a table, or the content of an item. ' +
        SHAPE,
      inputSchema: { item_id: z.string(), paths: z.array(z.string()).optional(), numbered: z.boolean().optional(), data: z.boolean().optional().describe('Default true: what each source gives now.') },
      annotations: { readOnlyHint: true },
    },
    run(async (a: { item_id: string; paths?: string[]; numbered?: boolean; data?: boolean }) => {
      const item = report(a.item_id)
      const files = await readOut(item, a.paths, a.numbered)
      return { ...files, sources: reportData(item).sources, ...(a.data !== false ? { now: preview(item) } : {}) }
    }),
  )

  server.registerTool(
    'update_report',
    {
      description:
        'Change a report: its files (the same edits as edit_page — replace exact text, write a whole file, delete, rename; index.html stays), its sources, its theme, or any of them. sources, when given, is the whole list in its new form: keep the ones that stay. theme restyles the whole report (its fonts and colors) without touching its HTML. ' +
        'To build an empty report or rewrite one: guide topic "reports" first (the standard look and the HTML of each block), then one section a call. Everyone with it open gets the new report at once; file edits become a new version with your message. read_report first (people may have edited it), render_report after.',
      inputSchema: {
        item_id: z.string(),
        message: z.string().describe('What changed, as a commit message.'),
        edits: z.array(edit).max(100).optional(),
        sources: z.array(source).max(40).optional(),
        theme: z.enum(THEME_NAMES as [string, ...string[]]).optional().describe('Switch its fonts and colors to this theme.'),
      },
    },
    run(async (a: { item_id: string; message: string; edits?: EditInput[]; sources?: SourceInput[]; theme?: string }) => {
      const item = report(a.item_id, 'edit')
      if (!a.edits?.length && !a.sources && !a.theme) throw new Error('Give edits (to its files), sources (the whole new list), theme, or any of them.')
      // Sources first: if one can't be read, nothing changes.
      const sources = a.sources ? cleanSources(a.sources as Array<Record<string, unknown>>, item.space_id, item.id) : null
      const mine = a.edits?.length ? toEdits(a.edits, 'index.html') : []
      // The standard look travels with the report: a theme asked for is written, and a report without one gets it.
      const has = Object.hasOwn(await readFiles(item.id), THEME_FILE)
      const themed = a.theme || (!has && mine.length && !mine.some((e) => e.path === THEME_FILE)) ? [{ op: 'write' as const, path: THEME_FILE, content: themeCss(a.theme) }] : []
      const list = mine.length || themed.length ? [...themed, ...mine] : null
      const out = list ? await editFiles(item, actor, list, a.message, ['index.html']) : null
      if (sources) saveReportSources(item, sources)
      const now = getItem(item.id)!
      return {
        ...(out ? editAnswer(now, out) : itemRef(now)),
        ...(sources ? { sources: sources.map((s) => s.name) } : {}),
        ...(a.theme ? { theme: a.theme } : {}),
      }
    }),
  )

  server.registerTool(
    'render_report',
    {
      description:
        'Run a report as people see it, with its data read now, and check all of it in one call: JavaScript errors, console errors and failed requests; its layout at desktop and phone widths, in words; pictures of the whole page; sources that could not be read, and Artifacts\'s and whether it is on the standard look. ' +
        'steps clicks and types through it as in render_page. Call it once the report is built, not after every edit. Fix every error and every source that can\'t be read before you hand it over.',
      inputSchema: {
        item_id: z.string(),
        width: z.number().int().min(320).max(1920).optional().describe('The width the pictures are taken at. Default 1280. The layout is checked at this width and at a phone\'s (390) either way.'),
        height: z.number().int().min(320).max(1600).optional().describe('Default 800.'),
        from_y: z.number().int().min(0).optional().describe('Where the pictures start, in px from the top (default 0). A call shows the whole page, up to eight screens; a longer page says where to continue.'),
        pictures: z.boolean().optional().describe('false: errors and layout findings only, no pictures. For re-checking after a fix.'),
        steps: z
          .array(
            z.object({
              click: z.string().optional(),
              type: z.object({ selector: z.string(), text: z.string() }).optional(),
              press: z.string().optional(),
              scroll: z.number().optional(),
              wait: z.number().max(5000).optional(),
            }),
          )
          .max(15)
          .optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async (a: { item_id: string; width?: number; height?: number; from_y?: number; pictures?: boolean; steps?: Array<Record<string, unknown>> }) => {
      try {
        const item = report(a.item_id)
        const page = await reportPage(item, actor)
        const files = await readFiles(item.id)
        const { images, ...facts } = await renderPage(item, { ...a, html: page.html })
        return withImages(
          {
            ...itemRef(item),
            ...facts,
            ...(Object.keys(page.resolved.errors).length ? { sources_not_read: page.resolved.errors } : {}),
            ...(Object.keys(page.resolved.sources).length ? {} : { reads_no_data: 'This report reads no sources. That is right for a written report, whose references are cited in the page. If it charts, tabulates or headlines numbers of the space, those must come from sources (guide topic "reports", "Data and citations").' }),
            ...lookOf(files, page.html),
          },
          images,
        )
      } catch (err) {
        return failure(err)
      }
    },
  )
}
