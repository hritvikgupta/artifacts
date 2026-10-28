import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, X } from 'lucide-react'
import type { CanvasIndex, ComposeContext } from '@shared/design-compose'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { composedSource } from './lib'

/**
 * Click through the design like the real thing: links to another artboard (href="Pricing.html")
 * open it; #anchors scroll; everything else stays put.
 */
export function PreviewDialog({ start, index, sources, ctx, modes, onClose }: {
  start: string
  index: CanvasIndex
  sources: Record<string, string>
  ctx: ComposeContext
  modes: string[]
  onClose: () => void
}) {
  const [stack, setStack] = useState([start])
  const [theme, setTheme] = useState<string>(index.boards[start]?.theme ?? 'base')
  const [width, setWidth] = useState(0)
  const area = useRef<HTMLDivElement>(null)
  const current = stack.at(-1)!
  const board = index.boards[current]

  useEffect(() => {
    const el = area.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const scale = board && width ? Math.min(1, (width - 48) / board.w) : 1
  const wire = (frame: HTMLIFrameElement) => {
    const doc = frame.contentDocument
    if (!doc) return
    doc.addEventListener('click', (e) => {
      const a = (e.target as Element).closest('a[href]')
      if (!a) return
      const href = (a.getAttribute('href') ?? '').trim()
      if (href.startsWith('#')) return
      e.preventDefault()
      const target = decodeURIComponent(href.replace(/^\.\//, '').split('#')[0])
      if (index.boards[target] && target !== current) setStack((s) => [...s, target])
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-neutral-900">
      <div className="flex items-center gap-2 border-b border-white/10 px-4 py-2 text-white">
        <Button size="sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" disabled={stack.length < 2} onClick={() => setStack((s) => s.slice(0, -1))}>
          <ArrowLeft /> Back
        </Button>
        <div className="text-sm font-medium">{board?.title ?? current.replace(/\.html$/, '')}</div>
        <div className="ml-auto flex items-center gap-2">
          {modes.length > 0 && (
            <Select value={theme} onValueChange={(v) => setTheme(String(v))}>
              <SelectTrigger size="sm" className="h-8 border-white/20 bg-transparent text-white"><SelectValue>{(v: string) => (v === 'base' ? 'Default theme' : v[0].toUpperCase() + v.slice(1))}</SelectValue></SelectTrigger>
              <SelectContent>
                <SelectItem value="base">Default theme</SelectItem>
                {modes.map((m) => <SelectItem key={m} value={m}>{m[0].toUpperCase() + m.slice(1)}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <Button size="icon-sm" variant="ghost" className="text-white hover:bg-white/10 hover:text-white" aria-label="Close preview" onClick={onClose}><X /></Button>
        </div>
      </div>
      <div ref={area} className="min-h-0 flex-1 overflow-auto py-6">
        {board && (
          <div className="mx-auto" style={{ width: board.w * scale, height: board.h * scale }}>
            <iframe
              key={`${current}-${theme}`}
              title={current}
              srcDoc={composedSource(sources[current] ?? '', ctx, theme === 'base' ? null : theme)}
              sandbox="allow-same-origin"
              onLoad={(e) => wire(e.currentTarget)}
              className="origin-top-left bg-white shadow-2xl"
              style={{ width: board.w, height: board.h, border: 0, transform: `scale(${scale})` }}
            />
          </div>
        )}
      </div>
    </div>
  )
}
