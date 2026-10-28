/**
 * A document as a reader gets it: one HTML page in the editor's typography (Inter, the same node
 * set), which renders to page screenshots for agents and to PDF for people; plus the checks an editor
 * would make before sending it — heading order, empty headings, images without a description,
 * broken links, wall-of-text paragraphs, placeholders still to fill.
 */
import { generateHTML } from '@tiptap/html'
import type { JSONContent } from '@tiptap/core'
import { inlineImages } from '../assets/images.ts'
import { slices, withPage } from '../render/browser.ts'
import type { Item } from '../spaces.ts'
import { docJson } from './docs.ts'
import { docExtensions } from './schema.ts'

const PAGE_W = 816 // US Letter at 96 px/in
const PAGE_H = 1056
const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

const CSS = `
@page { size: Letter; margin: 0.85in 0.9in; }
* { box-sizing: border-box; }
html { background: #f4f4f5; }
body { margin: 0; font: 16px/1.65 Inter, system-ui, sans-serif; color: #18181b; }
.page { width: ${PAGE_W}px; min-height: ${PAGE_H}px; margin: 0 auto; padding: 80px 88px; background: #fff; }
@media print { html { background: none; } .page { width: auto; min-height: 0; padding: 0; } }
h1, h2, h3, h4 { line-height: 1.25; letter-spacing: -0.01em; margin: 1.6em 0 0.5em; }
h1 { font-size: 30px; margin-top: 0; } h2 { font-size: 23px; } h3 { font-size: 19px; } h4 { font-size: 16px; }
p { margin: 0 0 0.85em; }
a { color: #1d4ed8; }
ul, ol { padding-left: 1.5em; margin: 0 0 0.85em; }
li p { margin: 0.2em 0; }
ul[data-type=taskList] { list-style: none; padding-left: 0.2em; }
ul[data-type=taskList] li { display: flex; gap: 0.5em; }
ul[data-type=taskList] li > label { flex: none; }
blockquote { margin: 1em 0; padding: 0.2em 1em; border-left: 3px solid #d4d4d8; color: #3f3f46; }
code { font: 0.9em ui-monospace, Menlo, monospace; background: #f4f4f5; padding: 0.1em 0.3em; border-radius: 4px; }
pre { background: #18181b; color: #f4f4f5; padding: 14px 16px; border-radius: 8px; overflow: auto; }
pre code { background: none; color: inherit; padding: 0; }
table { border-collapse: collapse; width: 100%; margin: 1em 0; font-size: 14.5px; }
th, td { border: 1px solid #d4d4d8; padding: 6px 10px; text-align: left; vertical-align: top; }
th { background: #f4f4f5; font-weight: 600; }
th p, td p { margin: 0; }
img { display: block; max-width: 100%; height: auto; margin: 1em 0; border-radius: 6px; }
hr { border: 0; border-top: 1px solid #e4e4e7; margin: 2em 0; }
mark { background: #fef08a; padding: 0 0.1em; }
`

export async function docPage(item: Item, opts: { inline?: boolean } = {}) {
  const json = await docJson(item.id)
  const body = generateHTML(json.content?.length ? json : { type: 'doc', content: [{ type: 'paragraph' }] }, docExtensions)
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(item.title)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400..700&display=swap"><style>${CSS}</style></head>
<body><article class="page">${body}</article></body></html>`
  return { json, html: opts.inline === false ? html : inlineImages(html, item.space_id) }
}

type Problem = { level: 'error' | 'warning'; block?: number; message: string }

const textOf = (n: JSONContent): string => (n.text ?? '') + (n.content ?? []).map(textOf).join(n.type === 'paragraph' ? '' : ' ')

/** Checks over the document's structure (block numbers match read_doc). */
export function checkDoc(json: JSONContent) {
  const problems: Problem[] = []
  const blocks = json.content ?? []
  let last = 0
  let h1 = 0
  const outline: string[] = []
  const placeholders = new Set<string>()
  let words = 0
  const walk = (n: JSONContent, block: number) => {
    if (n.type === 'image') {
      if (!n.attrs?.alt) problems.push({ level: 'error', block, message: `An image has no description (alt text): ${String(n.attrs?.src).slice(0, 80)}` })
      if (!n.attrs?.src) problems.push({ level: 'error', block, message: 'An image has no source.' })
    }
    for (const m of n.marks ?? []) {
      if (m.type !== 'link') continue
      const href = String(m.attrs?.href ?? '')
      if (!href || /^javascript:/i.test(href)) problems.push({ level: 'error', block, message: `Link "${n.text}" goes nowhere.` })
    }
    for (const c of n.content ?? []) walk(c, block)
  }
  blocks.forEach((b, i) => {
    const text = textOf(b).replace(/\s+/g, ' ').trim()
    words += text ? text.split(' ').length : 0
    for (const m of text.matchAll(/\[[A-Z][A-Z0-9 ,'’/&-]{2,}\]/g)) placeholders.add(m[0])
    if (b.type === 'heading') {
      const level = Number(b.attrs?.level ?? 1)
      if (!text) problems.push({ level: 'error', block: i, message: 'Empty heading.' })
      if (level === 1 && ++h1 > 1) problems.push({ level: 'warning', block: i, message: `A second H1 ("${text.slice(0, 50)}"): keep one H1 as the title and use H2 for sections.` })
      if (last && level > last + 1) problems.push({ level: 'warning', block: i, message: `H${level} "${text.slice(0, 50)}" follows H${last}: heading levels skip one, so the outline breaks.` })
      last = level
      outline.push(`${'  '.repeat(level - 1)}H${level} ${text.slice(0, 70)}`)
    }
    if (b.type === 'paragraph' && text.split(' ').length > 170) problems.push({ level: 'warning', block: i, message: `A ${text.split(' ').length}-word paragraph: split it, or turn it into a list.` })
    walk(b, i)
  })
  if (!words) problems.push({ level: 'warning', message: 'The document is empty.' })
  if (blocks.length > 12 && !outline.length) problems.push({ level: 'warning', message: `${blocks.length} blocks and no headings: give it sections a reader can scan.` })
  return { words, outline, placeholders: [...placeholders], problems: problems.length ? problems : 'none found' }
}

/** Page screenshots of the document plus its checks. */
export async function renderDoc(item: Item, opts: { fromPage?: number; pages?: number } = {}) {
  const { json, html } = await docPage(item)
  const checks = checkDoc(json)
  const shots = await withPage({ width: PAGE_W + 48, height: PAGE_H }, async (page) => {
    await page.setContent(html, { waitUntil: 'load', timeout: 30000 })
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    const height = await page.evaluate(() => document.documentElement.scrollHeight)
    return { height, ...(await slices(page, PAGE_W + 48, height, { slice: PAGE_H, max: Math.min(opts.pages ?? 4, 8), fromY: ((opts.fromPage ?? 1) - 1) * PAGE_H })) }
  })
  return { ...checks, screens: Math.ceil(shots.height / PAGE_H), images: shots.images, more_below: shots.more === undefined ? undefined : Math.floor(shots.more / PAGE_H) + 1 }
}

/** The document as a PDF (US Letter) for people to download or print. */
export async function docPdf(item: Item) {
  const { html } = await docPage(item)
  return withPage({ width: PAGE_W, height: PAGE_H }, async (page) => {
    await page.setContent(html, { waitUntil: 'load', timeout: 30000 })
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    return page.pdf({ format: 'Letter', printBackground: true, margin: { top: '0.85in', bottom: '0.85in', left: '0.9in', right: '0.9in' } })
  })
}
