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

export async function renderPage(item: Item, opts: { width?: number; height?: number; steps?: PageStep[] } = {}) {
  const width = opts.width ?? 1280
  const height = opts.height ?? 800
  const html = composedPage(await readFiles(item.id), item.space_id)
  return withPage({ width, height }, async (page) => {
    const errors: string[] = []
    const blocked: string[] = []
    const failed: string[] = []
    page.on('pageerror', (err) => errors.push(err.message))
    // A request blocked here also logs a console error; it is listed under blocked_requests instead.
    page.on('console', (msg) => msg.type() === 'error' && !msg.text().includes('ERR_BLOCKED_BY_CLIENT') && errors.push(`console.error: ${msg.text()}`))
    page.on('requestfailed', (req) => !blocked.includes(req.url()) && failed.push(`${req.url()} (${req.failure()?.errorText ?? 'failed'})`))
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url())
      if ((url.protocol === 'http:' || url.protocol === 'https:') && !(await isPublicHost(url.hostname))) {
        blocked.push(url.href)
        return route.abort('blockedbyclient')
      }
      return route.continue()
    })
    await page.setContent(html, { waitUntil: 'load', timeout: 20_000 })
    await page.waitForTimeout(600)
    const shots: Array<{ caption: string; jpeg: Buffer }> = []
    const shoot = async (caption: string) => {
      const full = await page.evaluate(() => Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0))
      const { images, more } = await slices(page, width, Math.min(full, height * 3), { slice: height, max: 3 })
      images.forEach((img, i) => shots.push({ caption: `${caption}${images.length > 1 ? ` (part ${i + 1}, from y=${img.y})` : ''}:`, jpeg: img.jpeg }))
      return more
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
      ...(more !== undefined ? { more_below_from_y: more } : {}),
      images: shots,
    }
  })
}
