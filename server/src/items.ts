/** Creating and removing items — the one place both the web app and agents go through. */
import fs from 'node:fs'
import path from 'node:path'
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import type { Actor } from './auth.ts'
import { hocuspocus } from './collab.ts'
import { codeChannel, createCodeState } from './code/files.ts'
import type { Files } from './code/versions.ts'
import { DATA_DIR, db, FILES_DIR, now } from './db.ts'
import { docName } from './docs/docs.ts'
import { type Cell, sheets } from './sheets/engine.ts'
import { createDesign, starterBoard } from './design/design.ts'
import { addCriteria, addOptions } from './compare/compare.ts'
import { cleanDashboardLook, cleanTiles, fitNumbers } from './dashboards/dashboard.ts'
import { cleanSources as cleanReportSources, STARTER_REPORT } from './reports/report.ts'
import { THEME_FILE, themeCss } from './reports/theme.ts'
import { type FieldInput, seedTables } from './databases/database.ts'
import { addEdges, addGroups, addNodes, checkDiagram, type DiagramData, DIRECTIONS } from './diagrams/diagram.ts'
import { cleanLook, cleanQuestions, type FormData } from './forms/form.ts'
import { addEntries, checkTimeline, spans } from './timelines/timeline.ts'
import { cleanPlaces } from './maps/maps.ts'
import { addProducts } from './products/products.ts'
import { addEvents, type CalendarView, type EventInput } from './calendars/calendar.ts'
import { addObjects, cleanSettings, type ObjectInput, type SettingsInput } from './scenes/scene.ts'
import { cleanChapters, cleanTranscript, type MediaData } from './media/media.ts'
import { newWeatherData } from './weather/weather.ts'
import { newStockData } from './stocks/stocks.ts'
import { type InvoiceChanges, type LineInput, newInvoice } from './invoices/invoice.ts'
import { type BlockInput, createWikiState, wikiChannel } from './wiki/wiki.ts'
import { boardChannel, createBoardState } from './whiteboards/board.ts'
import type { ElementInput } from './whiteboards/elements.ts'
import { syncRow } from './invoices/list.ts'
import { cleanSources, type SourceInput } from './kanbans/kanban.ts'
import type { PollData } from './polls/polls.ts'
import { decks } from './slides/engine.ts'
import { words } from './words/engine.ts'
import { type EditOperation, editVariables, editWorkflow, saveWorkflow, type VariableOperation, type WorkflowState } from './workflows/workflow.ts'
import type { WorkflowComputer } from '../../shared/workflow-blocks/index.ts'
import { createItem, deleteItem, getItem, type Item, setItemData } from './spaces.ts'

export const MAX_PDF_BYTES = 50 * 1024 * 1024

export async function createSheetItem(spaceId: string, actor: Actor, title: string, tabs?: Array<{ name: string; rows?: Cell[][] }>) {
  const item = createItem(spaceId, 'sheet', title, actor)
  try {
    sheets.create(item.id, item.title, tabs)
  } catch (err) {
    deleteItem(item.id)
    sheets.drop(item.id)
    throw new HTTPException(400, { message: `Could not build the spreadsheet: ${(err as Error).message}` })
  }
  return item
}

/** A workbook from a file someone brought: the format follows `fileName`'s extension. */
export function createSheetFromFile(spaceId: string, actor: Actor, title: string, bytes: Uint8Array, fileName: string) {
  const item = createItem(spaceId, 'sheet', title, actor)
  try {
    sheets.createFromFile(item.id, item.title, bytes, fileName)
  } catch (err) {
    deleteItem(item.id)
    sheets.drop(item.id)
    throw new HTTPException(400, { message: `Could not open ${fileName}: ${(err as Error).message}` })
  }
  return item
}

/**
 * A document (WordCraft): blank, written in Markdown, or read from a file — a .docx, .odt, .rtf,
 * .html, .txt, or a Word 97-2003 .doc.
 */
export function createDocItem(spaceId: string, actor: Actor, title: string, source: { markdown?: string; file?: { bytes: Uint8Array; name: string } } = {}) {
  const item = createItem(spaceId, 'doc', title, actor)
  const file = source.file ?? (source.markdown?.trim() ? { bytes: Buffer.from(source.markdown), name: 'document.md' } : undefined)
  try {
    words.create(item.id, file)
  } catch (err) {
    deleteItem(item.id)
    words.drop(item.id)
    throw new HTTPException(400, { message: `Could not make the document: ${(err as Error).message}` })
  }
  return item
}

/**
 * A slide deck (DeckCraft): a title slide, or the slides of a file — a .pptx, DeckCraft's own file,
 * or an outline (.md: each heading starts a slide, list items are its bullets; .txt: unindented
 * lines start slides, tab-indented lines are bullets).
 */
export function createSlidesItem(spaceId: string, actor: Actor, title: string, file?: { bytes: Uint8Array; name: string }) {
  const item = createItem(spaceId, 'slides', title, actor)
  try {
    decks.create(item.id, item.title, file)
  } catch (err) {
    deleteItem(item.id)
    decks.drop(item.id)
    throw new HTTPException(400, { message: `Could not build the deck: ${(err as Error).message}` })
  }
  return item
}

/** A design: its system, components and artboards (one starter screen when none are given). */
export async function createDesignItem(spaceId: string, actor: Actor, title: string, input?: Parameters<typeof createDesign>[2]) {
  const item = createItem(spaceId, 'design', title, actor)
  try {
    await createDesign(item, actor, input?.boards.length ? input : { boards: [{ name: 'Main', html: starterBoard(item.title), width: 1440, height: 900, kind: 'page' }] })
  } catch (err) {
    deleteItem(item.id)
    throw err
  }
  return item
}

/** A map of places; with none yet, an empty one an agent fills. */
export function createMapItem(spaceId: string, actor: Actor, title: string, input: { subtitle?: string; places?: Array<Record<string, unknown>> } = {}) {
  const places = cleanPlaces(input.places ?? [])
  return createItem(spaceId, 'map', title, actor, { ...(input.subtitle?.trim() ? { subtitle: input.subtitle.trim().slice(0, 300) } : {}), places })
}

/** A comparison: criteria, then options with their values on them; with none yet, an empty one an agent fills. */
export function createCompareItem(
  spaceId: string, actor: Actor, title: string,
  input: { subtitle?: string; verdict?: string; criteria?: Array<Record<string, unknown>>; options?: Array<Record<string, unknown>> } = {},
) {
  // Keys left out are made from the labels, unique ("price", "price_2"); at most one pick.
  const { criteria, options } = addOptions(addCriteria({ criteria: [], options: [] }, input.criteria ?? []), input.options ?? [])
  return createItem(spaceId, 'compare', title, actor, {
    ...(input.subtitle?.trim() ? { subtitle: input.subtitle.trim().slice(0, 300) } : {}),
    ...(input.verdict?.trim() ? { verdict: input.verdict.trim().slice(0, 1000) } : {}),
    criteria,
    options,
  })
}

/** A dashboard or report: tiles reading ranges of the space's sheets, and text; with none yet, an empty one an agent fills. */
export function createDashboardItem(spaceId: string, actor: Actor, title: string, input: { subtitle?: string; look?: Record<string, unknown>; tiles?: Array<Record<string, unknown>> } = {}) {
  const look = cleanDashboardLook(input.look)
  const tiles = fitNumbers(cleanTiles(input.tiles ?? [], spaceId), look)
  return createItem(spaceId, 'dashboard', title, actor, { ...(input.subtitle?.trim() ? { subtitle: input.subtitle.trim().slice(0, 300) } : {}), ...(look ? { look } : {}), tiles })
}

/**
 * A report: its page (index.html and the files beside it, a live code item like a working page's) and its
 * sources, checked (each must be in this space and read now). With no files, a starter that lists its sources.
 */
export function createReportItem(spaceId: string, actor: Actor, title: string, input: { files?: Files; sources?: Array<Record<string, unknown>>; message?: string; design?: Record<string, unknown>; theme?: string } = {}) {
  if (input.files && !Object.hasOwn(input.files, 'index.html')) throw new HTTPException(400, { message: 'A report needs an index.html: the page starts there.' })
  const sources = cleanReportSources(input.sources ?? [], spaceId, null)
  const item = createItem(spaceId, 'report', title, actor, { sources, ...(input.design ? { design: input.design } : {}) })
  try {
    // Every report carries the standard look as theme.css; one that brings its own keeps it.
    const files = input.files ?? { 'index.html': STARTER_REPORT(item.title) }
    createCodeState(item.id, Object.hasOwn(files, THEME_FILE) ? files : { ...files, [THEME_FILE]: themeCss(input.theme) }, actor, input.message ?? 'Created')
  } catch (err) {
    deleteItem(item.id)
    throw err
  }
  return item
}

/**
 * A database (Airtable-style tables): the tables given, with their fields and records; with none, one
 * table to fill. A table that does not check out undoes the whole item, so nothing half-made is left.
 */
export function createDatabaseItem(spaceId: string, actor: Actor, title: string, tables?: Array<{ name: string; fields?: FieldInput[]; records?: Array<Record<string, unknown>> }>) {
  const item = createItem(spaceId, 'database', title, actor)
  try {
    seedTables(item, tables, actor)
  } catch (err) {
    deleteItem(item.id)
    throw err
  }
  return item
}

/** A product catalog (a shopping history, a wish list); with none yet, an empty one an agent or a person fills. */
export function createProductsItem(spaceId: string, actor: Actor, title: string, input: { subtitle?: string; products?: Array<Record<string, unknown>> } = {}) {
  const { products } = addProducts({ products: [] }, input.products ?? [])
  return createItem(spaceId, 'catalog', title, actor, { ...(input.subtitle?.trim() ? { subtitle: input.subtitle.trim().slice(0, 300) } : {}), products })
}

/**
 * A Kanban board: cards from the database tables and spreadsheets given (`sources`), in columns by each
 * one's group field; with none yet, a board to connect.
 */
export function createKanbanItem(spaceId: string, actor: Actor, title: string, input: { description?: string; sources?: SourceInput[]; columns?: string[] } = {}) {
  const sources = cleanSources(input.sources ?? [], spaceId)
  const columns = [...new Set((input.columns ?? []).map((c) => c.trim().slice(0, 200)).filter(Boolean))]
  return createItem(spaceId, 'kanban', title, actor, { ...(input.description?.trim() ? { description: input.description.trim().slice(0, 2000) } : {}), sources, columns })
}

/** A calendar, with its first events (kept in calendar_events); with none, an empty one people and agents fill. */
export function createCalendarItem(spaceId: string, actor: Actor, title: string, input: { view?: CalendarView; events?: EventInput[] } = {}) {
  const item = createItem(spaceId, 'calendar', title, actor, input.view && input.view !== 'month' ? { view: input.view } : {})
  if (input.events?.length) addEvents(item, actor, input.events)
  return item
}

/**
 * A 3D scene: its settings (in the item) and first objects (kept in scene_objects); with none, an empty one
 * people and agents fill. Made in one go: an object refused leaves no scene behind.
 */
export function createSceneItem(spaceId: string, actor: Actor, title: string, input: SettingsInput & { objects?: ObjectInput[] } = {}) {
  const { objects, ...settings } = input
  const clean = cleanSettings(settings)
  return db.transaction(() => {
    const item = createItem(spaceId, 'scene', title, actor, clean as unknown as Record<string, unknown>)
    if (objects?.length) addObjects(item, actor, objects)
    return item
  })()
}

/** Media to review together: a video, sound or picture (stored, or a YouTube or Vimeo video); none yet, an empty one a person drops a file on. */
export function createMediaItem(spaceId: string, actor: Actor, title: string, input: Pick<MediaData, 'kind' | 'file' | 'embed' | 'description'> & { chapters?: unknown[]; transcript?: unknown[] } = {}) {
  const data: MediaData = {
    ...(input.kind ? { kind: input.kind } : {}),
    ...(input.file ? { file: input.file } : {}),
    ...(input.embed ? { embed: input.embed } : {}),
    ...(input.description?.trim() ? { description: input.description.trim().slice(0, 5000) } : {}),
    ...(input.chapters?.length && input.kind !== 'image' ? { chapters: cleanChapters(input.chapters) } : {}),
    ...(input.transcript?.length && input.kind !== 'image' ? { transcript: cleanTranscript(input.transcript) } : {}),
  }
  return createItem(spaceId, 'media', title, actor, data as Record<string, unknown>)
}

/** A weather map: its places (found by name, by id or by coordinates), the area it frames and the heat map it opens on; with none, the world, for people to add places to. */
export function createWeatherItem(spaceId: string, actor: Actor, title: string, input: Parameters<typeof newWeatherData>[0] = {}) {
  return createItem(spaceId, 'weather', title, actor, newWeatherData(input) as unknown as Record<string, unknown>)
}

/** A stock chart: its tickers (checked against the market), the range and chart it opens on; with none, for people to add tickers to. */
export async function createStockItem(spaceId: string, actor: Actor, title: string, input: Parameters<typeof newStockData>[0] = {}) {
  return createItem(spaceId, 'stock', title, actor, (await newStockData(input)) as unknown as Record<string, unknown>)
}


/** An invoice: numbered in its space, with the sender and payment details of its last one, and `input` over it. */
export function createInvoiceItem(spaceId: string, actor: Actor, title: string, input: InvoiceChanges & { lines?: LineInput[] } = {}) {
  const item = createItem(spaceId, 'invoice', title, actor, {})
  try {
    setItemData(item.id, newInvoice(item, input) as unknown as Record<string, unknown>)
    const made = getItem(item.id)!
    // Its row in the space's invoice list, if the space keeps one.
    syncRow(made)
    return made
  } catch (err) {
    deleteItem(item.id)
    throw err
  }
}
export type { InvoiceChanges, LineInput }

/** A poll: its question (the title), options and settings, checked, and where its votes go (polls/target.ts). */
export function createPollItem(spaceId: string, actor: Actor, title: string, data: PollData) {
  return createItem(spaceId, 'poll', title, actor, data as unknown as Record<string, unknown>)
}

/** A form or survey; with no questions yet, an empty one an agent fills. */
export function createFormItem(spaceId: string, actor: Actor, title: string, input: Partial<Omit<FormData, 'questions' | 'sheet' | 'sheet_rows' | 'look'>> & { questions?: Array<Record<string, unknown>>; look?: Record<string, unknown> } = {}) {
  const questions = cleanQuestions(input.questions ?? [])
  const s = (v: string | undefined, max: number) => (v?.trim() ? v.trim().slice(0, max) : undefined)
  const data = { look: cleanLook(input.look), description: s(input.description, 1000), submit_label: s(input.submit_label, 40), thank_you: s(input.thank_you, 1000), anonymous: input.anonymous || undefined, questions }
  return createItem(spaceId, 'form', title, actor, Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)))
}

/** A diagram of nodes and edges (and groups around nodes); with none yet, an empty one an agent fills. */
export function createDiagramItem(
  spaceId: string, actor: Actor, title: string,
  input: { subtitle?: string; direction?: string; nodes?: Array<Record<string, unknown>>; edges?: Array<Record<string, unknown>>; groups?: Array<Record<string, unknown>> } = {},
) {
  const direction = (DIRECTIONS as readonly string[]).includes(input.direction ?? '') ? (input.direction as DiagramData['direction']) : 'TB'
  const d: DiagramData = {
    subtitle: input.subtitle?.trim().slice(0, 300) || undefined,
    direction,
    nodes: [],
    edges: [],
    groups: [],
  }
  // Ids left out are made from the labels, unique ("step", "step-2").
  const built = addEdges(addNodes(addGroups(d, input.groups ?? []), input.nodes ?? []), input.edges ?? [])
  Object.assign(d, built)
  checkDiagram(d)
  return createItem(spaceId, 'diagram', title, actor, Object.fromEntries(Object.entries(d).filter(([k, v]) => v !== undefined && !(k === 'groups' && !d.groups.length))))
}

/** A workflow of Sim's blocks: its blocks and the edges between them, checked; with none given, a Start block to build from. */
/**
 * A workflow: it starts with a Start block (id "start"), as a new Sim workflow does; `operations` and
 * `variables` are Sim's edit_workflow and set_global_workflow_variables operations applied to it.
 */
export function createWorkflowItem(spaceId: string, actor: Actor, title: string, input: { description?: string; operations?: EditOperation[]; variables?: VariableOperation[]; computer?: WorkflowComputer } = {}) {
  // It runs as the person it is made for: who asked, when an agent makes it on someone's request (the built-in
  // agent works under a platform account that is in no space); otherwise who made it.
  let d: WorkflowState = editWorkflow({ description: input.description?.trim() || undefined, blocks: {}, edges: [], variables: {}, runsAs: actor.task?.requesterId ?? actor.user.id }, [{ operation_type: 'add', block_id: 'start', params: { type: 'start_trigger', name: 'Start', position: { x: 0, y: 0 } } }])
  if (input.variables?.length) d = editVariables(d, input.variables)
  if (input.operations?.length) d = editWorkflow(d, input.operations)
  if (input.computer) d = { ...d, computer: input.computer }
  const item = createItem(spaceId, 'workflow', title, actor, {})
  try {
    saveWorkflow(item, d)
  } catch (err) {
    deleteItem(item.id)
    throw err
  }
  return getItem(item.id)!
}

/** A timeline or roadmap: phases, tasks and milestones on dates, and what waits on what; with none yet, an empty one an agent fills. */
export function createTimelineItem(
  spaceId: string, actor: Actor, title: string,
  input: { subtitle?: string; entries?: Array<Record<string, unknown>>; dependencies?: Array<{ from: string; to: string }> } = {},
) {
  const d = { subtitle: input.subtitle?.trim().slice(0, 300) || undefined, entries: spans(addEntries({ entries: [], dependencies: [] }, input.entries ?? []).entries), dependencies: (input.dependencies ?? []).map((x) => ({ from: x.from, to: x.to })) }
  checkTimeline(d)
  return createItem(spaceId, 'timeline', title, actor, Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)))
}

export function filePath(fileId: string) {
  return path.join(FILES_DIR, `${fileId}.pdf`)
}

/** A whiteboard: its first elements, if any. */
export function createWhiteboardItem(spaceId: string, actor: Actor, title: string, elements: ElementInput[] = []) {
  const item = createItem(spaceId, 'whiteboard', title, actor, {})
  try {
    return { item, ...createBoardState(item, actor, elements) }
  } catch (err) {
    deleteItem(item.id)
    throw err
  }
}

/** A wiki page: its first blocks, and the page it sits under, if any. */
export function createWikiItem(spaceId: string, actor: Actor, title: string, input: { blocks?: BlockInput[]; parent?: string } = {}) {
  const parent = input.parent ? getItem(input.parent) : null
  if (input.parent && (parent?.space_id !== spaceId || parent.type !== 'wiki')) throw new HTTPException(400, { message: `${input.parent} is not a wiki page of this space.` })
  const item = createItem(spaceId, 'wiki', title, actor, input.parent ? { parent: input.parent } : {})
  try {
    createWikiState(item, input.blocks ?? [], actor)
  } catch (err) {
    deleteItem(item.id)
    throw err
  }
  return item
}

/** A code item: its files (a README for one made empty), as version 1. */
export function createCodeItem(spaceId: string, actor: Actor, title: string, files?: Files, message = 'Created') {
  const item = createItem(spaceId, 'code', title, actor)
  try {
    createCodeState(item.id, files && Object.keys(files).length ? files : { 'README.md': `# ${item.title}\n` }, actor, message)
  } catch (err) {
    deleteItem(item.id)
    throw err
  }
  return item
}

/** A starter for a page someone adds themselves: it already does something when clicked. */
const STARTER_PAGE = (title: string) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title.replace(/[<&]/g, '')}</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <main>
    <h1>${title.replace(/[<&]/g, '')}</h1>
    <p>Clicked <strong id="count">0</strong> times.</p>
    <button id="add" type="button">Click me</button>
  </main>
  <script src="app.js"></script>
</body>
</html>
`
const STARTER_CSS = `body { margin: 0; font: 16px/1.5 system-ui, sans-serif; color: #18181b; }
main { max-width: 40rem; margin: 4rem auto; padding: 0 1.5rem; }
button { font: inherit; padding: 0.5rem 1rem; border-radius: 0.5rem; border: 1px solid #d4d4d8; background: #fff; cursor: pointer; }
`
const STARTER_JS = `let count = 0
document.getElementById('add').addEventListener('click', () => {
  count += 1
  document.getElementById('count').textContent = String(count)
})
`

/** A working page: index.html (where it starts) and any CSS, JavaScript or SVG files beside it. */
export function createPageItem(spaceId: string, actor: Actor, title: string, files?: Files, message = 'Created', data: Record<string, unknown> = {}) {
  if (files && !Object.hasOwn(files, 'index.html')) throw new HTTPException(400, { message: 'A page needs an index.html: the page starts there.' })
  const item = createItem(spaceId, 'page', title, actor, data)
  try {
    createCodeState(item.id, files ?? { 'index.html': STARTER_PAGE(item.title), 'style.css': STARTER_CSS, 'app.js': STARTER_JS }, actor, message)
  } catch (err) {
    deleteItem(item.id)
    throw err
  }
  return item
}

export function createPdfItem(spaceId: string, actor: Actor, title: string, bytes: Buffer, fileName: string) {
  if (bytes.length > MAX_PDF_BYTES) throw new HTTPException(413, { message: 'PDFs up to 50 MB.' })
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw new HTTPException(400, { message: 'That file is not a PDF.' })
  const fileId = `f_${nanoid(12)}`
  fs.writeFileSync(filePath(fileId), bytes)
  db.prepare('INSERT INTO files (id, space_id, name, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    fileId, spaceId, fileName, 'application/pdf', bytes.length, now(),
  )
  return createItem(spaceId, 'pdf', title || fileName.replace(/\.pdf$/i, ''), actor, { fileId, fileName, size: bytes.length })
}

export async function removeItem(item: Item) {
  if (item.type === 'sheet') sheets.drop(item.id)
  if (item.type === 'doc') {
    words.drop(item.id)
    hocuspocus.closeConnections(docName(item.id))
    hocuspocus.closeConnections(`word.${item.id}`)
  }
  if (item.type === 'sheet') hocuspocus.closeConnections(`sheet.${item.id}`)
  if (item.type === 'code' || item.type === 'page' || item.type === 'report') hocuspocus.closeConnections(codeChannel(item.id))
  if (item.type === 'wiki') hocuspocus.closeConnections(wikiChannel(item.id))
  if (item.type === 'whiteboard') hocuspocus.closeConnections(boardChannel(item.id))
  if (item.type === 'slides') {
    decks.drop(item.id)
    hocuspocus.closeConnections(`deck.${item.id}`)
    fs.rmSync(path.join(DATA_DIR, 'decks', item.id), { recursive: true, force: true })
  }
  if (item.type === 'pdf' && typeof item.data.fileId === 'string') {
    fs.rmSync(filePath(item.data.fileId), { force: true })
    db.prepare('DELETE FROM files WHERE id = ?').run(item.data.fileId)
  }
  deleteItem(item.id)
}

export function itemUrl(base: string, item: Item) {
  return `${base}/s/${item.space_id}/${item.id}`
}

export function requireExistingItem(itemId: string) {
  const item = getItem(itemId)
  if (!item) throw new HTTPException(404, { message: `No item ${itemId}.` })
  return item
}
