/** Documents: download as Word (.docx), PDF, OpenDocument (.odt), Markdown or plain text, from WordCraft's copy. */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { requireActor } from '../auth.ts'
import { requireItem } from '../spaces.ts'
import { words } from '../words/engine.ts'

export const docs = new Hono()

const fileName = (title: string, ext: string) => `${title.replace(/[^\w .-]+/g, '').trim().slice(0, 80) || 'document'}.${ext}`

const TYPES: Record<string, string> = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pdf: 'application/pdf',
  odt: 'application/vnd.oasis.opendocument.text',
  md: 'text/markdown; charset=utf-8',
  txt: 'text/plain; charset=utf-8',
}

docs.get('/items/:id/doc/export', (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c))
  if (item.type !== 'doc') throw new HTTPException(404, { message: 'Not a document.' })
  const format = c.req.query('format') ?? 'docx'
  const type = TYPES[format]
  if (!type) throw new HTTPException(400, { message: `format is ${Object.keys(TYPES).join(', ')}.` })
  return new Response(new Uint8Array(words.file(item.id, format)), {
    headers: { 'content-type': type, 'content-disposition': `attachment; filename="${fileName(item.title, format)}"` },
  })
})
