/** The Data page and the VM tab: a person's Data files, to add, list (with the workflows using each), download and delete. */
import fs from 'node:fs'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { requireActor } from '../auth.ts'
import { dataFile, dataPath, deleteData, listData, storeData, usesOf } from '../assets/data.ts'
import { fileResponse } from '../assets/serve.ts'

export const dataRoutes = new Hono()

/** The person's Data, newest first, each with the workflows (that they can open) whose runs get it. */
dataRoutes.get('/data', (c) => {
  const actor = requireActor(c)
  const files = listData(actor.user.id)
  const uses = usesOf(files.map((f) => f.id), actor)
  return c.json({ files: files.map((f) => ({ ...f, usedBy: uses.get(f.id) ?? [] })) })
})

/** A file added to the person's Data. */
dataRoutes.post('/data', async (c) => {
  const actor = requireActor(c)
  const file = (await c.req.formData()).get('file')
  if (!(file instanceof File)) throw new HTTPException(400, { message: 'Send the file as form field "file".' })
  return c.json(storeData(actor.user.id, file.name, file.type, Buffer.from(await file.arrayBuffer())))
})

/** One of the person's own Data files. */
const own = (c: Parameters<typeof requireActor>[0]) => {
  const actor = requireActor(c)
  const f = dataFile(c.req.param('id') ?? '')
  if (!f || f.userId !== actor.user.id) throw new HTTPException(404, { message: 'No such file in your Data.' })
  return f
}

/** A Data file's bytes, as a download (never shown as a page). */
dataRoutes.get('/data/:id', (c) => {
  const f = own(c)
  if (!fs.existsSync(dataPath(f.id))) throw new HTTPException(404, { message: 'No such file in your Data.' })
  return fileResponse(c.req.raw, dataPath(f.id), {
    'content-type': f.type,
    'cache-control': 'private, max-age=86400',
    'content-security-policy': "default-src 'none'; sandbox",
    'x-content-type-options': 'nosniff',
    'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
  })
})

/** Deletes a Data file; the workflows that used it no longer put it in their runs' computer. */
dataRoutes.delete('/data/:id', (c) => {
  const f = own(c)
  return c.json({ ok: true, removedFrom: deleteData(f.id) })
})
