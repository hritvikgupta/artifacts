import { useCallback, useEffect, useRef, useState } from 'react'
import { Document, Page, pdfjs } from 'react-pdf'
import 'react-pdf/dist/Page/TextLayer.css'
import 'react-pdf/dist/Page/AnnotationLayer.css'
import { ChevronLeft, ChevronRight, Maximize, Minimize } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import '@/lib/readable-stream-iterator'

pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()

/** The size of an element, kept up to date. */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setSize({ width: e.contentRect.width, height: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}

const Failed = ({ what }: { what: string }) => <p className="p-8 text-center text-sm text-muted-foreground">The {what} could not be shown. Try again in a moment.</p>

/** A document's or a PDF's pages, one under another, at reading width; the text can be selected and its links followed. */
export function PublicPages({ file }: { file: string }) {
  const [box, { width }] = useSize<HTMLDivElement>()
  const [pages, setPages] = useState(0)
  const pageWidth = Math.max(240, Math.min(width - 32, 880))
  return (
    <div ref={box} className="h-full overflow-y-auto bg-(--page)">
      {width > 0 && (
        <Document
          file={file}
          onLoadSuccess={({ numPages }) => setPages(numPages)}
          loading={<Skeleton className="mx-auto my-6 aspect-[8.5/11]" style={{ width: pageWidth }} />}
          error={<Failed what="document" />}
        >
          <div className="flex flex-col items-center gap-5 px-4 py-6 sm:py-8">
            {Array.from({ length: pages }, (_, i) => (
              <Page
                key={i}
                pageNumber={i + 1}
                width={pageWidth}
                className="overflow-hidden rounded-sm bg-white shadow-[0_1px_3px_rgb(0_0_0/0.08),0_8px_24px_-12px_rgb(0_0_0/0.25)]"
                loading={<div className="aspect-[8.5/11] bg-white" style={{ width: pageWidth }} />}
              />
            ))}
          </div>
        </Document>
      )}
    </div>
  )
}

/**
 * Slides as a presentation: one slide at a time, as large as the screen allows, with the arrows,
 * the keyboard (← → Space Home End) and full screen; every slide small below to jump to.
 */
export function PublicSlides({ file }: { file: string }) {
  const frame = useRef<HTMLDivElement>(null)
  const [stage, { width, height }] = useSize<HTMLDivElement>()
  const [pages, setPages] = useState(0)
  const [at, setAt] = useState(0)
  const [aspect, setAspect] = useState(16 / 9)
  const [full, setFull] = useState(false)
  const go = useCallback((n: number) => setAt(Math.max(0, Math.min(pages - 1, n))), [pages])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) setAt((i) => Math.min(pages - 1, i + 1))
      else if (['ArrowLeft', 'PageUp'].includes(e.key)) setAt((i) => Math.max(0, i - 1))
      else if (e.key === 'Home') setAt(0)
      else if (e.key === 'End') setAt(Math.max(0, pages - 1))
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pages])

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === frame.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  // The current slide in view in the strip.
  useEffect(() => {
    document.querySelector(`[data-thumb="${at}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
  }, [at])

  const pad = full ? 0 : 32
  const slideWidth = Math.max(160, Math.min(width - pad, (height - pad) * aspect))
  return (
    <div ref={frame} className={cn('flex h-full flex-col', full ? 'bg-black' : 'bg-(--page)')}>
      <Document file={file} onLoadSuccess={({ numPages }) => setPages(numPages)} loading={null} error={<Failed what="slides" />} className="contents">
        <div ref={stage} className="relative grid min-h-0 flex-1 place-items-center overflow-hidden">
          {width > 0 && pages > 0 && (
            <Page
              key={at}
              pageNumber={at + 1}
              width={slideWidth}
              onLoadSuccess={(p) => setAspect(p.originalWidth / p.originalHeight)}
              className={cn('overflow-hidden bg-white', !full && 'rounded-md shadow-[0_2px_6px_rgb(0_0_0/0.08),0_18px_40px_-18px_rgb(0_0_0/0.35)]')}
              loading={<div className="bg-white" style={{ width: slideWidth, height: slideWidth / aspect }} />}
            />
          )}
          {pages === 0 && <Skeleton className="aspect-video w-[min(80%,960px)]" />}
          {pages > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous slide"
                disabled={at === 0}
                onClick={() => go(at - 1)}
                className="absolute inset-y-0 left-0 w-1/5 cursor-w-resize disabled:cursor-default"
              />
              <button
                type="button"
                aria-label="Next slide"
                disabled={at === pages - 1}
                onClick={() => go(at + 1)}
                className="absolute inset-y-0 right-0 w-1/5 cursor-e-resize disabled:cursor-default"
              />
            </>
          )}
        </div>
        <div className={cn('flex shrink-0 items-center justify-center gap-2 px-3 py-2', full && 'text-white')}>
          <Button size="icon-sm" variant="ghost" aria-label="Previous slide" disabled={at === 0} onClick={() => go(at - 1)}>
            <ChevronLeft />
          </Button>
          <span className="min-w-16 text-center text-[13px] tabular-nums" aria-live="polite">
            {pages ? `${at + 1} / ${pages}` : ''}
          </span>
          <Button size="icon-sm" variant="ghost" aria-label="Next slide" disabled={at >= pages - 1} onClick={() => go(at + 1)}>
            <ChevronRight />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={full ? 'Leave full screen' : 'Full screen'}
            className="absolute right-3"
            onClick={() => (full ? document.exitFullscreen() : frame.current?.requestFullscreen())}
          >
            {full ? <Minimize /> : <Maximize />}
          </Button>
        </div>
        {!full && pages > 1 && (
          <div className="flex shrink-0 gap-2.5 overflow-x-auto border-t bg-background px-3 py-2.5 [scrollbar-width:thin]" role="tablist" aria-label="Slides">
            {Array.from({ length: pages }, (_, i) => (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={i === at}
                aria-label={`Slide ${i + 1}`}
                data-thumb={i}
                onClick={() => go(i)}
                className={cn('relative shrink-0 overflow-hidden rounded-[5px] bg-white ring-1 transition-shadow', i === at ? 'ring-2 ring-primary' : 'ring-foreground/10 hover:ring-foreground/30')}
              >
                <Page pageNumber={i + 1} width={112} renderTextLayer={false} renderAnnotationLayer={false} loading={<div className="bg-white" style={{ width: 112, height: 112 / aspect }} />} />
                <span className="absolute bottom-0.5 left-1 text-[10px] font-medium text-neutral-500 tabular-nums">{i + 1}</span>
              </button>
            ))}
          </div>
        )}
      </Document>
    </div>
  )
}
