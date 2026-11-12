import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import init, { GridSheet } from '@/vendor/grid/folio_grid_web.js'
import type { AskTarget } from '@/components/space/chat/AskBox'
import type { CommentDraft } from '@/components/space/CommentsPanel'
import { atLeast, type Item, type Role, type Thread, type User } from '@/lib/api'
import { openChannel } from '@/lib/collab'
import { addSheetFonts, fetchSheetFonts } from '@/lib/sheetFonts'
import { selectionAnchor, type SheetSelection, threadAt } from '@/lib/sheet'

type ServerMessage =
  | { t: 'init' | 'resync'; book: string; hash: string; rev: number }
  | { t: 'steps'; rev: number; steps: unknown[]; hash: string; by: string; author: string; cid?: string }
  | { t: 'reject'; cid?: string; reason: string }

/** GridCraft's WebAssembly with its fonts, loaded once for every sheet on the page. */
let ready: Promise<unknown> | null = null
const loadGrid = () => (ready ??= Promise.all([init(), fetchSheetFonts()]).then(() => addSheetFonts((role, bytes) => GridSheet.addFont(role, bytes))))

const fromBase64 = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))

/**
 * A live spreadsheet: GridCraft (grid/web) running on a canvas in this page. The server holds the
 * authoritative workbook; we load it, send every command run here as a step, and replay everyone
 * else's steps in the server's order. When this copy stops matching the server's (two people
 * changed the same cells at once), it reloads the server's.
 *
 * Comments are Folio's: the cells, ranges and charts that have one are highlighted on the grid,
 * selecting one opens its thread, and GridCraft's New Comment starts one on the selection.
 */
export function SheetView({ item, role, me, threads, activeThreadId, onSelection, onFocusThread, onStartComment, onAskRect }: {
  item: Item
  role: Role
  me: User
  threads: Thread[]
  activeThreadId: string | null
  onSelection: (sel: SheetSelection | null) => void
  onFocusThread: (id: string | null) => void
  onStartComment: (draft: CommentDraft) => void
  /** Hands the page where the selected cells are on screen (for its ask box), or null on unmount. */
  onAskRect?: (rect: (() => DOMRect | null) | null) => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const sheetRef = useRef<GridSheet | null>(null)
  // Where the selection is on the canvas (GridCraft reports it), and whether it was picked with the
  // pointer: cells reached with Enter, Tab or the arrows while typing in data get no ask box.
  const target = useRef<AskTarget | null>(null)
  const pointed = useRef(false)
  const [started, setStarted] = useState(false)
  // The callbacks GridCraft calls are set up once; these keep them on the latest props.
  const latest = useRef({ threads, activeThreadId, onSelection, onFocusThread, onStartComment, selection: null as SheetSelection | null })
  latest.current = { ...latest.current, threads, activeThreadId, onSelection, onFocusThread, onStartComment }
  const canEdit = atLeast(role, 'edit')

  useEffect(() => {
    let disposed = false
    let teardown = () => {}

    void loadGrid()
      .then(() => {
        if (disposed || !canvasRef.current) return
        const sheet = new GridSheet()
        const clientId = Math.random().toString(36).slice(2, 10)
        const pending = new Set<string>()
        let seq = 0
        let rev = -1
        let loaded = false
        let lastResync = 0

        const provider = openChannel(`sheet.${item.id}`, {
          onSynced: () => provider.sendStateless(JSON.stringify({ t: 'hello' })),
          onStateless: (payload) => {
            const msg = JSON.parse(payload) as ServerMessage
            if (msg.t === 'init' || msg.t === 'resync') {
              sheet.load(fromBase64(msg.book), msg.hash)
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
              if (!pending.size) sheet.verify(msg.hash)
              return
            }
            // An agent's change is shown being built (the swarm of cursors).
            if (typeof msg.by === 'string' && msg.by.startsWith('agent:')) sheet.agent_step()
            sheet.apply(JSON.stringify(msg.steps), msg.author, pending.size ? undefined : msg.hash)
          },
        })

        sheet.setAuthor(me.name)
        sheet.setReadOnly(!canEdit)
        sheet.onSteps((steps: string, hash: string) => {
          if (!canEdit || !loaded) return
          const cid = `${clientId}:${++seq}`
          pending.add(cid)
          provider.sendStateless(JSON.stringify({ t: 'steps', steps: JSON.parse(steps), base: rev, hash, cid }))
        })
        sheet.onTarget((rect: AskTarget | null) => {
          target.current = rect
        })
        sheet.onSelection((tab: string, cell: string, object: SheetSelection['object']) => {
          const sel: SheetSelection | null = cell ? { tab, sheetId: tab, cell, object: object ?? null } : null
          const l = latest.current
          l.selection = sel
          l.onSelection(sel)
          // Like clicking a highlight in a document: landing on a commented cell or chart opens its thread.
          const hit = sel ? threadAt(l.threads, sel) : null
          if (hit) {
            if (hit.id !== l.activeThreadId) l.onFocusThread(hit.id)
          } else if (l.threads.some((t) => t.id === l.activeThreadId)) {
            l.onFocusThread(null)
          }
        })
        sheet.onComment(() => {
          const sel = latest.current.selection
          if (sel) latest.current.onStartComment({ anchor: selectionAnchor(sel) })
        })
        sheet.onMismatch((why: string) => {
          console.warn(`Sheet out of step (${why}); reloading the server's copy.`)
          // At most once a second, so a copy that keeps disagreeing can't flood the server.
          if (Date.now() - lastResync < 1000) return
          lastResync = Date.now()
          provider.sendStateless(JSON.stringify({ t: 'hello' }))
        })
        sheetRef.current = sheet
        teardown = () => {
          sheetRef.current = null
          setStarted(false)
          provider.destroy()
          sheet.destroy()
        }
        return sheet.start(canvasRef.current).then(() => {
          if (!disposed) setStarted(true)
        })
      })
      .catch((err) => toast.error(`The spreadsheet could not start: ${(err as Error)?.message ?? err}`))

    return () => {
      disposed = true
      teardown()
    }
  }, [item.id, canEdit, me.name, setStarted])

  // The open comments, highlighted on the grid; the one open in the panel stands out.
  useEffect(() => {
    if (!started) return
    const marks = threads
      .filter((t) => !t.resolved)
      .flatMap((t): Array<{ tab: string; range?: string; object?: number; active: boolean }> => {
        const a = t.anchor
        const active = t.id === activeThreadId
        if (a.kind === 'cell') return [{ tab: a.tab, range: a.cell, active }]
        if (a.kind === 'object') return [{ tab: a.tab, object: a.id, active }]
        return []
      })
    sheetRef.current?.setMarks(JSON.stringify(marks))
  }, [started, threads, activeThreadId])

  // Opening a comment in the panel goes to its cells or chart, unless the selection is already there.
  useEffect(() => {
    const anchor = threads.find((t) => t.id === activeThreadId)?.anchor
    const sheet = sheetRef.current
    if (!started || !sheet || !anchor) return
    const sel = latest.current.selection
    const here = sel && threadAt(threads, sel)?.id === activeThreadId
    if (here) return
    // Gone to on purpose (a comment, or a chat message's selection): picked as a click would.
    pointed.current = true
    if (anchor.kind === 'cell') sheet.select(anchor.tab, anchor.cell)
    if (anchor.kind === 'object') sheet.selectObject(anchor.tab, anchor.id)
    // Only a new choice of comment moves the selection, not a refreshed list of threads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [started, activeThreadId])

  useEffect(() => {
    onAskRect?.(() => {
      const t = target.current
      const c = canvasRef.current
      if (!t || !c || !pointed.current) return null
      const r = c.getBoundingClientRect()
      return new DOMRect(r.left + t.x, r.top + t.y, t.w, t.h)
    })
    return () => onAskRect?.(null)
  }, [onAskRect])

  return (
    <canvas
      ref={canvasRef}
      className="block h-full w-full outline-none"
      onPointerDownCapture={() => {
        pointed.current = true
      }}
      onKeyDownCapture={(e) => {
        if (e.key.length === 1 || e.key === 'Enter' || e.key === 'Tab' || e.key.startsWith('Arrow')) pointed.current = false
      }}
    />
  )
}
