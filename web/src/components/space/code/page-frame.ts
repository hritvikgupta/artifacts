import { composePage, PAGE_ENTRY } from '@shared/page-compose'

/**
 * What runs first inside a working page's frame, so the space can talk to it: it reports the
 * page's JavaScript errors, lets a person pick a part of the page (to ask an agent about or comment
 * on), keeps the picked part outlined and says where it is as it moves, and pins open comments to
 * their parts. Its marks live in a shadow root on <html>, apart from the page's DOM and CSS.
 */
const BRIDGE = `(() => {
  const post = (m) => parent.postMessage(Object.assign({ folio: true }, m), '*')
  const text = (v) => String(v && v.message ? v.message : v).slice(0, 500)
  addEventListener('error', (e) => post({ type: 'error', message: text(e.message || e.error), line: e.lineno || 0 }))
  addEventListener('unhandledrejection', (e) => post({ type: 'error', message: 'Unhandled promise rejection: ' + text(e.reason) }))
  const consoleError = console.error.bind(console)
  console.error = (...args) => { post({ type: 'error', message: 'console.error: ' + args.map(text).join(' ') }); consoleError(...args) }

  const unique = (sel) => { try { return document.querySelectorAll(sel).length === 1 } catch { return false } }
  const selectorOf = (el) => {
    const parts = []
    for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      if (n.id && unique('#' + CSS.escape(n.id))) { parts.unshift('#' + CSS.escape(n.id)); return parts.join(' > ') }
      const same = [...n.parentElement.children].filter((c) => c.tagName === n.tagName)
      parts.unshift(n.tagName.toLowerCase() + (same.length > 1 ? ':nth-of-type(' + (same.indexOf(n) + 1) + ')' : ''))
    }
    return parts.length ? 'body > ' + parts.join(' > ') : 'body'
  }
  const labelOf = (el) => {
    const t = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('alt') || '').trim().replace(/\\s+/g, ' ').slice(0, 40)
    return el.tagName.toLowerCase() + (t ? ' “' + t + '”' : '')
  }

  const host = document.createElement('folio-marks')
  const root = host.attachShadow({ mode: 'closed' })
  root.innerHTML = '<style>:host{all:initial}.box{position:fixed;pointer-events:none;border:2px solid #d946ef;background:rgb(217 70 239/.08);border-radius:3px;z-index:2147483646;display:none}' +
    '.pin{position:fixed;z-index:2147483647;min-width:20px;height:20px;padding:0 5px;box-sizing:border-box;border-radius:10px 10px 10px 2px;background:#f59e0b;color:#fff;font:600 11px/20px system-ui,sans-serif;text-align:center;cursor:pointer;box-shadow:0 1px 3px rgb(0 0 0/.3)}' +
    '.pin.active{background:#d97706;outline:2px solid #fff}.ring{position:fixed;pointer-events:none;border:2px solid #f59e0b;border-radius:3px;z-index:2147483645}' +
    '.sel{position:fixed;pointer-events:none;border:2px solid #2563eb;border-radius:3px;z-index:2147483645;display:none}</style><div class="box"></div><div class="sel"></div><div class="marks"></div>'
  const box = root.querySelector('.box')
  const selBox = root.querySelector('.sel')
  const marksEl = root.querySelector('.marks')
  const attach = () => { if (!host.isConnected) document.documentElement.appendChild(host) }

  let picking = false
  let marks = []
  const place = () => {
    attach()
    marksEl.textContent = ''
    marks.forEach((m) => {
      let el = null
      try { el = document.querySelector(m.path) } catch {}
      if (!el) return
      const r = el.getBoundingClientRect()
      if (m.active) {
        const ring = document.createElement('div')
        ring.className = 'ring'
        Object.assign(ring.style, { left: r.left - 2 + 'px', top: r.top - 2 + 'px', width: r.width + 'px', height: r.height + 'px' })
        marksEl.appendChild(ring)
      }
      const pin = document.createElement('div')
      pin.className = 'pin' + (m.active ? ' active' : '')
      pin.textContent = m.n
      pin.title = 'Open comment'
      Object.assign(pin.style, { left: Math.max(2, Math.min(innerWidth - 24, r.right - 10)) + 'px', top: Math.max(2, r.top - 10) + 'px' })
      pin.addEventListener('click', (e) => { e.stopPropagation(); post({ type: 'thread', id: m.id }) })
      marksEl.appendChild(pin)
    })
  }
  addEventListener('scroll', place, true)
  addEventListener('resize', place)
  setInterval(() => marks.length && place(), 700)

  // The picked part: outlined, and where it is told to the space whenever that changes (it moves
  // with scrolling and with the page's own changes), or null once it is gone from the page.
  let selected = null
  let told = ''
  const track = () => {
    if (selected && !selected.isConnected) selected = null
    let rect = null
    if (selected) {
      const r = selected.getBoundingClientRect()
      rect = { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }
    }
    const now = JSON.stringify(rect)
    if (now !== told) {
      told = now
      post({ type: 'rect', rect })
      attach()
      if (rect) Object.assign(selBox.style, { display: 'block', left: rect.x - 2 + 'px', top: rect.y - 2 + 'px', width: rect.w + 'px', height: rect.h + 'px' })
      else selBox.style.display = 'none'
    }
    requestAnimationFrame(track)
  }
  requestAnimationFrame(track)

  const target = (e) => e.composedPath()[0] instanceof Element && !host.contains(e.composedPath()[0]) ? e.composedPath()[0] : null
  const stop = (e) => { if (picking) { e.preventDefault(); e.stopImmediatePropagation() } }
  for (const type of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'submit']) addEventListener(type, stop, true)
  addEventListener('mousemove', (e) => {
    if (!picking) return
    const el = target(e)
    if (!el) return
    const r = el.getBoundingClientRect()
    Object.assign(box.style, { display: 'block', left: r.left - 2 + 'px', top: r.top - 2 + 'px', width: r.width + 'px', height: r.height + 'px' })
  }, true)
  addEventListener('click', (e) => {
    if (!picking) return
    stop(e)
    const el = target(e)
    if (!el) return
    selected = el
    post({ type: 'picked', path: selectorOf(el), label: labelOf(el), html: el.outerHTML.slice(0, 4000) })
  }, true)
  addEventListener('keydown', (e) => {
    if (picking && e.key === 'Escape') { stop(e); post({ type: 'pick-off' }) }
    else if (selected && e.key === 'Escape') { selected = null; post({ type: 'unselected' }) }
  }, true)

  addEventListener('message', (e) => {
    const d = e.data
    if (e.source !== parent || !d || d.folio !== true) return
    if (d.type === 'pick') {
      picking = !!d.on
      attach()
      box.style.display = 'none'
      document.documentElement.style.cursor = picking ? 'crosshair' : ''
    }
    if (d.type === 'marks' && Array.isArray(d.marks)) { marks = d.marks; place() }
    if (d.type === 'select') { try { selected = d.path ? document.querySelector(d.path) : null } catch { selected = null } }
  })
  addEventListener('DOMContentLoaded', () => { attach(); post({ type: 'ready' }) })
})()`

const UPLOAD = /\/api\/uploads\/(f_[A-Za-z0-9_-]{12})/g
const uploads = new Map<string, Promise<string | null>>()

/** One of the space's images as a data URL: the frame can't load anything from Folio itself. */
function dataUrl(id: string) {
  if (!uploads.has(id)) {
    uploads.set(
      id,
      fetch(`/api/uploads/${id}`)
        .then((res) => (res.ok ? res.blob() : null))
        .then(
          (blob) =>
            blob &&
            new Promise<string>((resolve, reject) => {
              const reader = new FileReader()
              reader.onload = () => resolve(reader.result as string)
              reader.onerror = () => reject(reader.error)
              reader.readAsDataURL(blob)
            }),
        )
        .catch(() => null),
    )
  }
  return uploads.get(id)!
}

/** The page as the frame runs it: its files written into index.html, the space's images inlined, the bridge first. */
export async function framePage(files: Record<string, string>) {
  const doc = new DOMParser().parseFromString(files[PAGE_ENTRY] ?? '', 'text/html')
  const bridge = doc.createElement('script')
  bridge.textContent = BRIDGE
  doc.head.prepend(bridge)
  const html = composePage(doc, files)
  const ids = [...new Set([...html.matchAll(UPLOAD)].map((m) => m[1]))]
  const urls = new Map(await Promise.all(ids.map(async (id) => [id, await dataUrl(id)] as const)))
  return html.replace(UPLOAD, (whole, id: string) => urls.get(id) ?? whole)
}

/**
 * Where a line of the frame's document is in the page's own files: a script written in from a file
 * ("app.js line 5"). Null for a line elsewhere (index.html's own scripts sit at other lines once
 * files are written in).
 */
export function fileLine(html: string, line: number): string | null {
  for (const m of html.matchAll(/<script[^>]*\sdata-file="([^"]+)"[^>]*>/g)) {
    const from = m.index + m[0].length
    const start = html.slice(0, from).split('\n').length
    const lines = html.slice(from, html.indexOf('</script>', from)).split('\n').length
    if (line >= start && line < start + lines) return `${m[1]} line ${line - start + 1}`
  }
  return null
}

/** Messages the frame sends; anything else from it is ignored. */
export type FrameMessage =
  | { type: 'ready' }
  | { type: 'error'; message: string; line: number }
  | { type: 'picked'; path: string; label: string; html: string }
  | { type: 'pick-off' }
  | { type: 'unselected' }
  /** Where the picked part is in the frame (CSS pixels from its top-left), or null when it is gone. */
  | { type: 'rect'; rect: { x: number; y: number; w: number; h: number } | null }
  | { type: 'thread'; id: string }

export function frameMessage(data: unknown): FrameMessage | null {
  if (!data || typeof data !== 'object' || (data as { folio?: unknown }).folio !== true) return null
  const d = data as Record<string, unknown>
  const str = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : null)
  switch (d.type) {
    case 'ready':
    case 'pick-off':
    case 'unselected':
      return { type: d.type }
    case 'rect': {
      const r = d.rect as Record<string, unknown> | null
      if (r === null) return { type: 'rect', rect: null }
      const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
      const [x, y, w, h] = [n(r?.x), n(r?.y), n(r?.w), n(r?.h)]
      return x !== null && y !== null && w !== null && h !== null ? { type: 'rect', rect: { x, y, w, h } } : null
    }
    case 'error':
      return str(d.message, 600) !== null ? { type: 'error', message: d.message as string, line: typeof d.line === 'number' ? d.line : 0 } : null
    case 'picked':
      return str(d.path, 1000) && str(d.label, 200) !== null ? { type: 'picked', path: d.path as string, label: d.label as string, html: str(d.html, 4000) ?? '' } : null
    case 'thread':
      return str(d.id, 40) ? { type: 'thread', id: d.id as string } : null
    default:
      return null
  }
}
