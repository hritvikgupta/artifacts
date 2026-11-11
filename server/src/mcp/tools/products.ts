/** Product catalogs: things bought or wanted, from any store — make one, read it, change it, see it. */
import { viewerOf } from '../../auth.ts'
import { z } from 'zod'
import { addProducts, changeProduct, fillFromPages, hostOf, type ProductsData, productsData, readPages, removeProducts, saveProducts, totals } from '../../products/products.ts'
import { createProductsItem, itemUrl } from '../../items.ts'
import { renderView } from '../../render/view.ts'
import { type Item, requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const SOURCES =
  "Everything about a product comes from its page at the store (or the order, receipt or email the person gave you), and every review, related product and link from a page you read, never from memory. What you leave out, Artifacts fills from the url's page where the page offers it (its preview tags and schema.org product data: the title, pictures, store, brand, price, rating); filled_from_pages says what it filled. Some stores offer only a title, or nothing."

const productFields = {
  title: z.string().optional().describe('Its name as the store lists it: "Anker 737 Power Bank (24,000mAh)". Needed unless url\'s page gives it.'),
  url: z.string().optional().describe('Its page at the store: the button on its page goes there.'),
  images: z.array(z.string()).max(12).optional().describe('Its pictures, the main one first: http(s) addresses of the images on its page (the full-size ones), or addresses add_asset gave.'),
  brand: z.string().optional().describe('Who makes it: "Anker".'),
  store: z.string().optional().describe('Where it is from: "Amazon", "IKEA", "Best Buy". Left out, the page\'s site name, then its address.'),
  price: z.number().optional().describe('What one cost (or costs now), in currency: 79.99.'),
  list_price: z.number().optional().describe('The price before a discount, shown struck through, with the saving.'),
  currency: z.string().optional().describe('An ISO code, default USD.'),
  quantity: z.number().int().optional().describe('How many were bought; totals use price × quantity.'),
  status: z.string().optional().describe('Where it stands, in a few set words used the same way across the catalog: "Wishlist", "Ordered", "Delivered", "Returned". People filter by it.'),
  category: z.string().optional().describe('What kind of thing: "Electronics", "Kitchen".'),
  date: z.string().optional().describe('The day it was bought, ordered or added, YYYY-MM-DD. The list sorts by it.'),
  order_id: z.string().optional().describe('The order number at the store.'),
  rating: z.number().optional().describe('Its rating at the store, out of 5: 4.6.'),
  rating_count: z.number().int().optional().describe('How many ratings that rating is from: 8412.'),
  summary: z.string().optional().describe('A paragraph on what it is, from its page.'),
  features: z.array(z.string()).max(15).optional().describe('"About this item": up to fifteen short points from its page.'),
  specs: z.array(z.object({ label: z.string(), value: z.string() })).max(40).optional().describe('Its details table: { label: "Capacity", value: "24,000 mAh" }.'),
  reviews: z
    .array(z.object({
      title: z.string().describe('The review\'s headline as published.'),
      url: z.string().describe('The review itself: the article, the video, the thread.'),
      source: z.string().optional().describe('Who published it: "Wirecutter", "The Verge", "RTINGS", "YouTube · MKBHD". Left out, its address.'),
      score: z.string().optional().describe('The verdict as the review gives it, in a few characters: "8/10", "4.5/5", "Our pick", "Recommended".'),
      excerpt: z.string().optional().describe('One or two sentences quoted from it: the verdict, a strength or a problem.'),
      author: z.string().optional(),
      date: z.string().optional().describe('YYYY-MM-DD, when it was published.'),
    }))
    .max(12)
    .optional()
    .describe('Reviews of it elsewhere (magazines, testers, videos, forums), the most trusted first: up to 12. A whole list: it replaces the reviews there.'),
  related: z
    .array(z.object({
      title: z.string().describe('Its name as its store lists it.'),
      url: z.string().describe('Its page at its store. A product of this catalog with the same url opens in the catalog.'),
      image: z.string().optional().describe('Its main picture: an http(s) address of the image on its page.'),
      price: z.number().optional(),
      currency: z.string().optional().describe('An ISO code, default USD.'),
      store: z.string().optional().describe('Left out, its address.'),
      rating: z.number().optional().describe('Out of 5.'),
      rating_count: z.number().int().optional(),
      relation: z.string().optional().describe('How it relates, in a word or two: "Accessory", "Cheaper alternative", "The model up", "Bought together", "Replacement part".'),
    }))
    .max(12)
    .optional()
    .describe('Products that go with it or instead of it: accessories, alternatives, the model up or down — up to 12, shown as a row under its page. A whole list: it replaces the related products there.'),
  links: z
    .array(z.object({ label: z.string().describe('What the page is: "User manual", "Warranty", "Return policy", "Support", "Size guide".'), url: z.string() }))
    .max(12)
    .optional()
    .describe('Pages about it worth keeping: the manual, the warranty, the return policy, support — up to 12. A whole list: it replaces the links there.'),
}
const product = z.object(productFields)
const productChange = z.object({ id: z.string().describe('The product, by the id read_catalog gives.'), ...productFields })

/** The ids an agent uses next, in order. */
const listed = (d: ProductsData) => ({ products: d.products.map((p) => ({ id: p.id, title: p.title })) })

/** Facts about a catalog worth fixing before people look at it; each names what to change. */
function checks(d: ProductsData): string[] {
  const out: string[] = []
  const n = d.products.length
  if (!n) return ['It has no products yet: add_products.']
  const named = (ps: typeof d.products) => ps.map((p) => p.title).join(', ')
  const noImage = d.products.filter((p) => !p.images?.length)
  if (noImage.length) out.push(`No picture (a plain tile shows instead): ${named(noImage)}. Give images from its page.`)
  const noUrl = d.products.filter((p) => !p.url)
  if (noUrl.length) out.push(`No url (no button to its page): ${named(noUrl)}.`)
  const noPrice = d.products.filter((p) => p.price === undefined)
  if (noPrice.length && noPrice.length < n) out.push(`No price while the others have one: ${named(noPrice)}.`)
  const seen = new Map<string, string>()
  for (const p of d.products) {
    if (!p.url) continue
    if (seen.has(p.url)) out.push(`${seen.get(p.url)} and ${p.title} have the same url: the same product twice? Give a quantity instead.`)
    seen.set(p.url, p.title)
  }
  // The same status written two ways splits the filter.
  const byLower = new Map<string, Set<string>>()
  for (const s of d.products.map((p) => p.status).filter((s): s is string => !!s)) byLower.set(s.toLowerCase(), (byLower.get(s.toLowerCase()) ?? new Set()).add(s))
  for (const forms of byLower.values()) if (forms.size > 1) out.push(`The status is written ${[...forms].map((s) => `"${s}"`).join(' and ')}: use one, so the filter keeps them together.`)
  const over = d.products.filter((p) => p.list_price !== undefined && p.price !== undefined && p.list_price <= p.price)
  if (over.length) out.push(`list_price is not above price (no saving to show): ${named(over)}.`)
  const relatedNoImage = d.products.filter((p) => p.related?.some((r) => !r.image))
  if (relatedNoImage.length) out.push(`Related products without a picture (a plain tile shows instead), on: ${named(relatedNoImage)}. Give each its image from its page.`)
  const self = d.products.filter((p) => p.url && p.related?.some((r) => r.url === p.url))
  if (self.length) out.push(`A product is listed as related to itself: ${named(self)}.`)
  return out
}

/** What read_catalog and the edits return: the catalog as the agent works with it. */
function view(item: Item, d: ProductsData) {
  return { item_id: item.id, title: item.title, subtitle: d.subtitle ?? null, url: itemUrl(PUBLIC_URL, item), totals: totals(d), products: d.products }
}

export function registerProductTools({ server, actor }: ToolContext) {

  server.registerTool(
    'create_catalog',
    {
      description:
        'Make a product catalog in a space: things bought or wanted from any store — a shopping history, a wish list, gift ideas, the kit for a new office. People see a store-style grid of cards (picture, title, store, rating, price, status) with search, filters and totals, and open a product to its own page: its pictures on the left; its price, store, button to its page, status, order, details, reviews (links to reviews elsewhere) and links (manual, warranty) on the right; its related products in a row under it. They comment on a product. ' +
        `${SOURCES} Read guide topic "catalog" first; check it with render_catalog.`,
      inputSchema: {
        space_id: z.string(),
        title: z.string().describe('What the catalog is: "Shopping history", "Office kit".'),
        subtitle: z.string().optional().describe('One line under the title: whose, and what it covers.'),
        products: z.array(product).max(200).optional(),
      },
    },
    run(async (a: { space_id: string; title: string; subtitle?: string; products?: Array<Record<string, unknown>> }) => {
      requireSpace(a.space_id, actor, 'edit')
      const given = addProducts({ products: [] }, a.products ?? [])
      const { data, filled } = fillFromPages(null, given, await readPages(null, given))
      const item = createProductsItem(a.space_id, actor, a.title, { subtitle: a.subtitle, products: data.products })
      return { item_id: item.id, url: itemUrl(PUBLIC_URL, item), ...listed(data), ...(filled.length ? { filled_from_pages: filled } : {}), checks: checks(data) }
    }),
  )

  server.registerTool(
    'read_catalog',
    {
      description: 'A product catalog as it is now: title, subtitle, totals (the spend by currency, how many per status and per store), and every product in order with its id (what update_catalog and comment take) and all its fields, its reviews, related products and links included.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'catalog')
      return view(item, productsData(item))
    }),
  )

  server.registerTool(
    'update_catalog',
    {
      description:
        'Change a product list. Any of: title, subtitle; add_products (after the others); change_products (by id: the fields you give replace those fields — images, features, specs, reviews, related and links as whole lists —; "" or [] clears one); remove_products (ids); order_products (every id, in the new order). ' +
        `Applied in that order, all or nothing. ${SOURCES} read_catalog first for the ids — people may have changed it.`,
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        subtitle: z.string().optional(),
        add_products: z.array(product).max(200).optional(),
        change_products: z.array(productChange).optional(),
        remove_products: z.array(z.string()).optional(),
        order_products: z.array(z.string()).optional(),
      },
    },
    run(async (a: {
      item_id: string; title?: string; subtitle?: string
      add_products?: Array<Record<string, unknown>>; change_products?: Array<Record<string, unknown> & { id: string }>; remove_products?: string[]; order_products?: string[]
    }) => {
      const { item } = requireItem(a.item_id, actor, 'edit')
      expectKind(item, 'catalog')
      const edit = (old: ProductsData) => {
        let d = old
        if (a.subtitle !== undefined) d = { ...d, subtitle: a.subtitle || undefined }
        if (a.add_products) d = addProducts(d, a.add_products)
        for (const c of a.change_products ?? []) d = changeProduct(d, c.id, c)
        if (a.remove_products?.length) d = removeProducts(d, a.remove_products)
        if (a.order_products) {
          const byId = new Map(d.products.map((p) => [p.id, p]))
          if (a.order_products.length !== d.products.length || a.order_products.some((id) => !byId.has(id))) throw new Error('order_products lists every product id once, in the new order (read_catalog gives them).')
          d = { ...d, products: a.order_products.map((id) => byId.get(id)!) }
        }
        return d
      }
      const first = productsData(item)
      const pages = await readPages(first, edit(first))
      // The pages took a moment: the changes go on the catalog as it is now, so nothing people saved meanwhile is lost.
      const old = productsData(requireItem(item.id, actor, 'edit').item)
      const { data: d, filled } = fillFromPages(old, edit(old), pages)
      saveProducts(item, d)
      if (a.title?.trim()) updateItem(item.id, { title: a.title })
      const had = new Set(old.products.map((p) => p.id))
      return {
        ok: true,
        url: itemUrl(PUBLIC_URL, item),
        ...listed(d),
        added: d.products.filter((p) => !had.has(p.id)).map((p) => p.id),
        ...(filled.length ? { filled_from_pages: filled } : {}),
        checks: checks(d),
      }
    }),
  )

  server.registerTool(
    'render_catalog',
    {
      description:
        'See a product catalog as people do: a screenshot of the grid of cards, and with product (an id) that product\'s own page as it opens — pictures, price, details, reviews, links and its row of related products. Plus checks — products without a picture, a url or a price, the same url twice, a status written two ways — and errors the page hit. Look at every picture: one that does not load shows as a broken or empty tile.',
      inputSchema: {
        item_id: z.string(),
        product: z.string().optional().describe('A product id: show its page instead of the grid.'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, product: productId }: { item_id: string; product?: string }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'catalog')
        const d = productsData(item)
        const p = productId ? d.products.find((x) => x.id === productId) : undefined
        if (productId && !p) throw new Error(`No product ${productId} in this catalog. read_catalog lists them with their ids.`)
        const r = await renderView(item, viewerOf(actor), { params: p ? { product: p.id } : {}, width: 1280, height: 860, max: 2 })
        const shots = r.images.map((img, i) => ({ caption: `${p ? `${p.title}'s page` : 'The grid'}${r.images.length > 1 ? `, part ${i + 1}` : ''} (${r.width}px wide${r.more_below !== undefined && i === r.images.length - 1 ? '; more below' : ''}):`, jpeg: img.jpeg }))
        return withImages({ url: itemUrl(PUBLIC_URL, item), products: d.products.length, stores: [...new Set(d.products.map((x) => x.store ?? hostOf(x.url)).filter(Boolean))], checks: checks(d), page_errors: r.page_errors }, shots)
      } catch (err) {
        return failure(err)
      }
    },
  )

}
