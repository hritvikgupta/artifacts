/**
 * An agent's own drawing on a whiteboard: an SVG of plain shapes, checked against a short list of
 * tags and attributes so nothing in it can run, load or link anything, then stored as a picture of
 * the space. What is refused is named, so the agent can draw it again.
 */
import { HTTPException } from 'hono/http-exception'
import { JSDOM } from 'jsdom'

const TAGS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon'])
const ATTRS = new Set([
  'xmlns', 'viewBox', 'width', 'height', 'preserveAspectRatio',
  'd', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'points', 'transform',
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'stroke-miterlimit', 'opacity',
])
const MAX = 120_000

const bad = (message: string) => new HTTPException(400, { message })

/** The drawing checked and written out again, with its size from its viewBox. */
export function cleanSvg(svg: string) {
  const text = svg.trim()
  if (text.length > MAX) throw bad(`A drawing is at most ${MAX.toLocaleString('en-US')} characters; this one is ${text.length.toLocaleString('en-US')}. Use fewer points.`)
  if (!text.startsWith('<svg')) throw bad('svg is one whole <svg …>…</svg>, starting with <svg.')
  const doc = new JSDOM(text, { contentType: 'image/svg+xml' }).window.document
  const root = doc.documentElement
  if (root.nodeName === 'parsererror' || root.getElementsByTagName('parsererror').length) throw bad(`The svg is not well-formed XML: ${(root.textContent ?? '').trim().slice(0, 160)}. Close every tag and quote every attribute.`)
  if (root.nodeName !== 'svg') throw bad('svg is one whole <svg …>…</svg>.')
  const view = root.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number)
  if (!view || view.length !== 4 || view.some((v) => !Number.isFinite(v)) || view[2] <= 0 || view[3] <= 0) throw bad('The <svg> needs a viewBox, such as viewBox="0 0 400 300".')
  const walk = (el: Element) => {
    const tag = el.nodeName
    if (!TAGS.has(tag)) throw bad(`<${tag}> can't be in a drawing. Use only ${[...TAGS].map((t) => `<${t}>`).join(', ')}; words go in text elements beside the picture.`)
    for (const attr of [...el.attributes]) {
      if (attr.name.startsWith('xmlns:')) {
        el.removeAttribute(attr.name)
        continue
      }
      if (!ATTRS.has(attr.name)) throw bad(`The attribute ${attr.name} on <${tag}> can't be in a drawing. Use plain geometry, fill and stroke.`)
      if (/url\(|javascript:|data:|&#|expression\(/i.test(attr.value)) throw bad(`${attr.name}="${attr.value.slice(0, 60)}" can't be in a drawing: colours are names or #rrggbb, not url() or links.`)
    }
    for (const child of [...el.childNodes]) {
      if (child.nodeType === 1) walk(child as Element)
      else if (child.nodeType === 3 && child.textContent?.trim()) throw bad('A drawing holds no words; put them in text elements beside it.')
      else el.removeChild(child)
    }
  }
  walk(root)
  root.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  // Drawn at its own size wherever the picture goes.
  if (!root.getAttribute('width')) root.setAttribute('width', String(view[2]))
  if (!root.getAttribute('height')) root.setAttribute('height', String(view[3]))
  return { svg: root.outerHTML, width: view[2], height: view[3] }
}
