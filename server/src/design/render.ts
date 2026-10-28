/**
 * Renders artboards in headless Chromium (Playwright) the way the canvas shows them, takes the
 * screenshot, and checks what an agent cannot see in its own markup: things sticking out of the
 * frame, cut-off text, broken images, fonts that did not load, small text and tap targets, and the
 * WCAG failures axe-core finds (contrast with the measured ratio, missing alt text, unnamed buttons…).
 */
import fs from 'node:fs'
import { createRequire } from 'node:module'
import type { Item } from '../spaces.ts'
import { serveUploads, slices, withPage } from '../render/browser.ts'
import { composedPage, readIndex } from './design.ts'

const require = createRequire(import.meta.url)
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')
/** Plain browser JavaScript, injected as written (not transpiled), defining __folioChecks and __folioWhere. */
const PAGE_CHECKS = fs.readFileSync(new URL('./page-checks.js', import.meta.url), 'utf8')
type FolioWindow = {
  __folioChecks: (a: { w: number; h: number; kind: string }) => { issues: Issue[]; contentHeight: number }
  __folioWhere: (selector: string) => { selector: string; component?: string; label: string } | null
}
const ORIGIN = 'http://design.folio.invalid'
const MAX_SLICES = 6

export type Issue = { level: 'error' | 'warning'; check: string; message: string; selector?: string; component?: string }
export type Frame = { w: number; h: number; theme?: string | null; label: string }
export type FrameResult = {
  board: string; frame: string; width: number; height: number; content_height: number
  issues: Issue[]; images: Array<{ y: number; h: number; jpeg: Buffer }>; more_below?: number
}

/** The frames a board is shown in on the canvas: its own, then each extra viewport. */
export function framesOf(itemId: string, path: string): Frame[] {
  const b = readIndex(itemId).boards[path]
  if (!b) return []
  return [
    { w: b.w, h: b.h, theme: b.theme ?? null, label: `${b.w}×${b.h}${b.theme ? ` ${b.theme}` : ''}` },
    ...(b.viewports ?? []).map((v) => ({ w: v.w, h: v.h, theme: v.theme ?? b.theme ?? null, label: `${v.w}×${v.h}${v.theme ?? b.theme ? ` ${v.theme ?? b.theme}` : ''}` })),
  ]
}

type AxeResult = { violations: Array<{ id: string; impact: string | null; help: string; nodes: Array<{ target: string[]; any: Array<{ message: string }>; all: Array<{ message: string }>; failureSummary?: string }> }> }

/** Renders one frame of one board: screenshot slices (JPEG) plus the issues found. */
export async function renderFrame(item: Item, path: string, frame: Frame, opts: { screenshot?: boolean; fromY?: number } = {}): Promise<FrameResult> {
  const page = await composedPage(item, path, { theme: frame.theme })
  if (!page) throw new Error(`No artboard ${path}.`)
  const kind = readIndex(item.id).boards[path]?.kind ?? 'screen'
  return withPage({ width: frame.w, height: frame.h }, async (tab) => {
    await tab.route(`${ORIGIN}/__board`, (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: page.html }))
    await serveUploads(tab, ORIGIN, item.space_id)
    await tab.goto(`${ORIGIN}/__board`, { waitUntil: 'load', timeout: 30000 })
    await tab.evaluate(() => document.fonts.ready.then(() => undefined))
    await tab.addScriptTag({ content: PAGE_CHECKS })
    const { issues, contentHeight } = await tab.evaluate((a) => (window as unknown as FolioWindow).__folioChecks(a), { w: frame.w, h: frame.h, kind })
    await tab.addScriptTag({ content: AXE })
    const axe = (await tab.evaluate(() =>
      (window as unknown as { axe: { run: (ctx: unknown, opts: unknown) => Promise<unknown> } }).axe.run(
        { exclude: [['[data-folio-inject]']] },
        { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] },
      ),
    )) as AxeResult
    for (const v of axe.violations) {
      for (const node of v.nodes.slice(0, 4)) {
        const detail = node.any[0]?.message ?? node.all[0]?.message ?? v.help
        const at = await tab.evaluate((sel) => (window as unknown as FolioWindow).__folioWhere(sel), node.target.join(' '))
        issues.push({ level: 'error', check: `a11y:${v.id}`, message: `${at?.label ? `${at.label}: ` : ''}${detail}`, selector: at?.selector, component: at?.component })
      }
    }
    if (contentHeight > frame.h + 1) {
      issues.unshift(kind === 'page'
        ? { level: 'error', check: 'board-height', message: `The page is ${contentHeight}px tall but its frame is ${frame.h}px, so the rest is cut off. Set this frame's h to ${contentHeight}.` }
        : { level: 'warning', check: 'board-height', message: `Content is ${contentHeight}px tall in a ${frame.h}px screen; ${contentHeight - frame.h}px below the fold is cut off. Fine for a scrolling screen; otherwise tighten it.` })
    } else if (kind === 'page' && frame.h - contentHeight > 48) {
      issues.unshift({ level: 'warning', check: 'board-height', message: `The page ends at ${contentHeight}px but its frame is ${frame.h}px; set h to ${contentHeight} so there is no empty band at the bottom.` })
    }
    const shots = opts.screenshot === false
      ? { images: [], more: undefined }
      : await slices(tab, frame.w, frame.h, { slice: Math.min(1800, Math.max(900, Math.round(frame.w * 0.75))), max: MAX_SLICES, fromY: opts.fromY })
    for (const n of page.notes) issues.unshift({ level: n.level, check: 'compose', message: n.message, selector: n.selector })
    const seen = new Set<string>()
    const unique = issues.filter((i) => !seen.has(i.message) && seen.add(i.message)).slice(0, 40)
    return { board: path, frame: frame.label, width: frame.w, height: frame.h, content_height: contentHeight, issues: unique, images: shots.images, more_below: shots.more }
  })
}

/** A whole board frame as one PNG at 2x (for people: "Download PNG"). */
export async function renderPng(item: Item, path: string, frame: Frame) {
  const page = await composedPage(item, path, { theme: frame.theme, inlineImages: true, forExport: true })
  if (!page) throw new Error(`No artboard ${path}.`)
  return withPage({ width: frame.w, height: frame.h, scale: 2 }, async (tab) => {
    await tab.setContent(page.html, { waitUntil: 'load', timeout: 30000 })
    await tab.evaluate(() => document.fonts.ready.then(() => undefined))
    return tab.screenshot({ type: 'png', fullPage: true, clip: { x: 0, y: 0, width: frame.w, height: frame.h } })
  })
}
