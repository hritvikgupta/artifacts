/**
 * Brands: a company's look on its public pages, as a brand kit. Identity (name, website, tagline,
 * logo and one for dark backgrounds, icon); colours (main and accent, and the page's own colours, a
 * light set and a dark set, with a light, dark or the visitor's own theme); heading and body fonts
 * (Google Fonts); the header (its colour, logo size, the item's title, links, a call to action); a
 * cover band over the item; the footer (a line, links, contact address, social links); and the
 * picture for link previews. A person keeps several (their company, each client) and marks one as
 * the default new spaces wear. A space wears one of its owner's brands; its published pages and the
 * pages its shared links open show it.
 */
import fs from 'node:fs'
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { IMAGE_TYPES, uploadPath } from './assets/images.ts'
import { db, now } from './db.ts'
import { fontHref, googleFamily } from './design/fonts.ts'

export type BrandLink = { label: string; url: string }
/** The page's own colours, each #rrggbb or '' for Folio's. */
export type PaletteSet = { page: string; surface: string; text: string; muted: string; border: string }
export type Palette = { light: PaletteSet; dark: PaletteSet }
export type BrandHeader = { style: 'plain' | 'brand' | 'dark'; logo_size: 'sm' | 'md' | 'lg'; show_title: boolean; nav: BrandLink[]; cta: BrandLink | null }
export type BrandCover = { show: boolean; style: 'color' | 'image' }
export const SOCIAL_NETWORKS = ['linkedin', 'x', 'instagram', 'facebook', 'youtube', 'github', 'tiktok', 'threads', 'bluesky', 'dribbble', 'behance', 'medium'] as const
export type BrandSocial = { network: (typeof SOCIAL_NETWORKS)[number]; url: string }
export type Brand = {
  id: string
  owner_id: string
  name: string
  website: string
  logo: string | null
  logo_dark: string | null
  icon: string | null
  color: string
  accent: string
  theme: 'light' | 'dark' | 'auto'
  palette: Palette
  heading_font: string
  body_font: string
  header: BrandHeader
  cover: BrandCover
  cover_image: string | null
  tagline: string
  footer: string
  links: BrandLink[]
  email: string
  social: BrandSocial[]
  share_image: string | null
  is_default: boolean
  created_at: number
  updated_at: number
}
const FIELDS = ['name', 'website', 'color', 'accent', 'theme', 'palette', 'heading_font', 'body_font', 'header', 'cover', 'tagline', 'footer', 'links', 'email', 'social'] as const
export type BrandPatch = Partial<Pick<Brand, (typeof FIELDS)[number] | 'is_default'>>
/** A change as it is sent: the header, cover and colours may name only the parts that change. */
export type BrandInput = Omit<BrandPatch, 'palette' | 'header' | 'cover'> & {
  palette?: { light?: Partial<PaletteSet>; dark?: Partial<PaletteSet> }
  header?: Partial<BrandHeader>
  cover?: Partial<BrandCover>
}
export const BRAND_IMAGES = ['logo', 'logo_dark', 'icon', 'cover_image', 'share_image'] as const
export type BrandImage = (typeof BRAND_IMAGES)[number]

const NO_COLORS: PaletteSet = { page: '', surface: '', text: '', muted: '', border: '' }
const HEADER: BrandHeader = { style: 'plain', logo_size: 'md', show_title: true, nav: [], cta: null }
const COVER: BrandCover = { show: false, style: 'color' }
/** What is kept as JSON, with Folio's defaults for what a brand made before had no say in. */
const JSON_FIELDS = ['palette', 'header', 'cover', 'links', 'social'] as const

type BrandRow = Omit<Brand, (typeof JSON_FIELDS)[number] | 'is_default'> & Record<(typeof JSON_FIELDS)[number], string> & { is_default: number }
const rowToBrand = (row: BrandRow): Brand => {
  const palette = JSON.parse(row.palette) as Partial<Palette>
  return {
    ...row,
    palette: { light: { ...NO_COLORS, ...palette.light }, dark: { ...NO_COLORS, ...palette.dark } },
    header: { ...HEADER, ...(JSON.parse(row.header) as Partial<BrandHeader>) },
    cover: { ...COVER, ...(JSON.parse(row.cover) as Partial<BrandCover>) },
    links: JSON.parse(row.links),
    social: JSON.parse(row.social),
    is_default: !!row.is_default,
  }
}
export const MAX_BRAND_IMAGE = 4 * 1024 * 1024
export const MAX_BRANDS = 20

const bad = (message: string) => new HTTPException(400, { message })

/** A colour as #rrggbb (or #rgb, made long). */
function cleanColor(c: string) {
  const m = c.trim().toLowerCase().match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/)
  if (!m) throw bad(`${c} is not a colour: use #rrggbb.`)
  const hex = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1]
  return `#${hex}`
}

/** A web address people may follow from the page: http(s) only. */
function cleanUrl(u: string, what: string) {
  const s = u.trim()
  if (!s) return ''
  let url: URL
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : `https://${s}`)
  } catch {
    throw bad(`${what}: ${s} is not a web address.`)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw bad(`${what}: use an http or https address.`)
  return url.toString()
}

const optionalColor = (c: string) => (c.trim() ? cleanColor(c) : '')

function cleanLinks(links: BrandLink[], what: string, max: number) {
  if (links.length > max) throw bad(`Up to ${max} ${what}.`)
  return links
    .map((l) => ({ label: l.label.trim(), url: l.url.trim() }))
    .filter((l) => l.label || l.url)
    .map((l) => {
      if (!l.label || !l.url) throw bad(`Each of the ${what} needs a label and an address.`)
      return { label: l.label, url: cleanUrl(l.url, `Link “${l.label}”`) }
    })
}

/** A Google Fonts family by its exact name, or none. */
function cleanFont(name: string, what: string) {
  const s = name.trim()
  if (!s) return ''
  const f = googleFamily(s)
  if (!f) throw bad(`${what}: “${s}” is not a Google Fonts family.`)
  return f.family
}

function clean(patch: BrandInput, base?: Brand): BrandPatch {
  const out: BrandPatch = {}
  if (patch.name !== undefined) {
    out.name = patch.name.trim()
    if (!out.name) throw bad('A brand needs a name.')
  }
  if (patch.website !== undefined) out.website = cleanUrl(patch.website, 'Website')
  if (patch.color !== undefined) out.color = cleanColor(patch.color)
  if (patch.accent !== undefined) out.accent = optionalColor(patch.accent)
  if (patch.theme !== undefined) out.theme = patch.theme === 'dark' || patch.theme === 'auto' ? patch.theme : 'light'
  if (patch.palette !== undefined) {
    const set = (p: Partial<PaletteSet> | undefined): PaletteSet => ({
      page: optionalColor(p?.page ?? ''),
      surface: optionalColor(p?.surface ?? ''),
      text: optionalColor(p?.text ?? ''),
      muted: optionalColor(p?.muted ?? ''),
      border: optionalColor(p?.border ?? ''),
    })
    out.palette = { light: set({ ...base?.palette.light, ...patch.palette.light }), dark: set({ ...base?.palette.dark, ...patch.palette.dark }) }
  }
  if (patch.heading_font !== undefined) out.heading_font = cleanFont(patch.heading_font, 'Heading font')
  if (patch.body_font !== undefined) out.body_font = cleanFont(patch.body_font, 'Body font')
  if (patch.header !== undefined) {
    const h = { ...HEADER, ...base?.header, ...patch.header }
    const cta = h.cta && (h.cta.label.trim() || h.cta.url.trim()) ? cleanLinks([h.cta], 'call-to-action button', 1)[0] : null
    out.header = {
      style: h.style === 'brand' || h.style === 'dark' ? h.style : 'plain',
      logo_size: h.logo_size === 'sm' || h.logo_size === 'lg' ? h.logo_size : 'md',
      show_title: h.show_title !== false,
      nav: cleanLinks(h.nav, 'header links', 4),
      cta,
    }
  }
  if (patch.cover !== undefined) {
    const c = { ...COVER, ...base?.cover, ...patch.cover }
    out.cover = { show: !!c.show, style: c.style === 'image' ? 'image' : 'color' }
  }
  if (patch.tagline !== undefined) {
    out.tagline = patch.tagline.trim()
    if (out.tagline.length > 160) throw bad('A tagline is at most 160 characters.')
  }
  if (patch.footer !== undefined) out.footer = patch.footer.trim()
  if (patch.links !== undefined) out.links = cleanLinks(patch.links, 'footer links', 6)
  if (patch.email !== undefined) out.email = patch.email.trim()
  if (patch.social !== undefined) {
    if (patch.social.length > SOCIAL_NETWORKS.length) throw bad(`Up to ${SOCIAL_NETWORKS.length} social links.`)
    out.social = patch.social
      .filter((s) => s.url.trim())
      .map((s) => {
        if (!SOCIAL_NETWORKS.includes(s.network)) throw bad(`${s.network} is not one of the social networks Artifacts shows.`)
        return { network: s.network, url: cleanUrl(s.url, `The ${s.network} link`) }
      })
  }
  if (patch.is_default !== undefined) out.is_default = patch.is_default
  return out
}

export function listBrands(userId: string): Brand[] {
  return (db.prepare('SELECT * FROM brands WHERE owner_id = ? ORDER BY is_default DESC, created_at').all(userId) as BrandRow[]).map(rowToBrand)
}

export function getBrand(id: string): Brand | null {
  const row = db.prepare('SELECT * FROM brands WHERE id = ?').get(id) as BrandRow | undefined
  return row ? rowToBrand(row) : null
}

/** One of `userId`'s brands, or 404. */
export function ownBrand(id: string, userId: string): Brand {
  const brand = getBrand(id)
  if (!brand || brand.owner_id !== userId) throw new HTTPException(404, { message: 'No such brand.' })
  return brand
}

function setDefault(userId: string, brandId: string) {
  db.prepare('UPDATE brands SET is_default = CASE WHEN id = ? THEN 1 ELSE 0 END WHERE owner_id = ?').run(brandId, userId)
}

/** A new brand. The first one a person makes is their default, and their spaces without a brand take it. */
export function createBrand(userId: string, patch: BrandInput & { name: string }): Brand {
  const count = (db.prepare('SELECT COUNT(*) AS n FROM brands WHERE owner_id = ?').get(userId) as { n: number }).n
  if (count >= MAX_BRANDS) throw bad(`Up to ${MAX_BRANDS} brands.`)
  const p = clean(patch)
  const t = now()
  const id = `br_${nanoid(10)}`
  db.prepare('INSERT INTO brands (id, owner_id, name, is_default, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)').run(id, userId, p.name!, t, t)
  write(id, p)
  if (count === 0 || p.is_default) setDefault(userId, id)
  if (count === 0) db.prepare('UPDATE spaces SET brand_id = ? WHERE owner_id = ? AND brand_id IS NULL').run(id, userId)
  return getBrand(id)!
}

/** Saves the fields a patch gives (JSON ones as JSON). */
function write(id: string, p: BrandPatch) {
  const given = FIELDS.filter((f) => p[f] !== undefined)
  if (!given.length) return
  const values = given.map((f) => ((JSON_FIELDS as readonly string[]).includes(f) ? JSON.stringify(p[f]) : (p[f] as string)))
  db.prepare(`UPDATE brands SET ${given.map((f) => `${f} = ?`).join(', ')}, updated_at = ? WHERE id = ?`).run(...values, now(), id)
}

export function updateBrand(brand: Brand, patch: BrandInput): Brand {
  const p = clean(patch, brand)
  write(brand.id, p)
  if (p.is_default) setDefault(brand.owner_id, brand.id)
  return getBrand(brand.id)!
}

/** Removes a brand and its pictures; its spaces wear none until another is chosen, and a new default is picked. */
export function deleteBrand(brand: Brand) {
  const files = db.prepare('SELECT id FROM brand_files WHERE brand_id = ?').all(brand.id) as Array<{ id: string }>
  db.prepare('DELETE FROM brands WHERE id = ?').run(brand.id)
  for (const f of files) fs.rmSync(uploadPath(f.id), { force: true })
  if (brand.is_default) {
    const next = db.prepare('SELECT id FROM brands WHERE owner_id = ? ORDER BY created_at LIMIT 1').get(brand.owner_id) as { id: string } | undefined
    if (next) setDefault(brand.owner_id, next.id)
  }
}

/** A picture's type, or an error when it cannot be a brand picture. */
export function brandImageType(file: { mime: string; bytes: Buffer }) {
  const type = file.mime.split(';')[0].trim().toLowerCase()
  if (!IMAGE_TYPES.includes(type)) throw bad(`That is ${type || 'not an image'}; use PNG, JPEG, GIF, WebP, AVIF or SVG.`)
  if (file.bytes.length > MAX_BRAND_IMAGE) throw new HTTPException(413, { message: 'Brand pictures up to 4 MB.' })
  return type
}

/** Sets one of a brand's pictures (replacing the one before), or clears it with null. */
export function setBrandImage(brand: Brand, which: BrandImage, file: { mime: string; bytes: Buffer } | null): Brand {
  const old = brand[which]
  let id: string | null = null
  if (file) {
    const type = brandImageType(file)
    id = `bf_${nanoid(12)}`
    fs.writeFileSync(uploadPath(id), file.bytes)
    db.prepare('INSERT INTO brand_files (id, brand_id, mime, size, created_at) VALUES (?, ?, ?, ?, ?)').run(id, brand.id, type, file.bytes.length, now())
  }
  db.prepare(`UPDATE brands SET ${which} = ?, updated_at = ? WHERE id = ?`).run(id, now(), brand.id)
  if (old) {
    db.prepare('DELETE FROM brand_files WHERE id = ?').run(old)
    fs.rmSync(uploadPath(old), { force: true })
  }
  return getBrand(brand.id)!
}

export function brandFile(id: string) {
  return db.prepare('SELECT id, brand_id, mime, size FROM brand_files WHERE id = ?').get(id) as { id: string; brand_id: string; mime: string; size: number } | undefined
}

const fileUrl = (id: string | null) => (id ? `/api/brand-files/${id}` : null)

/** A brand as its public pages need it: pictures as addresses, the fonts' stylesheet. */
export function brandView(brand: Brand) {
  return {
    id: brand.id,
    name: brand.name,
    website: brand.website,
    tagline: brand.tagline,
    logo: fileUrl(brand.logo),
    logo_dark: fileUrl(brand.logo_dark),
    icon: fileUrl(brand.icon),
    color: brand.color,
    accent: brand.accent,
    theme: brand.theme,
    palette: brand.palette,
    heading_font: brand.heading_font,
    body_font: brand.body_font,
    font_href: fontHref([brand.heading_font, brand.body_font].filter(Boolean)),
    header: brand.header,
    cover: brand.cover,
    cover_image: fileUrl(brand.cover_image),
    footer: brand.footer,
    links: brand.links,
    email: brand.email,
    social: brand.social,
    share_image: fileUrl(brand.share_image),
    updated_at: brand.updated_at,
  }
}
export type BrandView = ReturnType<typeof brandView>

/** The brand a space wears, if any. */
export function spaceBrand(spaceId: string): Brand | null {
  const row = db.prepare('SELECT b.* FROM brands b JOIN spaces s ON s.brand_id = b.id WHERE s.id = ?').get(spaceId) as BrandRow | undefined
  return row ? rowToBrand(row) : null
}

/** Puts a space in one of its owner's brands, or none. */
export function setSpaceBrand(spaceId: string, ownerId: string, brandId: string | null) {
  if (brandId) ownBrand(brandId, ownerId)
  db.prepare('UPDATE spaces SET brand_id = ? WHERE id = ?').run(brandId, spaceId)
}
