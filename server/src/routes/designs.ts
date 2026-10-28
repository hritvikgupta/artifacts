/** Designs: their files, saves against a version, history, standalone pages, PNGs, icon search. */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { requireActor } from '../auth.ts'
import { composedPage, designContext, fileHistory, fileVersion, listFiles, restoreVersion, writeFiles } from '../design/design.ts'
import { iconSvg, searchIcons } from '../design/icons.ts'
import { framesOf, renderPng } from '../design/render.ts'
import { requireItem } from '../spaces.ts'
import { body } from './util.ts'

export const designs = new Hono()

/** Every file of a design, plus what the canvas needs to show it: built tokens, font stylesheet, icons. */
designs.get('/items/:id/design', async (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c))
  if (item.type !== 'design') throw new HTTPException(404, { message: 'Not a design.' })
  const files = listFiles(item.id)
  const { ctx, built, tokenProblem } = await designContext(item.id, files)
  return c.json({ files, context: { tokensCss: ctx.tokensCss, fontHref: ctx.fontHref, icons: ctx.icons }, variables: built?.variables ?? {}, modes: built?.modes ?? [], tokenProblem })
})

/** Save one design file against the version it was edited from (409 with the newer file if stale). */
designs.put('/items/:id/design/files/:path{.+}', async (c) => {
  const actor = requireActor(c)
  const board = z.object({ w: z.number(), h: z.number(), x: z.number(), y: z.number(), title: z.string(), kind: z.enum(['screen', 'page']) }).partial()
  const b = await body(c, z.object({ content: z.string().nullable(), base: z.number().int().nullable(), board: board.optional() }))
  const { item } = requireItem(c.req.param('id'), actor, 'edit')
  if (item.type !== 'design') throw new HTTPException(404, { message: 'Not a design.' })
  const results = await writeFiles(item, actor, [{ path: decodeURIComponent(c.req.param('path')), content: b.content, base: b.base, board: b.board }])
  return c.json(results[0])
})

/** One artboard as a self-contained page (system, components, icons and images written in). Sandboxed: it never runs as Folio. */
designs.get('/items/:id/design/page/:path{.+}', async (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c))
  const path = decodeURIComponent(c.req.param('path'))
  const page = item.type === 'design' ? await composedPage(item, path, { inlineImages: true, forExport: true }) : null
  if (!page) throw new HTTPException(404, { message: 'No such artboard.' })
  return c.body(page.html, 200, {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': 'sandbox',
    ...(c.req.query('download') !== undefined ? { 'content-disposition': `attachment; filename="${path.split('/').pop()}"` } : {}),
  })
})

/** One frame of an artboard as a PNG at 2x (frame 0 is the board, 1… its extra viewports). */
designs.get('/items/:id/design/png/:path{.+}', async (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c))
  const path = decodeURIComponent(c.req.param('path'))
  const frame = item.type === 'design' ? framesOf(item.id, path)[Number(c.req.query('frame') ?? 0)] : undefined
  if (!frame) throw new HTTPException(404, { message: 'No such artboard.' })
  const png = await renderPng(item, path, frame)
  const name = `${path.split('/').pop()!.replace(/\.html$/, '')}-${frame.w}.png`
  return new Response(new Uint8Array(png), { headers: { 'content-type': 'image/png', 'content-disposition': `attachment; filename="${name}"` } })
})

designs.get('/design/icons', (c) => {
  requireActor(c)
  return c.json(searchIcons(c.req.query('q') ?? '', 48).map((i) => ({ name: i.name, svg: iconSvg(i.name) })))
})

designs.get('/design/icons/:name', (c) => {
  requireActor(c)
  const svg = iconSvg(c.req.param('name'))
  if (!svg) throw new HTTPException(404, { message: 'No such icon.' })
  return c.json({ name: c.req.param('name'), svg })
})

/** A file's versions, newest first. */
designs.get('/items/:id/design/history/:path{.+}', (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c))
  if (item.type !== 'design') throw new HTTPException(404, { message: 'Not a design.' })
  return c.json(fileHistory(item.id, decodeURIComponent(c.req.param('path'))))
})

designs.get('/items/:id/design/version/:version/:path{.+}', (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c))
  if (item.type !== 'design') throw new HTTPException(404, { message: 'Not a design.' })
  return c.json(fileVersion(item.id, decodeURIComponent(c.req.param('path')), Number(c.req.param('version'))))
})

/** Brings an earlier version back as the newest (refused if someone saved since `base`). */
designs.post('/items/:id/design/restore/:path{.+}', async (c) => {
  const actor = requireActor(c)
  const b = await body(c, z.object({ version: z.number().int().min(1), base: z.number().int() }))
  const { item } = requireItem(c.req.param('id'), actor, 'edit')
  if (item.type !== 'design') throw new HTTPException(404, { message: 'Not a design.' })
  return c.json((await restoreVersion(item, actor, decodeURIComponent(c.req.param('path')), b.version, b.base))[0])
})
