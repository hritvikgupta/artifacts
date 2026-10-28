/** Slide decks: download as PowerPoint or PDF, and start one from a PowerPoint file. */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { requireActor } from '../auth.ts'
import { createSlidesItem } from '../items.ts'
import { decks } from '../slides/engine.ts'
import { requireItem, requireSpace } from '../spaces.ts'

export const slideRoutes = new Hono()

const fileName = (title: string, ext: string) => `${title.replace(/[^\w .-]+/g, '').trim().slice(0, 80) || 'slides'}.${ext}`
const TYPES: Record<string, string> = {
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  pdf: 'application/pdf',
}
const MAX_FILE = 50 * 1024 * 1024

slideRoutes.get('/items/:id/slides/export', (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c))
  if (item.type !== 'slides') throw new HTTPException(404, { message: 'Not a slide deck.' })
  const format = c.req.query('format') ?? 'pptx'
  if (!TYPES[format]) throw new HTTPException(400, { message: 'format is pptx or pdf.' })
  return new Response(new Uint8Array(decks.file(item.id, format)), {
    headers: { 'content-type': TYPES[format], 'content-disposition': `attachment; filename="${fileName(item.title, format)}"` },
  })
})

/** A new deck from a PowerPoint file someone brought (multipart field `file`). */
slideRoutes.post('/spaces/:id/slides', async (c) => {
  const actor = requireActor(c)
  requireSpace(c.req.param('id'), actor, 'edit')
  const form = await c.req.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File)) throw new HTTPException(400, { message: 'Send the presentation as the form field "file".' })
  if (!/\.(pptx|potx|ppsx)$/i.test(file.name)) throw new HTTPException(400, { message: `"${file.name}" is not a PowerPoint file (.pptx).` })
  if (file.size > MAX_FILE) throw new HTTPException(413, { message: 'Presentations up to 50 MB.' })
  const title = (form?.get('title') as string | null)?.trim() || file.name.replace(/\.[^.]+$/, '')
  const item = createSlidesItem(c.req.param('id'), actor, title, { bytes: new Uint8Array(await file.arrayBuffer()), name: file.name })
  return c.json({ item })
})
