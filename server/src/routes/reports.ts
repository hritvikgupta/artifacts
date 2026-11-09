/**
 * Reports edited in the app: people with edit access change the lines under the title and the look, add,
 * change, remove and reorder blocks — the same checks an agent's update_report goes through. Each change
 * saves the report, which tells the space, so everyone with it open (and agents reading it) sees it.
 */
import { type Context, Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { requireActor } from '../auth.ts'
import { cleanReportLook, editBlocks, reportData, resolveReport, saveReport, tidyBlocks } from '../reports/report.ts'
import { getItem, type Item, requireItem } from '../spaces.ts'
import { body } from './util.ts'

export const reportRoutes = new Hono()

function editable(c: Context): Item {
  const { item } = requireItem(c.req.param('id')!, requireActor(c), 'edit')
  if (item.type !== 'report') throw new HTTPException(400, { message: 'Not a report.' })
  return item
}

const answer = (item: Item) => resolveReport(getItem(item.id)!)

/** The lines under the title, and the look. */
reportRoutes.patch('/items/:id/report', async (c) => {
  const b = await body(c, z.object({ subtitle: z.string().max(400).optional(), byline: z.string().max(200).optional(), look: z.record(z.string(), z.unknown()).optional() }))
  const item = editable(c)
  const data = reportData(item)
  saveReport(item, {
    ...data,
    subtitle: b.subtitle !== undefined ? b.subtitle : data.subtitle,
    byline: b.byline !== undefined ? b.byline : data.byline,
    look: b.look ? cleanReportLook({ ...data.look, ...b.look }) : data.look,
  })
  return c.json(answer(item))
})

const block = z.record(z.string(), z.unknown())

/** A new block, after the one `after` names (or at the end). */
reportRoutes.post('/items/:id/report/blocks', async (c) => {
  const b = await body(c, z.object({ block, after: z.string().max(40).optional() }))
  const item = editable(c)
  const data = reportData(item)
  const { blocks, added } = editBlocks(item, data, { add: [b.block], after: b.after })
  saveReport(item, { ...data, blocks })
  return c.json({ id: added[0].id, report: answer(item) })
})

/** A block's fields: those given replace those it has; null clears one. */
reportRoutes.patch('/items/:id/report/blocks/:block', async (c) => {
  const b = await body(c, block)
  const item = editable(c)
  const data = reportData(item)
  const { blocks } = editBlocks(item, data, { change: [{ ...b, id: c.req.param('block') }] })
  saveReport(item, { ...data, blocks })
  return c.json(answer(item))
})

reportRoutes.delete('/items/:id/report/blocks/:block', (c) => {
  const item = editable(c)
  const data = reportData(item)
  const { blocks } = editBlocks(item, data, { remove: [c.req.param('block')] })
  saveReport(item, { ...data, blocks })
  return c.json(answer(item))
})

/** Every block id once, in the new order. */
reportRoutes.put('/items/:id/report/order', async (c) => {
  const b = await body(c, z.object({ ids: z.array(z.string().max(40)).max(200) }))
  const item = editable(c)
  const data = reportData(item)
  const { blocks } = editBlocks(item, data, { order: b.ids })
  saveReport(item, { ...data, blocks })
  return c.json(answer(item))
})

/** Tidy up: every row filled to the 12 columns, in reading order. */
reportRoutes.post('/items/:id/report/tidy', (c) => {
  const item = editable(c)
  const data = reportData(item)
  saveReport(item, { ...data, blocks: tidyBlocks(data.blocks) })
  return c.json(answer(item))
})

/** Where people dragged and resized the blocks: each one's column, row, width and height; the reading order follows. */
reportRoutes.put('/items/:id/report/layout', async (c) => {
  const b = await body(c, z.object({ blocks: z.array(z.object({ id: z.string().max(40), x: z.number().int().min(0).max(11), y: z.number().int().min(0).max(100000), w: z.number().int().min(1).max(12), h: z.number().int().min(40).max(3000).nullable() })).max(200) }))
  const item = editable(c)
  const data = reportData(item)
  const at = new Map(b.blocks.map((x) => [x.id, x]))
  const blocks = data.blocks
    .map((blk) => {
      const p = at.get(blk.id)
      if (!p) return blk
      const { new_row: _n, ...rest } = blk
      return { ...rest, x: p.x, y: p.y, w: Math.min(p.w, 12 - p.x), ...(p.h ? { h: p.h } : { h: undefined }) }
    })
    .sort((p, q) => (p.y ?? 0) - (q.y ?? 0) || (p.x ?? 0) - (q.x ?? 0))
  saveReport(item, { ...data, blocks })
  return c.json(answer(item))
})
