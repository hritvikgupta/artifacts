/** Where people are in a spreadsheet, and which comment that is. */
import type { Anchor, Thread } from '@/lib/api'

type SheetObject = Extract<Anchor, { kind: 'object' }>
/** What is selected: a cell or range (`cell`, "B4" or "B4:D9"), or an object (a chart, picture, shape). */
export type SheetSelection = { tab: string; sheetId: string; cell: string; object: { kind: SheetObject['object']; id: number; label: string } | null }

/** The comment a selection would start. */
export function selectionAnchor(sel: SheetSelection): Anchor {
  return sel.object
    ? { kind: 'object', tab: sel.tab, object: sel.object.kind, id: sel.object.id, label: sel.object.label }
    : { kind: 'cell', tab: sel.tab, sheetId: sel.sheetId, cell: sel.cell }
}

/** A1 range corners as [col, row] numbers (1-based). */
function corners(range: string): [[number, number], [number, number]] | null {
  const parts = range.split(':').map((p) => /^([A-Z]+)(\d+)$/.exec(p))
  if (!parts.length || parts.some((m) => !m)) return null
  const at = (m: RegExpExecArray): [number, number] => [[...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0), Number(m[2])]
  const a = at(parts[0]!)
  return [a, parts[1] ? at(parts[1]) : a]
}

const within = (inner: string, outer: string) => {
  const a = corners(inner)
  const b = corners(outer)
  return !!a && !!b && a[0][0] >= b[0][0] && a[0][1] >= b[0][1] && a[1][0] <= b[1][0] && a[1][1] <= b[1][1]
}

/** The open comment a selection lands on: one on exactly that, else the smallest range around it. */
export function threadAt(threads: Thread[], sel: SheetSelection): Thread | null {
  const open = threads.filter((t) => !t.resolved)
  if (sel.object) return open.find((t) => t.anchor.kind === 'object' && t.anchor.tab === sel.tab && t.anchor.id === sel.object!.id) ?? null
  const cells = open.filter((t): t is Thread & { anchor: { kind: 'cell'; tab: string; cell: string } } => t.anchor.kind === 'cell' && t.anchor.tab === sel.tab)
  const exact = cells.find((t) => t.anchor.cell === sel.cell)
  if (exact) return exact
  const size = (r: string) => {
    const c = corners(r)
    return c ? (c[1][0] - c[0][0] + 1) * (c[1][1] - c[0][1] + 1) : Infinity
  }
  return cells.filter((t) => within(sel.cell, t.anchor.cell)).sort((a, b) => size(a.anchor.cell) - size(b.anchor.cell))[0] ?? null
}
