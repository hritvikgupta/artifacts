import { useEffect, useRef } from 'react'
import { autocompletion, closeBrackets, closeBracketsKeymap, completionKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, indentWithTab } from '@codemirror/commands'
import {
  bracketMatching, defaultHighlightStyle, foldGutter, foldKeymap, indentOnInput, LanguageDescription, syntaxHighlighting,
} from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { Compartment, EditorState, Facet, type Text } from '@codemirror/state'
import {
  crosshairCursor, Decoration, type DecorationSet, drawSelection, dropCursor, EditorView, highlightActiveLine, highlightActiveLineGutter,
  highlightSpecialChars, keymap, lineNumbers, rectangularSelection, ViewPlugin, type ViewUpdate,
} from '@codemirror/view'
import { yCollab, yUndoManagerKeymap } from 'y-codemirror.next'
import * as Y from 'yjs'
import { type Attribution, changesExtension, setChanges } from './changes'
import type { HocuspocusProvider } from '@hocuspocus/provider'

type Awareness = NonNullable<HocuspocusProvider['awareness']>

/** A comment on lines of this file: where it was made, and what those lines said then. */
export type LineThread = { id: string; from: number; to: number; quote: string; active: boolean }
/** The lines a person has selected (or the cursor's line), numbered from 1. */
export type LineSelection = { from: number; to: number }

const threadsFacet = Facet.define<LineThread[], LineThread[]>({ combine: (v) => v.flat() })

/**
 * Where a comment's lines are now: the quoted lines, found again nearest to where they were (lines
 * above may have been added or removed); where they were if the text is no longer there.
 */
export function threadLines(doc: Text, t: Pick<LineThread, 'from' | 'to' | 'quote'>): LineSelection | null {
  const span = t.to - t.from
  if (t.quote.trim()) {
    const text = doc.toString()
    let best = 0
    for (let i = text.indexOf(t.quote); i >= 0; i = text.indexOf(t.quote, i + 1)) {
      const line = doc.lineAt(i)
      if (line.from === i && (!best || Math.abs(line.number - t.from) < Math.abs(best - t.from))) best = line.number
    }
    if (best) return { from: best, to: best + span }
  }
  return t.to <= doc.lines ? { from: t.from, to: t.to } : null
}

function commentDecorations(state: EditorState): DecorationSet {
  const marks = state.facet(threadsFacet).flatMap((t) => {
    const at = threadLines(state.doc, t)
    if (!at) return []
    const out = []
    for (let n = at.from; n <= at.to; n++) {
      const cls = `cm-comment-line${t.active ? ' cm-comment-active' : ''}${n === at.from ? ' cm-comment-first' : ''}`
      out.push(Decoration.line({ class: cls, attributes: { 'data-thread-id': t.id } }).range(state.doc.line(n).from))
    }
    return out
  })
  return Decoration.set(marks, true)
}

const commentLines = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(view: EditorView) {
      this.decorations = commentDecorations(view.state)
    }
    update(u: ViewUpdate) {
      if (u.docChanged || u.startState.facet(threadsFacet) !== u.state.facet(threadsFacet)) this.decorations = commentDecorations(u.state)
    }
  },
  { decorations: (v) => v.decorations },
)

const theme = EditorView.theme({
  '&': { height: '100%', fontSize: '13px', backgroundColor: 'var(--background)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace", lineHeight: '1.6' },
  '.cm-gutters': { backgroundColor: 'var(--background)', color: 'var(--muted-foreground)', borderRight: '1px solid var(--border)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--muted)' },
  '.cm-activeLine': { backgroundColor: 'color-mix(in oklab, var(--muted) 55%, transparent)' },
  '.cm-content': { paddingBottom: '40vh' },
  '.cm-line.cm-comment-line': { backgroundColor: 'rgb(252 211 77 / .22)', boxShadow: 'inset 3px 0 rgb(245 158 11)', cursor: 'pointer' },
  '.cm-line.cm-comment-active': { backgroundColor: 'rgb(252 211 77 / .55)' },
  '.cm-ySelectionInfo': { fontFamily: 'var(--font-sans)', fontSize: '11px', opacity: 1, padding: '1px 4px', borderRadius: '3px 3px 3px 0' },
})

const lineSelection = (state: EditorState): LineSelection => {
  const { from, to } = state.selection.main
  const a = state.doc.lineAt(from).number
  const end = state.doc.lineAt(to)
  // A selection that ends at the very start of a line doesn't include that line.
  const b = to > from && end.from === to ? end.number - 1 : end.number
  return { from: a, to: Math.max(a, b) }
}

type Props = {
  /** The file's live text; the editor is rebuilt when it changes (another file opened). */
  text: Y.Text
  path: string
  awareness: Awareness
  editable: boolean
  threads: LineThread[]
  /** What others changed since the viewer last saw this file, or null to show nothing. */
  changes: Attribution | null
  onSelection: (sel: LineSelection) => void
  onThread: (id: string) => void
  /** Lines to select and bring into view (a chat message's lines, or a closed comment's), once per key. */
  select?: { key: string; from: number; to: number } | null
}

/** One file of a code item in CodeMirror, kept live with everyone else's edits and cursors. */
export function CodeEditor({ text, path, awareness, editable, threads, changes, onSelection, onThread, select }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const parts = useRef({ language: new Compartment(), threads: new Compartment() })
  const callbacks = useRef({ onSelection, onThread })
  callbacks.current = { onSelection, onThread }
  const latestThreads = useRef(threads)
  latestThreads.current = threads
  const latestChanges = useRef(changes)
  latestChanges.current = changes

  useEffect(() => {
    const undoManager = new Y.UndoManager(text)
    let last = ''
    const report = (state: EditorState) => {
      const sel = lineSelection(state)
      const key = `${sel.from}:${sel.to}`
      if (key !== last) {
        last = key
        callbacks.current.onSelection(sel)
      }
    }
    const v = new EditorView({
      parent: box.current!,
      state: EditorState.create({
        doc: text.toString(),
        extensions: [
          keymap.of([...yUndoManagerKeymap, ...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...foldKeymap, ...completionKeymap, indentWithTab]),
          lineNumbers(),
          highlightActiveLineGutter(),
          highlightSpecialChars(),
          foldGutter(),
          changesExtension,
          drawSelection(),
          dropCursor(),
          EditorState.allowMultipleSelections.of(true),
          indentOnInput(),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          bracketMatching(),
          closeBrackets(),
          autocompletion(),
          rectangularSelection(),
          crosshairCursor(),
          highlightActiveLine(),
          highlightSelectionMatches(),
          EditorState.readOnly.of(!editable),
          EditorView.contentAttributes.of({ 'aria-label': path }),
          theme,
          parts.current.language.of([]),
          parts.current.threads.of(threadsFacet.of(latestThreads.current)),
          commentLines,
          yCollab(text, awareness, { undoManager }),
          EditorView.updateListener.of((u) => {
            if (u.selectionSet || u.docChanged) report(u.state)
          }),
          EditorView.domEventHandlers({
            click: (e) => {
              const id = (e.target as HTMLElement).closest('[data-thread-id]')?.getAttribute('data-thread-id')
              if (id) callbacks.current.onThread(id)
            },
          }),
        ],
      }),
    })
    view.current = v
    v.dispatch({ effects: setChanges.of(latestChanges.current) })
    report(v.state)

    let cancelled = false
    LanguageDescription.matchFilename(languages, path.split('/').pop() ?? path)
      ?.load()
      .then((support) => !cancelled && v.dispatch({ effects: parts.current.language.reconfigure(support) }))
      .catch(() => {})

    return () => {
      cancelled = true
      v.destroy()
      undoManager.destroy()
      view.current = null
    }
  }, [text, path, awareness, editable])

  useEffect(() => {
    view.current?.dispatch({ effects: parts.current.threads.reconfigure(threadsFacet.of(threads)) })
  }, [threads])

  useEffect(() => {
    view.current?.dispatch({ effects: setChanges.of(changes) })
  }, [changes])

  // The active comment's lines come into view.
  const active = threads.find((t) => t.active)
  useEffect(() => {
    const v = view.current
    if (!v || !active) return
    const at = threadLines(v.state.doc, active)
    if (at) v.dispatch({ effects: EditorView.scrollIntoView(v.state.doc.line(at.from).from, { y: 'center' }) })
    // Only when another comment becomes active, not as its lines are edited.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id, text])

  // Lines asked for are selected whole and brought into view.
  useEffect(() => {
    const v = view.current
    if (!v || !select) return
    const doc = v.state.doc
    if (select.from < 1 || select.from > doc.lines) return
    const from = doc.line(select.from).from
    const to = doc.line(Math.min(Math.max(select.to, select.from), doc.lines)).to
    v.dispatch({ selection: { anchor: from, head: to }, effects: EditorView.scrollIntoView(from, { y: 'center' }) })
    // Once per key: not again as the lines are edited.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [select?.key])

  return <div ref={box} className="h-full min-h-0 overflow-hidden" />
}
