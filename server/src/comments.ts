/**
 * Comment threads for every item type, in SQLite, anchored where people pointed: a quote or a
 * figure (picture, chart, diagram, shape) in a doc, a PDF passage, a sheet cell, range or chart, a slide, a design element, a place on a map, an option (or one
 * of its values) in a comparison, a tile on a dashboard, a question on a form, a node in a diagram, an entry on a timeline, a record in a database. A person's panel
 * and an agent's inbox see the same list.
 */
import { HTTPException } from 'hono/http-exception'
import { invoiceData } from './invoices/invoice.ts'
import { blockLabel, findBlock, readBlocks } from './wiki/wiki.ts'
import { readBoard } from './whiteboards/board.ts'
import { elementName } from './whiteboards/elements.ts'
import { nanoid } from 'nanoid'
import type { Actor } from './auth.ts'
import { db, now } from './db.ts'
import { words } from './words/engine.ts'
import { emitSpace } from './events.ts'
import { compareData, findCriterion, findOption } from './compare/compare.ts'
import { dashboardData, findTile } from './dashboards/dashboard.ts'
import { blockName, findBlock as findReportBlock, reportData } from './reports/report.ts'
import { diagramData, findNode } from './diagrams/diagram.ts'
import { findQuestion, formData } from './forms/form.ts'
import { findEntry, timelineData } from './timelines/timeline.ts'
import { findRecord } from './databases/database.ts'
import { findPlace, mapData } from './maps/maps.ts'
import { findWeatherPlace, weatherData } from './weather/weather.ts'
import { findTicker, stockData } from './stocks/stocks.ts'
import { findProduct, productsData } from './products/products.ts'
import { findEvent } from './calendars/calendar.ts'
import { findObject } from './scenes/scene.ts'
import { mediaData, timeLabel } from './media/media.ts'
import { findCard, resolveKanban } from './kanbans/kanban.ts'
import { findOption as findPollOption, pollData } from './polls/polls.ts'
import { readFiles } from './code/files.ts'
import { sheets } from './sheets/engine.ts'
import type { SheetObject } from './sheets/grid.ts'
import { getItem, type Item, listItems } from './spaces.ts'

export type Anchor =
  | { kind: 'text'; quote: string }
  /**
   * A picture, chart, diagram, shape or text box in a document: what it is (`key`) and which of
   * the figures with that key (`n`, from 1), so it is found wherever it moves (see words/craft.ts
   * Figure). `label` names it as it was when the comment was made.
   */
  | { kind: 'figure'; key: string; n: number; label: string }
  | { kind: 'pdf'; page: number; quote: string; rects: Array<{ x: number; y: number; w: number; h: number }> }
  /** A cell ("B4") or a range ("B4:D9") on a sheet's tab. */
  | { kind: 'cell'; tab: string; sheetId: string; cell: string }
  /** A chart, picture, shape or slicer on a sheet's tab, by GridCraft's id for it. */
  | { kind: 'object'; tab: string; object: SheetObject['kind']; id: number; label: string }
  /**
   * A slide (its number when the comment was made, and its id, which moving slides doesn't change),
   * one shape on it, words in that shape's text (`quote`, between `from` and `to` when made), or
   * cells of a table shape (`cells`, 0-based rows and columns).
   */
  | { kind: 'slide'; slide: number; slideId?: number; shape?: number; label?: string; quote?: string; from?: [number, number]; to?: [number, number]; cells?: { from: [number, number]; to: [number, number] } }
  | { kind: 'element'; board: string; path: string; label: string; html?: string }
  /** A place on a map, by its id; `label` is its title. */
  | { kind: 'place'; id: string; label: string }
  /** A ticker on a stock chart, by its id; `label` is its symbol and name. */
  | { kind: 'ticker'; id: string; label: string }
  /** An option in a comparison, by its id, or its value on one criterion (by key); `label` names it. */
  | { kind: 'option'; id: string; criterion?: string; label: string }
  /** A tile on a dashboard, by its id; `label` is its title. */
  | { kind: 'tile'; id: string; label: string }
  /** A question on a form, by its name; `label` is its title. */
  | { kind: 'question'; name: string; label: string }
  /** A node in a diagram, by its id; `label` is its label. On a whiteboard: an element, or several (`ids`, the first is `id`). */
  | { kind: 'node'; id: string; ids?: string[]; label: string }
  /** An entry on a timeline (phase, task or milestone), by its id; `label` is its title. */
  | { kind: 'entry'; id: string; label: string }
  /** A record in a database, by its id; `label` is its first field. */
  | { kind: 'record'; id: string; label: string }
  /** A product in a product catalog, by its id; `label` is its title. */
  | { kind: 'product'; id: string; label: string }
  /** A card on a Kanban board, by its key (its connection and its record or row); `label` is its title. */
  | { kind: 'card'; id: string; label: string }
  /** An event on a calendar, by its id; `label` is its title. */
  | { kind: 'event'; id: string; label: string }
  /** A price line of an invoice, by its id; `label` is its item. */
  | { kind: 'clause'; id: string; label: string }
  /** A block of a wiki page, by its id; `label` is its text. */
  | { kind: 'block'; id: string; label: string; quote?: string }
  /** A moment of a video or a sound, in seconds; `label` is it as people read it ("1:23"). */
  | { kind: 'moment'; at: number; label: string }
  /** A spot on a picture, from its top left (0–1 across and down); `label` says so. */
  | { kind: 'spot'; x: number; y: number; label: string }
  /** An object in a 3D scene, by its id, and the point on it the pin is at (in the object's own coordinates; none: the object as a whole); `label` is its name. */
  | { kind: 'part'; id: string; at?: [number, number, number]; label: string }
  /** Lines `from`–`to` (from 1) of a file in a code item or a page; `quote` is what they said then. */
  | { kind: 'lines'; path: string; from: number; to: number; quote: string }

export type Author = { id: string; name: string; color: string; agent: string | null }
export type ThreadView = {
  id: string
  item_id: string
  item_title: string
  item_type: Item['type']
  anchor: Anchor
  resolved: boolean
  comments: Array<{ id: string; author: Author; body: string; created_at: number }>
}

const userCache = () => {
  const rows = db.prepare('SELECT id, name, color FROM users').all() as Array<{ id: string; name: string; color: string }>
  return new Map(rows.map((r) => [r.id, r]))
}

function authorOf(users: Map<string, { id: string; name: string; color: string }>, userId: string, agent: string | null): Author {
  const u = users.get(userId)
  return { id: userId, name: u?.name ?? 'Unknown', color: u?.color ?? '#737373', agent }
}

function storedThreads(itemIds: string[], users: ReturnType<typeof userCache>): ThreadView[] {
  if (!itemIds.length) return []
  const marks = itemIds.map(() => '?').join(',')
  const threads = db
    .prepare(`SELECT t.*, i.title AS item_title, i.type AS item_type FROM threads t JOIN items i ON i.id = t.item_id WHERE t.item_id IN (${marks}) ORDER BY t.created_at`)
    .all(...itemIds) as Array<{ id: string; item_id: string; item_title: string; item_type: Item['type']; anchor: string; resolved: number }>
  const comments = db
    .prepare(`SELECT c.* FROM comments c JOIN threads t ON t.id = c.thread_id WHERE t.item_id IN (${marks}) ORDER BY c.created_at`)
    .all(...itemIds) as Array<{ id: string; thread_id: string; user_id: string; agent: string | null; body: string; created_at: number }>
  const byThread = new Map<string, ThreadView['comments']>()
  for (const c of comments) {
    const list = byThread.get(c.thread_id) ?? []
    list.push({ id: c.id, author: authorOf(users, c.user_id, c.agent), body: c.body, created_at: c.created_at })
    byThread.set(c.thread_id, list)
  }
  return threads.map((t) => ({
    id: t.id,
    item_id: t.item_id,
    item_title: t.item_title,
    item_type: t.item_type,
    anchor: JSON.parse(t.anchor),
    resolved: !!t.resolved,
    comments: byThread.get(t.id) ?? [],
  }))
}

export function listThreads(opts: { spaceId: string; itemId?: string }): ThreadView[] {
  const users = userCache()
  const items = opts.itemId ? [getItem(opts.itemId)!].filter(Boolean) : listItems(opts.spaceId)
  const out = storedThreads(items.map((i) => i.id), users)
  const last = (t: ThreadView) => t.comments.at(-1)?.created_at ?? 0
  return out.sort((a, b) => last(b) - last(a))
}

// ---- writes ----

export async function createThread(item: Item, actor: Actor, anchor: Anchor, body: string): Promise<ThreadView> {
  if (!body.trim()) throw new HTTPException(400, { message: 'A comment needs some text.' })
  if (item.type === 'sheet') anchor = sheetAnchor(item, anchor)
  if (item.type === 'doc') anchor = docAnchor(item, anchor)
  if (item.type === 'map') {
    if (anchor.kind !== 'place') throw new HTTPException(400, { message: 'A comment on a map is on one of its places.' })
    const place = findPlace(mapData(item), anchor.id)
    anchor = { kind: 'place', id: place.id, label: place.title }
  }
  if (item.type === 'weather') {
    if (anchor.kind !== 'place') throw new HTTPException(400, { message: 'A comment on a weather map is on one of its places.' })
    const place = findWeatherPlace(weatherData(item), anchor.id)
    anchor = { kind: 'place', id: place.id, label: place.name }
  }
  if (item.type === 'stock') {
    if (anchor.kind !== 'ticker') throw new HTTPException(400, { message: 'A comment on a stock chart is on one of its tickers.' })
    const t = findTicker(stockData(item), anchor.id)
    anchor = { kind: 'ticker', id: t.id, label: `${t.symbol} · ${t.name}` }
  }
  if (item.type === 'compare') {
    if (anchor.kind !== 'option') throw new HTTPException(400, { message: 'A comment on a comparison is on one of its options, or on one value.' })
    anchor = optionAnchor(item, anchor.id, anchor.criterion)
  }
  if (item.type === 'dashboard') {
    if (anchor.kind !== 'tile') throw new HTTPException(400, { message: 'A comment on a dashboard is on one of its tiles.' })
    const tile = findTile(dashboardData(item), anchor.id)
    anchor = { kind: 'tile', id: tile.id, label: tile.title }
  }
  if (item.type === 'report') {
    if (anchor.kind !== 'tile') throw new HTTPException(400, { message: 'A comment on a report is on one of its blocks.' })
    const b = findReportBlock(reportData(item), anchor.id)
    anchor = { kind: 'tile', id: b.id, label: blockName(b) }
  }
  if (item.type === 'form') {
    if (anchor.kind !== 'question') throw new HTTPException(400, { message: 'A comment on a form is on one of its questions.' })
    const q = findQuestion(formData(item), anchor.name)
    anchor = { kind: 'question', name: q.name, label: q.title }
  }
  if (item.type === 'diagram') {
    if (anchor.kind !== 'node') throw new HTTPException(400, { message: 'A comment on a diagram is on one of its nodes.' })
    const n = findNode(diagramData(item), anchor.id)
    anchor = { kind: 'node', id: n.id, label: n.label }
  }
  if (item.type === 'timeline') {
    if (anchor.kind !== 'entry') throw new HTTPException(400, { message: 'A comment on a timeline is on one of its entries.' })
    const e = findEntry(timelineData(item), anchor.id)
    anchor = { kind: 'entry', id: e.id, label: e.title }
  }
  if (item.type === 'database') {
    if (anchor.kind !== 'record') throw new HTTPException(400, { message: 'A comment on a database is on one of its records.' })
    const r = findRecord(item, anchor.id)
    anchor = { kind: 'record', id: r.record.id, label: `${r.table.name} › ${r.label}` }
  }
  if (item.type === 'catalog') {
    if (anchor.kind !== 'product') throw new HTTPException(400, { message: 'A comment on a product catalog is on one of its products.' })
    const p = findProduct(productsData(item), anchor.id)
    anchor = { kind: 'product', id: p.id, label: p.title }
  }
  if (item.type === 'poll') {
    if (anchor.kind !== 'option') throw new HTTPException(400, { message: 'A comment on a poll is on one of its options.' })
    const o = findPollOption(pollData(item), anchor.id)
    anchor = { kind: 'option', id: o.id, label: o.title }
  }
  if (item.type === 'kanban') {
    if (anchor.kind !== 'card') throw new HTTPException(400, { message: 'A comment on a Kanban board is on one of its cards.' })
    const { card } = findCard(resolveKanban(item), anchor.id)
    anchor = { kind: 'card', id: card.key, label: card.title || 'Untitled card' }
  }
  if (item.type === 'invoice') anchor = invoiceAnchor(item, anchor)
  if (item.type === 'wiki') anchor = wikiAnchor(item, anchor)
  if (item.type === 'calendar') {
    if (anchor.kind !== 'event') throw new HTTPException(400, { message: 'A comment on a calendar is on one of its events.' })
    const ev = findEvent(item, anchor.id)
    anchor = { kind: 'event', id: ev.id, label: ev.title || 'Untitled event' }
  }
  if (item.type === 'media') anchor = mediaAnchor(item, anchor)
  if (item.type === 'scene') anchor = sceneAnchor(item, anchor)
  if (item.type === 'whiteboard') anchor = whiteboardAnchor(item, anchor)
  if (item.type === 'code' || item.type === 'page') anchor = await codeAnchor(item, anchor)
  const id = `t_${nanoid(10)}`
  const t = now()
  const quote =
    anchor.kind === 'lines'
      ? `${anchor.path}:${anchor.from}${anchor.to > anchor.from ? `-${anchor.to}` : ''}`
      :
    anchor.kind === 'text' || anchor.kind === 'pdf'
      ? anchor.quote
      : anchor.kind === 'figure' || anchor.kind === 'element' || anchor.kind === 'place' || anchor.kind === 'option' || anchor.kind === 'tile' || anchor.kind === 'question' || anchor.kind === 'node' || anchor.kind === 'entry' || anchor.kind === 'record' || anchor.kind === 'product' || anchor.kind === 'card' || anchor.kind === 'event' || anchor.kind === 'clause' || anchor.kind === 'moment' || anchor.kind === 'spot' || anchor.kind === 'part'
        ? anchor.label
        : anchor.kind === 'cell'
          ? `${anchor.tab}!${anchor.cell}`
          : anchor.kind === 'object'
            ? `${anchor.tab} · ${anchor.label}`
            : ''
  db.prepare('INSERT INTO threads (id, space_id, item_id, anchor, quote, resolved, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)').run(
    id, item.space_id, item.id, JSON.stringify(anchor), quote, t, t,
  )
  db.prepare('INSERT INTO comments (id, thread_id, user_id, agent, body, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    `c_${nanoid(10)}`, id, actor.user.id, actor.agent, body.trim(), t,
  )
  emitSpace(item.space_id, { type: 'comments', itemId: item.id })
  return listThreads({ spaceId: item.space_id, itemId: item.id }).find((v) => v.id === id)!
}

/** A comment on a wiki page: on one of its blocks, by id. */
export function wikiAnchor(item: Item, anchor: Anchor): Anchor {
  if (anchor.kind !== 'block') throw new HTTPException(400, { message: 'A comment on a wiki page is on one of its blocks.' })
  const block = findBlock(readBlocks(item.id), anchor.id)
  if (!block) throw new HTTPException(400, { message: `This page has no block ${anchor.id}; read_wiki lists their ids.` })
  return { kind: 'block', id: block.id, label: blockLabel(block, item) }
}

/** A comment on a whiteboard: on one of its elements, or on several picked together, by id. */
export function whiteboardAnchor(item: Item, anchor: Anchor): Anchor {
  if (anchor.kind !== 'node') throw new HTTPException(400, { message: 'A comment on a whiteboard is on one of its elements.' })
  const { elements } = readBoard(item.id)
  const all = new Map(elements.map((e) => [e.id, e]))
  const ids = [...new Set([anchor.id, ...(anchor.ids ?? [])])]
  const found = ids.map((id) => all.get(id)).filter((e) => !!e)
  if (!found.length) throw new HTTPException(400, { message: `This board has no element ${anchor.id}; read_whiteboard lists their ids.` })
  const first = elementName(found[0], all)
  const label = found.length === 1 ? first : `${first} and ${found.length - 1} more`
  return { kind: 'node', id: found[0].id, ...(found.length > 1 ? { ids: found.map((e) => e.id) } : {}), label }
}

/** A comment on an invoice: on one of its price lines, by id. */
export function invoiceAnchor(item: Item, anchor: Anchor): Anchor {
  if (anchor.kind !== 'clause') throw new HTTPException(400, { message: 'A comment on an invoice is on one of its price lines.' })
  const l = invoiceData(item).lines.find((x) => x.id === anchor.id)
  if (l) return { kind: 'clause', id: l.id, label: l.item }
  throw new HTTPException(400, { message: `This invoice has no price line ${anchor.id}; read_invoice lists their ids.` })
}


/** A comment on a 3D scene: on one of its objects, at a point on it (in its own coordinates) or on it as a whole. */
export function sceneAnchor(item: Item, anchor: Anchor): Anchor {
  if (anchor.kind !== 'part') throw new HTTPException(400, { message: 'A comment on a 3D scene is on one of its objects.' })
  const o = findObject(item, anchor.id)
  if (anchor.at && !(Array.isArray(anchor.at) && anchor.at.length === 3 && anchor.at.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 10_000))) {
    throw new HTTPException(400, { message: 'at is a point on the object, [x, y, z] in its own coordinates (its center is [0, 0, 0]).' })
  }
  return { kind: 'part', id: o.id, ...(anchor.at ? { at: anchor.at.map((n) => Math.round(n * 1000) / 1000) as [number, number, number] } : {}), label: o.name }
}

/** A comment on media: at a moment of a video or a sound, or on a spot of a picture. */
export function mediaAnchor(item: Item, anchor: Anchor): Anchor {
  const d = mediaData(item)
  if (d.kind === 'image') {
    if (anchor.kind !== 'spot') throw new HTTPException(400, { message: 'A comment on a picture is on a spot of it: x and y from 0 to 1, from its top left.' })
    if (![anchor.x, anchor.y].every((v) => typeof v === 'number' && v >= 0 && v <= 1)) throw new HTTPException(400, { message: 'A spot is x and y from 0 to 1, from the picture\'s top left.' })
    return { kind: 'spot', x: Math.round(anchor.x * 1000) / 1000, y: Math.round(anchor.y * 1000) / 1000, label: 'On the picture' }
  }
  if (anchor.kind !== 'moment') throw new HTTPException(400, { message: `A comment on ${d.kind === 'audio' ? 'a sound' : 'a video'} is at a moment of it: at, in seconds.` })
  if (!(anchor.at >= 0)) throw new HTTPException(400, { message: 'A moment is seconds from the start, 0 or more.' })
  if (d.duration && anchor.at > d.duration + 0.5) throw new HTTPException(400, { message: `${timeLabel(anchor.at)} is past the end (${timeLabel(d.duration)}).` })
  const at = Math.round(anchor.at * 10) / 10
  return { kind: 'moment', at, label: timeLabel(at) }
}

/**
 * A document's comment is on its words (checked against the document: they stay beside it with
 * the words they quote, and the editor highlights them where they are) or on one of its figures,
 * which must be in it now; its label is the document's, whatever the caller sent.
 */
function docAnchor(item: Item, anchor: Anchor): Anchor {
  if (anchor.kind === 'text') {
    if (!words.hasText(item.id, anchor.quote)) {
      throw new HTTPException(400, { message: `The text "${anchor.quote}" is not in the document (it must match its words exactly).` })
    }
    return anchor
  }
  if (anchor.kind !== 'figure') {
    throw new HTTPException(400, { message: 'A comment on a document is on its words, or on a picture, chart, diagram or shape in it.' })
  }
  const f = words.figures(item.id).find((x) => x.key === anchor.key && x.n === anchor.n)
  if (!f) throw new HTTPException(400, { message: 'That picture, chart, diagram or shape is not in the document any more.' })
  return { kind: 'figure', key: f.key, n: f.n, label: f.label }
}

/**
 * A comment on code: lines of one of its files, checked against the files now, with what those
 * lines say kept as the quote (it finds them again when lines above move). A page can also be
 * commented on one part of it (an element, by CSS selector) or as a whole ("body").
 */
async function codeAnchor(item: Item, anchor: Anchor): Promise<Anchor> {
  if (anchor.kind === 'element' && item.type === 'page') return { kind: 'element', board: 'index.html', path: anchor.path || 'body', label: anchor.label || 'The page' }
  if (anchor.kind !== 'lines') {
    throw new HTTPException(400, { message: item.type === 'page' ? 'A comment on a page is on lines of one of its files, or on a part of the page.' : 'A comment on code is on lines of one of its files.' })
  }
  const files = await readFiles(item.id)
  const text = files[anchor.path]
  if (text === undefined) throw new HTTPException(400, { message: `There is no file ${anchor.path}. Files: ${Object.keys(files).join(', ')}.` })
  const lines = text.split('\n')
  const from = Math.trunc(anchor.from)
  const to = Math.trunc(anchor.to ?? anchor.from)
  if (!(from >= 1 && to >= from && to <= lines.length)) throw new HTTPException(400, { message: `${anchor.path} has lines 1–${lines.length}; ${from}–${to} is not a range in it.` })
  return { kind: 'lines', path: anchor.path, from, to, quote: lines.slice(from - 1, to).join('\n').slice(0, 2000) }
}

const CELL = /^\$?([A-Za-z]{1,3})\$?([1-9][0-9]{0,6})$/

const colNumber = (letters: string) => [...letters.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0)

/**
 * A sheet comment's anchor, checked against the workbook: the tab exists, a cell or range is
 * written as one ("B4", "B4:D9", corners in any order), an object is still on that tab. Its
 * label is the workbook's, whatever the caller sent.
 */
function sheetAnchor(item: Item, anchor: Anchor): Anchor {
  const tabs = sheets.tabs(item.id).map((t) => t.name)
  if (anchor.kind !== 'cell' && anchor.kind !== 'object') {
    throw new HTTPException(400, { message: 'Spreadsheet comments are on a cell, a range or an object (chart, picture, shape).' })
  }
  if (!tabs.includes(anchor.tab)) throw new HTTPException(400, { message: `No tab named "${anchor.tab}". Tabs: ${tabs.join(', ')}.` })
  if (anchor.kind === 'object') {
    const onTab = sheets.objects(item.id).filter((o) => o.tab === anchor.tab)
    const found = onTab.find((o) => o.id === anchor.id)
    if (!found) {
      const list = onTab.map((o) => `${o.id} (${o.label})`).join(', ')
      throw new HTTPException(400, { message: `No chart, picture or shape with id ${anchor.id} on "${anchor.tab}".${list ? ` There: ${list}.` : ' That tab has none.'}` })
    }
    return { kind: 'object', tab: anchor.tab, object: found.kind, id: found.id, label: found.label }
  }
  const corners = anchor.cell.split(':').map((part) => CELL.exec(part.trim()))
  if (corners.length > 2 || corners.some((m) => !m)) {
    throw new HTTPException(400, { message: `"${anchor.cell}" is not a cell or range (e.g. B4 or B4:D9).` })
  }
  const cols = corners.map((m) => colNumber(m![1]))
  const rows = corners.map((m) => Number(m![2]))
  const letters = (n: number) => {
    let s = ''
    for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
    return s
  }
  const start = `${letters(Math.min(...cols))}${Math.min(...rows)}`
  const end = `${letters(Math.max(...cols))}${Math.max(...rows)}`
  return { kind: 'cell', tab: anchor.tab, sheetId: anchor.tab, cell: start === end ? start : `${start}:${end}` }
}

export function threadItem(threadId: string): Item {
  const itemId = (db.prepare('SELECT item_id FROM threads WHERE id = ?').get(threadId) as { item_id: string } | undefined)?.item_id
  const item = itemId ? getItem(itemId) : null
  if (!item) throw new HTTPException(404, { message: `No comment thread ${threadId}.` })
  return item
}

export async function replyToThread(threadId: string, actor: Actor, body: string) {
  if (!body.trim()) throw new HTTPException(400, { message: 'A reply needs some text.' })
  const item = threadItem(threadId)
  const t = now()
  db.prepare('INSERT INTO comments (id, thread_id, user_id, agent, body, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    `c_${nanoid(10)}`, threadId, actor.user.id, actor.agent, body.trim(), t,
  )
  db.prepare('UPDATE threads SET updated_at = ? WHERE id = ?').run(t, threadId)
  emitSpace(item.space_id, { type: 'comments', itemId: item.id })
  return item
}

export async function setThreadResolved(threadId: string, resolved: boolean) {
  const item = threadItem(threadId)
  db.prepare('UPDATE threads SET resolved = ?, updated_at = ? WHERE id = ?').run(resolved ? 1 : 0, now(), threadId)
  emitSpace(item.space_id, { type: 'comments', itemId: item.id })
  return item
}

export async function deleteThread(threadId: string) {
  const item = threadItem(threadId)
  db.prepare('DELETE FROM threads WHERE id = ?').run(threadId)
  emitSpace(item.space_id, { type: 'comments', itemId: item.id })
}

/** A comparison comment's anchor, checked against the comparison: the option exists, and the criterion when given. */
export function optionAnchor(item: Item, option: string | number, criterion?: string): Anchor {
  const data = compareData(item)
  const o = findOption(data, option)
  if (!criterion) return { kind: 'option', id: o.id, label: o.title }
  const c = findCriterion(data, criterion)
  return { kind: 'option', id: o.id, criterion: c.key, label: `${o.title} · ${c.label}` }
}
