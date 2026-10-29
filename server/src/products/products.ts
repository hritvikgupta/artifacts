/**
 * Products: things a person or a team bought, wants or keeps track of — a shopping history, a wish list,
 * gift ideas, the kit for an office — from any store, each with its pictures, price, store and page, its
 * details, the reviews of it elsewhere, the products related to it and the pages worth keeping (manual,
 * warranty). People see them as a store's grid of cards and open one to its own page: the pictures on the
 * left, everything about it on the right, the related products under it. A product catalog lives in its item's
 * data; every change replaces it and tells the open tabs.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { type PagePreview, pagePreview } from '../compare/preview.ts'
import { type Item, setItemData } from '../spaces.ts'

/** One row of a product's details table: "Colour" — "Graphite". */
export type Spec = { label: string; value: string }
/** A review of the product elsewhere: a magazine's test, a video, a forum thread. `score` as the review gives it: "8/10", "Our pick". */
export type Review = { title: string; url: string; source?: string; score?: string; excerpt?: string; author?: string; date?: string }
/** A product that goes with it or instead of it; `relation` says which: "Accessory", "Cheaper alternative", "The model up". */
export type Related = { title: string; url: string; image?: string; price?: number; currency?: string; store?: string; rating?: number; rating_count?: number; relation?: string }
/** A page about it worth keeping: the manual, the warranty, the return policy, support. */
export type Link = { label: string; url: string }

export type Product = {
  id: string
  title: string
  brand?: string
  /** Where it is from: "Amazon", "IKEA". Shown with its page's address. */
  store?: string
  /** Its page at the store. */
  url?: string
  /** Its pictures, the first the main one: http(s) addresses or pictures stored in the space. */
  images?: string[]
  price?: number
  /** What it cost before a discount, shown struck through. */
  list_price?: number
  /** An ISO code; USD when not given. */
  currency?: string
  quantity?: number
  /** Where it stands, in the catalog's own words: "Wishlist", "Ordered", "Delivered", "Returned". */
  status?: string
  category?: string
  /** The day it was bought, ordered or added (YYYY-MM-DD). */
  date?: string
  order_id?: string
  /** Its rating at the store, out of 5, and how many ratings that is from. */
  rating?: number
  rating_count?: number
  /** A paragraph on what it is. */
  summary?: string
  /** "About this item": short points. */
  features?: string[]
  specs?: Spec[]
  reviews?: Review[]
  related?: Related[]
  links?: Link[]
}

export type ProductsData = { subtitle?: string; products: Product[] }

export const MAX_PRODUCTS = 500
const MAX_IMAGES = 12

const bad = (message: string) => new HTTPException(400, { message })
const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
const compact = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

/** A web address, or nothing when none was given; anything else is refused with what was given. */
const web = (v: unknown, what: string) => {
  const s = str(v, 2000)
  if (s && !/^https?:\/\//i.test(s)) throw bad(`${what} "${s.slice(0, 80)}" is not a web address; it starts with http:// or https://.`)
  return s
}
/** A picture: a web address, or one stored in the space (/api/uploads/…). */
const picture = (v: unknown, what: string) => {
  const s = str(v, 2000)
  if (s && !/^https?:\/\//i.test(s) && !/^\/api\/uploads\/f_[A-Za-z0-9_-]{12}$/.test(s)) throw bad(`${what} "${s.slice(0, 80)}" is not a picture's address; give an http(s) address of an image, or one add_asset stored.`)
  return s
}
const amount = (v: unknown, what: string, opts: { max?: number; whole?: boolean } = {}) => {
  if (v === undefined || v === null || v === '') return undefined
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || (opts.max !== undefined && v > opts.max) || (opts.whole && !Number.isInteger(v))) {
    throw bad(`${what} is ${JSON.stringify(v)}; give ${opts.whole ? 'a whole number' : 'a number'}${opts.max !== undefined ? ` from 0 to ${opts.max}` : ' of 0 or more'}.`)
  }
  return v
}
const list = (v: unknown, max: number, each: number) => {
  const out = Array.isArray(v) ? v.map((x) => str(x, each)).filter((x): x is string => !!x).slice(0, max) : []
  return out.length ? out : undefined
}

function cleanSpecs(v: unknown, title: string): Spec[] | undefined {
  if (v === undefined || v === null) return undefined
  if (!Array.isArray(v)) throw bad(`${title}: specs is a list of { label, value }.`)
  const out = v.slice(0, 40).flatMap((s) => {
    const label = str((s as Spec)?.label, 60)
    const value = str((s as Spec)?.value, 300)
    return label && value ? [{ label, value }] : []
  })
  return out.length ? out : undefined
}

function cleanDate(v: unknown, title: string) {
  const s = str(v, 10)
  if (!s) return undefined
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(`${s}T00:00:00Z`))) throw bad(`${title}: date "${s}" is not a day; give YYYY-MM-DD.`)
  return s
}

const ISO = (v: unknown, where: string) => {
  const c = str(v, 10)?.toUpperCase()
  if (c && !/^[A-Z]{3}$/.test(c)) throw bad(`${where}: currency "${c}" is not an ISO code; give USD, EUR, GBP, INR…`)
  return c
}

/** A list of entries, each an object checked by `one`; the error names the entry by its number. */
function entries<T>(v: unknown, where: string, what: string, max: number, one: (e: Record<string, unknown>, at: string) => T): T[] | undefined {
  if (v === undefined || v === null) return undefined
  if (!Array.isArray(v)) throw bad(`${where}: ${what} is a list.`)
  if (v.length > max) throw bad(`${where}: up to ${max} ${what}.`)
  const out = v.map((e, i) => {
    if (!e || typeof e !== 'object' || Array.isArray(e)) throw bad(`${where}: ${what} ${i + 1} is an object.`)
    return one(e as Record<string, unknown>, `${where}: ${what} ${i + 1}`)
  })
  return out.length ? out : undefined
}
const needed = (v: unknown, max: number, at: string, field: string) => {
  const s = str(v, max)
  if (!s) throw bad(`${at} needs ${field}.`)
  return s
}
const neededWeb = (v: unknown, at: string) => {
  const s = web(v, `${at}: url`)
  if (!s) throw bad(`${at} needs its url.`)
  return s
}

const cleanReview = (r: Record<string, unknown>, at: string): Review =>
  compact({ title: needed(r.title, 200, at, 'a title'), url: neededWeb(r.url, at), source: str(r.source, 60), score: str(r.score, 24), excerpt: str(r.excerpt, 400), author: str(r.author, 80), date: cleanDate(r.date, at) })

const cleanRelated = (r: Record<string, unknown>, at: string): Related =>
  compact({
    title: needed(r.title, 200, at, 'a title'),
    url: neededWeb(r.url, at),
    image: picture(r.image, `${at}: image`),
    price: amount(r.price, `${at}: price`),
    currency: ISO(r.currency, at),
    store: str(r.store, 60),
    rating: amount(r.rating, `${at}: rating`, { max: 5 }),
    rating_count: amount(r.rating_count, `${at}: rating_count`, { whole: true }),
    relation: str(r.relation, 30),
  })

const cleanLink = (l: Record<string, unknown>, at: string): Link => ({ label: needed(l.label, 60, at, 'a label'), url: neededWeb(l.url, at) })

/**
 * A product as given, checked. A title is needed, except with a page (url) to read it from: fillFromPages
 * gives it the title its page offers, and refuses it when the page offers none.
 */
export function cleanProduct(raw: Record<string, unknown>, id = typeof raw.id === 'string' && raw.id ? raw.id : `pr_${nanoid(8)}`): Product {
  const url = web(raw.url, 'url')
  const title = str(raw.title, 200) ?? ''
  if (!title && !url) throw bad('Every product needs a title, or its page (url) to read the title from.')
  const name = title || url!
  const currency = ISO(raw.currency, name)
  const images = Array.isArray(raw.images) ? raw.images.slice(0, MAX_IMAGES).map((x, i) => picture(x, `${name}: picture ${i + 1}`)).filter((x): x is string => !!x) : raw.images === undefined || raw.images === null ? [] : undefined
  if (!images) throw bad(`${name}: images is a list of picture addresses, the main one first.`)
  return compact({
    id,
    title,
    brand: str(raw.brand, 80),
    store: str(raw.store, 60),
    url,
    images: images.length ? [...new Set(images)] : undefined,
    price: amount(raw.price, `${name}: price`),
    list_price: amount(raw.list_price, `${name}: list_price`),
    currency,
    quantity: amount(raw.quantity, `${name}: quantity`, { whole: true, max: 100_000 }),
    status: str(raw.status, 30),
    category: str(raw.category, 60),
    date: cleanDate(raw.date, name),
    order_id: str(raw.order_id, 80),
    rating: amount(raw.rating, `${name}: rating`, { max: 5 }),
    rating_count: amount(raw.rating_count, `${name}: rating_count`, { whole: true }),
    summary: str(raw.summary, 2000),
    features: list(raw.features, 15, 400),
    specs: cleanSpecs(raw.specs, name),
    reviews: entries(raw.reviews, name, 'reviews', 12, cleanReview),
    related: entries(raw.related, name, 'related', 12, cleanRelated),
    links: entries(raw.links, name, 'links', 12, cleanLink),
  })
}

/** What every saved catalog holds to: the size limit and unique ids. */
export function checkProducts(products: Product[]) {
  if (products.length > MAX_PRODUCTS) throw bad(`A product catalog holds up to ${MAX_PRODUCTS} products.`)
  const ids = new Set<string>()
  for (const p of products) {
    if (ids.has(p.id)) throw bad(`Two products have the id ${p.id}.`)
    ids.add(p.id)
  }
}

export function productsData(item: Item): ProductsData {
  const d = item.data as Partial<ProductsData>
  return { subtitle: typeof d.subtitle === 'string' ? d.subtitle : undefined, products: Array.isArray(d.products) ? d.products : [] }
}

/** Saves the catalog; the open tabs show the change at once. */
export function saveProducts(item: Item, data: ProductsData) {
  checkProducts(data.products)
  setItemData(item.id, compact({ subtitle: data.subtitle?.slice(0, 300) || undefined, products: data.products }))
}

/** The product a comment or an edit points at: its id, or its number in the catalog's order (1 = first). */
export function findProduct(data: ProductsData, ref: string | number): Product {
  const product = typeof ref === 'number' ? data.products[ref - 1] : data.products.find((p) => p.id === ref)
  if (!product) throw bad(`No product ${ref} in this catalog. read_catalog lists them with their ids.`)
  return product
}

const at = <T,>(list: T[], items: T[], index?: number) => {
  const i = index === undefined ? list.length : Math.max(0, Math.min(index, list.length))
  return [...list.slice(0, i), ...items, ...list.slice(i)]
}

/** New products, after the others or at `index`. */
export function addProducts(d: ProductsData, raws: Array<Record<string, unknown>>, index?: number): ProductsData {
  const products = at(d.products, raws.map((p) => cleanProduct(p)), index)
  checkProducts(products)
  return { ...d, products }
}

/** One product changed: the fields given replace its own; "", null or [] clears one. */
export function changeProduct(d: ProductsData, id: string, fields: Record<string, unknown>): ProductsData {
  const old = findProduct(d, id)
  const merged: Record<string, unknown> = { ...old }
  for (const [k, v] of Object.entries(fields)) if (k !== 'id') merged[k] = v === '' || v === null || (Array.isArray(v) && !v.length) ? undefined : v
  const next = cleanProduct(merged, old.id)
  return { ...d, products: d.products.map((p) => (p.id === old.id ? next : p)) }
}

export function removeProducts(d: ProductsData, ids: string[]): ProductsData {
  for (const id of ids) findProduct(d, id)
  return { ...d, products: d.products.filter((p) => !ids.includes(p.id)) }
}

/** A product moved before another (null: last). */
export function moveProduct(d: ProductsData, id: string, before: string | null): ProductsData {
  const p = findProduct(d, id)
  if (before) findProduct(d, before)
  const rest = d.products.filter((x) => x.id !== id)
  return { ...d, products: at(rest, [p], before ? rest.findIndex((x) => x.id === before) : rest.length) }
}

/** What a product's page can give it. */
const FROM_PAGE = ['title', 'images', 'store', 'brand', 'price', 'rating', 'rating_count', 'summary'] as const

/** Products whose page is new (a new product, or its url changed) and that lack something a page offers. */
function needPage(before: ProductsData | null, d: ProductsData) {
  const was = new Map((before?.products ?? []).map((p) => [p.id, p]))
  return d.products.filter((p) => p.url && (!was.has(p.id) || was.get(p.id)!.url !== p.url) && FROM_PAGE.some((k) => p[k] === undefined || p[k] === ''))
}

/** Reads the pages fillFromPages will use, by address. Slow (a few seconds a page), so done before the catalog is read again and saved. */
export async function readPages(before: ProductsData | null, d: ProductsData): Promise<Map<string, PagePreview>> {
  const urls = [...new Set(needPage(before, d).map((p) => p.url!))]
  return new Map(await Promise.all(urls.map(async (u) => [u, await pagePreview(u, { whole: true })] as const)))
}

/**
 * Products whose page is new get what that page offers where they have nothing: the title, the pictures,
 * the store's name, the brand, the price, the rating and the description (from its preview tags and its
 * schema.org product data). What someone cleared later stays cleared. A product still with no title is
 * refused, naming its page. Returns what was filled.
 */
export function fillFromPages(before: ProductsData | null, d: ProductsData, pages: Map<string, PagePreview>): { data: ProductsData; filled: Array<{ id: string; title: string; fields: string[] }> } {
  const want = new Set(needPage(before, d).map((p) => p.id))
  const filled: Array<{ id: string; title: string; fields: string[] }> = []
  const products = d.products.map((p) => {
    const page = want.has(p.id) ? pages.get(p.url!) : undefined
    if (!page) return p
    const next: Product = { ...p }
    if (!next.title && page.title) next.title = page.title
    if (!next.images?.length && (page.images?.length || page.image)) next.images = page.images ?? [page.image!]
    if (!next.store && page.site) next.store = page.site
    if (!next.brand && page.brand) next.brand = page.brand
    if (next.price === undefined && page.price !== undefined) {
      next.price = page.price
      if (!next.currency && page.currency) next.currency = page.currency
    }
    if (next.rating === undefined && page.rating !== undefined) {
      next.rating = page.rating
      if (next.rating_count === undefined && page.rating_count !== undefined) next.rating_count = page.rating_count
    }
    if (!next.summary && page.description) next.summary = page.description
    const fields = FROM_PAGE.filter((k) => next[k] !== p[k])
    if (fields.length) filled.push({ id: p.id, title: next.title, fields })
    return next
  })
  const untitled = products.find((p) => !p.title)
  if (untitled) throw bad(`${untitled.url} did not give its title to Artifacts (the store may not show it to other sites): give the product a title.`)
  return { data: { ...d, products }, filled }
}

/** What people do in the catalog's forms, applied to it as it is now. */
export type Op =
  | { op: 'add_product'; product: Record<string, unknown>; index?: number }
  | { op: 'change_product'; id: string; fields: Record<string, unknown> }
  | { op: 'delete_product'; id: string }
  | { op: 'move_product'; id: string; before: string | null }
  | { op: 'text'; field: 'subtitle'; text: string }

export function applyOps(d: ProductsData, ops: Op[]): ProductsData {
  let next = d
  for (const o of ops) {
    if (o.op === 'add_product') next = addProducts(next, [o.product], o.index)
    else if (o.op === 'change_product') next = changeProduct(next, o.id, o.fields)
    else if (o.op === 'delete_product') next = removeProducts(next, [o.id])
    else if (o.op === 'move_product') next = moveProduct(next, o.id, o.before)
    else next = { ...next, subtitle: o.text.trim() || undefined }
  }
  return next
}

/** What the catalog adds up to: the spend by currency (price × quantity), and how many products each status and store has. */
export function totals(data: ProductsData) {
  const spent: Record<string, number> = {}
  const statuses: Record<string, number> = {}
  const stores: Record<string, number> = {}
  for (const p of data.products) {
    if (p.price !== undefined) {
      const c = p.currency ?? 'USD'
      spent[c] = Math.round(((spent[c] ?? 0) + p.price * (p.quantity ?? 1)) * 100) / 100
    }
    if (p.status) statuses[p.status] = (statuses[p.status] ?? 0) + 1
    const store = p.store ?? hostOf(p.url)
    if (store) stores[store] = (stores[store] ?? 0) + 1
  }
  return { products: data.products.length, spent, statuses, stores }
}

export function hostOf(url?: string) {
  if (!url) return undefined
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return undefined
  }
}
