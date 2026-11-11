/**
 * What a person had selected in an item when they asked an agent from the box over a selection (a
 * chat message's anchor): looked up in the item when the message is sent, so the agent sees what
 * was selected then, as the item's own data has it (a slide's shape as read_slides shows it, a
 * record's fields by name, a tile, a card, an event, a block, the cells' values…).
 */
import { JSDOM } from 'jsdom'
import { readFiles } from './code/files.ts'
import type { Anchor } from './comments.ts'
import { compareData, findCriterion, findOption } from './compare/compare.ts'
import { dashboardData, findTile } from './dashboards/dashboard.ts'
import { context, findRecord, recordsOf, tablesOf, valueText, type DbRecord, type Table } from './databases/database.ts'
import { listFiles } from './design/design.ts'
import { diagramData, findNode } from './diagrams/diagram.ts'
import { findQuestion, formData } from './forms/form.ts'
import { findEvent } from './calendars/calendar.ts'
import { invoiceData } from './invoices/invoice.ts'
import { findCard, resolveKanban } from './kanbans/kanban.ts'
import { findPlace, mapData } from './maps/maps.ts'
import { mediaData } from './media/media.ts'
import { readPdf } from './pdfs/text.ts'
import { findOption as findPollOption, pollData } from './polls/polls.ts'
import { findProduct, productsData } from './products/products.ts'
import { blockName, findBlock as findReportBlock, reportData } from './reports/report.ts'
import { findObject } from './scenes/scene.ts'
import { sheets } from './sheets/engine.ts'
import { decks } from './slides/engine.ts'
import { findTicker, stockData } from './stocks/stocks.ts'
import { findEntry, timelineData } from './timelines/timeline.ts'
import { findWeatherPlace, weatherData } from './weather/weather.ts'
import { blockLabel, findBlock as findWikiBlock, readBlocks } from './wiki/wiki.ts'
import { readBoard } from './whiteboards/board.ts'
import { elementName, forAgent } from './whiteboards/elements.ts'
import { words } from './words/engine.ts'
import type { Item } from './spaces.ts'

/** Records ticked in a database table: chat only (a comment is on one record). */
export type RecordsAnchor = { kind: 'records'; table: string; ids: string[]; fields?: string[]; label: string }
/** What a chat message can be about: what a comment can, or several records. */
export type ChatAnchor = Anchor | RecordsAnchor

export type Selection = {
  /** In one line, with the ids the item's tools take. */
  summary: string
  /** Where it is, as the item's view sent it. */
  anchor: ChatAnchor
  /** Everything else known about it: the element as the item's data has it, its slide or tab, the words, cells or lines selected. */
  [detail: string]: unknown
}

const span = (from: [number, number], to: [number, number]) =>
  from[0] === to[0] && from[1] === to[1] ? `row ${from[0] + 1}, column ${from[1] + 1}` : `rows ${from[0] + 1}–${to[0] + 1}, columns ${from[1] + 1}–${to[1] + 1}`

const clip = (s: string, n: number) => {
  const one = s.replace(/\s+/g, ' ').trim()
  return one.length > n ? `${one.slice(0, n)}…` : one
}

/** Keeps a detail small enough for a prompt: long lists cut to their first 50, long text to 4,000 characters. */
function fit(v: unknown, depth = 0): unknown {
  if (typeof v === 'string') return v.length > 4000 ? `${v.slice(0, 4000)}… (${v.length} characters)` : v
  if (Array.isArray(v)) {
    const head = v.slice(0, 50).map((x) => fit(x, depth + 1))
    return v.length > 50 ? [...head, `… ${v.length - 50} more`] : head
  }
  if (v && typeof v === 'object') {
    if (depth > 6) return '…'
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fit(x, depth + 1)]))
  }
  return v
}

/** The selection from its anchor alone (no lookup in the item). */
export function anchorSummary(a: ChatAnchor): string {
  if (a.kind === 'slide') {
    const slide = `slide ${a.slide} (slide index ${a.slide - 1}${a.slideId !== undefined ? `, slide id ${a.slideId}` : ''})`
    if (a.shape === undefined) return `the whole of ${slide}`
    const shape = `shape id ${a.shape}`
    if (a.quote) return `the words "${a.quote}" in ${shape} on ${slide}`
    if (a.cells) return `the table cells at ${span(a.cells.from, a.cells.to)} of table ${shape} on ${slide}`
    return `${shape}${a.label ? ` (${a.label})` : ''} on ${slide}`
  }
  if (a.kind === 'records') return `${a.ids.length} records of table ${a.table} (${a.label})`
  return `${a.kind}: ${JSON.stringify(a)}`
}

// ---- slides ----

type InspectedShape = Record<string, unknown> & { id: number; name?: string; kind?: string; placeholder?: string; text?: string; altText?: string; table?: { cells?: string[][] } }

function slideSelection(item: Item, a: Extract<Anchor, { kind: 'slide' }>): Selection {
  const all = decks.slides(item.id)
  const at = (a.slideId !== undefined ? all.find((s) => s.id === a.slideId) : undefined) ?? all[a.slide - 1]
  if (!at) return { summary: `${anchorSummary(a)} (that slide is no longer in the deck)`, anchor: a }
  const inspected = decks.query(item.id, 'slide.inspect', { index: at.index }) as { shapes: InspectedShape[] }
  const slide = { number: at.index + 1, index: at.index, id: at.id, ...(at.title ? { title: at.title } : {}) }
  const onSlide = `slide ${slide.number} (slide index ${slide.index}, slide id ${slide.id})`
  if (a.shape === undefined) return { summary: `the whole of ${onSlide}`, anchor: a, slide }

  const el = inspected.shapes.find((s) => s.id === a.shape)
  if (!el) return { summary: `${anchorSummary(a)} (that shape is no longer on the slide)`, anchor: a, slide }
  const kind = el.kind === 'placeholder' && el.placeholder ? `${el.placeholder} placeholder` : (el.kind ?? 'shape')
  const shape = `shape id ${el.id}${el.name ? ` "${el.name}"` : ''} (${kind})`
  const content = el.text ? `, text "${clip(el.text, 200)}"` : el.altText ? `, picture of "${clip(el.altText, 200)}"` : ''
  if (a.quote && a.from && a.to) {
    return { summary: `the words "${clip(a.quote, 200)}" in ${shape} on ${onSlide}`, anchor: a, slide, element: el, words: { quote: a.quote, from: a.from, to: a.to } }
  }
  if (a.cells) {
    const rows = el.table?.cells ?? []
    const text = rows.slice(a.cells.from[0], a.cells.to[0] + 1).map((r) => r.slice(a.cells!.from[1], a.cells!.to[1] + 1))
    return { summary: `the table cells at ${span(a.cells.from, a.cells.to)} of ${shape} on ${onSlide}`, anchor: a, slide, element: el, cells: { from: a.cells.from, to: a.cells.to, text } }
  }
  return { summary: `${shape}${content} on ${onSlide}`, anchor: a, slide, element: el }
}

// ---- databases ----

/** A record with its fields by name, as people read them. */
function recordOut(item: Item, table: Table, r: DbRecord, only?: string[]) {
  const ctx = context(item)
  const fields = only?.length ? table.fields.filter((f) => only.includes(f.id)) : table.fields
  return {
    id: r.id,
    ...Object.fromEntries(fields.map((f) => [f.name, f.type === 'number' || f.type === 'checkbox' ? (r.values[f.id] ?? null) : valueText(f, r.values[f.id] ?? null, ctx) || null])),
    ...(r.page && !only?.length ? { page: r.page } : {}),
  }
}

// ---- each kind ----

/** One selection, looked up in the item. Throws when the item can't be read; the caller falls back to the anchor. */
async function lookUp(item: Item, a: ChatAnchor): Promise<Selection | null> {
  const where = `in "${item.title}" (${item.type}, item_id ${item.id})`
  switch (a.kind) {
    case 'slide':
      return item.type === 'slides' ? slideSelection(item, a) : null
    case 'cell': {
      const out = sheets.tool(item.id, 'selection', 'selection', 'read_range', { range: a.cell, sheet: a.tab, formulas: true }, { tab: a.tab })
      const text = out.result?.map((r) => r.text ?? '').join('\n') ?? ''
      let cells: unknown = text
      try {
        cells = JSON.parse(text)
      } catch {
        /* GridCraft's answer as it came */
      }
      return { summary: `${a.cell.includes(':') ? 'the cells' : 'the cell'} ${a.tab}!${a.cell} ${where}`, anchor: a, tab: a.tab, range: a.cell, cells }
    }
    case 'object': {
      const o = sheets.objects(item.id).find((x) => x.tab === a.tab && x.id === a.id)
      return { summary: `the ${a.object} "${o?.label ?? a.label}" (object id ${a.id}) on tab "${a.tab}" ${where}`, anchor: a, element: o ?? null }
    }
    case 'text': {
      // The paragraph the words are in, for what is around them.
      const paragraph = words.text(item.id).split('\n').find((p) => p.includes(a.quote.trim().split('\n')[0]))
      return { summary: `the words "${clip(a.quote, 200)}" ${where}`, anchor: a, words: a.quote, ...(paragraph ? { paragraph } : {}) }
    }
    case 'figure': {
      const f = words.figures(item.id).find((x) => x.key === a.key && x.n === a.n)
      return { summary: `the ${f?.kind ?? 'figure'} "${f?.label ?? a.label}" ${where}`, anchor: a, element: f ?? null }
    }
    case 'place': {
      if (item.type === 'weather') {
        const p = findWeatherPlace(weatherData(item), a.id)
        return { summary: `the place "${p.name}" (place id ${p.id}) ${where}`, anchor: a, element: p }
      }
      const p = findPlace(mapData(item), a.id)
      return { summary: `the place "${p.title}" (place id ${p.id}) ${where}`, anchor: a, element: p }
    }
    case 'ticker': {
      const t = findTicker(stockData(item), a.id)
      return { summary: `the ticker ${t.symbol} · ${t.name} (ticker id ${t.id}) ${where}`, anchor: a, element: t }
    }
    case 'option': {
      if (item.type === 'poll') {
        const o = findPollOption(pollData(item), a.id)
        return { summary: `the option "${o.title}" (option id ${o.id}) ${where}`, anchor: a, element: o }
      }
      const data = compareData(item)
      const o = findOption(data, a.id)
      if (!a.criterion) return { summary: `the option "${o.title}" (option id ${o.id}) ${where}`, anchor: a, element: o }
      const c = findCriterion(data, a.criterion)
      return { summary: `the value of "${o.title}" for "${c.label}" (option id ${o.id}, criterion ${c.key}) ${where}`, anchor: a, element: o, criterion: c }
    }
    case 'tile': {
      if (item.type === 'report') {
        const b = findReportBlock(reportData(item), a.id)
        return { summary: `the ${blockName(b)} block (block id ${b.id}) ${where}`, anchor: a, element: b }
      }
      const t = findTile(dashboardData(item), a.id)
      return { summary: `the tile "${t.title}" (tile id ${t.id}) ${where}`, anchor: a, element: t }
    }
    case 'question': {
      const q = findQuestion(formData(item), a.name)
      return { summary: `the question "${q.title}" (name ${q.name}) ${where}`, anchor: a, element: q }
    }
    case 'node': {
      if (item.type === 'whiteboard') {
        // The elements picked (one, or a box dragged round several), as read_whiteboard gives them, with the arrows between them.
        const state = readBoard(item.id)
        const ids = new Set([a.id, ...(a.ids ?? [])])
        const all = new Map(state.elements.map((e) => [e.id, e]))
        const out = forAgent(state.elements, state.files)
        const picked = out.filter((e) => ids.has(e.id as string))
        const joining = out.filter((e) => e.type === 'arrow' && !ids.has(e.id as string) && ids.has(e.from as string) && ids.has(e.to as string))
        const names = [...ids].flatMap((id) => (all.get(id) ? [`"${clip(elementName(all.get(id)!, all), 60)}" (${id})`] : []))
        const what = names.length === 1 ? `the element ${names[0]}` : `${names.length} elements: ${names.slice(0, 12).join(', ')}${names.length > 12 ? ', …' : ''}`
        return { summary: `${what} ${where}`, anchor: a, elements: [...picked, ...joining] }
      }
      const d = diagramData(item)
      const n = findNode(d, a.id)
      const edges = d.edges.filter((e) => e.from === n.id || e.to === n.id)
      return { summary: `the node "${n.label}" (node id ${n.id}) ${where}`, anchor: a, element: n, edges }
    }
    case 'entry': {
      const e = findEntry(timelineData(item), a.id)
      return { summary: `the entry "${e.title}" (entry id ${e.id}) ${where}`, anchor: a, element: e }
    }
    case 'record': {
      const r = findRecord(item, a.id)
      return { summary: `the record "${r.label}" (record id ${r.record.id}) of table "${r.table.name}" (table id ${r.table.id}) ${where}`, anchor: a, table: { id: r.table.id, name: r.table.name }, element: recordOut(item, r.table, r.record) }
    }
    case 'records': {
      const table = tablesOf(item.id).find((t) => t.id === a.table)
      if (!table) return { summary: `${anchorSummary(a)} (that table is no longer in the database)`, anchor: a }
      const want = new Set(a.ids)
      const records = recordsOf(table.id).filter((r) => want.has(r.id)).map((r) => recordOut(item, table, r, a.fields))
      // A block of cells: its records, with only its fields (named, with their ids).
      if (a.fields?.length) {
        const fields = table.fields.filter((f) => a.fields!.includes(f.id)).map((f) => ({ id: f.id, name: f.name, type: f.type }))
        return { summary: `the cells of fields ${fields.map((f) => `"${f.name}"`).join(', ')} in ${records.length} records of table "${table.name}" (table id ${table.id}) ${where}`, anchor: a, table: { id: table.id, name: table.name }, fields, records }
      }
      return { summary: `${records.length} records of table "${table.name}" (table id ${table.id}) ${where}`, anchor: a, table: { id: table.id, name: table.name }, records }
    }
    case 'product': {
      const p = findProduct(productsData(item), a.id)
      return { summary: `the product "${p.title}" (product id ${p.id}) ${where}`, anchor: a, element: p }
    }
    case 'card': {
      const { card, column } = findCard(resolveKanban(item), a.id)
      return { summary: `the card "${card.title || 'Untitled card'}" (card ${card.key}) in column "${column}" ${where}`, anchor: a, element: card, column }
    }
    case 'event': {
      const ev = findEvent(item, a.id)
      return { summary: `the event "${ev.title || 'Untitled event'}" (event id ${ev.id}) ${where}`, anchor: a, element: ev }
    }
    case 'clause': {
      const l = invoiceData(item).lines.find((x) => x.id === a.id)
      return { summary: `the price line "${l?.item ?? a.label}" (line id ${a.id}) ${where}`, anchor: a, element: l ?? null }
    }
    case 'block': {
      const b = findWikiBlock(readBlocks(item.id), a.id)
      const name = clip(b ? blockLabel(b, item) : a.label, 120)
      if (a.quote) return { summary: `the words "${clip(a.quote, 200)}" in the block "${name}" (block id ${a.id}) ${where}`, anchor: a, words: a.quote, element: b ?? null }
      return { summary: `the block "${name}" (block id ${a.id}) ${where}`, anchor: a, element: b ?? null }
    }
    case 'moment':
    case 'spot': {
      const m = mediaData(item)
      const r3 = (n: number) => Math.round(n * 1000) / 1000
      const at = a.kind === 'moment' ? `the moment ${a.label || `${a.at}s`} (at ${a.at} seconds)` : `the spot at x ${r3(a.x)}, y ${r3(a.y)} (0 to 1 from the top left)`
      return { summary: `${at} of the ${m.kind} ${where}`, anchor: a, media: m }
    }
    case 'part': {
      const o = findObject(item, a.id)
      return { summary: `the object "${o.name}" (object id ${o.id})${a.at ? ` at [${a.at.join(', ')}] on it` : ''} ${where}`, anchor: a, element: o }
    }
    case 'pdf': {
      // The page's text goes with the words, for what is around them.
      const read = await readPdf(item, [a.page])
      const page = read.text.find((p) => p.page === a.page)
      return { summary: `the words "${clip(a.quote, 200)}" on page ${a.page} of the PDF ${where}`, anchor: a, page: a.page, words: a.quote, ...(page ? { page_text: page.text } : {}) }
    }
    case 'lines': {
      const text = (await readFiles(item.id))[a.path]
      const lines = text?.split('\n').slice(a.from - 1, a.to).join('\n')
      return { summary: `${a.to > a.from ? `lines ${a.from}–${a.to}` : `line ${a.from}`} of ${a.path} ${where}`, anchor: a, path: a.path, from: a.from, to: a.to, ...(lines !== undefined ? { lines } : {}) }
    }
    case 'element': {
      if (item.type === 'page') {
        // A part of a working page: picked on the running page (its CSS selector, its HTML then),
        // and the same selector in index.html, where it is written (scripts may have changed it since).
        const source = (await readFiles(item.id))['index.html']
        let written: string | undefined
        try {
          written = source ? (new JSDOM(source).window.document.querySelector(a.path)?.outerHTML ?? undefined) : undefined
        } catch {
          /* not a selector JSDOM reads */
        }
        return { summary: `the part ${a.label} (CSS selector ${a.path}) of the running page ${where}`, anchor: a, selector: a.path, ...(a.html ? { html: a.html } : {}), ...(written ? { in_index_html: written } : {}) }
      }
      // A design's element: found by its child-index path from <body> in the artboard's file.
      const file = listFiles(item.id).find((f) => f.path === a.board || f.path === `${a.board}.html`)
      let html: string | null = null
      if (file) {
        let n: Element | null = new JSDOM(file.content).window.document.body
        for (const i of a.path.split('/').filter(Boolean)) n = n?.children[Number(i)] ?? null
        html = n && n.tagName !== 'BODY' ? n.outerHTML : null
      }
      return { summary: `the element ${a.label} (path ${a.path}) on artboard ${file?.path ?? a.board} ${where}`, anchor: a, board: file?.path ?? a.board, path: a.path, ...(html ? { html } : {}) }
    }
    default:
      return null
  }
}

/** The selection, looked up in the item now; from the anchor alone when the item can't be read. */
export async function describeSelection(item: Item, anchor: ChatAnchor): Promise<Selection> {
  try {
    const found = await lookUp(item, anchor)
    if (found) return fit(found) as Selection
  } catch (err) {
    console.warn(`selection in ${item.id} not read:`, (err as Error).message)
  }
  return { summary: anchorSummary(anchor), anchor }
}

/** The selection for an agent's prompt: the line, then everything known about it as JSON. */
export function selectionForPrompt(s: Selection): string {
  const { summary, anchor: _anchor, ...details } = s
  return Object.keys(details).length ? `${summary}\nAll of it (as the item's data has it): ${JSON.stringify(details)}` : summary
}
