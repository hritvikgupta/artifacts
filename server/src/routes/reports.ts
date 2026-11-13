/**
 * Reports edited in the app: people edit a report's files in its Code tab (the live code channel, as a
 * working page's), and change where its data comes from here — the same checks an agent's update_report
 * goes through. Saving tells the space, so everyone with it open reads the data again.
 */
import { type Context, Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { requireActor } from '../auth.ts'
import { cleanSources, resolveReport, saveReportSources } from '../reports/report.ts'
import { getItem, type Item, requireItem } from '../spaces.ts'
import { body } from './util.ts'

export const reportRoutes = new Hono()

function editable(c: Context): Item {
  const { item } = requireItem(c.req.param('id')!, requireActor(c), 'edit')
  if (item.type !== 'report') throw new HTTPException(400, { message: 'Not a report.' })
  return item
}

/** Every source, in order: what each named piece of the page's data reads. */
reportRoutes.put('/items/:id/report/sources', async (c) => {
  const b = await body(c, z.object({ sources: z.array(z.record(z.string(), z.unknown())).max(40) }))
  const item = editable(c)
  saveReportSources(item, cleanSources(b.sources, item.space_id, item.id))
  return c.json(resolveReport(getItem(item.id)!))
})
