/**
 * The picture a page offers for previews of itself (og:image, then twitter:image, then image_src), which
 * is what Folio shows for an option given a url and no image. Public addresses only, checked before the
 * request and at every redirect; a page that does not answer in a few seconds, or has no such picture,
 * gives none.
 */
import { isPublicHost } from '../render/capture.ts'

const MAX_REDIRECTS = 3
const MAX_HTML = 1_500_000
const TIMEOUT = 6_000

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'))?.slice(2).find((x) => x !== undefined)
const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')

/** The preview picture named in a page's head, as an absolute http(s) address. */
export function previewImageIn(html: string, pageUrl: string): string | undefined {
  const head = html.slice(0, html.search(/<\/head>/i) > 0 ? html.search(/<\/head>/i) : 200_000)
  const metas = head.match(/<meta\b[^>]*>/gi) ?? []
  const links = head.match(/<link\b[^>]*>/gi) ?? []
  const meta = (key: string) => metas.find((m) => (attr(m, 'property') ?? attr(m, 'name'))?.toLowerCase() === key)
  const found = [meta('og:image:secure_url'), meta('og:image'), meta('og:image:url'), meta('twitter:image'), meta('twitter:image:src')].map((m) => m && attr(m, 'content')).find(Boolean)
    ?? links.map((l) => (attr(l, 'rel')?.toLowerCase() === 'image_src' ? attr(l, 'href') : undefined)).find(Boolean)
  if (!found) return undefined
  try {
    const abs = new URL(decode(found.trim()), pageUrl)
    return abs.protocol === 'https:' || abs.protocol === 'http:' ? abs.toString() : undefined
  } catch {
    return undefined
  }
}

/** Fetches a public page and returns its preview picture, or undefined (never throws). */
export async function pagePreviewImage(raw: string): Promise<string | undefined> {
  try {
    let url = new URL(raw)
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if ((url.protocol !== 'https:' && url.protocol !== 'http:') || !(await isPublicHost(url.hostname))) return undefined
      const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT), headers: { accept: 'text/html,application/xhtml+xml', 'user-agent': 'Mozilla/5.0 (compatible; FolioPreview/1.0)' } })
      const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null
      if (next) {
        url = new URL(next, url)
        continue
      }
      if (!res.ok || !(res.headers.get('content-type') ?? '').includes('html') || !res.body) return undefined
      // Only the start of the page: the head, where the preview picture is named.
      const reader = res.body.getReader()
      const chunks: Uint8Array[] = []
      let size = 0
      while (size < MAX_HTML) {
        const { done, value } = await reader.read()
        if (done) break
        chunks.push(value)
        size += value.length
        if (new TextDecoder().decode(value).match(/<\/head>/i)) break
      }
      await reader.cancel().catch(() => {})
      return previewImageIn(new TextDecoder().decode(Buffer.concat(chunks)), url.toString())
    }
    return undefined
  } catch {
    return undefined
  }
}
