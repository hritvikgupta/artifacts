/** Items in a space: creating, renaming, ordering, deleting; PDF upload and download. */
import fs from 'node:fs'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { requireActor } from '../auth.ts'
import { createReportItem, createWhiteboardItem, createWikiItem, createCodeItem, createCompareItem, createDashboardItem, createDatabaseItem, createDesignItem, createDiagramItem, createFormItem, createCalendarItem, createKanbanItem, createMediaItem, createPollItem, createSceneItem, createTimelineItem, createWeatherItem, createStockItem, createInvoiceItem, createDocItem, createMapItem, createPageItem, createPdfItem, createProductsItem, createSheetItem, createSlidesItem, filePath, removeItem } from '../items.ts'
import { applyOps as databaseOps, databaseView, FIELD_TYPES, type Op as DatabaseOp, recordPage, recordsView } from '../databases/database.ts'
import { cleanDashboardLook, dashboardData, fitNumbers, flow, pack, PALETTES, resolveDashboard, SCALES, saveDashboard } from '../dashboards/dashboard.ts'
import { resolveReport } from '../reports/report.ts'
import { applyOps as compareOps, compareData, fillImages, saveCompare } from '../compare/compare.ts'
import { applyOps as productOps, fillFromPages, productsData, readPages, saveProducts } from '../products/products.ts'
import { applyOps, diagramData, saveDiagram } from '../diagrams/diagram.ts'
import { applyOps as timelineOps, saveTimeline, timelineData } from '../timelines/timeline.ts'
import { cleanLook, formData, isAsked, lookOf, myResponse, responseCount, responses, saveForm, storeMedia, submitResponse, summarize, surveyJson } from '../forms/form.ts'
import { emitSpace } from '../events.ts'
import { applyPollOps, moveVotes, pollData, pollResults, suggestOption, vote } from '../polls/polls.ts'
import { connectVotes } from '../polls/target.ts'
import { cleanChapters, cleanTranscript, mediaData, saveMedia, storeMedia as storeMediaFile } from '../media/media.ts'
import { addEvents, changeEvent, deleteEvents, findEvent, resolveCalendar, setView, VIEWS } from '../calendars/calendar.ts'
import { addObjects, changeObject, cleanSettings, copyObject, deleteObjects, findObject, type ObjectInput, resolveScene, saveSettings, sceneSettings, storeModel } from '../scenes/scene.ts'
import { addCard, cardDetails, cleanSources, connectable, deleteCards, editCard, kanbanData, moveCard, renameColumn, resolveKanban, saveKanban, setColumns } from '../kanbans/kanban.ts'
import { linkSheet } from '../forms/sheet.ts'
import { atLeast, requireItem, requireSpace, updateItem } from '../spaces.ts'
import { body } from './util.ts'

export const items = new Hono()

items.post('/spaces/:id/items', async (c) => {
  const actor = requireActor(c)
  const b = await body(c, z.object({ type: z.enum(['sheet', 'doc', 'slides', 'design', 'map', 'compare', 'dashboard', 'form', 'diagram', 'timeline', 'code', 'page', 'database', 'catalog', 'kanban', 'poll', 'calendar', 'media', 'scene', 'weather', 'stock', 'invoice', 'wiki', 'report', 'whiteboard']), title: z.string().max(200), parent: z.string().max(40).optional(), design_kind: z.enum(['prototype', 'website']).optional() }))
  requireSpace(c.req.param('id'), actor, 'edit')
  const spaceId = c.req.param('id')
  const item =
    b.type === 'sheet'
      ? await createSheetItem(spaceId, actor, b.title)
      : b.type === 'doc'
        ? createDocItem(spaceId, actor, b.title)
        : b.type === 'design'
          ? await createDesignItem(spaceId, actor, b.title)
          : b.type === 'map'
            ? createMapItem(spaceId, actor, b.title)
            : b.type === 'compare'
              ? createCompareItem(spaceId, actor, b.title)
              : b.type === 'dashboard'
                ? createDashboardItem(spaceId, actor, b.title)
                : b.type === 'form'
                  ? createFormItem(spaceId, actor, b.title)
                  : b.type === 'diagram'
                    ? createDiagramItem(spaceId, actor, b.title)
                    : b.type === 'timeline'
                      ? createTimelineItem(spaceId, actor, b.title)
                      : b.type === 'code'
                        ? createCodeItem(spaceId, actor, b.title)
                        : b.type === 'page'
                          ? createPageItem(spaceId, actor, b.title, undefined, 'Created', b.design_kind ? { design: { kind: b.design_kind } } : {})
                          : b.type === 'database'
                            ? createDatabaseItem(spaceId, actor, b.title)
                            : b.type === 'catalog'
                              ? createProductsItem(spaceId, actor, b.title)
                              : b.type === 'kanban'
                                ? createKanbanItem(spaceId, actor, b.title)
                                : b.type === 'poll'
                                  ? createPollItem(spaceId, actor, b.title, { options: [] })
                                  : b.type === 'calendar'
                                    ? createCalendarItem(spaceId, actor, b.title)
                                    : b.type === 'media'
                                      ? createMediaItem(spaceId, actor, b.title)
                                      : b.type === 'scene'
                                        ? createSceneItem(spaceId, actor, b.title)
                                        : b.type === 'weather'
                                          ? createWeatherItem(spaceId, actor, b.title)
                                          : b.type === 'stock'
                                            ? await createStockItem(spaceId, actor, b.title)
                                            : b.type === 'invoice'
                                              ? createInvoiceItem(spaceId, actor, b.title)
                                              : b.type === 'wiki'
                                                ? createWikiItem(spaceId, actor, b.title, { parent: b.parent })
                                                : b.type === 'report'
                                                  ? createReportItem(spaceId, actor, b.title)
                                                  : b.type === 'whiteboard'
                                                    ? createWhiteboardItem(spaceId, actor, b.title).item
                              : createSlidesItem(spaceId, actor, b.title)
  return c.json(item)
})

/** PDF upload — the browser and agents (Bearer key) both use this. Form field "file", optional "title". */
items.post('/spaces/:id/pdf', async (c) => {
  const actor = requireActor(c)
  requireSpace(c.req.param('id'), actor, 'edit')
  const form = await c.req.formData()
  const file = form.get('file')
  if (!(file instanceof File)) throw new HTTPException(400, { message: 'Send the PDF as form field "file".' })
  const title = String(form.get('title') ?? '')
  return c.json(createPdfItem(c.req.param('id'), actor, title, Buffer.from(await file.arrayBuffer()), file.name))
})

items.patch('/items/:id', async (c) => {
  const b = await body(c, z.object({ title: z.string().min(1).max(200).optional(), position: z.number().optional() }))
  requireItem(c.req.param('id'), requireActor(c), 'edit')
  updateItem(c.req.param('id'), b)
  return c.json({ ok: true })
})

items.delete('/items/:id', async (c) => {
  const actor = requireActor(c)
  const { item } = requireItem(c.req.param('id'), actor, 'edit')
  // Removing an item from its space is for the space's editors, not people given only the item.
  requireSpace(item.space_id, actor, 'edit')
  await removeItem(item)
  return c.json({ ok: true })
})

items.get('/items/:id/file', (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c))
  const fileId = item.data.fileId
  if (item.type !== 'pdf' || typeof fileId !== 'string' || !fs.existsSync(filePath(fileId))) throw new HTTPException(404, { message: 'No file.' })
  return new Response(fs.readFileSync(filePath(fileId)), {
    headers: { 'content-type': 'application/pdf', 'cache-control': 'private, max-age=3600' },
  })
})

/** A report's data as its page gets it (window.ARTIFACTS): each source read as it is now, and the ones that can't be. */
items.get('/items/:id/report', (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c))
  if (item.type !== 'report') throw new HTTPException(400, { message: 'Not a report.' })
  return c.json(resolveReport(item))
})

/** A dashboard's tiles with their numbers, read from the sheets as they are now. */
items.get('/items/:id/dashboard', (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c))
  if (item.type !== 'dashboard') throw new HTTPException(400, { message: 'Not a dashboard.' })
  return c.json(resolveDashboard(item))
})

/** Where people dragged and resized the tiles. */
items.put('/items/:id/layout', async (c) => {
  const b = await body(c, z.object({ tiles: z.array(z.object({ id: z.string(), x: z.number().int().min(0), y: z.number().int().min(0), w: z.number().int().min(1).max(12), h: z.number().int().min(1).max(24) })).max(40) }))
  const { item } = requireItem(c.req.param('id'), requireActor(c), 'edit')
  if (item.type !== 'dashboard') throw new HTTPException(400, { message: 'Not a dashboard.' })
  const data = dashboardData(item)
  const at = new Map(b.tiles.map((t) => [t.id, t]))
  const tiles = flow(data.tiles.map((t) => {
    const p = at.get(t.id)
    return p ? { ...t, x: Math.min(p.x, 12 - p.w), y: p.y, w: p.w, h: p.h } : t
  }))
  saveDashboard(item, { ...data, tiles })
  return c.json({ ok: true })
})

/** People who can edit a dashboard change how it looks (its Customize panel); null clears a part. */
items.patch('/items/:id/dashboard/look', async (c) => {
  const b = await body(c, z.object({
    palette: z.enum(PALETTES).nullable().optional(),
    scale: z.enum(SCALES).nullable().optional(),
    font: z.string().max(80).nullable().optional(),
    trends: z.boolean().optional(),
    search: z.boolean().optional(),
  }))
  const { item } = requireItem(c.req.param('id'), requireActor(c), 'edit')
  if (item.type !== 'dashboard') throw new HTTPException(400, { message: 'Not a dashboard.' })
  const data = dashboardData(item)
  const look = cleanDashboardLook({ ...data.look, ...b })
  const tiles = b.trends !== undefined ? fitNumbers(data.tiles, look) : data.tiles
  saveDashboard(item, { ...data, look, tiles })
  return c.json({ ok: true })
})

/** A database's tables with their fields and record counts, and the space's people. */
items.get('/items/:id/database', (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c))
  if (item.type !== 'database') throw new HTTPException(400, { message: 'Not a database.' })
  return c.json(databaseView(item))
})

/** One table's records, and the names of the records its links point at. */
items.get('/items/:id/database/tables/:table/records', (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c))
  if (item.type !== 'database') throw new HTTPException(400, { message: 'Not a database.' })
  return c.json(recordsView(item, c.req.param('table')))
})

/** One record's page: the notes under its fields, in Markdown. */
items.get('/items/:id/database/records/:record/page', (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c))
  if (item.type !== 'database') throw new HTTPException(400, { message: 'Not a database.' })
  return c.json(recordPage(item, c.req.param('record')))
})

/** What people do in a database — tables, fields and records added, changed, moved, removed — applied in order, all or none. */
items.post('/items/:id/database/ops', async (c) => {
  const values = z.record(z.string(), z.unknown())
  const field = z.object({ name: z.string().max(100).optional(), type: z.enum(FIELD_TYPES).optional(), choices: z.array(z.string().max(200)).max(200).optional(), format: z.enum(['plain', 'currency', 'percent']).optional(), currency: z.string().max(3).optional(), decimals: z.number().int().min(0).max(6).optional(), link: z.string().max(40).optional(), width: z.number().optional() })
  const b = await body(c, z.object({
    ops: z.array(z.discriminatedUnion('op', [
      z.object({ op: z.literal('add_table'), name: z.string().max(100), fields: z.array(field).max(80).optional() }),
      z.object({ op: z.literal('rename_table'), table: z.string(), name: z.string().max(100) }),
      z.object({ op: z.literal('remove_table'), table: z.string() }),
      z.object({ op: z.literal('move_table'), table: z.string(), to: z.number().int().min(0) }),
      z.object({ op: z.literal('add_field'), table: z.string(), field, at: z.number().int().min(0).optional() }),
      z.object({ op: z.literal('change_field'), table: z.string(), field: z.string(), changes: field }),
      z.object({ op: z.literal('remove_field'), table: z.string(), field: z.string() }),
      z.object({ op: z.literal('move_field'), table: z.string(), field: z.string(), to: z.number().int().min(0) }),
      z.object({ op: z.literal('add_records'), table: z.string(), records: z.array(z.object({ id: z.string().max(40).optional(), values, page: z.string().nullable().optional() })).max(1000), after: z.string().nullable().optional() }),
      z.object({ op: z.literal('update_records'), table: z.string(), records: z.array(z.object({ id: z.string(), values: values.optional(), page: z.string().nullable().optional() })).max(1000) }),
      z.object({ op: z.literal('delete_records'), table: z.string(), ids: z.array(z.string()).max(5000) }),
    ])).max(200),
  }))
  const actor = requireActor(c)
  const { item } = requireItem(c.req.param('id'), actor, 'edit')
  if (item.type !== 'database') throw new HTTPException(400, { message: 'Not a database.' })
  return c.json(databaseOps(item, b.ops as DatabaseOp[], actor))
})

/** Tidy up: every tile laid out again in reading order, in full rows. */
items.post('/items/:id/tidy', (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c), 'edit')
  if (item.type !== 'dashboard') throw new HTTPException(400, { message: 'Not a dashboard.' })
  const data = dashboardData(item)
  saveDashboard(item, { ...data, tiles: pack([...data.tiles].sort((a, b) => a.y - b.y || a.x - b.x)) })
  return c.json({ ok: true })
})

/** A form as the browser draws it (SurveyJS JSON), the caller's own answers, and how many people answered. */
items.get('/items/:id/form', (c) => {
  const actor = requireActor(c)
  const { item, role } = requireItem(c.req.param('id'), actor)
  if (item.type !== 'form') throw new HTTPException(400, { message: 'Not a form.' })
  const data = formData(item)
  return c.json({
    survey: surveyJson(item, data),
    mine: myResponse(item.id, actor.user.id),
    responses: responseCount(item.id),
    closed: !!data.closed,
    anonymous: !!data.anonymous,
    sheet: data.sheet ?? null,
    can_see_responses: atLeast(role, 'edit'),
    can_customize: atLeast(role, 'edit'),
    ...lookOf(item.space_id, data.look),
  })
})

/** People who can edit a form change how it looks; "" or null clears a part. Pictures from the web are stored in the space. */
items.patch('/items/:id/form/look', async (c) => {
  const media = z.string().max(2000).nullable().optional()
  const b = await body(c, z.object({
    cover: media, logo: media, side: media, background: media,
    side_text: z.string().max(3000).nullable().optional(),
    side_position: z.enum(['top', 'center', 'bottom']).nullable().optional(),
    color: z.string().max(7).nullable().optional(),
    font: z.string().max(80).nullable().optional(),
    brand: z.boolean().optional(),
  }))
  const { item } = requireItem(c.req.param('id'), requireActor(c), 'edit')
  if (item.type !== 'form') throw new HTTPException(400, { message: 'Not a form.' })
  const data = formData(item)
  const next: Record<string, unknown> = { ...data.look }
  for (const [k, v] of Object.entries(b)) next[k] = v === null || v === '' ? undefined : v
  await storeMedia(item.space_id, undefined, next)
  const look = cleanLook(next)
  saveForm(item, { ...data, look })
  emitSpace(item.space_id, { type: 'form', itemId: item.id })
  return c.json(lookOf(item.space_id, look))
})

/** Anyone who can open the form answers it; answering again replaces their answers. */
items.post('/items/:id/responses', async (c) => {
  const b = await body(c, z.object({ data: z.record(z.string(), z.unknown()) }))
  const actor = requireActor(c)
  const { item } = requireItem(c.req.param('id'), actor)
  if (item.type !== 'form') throw new HTTPException(400, { message: 'Not a form.' })
  submitResponse(item, actor, b.data)
  return c.json({ ok: true })
})

/** Everyone's answers and the summary per question: for the people who can edit the form. */
items.get('/items/:id/responses', (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c), 'edit')
  if (item.type !== 'form') throw new HTTPException(400, { message: 'Not a form.' })
  const data = formData(item)
  const list = responses(item.id)
  return c.json({
    questions: data.questions.filter(isAsked),
    summary: summarize(data, list),
    responses: list.map((r) => ({ id: r.id, who: data.anonymous ? null : r.user_name, at: r.updated_at, data: r.data })),
  })
})

/** Makes (or refreshes) the spreadsheet that keeps the responses, one row each. */
items.post('/items/:id/responses/sheet', async (c) => {
  const actor = requireActor(c)
  const { item } = requireItem(c.req.param('id'), actor, 'edit')
  if (item.type !== 'form') throw new HTTPException(400, { message: 'Not a form.' })
  return c.json(await linkSheet(item, actor))
})

/** What people do in a comparison's forms — options, criteria, single values, the pick — applied to it as it is now. */
items.post('/items/:id/compare/ops', async (c) => {
  const id = z.string().max(40)
  const fields = z.record(z.string(), z.unknown())
  const b = await body(c, z.object({
    ops: z.array(z.discriminatedUnion('op', [
      z.object({ op: z.literal('add_option'), option: fields, index: z.number().int().min(0).optional() }),
      z.object({ op: z.literal('change_option'), id, fields }),
      z.object({ op: z.literal('delete_option'), id }),
      z.object({ op: z.literal('move_option'), id, before: id.nullable() }),
      z.object({ op: z.literal('add_criterion'), criterion: fields, index: z.number().int().min(0).optional() }),
      z.object({ op: z.literal('change_criterion'), key: id, fields }),
      z.object({ op: z.literal('delete_criterion'), key: id }),
      z.object({ op: z.literal('move_criterion'), key: id, before: id.nullable() }),
      z.object({ op: z.literal('set_value'), option: id, criterion: id, value: z.union([z.string(), z.number(), z.boolean(), z.null()]), note: z.string().optional(), source: z.string().optional(), image: z.string().optional() }),
      z.object({ op: z.literal('clear_value'), option: id, criterion: id }),
      z.object({ op: z.literal('text'), field: z.enum(['subtitle', 'verdict']), text: z.string().max(1000) }),
    ])).max(200),
  }))
  const { item } = requireItem(c.req.param('id'), requireActor(c), 'edit')
  if (item.type !== 'compare') throw new HTTPException(400, { message: 'Not a comparison.' })
  const before = compareData(item)
  const { data } = await fillImages(before, compareOps(before, b.ops))
  saveCompare(item, data)
  return c.json({ ok: true })
})

/** What people do in a product catalog — add (by its page or by hand), edit, move, delete — applied to it as it is now. */
items.post('/items/:id/products/ops', async (c) => {
  const id = z.string().max(40)
  const fields = z.record(z.string(), z.unknown())
  const b = await body(c, z.object({
    ops: z.array(z.discriminatedUnion('op', [
      z.object({ op: z.literal('add_product'), product: fields, index: z.number().int().min(0).optional() }),
      z.object({ op: z.literal('change_product'), id, fields }),
      z.object({ op: z.literal('delete_product'), id }),
      z.object({ op: z.literal('move_product'), id, before: id.nullable() }),
      z.object({ op: z.literal('text'), field: z.literal('subtitle'), text: z.string().max(300) }),
    ])).max(200),
  }))
  const actor = requireActor(c)
  const { item } = requireItem(c.req.param('id'), actor, 'edit')
  if (item.type !== 'catalog') throw new HTTPException(400, { message: 'Not a product catalog.' })
  const read = productsData(item)
  const pages = await readPages(read, productOps(read, b.ops))
  // The pages took a moment: the edits go on the list as it is now, so nothing saved meanwhile is lost.
  const now = productsData(requireItem(item.id, actor, 'edit').item)
  saveProducts(item, fillFromPages(now, productOps(now, b.ops), pages).data)
  return c.json({ ok: true })
})

/** What people do on a diagram — move, add, edit, connect, delete, direction, tidy up — applied to it as it is now. */
items.post('/items/:id/diagram/ops', async (c) => {
  const id = z.string().max(40)
  const fields = z.record(z.string(), z.unknown())
  const b = await body(c, z.object({
    ops: z.array(z.discriminatedUnion('op', [
      z.object({ op: z.literal('move'), id, x: z.number(), y: z.number() }),
      z.object({ op: z.literal('add_node'), node: fields }),
      z.object({ op: z.literal('change_node'), id, fields }),
      z.object({ op: z.literal('delete_node'), id }),
      z.object({ op: z.literal('add_edge'), edge: fields }),
      z.object({ op: z.literal('change_edge'), id, fields }),
      z.object({ op: z.literal('delete_edge'), id }),
      z.object({ op: z.literal('add_group'), group: fields }),
      z.object({ op: z.literal('direction'), direction: z.enum(['TB', 'LR', 'BT', 'RL']) }),
      z.object({ op: z.literal('tidy') }),
    ])).max(200),
  }))
  const { item } = requireItem(c.req.param('id'), requireActor(c), 'edit')
  if (item.type !== 'diagram') throw new HTTPException(400, { message: 'Not a diagram.' })
  saveDiagram(item, applyOps(diagramData(item), b.ops))
  return c.json({ ok: true })
})

/** What people do on a timeline's chart — new dates, progress, dependencies drawn or removed — applied to it as it is now. */
items.post('/items/:id/timeline/ops', async (c) => {
  const id = z.string().max(40)
  const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
  const b = await body(c, z.object({
    ops: z.array(z.discriminatedUnion('op', [
      z.object({ op: z.literal('dates'), id, start: date, end: date.optional() }),
      z.object({ op: z.literal('progress'), id, progress: z.number() }),
      z.object({ op: z.literal('link'), from: id, to: id }),
      z.object({ op: z.literal('unlink'), from: id, to: id }),
      z.object({ op: z.literal('add'), entry: z.record(z.string(), z.unknown()), index: z.number().int().min(0).optional() }),
      z.object({ op: z.literal('change'), id, fields: z.record(z.string(), z.unknown()) }),
      z.object({ op: z.literal('delete'), id }),
      z.object({ op: z.literal('move'), id, phase: id.nullable().optional(), before: id.nullable().optional() }),
    ])).max(200),
  }))
  const { item } = requireItem(c.req.param('id'), requireActor(c), 'edit')
  if (item.type !== 'timeline') throw new HTTPException(400, { message: 'Not a timeline.' })
  saveTimeline(item, timelineOps(timelineData(item), b.ops))
  return c.json({ ok: true })
})

/** A Kanban board's cards in their columns, read from its tables and sheets as they are now. */
const kanbanItem = (c: Parameters<typeof requireActor>[0], role?: 'edit') => {
  const actor = requireActor(c)
  const { item } = requireItem(c.req.param('id') ?? '', actor, role)
  if (item.type !== 'kanban') throw new HTTPException(400, { message: 'Not a Kanban board.' })
  return { item, actor }
}
items.get('/items/:id/kanban', (c) => c.json(resolveKanban(kanbanItem(c).item)))

/** Every field of one card's record or row. */
items.get('/items/:id/kanban/card', (c) => c.json(cardDetails(kanbanItem(c).item, c.req.query('key') ?? '')))

/** The databases and spreadsheets in the space a board can read. */
items.get('/items/:id/kanban/connectable', (c) => {
  const { item, actor } = kanbanItem(c, 'edit')
  return c.json(connectable(item, actor))
})

const source = z.object({
  id: z.string().max(40).optional(),
  database: z.string().max(40).optional(),
  table: z.string().max(100).optional(),
  sheet: z.string().max(40).optional(),
  tab: z.string().max(100).optional(),
  range: z.string().max(140).optional(),
  group: z.string().max(200),
  title: z.string().max(200).optional(),
  fields: z.array(z.string().max(200)).max(8).optional(),
  key: z.string().max(200).optional(),
})

/** What the board reads: its connections, replaced whole. */
items.put('/items/:id/kanban/sources', async (c) => {
  const b = await body(c, z.object({ sources: z.array(source).max(10) }))
  const { item } = kanbanItem(c, 'edit')
  saveKanban(item, { ...kanbanData(item), sources: cleanSources(b.sources, item.space_id) })
  return c.json({ ok: true })
})

items.patch('/items/:id/kanban', async (c) => {
  const b = await body(c, z.object({ description: z.string().max(2000) }))
  const { item } = kanbanItem(c, 'edit')
  saveKanban(item, { ...kanbanData(item), description: b.description })
  return c.json({ ok: true })
})

/** A card dragged: to a column (its record's or row's group value is written) and a place in it. */
items.post('/items/:id/kanban/move', async (c) => {
  const b = await body(c, z.object({ card: z.string().max(300), column: z.string().max(200), before: z.string().max(300).nullable().optional() }))
  const { item, actor } = kanbanItem(c, 'edit')
  return c.json(moveCard(item, actor, b.card, b.column, b.before))
})

/** A new card: a record in the table, or a row under the sheet's last. */
items.post('/items/:id/kanban/cards', async (c) => {
  const b = await body(c, z.object({ source: z.string().max(40).optional(), column: z.string().max(200), title: z.string().max(500), values: z.record(z.string(), z.unknown()).optional() }))
  const { item, actor } = kanbanItem(c, 'edit')
  return c.json(addCard(item, actor, b))
})

/** A card's fields changed in its panel. */
items.patch('/items/:id/kanban/card', async (c) => {
  const b = await body(c, z.object({ card: z.string().max(300), values: z.record(z.string(), z.union([z.string().max(10_000), z.number(), z.boolean(), z.null()])) }))
  const { item, actor } = kanbanItem(c, 'edit')
  return c.json(editCard(item, actor, b.card, b.values))
})

/** The columns in a new order, added or removed (only empty ones). */
items.put('/items/:id/kanban/columns', async (c) => {
  const b = await body(c, z.object({ columns: z.array(z.string().max(200)).max(60) }))
  const { item } = kanbanItem(c, 'edit')
  setColumns(item, b.columns)
  return c.json({ ok: true })
})

/** A card deleted: its record from the database, or its row from the sheet. */
items.post('/items/:id/kanban/delete', async (c) => {
  const b = await body(c, z.object({ card: z.string().max(300) }))
  const { item, actor } = kanbanItem(c, 'edit')
  return c.json(deleteCards(item, actor, [b.card]))
})

/** A column renamed, on the board and in its tables and sheets. */
items.post('/items/:id/kanban/columns/rename', async (c) => {
  const b = await body(c, z.object({ from: z.string().max(200), to: z.string().max(200) }))
  const { item, actor } = kanbanItem(c, 'edit')
  return c.json(renameColumn(item, actor, b.from, b.to))
})

/** A video, sound or picture dropped on a space: stored there, as a new media item to review. Form field "file", optional "title". */
items.post('/spaces/:id/media', async (c) => {
  const actor = requireActor(c)
  requireSpace(c.req.param('id'), actor, 'edit')
  const form = await c.req.formData()
  const file = form.get('file')
  if (!(file instanceof File)) throw new HTTPException(400, { message: 'Send the file as form field "file".' })
  const { kind, ...stored } = storeMediaFile(c.req.param('id'), file.name, file.type, Buffer.from(await file.arrayBuffer()))
  const title = String(form.get('title') ?? '').trim() || file.name.replace(/\.[^.]+$/, '')
  return c.json(createMediaItem(c.req.param('id'), actor, title, { kind, file: stored }))
})

/** A new file for a media item (an empty one, or a new cut): what was measured of the old one goes. */
items.post('/items/:id/media/file', async (c) => {
  const actor = requireActor(c)
  const { item } = requireItem(c.req.param('id'), actor, 'edit')
  if (item.type !== 'media') throw new HTTPException(400, { message: 'Not media.' })
  const file = (await c.req.formData()).get('file')
  if (!(file instanceof File)) throw new HTTPException(400, { message: 'Send the file as form field "file".' })
  const { kind, ...stored } = storeMediaFile(item.space_id, file.name, file.type, Buffer.from(await file.arrayBuffer()))
  const { duration: _d, width: _w, height: _h, embed: _e, ...rest } = mediaData(item)
  saveMedia(item, { ...rest, kind, file: stored })
  return c.json({ ok: true })
})

/** An editor's words about the media: its description, chapters and transcript. */
items.patch('/items/:id/media', async (c) => {
  const b = await body(c, z.object({ description: z.string().max(5000).optional(), chapters: z.array(z.record(z.string(), z.unknown())).max(200).optional(), transcript: z.array(z.record(z.string(), z.unknown())).max(5000).optional() }))
  const { item } = requireItem(c.req.param('id'), requireActor(c), 'edit')
  if (item.type !== 'media') throw new HTTPException(400, { message: 'Not media.' })
  const d = mediaData(item)
  saveMedia(item, { ...d, ...(b.description !== undefined ? { description: b.description } : {}), ...(b.chapters ? { chapters: cleanChapters(b.chapters) } : {}), ...(b.transcript ? { transcript: cleanTranscript(b.transcript) } : {}) })
  return c.json({ ok: true })
})

/** What the page measured when the media loaded: its length and size, kept for agents and the comment checks. */
items.post('/items/:id/media/measure', async (c) => {
  const b = await body(c, z.object({ duration: z.number().positive().max(86_400).optional(), width: z.number().int().positive().max(20_000).optional(), height: z.number().int().positive().max(20_000).optional() }))
  const { item } = requireItem(c.req.param('id'), requireActor(c), 'edit')
  if (item.type !== 'media') throw new HTTPException(400, { message: 'Not media.' })
  const d = mediaData(item)
  const next = { ...d, ...(b.duration ? { duration: Math.round(b.duration * 100) / 100 } : {}), ...(b.width ? { width: b.width } : {}), ...(b.height ? { height: b.height } : {}) }
  if (JSON.stringify(next) !== JSON.stringify(d)) saveMedia(item, next)
  return c.json({ ok: true })
})

/** A calendar's events in date order, and the view it opens on. */
const calendarItem = (c: Parameters<typeof requireActor>[0], role?: 'edit') => {
  const actor = requireActor(c)
  const { item } = requireItem(c.req.param('id') ?? '', actor, role)
  if (item.type !== 'calendar') throw new HTTPException(400, { message: 'Not a calendar.' })
  return { item, actor }
}
items.get('/items/:id/calendar', (c) => c.json(resolveCalendar(calendarItem(c).item)))

/** The view it opens on. */
items.patch('/items/:id/calendar', async (c) => {
  const b = await body(c, z.object({ view: z.enum(VIEWS) }))
  const { item } = calendarItem(c, 'edit')
  setView(item, b.view)
  return c.json({ ok: true })
})

const eventFields = {
  title: z.string().max(500).optional(),
  start: z.string().max(40).optional(),
  end: z.string().max(40).nullable().optional(),
  location: z.string().max(500).nullable().optional(),
  notes: z.string().max(10_000).nullable().optional(),
  color: z.string().max(20).nullable().optional(),
}

/** A new event (a click on a day, or New event). */
items.post('/items/:id/calendar/events', async (c) => {
  const b = await body(c, z.object(eventFields))
  const { item, actor } = calendarItem(c, 'edit')
  const [id] = addEvents(item, actor, [b])
  return c.json(findEvent(item, id))
})

/** An event changed: dragged to another day or time, its end dragged, or edited in its panel. */
items.patch('/items/:id/calendar/events/:eventId', async (c) => {
  const b = await body(c, z.object(eventFields))
  const { item } = calendarItem(c, 'edit')
  return c.json(changeEvent(item, c.req.param('eventId') ?? '', b))
})

items.delete('/items/:id/calendar/events/:eventId', (c) => {
  const { item } = calendarItem(c, 'edit')
  return c.json({ deleted: deleteEvents(item, [c.req.param('eventId') ?? '']) })
})

/** A 3D scene: its settings and objects. */
const sceneItem = (c: Parameters<typeof requireActor>[0], role?: 'edit') => {
  const actor = requireActor(c)
  const { item } = requireItem(c.req.param('id') ?? '', actor, role)
  if (item.type !== 'scene') throw new HTTPException(400, { message: 'Not a 3D scene.' })
  return { item, actor }
}
items.get('/items/:id/scene', (c) => c.json(resolveScene(sceneItem(c).item)))

const vec = z.tuple([z.number(), z.number(), z.number()])
/** Its settings: background, ground, lighting, the camera it opens on, saved views. */
items.patch('/items/:id/scene', async (c) => {
  const b = await body(c, z.object({
    description: z.string().max(2000).nullable().optional(),
    background: z.string().max(20).optional(),
    ground: z.string().max(20).optional(),
    lighting: z.string().max(20).optional(),
    camera: z.object({ position: vec.optional(), target: vec.optional(), fov: z.number().optional() }).optional(),
    views: z.array(z.object({ id: z.string().max(40).optional(), name: z.string().max(100), position: vec, target: vec })).max(30).optional(),
  }))
  const { item } = sceneItem(c, 'edit')
  const settings = cleanSettings(b, sceneSettings(item))
  saveSettings(item, settings)
  return c.json(settings)
})

/** An object as the page sends it: any of its fields, checked in scenes/scene.ts. */
const objectBody = z.record(z.string(), z.unknown())

/** New objects (Add, Duplicate, a dropped model). */
items.post('/items/:id/scene/objects', async (c) => {
  const b = await body(c, z.object({ objects: z.array(objectBody).min(1).max(500) }))
  const { item, actor } = sceneItem(c, 'edit')
  const ids = addObjects(item, actor, b.objects as ObjectInput[])
  return c.json(ids.map((id) => findObject(item, id)))
})

/** An object changed: moved, turned or sized in the scene, or edited in its panel. */
items.patch('/items/:id/scene/objects/:objectId', async (c) => {
  const b = await body(c, objectBody)
  const { item } = sceneItem(c, 'edit')
  return c.json(changeObject(item, c.req.param('objectId') ?? '', b as ObjectInput))
})

/** A copy of an object, with what it holds (Duplicate), at the place given. */
items.post('/items/:id/scene/objects/:objectId/copy', async (c) => {
  const b = await body(c, z.object({ position: vec, name: z.string().max(200).optional() }))
  const { item, actor } = sceneItem(c, 'edit')
  return c.json(findObject(item, copyObject(item, actor, c.req.param('objectId') ?? '', b)))
})

/** An object deleted, with what it holds. */
items.delete('/items/:id/scene/objects/:objectId', (c) => {
  const { item } = sceneItem(c, 'edit')
  return c.json({ deleted: deleteObjects(item, [c.req.param('objectId') ?? '']) })
})

/** A 3D model file (GLB, or a glTF with everything inside it) stored in the space, for a model object. */
items.post('/items/:id/scene/models', async (c) => {
  const { item } = sceneItem(c, 'edit')
  const file = (await c.req.formData()).get('file')
  if (!(file instanceof File)) throw new HTTPException(400, { message: 'Send the model as form field "file".' })
  return c.json(storeModel(item.space_id, file.name, Buffer.from(await file.arrayBuffer())))
})

/** A poll with its votes counted, and what this person picked. */
const pollItem = (c: Parameters<typeof requireActor>[0], role?: 'comment' | 'edit') => {
  const actor = requireActor(c)
  const { item } = requireItem(c.req.param('id') ?? '', actor, role)
  if (item.type !== 'poll') throw new HTTPException(400, { message: 'Not a poll.' })
  return { item, actor }
}
items.get('/items/:id/poll', (c) => {
  const { item, actor } = pollItem(c)
  return c.json(pollResults(item, actor.user.id))
})

/** Where a poll's votes can go: the space's databases and spreadsheets. */
items.get('/items/:id/poll/connectable', (c) => {
  const { item, actor } = pollItem(c, 'edit')
  return c.json(connectable(item, actor))
})

/**
 * Someone's vote: the options they pick now ([] takes it back). A poll with nowhere to keep votes yet gets a
 * sheet of its own first, named after it.
 */
items.post('/items/:id/poll/vote', async (c) => {
  const b = await body(c, z.object({ options: z.array(z.string().max(40)).max(50) }))
  const { item, actor } = pollItem(c, 'comment')
  if (!pollData(item).votes) moveVotes(item, await connectVotes(item.space_id, actor, item.title, pollData(item).options.map((o) => o.title)))
  const now = requireItem(item.id, actor).item
  vote(now, actor, b.options)
  return c.json(pollResults(requireItem(item.id, actor).item, actor.user.id))
})

/** An option someone suggests, when the poll takes people's options. */
items.post('/items/:id/poll/options', async (c) => {
  const b = await body(c, z.object({ title: z.string().max(200), description: z.string().max(1000).optional() }))
  const { item, actor } = pollItem(c, 'comment')
  return c.json(suggestOption(item, actor, b))
})

const pollOption = z.object({ title: z.string().max(200).optional(), description: z.string().max(1000).nullable().optional(), image: z.string().max(2000).nullable().optional(), url: z.string().max(2000).nullable().optional() })
/** An editor's changes to a poll: settings, options, clearing the votes. */
items.post('/items/:id/poll/ops', async (c) => {
  const b = await body(c, z.object({
    ops: z.array(z.discriminatedUnion('op', [
      z.object({ op: z.literal('set'), description: z.string().max(2000).nullable().optional(), multiple: z.boolean().optional(), max_choices: z.number().int().min(1).max(50).nullable().optional(), anonymous: z.boolean().optional(), open_options: z.boolean().optional(), closed: z.boolean().optional(), closes_at: z.string().max(40).nullable().optional() }),
      z.object({ op: z.literal('add_options'), options: z.array(pollOption).max(50), at: z.number().int().min(0).optional() }),
      z.object({ op: z.literal('change_option'), id: z.string().max(40), changes: pollOption }),
      z.object({ op: z.literal('remove_options'), ids: z.array(z.string().max(40)).max(50) }),
      z.object({ op: z.literal('move_option'), id: z.string().max(40), to: z.number().int().min(0) }),
      z.object({ op: z.literal('clear_votes') }),
    ])).max(100),
  }))
  const { item } = pollItem(c, 'edit')
  return c.json(applyPollOps(item, b.ops))
})

/** Where the votes go from now on: a new sheet, or a tab or table of the space (the votes so far are copied there). */
items.put('/items/:id/poll/votes-to', async (c) => {
  const b = await body(c, z.object({ sheet: z.string().max(40).optional(), tab: z.string().max(100).optional(), database: z.string().max(40).optional(), table: z.string().max(100).optional() }))
  const { item, actor } = pollItem(c, 'edit')
  moveVotes(item, await connectVotes(item.space_id, actor, item.title, pollData(item).options.map((o) => o.title), b))
  return c.json(pollResults(requireItem(item.id, actor).item, actor.user.id))
})
