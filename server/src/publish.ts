/**
 * Publishing: an item on the web at /p/<slug>, for anyone, without signing in. The public page shows
 * the version the owner published — its pages, tabs, data and files kept in published_parts — in the
 * space's brand, with no editor and no comments. Later edits stay in Folio until the owner publishes
 * changes; the item's content fingerprint, kept from the publish, tells when there are some.
 * Make a copy copies the published version too, so nothing unpublished leaves the space.
 * The address stays the same when an item is unpublished and published again.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import { HTTPException } from 'hono/http-exception'
import { customAlphabet } from 'nanoid'
import { track } from './analytics.ts'
import type { Actor } from './auth.ts'
import { copyStoredFile, storedFile, uploadPath } from './assets/images.ts'
import { COMPONENTS_DIR } from '../../shared/design-compose.ts'
import { readFiles } from './code/files.ts'
import { composedPage as composedCode } from './code/page.ts'
import type { Files } from './code/versions.ts'
import { publicDashboard, resolveDashboard } from './dashboards/dashboard.ts'
import { composeReport, publicReportData, type ReportSource, reportData, reportSourceItems, resolveReport } from './reports/report.ts'
import { restoreSnapshot, type Snapshot, snapshot, tablesOf } from './databases/database.ts'
import { db, now } from './db.ts'
import { composedPage as composedBoard, listFiles, readIndex, writeFiles } from './design/design.ts'
import { type FormData, formData, surveyJson } from './forms/form.ts'
import { type Calendar, copyEvents, resolveCalendar } from './calendars/calendar.ts'
import { copyInvoice, invoiceData } from './invoices/invoice.ts'
import { syncRow } from './invoices/list.ts'
import { copyableBlocks, readBlocks, type WikiBlock } from './wiki/wiki.ts'
import { copyObjects, resolveScene, type Scene } from './scenes/scene.ts'
import { type KanbanSource, kanbanData, publicBoard, resolveKanban } from './kanbans/kanban.ts'
import { pollData, publicResults } from './polls/polls.ts'
import { connectVotes } from './polls/target.ts'
import { createCodeItem, createDocItem, createPageItem, createReportItem, createPdfItem, createSheetFromFile, createSlidesItem, filePath, createWikiItem } from './items.ts'
import { sheets } from './sheets/engine.ts'
import { decks } from './slides/engine.ts'
import { createItem, getItem, type Item, requireItem, requireSpace, roleIn } from './spaces.ts'
import { words } from './words/engine.ts'
import { type BoardState, createBoardStateFrom, readBoard } from './whiteboards/board.ts'

const suffix = customAlphabet('abcdefghijkmnopqrstuvwxyz23456789', 6)

/** A readable, unique address: the title in lowercase words, then six letters and digits. */
function newSlug(title: string) {
  const stem = title.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '')
  for (;;) {
    const slug = `${stem || 'page'}-${suffix()}`
    if (!db.prepare('SELECT 1 FROM items WHERE publish_slug = ?').get(slug)) return slug
  }
}

// ---- What the public page shows, from the item as it is now ----

/** A form's own content: its questions and wording, without its settings (closed) or its responses sheet. */
function formContent(item: Item): FormData {
  const { sheet: _sheet, sheet_rows: _rows, closed: _closed, ...data } = formData(item)
  return data
}

/** The item's own data as published: a form's content; everything else's data as it is. */
/** What a published page holds: a form's questions, an invoice's own parts (nothing else kept in its data), or the data. */
const contentData = (item: Item): Record<string, unknown> =>
  item.type === 'form' ? formContent(item) : item.type === 'invoice' ? (invoiceData(item) as unknown as Record<string, unknown>) : item.data

const sortedFiles = (files: Files) => Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b)))

/** A fingerprint of what the public page shows; it changes when the content or the title does. */
export async function contentHash(item: Item): Promise<string> {
  const h = crypto.createHash('sha256').update(item.title).update('\0')
  switch (item.type) {
    case 'doc':
      h.update(words.hash(item.id))
      break
    case 'slides':
      h.update(decks.hash(item.id))
      break
    case 'sheet':
      h.update(sheets.hash(item.id))
      break
    case 'dashboard':
      h.update(JSON.stringify(resolveDashboard(item)))
      break
    case 'report': {
      // Its page and the data the page is given: a report changes when its sheets and tables do.
      const { read_at: _at, ...data } = publicReportData(resolveReport(item, { links: false }))
      h.update(JSON.stringify(sortedFiles(await readFiles(item.id)))).update('\0').update(JSON.stringify(data))
      break
    }
    case 'kanban':
      h.update(JSON.stringify(resolveKanban(item)))
      break
    case 'calendar':
      h.update(JSON.stringify(resolveCalendar(item)))
      break
    case 'scene':
      h.update(JSON.stringify(resolveScene(item)))
      break
    case 'poll':
      h.update(JSON.stringify({ data: item.data, results: publicResults(item) }))
      break
    case 'database':
      h.update(JSON.stringify(snapshot(item).tables))
      break
    case 'design':
      for (const f of listFiles(item.id)) h.update(f.path).update('\0').update(f.content).update('\0')
      h.update(JSON.stringify(chosenFrames(item.id).map((f) => f.key)))
      break
    case 'code':
    case 'page':
      h.update(JSON.stringify(sortedFiles(await readFiles(item.id))))
      break
    case 'wiki':
      h.update(JSON.stringify(readBlocks(item.id)))
      break
    case 'whiteboard':
      h.update(JSON.stringify(readBoard(item.id)))
      break
    default:
      h.update(JSON.stringify(contentData(item)))
  }
  return h.digest('hex')
}

/**
 * Everything on a design's canvas that can be published, in canvas order: each board at its own
 * size (frame 0) and each extra view it has (a phone or tablet width: frames 1…). Components are
 * listed too, marked as such. `key` is "<path>#<frame>".
 */
export function designFrames(itemId: string) {
  const index = readIndex(itemId)
  return index.order
    .filter((p) => index.boards[p])
    .flatMap((p) => {
      const b = index.boards[p]
      const title = b.title || p.replace(/^components\//, '').replace(/\.html$/, '')
      const component = p.startsWith(COMPONENTS_DIR)
      const kind = component ? 'component' : (b.kind ?? (b.w >= 1024 ? 'page' : 'screen'))
      return [{ w: b.w, h: b.h }, ...(b.viewports ?? [])].map((v, frame) => ({ key: `${p}#${frame}`, path: p, frame, title, width: v.w, height: v.h, kind, component }))
    })
}
export type DesignFrame = ReturnType<typeof designFrames>[number]

/** The frames chosen to publish: the owner's choice (those still on the canvas), else every board and view that is not a component. */
export function chosenFrames(itemId: string): DesignFrame[] {
  const frames = designFrames(itemId)
  const r = db.prepare('SELECT publish_boards FROM items WHERE id = ?').get(itemId) as { publish_boards: string | null } | undefined
  const chosen = r?.publish_boards ? new Set(JSON.parse(r.publish_boards) as string[]) : null
  return frames.filter((f) => (chosen ? chosen.has(f.key) : !f.component))
}

const json = (v: unknown) => Buffer.from(JSON.stringify(v))

/**
 * One part of the public page, made from the item as it is now:
 *   meta         title and data          pdf      a document's or deck's pages
 *   sheet        each tab as a web page  xlsx     the spreadsheet file (Download)
 *   dashboard    tiles with their numbers form     the form as the browser draws it, and its questions
 *   design       boards                  board:<path>  one board as a page
 *   code         files                   page     the working page as one file
 *   source       the editor's own file, for Make a copy (doc, deck, sheet); data-sheets: a dashboard's sheets
 */
export async function makePart(item: Item, name: string): Promise<Buffer> {
  if (name === 'meta') return json({ title: item.title, data: contentData(item), updated_at: item.updated_at })
  if (name.startsWith('board:')) {
    const page = await composedBoard(item, name.slice(6), { inlineImages: true, forExport: true })
    if (!page) throw new Error(`No board ${name.slice(6)}.`)
    return Buffer.from(page.html)
  }
  switch (`${item.type}.${name}`) {
    case 'doc.pdf':
      return Buffer.from(words.file(item.id, 'pdf'))
    case 'doc.source':
      return Buffer.from(words.file(item.id, 'docx'))
    case 'slides.pdf':
      return Buffer.from(decks.file(item.id, 'pdf'))
    case 'slides.source':
      return Buffer.from(decks.file(item.id, 'deckcraft'))
    case 'sheet.sheet':
      return json({
        tabs: sheets.tabs(item.id).map(({ name: tab }) => {
          try {
            return { name: tab, html: sheets.html(item.id, tab), error: null }
          } catch (err) {
            return { name: tab, html: null, error: (err as Error).message }
          }
        }),
      })
    case 'sheet.xlsx':
      return Buffer.from(sheets.xlsx(item.id))
    case 'sheet.source':
      return Buffer.from(sheets.snapshot(item.id).book, 'base64')
    case 'dashboard.dashboard':
      return json(publicDashboard(resolveDashboard(item)))
    case 'dashboard.data-sheets': {
      // The sheets its tiles read, as they are, so a copy brings its numbers.
      const out: Record<string, { title: string; book: string }> = {}
      for (const t of (item.data.tiles as Array<{ sheet?: string }> | undefined) ?? []) {
        const s = t.sheet ? getItem(t.sheet) : null
        if (s?.type === 'sheet' && s.space_id === item.space_id && !out[s.id]) out[s.id] = { title: s.title, book: sheets.snapshot(s.id).book }
      }
      return json(out)
    }
    case 'report.code':
      return json({ files: await readFiles(item.id) })
    case 'report.page':
      // The page as published: its data as it was read now, with no links into the space.
      return Buffer.from(composeReport(await readFiles(item.id), item.space_id, publicReportData(resolveReport(item, { links: false }))))
    case 'report.data-sources': {
      // The sheets and tables its numbers come from, as they are, so a copy brings its numbers.
      const out: DataSources = { sheets: {}, databases: {} }
      const { sheets: sheetIds, databases: dbIds } = reportSourceItems(reportData(item))
      for (const id of sheetIds) {
        const s = getItem(id)
        if (s?.type === 'sheet' && s.space_id === item.space_id) out.sheets[s.id] = { title: s.title, book: sheets.snapshot(s.id).book }
      }
      for (const id of dbIds) {
        const d = getItem(id)
        if (d?.type === 'database' && d.space_id === item.space_id) out.databases[d.id] = { title: d.title, snapshot: snapshot(d) }
      }
      return json(out)
    }
    case 'database.database':
      return json(snapshot(item))
    case 'poll.results':
      return json(publicResults(item))
    case 'wiki.wiki':
      return json({ blocks: readBlocks(item.id) })
    case 'whiteboard.whiteboard':
      return json(readBoard(item.id))
    case 'kanban.kanban':
      return json(publicBoard(resolveKanban(item)))
    case 'kanban.data-sources': {
      // The tables and sheets its cards come from, as they are, so a copy brings its cards.
      const out: DataSources = { sheets: {}, databases: {} }
      for (const s of kanbanData(item).sources) {
        const src = getItem('database' in s ? s.database : s.sheet)
        if (!src || src.space_id !== item.space_id) continue
        if (src.type === 'database' && !out.databases[src.id]) out.databases[src.id] = { title: src.title, snapshot: snapshot(src) }
        if (src.type === 'sheet' && !out.sheets[src.id]) out.sheets[src.id] = { title: src.title, book: sheets.snapshot(src.id).book }
      }
      return json(out)
    }
    case 'calendar.calendar':
      return json(resolveCalendar(item))
    case 'scene.scene':
      return json(resolveScene(item))
    case 'form.form':
      return json({ survey: surveyJson(item, formContent(item)), data: formContent(item) })
    case 'design.design':
      return json({ frames: chosenFrames(item.id), files: listFiles(item.id).map(({ path, content }) => ({ path, content })) })
    case 'code.code':
    case 'page.code':
      return json({ files: await readFiles(item.id) })
    case 'page.page':
      return Buffer.from(composedCode(await readFiles(item.id), item.space_id))
  }
  throw new Error(`No part ${name} for a ${item.type}.`)
}

/** A Kanban board's tables and sheets, published with it for Make a copy. */
type DataSources = { sheets: Record<string, { title: string; book: string }>; databases: Record<string, { title: string; snapshot: Snapshot }> }

/** Every part a public page and Make a copy need, for this kind. */
function partNames(item: Item): string[] {
  const own: Record<Item['type'], string[]> = {
    doc: ['pdf', 'source'],
    slides: ['pdf', 'source'],
    pdf: [],
    sheet: ['sheet', 'xlsx', 'source'],
    dashboard: ['dashboard', 'data-sheets'],
    form: ['form'],
    compare: [],
    map: [],
    diagram: [],
    workflow: [],
    timeline: [],
    catalog: [],
    database: ['database'],
    kanban: ['kanban', 'data-sources'],
    calendar: ['calendar'],
    scene: ['scene'],
    media: [],
    weather: [],
    stock: [],
    invoice: [],
    wiki: ['wiki'],
    whiteboard: ['whiteboard'],
    report: ['code', 'page', 'data-sources'],
    poll: ['results'],
    design: ['design', ...new Set(chosenFrames(item.id).map((f) => `board:${f.path}`))],
    code: ['code'],
    page: ['code', 'page'],
  }
  return ['meta', ...own[item.type]]
}

/** Keeps the item as it is now as its published version. */
async function storeVersion(item: Item) {
  const parts = await Promise.all(partNames(item).map(async (name) => [name, await makePart(item, name)] as const))
  const hash = await contentHash(item)
  db.transaction(() => {
    db.prepare('DELETE FROM published_parts WHERE item_id = ?').run(item.id)
    for (const [name, body] of parts) db.prepare('INSERT INTO published_parts (item_id, name, body) VALUES (?, ?, ?)').run(item.id, name, body)
    db.prepare('UPDATE items SET publish_hash = ?, publish_seen_at = ?, published_at = ? WHERE id = ?').run(hash, item.updated_at, now(), item.id)
  })()
}

/** Whether the item is published now, and at which address (/p/<slug>). */
export function isPublished(itemId: string): { published: boolean; slug: string | null } {
  const r = db.prepare('SELECT publish_slug, published_at FROM items WHERE id = ?').get(itemId) as { publish_slug: string | null; published_at: number | null } | undefined
  return { published: !!r?.published_at, slug: r?.published_at ? r.publish_slug : null }
}

/** A part of the published version, or null. */
export function publishedPart(itemId: string, name: string): Buffer | null {
  const row = db.prepare('SELECT body FROM published_parts WHERE item_id = ? AND name = ?').get(itemId, name) as { body: Buffer } | undefined
  return row?.body ?? null
}
export const publishedJson = <T>(itemId: string, name: string): T | null => {
  const body = publishedPart(itemId, name)
  return body ? (JSON.parse(body.toString('utf8')) as T) : null
}

// ---- Publishing ----

type Row = { publish_slug: string | null; published_at: number | null; publish_download: number; publish_copy: number; publish_plain: number; publish_hash: string | null; publish_seen_at: number | null }
const row = (itemId: string) =>
  db.prepare('SELECT publish_slug, published_at, publish_download, publish_copy, publish_plain, publish_hash, publish_seen_at FROM items WHERE id = ?').get(itemId) as Row | undefined

/** `plain`: the page shows only the item on a padded page, without the brand's header and footer. */
export type PublishState = { published: boolean; slug: string | null; published_at: number | null; download: boolean; copy: boolean; plain: boolean; changed: boolean }

/**
 * Where and how the item is published, and whether it changed since. An item not edited since it
 * was published has not changed; one edited is compared by its content's fingerprint (an edit that
 * was undone is no change). A dashboard, a Kanban board or a poll is always compared: what it shows comes from its sheets and tables.
 */
export async function publishState(item: Item): Promise<PublishState> {
  const r = row(item.id)
  if (!r) return { published: false, slug: null, published_at: null, download: false, copy: false, plain: false, changed: false }
  const published = !!r.published_at
  let changed = false
  if (published && (item.type === 'dashboard' || item.type === 'report' || item.type === 'kanban' || item.type === 'poll' || item.updated_at > (r.publish_seen_at ?? 0))) {
    changed = (await contentHash(item)) !== r.publish_hash
    // The same content after an edit: remember this edit time, so the next look is quick.
    if (!changed && item.type !== 'dashboard' && item.type !== 'report' && item.type !== 'kanban' && item.type !== 'poll') db.prepare('UPDATE items SET publish_seen_at = ? WHERE id = ?').run(item.updated_at, item.id)
  }
  return { published, slug: r.publish_slug, published_at: r.published_at, download: !!r.publish_download, copy: !!r.publish_copy, plain: !!r.publish_plain, changed }
}

/**
 * Whether the item now differs from its published version, by its content's fingerprint alone:
 * unlike publishState, without the edit-time shortcut, so an edit the editor has not saved yet
 * (saves wait SAVE_DEBOUNCE) counts too.
 */
export async function differsFromPublished(item: Item): Promise<boolean> {
  return (await contentHash(item)) !== row(item.id)?.publish_hash
}

/**
 * The page's options, without publishing anything new. For a design, `frames` is what to publish
 * (keys from designFrames): a published design then shows the choice as a change to publish.
 */
export function setPublishOptions(item: Item, opts: { download?: boolean; copy?: boolean; plain?: boolean; frames?: string[] }) {
  const r = row(item.id)!
  const on = (v: boolean | undefined, was: number) => ((v ?? !!was) ? 1 : 0)
  db.prepare('UPDATE items SET publish_download = ?, publish_copy = ?, publish_plain = ? WHERE id = ?').run(on(opts.download, r.publish_download), on(opts.copy, r.publish_copy), on(opts.plain, r.publish_plain), item.id)
  if (opts.frames) {
    if (item.type !== 'design') throw new HTTPException(400, { message: 'Only a design chooses what to publish.' })
    const known = new Set(designFrames(item.id).map((f) => f.key))
    const unknown = opts.frames.filter((k) => !known.has(k))
    if (unknown.length) throw new HTTPException(400, { message: `Not on the canvas: ${unknown.join(', ')}.` })
    if (!opts.frames.length) throw new HTTPException(400, { message: 'Choose at least one board to publish.' })
    // A new choice is compared with the published one at the next look, edited or not.
    db.prepare('UPDATE items SET publish_boards = ?, publish_seen_at = NULL WHERE id = ?').run(JSON.stringify(opts.frames), item.id)
  }
}

/**
 * An item `actor` may publish or unpublish: always on the space owner's say, as in Folio's Publish
 * dialog. A person must own its space. An agent must be able to edit the space, and either it is
 * working on a chat request from the space's owner (the task's cap is the asker's role; the actor's
 * user is the agent's owner, the platform for the built-in agent), or it works on its own key and
 * its owner owns the space.
 */
export function publishableItem(itemId: string, actor: Actor): Item {
  if (!actor.agentId) {
    const { item } = requireItem(itemId, actor)
    requireSpace(item.space_id, actor, 'owner')
    return item
  }
  const { item } = requireItem(itemId, actor, 'edit')
  if (actor.task) {
    if (actor.task.cap !== 'owner') throw new HTTPException(403, { message: 'Only the space owner can have an item published. The person who asked is not the owner; ask the owner to publish it in Artifacts or to ask you.' })
  } else if (roleIn(item.space_id, actor.user.id) !== 'owner') {
    throw new HTTPException(403, { message: `Only the space owner's agents can publish. ${actor.agent} belongs to someone else; ask the owner to publish it in Artifacts.` })
  }
  return item
}

/** Publishes the item as it is now (first time, again after unpublishing, or its changes), keeping its address. */
export async function publish(item: Item) {
  const r = row(item.id)!
  if (!r.publish_slug) db.prepare('UPDATE items SET publish_slug = ? WHERE id = ?').run(newSlug(item.title), item.id)
  await storeVersion(item)
  // Only the space's owner (or their agent) publishes, so the event is theirs.
  const owner = db.prepare('SELECT owner_id FROM spaces WHERE id = ?').get(item.space_id) as { owner_id: string }
  track(owner.owner_id, r.published_at ? 'item republished' : 'item published', { kind: item.type })
  // An invoice's row in its space's list now says Sent.
  if (item.type === 'invoice') syncRow(item)
}

export function unpublish(item: Item) {
  db.prepare('UPDATE items SET published_at = NULL WHERE id = ?').run(item.id)
  db.prepare('DELETE FROM published_parts WHERE item_id = ?').run(item.id)
  if (item.type === 'invoice') syncRow(item)
}

/** The published item at an address, or null when there is none or it was unpublished. */
export function publishedItem(slug: string): Item | null {
  const r = db.prepare('SELECT id FROM items WHERE publish_slug = ? AND published_at IS NOT NULL').get(slug) as { id: string } | undefined
  return r ? getItem(r.id) : null
}

/** Makes sure a published item has its stored version (items published before versions were kept get one now). */
export async function ensureVersion(item: Item) {
  if (!publishedPart(item.id, 'meta')) await storeVersion(item)
}

/** The item an item invite link opens, when the link is still its link. */
export function linkedItem(itemId: string, token: string): Item | null {
  const r = db.prepare('SELECT id FROM items WHERE id = ? AND share_token = ?').get(itemId, token) as { id: string } | undefined
  return r ? getItem(r.id) : null
}

// ---- Make a copy (of the published version) ----

const UPLOAD = /\/api\/uploads\/(f_[A-Za-z0-9_-]{12})/g

/** Copies the space's images named in `text` into `toSpace` and points `text` at the copies. */
function copyUploads(text: string, fromSpace: string, toSpace: string, done: Map<string, string>) {
  return text.replace(UPLOAD, (whole, id: string) => {
    if (!done.has(id)) {
      const f = storedFile(id)
      if (!f || f.space_id !== fromSpace || !fs.existsSync(uploadPath(id))) return whole
      done.set(id, copyStoredFile(f, toSpace))
    }
    return `/api/uploads/${done.get(id)}`
  })
}

/**
 * A copy of `item`'s published version in `spaceId`, made by `actor`: the same content, its images
 * copied into the new space. Comments, responses and history stay with the original. A dashboard
 * brings copies of the spreadsheets its tiles read, so its numbers come from somewhere the copier can open.
 */
export async function copyPublished(item: Item, spaceId: string, actor: Actor): Promise<Item> {
  const meta = publishedJson<{ title: string; data: Record<string, unknown> }>(item.id, 'meta')!
  const { title } = meta
  const images = new Map<string, string>()
  const own = (text: string) => copyUploads(text, item.space_id, spaceId, images)
  const data = <T>(d: T): T => JSON.parse(own(JSON.stringify(d))) as T
  const source = () => publishedPart(item.id, 'source')!
  switch (item.type) {
    case 'sheet':
      return createSheetFromFile(spaceId, actor, title, source(), 'book.json')
    case 'doc':
      return createDocItem(spaceId, actor, title, { file: { bytes: source(), name: 'document.docx' } })
    case 'slides':
      return createSlidesItem(spaceId, actor, title, { bytes: source(), name: 'deck.deckcraft' })
    case 'pdf': {
      const fileId = meta.data.fileId
      if (typeof fileId !== 'string' || !fs.existsSync(filePath(fileId))) throw new Error('The PDF file is missing.')
      return createPdfItem(spaceId, actor, title, fs.readFileSync(filePath(fileId)), String(meta.data.fileName ?? `${title}.pdf`))
    }
    case 'dashboard': {
      const d = data(meta.data) as { tiles?: Array<{ sheet?: string }> }
      const books = publishedJson<Record<string, { title: string; book: string }>>(item.id, 'data-sheets') ?? {}
      const made = new Map<string, string>()
      for (const tile of d.tiles ?? []) {
        if (!tile.sheet) continue
        const book = books[tile.sheet]
        if (!book) continue
        if (!made.has(tile.sheet)) made.set(tile.sheet, createSheetFromFile(spaceId, actor, book.title, Buffer.from(book.book, 'base64'), 'book.json').id)
        tile.sheet = made.get(tile.sheet)
      }
      return createItem(spaceId, 'dashboard', title, actor, d as Record<string, unknown>)
    }
    case 'form':
    case 'compare':
    case 'map':
    case 'diagram':
    case 'workflow':
    case 'timeline':
    case 'catalog':
    case 'media':
    case 'weather':
    case 'stock':
      return createItem(spaceId, item.type, title, actor, data(meta.data))
    case 'invoice':
      return createItem(spaceId, 'invoice', title, actor, copyInvoice(data(meta.data), spaceId))
    case 'wiki':
      return createWikiItem(spaceId, actor, title, { blocks: copyableBlocks(data(publishedJson<{ blocks: WikiBlock[] }>(item.id, 'wiki')!.blocks)) })
    case 'whiteboard': {
      // Its elements as published; its pictures copied into the new space (data() does that).
      const copy = createItem(spaceId, 'whiteboard', title, actor, {})
      createBoardStateFrom(copy.id, data(publishedJson<BoardState>(item.id, 'whiteboard')!))
      return copy
    }
    case 'kanban': {
      // Its tables and sheets are copied too, so its cards come from somewhere the copier can open.
      const parts = publishedJson<DataSources>(item.id, 'data-sources') ?? { sheets: {}, databases: {} }
      const made = new Map<string, string>()
      const sources: KanbanSource[] = []
      for (const s of kanbanData({ ...item, data: meta.data }).sources) {
        if ('database' in s) {
          const got = parts.databases[s.database]
          if (!got) continue
          if (!made.has(s.database)) {
            const copy = createItem(spaceId, 'database', got.title, actor)
            restoreSnapshot(copy, data(got.snapshot))
            made.set(s.database, copy.id)
          }
          // A copied table has a new id and the same name and fields.
          const name = got.snapshot.tables.find((t) => t.id === s.table)?.name
          const table = tablesOf(made.get(s.database)!).find((t) => t.name === name)
          if (table) sources.push({ ...s, database: made.get(s.database)!, table: table.id })
        } else {
          const got = parts.sheets[s.sheet]
          if (!got) continue
          if (!made.has(s.sheet)) made.set(s.sheet, createSheetFromFile(spaceId, actor, got.title, Buffer.from(got.book, 'base64'), 'book.json').id)
          sources.push({ ...s, sheet: made.get(s.sheet)! })
        }
      }
      const d = kanbanData({ ...item, data: meta.data })
      return createItem(spaceId, 'kanban', title, actor, { ...(d.description ? { description: d.description } : {}), sources, columns: d.columns })
    }
    case 'report': {
      // Its page, and its sheets and tables copied too, so its numbers come from somewhere the copier can
      // open; the other items it reads stay behind, so those sources go (the page shows them as missing).
      const parts = publishedJson<DataSources>(item.id, 'data-sources') ?? { sheets: {}, databases: {} }
      const { files } = publishedJson<{ files: Files }>(item.id, 'code')!
      const made = new Map<string, string>()
      const sources: ReportSource[] = []
      for (const src of (data(meta.data) as { sources?: ReportSource[] }).sources ?? []) {
        if ('sheet' in src) {
          const got = parts.sheets[src.sheet]
          if (!got) continue
          if (!made.has(src.sheet)) made.set(src.sheet, createSheetFromFile(spaceId, actor, got.title, Buffer.from(got.book, 'base64'), 'book.json').id)
          sources.push({ ...src, sheet: made.get(src.sheet)! })
        } else if ('database' in src) {
          const got = parts.databases[src.database.item]
          if (!got) continue
          if (!made.has(src.database.item)) {
            const copy = createItem(spaceId, 'database', got.title, actor)
            restoreSnapshot(copy, data(got.snapshot))
            made.set(src.database.item, copy.id)
          }
          // A copied table keeps its name and fields, which is how the source names them.
          sources.push({ ...src, database: { ...src.database, item: made.get(src.database.item)! } })
        }
      }
      const mine = Object.fromEntries(Object.entries(files).map(([p, text]) => [p, own(text)]))
      return createReportItem(spaceId, actor, title, { files: mine, sources: sources as unknown as Array<Record<string, unknown>>, message: `Copied from “${title}”` })
    }
    case 'calendar': {
      // Its events, as published.
      const copy = createItem(spaceId, 'calendar', title, actor, data(meta.data))
      copyEvents(data(publishedJson<Calendar>(item.id, 'calendar')!.events), copy, actor)
      return copy
    }
    case 'scene': {
      // Its settings and objects, as published; their models and pictures copied into the new space.
      const copy = createItem(spaceId, 'scene', title, actor, data(meta.data))
      copyObjects(data(publishedJson<Scene>(item.id, 'scene')!.objects), copy, actor)
      return copy
    }
    case 'poll': {
      // The question, options and settings; no votes (they are the original's people's), a new votes sheet.
      const { votes: _to, ...d } = pollData({ ...item, data: data(meta.data) })
      const options = d.options.map(({ added_by: _a, ...o }) => o)
      return createItem(spaceId, 'poll', title, actor, { ...d, options, votes: await connectVotes(spaceId, actor, title, options.map((o) => o.title)) })
    }
    case 'database': {
      const copy = createItem(spaceId, 'database', title, actor)
      restoreSnapshot(copy, data(publishedJson<Snapshot>(item.id, 'database')!))
      return copy
    }
    case 'design': {
      const design = publishedJson<{ files: Array<{ path: string; content: string }> }>(item.id, 'design')!
      const copy = createItem(spaceId, 'design', title, actor)
      await writeFiles(copy, actor, design.files.map((f) => ({ path: f.path, content: own(f.content), base: null })))
      return copy
    }
    case 'code':
    case 'page': {
      const { files } = publishedJson<{ files: Files }>(item.id, 'code')!
      const mine = Object.fromEntries(Object.entries(files).map(([p, text]) => [p, own(text)]))
      return (item.type === 'code' ? createCodeItem : createPageItem)(spaceId, actor, title, mine, `Copied from “${title}”`)
    }
  }
}
