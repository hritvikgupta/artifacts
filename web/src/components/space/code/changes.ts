import { diffArrays } from 'diff'
import { RangeSet, StateEffect, StateField, type Text } from '@codemirror/state'
import { Decoration, type DecorationSet, EditorView, gutter, GutterMarker, WidgetType } from '@codemirror/view'
import { ySyncAnnotation } from 'y-codemirror.next'
import { timeAgo } from '@/lib/format'

/** Who made a version (the server's code/seen.ts). `mine`: the viewer's own typing, never highlighted. */
export type ChangeAuthor = { name: string; color: string; agent: boolean; for: string | null; mine: boolean; at: number }
/** One file since the viewer last saw it: the file then, and each version that changed it since. */
export type FileChanges = { since: number | null; latest: number; base: string | null; steps: Array<{ version: number; text: string | null; author: ChangeAuthor }> }

type Removed = { lines: string[]; author: ChangeAuthor }
type Line = { text: string; author: ChangeAuthor | null; removed: Removed[] }
/**
 * The file as its latest version holds it: each line with who last changed it (null: as the viewer
 * last saw it, or their own typing), and the lines others removed, kept before the line that followed them.
 */
export type Attribution = { lines: Line[]; tail: Removed[]; authors: ChangeAuthor[] }

const split = (text: string | null) => (text === null ? [] : text.split('\n'))

export const authorLabel = (a: ChangeAuthor) => (a.agent ? `${a.name} (agent${a.for ? ` for ${a.for}` : ''})` : a.name)

function pushRemoved(list: Removed[], text: string, author: ChangeAuthor) {
  const last = list[list.length - 1]
  if (last?.author === author) last.lines.push(text)
  else list.push({ lines: [text], author })
}

/** Plays each version since the viewer last saw the file over the one before, line by line, like `git blame`. */
export function attribute(c: FileChanges): Attribution | null {
  if (!c.steps.length) return null
  let lines: Line[] = split(c.base).map((text) => ({ text, author: null, removed: [] }))
  let tail: Removed[] = []
  for (const step of c.steps) {
    const by = step.author.mine ? null : step.author
    const next: Line[] = []
    let pending: Removed[] = []
    let i = 0
    for (const part of diffArrays(lines.map((l) => l.text), split(step.text))) {
      if (part.removed) {
        for (const l of lines.slice(i, i + part.count)) {
          pending.push(...l.removed)
          // Only lines the viewer saw show as removed: text added and removed since then was never there for them.
          if (l.author === null && by) pushRemoved(pending, l.text, by)
        }
        i += part.count
      } else if (part.added) {
        for (const text of part.value) {
          next.push({ text, author: by, removed: pending })
          pending = []
        }
      } else {
        for (let k = 0; k < part.count; k++) {
          const l = lines[i++]
          next.push({ ...l, removed: [...pending, ...l.removed] })
          pending = []
        }
      }
    }
    tail = [...pending, ...tail]
    lines = next
  }
  const authors = new Map<string, ChangeAuthor>()
  const note = (a: ChangeAuthor | null) => a && !authors.has(authorLabel(a)) && authors.set(authorLabel(a), a)
  for (const l of lines) {
    note(l.author)
    l.removed.forEach((r) => note(r.author))
  }
  tail.forEach((r) => note(r.author))
  return authors.size ? { lines, tail, authors: [...authors.values()] } : null
}

/** The attribution laid over the editor's text now, which may hold typing not in a version yet (left unmarked). */
function onDoc(attr: Attribution, doc: Text) {
  const authors: Array<ChangeAuthor | null> = []
  const removed = new Map<number, Removed[]>()
  let pending: Removed[] = []
  let i = 0
  for (const part of diffArrays(attr.lines.map((l) => l.text), doc.toString().split('\n'))) {
    if (part.removed) {
      for (const l of attr.lines.slice(i, i + part.count)) pending.push(...l.removed)
      i += part.count
      continue
    }
    for (let k = 0; k < part.count; k++) {
      const l = part.added ? null : attr.lines[i++]
      const before = [...pending, ...(l?.removed ?? [])]
      if (before.length) removed.set(authors.length, before)
      pending = []
      authors.push(l?.author ?? null)
    }
  }
  return { authors, removed, tail: [...pending, ...attr.tail] }
}

const describe = (verb: string, a: ChangeAuthor) => `${verb} by ${authorLabel(a)} · ${timeAgo(a.at)}`

class RemovedWidget extends WidgetType {
  readonly blocks: Removed[]
  constructor(blocks: Removed[]) {
    super()
    this.blocks = blocks
  }
  eq(other: RemovedWidget) {
    return other.blocks.length === this.blocks.length && other.blocks.every((b, i) => b.author === this.blocks[i].author && b.lines.join('\n') === this.blocks[i].lines.join('\n'))
  }
  toDOM() {
    const wrap = document.createElement('div')
    wrap.className = 'cm-removed'
    wrap.setAttribute('aria-label', 'Removed lines')
    for (const b of this.blocks) {
      const box = document.createElement('div')
      box.className = 'cm-removed-block'
      box.style.setProperty('--by', b.author.color)
      box.title = describe('Removed', b.author)
      for (const text of b.lines) {
        const line = document.createElement('div')
        line.className = 'cm-removed-line'
        line.textContent = text || '​'
        box.appendChild(line)
      }
      wrap.appendChild(box)
    }
    return wrap
  }
}

class ChangeMarker extends GutterMarker {
  readonly author: ChangeAuthor
  constructor(author: ChangeAuthor) {
    super()
    this.author = author
  }
  eq(other: GutterMarker) {
    return other instanceof ChangeMarker && other.author === this.author
  }
  toDOM() {
    const el = document.createElement('div')
    el.className = 'cm-change-bar'
    el.style.background = this.author.color
    el.title = describe('Changed', this.author)
    return el
  }
}

type Built = { decorations: DecorationSet; markers: RangeSet<GutterMarker> }
const EMPTY: Built = { decorations: Decoration.none, markers: RangeSet.empty }

function build(attr: Attribution | null, doc: Text): Built {
  if (!attr) return EMPTY
  const { authors, removed, tail } = onDoc(attr, doc)
  const decorations = []
  const markers = []
  for (let n = 0; n < Math.min(authors.length, doc.lines); n++) {
    const line = doc.line(n + 1)
    const before = removed.get(n)
    if (before) decorations.push(Decoration.widget({ widget: new RemovedWidget(before), block: true, side: -1 }).range(line.from))
    const by = authors[n]
    if (by) {
      decorations.push(Decoration.line({ class: 'cm-changed', attributes: { style: `--by: ${by.color}` } }).range(line.from))
      markers.push(new ChangeMarker(by).range(line.from))
    }
  }
  if (tail.length) decorations.push(Decoration.widget({ widget: new RemovedWidget(tail), block: true, side: 1 }).range(doc.length))
  return { decorations: Decoration.set(decorations, true), markers: RangeSet.of(markers, true) }
}

/** Shows what others changed (an attribution), or nothing (null). */
export const setChanges = StateEffect.define<Attribution | null>()

const changesField = StateField.define<Built>({
  create: () => EMPTY,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setChanges)) return build(e.value, tr.state.doc)
    if (!tr.docChanged) return value
    // Others' typing moves the marks with the text; the next version's attribution redraws them.
    const decorations = value.decorations.map(tr.changes)
    const markers = value.markers.map(tr.changes)
    if (tr.annotation(ySyncAnnotation)) return { decorations, markers }
    // The viewer's own typing makes them the last to change those lines: their marks go at once.
    const touched: Array<[number, number]> = []
    tr.changes.iterChangedRanges((_fromA, _toA, fromB, toB) => touched.push([tr.state.doc.lineAt(fromB).from, tr.state.doc.lineAt(toB).from]))
    const mine = (from: number) => touched.some(([a, b]) => from >= a && from <= b)
    return {
      decorations: decorations.update({ filter: (from, _to, d) => d.spec.class !== 'cm-changed' || !mine(from) }),
      markers: markers.update({ filter: (from) => !mine(from) }),
    }
  },
  provide: (f) => EditorView.decorations.from(f, (v) => v.decorations),
})

const theme = EditorView.theme({
  '.cm-change-gutter .cm-gutterElement': { padding: '0' },
  '.cm-change-bar': { width: '3px', height: '100%', marginLeft: '2px' },
  '.cm-changed': { backgroundColor: 'color-mix(in srgb, var(--by) 12%, transparent)' },
  '.cm-removed-block': {
    backgroundColor: 'rgb(254 226 226 / .75)',
    color: 'rgb(153 27 27)',
    boxShadow: 'inset 3px 0 var(--by)',
    padding: '0 2px 0 6px',
    whiteSpace: 'pre',
  },
  '.cm-removed-line': { textDecoration: 'line-through', textDecorationColor: 'rgb(153 27 27 / .5)' },
})

/** The editor extension: changed lines tinted in their author's colour, a bar beside them, removed lines in red where they were. */
export const changesExtension = [
  changesField,
  gutter({ class: 'cm-change-gutter', markers: (v) => v.state.field(changesField).markers }),
  theme,
]
