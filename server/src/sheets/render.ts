/**
 * A spreadsheet as people see it, for an agent: GridCraft's own browser build (web/src/vendor/grid,
 * built by grid/build.sh) runs in Folio's headless Chromium with the server's copy of the workbook.
 * It gives a picture of a tab scrolled to a range, and the text cells cut off on screen, measured
 * with GridCraft's fonts. Nothing is changed or sent.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Page } from 'playwright-core'
import { withPage } from '../render/browser.ts'
import { sheets } from './engine.ts'

const VENDOR = fileURLToPath(new URL('../../../web/src/vendor/grid/', import.meta.url))
/** A made-up origin the page loads from; every request to it is answered from VENDOR. */
const ORIGIN = 'http://sheet.folio.render'
const TYPES: Record<string, string> = { '.js': 'text/javascript', '.wasm': 'application/wasm' }

const PAGE = `<!doctype html>
<html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#fff}canvas{display:block;width:100vw;height:100vh;outline:none}</style></head>
<body><canvas id="sheet"></canvas>
<script type="module">
import init, { GridSheet } from '/folio_grid_web.js'
try {
  await init()
  const sheet = new GridSheet()
  sheet.setReadOnly(true)
  sheet.setRibbonCollapsed(true)
  await sheet.start(document.getElementById('sheet'))
  window.sheet = sheet
  window.sheetReady = true
} catch (err) {
  window.sheetError = String(err?.message ?? err)
}
</script></body></html>`

type GridPage = {
  sheet: {
    load(b: Uint8Array, h: string): void
    select(tab: string, range: string): void
    requestClipped(): void
    clipped(): string | undefined
  }
  sheetReady?: boolean
  sheetError?: string
}

export type ClippedText = { tab: string; cell: string; text: string; need: number; have: number; blocked_by: string | null }

/** Opens the sheet `itemId` in a page of this size and runs `fn` on it. */
function withSheet<T>(itemId: string, size: { width: number; height: number }, fn: (page: Page) => Promise<T>) {
  const { book, hash } = sheets.snapshot(itemId)
  return withPage(size, async (page) => {
    await page.route(`${ORIGIN}/**`, (route) => {
      const rel = decodeURIComponent(new URL(route.request().url()).pathname).replace(/^\/+/, '')
      if (!rel) return route.fulfill({ contentType: 'text/html', body: PAGE })
      const file = path.join(VENDOR, rel)
      if (!file.startsWith(VENDOR) || !fs.existsSync(file)) return route.fulfill({ status: 404, body: '' })
      return route.fulfill({ contentType: TYPES[path.extname(file)] ?? 'application/octet-stream', body: fs.readFileSync(file) })
    })
    // Nothing else may load: the page shows Folio's copy alone.
    await page.route((url) => !url.href.startsWith(ORIGIN), (route) => route.abort())
    await page.goto(`${ORIGIN}/`)
    await page.waitForFunction(() => {
      const w = window as unknown as GridPage
      return w.sheetReady || w.sheetError
    }, null, { timeout: 60_000 })
    const failed = await page.evaluate(() => (window as unknown as GridPage).sheetError)
    if (failed) throw new Error(`The sheet could not be drawn: ${failed}`)
    await page.evaluate(({ book, hash }) => (window as unknown as GridPage).sheet.load(Uint8Array.from(atob(book), (c) => c.charCodeAt(0)), hash), { book, hash })
    return fn(page)
  })
}

const CELL_OR_RANGE = /^([A-Z]{1,3}[1-9]\d{0,6})(?::([A-Z]{1,3}[1-9]\d{0,6}))?$/

export async function renderSheet(itemId: string, opts: { tab?: string; range?: string; width?: number; height?: number }) {
  const tabs = sheets.tabs(itemId).map((t) => t.name)
  const tab = opts.tab ?? tabs[0]
  if (!tabs.includes(tab)) throw new Error(`No tab named "${tab}". Tabs: ${tabs.join(', ')}.`)
  const range = (opts.range ?? 'A1').replace(/\$/g, '').toUpperCase()
  const corners = CELL_OR_RANGE.exec(range)
  if (!corners) throw new Error(`"${opts.range}" is not a cell or range (e.g. A1 or H4:P24).`)
  const width = opts.width ?? 1400
  const height = opts.height ?? 900
  return withSheet(itemId, { width, height }, async (page) => {
    // Scroll the far corner into view first, then select the near one: the range shows without a
    // selection tint over it.
    const go = (cell: string) => page.evaluate(({ tab, cell }) => (window as unknown as GridPage).sheet.select(tab, cell), { tab, cell })
    if (corners[2]) {
      await go(corners[2])
      await page.waitForTimeout(300)
    }
    await go(corners[1])
    // GridCraft draws on animation frames: give it time to load, scroll and settle.
    await page.waitForTimeout(1500)
    const jpeg = await page.screenshot({ type: 'jpeg', quality: 85 })
    return { tab, range, width, height, jpeg }
  })
}

/** Text cells people see cut off, measured with GridCraft's fonts. */
export function measureClipped(itemId: string): Promise<ClippedText[]> {
  return withSheet(itemId, { width: 800, height: 600 }, async (page) => {
    await page.evaluate(() => (window as unknown as GridPage).sheet.requestClipped())
    const answer = await page.waitForFunction(() => (window as unknown as GridPage).sheet.clipped() ?? null, null, { timeout: 30_000 })
    return JSON.parse((await answer.jsonValue()) as string) as ClippedText[]
  })
}
