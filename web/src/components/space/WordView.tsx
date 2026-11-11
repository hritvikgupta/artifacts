import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import init, { WordEditor } from '@/vendor/word/folio_word_web.js'
import type { AskTarget } from '@/components/space/chat/AskBox'
import type { CommentDraft } from '@/components/space/CommentsPanel'
import { type Anchor, atLeast, type Item, type Role, type Thread, type User } from '@/lib/api'
import { openChannel } from '@/lib/collab'

type ServerMessage =
  | { t: 'init' | 'resync'; docx: string; hash: string; rev: number }
  | { t: 'steps'; rev: number; steps: unknown[]; hash: string; by: string; author: string; cid?: string }
  | { t: 'reject'; cid?: string; reason: string }

/** WordCraft's WebAssembly, loaded once for every document on the page. */
let ready: Promise<unknown> | null = null
const loadWord = () => (ready ??= init())

const fromBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))

/**
 * A live document: WordCraft (word/web), Word-style with real pages, running on a canvas in this
 * page. The server holds the authoritative document; we load it, send every command run here as
 * steps, and replay everyone else's steps in the server's order. When this copy stops matching the
 * server's (two people changed the same words at once), it reloads the server's.
 *
 * Comments are Folio's, on words or on a figure (a picture, chart, diagram, shape or text box):
 * they are highlighted, putting the caret in their words or clicking their figure opens the thread,
 * opening one in the panel selects its words or figure, and WordCraft's New Comment starts one on
 * the selection.
 */
/** A figure as the editor reports it (word/sync `Figure`). */
type Figure = { index: number; kind: string; name: string; label: string; key: string; n: number }

/** The anchor of a comment on a figure. */
const figureAnchor = (f: Figure): Anchor => ({ kind: 'figure', key: f.key, n: f.n, label: f.label })

/** What a new comment would be on: the selected words or figure. */
export type DocTarget = Extract<Anchor, { kind: 'text' | 'figure' }>

export function WordView({ item, role, me, threads, activeThreadId, onSelection, onFocusThread, onStartComment, onFileMenu, onAskRect }: {
  item: Item
  role: Role
  me: User
  threads: Thread[]
  activeThreadId: string | null
  /** The selected words or figure (null for a caret or nothing). */
  onSelection: (target: DocTarget | null) => void
  onFocusThread: (id: string | null) => void
  onStartComment: (draft: CommentDraft) => void
  /** WordCraft's File tab (or Alt+F, Ctrl+O, Ctrl+P) was used: open Folio's menu for the document. */
  onFileMenu: () => void
  /** Hands the page where the selected words are on screen (for its ask box), or null on unmount. */
  onAskRect?: (rect: (() => DOMRect | null) | null) => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // Where the selected words are on the canvas, as WordCraft reports it (for the page's ask box).
  const target = useRef<AskTarget | null>(null)
  const editorRef = useRef<WordEditor | null>(null)
  const [started, setStarted] = useState(false)
  // The comments as highlighted, in the order the editor knows them.
  const marked = (threads: Thread[]) => threads.filter((t) => !t.resolved && (t.anchor.kind === 'text' || t.anchor.kind === 'figure'))
  // The callbacks WordCraft calls are set up once; this keeps them on the latest props.
  const latest = useRef({ threads, activeThreadId, onSelection, onFocusThread, onStartComment, onFileMenu })
  latest.current = { threads, activeThreadId, onSelection, onFocusThread, onStartComment, onFileMenu }
  const canEdit = atLeast(role, 'edit')

  useEffect(() => {
    let disposed = false
    let teardown = () => {}

    void loadWord()
      .then(() => {
        if (disposed || !canvasRef.current) return
        const editor = new WordEditor()
        const clientId = Math.random().toString(36).slice(2, 10)
        const pending = new Set<string>()
        let seq = 0
        let rev = -1
        let loaded = false
        let lastResync = 0

        const receive = (msg: ServerMessage) => {
          if (disposed) return
          if (msg.t === 'init' || msg.t === 'resync') {
            editor.load(fromBase64(msg.docx), msg.hash)
            rev = msg.rev
            pending.clear()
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
          if (typeof msg.by === 'string' && msg.by.startsWith('agent:')) editor.agent_step(msg.author ?? 'agent')
          editor.apply(JSON.stringify(msg.steps), msg.author, pending.size ? undefined : msg.hash)
        }

        const provider = openChannel(`word.${item.id}`, {
          onSynced: () => provider.sendStateless(JSON.stringify({ t: 'hello' })),
          onStateless: (payload) => receive(JSON.parse(payload) as ServerMessage),
        })
        editor.setAuthor(me.name)
        editor.setTitle(item.title)
        editor.setReadOnly(!canEdit)
        editor.onFile(() => latest.current.onFileMenu())
        editor.onTarget((rect: AskTarget | null) => {
          target.current = rect
        })
        editor.onSelection((quote: string, mark: number, figure: string) => {
          const l = latest.current
          l.onSelection(figure ? (figureAnchor(JSON.parse(figure) as Figure) as DocTarget) : quote.trim() ? { kind: 'text', quote } : null)
          // Like clicking a highlight: the caret in commented words, or clicking a commented figure, opens the thread.
          const hit = mark >= 0 ? marked(l.threads)[mark] : undefined
          if (hit) {
            if (hit.id !== l.activeThreadId) l.onFocusThread(hit.id)
          } else if (l.threads.some((t) => t.id === l.activeThreadId && (t.anchor.kind === 'text' || t.anchor.kind === 'figure'))) {
            l.onFocusThread(null)
          }
        })
        editor.onComment((quote: string, figure: string) => {
          if (figure) return void latest.current.onStartComment({ anchor: figureAnchor(JSON.parse(figure) as Figure) })
          if (!quote.trim()) return void toast.info('Select words, or click a picture, chart or shape, to comment on it.')
          latest.current.onStartComment({ anchor: { kind: 'text', quote: quote.trim().slice(0, 500) } })
        })
        editor.onSteps((steps: string, hash: string) => {
          if (!canEdit || !loaded) return
          const cid = `${clientId}:${++seq}`
          pending.add(cid)
          provider.sendStateless(JSON.stringify({ t: 'steps', steps: JSON.parse(steps), base: rev, hash, cid }))
        })
        let warned = 0
        editor.onBlocked(() => {
          if (Date.now() - warned < 4000) return
          warned = Date.now()
          toast.info(`You can ${role === 'comment' ? 'view and comment on' : 'view'} this document; ask its owner for edit access to change it.`)
        })
        editor.onMismatch((why: string) => {
          console.warn(`Document out of step (${why}); reloading the server's copy.`)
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
      .catch((err) => toast.error(`The document could not start: ${(err as Error)?.message ?? err}`))

    return () => {
      disposed = true
      teardown()
      latest.current.onSelection(null)
    }
  }, [item.id, canEdit, role, me.name])

  // A rename elsewhere shows in WordCraft's title bar.
  useEffect(() => {
    if (started) editorRef.current?.setTitle(item.title)
  }, [started, item.title])

  // The open comments' words and figures, highlighted.
  useEffect(() => {
    if (!started) return
    const marks = marked(threads).map((t) => ({
      ...(t.anchor.kind === 'figure' ? { figure: { key: t.anchor.key, n: t.anchor.n } } : { quote: (t.anchor as { quote: string }).quote }),
      active: t.id === activeThreadId,
    }))
    editorRef.current?.setMarks(JSON.stringify(marks))
  }, [started, threads, activeThreadId])

  // Opening a comment in the panel selects its words or figure.
  useEffect(() => {
    const anchor = threads.find((t) => t.id === activeThreadId)?.anchor
    if (!started) return
    if (anchor?.kind === 'text') editorRef.current?.select(anchor.quote)
    if (anchor?.kind === 'figure') editorRef.current?.selectFigure(anchor.key, anchor.n)
    // Only a new choice of comment moves the selection, not a refreshed list of threads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, activeThreadId])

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

  return (
    <div className="h-full min-h-0 bg-background">
      <canvas ref={canvasRef} className="block h-full w-full outline-none" />
    </div>
  )
}
