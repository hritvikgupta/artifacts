/** A PDF's text, page by page, read with pdf.js (the same library the browser shows PDFs with). */
import fs from 'node:fs'
import { getDocument, Util } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { filePath } from '../items.ts'
import type { Item } from '../spaces.ts'

type TextItem = { str: string; hasEOL?: boolean; transform: number[]; width: number; fontName: string }
type Rect = { x: number; y: number; w: number; h: number }

const squash = (s: string) => s.replace(/\s+/g, ' ').trim()

/**
 * Where a quote is on a PDF's page: the boxes over its words, as fractions of the page (what a person's
 * selection stores), so an agent's comment highlights the same words a person's would. Looks on `page`,
 * or on every page when it is left out; whitespace and line breaks in the quote don't need to match.
 */
export async function findQuote(item: Item, quote: string, page?: number): Promise<{ page: number; rects: Rect[] }> {
  const fileId = item.data.fileId
  if (typeof fileId !== 'string' || !fs.existsSync(filePath(fileId))) throw new Error('This PDF has no file.')
  const want = squash(quote)
  const task = getDocument({ data: new Uint8Array(fs.readFileSync(filePath(fileId))), useSystemFonts: true })
  const pdf = await task.promise
  try {
    if (page !== undefined && page > pdf.numPages) throw new Error(`This PDF has ${pdf.numPages} pages.`)
    for (const n of page !== undefined ? [page] : Array.from({ length: pdf.numPages }, (_, i) => i + 1)) {
      const p = await pdf.getPage(n)
      const view = p.getViewport({ scale: 1 })
      const content = await p.getTextContent()
      const items = (content.items as TextItem[]).filter((t) => 'str' in t)
      // The page's text with runs of whitespace as one space, and where each character came from.
      let text = ''
      const from: Array<{ item: number; at: number }> = []
      const push = (c: string, item: number, at: number) => {
        if (c === ' ' && (text === '' || text.endsWith(' '))) return
        text += c
        from.push({ item, at })
      }
      items.forEach((t, i) => {
        for (let at = 0; at < t.str.length; at++) push(/\s/.test(t.str[at]) ? ' ' : t.str[at], i, at)
        if (t.hasEOL) push(' ', i, t.str.length)
      })
      const start = text.indexOf(want)
      if (start < 0) continue
      // Per item, the first and last character of the quote in it; a box over that part of the item.
      const spans = new Map<number, [number, number]>()
      for (const { item: i, at } of from.slice(start, start + want.length)) {
        if (at >= items[i].str.length) continue
        const s = spans.get(i)
        spans.set(i, s ? [Math.min(s[0], at), Math.max(s[1], at + 1)] : [at, at + 1])
      }
      const rects: Rect[] = []
      for (const [i, [a, b]] of spans) {
        const t = items[i]
        if (!t.str.length) continue
        const tx = Util.transform(view.transform, t.transform)
        const size = Math.hypot(tx[2], tx[3])
        const ascent = size * ((content.styles as Record<string, { ascent?: number }>)[t.fontName]?.ascent || 0.8)
        const left = tx[4] + (t.width * view.scale * a) / t.str.length
        const width = (t.width * view.scale * (b - a)) / t.str.length
        rects.push({ x: left / view.width, y: (tx[5] - ascent) / view.height, w: width / view.width, h: size / view.height })
      }
      return { page: n, rects: rects.filter((r) => r.w > 0 && r.h > 0) }
    }
    throw new Error(`That quote is not ${page !== undefined ? `on page ${page}` : 'in this PDF'}. Copy it exactly from read_pdf${page !== undefined ? ', or leave page out to look on every page' : ''}.`)
  } finally {
    await task.destroy()
  }
}

export async function readPdf(item: Item, pages?: number[]) {
  const fileId = item.data.fileId
  if (typeof fileId !== 'string' || !fs.existsSync(filePath(fileId))) throw new Error('This PDF has no file.')
  return { title: item.title, ...(await readPdfBytes(new Uint8Array(fs.readFileSync(filePath(fileId))), pages)) }
}

/** A PDF's text from its bytes, page by page (read_pdf's reading, for a PDF that is a file rather than an item). */
export async function readPdfBytes(data: Uint8Array, pages?: number[]) {
  const task = getDocument({ data, useSystemFonts: true })
  const pdf = await task.promise
  try {
    const wanted = (pages?.length ? pages : Array.from({ length: pdf.numPages }, (_, i) => i + 1)).filter((n) => n >= 1 && n <= pdf.numPages)
    const out: Array<{ page: number; text: string }> = []
    let chars = 0
    for (const n of wanted) {
      if (chars > 60_000) break
      const content = await (await pdf.getPage(n)).getTextContent()
      const text = (content.items as TextItem[]).map((t) => t.str + (t.hasEOL ? '\n' : '')).join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
      chars += text.length
      out.push({ page: n, text })
    }
    const last = out.at(-1)?.page ?? 0
    const rest = wanted.filter((n) => n > last)
    return {
      pages: pdf.numPages,
      text: out,
      ...(rest.length ? { not_read: `Stopped at about 60,000 characters; read pages ${rest[0]}–${rest.at(-1)} with pages.` } : {}),
      ...(out.length && out.every((p) => !p.text) ? { note: 'No text layer: this PDF is scanned images, so there is no text to read.' } : {}),
    }
  } finally {
    await task.destroy()
  }
}
