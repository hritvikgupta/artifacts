/**
 * Turns a design file as stored into what people and the renderer see: the design system's CSS
 * variables and fonts, components expanded from their main files, Lucide icons drawn. Works on any
 * DOM Document (the browser's, or JSDOM's on the server). Everything it adds is marked, so the
 * editor strips it again before saving: a stored file keeps only what its author wrote.
 */
import Mustache from 'mustache'

export const INJECT = 'data-folio-inject'
export const INDEX = 'canvas.json'
export const TOKENS = 'tokens.json'
export const COMPONENTS_DIR = 'components/'

export type Viewport = { w: number; h: number; theme?: string }
export type Board = { x: number; y: number; w: number; h: number; title?: string; kind?: 'screen' | 'page'; theme?: string; viewports?: Viewport[] }
export type CanvasIndex = { v: 1; title: string; boards: Record<string, Board>; order: string[] }

export type ComposeContext = {
  tokensCss: string
  fontHref: string | null
  /** Component name → the HTML of its main file (components/<name>.html). */
  components: Record<string, string>
  /** Lucide icon name → SVG markup. */
  icons: Record<string, string>
}

export type ComposeNote = { level: 'error' | 'warning'; message: string; selector?: string }
export type PropDef = { type?: 'text' | 'color' | 'image' | 'link' | 'number' | 'boolean' | 'list'; default?: unknown; label?: string }
type ComponentDef = { template: string; styles: string; props: Record<string, PropDef>; holes: string[] }

/** Gap between a page's frames on the canvas (its main width, then each extra viewport). */
export const VIEWPORT_GAP = 40
const MAX_DEPTH = 6
const RESERVED_ATTRS = new Set(['name', 'style', 'class', 'id'])
const BASE_CSS =
  'x-component{display:contents}' +
  'x-icon{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;vertical-align:middle;line-height:0}' +
  'x-icon>svg{display:block}'

export const componentPath = (name: string) => `${COMPONENTS_DIR}${name}.html`
export const componentName = (path: string) => (path.startsWith(COMPONENTS_DIR) ? path.slice(COMPONENTS_DIR.length).replace(/\.html$/, '') : null)
/** Width a board takes on the canvas: its frame plus every extra viewport frame. */
export const boardSpan = (b: Board) => b.w + (b.viewports ?? []).reduce((s, v) => s + VIEWPORT_GAP + v.w, 0)

/** A CSS selector that picks exactly this element in the stored file (from <body>, by child position). */
export function selectorOf(el: Element): string {
  const steps: string[] = []
  for (let n: Element | null = el; n && n.tagName !== 'BODY' && n.parentElement; n = n.parentElement) {
    steps.unshift(`${n.tagName.toLowerCase()}:nth-child(${[...n.parentElement.children].indexOf(n) + 1})`)
  }
  return ['body', ...steps].join(' > ')
}

const defs = new WeakMap<ComposeContext, Map<string, ComponentDef | null>>()

/** Reads a component's main file: its root element (the template), head styles and declared props. */
export function readComponent(html: string, parse: (html: string) => Document): ComponentDef | null {
  const doc = parse(html)
  const root = doc.body.firstElementChild
  if (!root) return null
  let props: Record<string, PropDef> = {}
  const raw = root.getAttribute('data-props')
  if (raw) {
    try {
      props = JSON.parse(raw) as Record<string, PropDef>
    } catch {
      props = {}
    }
  }
  const clone = root.cloneNode(true) as Element
  clone.removeAttribute('data-props')
  const template = clone.outerHTML
  const holes = new Set<string>()
  const walk = (tokens: unknown[]) => {
    for (const t of tokens as Array<[string, string, number, number, unknown[]?]>) {
      if (t[0] === 'name' || t[0] === '&' || t[0] === '#' || t[0] === '^') holes.add(t[1].split('.')[0])
      if (Array.isArray(t[4]) && t[0] !== '#') walk(t[4])
    }
  }
  try {
    walk(Mustache.parse(template))
  } catch {
    // An unbalanced section shows up when the component is rendered.
  }
  const styles = [...doc.head.querySelectorAll('style')].map((s) => s.textContent ?? '').join('\n')
  return { template, styles, props, holes: [...holes] }
}

function componentDef(ctx: ComposeContext, name: string, parse: (html: string) => Document) {
  let cache = defs.get(ctx)
  if (!cache) defs.set(ctx, (cache = new Map()))
  if (!cache.has(name)) cache.set(name, ctx.components[name] === undefined ? null : readComponent(ctx.components[name], parse))
  return cache.get(name) ?? null
}

/** The values an instance renders with: declared defaults, then its attributes (JSON for lists). */
export function instanceValues(host: Element, def: ComponentDef) {
  const values: Record<string, unknown> = {}
  for (const [k, p] of Object.entries(def.props)) if (p.default !== undefined) values[k] = p.default
  for (const a of [...host.attributes]) {
    if (RESERVED_ATTRS.has(a.name) || a.name.startsWith('data-')) continue
    const v = a.value.trim()
    if ((v.startsWith('[') || v.startsWith('{')) && v.length > 1) {
      try {
        values[a.name] = JSON.parse(v)
        continue
      } catch {
        // Not JSON: keep it as text.
      }
    }
    values[a.name] = def.props[a.name]?.type === 'boolean' ? v !== 'false' : a.value
  }
  return values
}

function placeholder(doc: Document, text: string, neutral = false) {
  const box = doc.createElement(neutral ? 'span' : 'div')
  box.setAttribute('style', neutral
    ? 'display:inline-grid;place-items:center;width:1em;height:1em;border:1px dashed currentColor;border-radius:3px;font:500 10px/1 system-ui,sans-serif;opacity:.6'
    : 'display:flex;align-items:center;justify-content:center;min-height:40px;padding:8px 12px;border:2px dashed #dc2626;color:#b91c1c;font:500 13px/1.3 system-ui,sans-serif;background:#fef2f2')
  box.textContent = text
  return box
}

function expandIcons(scope: ParentNode, doc: Document, ctx: ComposeContext, notes: ComposeNote[]) {
  for (const host of [...scope.querySelectorAll('x-icon')]) {
    const name = host.getAttribute('name') ?? ''
    const svg = ctx.icons[name]
    host.replaceChildren()
    if (name.includes('{{')) {
      // A component's main file: the icon is a prop, filled in by each instance.
      host.appendChild(placeholder(doc, '◇', true))
      continue
    }
    if (!svg) {
      notes.push({ level: 'error', message: `Unknown icon "${name}". Use find_icons for Lucide names.`, selector: selectorOf(host) })
      host.appendChild(placeholder(doc, '?'))
      continue
    }
    const t = doc.createElement('template')
    t.innerHTML = svg
    const el = t.content.firstElementChild
    if (!el) continue
    const size = host.getAttribute('size') ?? '24'
    el.setAttribute('width', size)
    el.setAttribute('height', size)
    const stroke = host.getAttribute('stroke-width')
    if (stroke) el.setAttribute('stroke-width', stroke)
    const label = host.getAttribute('label')
    if (label) {
      el.setAttribute('role', 'img')
      el.setAttribute('aria-label', label)
    } else el.setAttribute('aria-hidden', 'true')
    host.appendChild(el)
  }
}

/** Instances directly inside `owner` (null: at the top of the document), not those inside other instances. */
function directHosts(scope: Element, owner: Element | null) {
  return [...scope.querySelectorAll('x-component')].filter((h) => (h.parentElement?.closest('x-component') ?? null) === owner)
}

function expandHost(
  host: Element, doc: Document, ctx: ComposeContext, parse: (html: string) => Document,
  notes: ComposeNote[], stack: string[], styles: Map<string, string>,
) {
  const name = host.getAttribute('name') ?? ''
  const where = stack.length ? `inside ${stack.join(' → ')}` : undefined
  const at = where ? undefined : selectorOf(host)
  host.replaceChildren()
  if (stack.includes(name) || stack.length >= MAX_DEPTH) {
    notes.push({ level: 'error', message: `Component "${name}" includes itself (${[...stack, name].join(' → ')}).`, selector: at })
    host.appendChild(placeholder(doc, `Component loop: ${name}`))
    return
  }
  const def = componentDef(ctx, name, parse)
  if (!def) {
    notes.push({ level: 'error', message: `No component "${name}"${where ? ` (${where})` : ''}. Add ${componentPath(name)} or fix the name.`, selector: at })
    host.appendChild(placeholder(doc, `Missing component “${name}”`))
    return
  }
  const values = instanceValues(host, def)
  const missing = def.holes.filter((h) => values[h] === undefined)
  if (missing.length) notes.push({ level: 'warning', message: `${name}: no value or default for ${missing.map((m) => `"${m}"`).join(', ')}${where ? ` (${where})` : ''}.`, selector: at })
  let html: string
  try {
    html = Mustache.render(def.template, values)
  } catch (err) {
    notes.push({ level: 'error', message: `Component "${name}" does not render: ${(err as Error).message}`, selector: at })
    host.appendChild(placeholder(doc, `Broken component “${name}”`))
    return
  }
  const t = doc.createElement('template')
  t.innerHTML = html
  const root = t.content.firstElementChild
  if (!root) return
  const ownStyle = host.getAttribute('style')
  if (ownStyle) root.setAttribute('style', [root.getAttribute('style'), ownStyle].filter(Boolean).join('; '))
  for (const c of host.classList) root.classList.add(c)
  host.appendChild(root)
  if (def.styles.trim()) styles.set(name, def.styles)
  const inner = root.matches('x-component') ? [root] : directHosts(root, host)
  for (const child of inner) expandHost(child, doc, ctx, parse, notes, [...stack, name], styles)
}

/**
 * Brings a document up to date with the design: injects the system's CSS and fonts at the top of
 * <head> (the file's own styles still win), expands every component instance and icon. Safe to run
 * again on a live document whenever tokens, components or icons change.
 */
export function compose(doc: Document, ctx: ComposeContext, parse: (html: string) => Document, theme?: string | null, flatten = false): ComposeNote[] {
  const notes: ComposeNote[] = []
  doc.querySelectorAll(`[${INJECT}]`).forEach((n) => n.remove())
  const styles = new Map<string, string>()
  for (const host of directHosts(doc.body, null)) expandHost(host, doc, ctx, parse, notes, [], styles)
  expandIcons(doc.body, doc, ctx, notes)
  const head = doc.head
  const add: Node[] = []
  const style = (key: string, css: string) => {
    const s = doc.createElement('style')
    s.setAttribute(INJECT, key)
    s.textContent = css
    add.push(s)
  }
  if (ctx.fontHref) {
    const link = doc.createElement('link')
    link.setAttribute(INJECT, 'fonts')
    link.setAttribute('rel', 'stylesheet')
    link.setAttribute('href', ctx.fontHref)
    add.push(link)
  }
  style('base', BASE_CSS)
  if (ctx.tokensCss) style('tokens', ctx.tokensCss)
  for (const [name, css] of styles) style(`component:${name}`, css)
  const charset = head.querySelector('meta[charset]')
  if (charset) charset.after(...add)
  else head.prepend(...add)
  if (theme) doc.documentElement.setAttribute('data-folio-theme', theme)
  else doc.documentElement.removeAttribute('data-folio-theme')
  if (flatten) flattenInstances(doc)
  return notes
}

/**
 * Replaces every instance with what it renders, for pages that are read rather than edited (renders,
 * exports): a <ul> then directly holds a component's <li>, as the HTML means. Each root keeps where
 * its instance sits in the stored file (data-folio-host), so problems found in it point back there.
 */
function flattenInstances(doc: Document) {
  for (const host of [...doc.body.querySelectorAll('x-component')].reverse()) {
    const root = host.firstElementChild
    if (!root || host.children.length !== 1) continue
    root.setAttribute('data-folio-instance', host.getAttribute('name') ?? '')
    if (!host.parentElement?.closest('x-component')) root.setAttribute('data-folio-host', selectorOf(host))
    host.replaceWith(root)
  }
}

/** The stored form of a live document: everything compose and the editor added is taken out. */
export function strip(doc: Document): string {
  const root = doc.documentElement.cloneNode(true) as HTMLElement
  root.querySelectorAll(`[${INJECT}], [data-folio-editor]`).forEach((n) => n.remove())
  root.querySelectorAll('x-component, x-icon').forEach((n) => n.replaceChildren())
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) if (a.name.startsWith('data-folio-') || a.name === 'contenteditable') el.removeAttribute(a.name)
  }
  return `<!doctype html>\n${root.outerHTML}\n`
}
