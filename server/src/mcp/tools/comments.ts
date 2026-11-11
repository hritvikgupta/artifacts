/** Comment threads on any item: what people asked, and the agent's replies. */
import { z } from 'zod'
import { type Anchor, createThread, invoiceAnchor, whiteboardAnchor, wikiAnchor, listThreads, optionAnchor, replyToThread, setThreadResolved, threadItem } from '../../comments.ts'
import { elementIn, listFiles, readIndex } from '../../design/design.ts'
import { dashboardData, findTile } from '../../dashboards/dashboard.ts'
import { blockName, findBlock, reportData } from '../../reports/report.ts'
import { diagramData, findNode } from '../../diagrams/diagram.ts'
import { findQuestion, formData } from '../../forms/form.ts'
import { findEntry, timelineData } from '../../timelines/timeline.ts'
import { findRecord } from '../../databases/database.ts'
import { findPlace, mapData } from '../../maps/maps.ts'
import { findWeatherPlace, weatherData } from '../../weather/weather.ts'
import { findTicker, stockData } from '../../stocks/stocks.ts'
import { findProduct, productsData } from '../../products/products.ts'
import { findEvent } from '../../calendars/calendar.ts'
import { findObject } from '../../scenes/scene.ts'
import { mediaData, parseTime } from '../../media/media.ts'
import { findCard, resolveKanban } from '../../kanbans/kanban.ts'
import { findOption as findPollOption, pollData } from '../../polls/polls.ts'
import { decks } from '../../slides/engine.ts'
import { findQuote } from '../../pdfs/text.ts'
import { sheets } from '../../sheets/engine.ts'
import { requireItem, requireSpace } from '../../spaces.ts'
import { words } from '../../words/engine.ts'
import { run, spaceUrl, type ToolContext } from '../util.ts'

/**
 * An anchor as an agent reads it: a PDF passage without its rectangles, and a document's figure
 * by its index now (what read_doc lists and select.objects takes), null when it is not in the
 * document any more (deleted, or its picture, chart data, diagram or shape text changed).
 */
function anchorView(itemId: string, anchor: Anchor) {
  if (anchor.kind === 'pdf') return { kind: 'pdf', page: anchor.page, quote: anchor.quote }
  if (anchor.kind === 'figure') {
    const f = words.figures(itemId).find((x) => x.key === anchor.key && x.n === anchor.n)
    return { kind: 'figure', label: anchor.label, index: f?.index ?? null }
  }
  return anchor
}

export function registerCommentTools({ server, actor }: ToolContext) {

  server.registerTool(
    'list_comments',
    {
      description: 'Comment threads people left in a space (or one item), newest activity first. Each has an anchor (a sheet cell, range or object such as a chart; quoted text; a figure in a document (picture, chart, diagram, shape) with its index now, null when it is gone; a PDF page; a slide; a design element; a place on a map or a weather map; an option or one value in a comparison; a tile on a dashboard; a question on a form; a node in a diagram or an element of a whiteboard (ids when several); an entry on a timeline; a record in a database; a block on a wiki page) and the full conversation. Open threads only unless include_resolved.',
      inputSchema: { space_id: z.string(), item_id: z.string().optional(), include_resolved: z.boolean().optional() },
      annotations: { readOnlyHint: true },
    },
    run(({ space_id, item_id, include_resolved }: { space_id: string; item_id?: string; include_resolved?: boolean }) => {
      requireSpace(space_id, actor)
      return listThreads({ spaceId: space_id, itemId: item_id })
        .filter((t) => include_resolved || !t.resolved)
        .map((t) => ({
          thread_id: t.id,
          item: { item_id: t.item_id, title: t.item_title, type: t.item_type, url: `${spaceUrl(space_id)}/${t.item_id}` },
          anchor: anchorView(t.item_id, t.anchor),
          resolved: t.resolved,
          comments: t.comments.map((c) => ({
            from: c.author.agent ? `${c.author.agent} (agent for ${c.author.name})` : c.author.name,
            text: c.body,
            at: new Date(c.created_at).toISOString(),
          })),
        }))
    }),
  )

  server.registerTool(
    'comment',
    {
      description: 'Start a comment thread. On a spreadsheet give cell — a cell "B4" or a range "B4:D9" — or object_id (a chart, picture or shape: the id sheet_inspect_workbook lists), and tab (default: the first); on a document give quote — exact text from one paragraph to attach it to — or figure (a picture, chart, diagram, shape or text box: its index in the figures read_doc lists); on a slide deck give slide (number) and, for one shape on it, shape (its id from read_slides), or for words on it quote (exact words from read_slides; shape optional), or for a table cell shape and table_cell ({row, column}); on a design give board (its file) and element (a CSS selector in that artboard); on a map give place (its id from read_map, or its number); on a weather map give place (its id from read_weather_map, or its number); on a comparison give option (its id from read_compare, or its number) and, for one value, criterion (its key); on a dashboard give tile (its id from read_dashboard, or its number); on a form give question (its name, or its number); on a diagram give node (its id, or its number); on a timeline give entry (its id, or its number); on a database give record (its id from list_records); on a product catalog give product (its id from read_catalog, or its number); on a Kanban board give card (its key from read_kanban); on a calendar give event (its id from read_calendar); on an invoice give clause (a price line, by its id from read_invoice); on a wiki page give block (its id from read_wiki); on a report give block (its id from read_report); on media give at (a moment of a video or a sound: seconds or "1:23") or, on a picture, spot ({x, y} from 0 to 1); on a 3D scene give scene_object (its id from read_scene) and, for a spot on it, point ([x, y, z] in its own coordinates); on a poll give option (its id from read_poll, or its number); on code or a page give file (its path) and lines ({from, to}, from 1: the numbers read_code / read_page show with numbered: true), or on a page element (a CSS selector) for a part of the page; on a PDF give quote — exact words from read_pdf, highlighted on the page (page is found when left out) — or page alone for the whole page.',
      inputSchema: {
        item_id: z.string(),
        text: z.string(),
        cell: z.string().optional().describe('Spreadsheet: a cell ("B4") or a range ("B4:D9").'),
        object_id: z.number().int().min(0).optional().describe('Spreadsheet: a chart, picture or shape, by the id sheet_inspect_workbook lists.'),
        tab: z.string().optional(),
        quote: z.string().optional(),
        figure: z.number().int().min(0).optional().describe('Document: a picture, chart, diagram, shape or text box, by its index in the figures read_doc lists.'),
        page: z.number().int().min(1).optional(),
        slide: z.number().int().min(1).optional(),
        shape: z.number().int().min(0).optional().describe('Slide deck: with slide, one shape on it, by its id from read_slides.'),
        table_cell: z.object({ row: z.number().int().min(1), column: z.number().int().min(1) }).strict().optional().describe('Slide deck: with shape (a table), one cell of it (1 = first row or column).'),
        board: z.string().optional(),
        element: z.string().optional().describe('Design: with board, a CSS selector in it. Whiteboard: an element, by its id from read_whiteboard.'),
        place: z.union([z.string(), z.number().int().min(1)]).optional().describe('Map or weather map: a place, by its id from read_map or read_weather_map, or its number (1 = first).'),
        ticker: z.union([z.string(), z.number().int().min(1)]).optional().describe('Stock chart: a ticker, by its id or symbol from read_stock_chart, or its number (1 = first).'),
        option: z.union([z.string(), z.number().int().min(1)]).optional().describe('Comparison or poll: an option, by its id from read_compare or read_poll, or its number (1 = first).'),
        criterion: z.string().optional().describe('Comparison: with option, one value — the criterion key.'),
        tile: z.union([z.string(), z.number().int().min(1)]).optional().describe('Dashboard: a tile, by its id from read_dashboard or its number (1 = first).'),
        record: z.string().optional().describe('Database: a record, by its id from list_records.'),
        product: z.union([z.string(), z.number().int().min(1)]).optional().describe('Product catalog: a product, by its id from read_catalog or its number (1 = first).'),
        card: z.string().optional().describe('Kanban board: a card, by its key from read_kanban.'),
        event: z.string().optional().describe('Calendar: an event, by its id from read_calendar.'),
        clause: z.string().optional().describe('Invoice: a price line, by its id from read_invoice.'),
        block: z.string().optional().describe('Wiki page: a block, by its id from read_wiki. Report: a block, by its id from read_report.'),
        at: z.union([z.number().min(0), z.string()]).optional().describe('Media (a video or a sound): the moment, in seconds (83) or "1:23".'),
        spot: z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) }).optional().describe('Media (a picture): where on it, from its top left, 0 to 1 across and down.'),
        scene_object: z.string().optional().describe('3D scene: an object, by its id from read_scene.'),
        point: z.tuple([z.number(), z.number(), z.number()]).optional().describe('3D scene: with scene_object, the point on it the pin goes at, [x, y, z] in the object\'s own coordinates (its center is [0, 0, 0]; the top of a box 1 high is [0, 0.5, 0]). Left out, the pin is on the object as a whole.'),
        question: z.union([z.string(), z.number().int().min(1)]).optional().describe('Form: a question, by its name or its number (1 = first).'),
        node: z.union([z.string(), z.number().int().min(1)]).optional().describe('Diagram: a node, by its id or its number (1 = first).'),
        entry: z.union([z.string(), z.number().int().min(1)]).optional().describe('Timeline: an entry, by its id or its number (1 = first).'),
        file: z.string().optional().describe('Code or page: the file, by its path.'),
        lines: z.object({ from: z.number().int().min(1), to: z.number().int().min(1).optional() }).strict().optional().describe('Code or page: with file, the lines (from 1; to defaults to from).'),
      },
    },
    run(async (a: { item_id: string; text: string; block?: string; cell?: string; object_id?: number; tab?: string; quote?: string; figure?: number; page?: number; slide?: number; shape?: number; table_cell?: { row: number; column: number }; board?: string; element?: string; place?: string | number; ticker?: string | number; option?: string | number; criterion?: string; tile?: string | number; record?: string; product?: string | number; card?: string; event?: string; clause?: string; at?: number | string; spot?: { x: number; y: number }; scene_object?: string; point?: [number, number, number]; question?: string | number; node?: string | number; entry?: string | number; file?: string; lines?: { from: number; to?: number } }) => {
      const { item } = requireItem(a.item_id, actor, 'comment')
      let anchor: Parameters<typeof createThread>[2]
      if (item.type === 'sheet') {
        if (!a.cell === (a.object_id === undefined)) throw new Error('Give cell ("B4" or "B4:D9") or object_id (a chart, picture or shape), one of them.')
        // GridCraft names tabs, it doesn't number them: the tab name is the sheet's id.
        const tab = a.tab ?? sheets.tabs(item.id)[0].name
        anchor = a.object_id !== undefined
          ? { kind: 'object', tab, object: 'chart', id: a.object_id, label: '' }
          : { kind: 'cell', tab, sheetId: tab, cell: a.cell! }
      } else if (item.type === 'doc') {
        if (!a.quote === (a.figure === undefined)) {
          throw new Error('Give quote (exact text from the document) or figure (a picture, chart, diagram, shape or text box: its index in the figures read_doc lists), one of them.')
        }
        if (a.figure !== undefined) {
          const all = words.figures(item.id)
          const f = all[a.figure]
          if (!f) throw new Error(all.length ? `The document has figures 0–${all.length - 1} (read_doc lists them); there is no figure ${a.figure}.` : 'The document has no pictures, charts, diagrams or shapes.')
          anchor = { kind: 'figure', key: f.key, n: f.n, label: '' }
        } else {
          anchor = { kind: 'text', quote: a.quote! }
        }
      } else if (item.type === 'slides') {
        if (!a.slide) throw new Error('Give slide: the slide number (1 = first), and shape (its id from read_slides) to comment on one shape.')
        const all = decks.slides(item.id)
        const slide = all[a.slide - 1]
        if (!slide) throw new Error(`The deck has ${all.length} slides; there is no slide ${a.slide}.`)
        let label: string | undefined
        let words: { shape: number; from: [number, number]; to: [number, number]; quote: string } | null = null
        let cells: { from: [number, number]; to: [number, number] } | undefined
        if (a.quote?.trim()) {
          // Words on the slide: highlighted there as a person's selection is.
          words = decks.findText(item.id, a.slide - 1, a.shape, a.quote)
          if (!words) throw new Error(`Slide ${a.slide} has no text "${a.quote.slice(0, 80)}"${a.shape !== undefined ? ` in shape ${a.shape}` : ''}; copy the words from read_slides.`)
        } else if (a.shape !== undefined) {
          const shapes = (decks.query(item.id, 'slide.inspect', { index: a.slide - 1 }) as { shapes: Array<{ id: number; name: string; text?: string; table?: { rows: number; cols: number; cells: string[][] } }> }).shapes
          const sh = shapes.find((s) => s.id === a.shape)
          if (!sh) throw new Error(`Slide ${a.slide} has no shape ${a.shape}; read_slides lists its shapes: ${shapes.map((s) => `${s.id} (${s.name})`).join(', ')}.`)
          const text = (sh.text ?? '').split(/\s+/).join(' ').trim()
          label = text ? `“${text.slice(0, 40)}”` : sh.name
          if (a.table_cell) {
            if (!sh.table) throw new Error(`Shape ${a.shape} is not a table; table_cell is for a cell of a table.`)
            const [row, col] = [a.table_cell.row - 1, a.table_cell.column - 1]
            if (row >= sh.table.rows || col >= sh.table.cols) throw new Error(`The table has ${sh.table.rows} rows and ${sh.table.cols} columns.`)
            const cellText = (sh.table.cells[row]?.[col] ?? '').trim()
            cells = { from: [row, col], to: [row, col] }
            label = cellText ? `“${cellText.slice(0, 40)}”` : `Row ${a.table_cell.row}, column ${a.table_cell.column}`
          }
        } else if (a.table_cell) {
          throw new Error('Give shape (the table, by its id from read_slides) with table_cell.')
        }
        anchor = words
          ? { kind: 'slide', slide: a.slide, slideId: slide.id, ...words, label: `“${words.quote.replace(/\s+/g, ' ').slice(0, 60)}”` }
          : { kind: 'slide', slide: a.slide, slideId: slide.id, ...(a.shape !== undefined ? { shape: a.shape, label, ...(cells ? { cells } : {}) } : {}) }
      } else if (item.type === 'design') {
        const board = a.board ?? readIndex(item.id).order[0]
        const file = listFiles(item.id).find((f) => f.path === board)
        if (!file || !a.element) throw new Error('Give board (an artboard file from read_design) and element (a CSS selector in it).')
        anchor = { kind: 'element', board, ...elementIn(file.content, a.element) }
      } else if (item.type === 'map') {
        if (a.place === undefined) throw new Error('Give place: its id from read_map, or its number on the map.')
        const place = findPlace(mapData(item), a.place)
        anchor = { kind: 'place', id: place.id, label: place.title }
      } else if (item.type === 'weather') {
        if (a.place === undefined) throw new Error('Give place: its id from read_weather_map, or its number on the map.')
        const place = findWeatherPlace(weatherData(item), a.place)
        anchor = { kind: 'place', id: place.id, label: place.name }
      } else if (item.type === 'stock') {
        if (a.ticker === undefined) throw new Error('Give ticker: its id or symbol from read_stock_chart, or its number.')
        const t = findTicker(stockData(item), a.ticker)
        anchor = { kind: 'ticker', id: t.id, label: `${t.symbol} · ${t.name}` }
      } else if (item.type === 'compare') {
        if (a.option === undefined) throw new Error('Give option: its id from read_compare, or its number; add criterion (a key) to comment on one value.')
        anchor = optionAnchor(item, a.option, a.criterion)
      } else if (item.type === 'poll') {
        if (a.option === undefined) throw new Error('Give option: its id from read_poll, or its number.')
        const o = findPollOption(pollData(item), a.option)
        anchor = { kind: 'option', id: o.id, label: o.title }
      } else if (item.type === 'dashboard') {
        if (a.tile === undefined) throw new Error('Give tile: its id from read_dashboard, or its number.')
        const t = findTile(dashboardData(item), a.tile)
        anchor = { kind: 'tile', id: t.id, label: t.title }
      } else if (item.type === 'form') {
        if (a.question === undefined) throw new Error('Give question: its name from read_form, or its number.')
        const q = findQuestion(formData(item), a.question)
        anchor = { kind: 'question', name: q.name, label: q.title }
      } else if (item.type === 'whiteboard') {
        if (!a.element) throw new Error('Give element: its id from read_whiteboard.')
        anchor = whiteboardAnchor(item, { kind: 'node', id: a.element, label: '' })
      } else if (item.type === 'diagram') {
        if (a.node === undefined) throw new Error('Give node: its id from read_diagram, or its number.')
        const n = findNode(diagramData(item), a.node)
        anchor = { kind: 'node', id: n.id, label: n.label }
      } else if (item.type === 'timeline') {
        if (a.entry === undefined) throw new Error('Give entry: its id from read_timeline, or its number.')
        const e = findEntry(timelineData(item), a.entry)
        anchor = { kind: 'entry', id: e.id, label: e.title }
      } else if (item.type === 'database') {
        if (!a.record) throw new Error('Give record: its id from list_records.')
        const r = findRecord(item, a.record)
        anchor = { kind: 'record', id: r.record.id, label: `${r.table.name} › ${r.label}` }
      } else if (item.type === 'catalog') {
        if (a.product === undefined) throw new Error('Give product: its id from read_catalog, or its number.')
        const p = findProduct(productsData(item), a.product)
        anchor = { kind: 'product', id: p.id, label: p.title }
      } else if (item.type === 'kanban') {
        if (!a.card) throw new Error('Give card: its key from read_kanban.')
        const { card } = findCard(resolveKanban(item), a.card)
        anchor = { kind: 'card', id: card.key, label: card.title || 'Untitled card' }
      } else if (item.type === 'invoice') {
        if (!a.clause) throw new Error('Give clause: a price line, by its id from read_invoice.')
        anchor = invoiceAnchor(item, { kind: 'clause', id: a.clause, label: '' })
      } else if (item.type === 'report') {
        if (!a.block) throw new Error('Give block: its id from read_report.')
        const b = findBlock(reportData(item), a.block)
        anchor = { kind: 'tile', id: b.id, label: blockName(b) }
      } else if (item.type === 'wiki') {
        if (!a.block) throw new Error('Give block: its id from read_wiki.')
        anchor = wikiAnchor(item, { kind: 'block', id: a.block, label: '' })
      } else if (item.type === 'calendar') {
        if (!a.event) throw new Error('Give event: its id from read_calendar.')
        const ev = findEvent(item, a.event)
        anchor = { kind: 'event', id: ev.id, label: ev.title || 'Untitled event' }
      } else if (item.type === 'scene') {
        if (!a.scene_object) throw new Error('Give scene_object: its id from read_scene (and point, for a spot on it).')
        const o = findObject(item, a.scene_object)
        anchor = { kind: 'part', id: o.id, ...(a.point ? { at: a.point } : {}), label: o.name }
      } else if (item.type === 'media') {
        if (mediaData(item).kind === 'image') {
          if (!a.spot) throw new Error('Give spot: { x, y } from 0 to 1, from the picture\'s top left.')
          anchor = { kind: 'spot', x: a.spot.x, y: a.spot.y, label: '' }
        } else {
          if (a.at === undefined) throw new Error('Give at: the moment, in seconds or "1:23".')
          anchor = { kind: 'moment', at: parseTime(a.at), label: '' }
        }
      } else if (item.type === 'code' || item.type === 'page') {
        if (item.type === 'page' && a.element !== undefined && a.file === undefined) {
          anchor = { kind: 'element', board: 'index.html', path: a.element, label: a.element === 'body' ? 'The page' : a.element }
        } else {
          if (!a.file || !a.lines) throw new Error(item.type === 'page' ? 'Give file and lines ({from, to}), or element (a CSS selector) for a part of the page.' : 'Give file (its path) and lines ({from, to}).')
          anchor = { kind: 'lines', path: a.file, from: a.lines.from, to: a.lines.to ?? a.lines.from, quote: '' }
        }
      } else if (a.quote?.trim()) {
        const found = await findQuote(item, a.quote, a.page)
        anchor = { kind: 'pdf', page: found.page, quote: a.quote.replace(/\s+/g, ' ').trim().slice(0, 500), rects: found.rects }
      } else {
        anchor = { kind: 'pdf', page: a.page ?? 1, quote: '', rects: [] }
      }
      const thread = await createThread(item, actor, anchor, a.text)
      return { thread_id: thread.id }
    }),
  )

  server.registerTool(
    'reply_comment',
    {
      description: 'Reply in a comment thread, e.g. to say what you changed. Set resolve to close the thread at the same time.',
      inputSchema: { thread_id: z.string(), text: z.string(), resolve: z.boolean().optional() },
    },
    run(async ({ thread_id, text: body, resolve }: { thread_id: string; text: string; resolve?: boolean }) => {
      requireItem(threadItem(thread_id).id, actor, 'comment')
      await replyToThread(thread_id, actor, body)
      if (resolve) await setThreadResolved(thread_id, true)
      return { ok: true, resolved: !!resolve }
    }),
  )

  server.registerTool(
    'resolve_comment',
    { description: 'Mark a comment thread resolved (or reopen it with resolved=false).', inputSchema: { thread_id: z.string(), resolved: z.boolean().optional() } },
    run(async ({ thread_id, resolved }: { thread_id: string; resolved?: boolean }) => {
      requireItem(threadItem(thread_id).id, actor, 'comment')
      await setThreadResolved(thread_id, resolved ?? true)
      return { ok: true }
    }),
  )
}
