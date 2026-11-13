/** Code items, working pages and reports: their versions, a diff between two of them, restoring one; a page or a report as one HTML file. */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { type Actor, requireActor } from '../auth.ts'
import { readFiles, restoreFiles } from '../code/files.ts'
import { composedPage } from '../code/page.ts'
import { reportPage } from '../reports/report.ts'
import { fileChanges, markSeen, unseenPaths } from '../code/seen.ts'
import { comparePairs, type Files, listVersions, versionFiles } from '../code/versions.ts'
import { requireItem, type Role } from '../spaces.ts'
import { body } from './util.ts'

export const codeRoutes = new Hono()

const codeItem = (id: string, actor: Actor, role?: Role) => {
  const { item } = requireItem(id, actor, role)
  if (item.type !== 'code' && item.type !== 'page' && item.type !== 'report') throw new HTTPException(404, { message: 'Not code, a page or a report.' })
  return item
}

/** The files of a version, or as they are now ("now"). */
async function filesAt(itemId: string, at: string): Promise<Files> {
  if (at === 'now') return readFiles(itemId)
  const files = versionFiles(itemId, Number(at))
  if (!files) throw new HTTPException(404, { message: `There is no version ${at}.` })
  return files
}

codeRoutes.get('/items/:id/code/versions', (c) => {
  const item = codeItem(c.req.param('id'), requireActor(c))
  return c.json(listVersions(item.id))
})

/** The files that differ between two versions (or a version and now), each before and after. */
codeRoutes.get('/items/:id/code/compare', async (c) => {
  const item = codeItem(c.req.param('id'), requireActor(c))
  const from = c.req.query('from') ?? ''
  const to = c.req.query('to') ?? 'now'
  const before = from === '0' ? {} : await filesAt(item.id, from)
  return c.json({ files: comparePairs(before, await filesAt(item.id, to), c.req.query('path') || undefined) })
})

codeRoutes.post('/items/:id/code/restore', async (c) => {
  const actor = requireActor(c)
  const item = codeItem(c.req.param('id'), actor, 'edit')
  const b = await body(c, z.object({ version: z.number().int().min(1) }))
  const out = await restoreFiles(item, actor, b.version, item.type === 'page' || item.type === 'report' ? ['index.html'] : [])
  return c.json({ version: out.version })
})

/** One file's changes since the person last saw it, version by version, with who made each. */
codeRoutes.get('/items/:id/code/changes', (c) => {
  const actor = requireActor(c)
  const item = codeItem(c.req.param('id'), actor)
  const path = c.req.query('path')
  if (!path) throw new HTTPException(400, { message: 'Which file? Give path.' })
  return c.json(fileChanges(item.id, actor.user.id, path))
})

/** The files others changed since the person last saw them. */
codeRoutes.get('/items/:id/code/unseen', (c) => {
  const actor = requireActor(c)
  const item = codeItem(c.req.param('id'), actor)
  return c.json({ paths: unseenPaths(item.id, actor.user.id) })
})

/** The person has seen a file up to a version (they had it open); its changes until then stop showing. */
codeRoutes.post('/items/:id/code/seen', async (c) => {
  const actor = requireActor(c)
  const item = codeItem(c.req.param('id'), actor)
  const b = await body(c, z.object({ path: z.string().min(1).max(200), version: z.number().int().min(0) }))
  markSeen(item.id, actor.user.id, b.path, b.version)
  return c.json({ ok: true })
})

/** The page as one HTML file that works on its own (its CSS, scripts and images written in; a report's data as it is now). */
codeRoutes.get('/items/:id/page/export', async (c) => {
  const item = codeItem(c.req.param('id'), requireActor(c))
  if (item.type === 'code') throw new HTTPException(404, { message: 'Not a page or a report.' })
  const name = `${item.title.replace(/[^\w .-]+/g, '').trim().slice(0, 80) || item.type}.html`
  const html = item.type === 'report' ? (await reportPage(item)).html : composedPage(await readFiles(item.id), item.space_id)
  return c.body(html, 200, {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': 'sandbox allow-scripts',
    'content-disposition': `attachment; filename="${name}"`,
  })
})
