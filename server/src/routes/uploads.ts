/** Images stored in a space, for documents, slides and designs. */
import fs from 'node:fs'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { requireActor } from '../auth.ts'
import { IMAGE_TYPES, storedFile, storeFile, storeImage, uploadPath } from '../assets/images.ts'
import { fileResponse } from '../assets/serve.ts'
import { MEDIA_TYPES } from '../media/media.ts'
import { guestItems, requireSpace, roleOf } from '../spaces.ts'

export const uploads = new Hono()

/** Images for documents and designs. Served only to members of the space. */
uploads.post('/spaces/:id/uploads', async (c) => {
  const actor = requireActor(c)
  requireSpace(c.req.param('id'), actor, 'edit')
  const file = (await c.req.formData()).get('file')
  if (!(file instanceof File)) throw new HTTPException(400, { message: 'Send the image as form field "file".' })
  const stored = storeImage(c.req.param('id'), file.name, file.type, Buffer.from(await file.arrayBuffer()))
  return c.json({ url: stored.url })
})

/** A file of any kind attached to a database record: stored in the space, up to 25 MB. */
uploads.post('/spaces/:id/files', async (c) => {
  const actor = requireActor(c)
  requireSpace(c.req.param('id'), actor, 'edit')
  const file = (await c.req.formData()).get('file')
  if (!(file instanceof File)) throw new HTTPException(400, { message: 'Send the file as form field "file".' })
  return c.json(storeFile(c.req.param('id'), file.name, file.type, Buffer.from(await file.arrayBuffer())))
})

uploads.get('/uploads/:fileId', (c) => {
  const file = storedFile(c.req.param('fileId'))
  if (!file) throw new HTTPException(404, { message: 'No file.' })
  // The space's members, and people given one of its items on its own (its pictures are the space's files).
  const actor = requireActor(c)
  if (actor.agentId || roleOf(file.space_id, actor) !== null || !guestItems(file.space_id, actor.user.id).length) requireSpace(file.space_id, actor)
  if (!fs.existsSync(uploadPath(file.id))) throw new HTTPException(404, { message: 'No file.' })
  // An SVG opened on its own never runs as Folio.
  return fileResponse(c.req.raw, uploadPath(file.id), {
    'content-type': file.mime,
    'cache-control': 'private, max-age=86400',
    'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    'x-content-type-options': 'nosniff',
    // Anything but a picture, a PDF, a video or a sound is downloaded, never shown as a page.
    ...(IMAGE_TYPES.includes(file.mime) || MEDIA_TYPES.includes(file.mime) || file.mime === 'application/pdf' ? {} : { 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}` }),
  })
})
