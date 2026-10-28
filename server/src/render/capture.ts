/**
 * Looks at a public web page the way a designer studies a reference: screenshots from the top plus
 * the facts that make its look — fonts and sizes, the colors that cover the most area, buttons,
 * content width. Only public addresses: names that resolve to this machine or a private network
 * are refused, for the page and for everything it loads.
 */
import dns from 'node:dns/promises'
import net from 'node:net'
import { slices, withPage } from './browser.ts'

const PRIVATE_V4 = [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['127.0.0.0', 8], ['169.254.0.0', 16], ['0.0.0.0', 8], ['100.64.0.0', 10]] as const

function v4ToInt(ip: string) {
  return ip.split('.').reduce((n, part) => (n << 8) + Number(part), 0) >>> 0
}

export function isPrivateAddress(ip: string) {
  if (net.isIPv4(ip)) {
    const n = v4ToInt(ip)
    return PRIVATE_V4.some(([base, bits]) => (n >>> (32 - bits)) === (v4ToInt(base) >>> (32 - bits)))
  }
  const v6 = ip.toLowerCase()
  if (v6.startsWith('::ffff:')) return isPrivateAddress(v6.slice(7))
  return v6 === '::1' || v6 === '::' || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe80')
}

const verdicts = new Map<string, Promise<boolean>>()
/** Whether a host name is public: every address it resolves to is outside private ranges. */
export function isPublicHost(host: string) {
  if (!verdicts.has(host)) {
    verdicts.set(host, (async () => {
      if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return false
      if (net.isIP(host)) return !isPrivateAddress(host)
      try {
        const all = await dns.lookup(host, { all: true })
        return all.length > 0 && all.every((a) => !isPrivateAddress(a.address))
      } catch {
        return false
      }
    })())
  }
  return verdicts.get(host)!
}

type Facts = {
  title: string
  description: string | null
  page_background: string
  fonts: Record<string, { family: string; size: string; weight: string; line_height: string }>
  colors_by_area: Array<{ color: string; share: string }>
  text_colors: Array<{ color: string; count: number }>
  buttons: Array<{ text: string; background: string; color: string; radius: string; padding: string }>
  content_width: number
  page_height: number
}

export async function capturePage(rawUrl: string, opts: { width?: number; slices?: number } = {}) {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    throw new Error(`"${rawUrl}" is not a URL.`)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Only http(s) pages.')
  if (!(await isPublicHost(url.hostname))) throw new Error(`${url.hostname} is not a public address.`)
  const width = Math.min(Math.max(opts.width ?? 1440, 320), 1920)
  const height = width <= 480 ? 844 : 900
  return withPage({ width, height }, async (page) => {
    await page.route('**/*', async (route) => {
      const u = new URL(route.request().url())
      if (u.protocol === 'data:' || u.protocol === 'blob:') return route.continue()
      if ((u.protocol === 'http:' || u.protocol === 'https:') && (await isPublicHost(u.hostname))) return route.continue()
      return route.abort()
    })
    const res = await page.goto(url.toString(), { waitUntil: 'load', timeout: 30000 })
    if (!res || res.status() >= 400) throw new Error(`${url} answered ${res ? `HTTP ${res.status()}` : 'nothing'}.`)
    await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {})
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    // Plain function body (no inner named functions), so it runs as written in the page.
    const facts = (await page.evaluate(`(() => {
      const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
      const font = (sel) => { const el = [...document.querySelectorAll(sel)].find(visible); if (!el) return undefined; const s = getComputedStyle(el); return { family: s.fontFamily, size: s.fontSize, weight: s.fontWeight, line_height: s.lineHeight } }
      const fonts = {}
      for (const [k, sel] of [['h1', 'h1'], ['h2', 'h2'], ['h3', 'h3'], ['body', 'p'], ['button', 'button, a[class*=btn], a[class*=button]'], ['nav', 'nav a']]) { const f = font(sel); if (f) fonts[k] = f }
      const area = new Map()
      const total = Math.max(1, document.documentElement.scrollWidth * document.documentElement.scrollHeight)
      for (const el of [document.body, ...document.body.querySelectorAll('*')]) {
        if (!visible(el)) continue
        const bg = getComputedStyle(el).backgroundColor
        if (!bg || bg === 'rgba(0, 0, 0, 0)' || bg === 'transparent') continue
        const r = el.getBoundingClientRect()
        area.set(bg, (area.get(bg) || 0) + r.width * r.height)
      }
      const colors_by_area = [...area.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([color, a]) => ({ color, share: Math.min(100, Math.round(a / total * 100)) + '%' }))
      const text = new Map()
      for (const el of document.body.querySelectorAll('h1, h2, h3, p, a, li, span, button')) { if (!visible(el) || !el.textContent.trim()) continue; const c = getComputedStyle(el).color; text.set(c, (text.get(c) || 0) + 1) }
      const text_colors = [...text.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([color, count]) => ({ color, count }))
      const buttons = [...document.querySelectorAll('button, a[class*=btn], a[class*=button], [role=button]')].filter(visible).slice(0, 5).map((el) => { const s = getComputedStyle(el); return { text: el.textContent.trim().slice(0, 40), background: s.backgroundColor, color: s.color, radius: s.borderRadius, padding: s.padding } })
      let content_width = 0
      for (const el of document.body.querySelectorAll('*')) { if (!visible(el) || !el.textContent.trim()) continue; const r = el.getBoundingClientRect(); if (r.width < window.innerWidth - 2 && r.width > content_width && getComputedStyle(el).display !== 'inline') content_width = Math.round(r.width) }
      const clear = (c) => !c || c === 'rgba(0, 0, 0, 0)' || c === 'transparent'
      const bodyBg = getComputedStyle(document.body).backgroundColor, htmlBg = getComputedStyle(document.documentElement).backgroundColor
      const page_background = !clear(bodyBg) ? bodyBg : !clear(htmlBg) ? htmlBg : 'rgb(255, 255, 255) (browser default)'
      return { title: document.title, description: document.querySelector('meta[name=description]')?.getAttribute('content') ?? null, page_background, fonts, colors_by_area, text_colors, buttons, content_width, page_height: document.documentElement.scrollHeight }
    })()`)) as Facts
    const shots = await slices(page, width, Math.min(facts.page_height, 6000), { slice: width <= 480 ? 900 : 1080, max: Math.min(Math.max(opts.slices ?? 2, 1), 5) })
    return { url: page.url(), width, ...facts, images: shots.images, more_below: shots.more }
  })
}
