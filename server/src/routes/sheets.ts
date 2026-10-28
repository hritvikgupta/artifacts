/** Spreadsheets: download as an Excel workbook or one tab as CSV. */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { requireActor } from '../auth.ts'
import { sheets } from '../sheets/engine.ts'
import { requireItem } from '../spaces.ts'

export const sheetRoutes = new Hono()

const fileName = (title: string, ext: string) => `${title.replace(/[^\w .-]+/g, '').trim().slice(0, 80) || 'sheet'}.${ext}`

sheetRoutes.get('/items/:id/sheet/export', (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c))
  if (item.type !== 'sheet') throw new HTTPException(404, { message: 'Not a spreadsheet.' })
  const format = c.req.query('format') ?? 'xlsx'
  if (format === 'xlsx') {
    return new Response(new Uint8Array(sheets.xlsx(item.id)), {
      headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename="${fileName(item.title, 'xlsx')}"` },
    })
  }
  if (format === 'csv') {
    const tab = c.req.query('tab')
    const name = tab ? `${item.title} - ${tab}` : item.title
    try {
      return new Response(new Uint8Array(sheets.csv(item.id, tab)), {
        headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${fileName(name, 'csv')}"` },
      })
    } catch (err) {
      throw new HTTPException(400, { message: (err as Error).message })
    }
  }
  throw new HTTPException(400, { message: 'format is xlsx or csv.' })
})
