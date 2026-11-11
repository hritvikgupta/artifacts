/**
 * Public pages' data. An item is opened without signing in two ways:
 *   /api/public/p/<slug>/…              published (Publish): anyone; the version the owner published
 *   /api/public/l/<item>/<token>/…      an item invite link opened signed out: the item as it is now,
 *                                       view only, with Edit or Comment (sign in, then the editor)
 * Both serve the same read-only views, in the space's brand. Nothing here writes to the item; only a
 * published form takes answers, and Make a copy writes into the copier's own space.
 * Publishing itself (/items/:id/publish) is the space owner's, like the item's invite link.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import { type Context, Hono } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'
import { publicDashboard, publicDashboardData } from '../dashboards/dashboard.ts'
import { type Board, publicBoard } from '../kanbans/kanban.ts'
import { z } from 'zod'
import { storedFile, uploadPath } from '../assets/images.ts'
import { fileResponse } from '../assets/serve.ts'
import { requireActor } from '../auth.ts'
import { KIND_LABEL, shareCard } from '../brandCard.ts'
import { brandView, listBrands, spaceBrand } from '../brands.ts'
import { db } from '../db.ts'
import { type FormData, formData, lookOf, submitVisitorResponse, visitorResponse } from '../forms/form.ts'
import { paymentOf } from '../invoices/invoice.ts'
import { publicLinks, type WikiBlock } from '../wiki/wiki.ts'
import { filePath } from '../items.ts'
import {
  chosenFrames, copyPublished, designFrames, type DesignFrame, ensureVersion, linkedItem, makePart, publish, publishedItem, publishedPart, publishState, setPublishOptions, unpublish,
} from '../publish.ts'
import { createSpace, getItem, getSpace, type Item, requireItem, requireSpace, type Role, roleOfItem } from '../spaces.ts'
import { PUBLIC_URL } from '../mcp/util.ts'
import { body } from './util.ts'

export const publicRoutes = new Hono()

// ---- Publishing: the space owner's ----

const ownerItem = (c: Context) => {
  const actor = requireActor(c)
  if (actor.agentId) throw new HTTPException(403, { message: 'Publishing is done by the space’s owner, in Artifacts.' })
  const { item } = requireItem(c.req.param('id')!, actor)
  requireSpace(item.space_id, actor, 'owner')
  return { item, actor }
}

/** Where it is published, its options, whether it changed since, the space's brand and the owner's brands. */
async function publishInfo(item: Item, userId: string) {
  const state = await publishState(item)
  const brand = spaceBrand(item.space_id)
  const chosen = item.type === 'design' ? new Set(chosenFrames(item.id).map((f) => f.key)) : null
  return {
    ...state,
    // A design: everything on its canvas, and which of it is chosen to publish.
    frames: chosen ? designFrames(item.id).map((f) => ({ ...f, chosen: chosen.has(f.key) })) : null,
    path: state.slug ? `/p/${state.slug}` : null,
    brand_id: brand?.id ?? null,
    brands: listBrands(userId).map((b) => ({ id: b.id, name: b.name, view: brandView(b) })),
  }
}

publicRoutes.get('/items/:id/publish', async (c) => {
  const { item, actor } = ownerItem(c)
  return c.json(await publishInfo(item, actor.user.id))
})

/** Publishes the item when it is not on the web yet, and sets the page's options (which publish nothing new). */
publicRoutes.put('/items/:id/publish', async (c) => {
  const b = await body(c, z.object({ download: z.boolean().optional(), copy: z.boolean().optional(), plain: z.boolean().optional(), frames: z.array(z.string().max(300)).max(200).optional() }))
  const { item, actor } = ownerItem(c)
  setPublishOptions(item, b)
  if (!(await publishState(item)).published) await publish(item)
  return c.json(await publishInfo(item, actor.user.id))
})

/** Publish changes: the public page shows the item as it is now. */
publicRoutes.post('/items/:id/publish/changes', async (c) => {
  const { item, actor } = ownerItem(c)
  if (!(await publishState(item)).published) throw new HTTPException(409, { message: 'It is not published.' })
  await publish(item)
  return c.json(await publishInfo(item, actor.user.id))
})

publicRoutes.delete('/items/:id/publish', async (c) => {
  const { item, actor } = ownerItem(c)
  unpublish(item)
  return c.json(await publishInfo(item, actor.user.id))
})

// ---- The public pages' data ----

type Opened = {
  item: Item
  via: 'publish' | 'link'
  /** Where this item's public data is served from (the page's API base). */
  base: string
  /** What signing in through the link gives (link only). */
  linkRole: Role | null
  download: boolean
  copy: boolean
  /** Only the item on a padded page, without the brand's header and footer. */
  plain: boolean
}

const notFound = () => new HTTPException(404, { message: 'This page is not available. It may have been unpublished, or its link reset.' })

async function bySlug(c: Context): Promise<Opened> {
  const slug = c.req.param('slug')!
  const item = publishedItem(slug)
  if (!item) throw notFound()
  await ensureVersion(item)
  const r = db.prepare('SELECT publish_download, publish_copy, publish_plain FROM items WHERE id = ?').get(item.id) as { publish_download: number; publish_copy: number; publish_plain: number }
  return { item, via: 'publish', base: `/api/public/p/${slug}`, linkRole: null, download: !!r.publish_download, copy: !!r.publish_copy, plain: !!r.publish_plain }
}

async function byLink(c: Context): Promise<Opened> {
  const itemId = c.req.param('itemId')!
  const token = c.req.param('token')!
  const item = linkedItem(itemId, token)
  if (!item) throw notFound()
  const r = db.prepare('SELECT share_role FROM items WHERE id = ?').get(item.id) as { share_role: Role }
  return { item, via: 'link', base: `/api/public/l/${itemId}/${token}`, linkRole: r.share_role, download: false, copy: false, plain: false }
}

/** One part of what the page shows: the published version's, or (through a link) made from the item now. */
async function part(o: Opened, name: string): Promise<Buffer> {
  if (o.via === 'link') return makePart(o.item, name)
  const body = publishedPart(o.item.id, name)
  if (!body) throw new HTTPException(404, { message: 'Not here.' })
  return body
}
const partJson = async <T,>(o: Opened, name: string) => JSON.parse((await part(o, name)).toString('utf8')) as T

/** The title and data the page shows. */
const shown = (o: Opened) => partJson<{ title: string; data: Record<string, unknown>; updated_at: number }>(o, 'meta')

const UPLOAD = /\/api\/uploads\/(f_[A-Za-z0-9_-]{12})/g

/** The item's own data as the page gets it: images point at this page's copies of them. */
function publicData(o: Opened, data: Record<string, unknown>): Record<string, unknown> {
  if (o.item.type === 'pdf') return { fileName: data.fileName, size: data.size }
  // A poll's options and settings, without who added an option or where its votes are kept.
  if (o.item.type === 'poll') {
    const { votes: _to, options, ...rest } = data as { votes?: unknown; options?: Array<Record<string, unknown>> }
    data = { ...rest, options: (options ?? []).map(({ added_by: _a, ...x }) => x) }
  }
  if (o.item.type === 'dashboard') data = publicDashboardData(data)
  if (!['map', 'compare', 'dashboard', 'form', 'diagram', 'timeline', 'catalog', 'poll', 'media', 'weather', 'stock', 'invoice'].includes(o.item.type)) return {}
  return JSON.parse(JSON.stringify(data).replace(UPLOAD, (_, id: string) => `${o.base}/uploads/${id}`))
}

const kind = (o: Opened, ...types: Item['type'][]) => {
  if (!types.includes(o.item.type)) throw new HTTPException(404, { message: 'Not here.' })
}

const VISITOR = 'folio_visitor'
/** The browser's own id for a published form's answers (made the first time it answers). */
function visitorId(c: Context, make: boolean) {
  let id = getCookie(c, VISITOR)
  if (!id && make) {
    id = crypto.randomBytes(18).toString('base64url')
    setCookie(c, VISITOR, id, { httpOnly: true, sameSite: 'Lax', path: '/api/public', maxAge: 365 * 24 * 3600 })
  }
  return id ?? null
}

/** At most 20 answers per address per form in 10 minutes. */
const recent = new Map<string, number[]>()
function limitAnswers(c: Context, itemId: string) {
  const incoming = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming
  const who = `${c.req.header('x-forwarded-for')?.split(',')[0].trim() || incoming?.socket?.remoteAddress || '?'}|${itemId}`
  const t = Date.now()
  const list = (recent.get(who) ?? []).filter((x) => t - x < 10 * 60 * 1000)
  if (list.length >= 20) throw new HTTPException(429, { message: 'Too many answers from here. Try again in a few minutes.' })
  list.push(t)
  recent.set(who, list)
}

const fileName = (title: string, ext: string) => `${title.replace(/[^\w .-]+/g, '').trim().slice(0, 80) || 'document'}.${ext}`
const pdfHeaders = (title: string, download: boolean) => ({
  'content-type': 'application/pdf',
  'cache-control': 'no-store',
  ...(download ? { 'content-disposition': `attachment; filename="${fileName(title, 'pdf')}"` } : {}),
})

/** The same read-only routes for a published item and for an item link opened signed out. */
function publicApp(open: (c: Context) => Promise<Opened>) {
  const app = new Hono()

  /** What the page shows first: the item, its brand, who made it, and what the page offers. */
  app.get('/', async (c) => {
    const o = await open(c)
    const { item } = o
    const meta = await shown(o)
    const space = getSpace(item.space_id)!
    const owner = db.prepare('SELECT name FROM users WHERE id = ?').get(space.owner_id) as { name: string }
    const brand = spaceBrand(item.space_id)
    const actor = c.get('actor')
    const role = actor && !actor.agentId ? roleOfItem(item, actor) : null
    return c.json({
      via: o.via,
      link_role: o.linkRole,
      item: { id: item.id, type: item.type, title: meta.title, updated_at: meta.updated_at, created_by_agent: item.created_by_agent, data: publicData(o, meta.data) },
      space: { id: space.id, title: space.title },
      owner_name: owner.name,
      brand: brand ? brandView(brand) : null,
      download: o.download,
      copy: o.copy,
      plain: o.plain,
      viewer: actor && !actor.agentId ? { signed_in: true, name: actor.user.name, open: role ? `/s/${space.id}/${item.id}` : null } : { signed_in: false, name: null, open: null },
    })
  })

  /**
   * What a link preview shows (Slack, LinkedIn, X read the page's HTML, not what its script draws):
   * the title, a line about it, the brand's picture for previews or a card made from the brand.
   */
  app.get('/head', async (c) => {
    const o = await open(c)
    const meta = await shown(o)
    const brand = spaceBrand(o.item.space_id)
    const site = brand?.name ?? getSpace(o.item.space_id)!.title
    const card = `${o.base}/card.png?v=${brand?.updated_at ?? 0}-${meta.updated_at}`
    // The item's own line when it has one (a report's or dashboard's subtitle, a form's description),
    // so each page reads differently in search results and previews; else what it is and whose.
    const data = (meta.data ?? {}) as Record<string, unknown>
    const own = [data.subtitle, data.description].find((v): v is string => typeof v === 'string' && v.trim() !== '')
    const about = own?.trim() || `${KIND_LABEL[o.item.type]} published by ${site}${brand?.tagline ? `: ${brand.tagline.replace(/\.$/, '')}` : ''}.`
    return c.json({
      title: meta.title,
      site_name: site,
      kind: KIND_LABEL[o.item.type],
      updated: new Date(meta.updated_at).toISOString(),
      description: about.length > 160 ? `${about.slice(0, 157).replace(/\s+\S*$/, '')}…` : about,
      image: `${PUBLIC_URL}${brand?.share_image ? `/api/brand-files/${brand.share_image}` : card}`,
      icon: brand?.icon ? `${PUBLIC_URL}/api/brand-files/${brand.icon}` : null,
      url: o.via === 'publish' ? `${PUBLIC_URL}${o.base.replace('/api/public/p/', '/p/')}` : null,
    })
  })

  /** The link-preview card made from the brand (1200 × 630). */
  app.get('/card.png', async (c) => {
    const o = await open(c)
    const meta = await shown(o)
    const brand = spaceBrand(o.item.space_id)
    const png = await shareCard({ brand, title: meta.title, type: o.item.type, site: brand?.name ?? getSpace(o.item.space_id)!.title })
    return new Response(new Uint8Array(png), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=300' } })
  })

  /** A document's or deck's pages as its own engine prints them, or the PDF itself. */
  app.get('/pdf', async (c) => {
    const o = await open(c)
    kind(o, 'doc', 'slides', 'pdf')
    const download = c.req.query('download') !== undefined
    if (download && !o.download) throw new HTTPException(403, { message: 'Downloads are off for this page.' })
    const meta = await shown(o)
    if (o.item.type === 'pdf') {
      const fileId = meta.data.fileId
      if (typeof fileId !== 'string' || !fs.existsSync(filePath(fileId))) throw new HTTPException(404, { message: 'No file.' })
      return new Response(fs.readFileSync(filePath(fileId)), { headers: pdfHeaders(meta.title, download) })
    }
    return new Response(new Uint8Array(await part(o, 'pdf')), { headers: pdfHeaders(meta.title, download) })
  })

  /** A spreadsheet's tabs, each as GridCraft's web page of it (formatting, pictures and charts). */
  app.get('/sheet', async (c) => {
    const o = await open(c)
    kind(o, 'sheet')
    return c.json(await partJson(o, 'sheet'))
  })

  /** The spreadsheet as an Excel file, when downloads are on. */
  app.get('/xlsx', async (c) => {
    const o = await open(c)
    kind(o, 'sheet')
    if (!o.download) throw new HTTPException(403, { message: 'Downloads are off for this page.' })
    const meta = await shown(o)
    return new Response(new Uint8Array(await part(o, 'xlsx')), {
      headers: { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename="${fileName(meta.title, 'xlsx')}"` },
    })
  })

  /** The database as published: its tables, fields and records; files point at this page's copies. */
  app.get('/database', async (c) => {
    const o = await open(c)
    kind(o, 'database')
    return c.json(JSON.parse(JSON.stringify(await partJson(o, 'database')).replace(UPLOAD, (_, id: string) => `${o.base}/uploads/${id}`)))
  })

  /** A poll's counts as published: how many voted for each option, never who. */
  app.get('/poll', async (c) => {
    const o = await open(c)
    kind(o, 'poll')
    return c.json(await partJson(o, 'results'))
  })

  /** A Kanban board as published: its columns and cards. */
  app.get('/kanban', async (c) => {
    const o = await open(c)
    kind(o, 'kanban')
    // Versions published before sources were left out still have them: they are taken out here too.
    return c.json(publicBoard(await partJson<Board>(o, 'kanban')))
  })

  /** A calendar as published: its events on their days. */
  app.get('/calendar', async (c) => {
    const o = await open(c)
    kind(o, 'calendar')
    return c.json(await partJson(o, 'calendar'))
  })

  /** A 3D scene as published: its settings and objects; models and pictures point at this page's copies. */
  app.get('/scene', async (c) => {
    const o = await open(c)
    kind(o, 'scene')
    return c.json(JSON.parse(JSON.stringify(await partJson(o, 'scene')).replace(UPLOAD, (_, id: string) => `${o.base}/uploads/${id}`)))
  })

  app.get('/dashboard', async (c) => {
    const o = await open(c)
    kind(o, 'dashboard')
    // Versions published before sources were left out still have them: they are taken out here too.
    return c.json(publicDashboard(await partJson<Parameters<typeof publicDashboard>[0]>(o, 'dashboard')))
  })

  /**
   * A report as published: its words, numbers and pictures (pictures point at this page's copies), and for
   * each item it shows, that item's own public page — or null when that item isn't published, so the page
   * says nothing about it.
   */
  app.get('/report', async (c) => {
    const o = await open(c)
    kind(o, 'report')
    const r = await partJson<{ blocks: Array<{ kind: string; item?: string; target?: unknown }> }>(o, 'report')
    const links: Record<string, { title: string; type: string; slug: string } | null> = {}
    for (const b of r.blocks) {
      if (b.kind !== 'artifact' || !b.item || b.item in links) continue
      const other = getItem(b.item)
      const row = db.prepare('SELECT publish_slug, published_at FROM items WHERE id = ?').get(b.item) as { publish_slug: string | null; published_at: number | null } | undefined
      links[b.item] = other && row?.publish_slug && row.published_at ? { title: other.title, type: other.type, slug: row.publish_slug } : null
    }
    // Only what a published item shows of itself: no title or kind for one that isn't published.
    const blocks = r.blocks.map((b) => (b.kind === 'artifact' ? { ...b, target: null } : b))
    return c.json({ ...JSON.parse(JSON.stringify({ ...r, blocks }).replace(UPLOAD, (_, id: string) => `${o.base}/uploads/${id}`)), links })
  })

  /** An invoice's state on its page: paid (on which day, how much) or not; overdue is read from its due day. */
  app.get('/invoice', async (c) => {
    const o = await open(c)
    kind(o, 'invoice')
    const p = paymentOf(o.item.id)
    return c.json({ paid: p ? { paid_on: p.paid_on, amount: p.amount, currency: p.currency } : null })
  })

  /** A form as the browser draws it, and this browser's own answers. Only a published form takes answers. */
  app.get('/form', async (c) => {
    const o = await open(c)
    kind(o, 'form')
    const { survey, data } = await partJson<{ survey: unknown; data: FormData }>(o, 'form')
    const current = formData(o.item)
    const visitor = visitorId(c, false)
    // Its pictures point at this page's copies of them.
    const here = <T,>(v: T): T => JSON.parse(JSON.stringify(v).replace(UPLOAD, (_, id: string) => `${o.base}/uploads/${id}`))
    return c.json({
      survey: here(survey),
      ...here(lookOf(o.item.space_id, data.look)),
      mine: o.via === 'publish' && visitor ? visitorResponse(o.item.id, visitor) : null,
      // Closing a form stops answers at once; it is a setting, not something to publish.
      closed: !!current.closed,
      anonymous: !!current.anonymous,
      sheet: null,
      can_see_responses: false,
      can_answer: o.via === 'publish',
    })
  })

  app.post('/form/responses', async (c) => {
    const o = await open(c)
    kind(o, 'form')
    if (o.via !== 'publish') throw new HTTPException(403, { message: 'Sign in to answer this form.' })
    const b = await body(c, z.object({ data: z.record(z.string(), z.unknown()) }))
    limitAnswers(c, o.item.id)
    const { data: asked } = await partJson<{ data: FormData }>(o, 'form')
    submitVisitorResponse(o.item, visitorId(c, true)!, b.data, asked)
    return c.json({ ok: true })
  })

  /**
   * A design's boards and views on the page, in canvas order: the ones published, or (through a
   * shared link) every board and view that is not a component.
   */
  const pageFrames = async (o: Opened): Promise<DesignFrame[]> => {
    if (o.via === 'link') return designFrames(o.item.id).filter((f) => !f.component)
    const stored = await partJson<{ frames?: DesignFrame[]; boards?: Array<Omit<DesignFrame, 'key' | 'frame' | 'component'>> }>(o, 'design')
    // Published before views could be chosen: its boards, each at its own size.
    return stored.frames ?? (stored.boards ?? []).map((b) => ({ ...b, key: `${b.path}#0`, frame: 0, component: false }))
  }

  app.get('/design', async (c) => {
    const o = await open(c)
    kind(o, 'design')
    return c.json({ frames: await pageFrames(o) })
  })

  /** One board as a self-contained page. Sandboxed: it never runs as Folio. */
  app.get('/design/page/:path{.+}', async (c) => {
    const o = await open(c)
    kind(o, 'design')
    const path = decodeURIComponent(c.req.param('path'))
    if (!(await pageFrames(o)).some((f) => f.path === path)) throw new HTTPException(404, { message: 'No such board.' })
    return c.body(new Uint8Array(await part(o, `board:${path}`)), 200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': 'sandbox', 'cache-control': 'no-store' })
  })

  /** A wiki page as published: its blocks, and what it may say about the items they link to. */
  app.get('/wiki', async (c) => {
    const o = await open(c)
    kind(o, 'wiki')
    const { blocks } = await partJson<{ blocks: WikiBlock[] }>(o, 'wiki')
    return c.json({ blocks: JSON.parse(JSON.stringify(blocks).replace(UPLOAD, (_, id: string) => `${o.base}/uploads/${id}`)), links: publicLinks(blocks) })
  })

  /** A whiteboard as published: its elements, and its pictures at their public addresses. */
  app.get('/whiteboard', async (c) => {
    const o = await open(c)
    kind(o, 'whiteboard')
    const board = await partJson(o, 'whiteboard')
    return c.json(JSON.parse(JSON.stringify(board).replace(UPLOAD, (_, id: string) => `${o.base}/uploads/${id}`)))
  })

  /** A code item's files, to read. */
  app.get('/code', async (c) => {
    const o = await open(c)
    kind(o, 'code')
    return c.json(await partJson(o, 'code'))
  })

  /** A working page, as one self-contained page that runs in its own sandbox, never as Folio. */
  app.get('/page', async (c) => {
    const o = await open(c)
    kind(o, 'page')
    return c.body(new Uint8Array(await part(o, 'page')), 200, {
      'content-type': 'text/html; charset=utf-8',
      'content-security-policy': 'sandbox allow-scripts allow-forms allow-popups allow-modals',
      'cache-control': 'no-store',
    })
  })

  /** A picture the page shows (a comparison's or a map's), or a scene's model, and only those. */
  app.get('/uploads/:fileId', async (c) => {
    const o = await open(c)
    const id = c.req.param('fileId')
    const file = storedFile(id)
    const { data } = await shown(o)
    // A scene's models and pictures are in its objects, published beside its settings.
    const own = o.item.type === 'scene' || o.item.type === 'wiki' || o.item.type === 'whiteboard' ? JSON.stringify(await partJson(o, o.item.type)) : ''
    const named = JSON.stringify(data) + own
    if (!file || file.space_id !== o.item.space_id || !named.includes(`/api/uploads/${id}`) || !fs.existsSync(uploadPath(id))) {
      throw new HTTPException(404, { message: 'No file.' })
    }
    // In parts when asked (a video seeking), as the app's own uploads are.
    return fileResponse(c.req.raw, uploadPath(id), { 'content-type': file.mime, 'cache-control': 'public, max-age=86400', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'x-content-type-options': 'nosniff' })
  })

  /** Make a copy: a person with an account copies the published version into one of their spaces. */
  app.post('/copy', async (c) => {
    const o = await open(c)
    if (o.via !== 'publish' || !o.copy) throw new HTTPException(403, { message: 'Copies are off for this page.' })
    const actor = requireActor(c)
    if (actor.agentId) throw new HTTPException(403, { message: 'People make copies, in the browser.' })
    // Into one of their spaces they can add to, or into a new space made for it.
    const b = await body(c, z.union([z.object({ space_id: z.string() }), z.object({ new_space: z.string().max(200) })]))
    const spaceId = 'space_id' in b ? requireSpace(b.space_id, actor, 'edit').space.id : createSpace(actor, b.new_space.trim() || 'Untitled space').id
    const copy = await copyPublished(o.item, spaceId, actor)
    return c.json({ item_id: copy.id, space_id: spaceId, url: `/s/${spaceId}/${copy.id}` })
  })

  return app
}

publicRoutes.route('/public/p/:slug', publicApp(bySlug))
publicRoutes.route('/public/l/:itemId/:token', publicApp(byLink))
