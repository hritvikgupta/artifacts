import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'
import { BLUE } from './theme'

/** One dot of a figure, on a grid of 32 × 24: solid, or a ring. */
type P = { x: number; y: number; ring: boolean }

/** A figure drawn on the grid with a few strokes. */
function figure(draw: (d: Draw) => void): P[] {
  const pts = new Map<string, P>()
  const put = (x: number, y: number, ring = false) => pts.set(`${x},${y}`, { x, y, ring })
  const d: Draw = {
    dot: put,
    line: (x0, x1, y, ring) => {
      for (let x = x0; x <= x1; x++) put(x, y, ring)
    },
    col: (x, y0, y1, ring) => {
      for (let y = y0; y <= y1; y++) put(x, y, ring)
    },
    rect: (x0, y0, x1, y1, ring) => {
      d.line(x0, x1, y0, ring)
      d.line(x0, x1, y1, ring)
      d.col(x0, y0 + 1, y1 - 1, ring)
      d.col(x1, y0 + 1, y1 - 1, ring)
    },
    block: (x0, y0, x1, y1, ring) => {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(x, y, ring?.(x, y) ?? false)
    },
  }
  draw(d)
  return [...pts.values()]
}
type Draw = {
  dot: (x: number, y: number, ring?: boolean) => void
  line: (x0: number, x1: number, y: number, ring?: boolean) => void
  col: (x: number, y0: number, y1: number, ring?: boolean) => void
  rect: (x0: number, y0: number, x1: number, y1: number, ring?: boolean) => void
  block: (x0: number, y0: number, x1: number, y1: number, ring?: (x: number, y: number) => boolean) => void
}

/** What agents make in Folio, each a figure the dots assemble into. */
const SHAPES = {
  bars: figure((d) => {
    d.col(1, 0, 22)
    d.line(1, 31, 22)
    const bars: Array<[number, number]> = [[4, 12], [9, 6], [14, 9], [19, 3], [24, 14], [28, 8]]
    bars.forEach(([x0, top], i) => d.block(x0, top, x0 + 2, 21, i % 2 ? () => true : undefined))
  }),
  line: figure((d) => {
    d.col(1, 0, 22)
    d.line(1, 31, 22)
    for (const y of [4, 10, 16]) for (let x = 3; x <= 31; x += 2) d.dot(x, y, true)
    const pts: Array<[number, number]> = [[3, 19], [8, 14], [13, 16], [18, 9], [23, 11], [29, 3]]
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1]
      const [x1, y1] = pts[i]
      for (let x = x0; x <= x1; x++) d.dot(x, Math.round(y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)))
    }
    for (const [x, y] of pts) d.block(x - 1, y - 1, x, y)
  }),
  donut: figure((d) => {
    for (let y = 0; y <= 23; y++)
      for (let x = 0; x <= 23; x++) {
        const r = Math.hypot(x - 11.5, y - 11.5)
        if (r < 6.5 || r > 11.6) continue
        const angle = (Math.atan2(y - 11.5, x - 11.5) * 180) / Math.PI + 180
        d.dot(x + 4, y, angle > 250)
      }
  }),
  sheet: figure((d) => {
    d.rect(0, 0, 31, 21)
    d.block(1, 1, 30, 3, (x) => x % 8 !== 0)
    for (const y of [7, 11, 15]) d.line(1, 30, y, true)
    for (const x of [8, 16, 24]) d.col(x, 4, 20, true)
    d.block(17, 8, 23, 10)
    for (const y of [5, 9, 13, 17, 19]) for (const x0 of [2, 10]) d.line(x0, x0 + 4, y, true)
  }),
  doc: figure((d) => {
    d.line(7, 20, 0)
    for (let i = 1; i <= 4; i++) d.dot(20 + i, i)
    d.col(20, 1, 4, true)
    d.line(21, 24, 4, true)
    d.col(7, 1, 23)
    d.col(24, 5, 23)
    d.line(8, 23, 23)
    d.line(10, 17, 3)
    for (const [y, x1] of [[7, 21], [9, 20], [11, 22], [13, 19], [15, 21], [17, 16], [19, 20]]) d.line(10, x1, y, true)
  }),
  slide: figure((d) => {
    d.rect(0, 1, 31, 20)
    d.block(3, 4, 17, 5)
    for (const [y, x1] of [[9, 17], [12, 19], [15, 14]]) {
      d.dot(4, y)
      d.line(6, x1, y, true)
    }
    d.block(22, 12, 23, 17)
    d.block(25, 9, 26, 17)
    d.block(28, 14, 29, 17)
  }),
  map: figure((d) => {
    d.rect(0, 0, 31, 23, true)
    d.line(1, 30, 8, true)
    d.line(1, 30, 17, true)
    d.col(9, 1, 22, true)
    d.col(25, 1, 22, true)
    for (let i = 0; i <= 13; i++) d.dot(1 + i, 22 - Math.round(i * 1.5), true)
    // The pin: a round head with a hole, and its point.
    for (let y = 2; y <= 10; y++)
      for (let x = 15; x <= 23; x++) {
        const r = Math.hypot(x - 19, y - 6)
        if (r <= 4.2 && r > 1.5) d.dot(x, y)
      }
    d.line(17, 21, 11)
    d.line(18, 20, 12)
    d.dot(19, 13)
    d.dot(19, 14)
    d.block(6, 13, 7, 14)
  }),
  design: figure((d) => {
    d.rect(0, 2, 21, 18)
    d.line(1, 20, 4, true)
    d.block(3, 7, 12, 8)
    d.line(3, 15, 11, true)
    d.line(3, 13, 13, true)
    d.block(3, 15, 7, 16)
    d.rect(24, 4, 31, 21)
    d.line(25, 30, 6, true)
    d.block(26, 9, 29, 10)
    d.line(26, 29, 13, true)
    d.line(26, 28, 15, true)
    d.block(26, 18, 28, 19)
  }),
  docs: figure((d) => {
    for (const y0 of [0, 8, 16]) {
      d.rect(0, y0, 31, y0 + 5)
      d.block(1, y0 + 1, 5, y0 + 4, (x, y) => (x + y) % 3 === 0)
      d.line(8, 18, y0 + 2, true)
      d.dot(27, y0 + 2, true)
      d.line(8, 24, y0 + 3)
    }
  }),
}
type ShapeName = keyof typeof SHAPES
const NAMES = Object.keys(SHAPES) as ShapeName[]

const PITCH = 6
const COLS = 32
const ROWS = 24
const IN = 1.3
const HOLD = 2.4
const MORPH = 1.5
const OUT = 1.1
/** Room around a figure for its frame of rings: padding, then two rings deep. */
const RING_STEP = 10
const FRAME = 10 + 2 * RING_STEP

/** A particle travelling from one figure to the next; `a`/`b` are absent when it appears or goes. */
type Particle = { a?: P; b?: P; jx: number; jy: number }

/** Pairs the dots of two figures top to bottom, so each travels a short way; the rest appear or go. */
function pair(from: P[], to: P[]): Particle[] {
  const order = (p: P) => p.y * COLS + p.x
  const a = [...from].sort((p, q) => order(p) - order(q))
  const b = [...to].sort((p, q) => order(p) - order(q))
  return Array.from({ length: Math.max(a.length, b.length) }, (_, i) => ({
    a: a[i],
    b: b[i],
    jx: (Math.random() - 0.5) * 26,
    jy: (Math.random() - 0.5) * 26,
  }))
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]

type Box = { x0: number; y0: number; x1: number; y1: number }
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1

/** One figure's life: it waits, appears somewhere free, holds, changes once, holds, goes, and starts again elsewhere. */
type Slot = {
  /** The half of the hero it keeps to, so both sides always have figures. */
  side: 'left' | 'right'
  phase: 'wait' | 'in' | 'hold' | 'morph' | 'rest' | 'out'
  start: number
  end: number
  x: number
  y: number
  s: number
  box: Box | null
  shapes: [ShapeName, ShapeName]
  steps: { in: Particle[]; morph: Particle[]; out: Particle[] }
  rings: Path2D | null
}

/**
 * Dot figures of what agents make in Folio (charts, plots, sheets, documents, slides, maps, designs)
 * appearing at random free places in the hero, in pairs, one on each side: each assembles from scattered dots inside a faint frame
 * of rings, holds, re-forms as another, then dissolves and turns up somewhere else. They keep clear of
 * the hero's words and demo (marked data-hero-copy and data-hero-demo) and of each other; the rest of
 * the hero stays white. Still for people who ask for less motion.
 */
export function DotMorph({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let w = 0
    let h = 0
    let dpr = 1
    let frame = 0
    let visible = false
    let keepOut: Box[] = []
    const born = performance.now()
    const now = () => (performance.now() - born) / 1000
    let slots: Slot[] = []

    function measure() {
      const box = canvas!.getBoundingClientRect()
      keepOut = [...canvas!.parentElement!.querySelectorAll('[data-hero-copy], [data-hero-demo]')].map((el) => {
        const r = el.getBoundingClientRect()
        return { x0: r.left - box.left - 24, y0: r.top - box.top - 20, x1: r.right - box.left + 24, y1: r.bottom - box.top + 20 }
      })
    }

    /** A free place for a figure, or null: inside the hero, clear of the words, the demo and the other figures. */
    function place(slot: Slot): boolean {
      const taken = slots.filter((o) => o !== slot && o.box).map((o) => o.box!)
      for (let tries = 0; tries < 80; tries++) {
        // Smaller as the tries go on, so a tight hero still finds room.
        const s = Math.max(0.42, 0.5 + Math.random() * 0.25 - tries * 0.004)
        const fw = COLS * PITCH * s + 2 * FRAME
        const fh = ROWS * PITCH * s + 2 * FRAME
        const half = w / 2
        const bx = slot.side === 'left' ? 8 + Math.random() * (half - fw - 16) : half + 8 + Math.random() * (half - fw - 16)
        const by = 8 + Math.random() * (h - fh - 16)
        if (bx < 0 || by < 0) return false
        const box = { x0: bx, y0: by, x1: bx + fw, y1: by + fh }
        if ([...keepOut, ...taken].some((k) => overlaps(box, k))) continue
        const others = slots.filter((o) => o !== slot && o.box).map((o) => o.shapes[1])
        const a = pick(NAMES.filter((n) => !others.includes(n)))
        const b = pick(NAMES.filter((n) => n !== a && !others.includes(n)))
        Object.assign(slot, {
          x: bx + FRAME,
          y: by + FRAME,
          s,
          box,
          shapes: [a, b],
          steps: { in: pair([], SHAPES[a]), morph: pair(SHAPES[a], SHAPES[b]), out: pair(SHAPES[b], []) },
          rings: rings(box),
        })
        return true
      }
      return false
    }

    /** Two rings deep around the figure, inside its box. */
    function rings(box: Box) {
      const path = new Path2D()
      const cols = Math.floor((box.x1 - box.x0 - 6) / RING_STEP)
      const rows = Math.floor((box.y1 - box.y0 - 6) / RING_STEP)
      const ox = box.x0 + (box.x1 - box.x0 - cols * RING_STEP) / 2
      const oy = box.y0 + (box.y1 - box.y0 - rows * RING_STEP) / 2
      for (let j = 0; j <= rows; j++)
        for (let i = 0; i <= cols; i++) {
          if (i > 1 && i < cols - 1 && j > 1 && j < rows - 1) continue
          path.moveTo(ox + i * RING_STEP + 2.6, oy + j * RING_STEP)
          path.arc(ox + i * RING_STEP, oy + j * RING_STEP, 2.6, 0, Math.PI * 2)
        }
      return path
    }

    const DURATION = { in: IN, hold: HOLD, morph: MORPH, rest: HOLD, out: OUT }
    const NEXT = { in: 'hold', hold: 'morph', morph: 'rest', rest: 'out' } as const
    function advance(slot: Slot, t: number) {
      while (t >= slot.end) {
        if (slot.phase === 'wait') {
          if (place(slot)) Object.assign(slot, { phase: 'in', start: slot.end, end: slot.end + IN })
          else Object.assign(slot, { start: slot.end, end: slot.end + 0.5 })
        } else if (slot.phase === 'out') {
          Object.assign(slot, { phase: 'wait', box: null, rings: null, start: slot.end, end: slot.end + 0.4 + Math.random() * 0.4 })
        } else {
          const phase = NEXT[slot.phase]
          Object.assign(slot, { phase, start: slot.end, end: slot.end + DURATION[phase] })
        }
      }
    }

    function drawSlot(slot: Slot, t: number) {
      if (slot.phase === 'wait' || !slot.box) return
      const k = Math.min(1, (t - slot.start) / (slot.end - slot.start))
      const [parts, progress, show] =
        slot.phase === 'in' ? [slot.steps.in, k, k]
        : slot.phase === 'hold' ? [slot.steps.morph, 0, 1]
        : slot.phase === 'morph' ? [slot.steps.morph, k, 1]
        : slot.phase === 'rest' ? [slot.steps.out, 0, 1]
        : [slot.steps.out, k, 1 - k]
      ctx!.globalAlpha = show
      ctx!.lineWidth = 1
      ctx!.strokeStyle = '#d6e0fc'
      ctx!.stroke(slot.rings!)
      const s = slot.s
      const at = (p: P) => [slot.x + p.x * PITCH * s, slot.y + p.y * PITCH * s] as const
      for (const p of parts) {
        // Each dot sets off a little after the ones above it, and swings out on its way.
        const stagger = ((p.b ?? p.a)!.y / ROWS) * 0.35
        const e = ease(Math.min(1, Math.max(0, (progress - stagger) / 0.65)))
        let x: number
        let y: number
        let alpha = 1
        let ring: boolean
        if (p.a && p.b) {
          const [ax, ay] = at(p.a)
          const [bx, by] = at(p.b)
          const swing = Math.sin(Math.PI * e)
          x = ax + (bx - ax) * e + p.jx * swing * s
          y = ay + (by - ay) * e + p.jy * swing * s
          ring = e < 0.5 ? p.a.ring : p.b.ring
        } else if (p.b) {
          const [bx, by] = at(p.b)
          x = bx + p.jx * (1 - e) * 2 * s
          y = by + p.jy * (1 - e) * 2 * s
          alpha = e
          ring = p.b.ring
        } else {
          const [ax, ay] = at(p.a!)
          x = ax + p.jx * e * 2 * s
          y = ay + p.jy * e * 2 * s
          alpha = 1 - e
          ring = p.a!.ring
        }
        if (alpha <= 0.02) continue
        ctx!.globalAlpha = alpha
        ctx!.beginPath()
        if (ring) {
          ctx!.strokeStyle = BLUE
          ctx!.arc(x, y, 1.9 * s + 0.3, 0, Math.PI * 2)
          ctx!.stroke()
        } else {
          ctx!.fillStyle = BLUE
          ctx!.arc(x, y, 2.1 * s + 0.3, 0, Math.PI * 2)
          ctx!.fill()
        }
      }
      ctx!.globalAlpha = 1
    }

    function draw() {
      if (!ctx || !w || !h) return
      const t = now()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      for (const slot of slots) {
        if (!still) advance(slot, t)
        drawSlot(slot, t)
      }
    }

    function reset() {
      // Figures come in pairs, one on each side, so both sides animate together. Two pairs, half a cycle
      // apart, so a side is never empty while one figure leaves; where there is no room, one waits.
      const pairs = 2
      const t = now()
      slots = Array.from({ length: pairs * 2 }, (_, i) => ({
        side: i % 2 ? 'right' : 'left',
        phase: 'wait',
        start: t,
        end: t + 0.2 + Math.floor(i / 2) * 4.5 + (i % 2) * 0.25,
        x: 0,
        y: 0,
        s: 0,
        box: null,
        shapes: ['bars', 'doc'],
        steps: { in: [], morph: [], out: [] },
        rings: null,
      }) as Slot)
      if (still) {
        // Without motion: the figures shown as they are, each in its place.
        for (const slot of slots) if (place(slot)) Object.assign(slot, { phase: 'hold', start: t, end: Infinity })
      }
    }

    function loop() {
      frame = 0
      if (!visible || still) return
      draw()
      frame = requestAnimationFrame(loop)
    }
    function resize() {
      const rect = canvas!.getBoundingClientRect()
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = rect.width
      h = rect.height
      canvas!.width = Math.round(w * dpr)
      canvas!.height = Math.round(h * dpr)
      measure()
      reset()
      draw()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible && !frame && !still) frame = requestAnimationFrame(loop)
    })
    io.observe(canvas)
    return () => {
      ro.disconnect()
      io.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [])

  return <canvas ref={ref} aria-hidden className={cn('pointer-events-none block size-full', className)} />
}
