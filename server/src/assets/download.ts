/**
 * Downloads a file an agent points at, from public addresses only: a name that resolves to this
 * machine or a private network is refused, before the request and at every redirect.
 */
import { isPublicHost } from '../render/capture.ts'

const MAX_REDIRECTS = 3

export async function downloadPublic(raw: string, maxBytes: number): Promise<{ bytes: Uint8Array; name: string; type: string }> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error(`"${raw}" is not a URL.`)
  }
  for (let hop = 0; ; hop++) {
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Only http(s) URLs.')
    if (!(await isPublicHost(url.hostname))) throw new Error(`${url.hostname} is not a public address.`)
    const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(30_000) })
    const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null
    if (next) {
      if (hop >= MAX_REDIRECTS) throw new Error(`${raw} redirects more than ${MAX_REDIRECTS} times.`)
      url = new URL(next, url)
      continue
    }
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status} from ${url}`)
    const size = Number(res.headers.get('content-length') ?? 0)
    if (size > maxBytes) throw new Error(`The file is ${Math.round(size / 1e6)} MB; the limit is ${Math.round(maxBytes / 1e6)} MB.`)
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (bytes.length > maxBytes) throw new Error(`The file is over ${Math.round(maxBytes / 1e6)} MB.`)
    return { bytes, name: decodeURIComponent(url.pathname.split('/').pop() || 'file'), type: res.headers.get('content-type') ?? '' }
  }
}
