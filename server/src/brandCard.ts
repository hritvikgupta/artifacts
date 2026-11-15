/**
 * The picture a link preview shows (Slack, LinkedIn, X, iMessage) for a published page whose brand
 * has none of its own: 1200 × 630, in the brand's colour, logo and heading font, with the item's
 * title, what kind of item it is, and the brand's tagline and website. Drawn by the shared Chromium
 * and kept on disk until the brand or the title changes.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { uploadPath } from './assets/images.ts'
import { type Brand, brandFile } from './brands.ts'
import { DATA_DIR } from './db.ts'
import { fontHref } from './design/fonts.ts'
import { withPage } from './render/browser.ts'
import type { ItemType } from './spaces.ts'

export const KIND_LABEL: Record<ItemType, string> = {
  sheet: 'Spreadsheet', doc: 'Document', pdf: 'PDF', slides: 'Slides', design: 'Design', map: 'Map', compare: 'Comparison',
  dashboard: 'Dashboard', form: 'Form', diagram: 'Diagram', timeline: 'Timeline', code: 'Code', page: 'Page', database: 'Database', catalog: 'Product catalog', kanban: 'Kanban', poll: 'Poll', calendar: 'Calendar', media: 'Media', scene: '3D scene', weather: 'Weather map', stock: 'Stock chart', invoice: 'Invoice', wiki: 'Wiki', report: 'Report', whiteboard: 'Whiteboard', workflow: 'Workflow',
}

const CARDS = path.join(DATA_DIR, 'cards')

/** Black or white, whichever reads better on `hex` (WCAG relative luminance). */
function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? '#ffffff' : '#0a0a0a'
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!)

/** A brand picture as a data address, so the page needs nothing from Folio to draw it. */
function dataUrl(fileId: string | null) {
  const f = fileId ? brandFile(fileId) : undefined
  if (!f || !fs.existsSync(uploadPath(f.id))) return null
  return `data:${f.mime};base64,${fs.readFileSync(uploadPath(f.id)).toString('base64')}`
}

function cardHtml(input: { brand: Brand | null; title: string; type: ItemType; site: string }) {
  const { brand } = input
  const bg = brand?.color ?? '#111827'
  const ink = inkOn(bg)
  const logo = dataUrl(ink === '#ffffff' ? (brand?.logo_dark ?? brand?.logo ?? null) : (brand?.logo ?? null))
  const fonts = fontHref([brand?.heading_font, brand?.body_font].filter((f): f is string => !!f))
  const heading = brand?.heading_font || brand?.body_font || 'Inter'
  const body = brand?.body_font || 'Inter'
  const host = brand?.website ? new URL(brand.website).host.replace(/^www\./, '') : ''
  return `<!doctype html><html><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=block">
${fonts ? `<link rel="stylesheet" href="${esc(fonts)}">` : ''}
<style>
  * { box-sizing: border-box; margin: 0 }
  body { width: 1200px; height: 630px; overflow: hidden; background: ${bg}; color: ${ink}; font-family: '${esc(body)}', Inter, sans-serif }
  .card { position: relative; height: 100%; padding: 72px 80px; display: flex; flex-direction: column }
  .card::after { content: ''; position: absolute; inset: auto 0 0 0; height: 12px; background: ${brand?.accent || ink}; opacity: ${brand?.accent ? 1 : 0.18} }
  .logo { height: 56px; max-width: 420px; object-fit: contain; object-position: left }
  .name { font-family: '${esc(heading)}', Inter, sans-serif; font-size: 40px; font-weight: 600; letter-spacing: -0.01em }
  .kind { margin-top: auto; font-size: 22px; font-weight: 500; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.72 }
  h1 { margin-top: 14px; font-family: '${esc(heading)}', Inter, sans-serif; font-size: 68px; line-height: 1.06; font-weight: 600; letter-spacing: -0.02em;
       display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden }
  .foot { margin-top: 28px; display: flex; gap: 24px; align-items: baseline; font-size: 26px; opacity: 0.82 }
  .foot .tag { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis }
</style></head><body><div class="card">
  ${logo ? `<img class="logo" src="${logo}" alt="">` : `<div class="name">${esc(input.site)}</div>`}
  <div class="kind">${esc(KIND_LABEL[input.type])}</div>
  <h1>${esc(input.title)}</h1>
  <div class="foot"><span class="tag">${esc(brand?.tagline ?? '')}</span>${host ? `<span>${esc(host)}</span>` : ''}</div>
</div></body></html>`
}

/** The card as PNG, drawn once for each brand version and title. */
export async function shareCard(input: { brand: Brand | null; title: string; type: ItemType; site: string }): Promise<Buffer> {
  const key = crypto
    .createHash('sha256')
    .update(JSON.stringify([input.brand?.id, input.brand?.updated_at, input.title, input.type, input.site]))
    .digest('hex')
    .slice(0, 32)
  const file = path.join(CARDS, `${key}.png`)
  if (fs.existsSync(file)) return fs.readFileSync(file)
  const png = await withPage({ width: 1200, height: 630 }, async (page) => {
    await page.setContent(cardHtml(input), { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    return page.screenshot({ type: 'png' })
  })
  fs.mkdirSync(CARDS, { recursive: true })
  fs.writeFileSync(file, png)
  return png
}
