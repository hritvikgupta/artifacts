import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { HocuspocusProvider } from '@hocuspocus/provider'
import { AlertTriangle, Code2, Monitor, MousePointerClick, RotateCw, Smartphone } from 'lucide-react'
import type * as Y from 'yjs'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { atLeast } from '@/lib/api'
import { cn } from '@/lib/utils'
import { CodeLoading, type CodeViewProps, useCodeChannel } from './CodeView'
import { CodeWorkspace } from './code/CodeWorkspace'
import { fileLine, frameMessage, framePage } from './code/page-frame'

const KEEP = ['index.html']

/** A working page: it runs in the space (Page), and its files are a live code item (Code). */
export function PageView(props: CodeViewProps) {
  const provider = useCodeChannel(props.item.id)
  const [tab, setTab] = useState<'page' | 'code'>('page')
  const { onSelection } = props

  // A comment chosen in the panel shows where it is: on the page, or in its file.
  const active = props.threads.find((t) => t.id === props.activeThreadId)
  useEffect(() => {
    if (active?.anchor.kind === 'lines') setTab('code')
    if (active?.anchor.kind === 'element') setTab('page')
  }, [active?.id, active?.anchor.kind])
  useEffect(() => {
    if (tab === 'page') onSelection(null)
  }, [tab, onSelection])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-11 shrink-0 items-center gap-3 border-b px-3">
        <Tabs value={tab} onValueChange={(v) => setTab(v as 'page' | 'code')}>
          <TabsList>
            <TabsTrigger value="page">
              <Monitor /> Page
            </TabsTrigger>
            <TabsTrigger value="code">
              <Code2 /> Code
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <div className="min-h-0 flex-1">
        {!provider ? (
          <CodeLoading />
        ) : tab === 'page' ? (
          <PageFrame {...props} provider={provider} />
        ) : (
          <CodeWorkspace {...props} provider={provider} keep={KEEP} start="index.html" />
        )}
      </div>
    </div>
  )
}

type FrameProps = CodeViewProps & { provider: HocuspocusProvider }

/**
 * The page running in a sandboxed frame: scripts on, but an origin of its own, so it can't reach
 * Folio, the person's account or this window. It runs again a moment after any file changes.
 */
function PageFrame({ item, role, provider, threads, activeThreadId, onFocusThread, onPart, onAskRect }: FrameProps) {
  const files = useMemo(() => provider.document.getMap<Y.Text>('files'), [provider])
  const frame = useRef<HTMLIFrameElement>(null)
  const [html, setHtml] = useState<string | null>(null)
  const [run, setRun] = useState(0)
  const [errors, setErrors] = useState<string[]>([])
  const [picking, setPicking] = useState(false)
  const [phone, setPhone] = useState(false)
  // Where the picked part is in the frame, as the frame reports it (for the page's ask box).
  const partRect = useRef<{ x: number; y: number; w: number; h: number } | null>(null)
  const canComment = atLeast(role, 'comment')

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let stale = false
    const build = () => {
      const snapshot = Object.fromEntries([...files.entries()].map(([p, t]) => [p, t.toString()]))
      void framePage(snapshot).then((page) => !stale && setHtml(page))
    }
    const later = () => {
      clearTimeout(timer)
      timer = setTimeout(build, 600)
    }
    build()
    files.observeDeep(later)
    return () => {
      stale = true
      clearTimeout(timer)
      files.unobserveDeep(later)
    }
  }, [files])

  // A page run again starts with nothing picked.
  useEffect(() => {
    setErrors([])
    setPicking(false)
    partRect.current = null
    onPart?.(null)
  }, [html, run, onPart])
  useEffect(() => () => onPart?.(null), [onPart])

  useEffect(() => {
    onAskRect?.(() => {
      const r = partRect.current
      const f = frame.current
      if (!r || !f) return null
      const at = f.getBoundingClientRect()
      return new DOMRect(at.left + r.x, at.top + r.y, r.w, r.h)
    })
    return () => onAskRect?.(null)
  }, [onAskRect])

  const marks = useMemo(
    () =>
      threads
        .filter((t) => !t.resolved && t.anchor.kind === 'element')
        .map((t, i) => ({ id: t.id, path: t.anchor.kind === 'element' ? t.anchor.path : 'body', n: i + 1, active: t.id === activeThreadId })),
    [threads, activeThreadId],
  )
  const send = useCallback((msg: object) => frame.current?.contentWindow?.postMessage({ folio: true, ...msg }, '*'), [])
  useEffect(() => send({ type: 'marks', marks }), [marks, send])
  useEffect(() => send({ type: 'pick', on: picking }), [picking, send])

  // A chat message's part (gone to from the chat, given as a closed comment): picked again.
  const asked = threads.find((t) => t.id === activeThreadId && t.resolved && t.anchor.kind === 'element')
  useEffect(() => {
    if (asked?.anchor.kind !== 'element') return
    send({ type: 'select', path: asked.anchor.path })
    onPart?.({ path: asked.anchor.path, label: asked.anchor.label, html: asked.anchor.html ?? '' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked?.id])

  const latest = useRef({ marks, picking, html, onFocusThread, onPart })
  latest.current = { marks, picking, html, onFocusThread, onPart }
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return
      const m = frameMessage(e.data)
      if (!m) return
      if (m.type === 'ready') {
        send({ type: 'marks', marks: latest.current.marks })
        send({ type: 'pick', on: latest.current.picking })
      } else if (m.type === 'error') {
        const where = m.line && latest.current.html ? fileLine(latest.current.html, m.line) : null
        const text = where ? `${m.message} (${where})` : m.message
        setErrors((list) => (list.length < 50 && !list.includes(text) ? [...list, text] : list))
      }
      else if (m.type === 'pick-off') setPicking(false)
      else if (m.type === 'thread') latest.current.onFocusThread(m.id)
      else if (m.type === 'rect') partRect.current = m.rect
      else if (m.type === 'unselected') latest.current.onPart?.(null)
      // A part picked: selected, for the ask box over it and "Comment on …" in the comments.
      else if (m.type === 'picked' && latest.current.picking) {
        setPicking(false)
        latest.current.onPart?.({ path: m.path, label: m.label, html: m.html })
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [send])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b px-3">
        <Button size="sm" variant="ghost" className="h-7 text-muted-foreground" onClick={() => setRun((n) => n + 1)}>
          <RotateCw /> Run again
        </Button>
        <div className="mx-1 h-4 w-px bg-border" />
        <Button size="icon-sm" variant="ghost" aria-label="Desktop width" aria-pressed={!phone} className={cn('text-muted-foreground', !phone && 'bg-muted text-foreground')} onClick={() => setPhone(false)}>
          <Monitor />
        </Button>
        <Button size="icon-sm" variant="ghost" aria-label="Phone width" aria-pressed={phone} className={cn('text-muted-foreground', phone && 'bg-muted text-foreground')} onClick={() => setPhone(true)}>
          <Smartphone />
        </Button>
        <div className="ml-auto flex items-center gap-1">
          {errors.length > 0 && (
            <Popover>
              <PopoverTrigger render={<Button size="sm" variant="ghost" className="h-7 text-red-700 hover:text-red-800" />}>
                <AlertTriangle /> {errors.length === 1 ? '1 error' : `${errors.length} errors`}
              </PopoverTrigger>
              <PopoverContent align="end" className="w-96">
                <p className="mb-2 text-[13px] font-medium">JavaScript errors on this page</p>
                <ul className="max-h-64 space-y-1.5 overflow-auto">
                  {errors.map((e) => (
                    <li key={e} className="rounded bg-red-50 px-2 py-1.5 font-mono text-[12px] break-words text-red-800">
                      {e}
                    </li>
                  ))}
                </ul>
              </PopoverContent>
            </Popover>
          )}
          {canComment && (
            <Button
              size="sm"
              variant={picking ? 'default' : 'ghost'}
              className={cn('h-7', !picking && 'text-muted-foreground')}
              onClick={() => setPicking((p) => !p)}
            >
              <MousePointerClick /> {picking ? 'Click a part of the page… (Esc to stop)' : 'Select a part'}
            </Button>
          )}
        </div>
      </div>
      <div className={cn('min-h-0 flex-1', phone && 'overflow-auto bg-muted/40 py-6')}>
        {html !== null && (
          <iframe
            key={run}
            ref={frame}
            title={item.title}
            srcDoc={html}
            // Scripts run, but with no allow-same-origin the page has an origin of its own: no Folio cookies, storage or API.
            sandbox="allow-scripts allow-forms allow-modals allow-popups"
            className={cn('block border-0 bg-white', phone ? 'mx-auto h-[844px] w-[390px] rounded-xl shadow-lg ring-1 ring-border' : 'h-full w-full')}
          />
        )}
      </div>
    </div>
  )
}
