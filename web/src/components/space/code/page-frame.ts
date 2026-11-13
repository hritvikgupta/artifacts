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
  // A document (a report) is picked from with a plain click, as text is selected in a document; a working page
  // only in picking mode, so its own buttons and links work.
  let clickPicks = false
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
  const ACTIVE = 'a[href], button, input, select, textarea, label, summary, [role="button"], [onclick], [contenteditable=""], [contenteditable="true"]'
  addEventListener('click', (e) => {
    if (!picking && !clickPicks) return
    const el = target(e)
    if (!picking) {
      // In a document a click picks the part under it; a link, a button or a field does its own work, and a
      // click that ends a selection of text leaves the text selected.
      if (!el || el.closest(ACTIVE) || String(getSelection() || '').trim()) return
      if (el === document.body || el === document.documentElement || el.matches('main')) { if (selected) { selected = null; post({ type: 'unselected' }) } return }
      selected = el
      post({ type: 'picked', path: selectorOf(el), label: labelOf(el), html: el.outerHTML.slice(0, 4000) })
      return
    }
    stop(e)
    if (!el) return
    selected = el
    post({ type: 'picked', path: selectorOf(el), label: labelOf(el), html: el.outerHTML.slice(0, 4000) })
  }, true)
  addEventListener('keydown', (e) => {
    if (picking && e.key === 'Escape') { stop(e); post({ type: 'pick-off' }) }
    else if (selected && e.key === 'Escape') { selected = null; post({ type: 'unselected' }) }
  }, true)

  // ---- what changed between one version of the page and the next ----
  const SKIP = { SCRIPT: 1, STYLE: 1, LINK: 1, TEMPLATE: 1, NOSCRIPT: 1, 'FOLIO-MARKS': 1 }
  const hashOf = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) } return (h >>> 0).toString(36) }
  const elements = () => (document.body ? [...document.body.querySelectorAll('*')].filter((el) => !SKIP[el.tagName]).slice(0, 5000) : [])
  // A fingerprint of every element: its markup, so the same element in the next version is known again.
  const prints = () => { const m = new Map(); for (const el of elements()) m.set(el, hashOf(el.outerHTML)); return m }
  const scrolled = () => elements().filter((el) => el.scrollTop || el.scrollLeft).slice(0, 20).map((el) => ({ path: selectorOf(el), top: el.scrollTop, left: el.scrollLeft }))
  const shown = (el) => { const r = el.getBoundingClientRect(); const st = getComputedStyle(el); return r.width > 4 && r.height > 4 && st.visibility !== 'hidden' && st.display !== 'none' && Number(st.opacity) > 0 }
  const inView = (el) => { const r = el.getBoundingClientRect(); return r.bottom > 4 && r.top < innerHeight - 4 && r.right > 4 && r.left < innerWidth - 4 }
  // The colour behind an element: the nearest background that is not see-through.
  const behind = (el) => {
    for (let n = el.parentElement; n; n = n.parentElement) {
      const c = getComputedStyle(n).backgroundColor
      if (c && c !== 'transparent' && !/,\\s*0\\)$/.test(c) && !/\\/\\s*0\\)$/.test(c)) return c
    }
    return 'rgb(255, 255, 255)'
  }
  const KIND = { H1: 'Heading', H2: 'Heading', H3: 'Heading', H4: 'Heading', H5: 'Heading', H6: 'Heading', P: 'Text', SPAN: 'Text', LI: 'Item', IMG: 'Picture', SVG: 'Graphic', svg: 'Graphic', CANVAS: 'Chart', BUTTON: 'Button', A: 'Link', INPUT: 'Field', TEXTAREA: 'Field', SELECT: 'Field', TABLE: 'Table', TR: 'Row', NAV: 'Navigation', HEADER: 'Header', FOOTER: 'Footer', FORM: 'Form', UL: 'List', OL: 'List', FIGURE: 'Figure', BLOCKQUOTE: 'Quote' }
  const nameOf = (el) => {
    const kind = KIND[el.tagName]
    if (kind) return kind
    const head = el.querySelector && el.querySelector('h1,h2,h3,h4')
    const t = head && head.textContent ? head.textContent.trim().replace(/\\s+/g, ' ').slice(0, 28) : ''
    return t || (el.tagName === 'SECTION' ? 'Section' : 'Block')
  }
  /**
   * The elements that are new or changed since the page whose fingerprints are in \`before\`, as small as they
   * can be told apart: an element that was there before is left alone; one that holds some of what was there is
   * looked into; a new one is taken whole, unless it is large (a screen, a section), then its parts are taken.
   */
  const changedParts = (before) => {
    const fp = prints()
    const was = (el) => before.has(fp.get(el))
    const kids = (el) => [...el.children].filter((c) => !SKIP[c.tagName] && shown(c))
    const keepsOld = (el) => { for (const c of el.querySelectorAll('*')) if (!SKIP[c.tagName] && was(c)) return true; return false }
    const out = []
    const walk = (el) => {
      if (was(el)) return 0
      const ks = kids(el)
      const r = el.getBoundingClientRect()
      const large = r.height > innerHeight * 0.4 || r.width * r.height > innerWidth * innerHeight * 0.25
      // A row or grid of things (cards, tiles, list items that hold more than words) is built thing by thing.
      const group = ks.filter((k) => k.children.length > 0).length >= 2
      if (ks.length && (large || group || keepsOld(el))) {
        let n = 0
        for (const k of ks) n += walk(k)
        if (n) return n
        // Nothing inside it is new: the change is the element's own (its words, its look).
        if (large) return 0
      }
      if (!shown(el)) return 0
      out.push(el)
      return 1
    }
    for (const k of kids(document.body)) walk(k)
    return out.slice(0, 200)
  }
  // What an agent's change added is kept out of sight until it is built, a screenful at a time, top to bottom.
  let waiting = []
  let waitTimer = 0
  const waitStyle = () => {
    if (document.getElementById('folio-wait')) return
    const st = document.createElement('style')
    st.id = 'folio-wait'
    st.textContent = '[data-folio-wait]{visibility:hidden !important}'
    document.head.appendChild(st)
  }
  const reveal = (els) => { for (const el of els) el.removeAttribute('data-folio-wait'); waiting = waiting.filter((el) => !els.includes(el)) }
  // Nothing stays hidden if the space stops asking (the tab went to the background, the build was dropped).
  const waitGuard = () => { clearTimeout(waitTimer); waitTimer = setTimeout(() => reveal([...waiting]), 20000) }
  const hold = (els) => { waitStyle(); waiting = els; els.forEach((el, i) => el.setAttribute('data-folio-wait', String(i))); waitGuard() }
  const partOf = (el) => {
    const r = el.getBoundingClientRect()
    const x = Math.max(0, r.left), y = Math.max(0, r.top)
    return { id: Number(el.getAttribute('data-folio-wait')), x: Math.round(x), y: Math.round(y), w: Math.round(Math.min(innerWidth, r.right) - x), h: Math.round(Math.min(innerHeight, r.bottom) - y), label: nameOf(el), bg: behind(el), radius: getComputedStyle(el).borderRadius.slice(0, 40) }
  }
  const sized = (el) => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 }
  // The next parts to build: the page moves to the first one still waiting, and says which of them are on screen.
  const batch = () => {
    waiting = waiting.filter((el) => el.isConnected && sized(el))
    if (!waiting.length) { clearTimeout(waitTimer); return post({ type: 'batch', parts: [], left: 0 }) }
    waitGuard()
    const first = waiting[0].getBoundingClientRect()
    const fits = first.top >= 0 && first.top < innerHeight * 0.6
    const say = () => {
      const now = waiting.filter(inView).slice(0, 14)
      const list = now.length ? now : [waiting[0]]
      post({ type: 'batch', parts: list.map(partOf), left: waiting.length - list.length })
    }
    if (fits) return say()
    const top = Math.max(0, scrollY + first.top - 72)
    try { scrollTo({ top, behavior: 'smooth' }) } catch { scrollTo(0, top) }
    setTimeout(say, 520)
  }

  addEventListener('message', (e) => {
    const d = e.data
    if (e.source !== parent || !d || d.folio !== true) return
    if (d.type === 'pick') {
      picking = !!d.on
      clickPicks = !!d.click
      attach()
      box.style.display = 'none'
      document.documentElement.style.cursor = picking ? 'crosshair' : ''
    }
    if (d.type === 'marks' && Array.isArray(d.marks)) { marks = d.marks; place() }
    if (d.type === 'select') { try { selected = d.path ? document.querySelector(d.path) : null } catch { selected = null } }
    // What the page holds now, for its next version to be compared with (see "adopt").
    if (d.type === 'outline') post({ type: 'outline', prints: [...new Set(prints().values())], x: scrollX, y: scrollY, inner: scrolled(), hash: location.hash })
    // This page takes over from the one before it: it goes to the same place (the same screen and scroll), and says
    // which of its elements are new or changed against that page's fingerprints, for the space to show an agent
    // building exactly those.
    if (d.type === 'adopt') {
      try { if (typeof d.hash === 'string' && d.hash && d.hash !== location.hash) location.hash = d.hash } catch {}
      setTimeout(() => {
        try {
          scrollTo(Number(d.x) || 0, Number(d.y) || 0)
          for (const sc of Array.isArray(d.inner) ? d.inner : []) { const el = document.querySelector(sc.path); if (el) { el.scrollTop = sc.top; el.scrollLeft = sc.left } }
        } catch {}
        let n = 0
        try { if (Array.isArray(d.before)) { const els = changedParts(new Set(d.before)); if (els.length) hold(els); n = els.length } } catch {}
        post({ type: 'parts', count: n })
      }, 260)
    }
    if (d.type === 'batch') { try { batch() } catch { reveal([...waiting]); post({ type: 'batch', parts: [], left: 0 }) } }
    if (d.type === 'reveal') {
      if (d.all) reveal([...waiting])
      else if (Array.isArray(d.ids)) reveal(waiting.filter((el) => d.ids.includes(Number(el.getAttribute('data-folio-wait')))))
    }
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
/** `prelude`: a script that runs before everything else in the page (a report's data: window.ARTIFACTS = …). */
export async function framePage(files: Record<string, string>, prelude?: string) {
  const doc = new DOMParser().parseFromString(files[PAGE_ENTRY] ?? '', 'text/html')
  const bridge = doc.createElement('script')
  bridge.textContent = BRIDGE
  doc.head.prepend(bridge)
  if (prelude) {
    const data = doc.createElement('script')
    data.setAttribute('data-artifacts', 'data')
    data.textContent = prelude
    doc.head.prepend(data)
  }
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

/** An element an agent's change added or changed: where it is in the frame, what it is called, and what is behind it. */
export type FramePart = { id: number; x: number; y: number; w: number; h: number; label: string; bg: string; radius: string }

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
  /** How many elements an agent's change added or changed; they wait out of sight until built. */
  | { type: 'parts'; count: number }
  /** The waiting parts now on screen (the page has moved to them), and how many wait further down. */
  | { type: 'batch'; parts: FramePart[]; left: number }
  /** What the page holds (a fingerprint of each element) and where it is: handed to the page that replaces it. */
  | { type: 'outline'; prints: string[]; x: number; y: number; inner: Array<{ path: string; top: number; left: number }>; hash: string }

export function frameMessage(data: unknown): FrameMessage | null {
  if (!data || typeof data !== 'object' || (data as { folio?: unknown }).folio !== true) return null
  const d = data as Record<string, unknown>
  const str = (v: unknown, max: number) => (typeof v === 'string' && v.length <= max ? v : null)
  switch (d.type) {
    case 'parts':
      return typeof d.count === 'number' && Number.isFinite(d.count) && d.count >= 0 ? { type: 'parts', count: Math.floor(d.count) } : null
    case 'batch': {
      if (!Array.isArray(d.parts) || d.parts.length > 14) return null
      const color = (v: unknown) => {
        const c = str(v, 80)
        return c && /^(rgba?|hsla?|oklch|oklab|lab|lch|color)\([\w\s.,%/+-]+\)$/.test(c) ? c : 'rgb(255, 255, 255)'
      }
      const parts: FramePart[] = []
      for (const p of d.parts as Array<Record<string, unknown>>) {
        const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
        const [id, x, y, w, h, label] = [n(p?.id), n(p?.x), n(p?.y), n(p?.w), n(p?.h), str(p?.label, 40)]
        if (id === null || x === null || y === null || w === null || h === null || label === null) return null
        const radius = str(p?.radius, 40)
        parts.push({ id, x, y, w, h, label, bg: color(p?.bg), radius: radius && /^[\d.\s%a-z/]*$/i.test(radius) ? radius : '0' })
      }
      return { type: 'batch', parts, left: typeof d.left === 'number' && Number.isFinite(d.left) ? Math.max(0, Math.floor(d.left)) : 0 }
    }
    case 'outline': {
      if (!Array.isArray(d.prints) || d.prints.length > 5000 || !d.prints.every((v) => typeof v === 'string' && v.length <= 12)) return null
      const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)
      const inner = (Array.isArray(d.inner) ? d.inner : []).slice(0, 20).flatMap((v) => {
        const o = v as Record<string, unknown>
        return str(o?.path, 1000) ? [{ path: o.path as string, top: n(o.top), left: n(o.left) }] : []
      })
      return { type: 'outline', prints: d.prints as string[], x: n(d.x), y: n(d.y), inner, hash: str(d.hash, 300) ?? '' }
    }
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

/** The script that gives a report's page its data: `window.ARTIFACTS`. "<" is written as \u003c so the data can't end the script. */
export const reportDataScript = (payload: unknown) => `window.ARTIFACTS = ${JSON.stringify(payload).replace(/</g, '\\u003c')};`
