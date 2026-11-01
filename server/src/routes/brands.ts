/** Brands (Settings › Brands), their pictures, the Google Fonts to pick from, and the brand a space wears. */
import fs from 'node:fs'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { uploadPath } from '../assets/images.ts'
import { requireActor } from '../auth.ts'
import { BRAND_IMAGES, type BrandImage, brandFile, SOCIAL_NETWORKS, brandView, createBrand, deleteBrand, listBrands, ownBrand, setBrandImage, setSpaceBrand, spaceBrand, updateBrand } from '../brands.ts'
import { findFonts, fontHref } from '../design/fonts.ts'
import { requireSpace } from '../spaces.ts'
import { body } from './util.ts'

export const brands = new Hono()

/** These routes are the browser's; an agent manages its owner's brands with the brand tools over MCP (mcp/tools/brands.ts). */
const person = (c: Parameters<typeof requireActor>[0]) => {
  const actor = requireActor(c)
  if (actor.agentId) throw new HTTPException(403, { message: 'Agents manage brands with the MCP tools list_brands, create_brand, update_brand and set_space_brand.' })
  return actor
}

const link = z.object({ label: z.string().max(40), url: z.string().max(300) })
const color = z.string().max(20)
const colors = z.object({ page: color, surface: color, text: color, muted: color, border: color }).partial()
const patch = z.object({
  name: z.string().max(80),
  website: z.string().max(300),
  tagline: z.string().max(160),
  color,
  accent: color,
  theme: z.enum(['light', 'dark', 'auto']),
  palette: z.object({ light: colors, dark: colors }).partial(),
  heading_font: z.string().max(80),
  body_font: z.string().max(80),
  header: z.object({
    style: z.enum(['plain', 'brand', 'dark']),
    logo_size: z.enum(['sm', 'md', 'lg']),
    show_title: z.boolean(),
    nav: z.array(link).max(4),
    cta: link.nullable(),
  }).partial(),
  cover: z.object({ show: z.boolean(), style: z.enum(['color', 'image']) }).partial(),
  footer: z.string().max(300),
  links: z.array(link).max(6),
  email: z.union([z.literal(''), z.email().max(200)]),
  social: z.array(z.object({ network: z.enum(SOCIAL_NETWORKS), url: z.string().max(300) })).max(SOCIAL_NETWORKS.length),
  is_default: z.boolean(),
}).partial()

const withViews = (list: ReturnType<typeof listBrands>) => list.map((b) => ({ ...b, view: brandView(b) }))

brands.get('/brands', (c) => c.json(withViews(listBrands(person(c).user.id))))

brands.post('/brands', async (c) => {
  const b = await body(c, patch.extend({ name: z.string().min(1).max(80) }))
  const brand = createBrand(person(c).user.id, b)
  return c.json({ ...brand, view: brandView(brand) })
})

brands.patch('/brands/:id', async (c) => {
  const b = await body(c, patch)
  const brand = updateBrand(ownBrand(c.req.param('id'), person(c).user.id), b)
  return c.json({ ...brand, view: brandView(brand) })
})

brands.delete('/brands/:id', (c) => {
  deleteBrand(ownBrand(c.req.param('id'), person(c).user.id))
  return c.json({ ok: true })
})

/** One of a brand's pictures (logo, logo for dark backgrounds, icon, cover, link preview), as form field "file"; DELETE clears it. */
brands.put('/brands/:id/images/:which', async (c) => {
  const which = c.req.param('which') as BrandImage
  if (!BRAND_IMAGES.includes(which)) throw new HTTPException(404, { message: 'No such picture.' })
  const brand = ownBrand(c.req.param('id'), person(c).user.id)
  const file = (await c.req.formData()).get('file')
  if (!(file instanceof File)) throw new HTTPException(400, { message: 'Send the picture as form field "file".' })
  const next = setBrandImage(brand, which, { mime: file.type, bytes: Buffer.from(await file.arrayBuffer()) })
  return c.json({ ...next, view: brandView(next) })
})

brands.delete('/brands/:id/images/:which', (c) => {
  const which = c.req.param('which') as BrandImage
  if (!BRAND_IMAGES.includes(which)) throw new HTTPException(404, { message: 'No such picture.' })
  const next = setBrandImage(ownBrand(c.req.param('id'), person(c).user.id), which, null)
  return c.json({ ...next, view: brandView(next) })
})

/** A brand's picture, for anyone: it is shown on public pages. An SVG never runs as Folio. */
brands.get('/brand-files/:id', (c) => {
  const file = brandFile(c.req.param('id'))
  if (!file || !fs.existsSync(uploadPath(file.id))) throw new HTTPException(404, { message: 'No file.' })
  return new Response(fs.readFileSync(uploadPath(file.id)), {
    headers: {
      'content-type': file.mime,
      'cache-control': 'public, max-age=31536000, immutable',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'x-content-type-options': 'nosniff',
    },
  })
})

/** Google Fonts families for the brand's heading and body fonts, most popular first. */
brands.get('/fonts', (c) => {
  requireActor(c)
  return c.json(findFonts(c.req.query('q'), c.req.query('category'), 30))
})

/** The stylesheet for some Google Fonts families (comma-separated), as public pages load it. */
brands.get('/fonts/href', (c) => {
  requireActor(c)
  return c.json({ href: fontHref((c.req.query('families') ?? '').split(',').map((f) => f.trim()).filter(Boolean).slice(0, 4)) })
})

/** The brand a space wears: one of its owner's brands, or none. */
brands.put('/spaces/:id/brand', async (c) => {
  const actor = person(c)
  const b = await body(c, z.object({ brand_id: z.string().nullable() }))
  const { space } = requireSpace(c.req.param('id'), actor, 'owner')
  setSpaceBrand(space.id, space.owner_id, b.brand_id)
  const brand = spaceBrand(space.id)
  return c.json({ brand: brand ? { ...brand, view: brandView(brand) } : null })
})
