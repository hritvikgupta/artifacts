/**
 * A whiteboard's elements are Excalidraw's own (what the page draws and people edit). Agents work in
 * a smaller vocabulary — shapes, sticky notes, text, arrows, lines, pen strokes, pictures and
 * sections — and this module turns one into the other, placing every label the way Excalidraw would
 * (text.ts measures it as the browser does).
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { FONT_FAMILY, LINE_HEIGHT, measure, PADDING, wrap } from './text.ts'

export type XElement = {
  id: string
  type: string
  x: number
  y: number
  width: number
  height: number
  angle: number
  strokeColor: string
  backgroundColor: string
  fillStyle: string
  strokeWidth: number
  strokeStyle: string
  roughness: number
  opacity: number
  groupIds: string[]
  frameId: string | null
  index: string | null
  roundness: { type: number; value?: number } | null
  seed: number
  version: number
  versionNonce: number
  isDeleted: boolean
  boundElements: Array<{ type: 'text' | 'arrow'; id: string }> | null
  updated: number
  link: string | null
  locked: boolean
  customData?: Record<string, unknown>
  // text
  text?: string
  originalText?: string
  fontSize?: number
  fontFamily?: number
  textAlign?: string
  verticalAlign?: string
  containerId?: string | null
  autoResize?: boolean
  lineHeight?: number
  // arrows, lines, pen
  points?: Array<[number, number]>
  startBinding?: { elementId: string; focus: number; gap: number } | null
  endBinding?: { elementId: string; focus: number; gap: number } | null
  startArrowhead?: string | null
  endArrowhead?: string | null
  elbowed?: boolean
  lastCommittedPoint?: null
  pressures?: number[]
  simulatePressure?: boolean
  // pictures
  fileId?: string | null
  status?: string
  scale?: [number, number]
  crop?: null
  // sections
  name?: string | null
}

export type Files = Record<string, { mimeType: string; url: string }>

/** Fills: Excalidraw's own swatches (open-color, the shade its picker offers). */
export const FILLS = {
  yellow: '#ffec99', orange: '#ffd8a8', pink: '#fcc2d7', red: '#ffc9c9', purple: '#d0bfff', blue: '#a5d8ff',
  teal: '#96f2d7', green: '#b2f2bb', grey: '#e9ecef', white: '#ffffff', none: 'transparent',
} as const
/** Ink for outlines, text, arrows and pen strokes. */
export const INKS = {
  ink: '#1e1e1e', grey: '#868e96', red: '#e03131', orange: '#e8590c', yellow: '#f08c00', green: '#2f9e44',
  teal: '#099268', blue: '#1971c2', purple: '#6741d9', pink: '#c2255c', white: '#ffffff', none: 'transparent',
} as const
export const SIZES = { small: 16, body: 20, large: 28, title: 48, huge: 72 } as const
export const SHAPES = ['rectangle', 'rounded', 'ellipse', 'diamond'] as const

export type Fill = keyof typeof FILLS
export type Ink = keyof typeof INKS
export type Size = keyof typeof SIZES

/** One element as an agent gives it. Each type uses its own fields; the tool schema says which. */
export type ElementInput = {
  id?: string
  type: 'shape' | 'note' | 'text' | 'arrow' | 'line' | 'pen' | 'image' | 'section'
  x?: number
  y?: number
  w?: number
  h?: number
  shape?: (typeof SHAPES)[number]
  text?: string
  size?: Size | number
  align?: 'left' | 'center' | 'right'
  color?: string
  stroke?: string
  dashed?: boolean
  wrap?: number
  from?: string | [number, number]
  to?: string | [number, number]
  label?: string
  heads?: 'end' | 'both' | 'none'
  points?: number[]
  width?: number
  src?: string
  svg?: string
  title?: string
  section?: string
  link?: string
  locked?: boolean
}

export type ElementChange = Partial<Omit<ElementInput, 'type'>> & { id: string; order?: 'front' | 'back' }

const bad = (message: string) => new HTTPException(400, { message })
const round = (n: number) => Math.round(n * 100) / 100
const seed = () => Math.floor(Math.random() * 2 ** 31)
const ID = /^[A-Za-z0-9_.~:@+-]{1,40}$/

export const isLabel = (el: XElement) => el.type === 'text' && !!el.containerId
const isLinear = (el: XElement) => el.type === 'arrow' || el.type === 'line' || el.type === 'freedraw'

/** A colour by name or #rrggbb; anything else is refused in words that list the names. */
function colour(value: string | undefined, names: Record<string, string>, what: string): string | undefined {
  if (value === undefined) return undefined
  if (value in names) return names[value]
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase()
  throw bad(`${what} "${value}" is not one of ${Object.keys(names).join(', ')}, or a #rrggbb colour.`)
}
const fontSize = (size: ElementInput['size']) => {
  if (size === undefined) return undefined
  if (typeof size === 'number') {
    if (size < 8 || size > 200) throw bad('A size in pixels is from 8 to 200.')
    return size
  }
  if (!(size in SIZES)) throw bad(`size is one of ${Object.keys(SIZES).join(', ')}, or a number of pixels.`)
  return SIZES[size]
}
/** A name for a size in pixels, when it is one of the named ones. */
const sizeName = (px: number) => (Object.entries(SIZES).find(([, v]) => v === px)?.[0] as Size | undefined) ?? px

function checkLink(link: string | undefined) {
  if (link === undefined || link === '') return link === '' ? null : undefined
  if (!/^https?:\/\/\S+$/i.test(link) && !/^\/s\/[\w-]+\/[\w-]+$/.test(link)) throw bad(`link "${link.slice(0, 80)}" is not a web address (https://…).`)
  return link
}

function base(type: string, id: string, props: Partial<XElement>): XElement {
  return {
    id,
    type,
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    angle: 0,
    strokeColor: INKS.ink,
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 0,
    opacity: 100,
    groupIds: [],
    frameId: null,
    index: null,
    roundness: null,
    seed: seed(),
    version: 1,
    versionNonce: seed(),
    isDeleted: false,
    boundElements: null,
    updated: Date.now(),
    link: null,
    locked: false,
    ...props,
  }
}

/** The changed element as Excalidraw counts a change: a new version, so every page takes it. */
export const bumped = (el: XElement, props: Partial<XElement> = {}): XElement => ({ ...el, ...props, version: el.version + 1, versionNonce: seed(), updated: Date.now() })

// ---- labels: text inside a shape, a note or on an arrow ----

const maxLabelWidth = (c: Pick<XElement, 'type' | 'width'>, size: number) =>
  c.type === 'arrow' ? Math.max(0.7 * c.width, size * 11) : c.type === 'ellipse' ? Math.round((c.width / 2) * Math.SQRT2) - PADDING * 2 : c.type === 'diamond' ? Math.round(c.width / 2) - PADDING * 2 : c.width - PADDING * 2
const maxLabelHeight = (c: Pick<XElement, 'type' | 'height'>) =>
  c.type === 'ellipse' ? Math.round((c.height / 2) * Math.SQRT2) - PADDING * 2 : c.type === 'diamond' ? Math.round(c.height / 2) - PADDING * 2 : c.height - PADDING * 2
/** The height a box needs for a label this tall (Excalidraw grows a box to its words). */
const neededHeight = (type: string, textHeight: number) => {
  const h = Math.ceil(textHeight)
  return type === 'ellipse' ? Math.round(((h + PADDING * 2) / Math.SQRT2) * 2) : type === 'diamond' ? 2 * (h + PADDING * 2) : h + PADDING * 2
}
function labelOrigin(c: XElement) {
  let ox = PADDING
  let oy = PADDING
  if (c.type === 'ellipse') {
    ox += (c.width / 2) * (1 - Math.SQRT2 / 2)
    oy += (c.height / 2) * (1 - Math.SQRT2 / 2)
  }
  if (c.type === 'diamond') {
    ox += c.width / 4
    oy += c.height / 4
  }
  return { x: c.x + ox, y: c.y + oy }
}

/** A label laid out in its box: wrapped to its width, the box grown to fit, placed as Excalidraw places it. */
function layOutLabel(container: XElement, label: XElement): { container: XElement; label: XElement } {
  const size = label.fontSize!
  const raw = label.originalText ?? label.text ?? ''
  if (container.type === 'arrow') {
    const text = wrap(raw, size, maxLabelWidth(container, size))
    const m = measure(text, size)
    const pts = container.points!
    // The middle of the arrow's middle segment, as Excalidraw puts an arrow's label.
    const i = Math.floor((pts.length - 1) / 2)
    const [ax, ay] = pts[i]
    const [bx, by] = pts[Math.min(i + 1, pts.length - 1)]
    const mx = container.x + (pts.length % 2 === 1 ? pts[i][0] : (ax + bx) / 2)
    const my = container.y + (pts.length % 2 === 1 ? pts[i][1] : (ay + by) / 2)
    return { container, label: { ...label, text, width: m.width, height: m.height, x: mx - m.width / 2, y: my - m.height / 2 } }
  }
  const text = wrap(raw, size, maxLabelWidth(container, size))
  const m = measure(text, size)
  let box = container
  if (m.height > maxLabelHeight(container)) box = { ...container, height: neededHeight(container.type, m.height) }
  const at = labelOrigin(box)
  const innerW = maxLabelWidth(box, size)
  const innerH = maxLabelHeight(box)
  const x = label.textAlign === 'left' ? at.x : label.textAlign === 'right' ? at.x + innerW - m.width : at.x + innerW / 2 - m.width / 2
  const y = label.verticalAlign === 'top' ? at.y : at.y + innerH / 2 - m.height / 2
  return { container: box, label: { ...label, text, width: m.width, height: m.height, x, y } }
}

function newLabel(container: XElement, text: string, size: number, align: string, valign: string, color: string): XElement {
  return base('text', `${container.id}.label`, {
    strokeColor: color,
    text,
    originalText: text,
    fontSize: size,
    fontFamily: FONT_FAMILY,
    textAlign: align,
    verticalAlign: valign,
    containerId: container.id,
    autoResize: true,
    lineHeight: LINE_HEIGHT,
    frameId: container.frameId,
  })
}

/** Free text: its box measured, wrapped to `wrap` when given. */
function layOutText(el: XElement): XElement {
  const size = el.fontSize!
  const raw = el.originalText ?? el.text ?? ''
  if (!el.autoResize) {
    const text = wrap(raw, size, el.width)
    return { ...el, text, height: measure(text, size).height }
  }
  const m = measure(raw, size)
  return { ...el, text: raw, width: m.width, height: m.height }
}

// ---- arrows ----

type Box = { x: number; y: number; width: number; height: number; type: string }
const centre = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })

/** Where a line from a box's centre towards a point leaves the box, `gap` outside it. */
function edgePoint(b: Box, toward: { x: number; y: number }, gap: number) {
  const c = centre(b)
  const dx = toward.x - c.x
  const dy = toward.y - c.y
  if (!dx && !dy) return c
  const hw = b.width / 2 + gap
  const hh = b.height / 2 + gap
  let t: number
  if (b.type === 'ellipse') t = 1 / Math.sqrt((dx * dx) / (hw * hw) + (dy * dy) / (hh * hh))
  else if (b.type === 'diamond') t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh)
  else t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity)
  return { x: c.x + dx * t, y: c.y + dy * t }
}

const GAP = 6
const BINDABLE = new Set(['rectangle', 'ellipse', 'diamond', 'text', 'image', 'frame', 'embeddable', 'iframe'])

/** An arrow's two ends, from what each is joined to (an element's edge) or a point given. */
function arrowEnds(from: XElement | [number, number], to: XElement | [number, number]) {
  const target = (e: XElement | [number, number]) => (Array.isArray(e) ? { x: e[0], y: e[1] } : centre(e))
  const a = Array.isArray(from) ? target(from) : edgePoint(from, target(to), GAP)
  const b = Array.isArray(to) ? target(to) : edgePoint(to, target(from), GAP)
  return { a, b }
}

function placeArrow(arrow: XElement, a: { x: number; y: number }, b: { x: number; y: number }): XElement {
  const points: Array<[number, number]> = [[0, 0], [round(b.x - a.x), round(b.y - a.y)]]
  return { ...arrow, x: round(a.x), y: round(a.y), points, width: Math.abs(points[1][0]), height: Math.abs(points[1][1]) }
}

const addBound = (el: XElement, kind: 'text' | 'arrow', id: string): XElement =>
  (el.boundElements ?? []).some((b) => b.id === id) ? el : { ...el, boundElements: [...(el.boundElements ?? []), { type: kind, id }] }
const dropBound = (el: XElement, ids: Set<string>): XElement => (el.boundElements?.some((b) => ids.has(b.id)) ? { ...el, boundElements: el.boundElements.filter((b) => !ids.has(b.id)) } : el)

// ---- the board being changed ----

/**
 * The elements of one board while a change is made to them: all of them by id, those written, and
 * those removed. Everything an agent asks for goes through here, so the checks see it whole.
 */
export class Draft {
  readonly els: Map<string, XElement>
  readonly files: Files
  readonly written = new Set<string>()
  readonly removed = new Set<string>()
  /** Boxes grown to fit their words: id → the height asked for. */
  readonly grown = new Map<string, number>()
  /** Elements sent to the front or the back, in the order asked. */
  readonly orders: Array<{ id: string; order: 'front' | 'back' }> = []
  private nextNumber: number

  constructor(elements: XElement[], files: Files, private agent: string | null, private checkImage: (img: { src?: string; svg?: string }) => { url: string; mimeType: string }) {
    this.els = new Map(elements.map((e) => [e.id, e]))
    this.files = { ...files }
    this.nextNumber = Math.max(0, ...elements.map((e) => Number(/^e(\d+)$/.exec(e.id)?.[1] ?? 0))) + 1
  }

  get(id: string) {
    const el = this.els.get(id)
    if (!el || el.isDeleted || isLabel(el)) throw bad(`There is no element "${id}" on this board; read_whiteboard lists their ids.`)
    return el
  }

  private put(el: XElement) {
    this.els.set(el.id, el)
    this.written.add(el.id)
    this.removed.delete(el.id)
  }

  private label(el: XElement) {
    const id = el.boundElements?.find((b) => b.type === 'text')?.id
    const label = id ? this.els.get(id) : undefined
    return label && !label.isDeleted ? label : undefined
  }

  private newId(given?: string) {
    if (given !== undefined) {
      if (!ID.test(given) || /^\.+$/.test(given)) throw bad(`id "${given}" is 1 to 40 letters, digits or _ . ~ : @ + -.`)
      if (this.els.has(given) && !this.els.get(given)!.isDeleted) throw bad(`There is already an element "${given}" on this board.`)
      return given
    }
    while (this.els.has(`e${this.nextNumber}`)) this.nextNumber++
    return `e${this.nextNumber++}`
  }

  private by(): Record<string, unknown> {
    return this.agent ? { agent: this.agent } : {}
  }

  /** The section an element goes in: the one named, or the one its middle falls in. */
  private sectionFor(el: XElement, named?: string) {
    if (named === '') return null
    if (named !== undefined) {
      const s = this.get(named)
      if (s.type !== 'frame') throw bad(`"${named}" is not a section.`)
      return s.id
    }
    if (el.type === 'frame') return null
    const c = centre(el)
    const hit = [...this.els.values()].filter((s) => s.type === 'frame' && !s.isDeleted && c.x >= s.x && c.x <= s.x + s.width && c.y >= s.y && c.y <= s.y + s.height)
    // The smallest section around it, should sections nest.
    return hit.sort((a, b) => a.width * a.height - b.width * b.height)[0]?.id ?? null
  }

  private setLabel(container: XElement, text: string | undefined, opts: { size?: number; align?: string; valign?: string; color?: string } = {}) {
    let box = container
    let label = this.label(box)
    if (text === undefined && !label) return box
    if (text === '') {
      if (label) this.remove(label.id, true)
      return this.els.get(box.id)!
    }
    if (!label) {
      label = newLabel(box, text!, opts.size ?? SIZES.body, opts.align ?? 'center', opts.valign ?? 'middle', opts.color ?? INKS.ink)
      box = addBound(box, 'text', label.id)
    } else {
      label = bumped(label, {
        ...(text !== undefined ? { text, originalText: text } : {}),
        ...(opts.size ? { fontSize: opts.size } : {}),
        ...(opts.align ? { textAlign: opts.align } : {}),
        ...(opts.color ? { strokeColor: opts.color } : {}),
      })
    }
    const asked = box.height
    const laid = layOutLabel(box, { ...label, frameId: box.frameId })
    if (laid.container.height !== asked) this.grown.set(box.id, asked)
    this.store(laid.label)
    return this.store(laid.container)
  }

  private store(el: XElement) {
    this.put(el)
    return el
  }

  /** Puts an element's label back in its place after the element moved or changed size. */
  private relabel(el: XElement) {
    const label = this.label(el)
    if (!label) return el
    const laid = layOutLabel(el, bumped(label, { frameId: el.frameId }))
    this.store(laid.label)
    return this.store(laid.container)
  }

  /** Arrows joined to an element follow it. */
  private follow(id: string) {
    for (const ref of this.els.get(id)?.boundElements ?? []) {
      if (ref.type !== 'arrow') continue
      const arrow = this.els.get(ref.id)
      if (!arrow || arrow.isDeleted) continue
      this.reroute(arrow)
    }
  }

  private reroute(arrow: XElement) {
    const start = arrow.startBinding ? this.els.get(arrow.startBinding.elementId) : undefined
    const end = arrow.endBinding ? this.els.get(arrow.endBinding.elementId) : undefined
    const pts = arrow.points!
    const first = { x: arrow.x + pts[0][0], y: arrow.y + pts[0][1] }
    const last = { x: arrow.x + pts.at(-1)![0], y: arrow.y + pts.at(-1)![1] }
    const from = start && !start.isDeleted ? start : ([first.x, first.y] as [number, number])
    const to = end && !end.isDeleted ? end : ([last.x, last.y] as [number, number])
    const { a, b } = arrowEnds(from, to)
    let next: XElement
    if (pts.length === 2) next = placeArrow(bumped(arrow), a, b)
    else {
      // A bent arrow keeps its bends; only its ends move.
      const abs = pts.map(([px, py]) => ({ x: arrow.x + px, y: arrow.y + py }))
      abs[0] = a
      abs[abs.length - 1] = b
      const points = abs.map((p) => [round(p.x - a.x), round(p.y - a.y)] as [number, number])
      const xs = points.map((p) => p[0])
      const ys = points.map((p) => p[1])
      next = bumped(arrow, { x: round(a.x), y: round(a.y), points, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) })
    }
    this.store(next)
    this.relabel(next)
  }

  // ---- adding ----

  add(input: ElementInput): string {
    const id = this.newId(input.id)
    const link = checkLink(input.link) ?? null
    const common = { link, locked: input.locked ?? false, customData: this.by() }
    const need = (...keys: Array<keyof ElementInput>) => {
      const missing = keys.filter((k) => input[k] === undefined)
      if (missing.length) throw bad(`A ${input.type} needs ${missing.join(', ')}${input.id ? ` (element "${input.id}")` : ''}.`)
    }
    const positive = (w: number, h: number) => {
      if (!(w > 0) || !(h > 0)) throw bad(`A ${input.type}'s w and h are above 0.`)
    }
    switch (input.type) {
      case 'shape':
      case 'note': {
        const note = input.type === 'note'
        need('x', 'y')
        const w = input.w ?? (note ? 200 : undefined)
        const h = input.h ?? (note ? 200 : undefined)
        if (w === undefined || h === undefined) throw bad('A shape needs w and h.')
        positive(w, h)
        const shape = note ? 'rounded' : (input.shape ?? 'rounded')
        if (!SHAPES.includes(shape)) throw bad(`shape is one of ${SHAPES.join(', ')}.`)
        const fill = colour(input.color, FILLS, 'color') ?? (note ? FILLS.yellow : FILLS.white)
        const stroke = colour(input.stroke, INKS, 'stroke') ?? (note ? 'transparent' : INKS.ink)
        const el = base(shape === 'rounded' ? 'rectangle' : shape, id, {
          ...common,
          x: input.x!, y: input.y!, width: w, height: h,
          backgroundColor: fill, strokeColor: stroke, strokeWidth: 1, strokeStyle: input.dashed ? 'dashed' : 'solid',
          roundness: shape === 'rounded' || shape === 'diamond' ? { type: 3 } : null,
          customData: { ...this.by(), ...(note ? { note: true } : {}) },
        })
        el.frameId = this.sectionFor(el, input.section)
        this.store(el)
        if (input.text) this.setLabel(el, input.text, { size: fontSize(input.size) ?? SIZES.body, align: input.align ?? 'center', valign: 'middle' })
        return id
      }
      case 'text': {
        need('x', 'y', 'text')
        if (!input.text!.trim()) throw bad('A text needs words.')
        const size = fontSize(input.size) ?? SIZES.body
        let el = base('text', id, {
          ...common,
          x: input.x!, y: input.y!,
          strokeColor: colour(input.color, INKS, 'color') ?? INKS.ink,
          text: input.text, originalText: input.text, fontSize: size, fontFamily: FONT_FAMILY,
          textAlign: input.align ?? 'left', verticalAlign: 'top', containerId: null,
          autoResize: input.wrap === undefined, width: input.wrap ?? 0, lineHeight: LINE_HEIGHT,
        })
        if (input.wrap !== undefined && !(input.wrap > 0)) throw bad('wrap is a width above 0.')
        el = layOutText(el)
        el.frameId = this.sectionFor(el, input.section)
        this.store(el)
        return id
      }
      case 'arrow': {
        need('from', 'to')
        const end = (v: string | [number, number]) => {
          if (Array.isArray(v)) return v
          const t = this.get(v)
          if (!BINDABLE.has(t.type)) throw bad(`An arrow can't end on "${v}" (a ${t.type === 'freedraw' ? 'pen stroke' : t.type}); join it to a shape, note, text, picture or section, or give a point [x, y].`)
          return t
        }
        const from = end(input.from!)
        const to = end(input.to!)
        if (!Array.isArray(from) && !Array.isArray(to) && from.id === to.id) throw bad('An arrow joins two different elements.')
        const { a, b } = arrowEnds(from, to)
        const heads = input.heads ?? 'end'
        let el = base('arrow', id, {
          ...common,
          strokeColor: colour(input.color, INKS, 'color') ?? INKS.ink,
          strokeStyle: input.dashed ? 'dashed' : 'solid',
          roundness: { type: 2 },
          startBinding: Array.isArray(from) ? null : { elementId: from.id, focus: 0, gap: GAP },
          endBinding: Array.isArray(to) ? null : { elementId: to.id, focus: 0, gap: GAP },
          startArrowhead: heads === 'both' ? 'arrow' : null,
          endArrowhead: heads === 'none' ? null : 'arrow',
          elbowed: false,
          lastCommittedPoint: null,
        })
        el = placeArrow(el, a, b)
        this.store(el)
        for (const t of [from, to]) if (!Array.isArray(t)) this.store(addBound(this.els.get(t.id)!, 'arrow', id))
        if (input.label) this.setLabel(el, input.label, { size: fontSize(input.size) ?? SIZES.small })
        return id
      }
      case 'line':
      case 'pen': {
        need('x', 'y', 'points')
        const pts = input.points!
        if (pts.length < 4 || pts.length % 2) throw bad(`A ${input.type}'s points are pairs [x0, y0, x1, y1, …], at least two points.`)
        if (pts.length > 8000) throw bad('At most 4,000 points.')
        const pairs: Array<[number, number]> = []
        for (let i = 0; i < pts.length; i += 2) pairs.push([pts[i] - pts[0], pts[i + 1] - pts[1]])
        const xs = pairs.map((p) => p[0])
        const ys = pairs.map((p) => p[1])
        const width = input.width ?? (input.type === 'pen' ? 2 : 2)
        if (width < 0.5 || width > 16) throw bad('width is from 0.5 to 16.')
        const el = base(input.type === 'pen' ? 'freedraw' : 'line', id, {
          ...common,
          x: input.x! + pts[0], y: input.y! + pts[1],
          strokeColor: colour(input.color, INKS, 'color') ?? INKS.ink,
          strokeWidth: width,
          strokeStyle: input.dashed && input.type === 'line' ? 'dashed' : 'solid',
          points: pairs,
          width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys),
          ...(input.type === 'pen' ? { pressures: [], simulatePressure: true } : { startBinding: null, endBinding: null, startArrowhead: null, endArrowhead: null, roundness: { type: 2 } }),
          lastCommittedPoint: null,
        })
        el.frameId = this.sectionFor(el, input.section)
        this.store(el)
        return id
      }
      case 'image': {
        need('x', 'y', 'w', 'h')
        positive(input.w!, input.h!)
        if ((input.src === undefined) === (input.svg === undefined)) throw bad('An image needs src (a picture of the space) or svg (your own drawing), one of them.')
        const file = this.checkImage({ src: input.src, svg: input.svg })
        const fileId = /\/api\/uploads\/(f_[A-Za-z0-9_-]+)/.exec(file.url)?.[1] ?? `f_${nanoid(12)}`
        this.files[fileId] = file
        const el = base('image', id, { ...common, x: input.x!, y: input.y!, width: input.w!, height: input.h!, strokeColor: 'transparent', fileId, status: 'saved', scale: [1, 1], crop: null })
        el.frameId = this.sectionFor(el, input.section)
        this.store(el)
        return id
      }
      case 'section': {
        need('x', 'y', 'w', 'h')
        positive(input.w!, input.h!)
        const el = base('frame', id, { ...common, x: input.x!, y: input.y!, width: input.w!, height: input.h!, name: input.title ?? null, strokeWidth: 2 })
        this.store(el)
        // What already lies inside it goes into it, labels and all.
        for (const other of [...this.els.values()]) {
          if (other.isDeleted || other.type === 'frame' || isLabel(other) || other.frameId) continue
          if (this.sectionFor(other) === id) this.relabel(this.store(bumped(other, { frameId: id })))
        }
        // Behind what it holds.
        this.orders.push({ id, order: 'back' })
        return id
      }
      default:
        throw bad(`There is no element type "${(input as { type: string }).type}". The types: shape, note, text, arrow, line, pen, image, section.`)
    }
  }

  // ---- changing ----

  change(c: ElementChange) {
    const el = this.get(c.id)
    if (el.locked && c.locked !== false) throw bad(`"${c.id}" is locked: people locked it on the board. Leave it, or give locked: false to unlock it first.`)
    let next = bumped(el)
    const moved = c.x !== undefined || c.y !== undefined
    const dx = c.x !== undefined ? c.x - el.x : 0
    const dy = c.y !== undefined ? c.y - el.y : 0
    if (c.link !== undefined) next.link = checkLink(c.link) ?? null
    if (c.locked !== undefined) next.locked = c.locked
    if (el.type === 'arrow') {
      const props: Partial<XElement> = {}
      if (c.color !== undefined) props.strokeColor = colour(c.color, INKS, 'color')
      if (c.dashed !== undefined) props.strokeStyle = c.dashed ? 'dashed' : 'solid'
      if (c.heads !== undefined) Object.assign(props, { startArrowhead: c.heads === 'both' ? 'arrow' : null, endArrowhead: c.heads === 'none' ? null : 'arrow' })
      next = { ...next, ...props }
      if (c.from !== undefined || c.to !== undefined) {
        const end = (v: string | [number, number]) => (Array.isArray(v) ? v : this.get(v))
        for (const [side, v] of [['start', c.from], ['end', c.to]] as const) {
          if (v === undefined) continue
          const old = side === 'start' ? next.startBinding : next.endBinding
          if (old) {
            const t = this.els.get(old.elementId)
            if (t) this.store(dropBound(t, new Set([el.id])))
          }
          const target = end(v)
          if (!Array.isArray(target)) {
            if (!BINDABLE.has(target.type)) throw bad(`An arrow can't end on "${target.id}".`)
            this.store(addBound(target, 'arrow', el.id))
          }
          const binding = Array.isArray(target) ? null : { elementId: target.id, focus: 0, gap: GAP }
          next = side === 'start' ? { ...next, startBinding: binding } : { ...next, endBinding: binding }
          if (Array.isArray(target)) {
            // A free end goes where it is given.
            const pts = next.points!
            const abs = pts.map(([px, py]) => [next.x + px, next.y + py] as [number, number])
            if (side === 'start') abs[0] = target
            else abs[abs.length - 1] = target
            next = { ...next, x: abs[0][0], y: abs[0][1], points: abs.map(([px, py]) => [round(px - abs[0][0]), round(py - abs[0][1])] as [number, number]) }
          }
        }
      }
      this.store(next)
      this.reroute(next)
      if (c.label !== undefined || c.size !== undefined) this.setLabel(this.els.get(el.id)!, c.label, { size: fontSize(c.size) })
      if (c.order) this.reorder(el.id, c.order)
      return
    }
    if (moved) next = { ...next, x: next.x + dx, y: next.y + dy }
    if (c.w !== undefined) next.width = c.w
    if (c.h !== undefined) next.height = c.h
    if (!(next.width > 0) || !(next.height > 0)) {
      if (el.type !== 'line' && el.type !== 'freedraw' && el.type !== 'text') throw bad('w and h are above 0.')
    }
    if (el.type === 'text') {
      if (c.text !== undefined && !c.text.trim()) throw bad('A text needs words; remove it instead.')
      next = {
        ...next,
        ...(c.text !== undefined ? { text: c.text, originalText: c.text } : {}),
        ...(c.size !== undefined ? { fontSize: fontSize(c.size) } : {}),
        ...(c.color !== undefined ? { strokeColor: colour(c.color, INKS, 'color') } : {}),
        ...(c.align !== undefined ? { textAlign: c.align } : {}),
        ...(c.wrap !== undefined ? (c.wrap > 0 ? { autoResize: false, width: c.wrap } : { autoResize: true }) : {}),
      }
      next = layOutText(next)
    } else if (el.type === 'line' || el.type === 'freedraw') {
      if (c.color !== undefined) next.strokeColor = colour(c.color, INKS, 'color')!
      if (c.width !== undefined) next.strokeWidth = c.width
      if (c.dashed !== undefined && el.type === 'line') next.strokeStyle = c.dashed ? 'dashed' : 'solid'
      if (c.points !== undefined) {
        if (c.points.length < 4 || c.points.length % 2) throw bad('points are pairs [x0, y0, x1, y1, …].')
        const pairs: Array<[number, number]> = []
        for (let i = 0; i < c.points.length; i += 2) pairs.push([c.points[i] - c.points[0], c.points[i + 1] - c.points[1]])
        const xs = pairs.map((p) => p[0])
        const ys = pairs.map((p) => p[1])
        next = { ...next, x: next.x + c.points[0], y: next.y + c.points[1], points: pairs, width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
      }
    } else if (el.type === 'image') {
      if (c.src !== undefined || c.svg !== undefined) {
        const file = this.checkImage({ src: c.src, svg: c.svg })
        const fileId = /\/api\/uploads\/(f_[A-Za-z0-9_-]+)/.exec(file.url)?.[1] ?? `f_${nanoid(12)}`
        this.files[fileId] = file
        next.fileId = fileId
      }
    } else if (el.type === 'frame') {
      if (c.title !== undefined) next.name = c.title || null
    } else {
      // A shape or a note.
      if (c.shape !== undefined) {
        if (el.customData?.note) throw bad('A note keeps its shape.')
        if (!SHAPES.includes(c.shape)) throw bad(`shape is one of ${SHAPES.join(', ')}.`)
        next.type = c.shape === 'rounded' ? 'rectangle' : c.shape
        next.roundness = c.shape === 'rounded' || c.shape === 'diamond' ? { type: 3 } : null
      }
      if (c.color !== undefined) next.backgroundColor = colour(c.color, FILLS, 'color')!
      if (c.stroke !== undefined) next.strokeColor = colour(c.stroke, INKS, 'stroke')!
      if (c.dashed !== undefined) next.strokeStyle = c.dashed ? 'dashed' : 'solid'
    }
    if (c.section !== undefined) next.frameId = this.sectionFor(next, c.section)
    else if (moved && el.type !== 'frame') next.frameId = this.sectionFor(next)
    this.store(next)
    if (el.type === 'frame' && moved) {
      // A section carries what is in it.
      for (const other of [...this.els.values()]) {
        if (other.isDeleted || other.frameId !== el.id || isLabel(other)) continue
        const shifted = this.store(bumped(other, { x: other.x + dx, y: other.y + dy }))
        this.relabel(shifted)
        this.follow(shifted.id)
      }
    }
    if (['rectangle', 'ellipse', 'diamond'].includes(next.type)) {
      if (c.text !== undefined || c.size !== undefined || c.align !== undefined) {
        this.setLabel(next, c.text, { size: fontSize(c.size), align: c.align })
      } else this.relabel(next)
    } else this.relabel(next)
    this.follow(el.id)
    if (c.order) this.reorder(el.id, c.order)
  }

  private reorder(id: string, order: 'front' | 'back') {
    this.orders.push({ id, order })
  }

  // ---- removing ----

  remove(id: string, quiet = false) {
    const el = quiet ? this.els.get(id) : this.get(id)
    if (!el) return
    if (!quiet && el.locked) throw bad(`"${id}" is locked: people locked it on the board.`)
    const gone = new Set([id])
    // Its label, and the arrows joined to it (they would point at nothing).
    for (const ref of el.boundElements ?? []) {
      const other = this.els.get(ref.id)
      if (!other) continue
      if (ref.type === 'text') gone.add(ref.id)
      if (ref.type === 'arrow' && !quiet) {
        gone.add(ref.id)
        const lab = other.boundElements?.find((b) => b.type === 'text')
        if (lab) gone.add(lab.id)
      }
    }
    for (const g of gone) {
      this.els.delete(g)
      this.written.delete(g)
      this.removed.add(g)
    }
    for (const other of [...this.els.values()]) {
      let next = other
      if (other.boundElements?.some((b) => gone.has(b.id))) next = dropBound(next, gone)
      if (other.startBinding && gone.has(other.startBinding.elementId)) next = { ...next, startBinding: null }
      if (other.endBinding && gone.has(other.endBinding.elementId)) next = { ...next, endBinding: null }
      if (other.frameId && gone.has(other.frameId)) next = { ...next, frameId: null }
      if (next !== other) this.store(bumped(next))
    }
  }
}

// ---- reading, in the agent's words ----

export type ElementOut = Record<string, unknown>

const nameOf = (hex: string, names: Record<string, string>) => Object.entries(names).find(([, v]) => v === hex)?.[0] ?? hex
const n = (v: number) => Math.round(v)

/** People's freehand strokes can hold hundreds of points; an agent gets at most 40 of them. */
function fewPoints(points: Array<[number, number]>, x: number, y: number) {
  const step = Math.max(1, Math.ceil(points.length / 40))
  const pick = points.filter((_, i) => i % step === 0 || i === points.length - 1)
  return pick.flatMap(([px, py]) => [n(x + px), n(y + py)])
}

/** The board's elements as an agent reads them, back to front. Labels are part of what they label. */
export function forAgent(elements: XElement[], files: Files): ElementOut[] {
  const byId = new Map(elements.map((e) => [e.id, e]))
  const labelOf = (el: XElement) => {
    const id = el.boundElements?.find((b) => b.type === 'text')?.id
    const t = id ? byId.get(id) : undefined
    return t && !t.isDeleted ? t : undefined
  }
  return elements
    .filter((el) => !el.isDeleted && !isLabel(el))
    .map((el): ElementOut => {
      const who = typeof el.customData?.agent === 'string' ? { by: `agent: ${el.customData.agent}` } : { by: 'person' }
      const extra = {
        ...(el.frameId ? { section: el.frameId } : {}),
        ...(el.link ? { link: el.link } : {}),
        ...(el.locked ? { locked: true } : {}),
        ...(el.angle ? { angle: Math.round((el.angle * 180) / Math.PI) } : {}),
        ...(el.groupIds.length ? { groups: el.groupIds } : {}),
        ...who,
      }
      const label = labelOf(el)
      const words = label ? { text: label.originalText ?? label.text, ...(label.fontSize !== SIZES.body ? { size: sizeName(label.fontSize!) } : {}) } : {}
      switch (el.type) {
        case 'rectangle':
        case 'ellipse':
        case 'diamond': {
          const note = !!el.customData?.note
          const shape = el.type === 'rectangle' ? (el.roundness ? 'rounded' : 'rectangle') : el.type
          return {
            id: el.id, type: note ? 'note' : 'shape', ...(note ? {} : { shape }),
            x: n(el.x), y: n(el.y), w: n(el.width), h: n(el.height),
            color: nameOf(el.backgroundColor, FILLS), ...(note || el.strokeColor === INKS.ink ? {} : { stroke: nameOf(el.strokeColor, INKS) }),
            ...(el.strokeStyle !== 'solid' ? { dashed: true } : {}),
            ...words, ...extra,
          }
        }
        case 'text':
          return {
            id: el.id, type: 'text', x: n(el.x), y: n(el.y), w: n(el.width), h: n(el.height), text: el.originalText ?? el.text,
            ...(el.fontSize !== SIZES.body ? { size: sizeName(el.fontSize!) } : {}),
            ...(el.strokeColor !== INKS.ink ? { color: nameOf(el.strokeColor, INKS) } : {}),
            ...(el.textAlign !== 'left' ? { align: el.textAlign } : {}),
            ...(!el.autoResize ? { wrap: n(el.width) } : {}),
            ...extra,
          }
        case 'arrow': {
          const pts = el.points ?? [[0, 0]]
          const first = [n(el.x + pts[0][0]), n(el.y + pts[0][1])]
          const last = [n(el.x + pts.at(-1)![0]), n(el.y + pts.at(-1)![1])]
          const heads = el.startArrowhead && el.endArrowhead ? 'both' : el.endArrowhead || el.startArrowhead ? 'end' : 'none'
          return {
            id: el.id, type: 'arrow',
            from: el.startBinding?.elementId ?? first, to: el.endBinding?.elementId ?? last,
            ...(label ? { label: label.originalText ?? label.text } : {}),
            ...(heads !== 'end' ? { heads } : {}),
            ...(el.startArrowhead && !el.endArrowhead ? { reversed: true } : {}),
            ...(el.strokeStyle !== 'solid' ? { dashed: true } : {}),
            ...(el.strokeColor !== INKS.ink ? { color: nameOf(el.strokeColor, INKS) } : {}),
            ...(pts.length > 2 ? { bends: pts.length - 2 } : {}),
            ...(el.elbowed ? { elbow: true } : {}),
            ...extra,
          }
        }
        case 'line':
        case 'freedraw':
          return {
            id: el.id, type: el.type === 'freedraw' ? 'pen' : 'line',
            x: n(el.x), y: n(el.y), w: n(el.width), h: n(el.height),
            points: fewPoints(el.points ?? [], 0, 0),
            ...((el.points?.length ?? 0) > 40 ? { point_count: el.points!.length } : {}),
            ...(el.strokeColor !== INKS.ink ? { color: nameOf(el.strokeColor, INKS) } : {}),
            ...(el.strokeWidth !== 2 ? { width: el.strokeWidth } : {}),
            ...(el.strokeStyle !== 'solid' ? { dashed: true } : {}),
            ...extra,
          }
        case 'image':
          return { id: el.id, type: 'image', x: n(el.x), y: n(el.y), w: n(el.width), h: n(el.height), src: (el.fileId && files[el.fileId]?.url) || null, ...extra }
        case 'frame':
          return { id: el.id, type: 'section', x: n(el.x), y: n(el.y), w: n(el.width), h: n(el.height), title: el.name ?? '', ...extra }
        default:
          return { id: el.id, type: el.type, x: n(el.x), y: n(el.y), w: n(el.width), h: n(el.height), ...extra }
      }
    })
}

/** What an element is called in a check or a comment: its words, else its kind. */
export function elementName(el: XElement, all: Map<string, XElement>) {
  const labelId = el.boundElements?.find((b) => b.type === 'text')?.id
  const words = el.type === 'text' ? el.originalText : labelId ? all.get(labelId)?.originalText : el.type === 'frame' ? el.name : undefined
  if (words?.trim()) {
    const one = words.replace(/\s+/g, ' ').trim()
    return one.length > 48 ? `${one.slice(0, 48)}…` : one
  }
  const kinds: Record<string, string> = { rectangle: 'box', ellipse: 'ellipse', diamond: 'diamond', arrow: 'arrow', line: 'line', freedraw: 'drawing', image: 'picture', frame: 'section', text: 'text' }
  return el.customData?.note ? 'note' : (kinds[el.type] ?? el.type)
}

export { isLinear }
