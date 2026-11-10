import { useEffect, useRef, useState } from 'react'
import { Document, Page, pdfjs } from 'react-pdf'
import 'react-pdf/dist/Page/TextLayer.css'
import 'react-pdf/dist/Page/AnnotationLayer.css'
import { MessageSquare, MessageSquarePlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { atLeast, type Item, type PdfRect, type Role, type Thread } from '@/lib/api'
import { cn } from '@/lib/utils'
import '@/lib/readable-stream-iterator'
import type { CommentDraft } from './CommentsPanel'

pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()

type Pending = { page: number; quote: string; rects: PdfRect[]; x: number; y: number }

/** Words selected in a PDF: their page (from 1), the words, and where they are on it (0 to 1 of the page). */
export type PdfSelection = { page: number; quote: string; rects: PdfRect[] }

export function PdfView({ item, role, threads, activeThreadId, onFocusThread, onStartComment, onSelection }: {
  item: Item
  role: Role
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onStartComment: (draft: CommentDraft) => void
  /** The words selected, for the page's ask box (null when none). */
  onSelection?: (sel: PdfSelection | null) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(800)
  const [pages, setPages] = useState(0)
  const [pending, setPending] = useState<Pending | null>(null)
  const canComment = atLeast(role, 'comment')

  useEffect(() => {
    const el = scroller.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(Math.min(el.clientWidth - 48, 920)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Bring the active thread's page into view. A chat message's words (gone to from the chat, given
  // as a closed comment) are marked again, as a selection would mark them.
  useEffect(() => {
    const t = threads.find((x) => x.id === activeThreadId)
    if (t?.anchor.kind !== 'pdf') return
    const pageEl = scroller.current?.querySelector<HTMLElement>(`[data-page="${t.anchor.page}"]`)
    pageEl?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    const last = t.anchor.rects.at(-1)
    if (!t.resolved || !pageEl || !last || !canComment) return
    choose({
      page: t.anchor.page,
      quote: t.anchor.quote,
      rects: t.anchor.rects,
      x: pageEl.offsetLeft + (last.x + last.w) * pageEl.offsetWidth,
      y: pageEl.offsetTop + (last.y + last.h) * pageEl.offsetHeight + 6,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThreadId, threads])

  const choose = (p: Pending | null) => {
    setPending(p)
    onSelection?.(p && { page: p.page, quote: p.quote, rects: p.rects })
  }

  function onMouseUp() {
    if (!canComment) return
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed || !sel.rangeCount) return choose(null)
    const range = sel.getRangeAt(0)
    const pageEl = (range.commonAncestorContainer instanceof Element ? range.commonAncestorContainer : range.commonAncestorContainer.parentElement)?.closest<HTMLElement>('[data-page]')
    const quote = sel.toString().replace(/\s+/g, ' ').trim()
    if (!pageEl || !quote) return choose(null)
    const box = pageEl.getBoundingClientRect()
    const rects = [...range.getClientRects()]
      .filter((r) => r.width > 1 && r.height > 1)
      .map((r) => ({ x: (r.left - box.left) / box.width, y: (r.top - box.top) / box.height, w: r.width / box.width, h: r.height / box.height }))
    const last = range.getBoundingClientRect()
    const outer = scroller.current!.getBoundingClientRect()
    choose({
      page: Number(pageEl.dataset.page),
      quote: quote.slice(0, 500),
      rects,
      x: last.right - outer.left + scroller.current!.scrollLeft,
      y: last.bottom - outer.top + scroller.current!.scrollTop + 6,
    })
  }

  const fileUrl = `/api/items/${item.id}/file`

  return (
    <div ref={scroller} className="relative h-full overflow-auto bg-muted" onMouseUp={onMouseUp}>
      <Document
        file={fileUrl}
        onLoadSuccess={(pdf) => setPages(pdf.numPages)}
        loading={<div className="mx-auto mt-8 w-[min(920px,90%)]"><Skeleton className="aspect-[8.5/11] w-full" /></div>}
        error={<p className="mt-10 text-center text-sm text-muted-foreground">This PDF could not be opened.</p>}
        className="flex flex-col items-center gap-6 py-8"
      >
        {Array.from({ length: pages }, (_, i) => i + 1).map((n) => {
          const onPage = threads.filter((t) => t.anchor.kind === 'pdf' && t.anchor.page === n && !t.resolved)
          return (
            <div key={n} data-page={n} className="relative bg-white shadow-sm ring-1 ring-black/5">
              <Page pageNumber={n} width={width} renderAnnotationLayer renderTextLayer />
              {onPage.map((t) => {
                const a = t.anchor as Extract<Thread['anchor'], { kind: 'pdf' }>
                const active = t.id === activeThreadId
                if (!a.rects.length) {
                  return (
                    <button
                      key={t.id}
                      onClick={() => onFocusThread(t.id)}
                      className={cn('absolute -right-3 top-4 z-10 grid size-7 place-items-center rounded-full bg-amber-400 text-amber-950 shadow', active && 'ring-2 ring-amber-600')}
                      aria-label="Open comment"
                    >
                      <MessageSquare className="size-3.5" />
                    </button>
                  )
                }
                return a.rects.map((r, i) => (
                  <button
                    key={`${t.id}-${i}`}
                    onClick={() => onFocusThread(t.id)}
                    aria-label="Open comment"
                    className={cn('absolute z-10 mix-blend-multiply transition-colors', active ? 'bg-amber-400/60' : 'bg-amber-300/40 hover:bg-amber-300/60')}
                    style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }}
                  />
                ))
              })}
              <div className="absolute -bottom-5 left-0 text-[11px] text-muted-foreground">Page {n} of {pages}</div>
            </div>
          )
        })}
      </Document>

      {pending && (
        <Button
          size="sm"
          variant="outline"
          className="absolute z-20 -translate-x-full bg-background shadow-md"
          style={{ left: pending.x, top: pending.y }}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onStartComment({ anchor: { kind: 'pdf', page: pending.page, quote: pending.quote, rects: pending.rects } })
            window.getSelection()?.removeAllRanges()
            choose(null)
          }}
        >
          <MessageSquarePlus /> Comment
        </Button>
      )}
    </div>
  )
}
