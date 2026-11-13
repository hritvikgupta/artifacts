import fs from 'node:fs'
/**
 * A working page run the way people see it, for the agent that made it: in Folio's Chromium, with
 * its scripts on, so what it does (and the JavaScript errors it hits) shows. It can be clicked and
 * typed into step by step. Like a person's browser, it reaches the web but never this machine or a
 * private network.
 */
import { JSDOM } from 'jsdom'
import type { Page } from 'playwright-core'
import { composePage, PAGE_ENTRY } from '../../../shared/page-compose.ts'
import { inlineImages } from '../assets/images.ts'
import { slices, withPage } from '../render/browser.ts'
import { isPublicHost } from '../render/capture.ts'
import type { Item } from '../spaces.ts'
import { readFiles } from './files.ts'
import type { Files } from './versions.ts'

// The layout checks the design renderer runs (things sticking out of the frame, cut-off text, images and fonts
// that did not load, small text and tap targets, leftover placeholders), run here on a page as it is laid out.
const PAGE_CHECKS = fs.readFileSync(new URL('../design/page-checks.js', import.meta.url), 'utf8')
type LayoutIssue = { level: string; check: string; message: string; selector?: string }

export type PageStep = { click?: string; type?: { selector: string; text: string }; press?: string; wait?: number; scroll?: number }

/** The page as one self-contained HTML document (its files and the space's images written in). */
export function composedPage(files: Files, spaceId: string) {
  const html = files[PAGE_ENTRY] ?? ''
  return inlineImages(composePage(new JSDOM(html).window.document, files), spaceId)
}

async function runStep(page: Page, step: PageStep) {
  if (step.click) await page.click(step.click, { timeout: 5000 })
  else if (step.type) await page.fill(step.type.selector, step.type.text, { timeout: 5000 })
  else if (step.press) await page.keyboard.press(step.press)
  else if (step.scroll !== undefined) await page.evaluate((y) => window.scrollTo(0, y), step.scroll)
  await page.waitForTimeout(Math.min(step.wait ?? 400, 5000))
}

const describeStep = (s: PageStep) =>
  s.click ? `click ${s.click}` : s.type ? `type "${s.type.text}" into ${s.type.selector}` : s.press ? `press ${s.press}` : s.scroll !== undefined ? `scroll to ${s.scroll}` : `wait ${s.wait} ms`

/** `html`: the document to run (a report's, with its data set); left out, the page's files composed. */
export async function renderPage(item: Item, opts: { width?: number; height?: number; steps?: PageStep[]; html?: string; from_y?: number; pictures?: boolean } = {}) {
  const width = opts.width ?? 1280
  const height = opts.height ?? 800
  const html = opts.html ?? composedPage(await readFiles(item.id), item.space_id)
  return withPage({ width, height }, async (page, context) => {
    const errors: string[] = []
    const blocked: string[] = []
    const failed: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))
    // A request blocked here also logs a console error; it is listed under blocked_requests instead.
    page.on('console', (msg) => msg.type() === 'error' && !msg.text().includes('ERR_BLOCKED_BY_CLIENT') && errors.push(`console.error: ${msg.text()}`))
    page.on('requestfailed', (req) => !blocked.includes(req.url()) && failed.push(`${req.url()} (${req.failure()?.errorText ?? 'failed'})`))
    const guard = (p: typeof page) =>
      p.route('**/*', async (route) => {
        const url = new URL(route.request().url())
        if ((url.protocol === 'http:' || url.protocol === 'https:') && !(await isPublicHost(url.hostname))) {
          if (p === page) blocked.push(url.href)
          return route.abort('blockedbyclient')
        }
        return route.continue()
      })
    await guard(page)
    await page.setContent(html, { waitUntil: 'load', timeout: 20_000 })
    await page.waitForTimeout(600)
    const shots: Array<{ caption: string; jpeg: Buffer }> = []
    let pageHeight = 0
    const shoot = async (caption: string) => {
      const full = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0))
      const from = Math.min(Math.max(0, opts.from_y ?? 0), Math.max(0, full - 1))
      pageHeight = full
      if (opts.pictures === false) return undefined
      // The whole page, a screen at a time (up to eight from `from_y`): what is below the first screen is looked at too.
      const { images, more } = await slices(page, width, full, { slice: height, max: 8, fromY: from })
      images.forEach((img, i) => shots.push({ caption: `${caption}${images.length > 1 ? ` (part ${i + 1}, from y=${img.y})` : ''}:`, jpeg: img.jpeg }))
      return more
    }
    // Laid out at this width and at a phone's: what a look at the pictures would have to find, found and said in words.
    const checks = async (p: typeof page, w: number) => {
      await p.addScriptTag({ content: PAGE_CHECKS }).catch(() => {})
      const found = (await p.evaluate(({ w, h }) => (window as unknown as { __folioChecks(a: { w: number; h: number; kind: string }): { issues: LayoutIssue[] } }).__folioChecks({ w, h, kind: 'web' }).issues, { w, h: height }).catch(() => [])) as LayoutIssue[]
      return found.slice(0, 20).map((i) => `${i.level}: ${i.message}${i.selector ? ` (${i.selector})` : ''}`)
    }
    // The other width is checked on the page opened at that width, as a person on that screen gets it.
    const other = width <= 480 ? 1280 : 390
    const layout: Record<string, string[]> = { [`at_${width}`]: await checks(page, width) }
    const second = await context.newPage()
    try {
      await second.setViewportSize({ width: other, height })
      await guard(second)
      await second.setContent(html, { waitUntil: 'load', timeout: 20_000 })
      await second.waitForTimeout(600)
      layout[`at_${other}`] = await checks(second, other)
    } catch {
      layout[`at_${other}`] = ['The page could not be opened at this width.']
    } finally {
      await second.close().catch(() => {})
    }
    let more = await shoot('The page as it opens')
    const steps: Array<{ step: string; ok: boolean; error?: string }> = []
    for (const step of opts.steps ?? []) {
      try {
        await runStep(page, step)
        steps.push({ step: describeStep(step), ok: true })
      } catch (err) {
        steps.push({ step: describeStep(step), ok: false, error: (err as Error).message.split('\n')[0] })
        break
      }
    }
    if (steps.length) more = await shoot(`After ${steps.length === 1 ? 'the step' : `the ${steps.length} steps`}`)
    return {
      javascript_errors: [...new Set(errors)].slice(0, 20),
      failed_requests: [...new Set(failed)].slice(0, 20),
      ...(blocked.length ? { blocked_requests: [...new Set(blocked)].slice(0, 10), blocked_note: 'Requests to this machine or a private network are not run here.' } : {}),
      ...(steps.length ? { steps } : {}),
      layout,
      page_height: pageHeight,
      ...(more !== undefined ? { more_below_from_y: more, to_see_the_rest: `The pictures stop at ${more} of ${pageHeight} px: call again with from_y ${more}.` } : {}),
      images: shots,
    }
  })
}
