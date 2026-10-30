/**
 * Images for designs and documents: stored per space and served only to its members at
 * /api/uploads/<id>. Agents add them from a URL or bytes, or find openly licensed ones on Openverse.
 */
import fs from 'node:fs'
import path from 'node:path'
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { db, FILES_DIR, now } from '../db.ts'
import { downloadPublic } from './download.ts'

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/svg+xml']
const MAX_IMAGE = 10 * 1024 * 1024
const UPLOAD_URL = /\/api\/uploads\/(f_[A-Za-z0-9_-]{12})/g

export type StoredFile = { id: string; space_id: string; name: string; mime: string; size: number }

export const uploadPath = (id: string) => path.join(FILES_DIR, `${id}.bin`)

export function storeImage(spaceId: string, name: string, mime: string, bytes: Buffer) {
  const type = mime.split(';')[0].trim().toLowerCase()
  if (!IMAGE_TYPES.includes(type)) throw new HTTPException(400, { message: `That is ${type || 'not an image'}; use PNG, JPEG, GIF, WebP, AVIF or SVG.` })
  if (bytes.length > MAX_IMAGE) throw new HTTPException(413, { message: 'Images up to 10 MB.' })
  const id = `f_${nanoid(12)}`
  fs.writeFileSync(uploadPath(id), bytes)
  db.prepare('INSERT INTO files (id, space_id, name, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, spaceId, name, type, bytes.length, now())
  return { id, url: `/api/uploads/${id}`, name, mime: type, size: bytes.length }
}

const MAX_FILE = 25 * 1024 * 1024
/** Any file a person attaches (a database's file field): stored like an image, served as a download unless it is one. */
export function storeFile(spaceId: string, name: string, mime: string, bytes: Buffer) {
  if (bytes.length > MAX_FILE) throw new HTTPException(413, { message: 'Files up to 25 MB.' })
  const type = mime.split(';')[0].trim().toLowerCase() || 'application/octet-stream'
  const id = `f_${nanoid(12)}`
  fs.writeFileSync(uploadPath(id), bytes)
  db.prepare('INSERT INTO files (id, space_id, name, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, spaceId, name, type, bytes.length, now())
  return { id, url: `/api/uploads/${id}`, name, type, size: bytes.length }
}

/** A stored file copied into another space as it is (any kind: it was checked when first stored). Returns the copy's id. */
export function copyStoredFile(file: StoredFile, toSpace: string): string {
  const id = `f_${nanoid(12)}`
  fs.copyFileSync(uploadPath(file.id), uploadPath(id))
  db.prepare('INSERT INTO files (id, space_id, name, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, toSpace, file.name, file.mime, file.size, now())
  return id
}

export function storedFile(id: string) {
  return db.prepare('SELECT id, space_id, name, mime, size FROM files WHERE id = ?').get(id) as StoredFile | undefined
}

/** Downloads an image from the web into the space (public addresses only). */
export async function addImageFromUrl(spaceId: string, url: string, name?: string) {
  let file: Awaited<ReturnType<typeof downloadPublic>>
  try {
    file = await downloadPublic(url, MAX_IMAGE)
  } catch (e) {
    throw new HTTPException(400, { message: (e as Error).message })
  }
  return storeImage(spaceId, name || file.name || 'image', file.type, Buffer.from(file.bytes))
}

/** The design with every /api/uploads/<id> of this space written in as a data: URI (self-contained HTML). */
export function inlineImages(html: string, spaceId: string) {
  return html.replace(UPLOAD_URL, (whole, id: string) => {
    const f = storedFile(id)
    if (!f || f.space_id !== spaceId || !fs.existsSync(uploadPath(id))) return whole
    return `data:${f.mime};base64,${fs.readFileSync(uploadPath(id)).toString('base64')}`
  })
}

type OpenverseImage = {
  id: string; title: string; url: string; thumbnail: string; width?: number; height?: number; creator?: string; creator_url?: string
  license: string; license_version: string; license_url: string; attribution?: string; foreign_landing_url: string; provider: string
}

/** Openly licensed images from Openverse (api.openverse.org, no key), cleared for commercial use and changes. */
export async function findImages(query: string, opts: { limit?: number; shape?: 'wide' | 'tall' | 'square'; kind?: 'photograph' | 'illustration' } = {}) {
  const u = new URL('https://api.openverse.org/v1/images/')
  u.searchParams.set('q', query)
  u.searchParams.set('page_size', String(Math.min(opts.limit ?? 12, 20)))
  u.searchParams.set('license_type', 'commercial,modification')
  if (opts.shape) u.searchParams.set('aspect_ratio', opts.shape)
  if (opts.kind) u.searchParams.set('category', opts.kind)
  const res = await fetch(u, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20000) })
  if (!res.ok) throw new Error(`Openverse search failed: HTTP ${res.status}`)
  const data = (await res.json()) as { results: OpenverseImage[] }
  return data.results.map((r) => ({
    url: r.url,
    title: r.title,
    size: r.width && r.height ? `${r.width}×${r.height}` : undefined,
    creator: r.creator,
    license: `${r.license.toUpperCase()} ${r.license_version}`,
    license_url: r.license_url,
    credit_needed: r.license !== 'cc0' && r.license !== 'pdm',
    attribution: r.attribution,
    source_page: r.foreign_landing_url,
  }))
}
