/**
 * What a page says about itself for previews, in its head: its picture (og:image, then twitter:image, then
 * image_src), which is what Folio shows for a comparison's option or a product given a url and no image;
 * and for a product its name, its site's name and its price (the Open Graph product tags). Read whole, a
 * page also gives the product it describes in schema.org's Product data, as stores publish it for search
 * engines: its pictures, brand, price, rating. Public addresses only, checked before the request and at
 * every redirect; a page that does not answer in a few seconds, or does not say, gives nothing.
 */
import { isPublicHost } from '../render/capture.ts'

const MAX_REDIRECTS = 3
const MAX_HTML = 1_500_000
const TIMEOUT = 6_000

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))?.slice(2).find((x) => x !== undefined)
const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')

export type PagePreview = {
  image?: string
  /** All its product pictures (schema.org), the main one first. */
  images?: string[]
  title?: string
  site?: string
  brand?: string
  price?: number
  currency?: string
  /** Out of 5. */
  rating?: number
  rating_count?: number
  description?: string
}

const headOf = (html: string) => html.slice(0, html.search(/<\/head>/i) > 0 ? html.search(/<\/head>/i) : 200_000)

/** What a page says for previews: its picture as an absolute http(s) address, its title, its site's name, its price; and the product its schema.org data describes. */
export function previewIn(html: string, pageUrl: string): PagePreview {
  const head = headOf(html)
  const metas = head.match(/<meta\b[^>]*>/gi) ?? []
  const links = head.match(/<link\b[^>]*>/gi) ?? []
  const meta = (key: string) => metas.find((m) => (attr(m, 'property') ?? attr(m, 'name') ?? attr(m, 'itemprop'))?.toLowerCase() === key)
  const content = (...keys: string[]) => keys.map((k) => meta(k)).map((m) => m && attr(m, 'content')).find((v) => v?.trim())
  const text = (v: string | undefined, max: number) => (v ? decode(v).replace(/\s+/g, ' ').trim().slice(0, max) || undefined : undefined)

  let image: string | undefined
  const found = content('og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src')
    ?? links.map((l) => (attr(l, 'rel')?.toLowerCase() === 'image_src' ? attr(l, 'href') : undefined)).find(Boolean)
  if (found) {
    try {
      const abs = new URL(decode(found.trim()), pageUrl)
      if (abs.protocol === 'https:' || abs.protocol === 'http:') image = abs.toString()
    } catch {
      // Not an address: no picture.
    }
  }
  const amount = Number(content('product:price:amount', 'og:price:amount')?.replace(/[^\d.]/g, ''))
  const currency = content('product:price:currency', 'og:price:currency')?.trim().toUpperCase()
  const site = text(content('og:site_name', 'application-name'), 60)
  const host = new URL(pageUrl).hostname.replace(/^www\./, '')
  const product = productIn(html, pageUrl)
  return {
    image: product.images?.[0] ?? image,
    images: product.images,
    title: withoutSite(text(product.name ?? content('og:title', 'twitter:title') ?? head.match(/<title\b[^>]*>([^<]*)<\/title>/i)?.[1], 200), [site, host]),
    site,
    brand: text(product.brand, 80),
    price: product.price ?? (Number.isFinite(amount) && amount > 0 ? amount : undefined),
    currency: product.price !== undefined ? product.currency : currency && /^[A-Z]{3}$/.test(currency) ? currency : undefined,
    rating: product.rating,
    rating_count: product.rating_count,
    description: text(product.description, 2000),
  }
}

/** A title without the site's name that pages put before or after it: "Amazon.com: …", "… - IKEA", "… | Shop". */
function withoutSite(title: string | undefined, names: Array<string | undefined>) {
  if (!title) return undefined
  let out = title
  for (const name of names.filter((n): n is string => !!n)) {
    const n = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    out = out.replace(new RegExp(`^${n}\\s*[:|\\-–—]\\s*`, 'i'), '').replace(new RegExp(`\\s*[:|\\-–—]\\s*${n}$`, 'i'), '')
  }
  return out.trim() || title
}

/**
 * The product a page describes in schema.org Product data (JSON-LD): its name, pictures, brand, price and
 * currency (its first offer), rating out of 5 and how many ratings, and description.
 */
function productIn(html: string, pageUrl: string) {
  const nodes: Array<Record<string, unknown>> = []
  for (const m of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (v: unknown) => {
        if (Array.isArray(v)) v.forEach(walk)
        else if (v && typeof v === 'object') {
          nodes.push(v as Record<string, unknown>)
          walk((v as Record<string, unknown>)['@graph'])
        }
      }
      walk(JSON.parse(m[1]))
    } catch {
      // A block that is not JSON says nothing.
    }
  }
  const p = nodes.find((n) => ([] as unknown[]).concat(n['@type']).some((t) => t === 'Product' || t === 'ProductGroup'))
  if (!p) return {}
  const one = <T,>(v: T | T[] | undefined) => (Array.isArray(v) ? v[0] : v)
  const word = (v: unknown) => (typeof v === 'string' ? v : v && typeof v === 'object' && typeof (v as { name?: unknown }).name === 'string' ? (v as { name: string }).name : undefined)
  const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(/[^\d.]/g, '')) : NaN)
  const images = ([] as unknown[]).concat(p.image ?? []).map((img) => (typeof img === 'string' ? img : img && typeof img === 'object' ? ((img as { contentUrl?: string; url?: string }).contentUrl ?? (img as { url?: string }).url) : undefined)).flatMap((u) => {
    if (typeof u !== 'string') return []
    try {
      const abs = new URL(decode(u.trim()), pageUrl)
      return abs.protocol === 'https:' || abs.protocol === 'http:' ? [abs.toString()] : []
    } catch {
      return []
    }
  })
  const offer = one(p.offers as Record<string, unknown> | Array<Record<string, unknown>> | undefined)
  const price = num(offer?.price ?? offer?.lowPrice)
  const currency = typeof offer?.priceCurrency === 'string' ? offer.priceCurrency.trim().toUpperCase() : undefined
  const r = p.aggregateRating as Record<string, unknown> | undefined
  const value = num(r?.ratingValue)
  const best = num(r?.bestRating)
  const count = num(r?.reviewCount ?? r?.ratingCount)
  return {
    name: word(p.name),
    images: images.length ? [...new Set(images)].slice(0, 12) : undefined,
    brand: word(one(p.brand as unknown)),
    price: Number.isFinite(price) && price > 0 ? price : undefined,
    currency: currency && /^[A-Z]{3}$/.test(currency) ? currency : undefined,
    rating: Number.isFinite(value) && value >= 0 ? Math.round(Math.min(5, (value / (Number.isFinite(best) && best > 0 ? best : 5)) * 5) * 10) / 10 : undefined,
    rating_count: Number.isFinite(count) && count >= 0 ? Math.round(count) : undefined,
    description: word(p.description),
  }
}

/** The preview picture named in a page's head, as an absolute http(s) address. */
export const previewImageIn = (html: string, pageUrl: string) => previewIn(html, pageUrl).image

/** Fetches a public page and returns its preview picture, or undefined (never throws). */
export const pagePreviewImage = async (raw: string) => (await pagePreview(raw)).image

/**
 * Fetches a public page and returns what it says for previews; nothing when it cannot be read (never
 * throws). Only its head, unless `whole`: a product's schema.org data is often further down.
 */
export async function pagePreview(raw: string, { whole = false } = {}): Promise<PagePreview> {
  try {
    let url = new URL(raw)
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !(await isPublicHost(url.hostname))) return {}
      const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT), headers: { accept: 'text/html,application/xhtml+xml', 'user-agent': 'Mozilla/5.0 (compatible; FolioPreview/1.0)' } })
      const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null
      if (next) {
        url = new URL(next, url)
        continue
      }
      if (!res.ok || !(res.headers.get('content-type') ?? '').includes('html') || !res.body) return {}
      // Only the start of the page (the head, where the preview picture is named), or all of it up to MAX_HTML.
      const reader = res.body.getReader()
      const chunks: Uint8Array[] = []
      let size = 0
      while (size < MAX_HTML) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
        size += value.length
        if (!whole && new TextDecoder().decode(value).match(/<\/head>/i)) break
      }
      await reader.cancel().catch(() => {})
      return previewIn(new TextDecoder().decode(Buffer.concat(chunks)), url.toString())
    }
    return {}
  } catch {
    return {}
  }
}
