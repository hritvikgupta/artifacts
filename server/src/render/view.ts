/**
 * Renders an item the way people see it: the web app's own view of it (/render/<space>/<item>), opened
 * in the headless browser as the agent's person. The session is made for this one render and deleted
 * after it; it never leaves the server. Used by the render tools of the kinds drawn by the web app
 * (comparisons, dashboards, forms, diagrams, timelines, databases, product catalogs, Kanban boards, polls, calendars, media, 3D scenes).
 */
import { createSession, deleteSession, SESSION_COOKIE } from '../auth.ts'
import { PUBLIC_URL } from '../mcp/util.ts'
import type { Item } from '../spaces.ts'
import { slices, withPage } from './browser.ts'

const MAX_WIDTH = 2400

export type ViewRender = {
  width: number
  height: number
  images: Array<{ y: number; h: number; jpeg: Buffer }>
  more_below?: number
  /** What the page itself reported (window.__folioRender): counts and checks the view knows best. */
  facts: Record<string, unknown> | null
  /** Errors the page threw or logged while it rendered. */
  page_errors: string[]
  /** The same page shown again with other params (`more`): what each showed. */
  more?: Array<{ params: Record<string, string>; images: Array<{ y: number; h: number; jpeg: Buffer }>; facts: Record<string, unknown> | null }>
}

export async function renderView(
  item: Item,
  userId: string,
  opts: {
    params?: Record<string, string>
    width?: number
    height?: number
    slice?: number
    max?: number
    fromY?: number
    /**
     * Other params to show the same page with, one after another, without loading it again: the page shows each
     * through window.__folioShow(params) and answers with its facts (a 3D scene's other sides).
     */
    more?: Array<Record<string, string>>
    /** How long the page may take to be drawn (ms): a 3D scene drawn by the CPU takes far longer than HTML. */
    readyTimeout?: number
  } = {},
): Promise<ViewRender> {
  const width = opts.width ?? 1280
  const height = opts.height ?? 800
  const token = createSession(userId)
  try {
    return await withPage({ width, height }, async (page, context) => {
      const errors: string[] = []
      page.on('pageerror', (err) => errors.push(err.message))
      page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()))
      await context.addCookies([{ name: SESSION_COOKIE, value: token, url: PUBLIC_URL, httpOnly: true, sameSite: 'Lax' }])
      const url = new URL(`${PUBLIC_URL}/render/${item.space_id}/${item.id}`)
      for (const [k, v] of Object.entries(opts.params ?? {})) url.searchParams.set(k, v)
      await page.goto(url.toString(), { waitUntil: 'load', timeout: 30000 })
      const limit = opts.readyTimeout ?? 20000
      await page.waitForSelector('[data-render-ready]', { timeout: limit }).catch(async () => {
        // Say what the page was stuck on: its errors, and whether it could draw 3D at all.
        const webgl = await page.evaluate(() => (document.createElement('canvas').getContext('webgl2') ? 'available' : 'not available')).catch(() => 'unknown')
        throw new Error(`The page was not drawn within ${limit / 1000} s (WebGL ${webgl}). ${errors.length ? `It reported: ${[...new Set(errors)].slice(0, 5).join(' | ')}` : 'It reported no errors.'}`)
      })
      // Pictures come from the agent's sources; wait for each to load or fail (at most 8 s).
      await page.evaluate(`Promise.race([
        Promise.all([...document.images].map((img) => img.complete ? null : new Promise((r) => { img.onload = img.onerror = r }))),
        new Promise((r) => setTimeout(r, 8000)),
      ])`)
      // An embedded video (a form's YouTube link) paints once its player has loaded: wait for the network to settle (at most 6 s).
      if (await page.evaluate(() => [...document.querySelectorAll('iframe')].some((f) => /^https?:/.test(f.src)))) await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {})
      await page.evaluate(() => document.fonts.ready.then(() => undefined))
      // Content wider than the window (a table with many columns) widens the window to show it all.
      const wide = await page.evaluate(() => document.documentElement.scrollWidth)
      const w = Math.min(Math.max(width, wide), MAX_WIDTH)
      if (w !== width) await page.setViewportSize({ width: w, height })
      await page.waitForTimeout(150)
      const h = await page.evaluate(() => document.documentElement.scrollHeight)
      const facts = (await page.evaluate('window.__folioRender ?? null')) as Record<string, unknown> | null
      const shot = await slices(page, w, h, { slice: opts.slice ?? height, max: opts.max ?? 3, fromY: opts.fromY })
      const more: NonNullable<ViewRender['more']> = []
      for (const params of opts.more ?? []) {
        const shown = (await page.evaluate((p) => (window as unknown as { __folioShow: (p: Record<string, string>) => Promise<Record<string, unknown>> }).__folioShow(p), params)) ?? null
        more.push({ params, images: (await slices(page, w, h, { slice: opts.slice ?? height, max: opts.max ?? 3 })).images, facts: shown })
      }
      return { width: w, height: h, images: shot.images, more_below: shot.more, facts, page_errors: [...new Set(errors)].slice(0, 10), ...(more.length ? { more } : {}) }
    })
  } finally {
    deleteSession(token)
  }
}
