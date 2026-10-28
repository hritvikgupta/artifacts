import { compose, type ComposeContext } from '@shared/design-compose'
import { elementText } from '@shared/element-text'

export const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html')

export const EDITOR_CSS =
  '[data-folio-hover]{outline:1px dashed #60a5fa!important;outline-offset:-1px}' +
  '[data-folio-sel]{outline:2px solid #2563eb!important;outline-offset:-2px}' +
  '[contenteditable]{outline:2px solid #f59e0b!important;cursor:text}'

/** Elements are addressed by their child-index path from <body> (the same in the stored file and the live page). */
export function pathOf(el: Element, body: HTMLElement) {
  const steps: number[] = []
  for (let n: Element = el; n !== body && n.parentElement; n = n.parentElement) steps.unshift([...n.parentElement.children].indexOf(n))
  return steps.join('/')
}

export function elementAt(doc: Document, path: string): HTMLElement | null {
  let n: Element | null = doc.body
  for (const i of path.split('/').filter(Boolean)) n = n?.children[Number(i)] ?? null
  return n === doc.body ? null : (n as HTMLElement | null)
}

/** What a click means: inside a component instance, the (outermost) instance; inside an icon, the icon. */
export function pickTarget(el: Element): Element {
  let host: Element | null = null
  for (let n = el.closest('x-component'); n; n = n.parentElement?.closest('x-component') ?? null) host = n
  return host ?? el.closest('x-icon') ?? el
}

/** The box to outline: an instance has no box of its own (display: contents), its rendered root does. */
export const boxOf = (el: Element) => (el.tagName === 'X-COMPONENT' ? (el.firstElementChild ?? el) : el)

export function labelOf(el: Element) {
  if (el.tagName === 'X-COMPONENT') return `◇ ${el.getAttribute('name')}`
  if (el.tagName === 'X-ICON') return `icon ${el.getAttribute('name')}`
  const classes = [...el.classList].map((c) => `.${c}`).join('')
  const text = elementText(el).slice(0, 40)
  return `${el.tagName.toLowerCase()}${classes}${text ? ` “${text}”` : ''}`
}

/** A stored file as the canvas shows it: the design system, components and icons written in. */
export function composedSource(html: string, ctx: ComposeContext, theme?: string | null) {
  const doc = parse(html)
  compose(doc, ctx, parse, theme)
  return `<!doctype html>\n${doc.documentElement.outerHTML}`
}

/** Where the page's content ends: the bottom of the lowest visible element. */
export function contentHeight(doc: Document) {
  let bottom = 0
  for (const el of doc.body.querySelectorAll('*')) {
    const view = doc.defaultView
    if (!view || el.tagName === 'X-COMPONENT') continue
    const s = view.getComputedStyle(el)
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height || s.display === 'none' || s.visibility === 'hidden' || s.position === 'fixed') continue
    bottom = Math.max(bottom, r.bottom + view.scrollY)
  }
  return Math.ceil(bottom)
}

/** A copy of a live element as stored: instances and icons emptied, editor marks removed. */
export function storedCopy(el: Element) {
  const clone = el.cloneNode(true) as Element
  clone.querySelectorAll('x-component, x-icon').forEach((n) => n.replaceChildren())
  for (const n of [clone, ...clone.querySelectorAll('*')]) {
    for (const a of [...n.attributes]) if (a.name.startsWith('data-folio-') || a.name === 'contenteditable') n.removeAttribute(a.name)
  }
  return clone
}
