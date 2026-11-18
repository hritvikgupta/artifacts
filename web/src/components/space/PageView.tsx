import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { HocuspocusProvider } from '@hocuspocus/provider'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Code2, Database, FileText, Monitor, MousePointerClick, RotateCw, Smartphone } from 'lucide-react'
import type * as Y from 'yjs'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api, atLeast, type ReportData } from '@/lib/api'
import { buildWithSwarm, SWARM_INK } from '@/lib/agentSwarm'
import { cn } from '@/lib/utils'
import { CodeLoading, type CodeViewProps, useCodeChannel } from './CodeView'
import { CodeWorkspace } from './code/CodeWorkspace'
import { fileLine, type FramePart, frameMessage, framePage, reportDataScript } from './code/page-frame'
import { ItemBar } from '@/components/space/ItemBar'

const KEEP = ['index.html']

/**
 * A working page: it runs in the space (Page), and its files are a live code item (Code). A report is the same,
 * with its data read from its sources and given to the page before it runs, and a Data tab listing them.
 */
export function PageView(props: CodeViewProps & { report?: boolean }) {
  const provider = useCodeChannel(props.item.id)
  const [tab, setTab] = useState<'page' | 'code' | 'data'>('page')
  const { onSelection, report } = props
  // A report's data, read again whenever a sheet, table or item it may read changes (the space channel says so).
  const data = useQuery({
    queryKey: ['report', props.item.id, props.item.updated_at],
    queryFn: () => api.get<ReportData>(`/items/${props.item.id}/report`),
    enabled: !!report,
    placeholderData: (prev) => prev,
  })
  // The page is run again only when what it is given changed: the same data read at a later moment is the same page.
  const given = useRef<{ key: string; script: string } | null>(null)
  const prelude = useMemo(() => {
    if (!report || !data.data) return undefined
    const key = JSON.stringify({ ...data.data, read_at: '' })
    if (given.current?.key !== key) given.current = { key, script: reportDataScript(data.data) }
    return given.current.script
  }, [report, data.data])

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
      <ItemBar itemId={props.item.id} className="flex h-11 shrink-0 items-center gap-3 border-b px-3">
        <Tabs value={tab} onValueChange={(v) => setTab(v as 'page' | 'code' | 'data')}>
          <TabsList className="group-data-horizontal/tabs:h-7">
            <TabsTrigger value="page" title={report ? 'Report' : 'Page'}>
              {report ? <FileText /> : <Monitor />} <span className="@max-[760px]/artifact:sr-only">{report ? 'Report' : 'Page'}</span>
            </TabsTrigger>
            <TabsTrigger value="code" title="Code">
              <Code2 /> <span className="@max-[760px]/artifact:sr-only">Code</span>
            </TabsTrigger>
            {report && (
              <TabsTrigger value="data" title="Data">
                <Database /> <span className="@max-[760px]/artifact:sr-only">Data</span>
              </TabsTrigger>
            )}
          </TabsList>
        </Tabs>
        {report && data.data && Object.keys(data.data.errors).length > 0 && (
          <span className="flex items-center gap-1 text-[13px] text-red-700">
            <AlertTriangle className="size-3.5" /> {Object.keys(data.data.errors).length === 1 ? '1 source can\'t be read' : `${Object.keys(data.data.errors).length} sources can't be read`}
          </span>
        )}
      </ItemBar>
      <div className="min-h-0 flex-1">
        {tab === 'data' && report ? (
          <ReportSources data={data.data ?? null} />
        ) : !provider || (report && !data.data) ? (
          <CodeLoading />
        ) : tab === 'page' ? (
          <PageFrame {...props} provider={provider} prelude={prelude} />
        ) : (
          <CodeWorkspace {...props} provider={provider} keep={KEEP} start="index.html" />
        )}
      </div>
    </div>
  )
}

type FrameProps = CodeViewProps & { provider: HocuspocusProvider; prelude?: string; report?: boolean }

/** A report's sources: what each one reads, what it gives the page now, and the ones that can't be read. */
function ReportSources({ data }: { data: ReportData | null }) {
  if (!data) return <CodeLoading />
  const names = Object.keys(data.sources)
  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto max-w-3xl px-6 py-6">
        <p className="mb-4 text-[13px] text-muted-foreground">
          {names.length ? `The report reads these ${names.length === 1 ? 'source' : `${names.length} sources`} each time it opens (read ${new Date(data.read_at).toLocaleTimeString()}). Its page gets them as window.ARTIFACTS.data.` : 'This report reads no sources yet. Ask the agent which sheets, databases or dashboards it should read.'}
        </p>
        <ul className="divide-y rounded-lg border">
          {names.map((name) => {
            const s = data.sources[name]
            const v = data.data[name]
            const error = data.errors[name]
            return (
              <li key={name} className="px-4 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <code className="text-[13px] font-medium">{name}</code>
                  {error ? (
                    <span className="text-[12px] text-red-700">{error}</span>
                  ) : v && 'columns' in v ? (
                    <span className="text-[12px] text-muted-foreground">{v.rows.length === 1 ? '1 row' : `${v.rows.length} rows`} · {v.columns.length} columns</span>
                  ) : null}
                </div>
                <div className="mt-0.5 text-[13px] text-muted-foreground">
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noreferrer" className="underline-offset-2 hover:underline">
                      {s.reads}
                    </a>
                  ) : (
                    s.reads
                  )}
                  {s.note ? ` — ${s.note}` : ''}
                </div>
                {v && 'columns' in v && v.columns.length > 0 && <p className="mt-1 truncate text-[12px] text-muted-foreground">{v.columns.join(' · ')}</p>}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

/**
 * The page running in a sandboxed frame: scripts on, but an origin of its own, so it can't reach
 * Folio, the person's account or this window. It runs again a moment after any file changes.
 */
function PageFrame({ item, role, provider, threads, activeThreadId, onFocusThread, onPart, onAskRect, prelude, report }: FrameProps) {
  const files = useMemo(() => provider.document.getMap<Y.Text>('files'), [provider])
  // Two frames: the page shown, and its next version loading behind it. The new one takes over once it has
  // loaded and gone to the same place, so an update never blanks the page or throws the person back to its top.
  const frames = useRef<[HTMLIFrameElement | null, HTMLIFrameElement | null]>([null, null])
  const [slots, setSlots] = useState<[string | null, string | null]>([null, null])
  const [front, setFront] = useState<0 | 1>(0)
  const frontRef = useRef<0 | 1>(0)
  frontRef.current = front
  const frame = useMemo(() => ({ get current() { return frames.current[frontRef.current] } }), [])
  const [html, setHtml] = useState<string | null>(null)
  const [run, setRun] = useState(0)
  // How many times the page shown has been replaced (a new version taking over, or run again).
  const [shownVersion, setShownVersion] = useState(0)
  const slotsRef = useRef(slots)
  slotsRef.current = slots
  // The newest page goes in the shown frame the first time, and in the one behind it after that.
  useEffect(() => {
    if (html === null) return
    setSlots((cur) => {
      const f = frontRef.current
      if (cur[f] === null) return f === 0 ? [html, null] : [null, html]
      if (cur[f] === html) return cur
      return f === 0 ? [cur[0], html] : [html, cur[1]]
    })
  }, [html])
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
      void framePage(snapshot, prelude).then((page) => !stale && setHtml(page))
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
  }, [files, prelude])

  // A page run again starts with nothing picked.
  useEffect(() => {
    setErrors([])
    setPicking(false)
    partRect.current = null
    onPart?.(null)
  }, [shownVersion, run, onPart])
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
  useEffect(() => send({ type: 'pick', on: picking, click: !!report }), [picking, send, report])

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

  // An agent's change, shown being built: when an agent writes the files, the page as it comes back
  // is covered part by part and the swarm builds each (as it does a wiki's blocks), over the frame.
  const stage = useRef<HTMLDivElement>(null)
  // Errors of a page still loading behind, before its takeover begins.
  const pendingErrors = useRef<string[]>([])
  const agentWrote = useRef(0)
  const building = useRef<(() => void) | null>(null)
  useEffect(() => {
    const awareness = provider.awareness
    if (!awareness) return
    const seen = new Map<number, number>()
    const onChange = () => {
      for (const [client, state] of awareness.getStates()) {
        const s = state as { user?: { agent?: boolean }; change?: unknown }
        if (!s.user?.agent || typeof s.change !== 'number' || seen.get(client) === s.change) continue
        seen.set(client, s.change)
        agentWrote.current = Date.now()
      }
    }
    awareness.on('change', onChange)
    return () => awareness.off('change', onChange)
  }, [provider])
  useEffect(() => () => building.current?.(), [])
  // An agent's change is built a screenful at a time: the frame keeps the new parts out of sight, moves to the
  // next ones and says where they are; the swarm builds those, each shows as it is finished, then the next.
  const say = useCallback((msg: object) => frame.current?.contentWindow?.postMessage({ folio: true, ...msg }, '*'), [frame])
  const buildParts = useCallback((parts: FramePart[]) => {
    const root = stage.current
    const f = frame.current
    building.current?.()
    if (!root || !f || !parts.length) return say({ type: 'reveal', all: true })
    const at = f.getBoundingClientRect()
    const base = root.getBoundingClientRect()
    const made: HTMLElement[] = []
    const swarmParts = parts.map((p) => {
      const el = document.createElement('div')
      Object.assign(el.style, { position: 'absolute', left: `${at.left - base.left + root.scrollLeft + p.x}px`, top: `${at.top - base.top + root.scrollTop + p.y}px`, width: `${p.w}px`, height: `${p.h}px`, borderRadius: p.radius, pointerEvents: 'none', zIndex: '5' })
      root.appendChild(el)
      made.push(el)
      return { el, label: p.label, built: () => say({ type: 'reveal', ids: [p.id] }) }
    })
    let dropped = false
    const stop = buildWithSwarm(root, swarmParts, item.type === 'report' ? SWARM_INK.report : SWARM_INK.page, () => {
      for (const el of made) el.remove()
      if (building.current === drop) building.current = null
      // These are built: the page moves on to the ones further down.
      if (!dropped) say({ type: 'batch' })
    }, false)
    // Dropped (a newer version took over, the page went away): what still waits is shown at once.
    const drop = () => {
      dropped = true
      stop()
      say({ type: 'reveal', all: true })
    }
    building.current = drop
  }, [item.type, frame, say])

  // The page behind takes over: it is asked to go where the shown one is, then shown in its place.
  const takeover = useRef<{ errors: string[]; timer: number } | null>(null)
  const swap = useCallback((count: number) => {
    const t = takeover.current
    if (!t) return
    window.clearTimeout(t.timer)
    takeover.current = null
    const next: 0 | 1 = frontRef.current === 0 ? 1 : 0
    // What changed waits out of sight in the new page, so nothing new flashes in ahead of the swarm.
    building.current?.()
    frontRef.current = next
    if (count > 0) say({ type: 'batch' })
    setErrors(t.errors)
    setFront(next)
    setShownVersion((n) => n + 1)
    // The page it replaced is let go once the new one is on screen.
    window.setTimeout(() => setSlots((cur) => (frontRef.current === next ? (next === 0 ? [cur[0], null] : [null, cur[1]]) : cur)), 120)
  }, [say])

  useEffect(() => {
    const post = (to: HTMLIFrameElement | null, msg: object) => to?.contentWindow?.postMessage({ folio: true, ...msg }, '*')
    const onMessage = (e: MessageEvent) => {
      const from = frames.current.findIndex((f) => f && e.source === f.contentWindow)
      if (from < 0) return
      const m = frameMessage(e.data)
      if (!m) return
      const shown = frames.current[frontRef.current]
      const behind = frames.current[frontRef.current === 0 ? 1 : 0]

      // ---- the next version, loading behind the page shown ----
      if (from !== frontRef.current) {
        if (m.type === 'error') {
          const where = m.line && latest.current.html ? fileLine(latest.current.html, m.line) : null
          const text = where ? `${m.message} (${where})` : m.message
          if (takeover.current && takeover.current.errors.length < 50 && !takeover.current.errors.includes(text)) takeover.current.errors.push(text)
          else if (!takeover.current) pendingErrors.current.push(text)
        } else if (m.type === 'ready') {
          // It has loaded: the page shown says where it is and what it holds; without an answer, the new one starts at its top.
          if (takeover.current) window.clearTimeout(takeover.current.timer)
          takeover.current = { errors: pendingErrors.current.splice(0), timer: window.setTimeout(() => post(behind, { type: 'adopt', before: null, x: 0, y: 0, inner: [], hash: '' }), 500) }
          post(shown, { type: 'outline' })
        } else if (m.type === 'parts' && takeover.current) swap(m.count)
        return
      }

      // ---- the page shown ----
      if (m.type === 'ready') {
        send({ type: 'marks', marks: latest.current.marks })
        send({ type: 'pick', on: latest.current.picking, click: !!report })
      } else if (m.type === 'batch') {
        buildParts(m.parts)
      } else if (m.type === 'outline') {
        if (!takeover.current) return
        window.clearTimeout(takeover.current.timer)
        // An agent's change is shown being built: the new page says which of its elements are new against these.
        // So is a page that takes over while one is still being built: what was waiting goes on waiting in it.
        const byAgent = Date.now() - agentWrote.current < 10_000 || !!building.current
        if (byAgent) agentWrote.current = 0
        takeover.current.timer = window.setTimeout(() => swap(0), 1500)
        post(behind, { type: 'adopt', before: byAgent ? m.prints : null, x: m.x, y: m.y, inner: m.inner, hash: m.hash })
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
      else if (m.type === 'picked' && (latest.current.picking || report)) {
        setPicking(false)
        latest.current.onPart?.({ path: m.path, label: m.label, html: m.html })
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [send, swap, buildParts, report])
  // The page that took over gets the open comments' pins and the picking state.
  useEffect(() => {
    send({ type: 'marks', marks: latest.current.marks })
    send({ type: 'pick', on: latest.current.picking, click: !!report })
  }, [shownVersion, send, report])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ItemBar itemId={item.id} className="flex h-10 shrink-0 items-center gap-1 border-b px-3">
        <Button size="icon-sm" variant="ghost" className="text-muted-foreground" aria-label="Run again" title="Run again" onClick={() => setRun((n) => n + 1)}>
          <RotateCw />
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
              title={picking ? undefined : 'Select a part'}
            >
              <MousePointerClick /> {picking ? 'Click a part of the page… (Esc to stop)' : <span className="@max-[1100px]/artifact:sr-only">Select a part</span>}
            </Button>
          )}
        </div>
      </ItemBar>
      <div ref={stage} className={cn('relative min-h-0 flex-1 overflow-hidden', phone && 'overflow-auto bg-muted/40 py-6')}>
        <div className={cn('relative', phone ? 'mx-auto h-[844px] w-[390px] overflow-hidden rounded-xl shadow-lg ring-1 ring-border' : 'h-full w-full')}>
          {([0, 1] as const).map((i) =>
            slots[i] === null ? null : (
              <iframe
                key={`${run}-${i}`}
                ref={(el) => {
                  frames.current[i] = el
                }}
                title={item.title}
                srcDoc={slots[i]!}
                // Scripts run, but with no allow-same-origin the page has an origin of its own: no Folio cookies, storage or API.
                sandbox="allow-scripts allow-forms allow-modals allow-popups"
                // The one behind loads at the same size, unseen, until it takes over.
                className={cn('absolute inset-0 block h-full w-full border-0 bg-white', i !== front && 'invisible pointer-events-none')}
                aria-hidden={i !== front}
              />
            ),
          )}
        </div>
      </div>
    </div>
  )
}
