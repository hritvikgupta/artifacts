import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import init, { DeckEditor } from '@/vendor/deck/folio_deck_web.js'
import type { CommentDraft } from '@/components/space/CommentsPanel'
import type { AskTarget } from '@/components/space/chat/AskBox'
import { atLeast, type Item, type Role, type Thread, type User } from '@/lib/api'
import { openChannel } from '@/lib/collab'

type ServerMessage =
  | { t: 'init' | 'resync'; deck: string; hash: string; rev: number }
  | { t: 'steps'; rev: number; steps: unknown[]; hash: string; by: string; author: string; cid?: string }
  | { t: 'reject'; cid?: string; reason: string }

type TextRange = { from: [number, number]; to: [number, number]; quote: string }

/**
 * Where a person is in the deck: the slide (1-based number and id), the shape they selected, and
 * the text they are in (a caret has an empty quote).
 */
type CellRange = { from: [number, number]; to: [number, number]; text: string }

export type SlideSelection = { slide: number; slideId: number; shape: number | null; label: string | null; text: TextRange | null; cells: CellRange | null }

const before = (a: [number, number], b: [number, number]) => a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1])

/** DeckCraft's WebAssembly, loaded once for every deck on the page. */
let ready: Promise<unknown> | null = null
const loadDeck = () => (ready ??= init())

const fromBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))

/**
 * The fonts slides are drawn with (deck/fonts: open fonts from craft-fonts, with metric twins of the
 * Office fonts), served at /deck-fonts. Each face is added to DeckCraft once per page.
 */
type Face = { family: string; style: string; file: string }
let catalog: Promise<Face[]> | null = null
const faces = () => (catalog ??= fetch('/deck-fonts/fonts.json').then((r) => (r.ok ? (r.json() as Promise<Face[]>) : [])).catch(() => []))
const added = new Map<string, Promise<void>>()
const addFace = (f: Face) => {
  let p = added.get(f.file)
  if (!p) {
    p = fetch(`/deck-fonts/${f.file}`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${f.file}: HTTP ${r.status}`))))
      .then((b) => void DeckEditor.addFont(new Uint8Array(b)))
      .catch((err) => console.warn('font not loaded:', err))
    added.set(f.file, p)
  }
  return p
}
/** Adds the faces of these families (all of Folio's when `families` is null). */
async function addFonts(families: string[] | null) {
  const want = families?.map((f) => f.toLowerCase())
  const list = (await faces()).filter((f) => !want || want.includes(f.family.toLowerCase()))
  await Promise.all(list.map(addFace))
}

/**
 * The comment on what is selected: on words the caret or selection is in, else on the shape, else on
 * the slide when nothing on it is selected.
 */
function threadAt(threads: Thread[], sel: SlideSelection) {
  const open = threads.filter((t) => {
    const a = t.anchor
    return !t.resolved && a.kind === 'slide' && (a.slideId !== undefined ? a.slideId === sel.slideId : a.slide === sel.slide)
  })
  const anchor = (t: Thread) => t.anchor as Extract<Thread['anchor'], { kind: 'slide' }>
  const cells = sel.cells
  if (cells && sel.shape !== null) {
    const inCells = open.find((t) => {
      const c = anchor(t).cells
      return anchor(t).shape === sel.shape && c && before(c.from, cells.from) && before(cells.to, c.to) && c.from[1] <= cells.from[1] && cells.to[1] <= c.to[1]
    })
    if (inCells) return inCells
  }
  const text = sel.text
  if (text && sel.shape !== null) {
    const inWords = open.find((t) => {
      const a = anchor(t)
      return a.shape === sel.shape && a.quote && a.from && a.to && before(a.from, text.from) && before(text.to, a.to)
    })
    if (inWords) return inWords
  }
  return open.find((t) => !anchor(t).quote && !anchor(t).cells && (anchor(t).shape ?? null) === sel.shape)
}

/**
 * A live slide deck: DeckCraft (deck/web), PowerPoint-style, running on a canvas in this page. The
 * server holds the authoritative presentation; we load it, send every command run here as steps,
 * and replay everyone else's steps in the server's order. When this copy stops matching the
 * server's (two people changed the same text at once), it reloads the server's.
 *
 * Comments are Folio's: slides and shapes that have one are outlined, selecting one opens its
 * thread, and DeckCraft's New Comment starts one on the selection.
 */
export function SlidesView({ item, role, me, threads, activeThreadId, onSelection, onFocusThread, onStartComment, onOpenComments, onFileMenu, onAskRect }: {
  item: Item
  role: Role
  me: User
  threads: Thread[]
  activeThreadId: string | null
  onSelection: (sel: SlideSelection | null) => void
  onFocusThread: (id: string | null) => void
  onStartComment: (draft: CommentDraft) => void
  onOpenComments: () => void
  /** DeckCraft's File tab (or Home, Alt+F, Print) was used: open Folio's menu for the deck. */
  onFileMenu: () => void
  /** Hands the page where the selected shape is on screen (for its ask box), or null on unmount. */
  onAskRect?: (rect: (() => DOMRect | null) | null) => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<DeckEditor | null>(null)
  const [started, setStarted] = useState(false)
  // Where the selected shape is on the canvas, as DeckCraft reports it (for the page's ask box).
  const target = useRef<AskTarget | null>(null)
  // The callbacks DeckCraft calls are set up once; these keep them on the latest props.
  const latest = useRef({ threads, activeThreadId, onSelection, onFocusThread, onStartComment, onOpenComments, onFileMenu, selection: null as SlideSelection | null })
  latest.current = { ...latest.current, threads, activeThreadId, onSelection, onFocusThread, onStartComment, onOpenComments, onFileMenu }
  const canEdit = atLeast(role, 'edit')

  useEffect(() => {
    let disposed = false
    let teardown = () => {}

    void loadDeck()
      .then(() => {
        if (disposed || !canvasRef.current) return
        const editor = new DeckEditor()
        const clientId = Math.random().toString(36).slice(2, 10)
        const pending = new Set<string>()
        let seq = 0
        let rev = -1
        let loaded = false
        let lastResync = 0

        let queue = Promise.resolve()
        const receive = async (msg: ServerMessage) => {
          if (disposed) return
          if (msg.t === 'init' || msg.t === 'resync') {
            const bytes = fromBase64(msg.deck)
            // The deck's own fonts first, so it opens drawn right; then the rest, for the font list and themes.
            await addFonts(JSON.parse(DeckEditor.fontsNeeded(bytes)) as string[])
            if (disposed) return
            editor.load(bytes, msg.hash)
            rev = msg.rev
            pending.clear()
            if (!loaded) void addFonts(null).then(() => !disposed && editor.fontsChanged())
            loaded = true
            return
          }
          if (msg.t === 'reject') return void toast.error(msg.reason)
          if (msg.t !== 'steps' || !loaded || msg.rev <= rev) return
          rev = msg.rev
          if (msg.cid && pending.delete(msg.cid)) {
            // Our own steps, applied by the server: with nothing else in flight, both copies must agree.
            if (!pending.size) editor.verify(msg.hash)
            return
          }
          // An agent's change is shown being built (the swarm of cursors).
          if (typeof msg.by === 'string' && msg.by.startsWith('agent:')) editor.agent_step()
          editor.apply(JSON.stringify(msg.steps), msg.author, pending.size ? undefined : msg.hash)
        }

        const provider = openChannel(`deck.${item.id}`, {
          onSynced: () => provider.sendStateless(JSON.stringify({ t: 'hello' })),
          // One queue for everything the server sends, so steps wait for the deck they apply to.
          onStateless: (payload) => {
            queue = queue.then(() => receive(JSON.parse(payload) as ServerMessage))
          },
        })
        editor.setAuthor(me.name)
        editor.setTitle(item.title)
        editor.setReadOnly(!canEdit)
        // DeckCraft's slide show (its Present button, Slide Show tab, F5) fills the screen, as in PowerPoint.
        editor.onShow((showing: boolean) => {
          if (showing && !document.fullscreenElement) void boxRef.current?.requestFullscreen?.().catch(() => {})
          if (!showing && document.fullscreenElement === boxRef.current) void document.exitFullscreen().catch(() => {})
        })
        editor.onComments(() => latest.current.onOpenComments())
        editor.onFile(() => latest.current.onFileMenu())
        editor.onSteps((steps: string, hash: string) => {
          if (!canEdit || !loaded) return
          const cid = `${clientId}:${++seq}`
          pending.add(cid)
          provider.sendStateless(JSON.stringify({ t: 'steps', steps: JSON.parse(steps), base: rev, hash, cid }))
        })
        editor.onSelection((index: number, slideId: number, shape: number | null, label: string | null, text: TextRange | null, cells: CellRange | null) => {
          const sel: SlideSelection = { slide: index + 1, slideId, shape, label, text, cells }
          const l = latest.current
          l.selection = sel
          l.onSelection(sel)
          // Like clicking a highlight in a document: landing on a commented slide or shape opens its thread.
          const hit = threadAt(l.threads, sel)
          if (hit) {
            if (hit.id !== l.activeThreadId) l.onFocusThread(hit.id)
          } else if (l.threads.some((t) => t.id === l.activeThreadId)) {
            l.onFocusThread(null)
          }
        })
        editor.onTarget((rect: AskTarget | null) => {
          target.current = rect
        })
        editor.onComment(() => {
          const sel = latest.current.selection
          if (sel) latest.current.onStartComment({ anchor: slideAnchor(sel) })
        })
        let warned = 0
        editor.onBlocked(() => {
          if (Date.now() - warned < 4000) return
          warned = Date.now()
          toast.info(`You can ${role === 'comment' ? 'view and comment on' : 'view'} this deck; ask its owner for edit access to change it.`)
        })
        editor.onMismatch((why: string) => {
          console.warn(`Deck out of step (${why}); reloading the server's copy.`)
          // At most once a second, so a copy that keeps disagreeing can't flood the server.
          if (Date.now() - lastResync < 1000) return
          lastResync = Date.now()
          provider.sendStateless(JSON.stringify({ t: 'hello' }))
        })
        editorRef.current = editor
        teardown = () => {
          editorRef.current = null
          setStarted(false)
          provider.destroy()
          editor.destroy()
        }
        return editor.start(canvasRef.current).then(() => {
          if (!disposed) setStarted(true)
        })
      })
      .catch((err) => toast.error(`The slides could not start: ${(err as Error)?.message ?? err}`))

    return () => {
      disposed = true
      teardown()
      latest.current.onSelection(null)
    }
  }, [item.id, canEdit, role, me.name, setStarted])

  useEffect(() => {
    onAskRect?.(() => {
      const t = target.current
      const c = canvasRef.current
      if (!t || !c) return null
      const r = c.getBoundingClientRect()
      return new DOMRect(r.left + t.x, r.top + t.y, t.w, t.h)
    })
    return () => onAskRect?.(null)
  }, [onAskRect])

  // A rename elsewhere shows in DeckCraft's title bar.
  useEffect(() => {
    if (started) editorRef.current?.setTitle(item.title)
  }, [started, item.title])

  // The open comments, outlined on their slide; the one open in the panel stands out.
  useEffect(() => {
    if (!started) return
    const marks = threads
      .filter((t) => !t.resolved && t.anchor.kind === 'slide' && t.anchor.slideId !== undefined)
      .map((t) => {
        const a = t.anchor as Extract<Thread['anchor'], { kind: 'slide' }>
        return { slideId: a.slideId, shape: a.shape ?? null, quote: a.quote ?? null, from: a.from ?? null, to: a.to ?? null, cells: a.cells ? [a.cells.from, a.cells.to] : null, active: t.id === activeThreadId }
      })
    editorRef.current?.setMarks(JSON.stringify(marks))
  }, [started, threads, activeThreadId])

  // Opening a comment in the panel goes to its slide and shape, unless the selection is already there.
  useEffect(() => {
    const anchor = threads.find((t) => t.id === activeThreadId)?.anchor
    const editor = editorRef.current
    if (!started || !editor || anchor?.kind !== 'slide' || anchor.slideId === undefined) return
    const sel = latest.current.selection
    if (sel && threadAt(threads, sel)?.id === activeThreadId) return
    editor.select(anchor.slideId, anchor.shape ?? undefined)
    // Only a new choice of comment moves the selection, not a refreshed list of threads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, activeThreadId])

  return (
    <div ref={boxRef} className="h-full min-h-0 bg-background">
      <canvas ref={canvasRef} className="block h-full w-full outline-none" />
    </div>
  )
}

/** A comment on the selection: the selected words, else the selected shape, else the slide. */
export const slideAnchor = (sel: SlideSelection) => {
  const base = { kind: 'slide' as const, slide: sel.slide, slideId: sel.slideId }
  if (sel.shape === null) return base
  if (sel.cells) {
    const { from, to, text } = sel.cells
    const where = from[0] === to[0] && from[1] === to[1] ? `row ${from[0] + 1}, column ${from[1] + 1}` : `rows ${from[0] + 1}–${to[0] + 1}, columns ${from[1] + 1}–${to[1] + 1}`
    return { ...base, shape: sel.shape, cells: { from, to }, label: text && from[0] === to[0] && from[1] === to[1] ? `“${text.slice(0, 40)}”` : `Table ${where}` }
  }
  const words = sel.text?.quote.trim() ? sel.text : null
  if (words) return { ...base, shape: sel.shape, quote: words.quote, from: words.from, to: words.to, label: `“${words.quote.replace(/\s+/g, ' ').slice(0, 60)}”` }
  return { ...base, shape: sel.shape, label: sel.label ?? undefined }
}

/** What "Comment on …" names for the selection. */
export const slideTarget = (sel: SlideSelection) => {
  const a = slideAnchor(sel)
  return 'label' in a && a.label ? a.label : `slide ${sel.slide}`
}
