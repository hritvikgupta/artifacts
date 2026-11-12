/**
 * A report's page: its blocks on a 12-column grid (react-grid-layout, as the dashboards), each where people
 * put it — dragged by its handle anywhere on the page, resized from any of its four edges or corners. Words,
 * numbers, tables and pictures are at least as tall as what they show (measured here); charts and items are
 * as tall as people make them. Blocks without a place yet (an agent's) follow each other in rows. Narrower
 * than 760 px the blocks stack in reading order, and nothing is moved.
 */
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { type Layout, type LayoutItem, Responsive, useContainerWidth } from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import type { ReportBlock } from '@/lib/api'
import { cn } from '@/lib/utils'

/** A row of the grid is 8 px; under every block 32 px of space (part of its height, so the edges stay on it). */
export const ROW = 8
export const SPACE = 32
const BREAKPOINTS = { lg: 760, md: 480, sm: 0 }
const COLUMNS = { lg: 12, md: 6, sm: 1 }
const HANDLES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const

/** Kinds as tall as what they show; the others are as tall as people make them. */
const sized = (b: ReportBlock) => !(['bar', 'line', 'area', 'pie', 'scatter', 'histogram', 'boxplot', 'heatmap', 'treemap', 'sunburst', 'sankey'].includes(b.kind) || (b.kind === 'artifact' && !b.link))
/** A block's height in px as stored ("rows of 44" from before, or px). */
const storedPx = (b: ReportBlock) => (b.h === undefined ? undefined : b.h <= 30 ? b.h * 44 - 8 : b.h)
/** Its content's height: what people gave it, or what it shows. */
export function contentPx(b: ReportBlock, measured: number | undefined) {
  const given = storedPx(b)
  if (sized(b)) return Math.max(given ?? 0, measured ?? 40)
  return given ?? (b.kind === 'artifact' ? 470 : 340)
}
const rows = (px: number) => Math.ceil((px + SPACE) / ROW)

/** Places for every block: kept where people put them; the rest in rows of 12, in order, under the others. */
function place(blocks: ReportBlock[], measured: Record<string, number>): LayoutItem[] {
  const out: LayoutItem[] = []
  let x = 12
  let rowY = 0
  let bottom = 0
  for (const b of blocks) {
    const h = rows(contentPx(b, measured[b.id]))
    const minH = sized(b) && measured[b.id] ? rows(measured[b.id]) : 6
    if (b.x !== undefined && b.y !== undefined) {
      out.push({ i: b.id, x: b.x, y: b.y, w: Math.min(b.w, 12 - b.x), h, minH, minW: 1 })
      bottom = Math.max(bottom, b.y + h)
      x = 12
      continue
    }
    if (b.new_row || x + b.w > 12) {
      rowY = bottom
      x = 0
    }
    out.push({ i: b.id, x, y: rowY, w: b.w, h, minH, minW: 1 })
    bottom = Math.max(bottom, rowY + h)
    x += b.w
  }
  // Headline numbers side by side are one strip: each as tall as the tallest of them.
  const kind = new Map(blocks.map((b) => [b.id, b.kind]))
  const strip = new Map<number, number>()
  for (const l of out) if (kind.get(l.i) === 'number') strip.set(l.y, Math.max(strip.get(l.y) ?? 0, l.h))
  for (const l of out) if (kind.get(l.i) === 'number') l.h = strip.get(l.y) ?? l.h
  return out
}

/** Narrow: one after another in reading order, headline numbers two to a row on 6 columns. */
function stack(layout: LayoutItem[], blocks: ReportBlock[], cols: number): LayoutItem[] {
  const kind = new Map(blocks.map((b) => [b.id, b.kind]))
  const order = [...layout].sort((a, b) => a.y - b.y || a.x - b.x)
  const out: LayoutItem[] = []
  let y = 0
  for (let i = 0; i < order.length; i++) {
    const a = order[i]
    const pair = cols > 1 && kind.get(a.i) === 'number' && kind.get(order[i + 1]?.i ?? '') === 'number'
    if (pair) {
      const b = order[++i]
      const h = Math.max(a.h, b.h)
      out.push({ i: a.i, x: 0, y, w: cols / 2, h, static: true }, { i: b.i, x: cols / 2, y, w: cols / 2, h, static: true })
      y += h
    } else {
      out.push({ i: a.i, x: 0, y, w: cols, h: a.h, static: true })
      y += a.h
    }
  }
  return out
}

export type Placed = { id: string; x: number; y: number; w: number; h: number | null }

export function ReportGrid({ blocks, canEdit, fixed, onLayout, children }: {
  blocks: ReportBlock[]
  canEdit: boolean
  /** Drawn for a screenshot: laid out once at the width it has. */
  fixed: boolean
  /** Where people moved or resized blocks; `h` only for the ones given a height. */
  onLayout: (placed: Placed[]) => void
  /** A block's content at the height it has (px), and the element whose height is measured. */
  children: (b: ReportBlock, heightPx: number, measure: (el: HTMLElement | null) => void) => ReactNode
}) {
  const measured = useContainerWidth({ measureBeforeMount: true })
  const { containerRef, mounted } = measured
  const [first, setFirst] = useState(0)
  useEffect(() => {
    if (fixed && mounted && !first && measured.width) setFirst(measured.width)
  }, [fixed, mounted, first, measured.width])
  const width = fixed && first ? first : measured.width
  const wide = width >= BREAKPOINTS.lg

  // What words, numbers, tables and pictures need, measured as they draw (and again when they change).
  const [heights, setHeights] = useState<Record<string, number>>({})
  const observers = useRef(new Map<string, ResizeObserver>())
  const measure = (id: string) => (el: HTMLElement | null) => {
    observers.current.get(id)?.disconnect()
    observers.current.delete(id)
    if (!el) return
    const ro = new ResizeObserver(() => {
      const px = Math.ceil(el.getBoundingClientRect().height)
      setHeights((m) => (Math.abs((m[id] ?? 0) - px) < 2 ? m : { ...m, [id]: px }))
    })
    ro.observe(el)
    observers.current.set(id, ro)
  }
  useEffect(() => () => observers.current.forEach((o) => o.disconnect()), [])

  const lg = useMemo(() => place(blocks, heights), [blocks, heights])
  const layouts = useMemo(() => ({ lg, md: stack(lg, blocks, COLUMNS.md), sm: stack(lg, blocks, COLUMNS.sm) }), [lg, blocks])

  function save(next: Layout, resized?: string) {
    const was = new Map(lg.map((l) => [l.i, l]))
    const moved = next.some((l) => {
      const o = was.get(l.i)
      return !o || o.x !== l.x || o.y !== l.y || o.w !== l.w || o.h !== l.h
    })
    if (!moved) return
    const byId = new Map(blocks.map((b) => [b.id, b]))
    onLayout(
      next.map((l) => {
        const b = byId.get(l.i)!
        const given = l.i === resized ? l.h * ROW - SPACE : (storedPx(b) ?? null)
        return { id: l.i, x: l.x, y: l.y, w: l.w, h: given === null ? null : Math.max(40, given) }
      }),
    )
  }

  const byId = new Map(blocks.map((b) => [b.id, b]))
  return (
    <div ref={containerRef} className="report-grid -mx-3">
      {mounted && (
        <Responsive
          width={width}
          breakpoints={BREAKPOINTS}
          cols={COLUMNS}
          layouts={layouts}
          rowHeight={ROW}
          margin={[8, 0]}
          containerPadding={[0, 0]}
          dragConfig={{ enabled: canEdit && wide, handle: '.report-drag', cancel: 'button,a,input,textarea,[contenteditable]' }}
          resizeConfig={{
            enabled: canEdit && wide,
            // No handles where nothing is resized (a published page, a reader, a narrow window).
            handles: canEdit && wide ? HANDLES : [],
            handleComponent: (axis, ref) => <span ref={ref as React.Ref<HTMLSpanElement>} className={cn('report-handle', `report-handle-${axis}`)} />,
          }}
          onDragStop={(next) => wide && save(next)}
          onResizeStop={(next, _old, item) => wide && save(next, item?.i)}
        >
          {lg.map((l) => {
            const b = byId.get(l.i)!
            return (
              <div key={l.i} className="report-cell">
                {children(b, l.h * ROW - SPACE, measure(b.id))}
              </div>
            )
          })}
        </Responsive>
      )}
    </div>
  )
}
