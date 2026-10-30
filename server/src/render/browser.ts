/**
 * One headless Chromium (Playwright) for everything Folio renders for agents and exports for people:
 * design artboards, documents, slides, reference pages. Started on first use, closed after 5 idle
 * minutes; renders run one at a time because pages are heavy and agents call in bursts.
 */
import fs from 'node:fs'
import { type Browser, type BrowserContext, chromium, type Page } from 'playwright-core'
import { storedFile, uploadPath } from '../assets/images.ts'

const IDLE_MS = 5 * 60 * 1000
let browser: Promise<Browser> | null = null
let idleTimer: ReturnType<typeof setTimeout> | undefined
let queue: Promise<unknown> = Promise.resolve()

function getBrowser() {
  clearTimeout(idleTimer)
  idleTimer = setTimeout(() => void closeBrowser(), IDLE_MS)
  browser ??= chromium.launch().catch((err: Error) => {
    browser = null
    throw new Error(`Could not start Chromium for rendering (${err.message.split('\n')[0]}). Run: npx playwright-core install chromium`)
  })
  return browser
}

export async function closeBrowser() {
  clearTimeout(idleTimer)
  const b = browser
  browser = null
  if (b) await (await b.catch(() => null))?.close()
}

/**
 * Runs `fn` with a fresh page of this size; one render at a time, the context always closed after. A render
 * that fails also closes the browser, so whatever state it left (a stuck page, a lost GPU process) is not the
 * next render's: that one starts a new browser.
 */
export function withPage<T>(viewport: { width: number; height: number; scale?: number }, fn: (page: Page, context: BrowserContext) => Promise<T>): Promise<T> {
  const job = async () => {
    const context = await (await getBrowser()).newContext({ viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: viewport.scale ?? 1 })
    try {
      return await fn(await context.newPage(), context)
    } catch (err) {
      await context.close().catch(() => {})
      await closeBrowser().catch(() => {})
      throw err
    } finally {
      await context.close().catch(() => {})
    }
  }
  const next = queue.then(job, job)
  queue = next.catch(() => {})
  return next
}

/** Serves a space's uploaded images (/api/uploads/<id>) to a page from disk, without a session. */
export function serveUploads(page: Page, origin: string, spaceId: string) {
  return page.route(`${origin}/api/uploads/*`, async (route) => {
    const id = new URL(route.request().url()).pathname.split('/').pop() ?? ''
    const f = storedFile(id)
    if (f && f.space_id === spaceId && fs.existsSync(uploadPath(f.id))) return route.fulfill({ status: 200, contentType: f.mime, body: fs.readFileSync(uploadPath(f.id)) })
    return route.fulfill({ status: 404, body: '' })
  })
}

/** Screenshot slices of a page from the top, each up to `slice` px tall, at most `max`. */
export async function slices(page: Page, width: number, height: number, opts: { slice: number; max: number; fromY?: number }) {
  const out: Array<{ y: number; h: number; jpeg: Buffer }> = []
  let more: number | undefined
  for (let y = Math.max(0, opts.fromY ?? 0); y < height; y += opts.slice) {
    if (out.length === opts.max) {
      more = y
      break
    }
    const h = Math.min(opts.slice, height - y)
    out.push({ y, h, jpeg: await page.screenshot({ type: 'jpeg', quality: 82, fullPage: true, clip: { x: 0, y, width, height: h } }) })
  }
  return { images: out, more }
}
