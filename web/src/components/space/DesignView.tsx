import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { DndContext, type DragEndEvent } from '@dnd-kit/core'
import { type ReactZoomPanPinchRef, TransformComponent, TransformWrapper } from 'react-zoom-pan-pinch'
import { Maximize, Minus, Play, Plus } from 'lucide-react'
import { toast } from 'sonner'
import {
  boardSpan, type CanvasIndex, compose, type ComposeContext, componentName, componentPath, COMPONENTS_DIR, INDEX, strip, TOKENS,
} from '@shared/design-compose'
import { setInlineStyles } from '@shared/design-style'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ApiError, api, atLeast, type Item, type Role, type Thread } from '@/lib/api'
import { Artboard } from './design/Artboard'
import { BoardPanel } from './design/BoardPanel'
import { Inspector } from './design/Inspector'
import { boxOf, EDITOR_CSS, elementAt, labelOf, parse, pathOf, pickTarget, storedCopy } from './design/lib'
import { PreviewDialog } from './design/PreviewDialog'
import { SystemPanel } from './design/SystemPanel'

type DesignFile = { path: string; content: string; version: number }
export type DesignData = {
  files: DesignFile[]
  context: { tokensCss: string; fontHref: string | null; icons: Record<string, string> }
  variables: Record<string, string>
  modes: string[]
  tokenProblem: string | null
}
export type DesignSelection = { board: string; path: string; label: string }
type Mutation = (doc: Document) => void
type JsonMutation = (json: never) => void
type FileState = { version: number; content: string; pending: Array<Mutation | JsonMutation>; saving: boolean; timer?: ReturnType<typeof setTimeout> }

const isJson = (path: string) => path === INDEX || path === TOKENS
const frameKey = (path: string, i: number) => `${path}::${i}`

const PRESETS = [
  { name: 'Desktop', w: 1440, h: 900, kind: 'page' as const },
  { name: 'Tablet', w: 834, h: 1194, kind: 'screen' as const },
  { name: 'Phone', w: 390, h: 844, kind: 'screen' as const },
  { name: 'Social post', w: 1080, h: 1350, kind: 'screen' as const },
]

const blankBoard = (title: string, h: number) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<style>body{margin:0;background:var(--color-bg);color:var(--color-ink)}</style>
</head>
<body>
<main style="box-sizing: border-box; min-height: ${h}px; padding: 48px; display: flex; flex-direction: column; gap: 16px">
<h1 class="text-h2" style="margin: 0">${title}</h1>
</main>
</body>
</html>
`

/**
 * A design canvas: artboards (each a static HTML file, built on the design's tokens and components)
 * on a pan/zoom canvas. Select an element to edit its inline styles, double-click text to retype it.
 * Every save names the version it was based on; if someone saved first, this person's pending edits
 * are replayed on the newer file.
 */
export function DesignView({ item, role, activeThread, onSelection }: {
  item: Item
  role: Role
  activeThread: Thread | null
  onSelection: (sel: DesignSelection | null) => void
}) {
  const canEdit = atLeast(role, 'edit')
  const query = useQuery({ queryKey: ['design', item.id], queryFn: () => api.get<DesignData>(`/items/${item.id}/design`) })
  const store = useRef<Record<string, FileState>>({})
  const frames = useRef<Record<string, HTMLIFrameElement | null>>({})
  const zoom = useRef<ReactZoomPanPinchRef | null>(null)
  const [, setTick] = useState(0)
  const rerender = () => setTick((t) => t + 1)
  const [nonce, setNonce] = useState<Record<string, number>>({})
  const [selected, setSelected] = useState<{ board: string; path: string } | null>(null)
  const [activeBoard, setActiveBoard] = useState<string | null>(null)
  const [scale, setScale] = useState(0.4)
  const [tab, setTab] = useState<'design' | 'system'>('design')
  const [preview, setPreview] = useState<string | null>(null)
  const [extraIcons, setExtraIcons] = useState<Record<string, string>>({})
  const selectedRef = useRef(selected)
  selectedRef.current = selected

  const reload = (path: string) => setNonce((n) => ({ ...n, [path]: (n[path] ?? 0) + 1 }))

  // Take in files from the server: first load, other people's saves, agent writes.
  useEffect(() => {
    const files = query.data?.files
    if (!files) return
    for (const f of files) {
      const s = store.current[f.path]
      if (!s) store.current[f.path] = { version: f.version, content: f.content, pending: [], saving: false }
      else if (f.version > s.version && !s.pending.length && !s.saving) {
        Object.assign(s, { version: f.version, content: f.content })
        if (f.path.endsWith('.html') && !componentName(f.path)) reload(f.path)
        if (componentName(f.path)) reload(f.path)
      }
    }
    for (const path of Object.keys(store.current)) if (!files.some((f) => f.path === path)) delete store.current[path]
    rerender()
  }, [query.data])

  const index: CanvasIndex | null = store.current[INDEX] ? JSON.parse(store.current[INDEX].content) : null

  // What every frame is composed with. Components come from the local copies, so edits to a main
  // component show in its instances at once.
  const componentSources = Object.entries(store.current).filter(([p]) => componentName(p)).map(([p, s]) => `${p}\u0000${s.content}`).join('\u0001')
  const serverCtx = query.data?.context
  const ctx = useMemo<ComposeContext>(() => ({
    tokensCss: serverCtx?.tokensCss ?? '',
    fontHref: serverCtx?.fontHref ?? null,
    icons: { ...serverCtx?.icons, ...extraIcons },
    components: Object.fromEntries(componentSources ? componentSources.split('\u0001').map((e) => {
      const [p, content] = e.split('\u0000')
      return [componentName(p)!, content]
    }) : []),
  }), [serverCtx, extraIcons, componentSources])
  const ctxRef = useRef(ctx)
  ctxRef.current = ctx

  const framesOfBoard = useCallback((path: string) => Object.entries(frames.current).filter(([k, f]) => k.startsWith(`${path}::`) && f?.contentDocument).map(([k, f]) => ({ key: k, doc: f!.contentDocument! })), [])
  const indexRef = useRef(index)
  indexRef.current = index
  const themeOf = useCallback((key: string) => {
    const [path, i] = key.split('::')
    const b = indexRef.current?.boards[path]
    return Number(i) === 0 ? (b?.theme ?? null) : (b?.viewports?.[Number(i) - 1]?.theme ?? b?.theme ?? null)
  }, [])

  const markSelection = useCallback(() => {
    const sel = selectedRef.current
    for (const [key, frame] of Object.entries(frames.current)) {
      const doc = frame?.contentDocument
      if (!doc) continue
      doc.querySelectorAll('[data-folio-sel]').forEach((n) => n.removeAttribute('data-folio-sel'))
      if (sel && key.startsWith(`${sel.board}::`)) {
        const el = elementAt(doc, sel.path)
        if (el) boxOf(el).setAttribute('data-folio-sel', '')
      }
    }
  }, [])

  // Tokens, fonts, icons or a component changed: bring every open frame up to date in place.
  useEffect(() => {
    for (const [key, frame] of Object.entries(frames.current)) {
      const doc = frame?.contentDocument
      if (doc?.body) compose(doc, ctx, parse, themeOf(key))
    }
    markSelection()
  }, [ctx, themeOf, markSelection])

  const save = useCallback(async (path: string): Promise<void> => {
    const s = store.current[path]
    if (!s || s.saving || !s.pending.length) return
    s.saving = true
    const sent = s.pending.length
    try {
      const res = await api.put<{ version: number }>(`/items/${item.id}/design/files/${encodeURIComponent(path)}`, { content: s.content, base: s.version })
      s.version = res.version
      s.pending.splice(0, sent)
    } catch (err) {
      const stale = err instanceof ApiError && err.status === 409 ? (err.data as { stale?: Array<{ content: string | null; version: number | null }> }).stale?.[0] : null
      if (!stale || stale.content === null || stale.version === null) {
        // Refused (e.g. tokens that do not build): drop this person's edits and show the file as saved.
        toast.error((err as Error).message)
        s.pending = []
        const fresh = (await query.refetch()).data?.files.find((f) => f.path === path)
        if (fresh) Object.assign(s, { version: fresh.version, content: fresh.content })
        if (path.endsWith('.html')) reload(path)
        rerender()
        return
      }
      // Someone saved first: replay this person's edits on their version, then try again.
      if (isJson(path)) {
        const json = JSON.parse(stale.content)
        for (const m of s.pending) (m as (j: unknown) => void)(json)
        Object.assign(s, { version: stale.version, content: JSON.stringify(json, null, 2) })
      } else {
        const doc = parse(stale.content)
        for (const m of s.pending) (m as Mutation)(doc)
        Object.assign(s, { version: stale.version, content: strip(doc) })
        reload(path)
      }
      rerender()
    } finally {
      s.saving = false
    }
    if (s.pending.length) return save(path)
  }, [item.id, query])

  const queue = useCallback((path: string, delay = 300) => {
    const s = store.current[path]
    clearTimeout(s.timer)
    s.timer = setTimeout(() => void save(path), delay)
    rerender()
  }, [save])

  /** Applies an edit to every open frame of an artboard now, and queues it for saving. */
  const mutate = useCallback((board: string, m: Mutation) => {
    const s = store.current[board]
    const open = framesOfBoard(board)
    if (!s || !open.length || !canEdit) return
    for (const { key, doc } of open) {
      m(doc)
      compose(doc, ctxRef.current, parse, themeOf(key))
    }
    s.content = strip(open.find((f) => f.key === frameKey(board, 0))?.doc ?? open[0].doc)
    s.pending.push(m)
    queue(board)
    markSelection()
  }, [canEdit, framesOfBoard, themeOf, queue, markSelection])

  /** Changes canvas.json or tokens.json; the change replays on a newer version if someone saved first. */
  const mutateJson = useCallback(<T,>(path: string, m: (json: T) => void, delay = 300) => {
    const s = store.current[path]
    if (!s || !canEdit) return
    const json = JSON.parse(s.content || '{}') as T
    m(json)
    s.content = JSON.stringify(json, null, 2)
    s.pending.push(m as JsonMutation)
    queue(path, delay)
  }, [canEdit, queue])

  const editIndex = useCallback((m: (idx: CanvasIndex) => void) => mutateJson<CanvasIndex>(INDEX, m, 0), [mutateJson])

  // Wire a frame: hover outline, click to select, double-click to retype text.
  const attach = useCallback((board: string, i: number) => {
    const doc = frames.current[frameKey(board, i)]?.contentDocument
    if (!doc?.body) return
    const style = doc.createElement('style')
    style.setAttribute('data-folio-editor', '')
    style.textContent = EDITOR_CSS
    doc.head.appendChild(style)
    let hover: Element | null = null
    doc.addEventListener('mouseover', (e) => {
      hover?.removeAttribute('data-folio-hover')
      const t = pickTarget(e.target as Element)
      hover = t === doc.body || t === doc.documentElement ? null : boxOf(t)
      hover?.setAttribute('data-folio-hover', '')
    })
    doc.addEventListener('mouseleave', () => hover?.removeAttribute('data-folio-hover'))
    // A scroll or pinch over an artboard goes to its frame, not the canvas: hand it to the canvas, at the
    // same point on screen, so the canvas pans and zooms the same over an artboard as beside one.
    doc.addEventListener(
      'wheel',
      (e) => {
        const frame = frames.current[frameKey(board, i)]
        const wrap = zoom.current?.instance.wrapperComponent
        if (!frame || !wrap) return
        e.preventDefault()
        const r = frame.getBoundingClientRect()
        const k = r.width / (frame.offsetWidth || r.width)
        wrap.dispatchEvent(new WheelEvent('wheel', {
          clientX: r.left + e.clientX * k, clientY: r.top + e.clientY * k,
          deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode,
          ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altKey: e.altKey,
          bubbles: true, cancelable: true,
        }))
      },
      { passive: false },
    )
    doc.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).isContentEditable) return
      e.preventDefault()
      const el = pickTarget(e.target as Element)
      setActiveBoard(board)
      setTab('design')
      setSelected(el === doc.body || el === doc.documentElement ? null : { board, path: pathOf(el, doc.body) })
    })
    if (canEdit) {
      doc.addEventListener('dblclick', (e) => {
        const el = e.target as HTMLElement
        if (pickTarget(el) !== el || el.children.length || !el.textContent?.trim()) return
        el.contentEditable = 'true'
        el.focus()
        el.addEventListener('blur', () => {
          el.removeAttribute('contenteditable')
          const p = pathOf(el, doc.body)
          const text = el.textContent ?? ''
          mutate(board, (d) => {
            const t = elementAt(d, p)
            if (t) t.textContent = text
          })
        }, { once: true })
      })
    }
    markSelection()
  }, [canEdit, mutate, markSelection])

  // The comment target follows the selection.
  useEffect(() => {
    markSelection()
    const doc = selected ? frames.current[frameKey(selected.board, 0)]?.contentDocument : null
    const el = selected && doc ? elementAt(doc, selected.path) : null
    onSelection(selected && el ? { ...selected, label: labelOf(el) } : null)
  }, [selected, onSelection, nonce, markSelection])

  // Opening an element's comment selects it and brings its artboard into view.
  useEffect(() => {
    const a = activeThread?.anchor
    if (a?.kind !== 'element') return
    setSelected({ board: a.board, path: a.path })
    setActiveBoard(a.board)
    setTab('design')
    const node = document.getElementById(`board-${item.id}-${a.board}`)
    if (node) void zoom.current?.zoomToElement(node, undefined, 400)
  }, [activeThread, item.id])

  const onDragEnd = (e: DragEndEvent) => {
    if (!index || !canEdit) return
    const path = String(e.active.id)
    const b = index.boards[path]
    if (!b || (!e.delta.x && !e.delta.y)) return
    const x = Math.round(b.x + e.delta.x / scale)
    const y = Math.round(b.y + e.delta.y / scale)
    editIndex((idx) => {
      if (idx.boards[path]) Object.assign(idx.boards[path], { x, y })
    })
  }

  async function addFile(path: string, html: string, board: { w: number; h: number; title?: string; kind?: 'screen' | 'page' }) {
    try {
      const res = await api.put<{ version: number }>(`/items/${item.id}/design/files/${encodeURIComponent(path)}`, { content: html, base: null, board })
      store.current[path] = { version: res.version, content: html, pending: [], saving: false }
      await query.refetch()
      setActiveBoard(path)
      return true
    } catch (err) {
      toast.error((err as Error).message)
      return false
    }
  }

  function addBoard(preset: (typeof PRESETS)[number]) {
    let n = 1
    const name = () => `${preset.name.replace(/\s+/g, '-')}${n === 1 ? '' : `-${n}`}.html`
    while (store.current[name()]) n++
    void addFile(name(), blankBoard(preset.name, preset.h), { w: preset.w, h: preset.h, title: preset.name, kind: preset.kind })
  }

  /** Turns the selected element into a component: its markup becomes the main file, it becomes an instance. */
  async function makeComponent(board: string, path: string, name: string) {
    const doc = frames.current[frameKey(board, 0)]?.contentDocument
    const el = doc ? elementAt(doc, path) : null
    if (!el) return
    if (store.current[componentPath(name)]) return toast.error(`There is already a component called ${name}.`)
    const r = boxOf(el).getBoundingClientRect()
    const html = `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n</head>\n<body>\n${storedCopy(el).outerHTML}\n</body>\n</html>\n`
    const ok = await addFile(componentPath(name), html, { w: Math.max(40, Math.ceil(r.width)), h: Math.max(40, Math.ceil(r.height)), title: name })
    if (!ok) return
    mutate(board, (d) => {
      const t = elementAt(d, path)
      if (!t) return
      const host = d.createElement('x-component')
      host.setAttribute('name', name)
      t.replaceWith(host)
    })
    setActiveBoard(board)
  }

  /** Replaces an instance with a plain copy of what it renders. */
  function detach(board: string, path: string) {
    const doc = frames.current[frameKey(board, 0)]?.contentDocument
    const root = doc ? elementAt(doc, path)?.firstElementChild : null
    if (!root) return
    const html = storedCopy(root).outerHTML
    mutate(board, (d) => {
      const host = elementAt(d, path)
      if (!host) return
      const t = d.createElement('template')
      t.innerHTML = html
      if (t.content.firstElementChild) host.replaceWith(t.content.firstElementChild)
    })
  }

  // Frames the artboards themselves (names included), not the canvas around them: the zoom buttons zoom
  // about the middle of the view, so the artboards stay in the middle as people zoom in and out.
  const fit = () => {
    const z = zoom.current
    const wrap = z?.instance.wrapperComponent
    const nodes = [...document.querySelectorAll<HTMLElement>(`[id^="board-${item.id}-"]`)]
    if (!z || !wrap || !nodes.length) return
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const n of nodes) {
      const r = n.getBoundingClientRect()
      const a = z.clientToContent(r.left, r.top)
      const b = z.clientToContent(r.right, r.bottom)
      ;[x0, y0, x1, y1] = [Math.min(x0, a.x), Math.min(y0, a.y), Math.max(x1, b.x), Math.max(y1, b.y)]
    }
    const view = wrap.getBoundingClientRect()
    const pad = 48
    const s = Math.max(0.03, Math.min(1, (view.width - pad * 2) / (x1 - x0), (view.height - pad * 2) / (y1 - y0)))
    void z.setTransform(view.width / 2 - ((x0 + x1) / 2) * s, view.height / 2 - ((y0 + y1) / 2) * s, s, 300)
  }

  const showBoard = (path: string) => {
    setActiveBoard(path)
    setSelected(null)
    setTab('design')
    const node = document.getElementById(`board-${item.id}-${path}`)
    if (node) void zoom.current?.zoomToElement(node, undefined, 400)
  }

  const selDoc = selected ? frames.current[frameKey(selected.board, 0)]?.contentDocument : null
  const selectedEl = selected && selDoc ? elementAt(selDoc, selected.path) : null
  const panelBoard = selected?.board ?? activeBoard

  if (query.isError) return <div className="grid h-full place-items-center text-sm text-destructive">{(query.error as Error).message}</div>
  if (!index) return <div className="grid h-full place-items-center text-sm text-muted-foreground">Loading design…</div>
  const boards = Object.values(index.boards)
  const left = Math.min(0, ...boards.map((b) => b.x)) - 120
  const top = Math.min(0, ...boards.map((b) => b.y)) - 120
  const width = Math.max(800, ...boards.map((b) => b.x + boardSpan(b))) - left + 200
  const height = Math.max(600, ...boards.map((b) => b.y + b.h)) - top + 200
  const boardFiles = index.order.filter((p) => !p.startsWith(COMPONENTS_DIR))
  const data = query.data!

  return (
    <div className="grid h-full min-h-0" style={{ gridTemplateColumns: 'minmax(0,1fr) 18rem' }}>
      <div className="relative min-h-0 overflow-hidden bg-[#e9e9ec]" style={{ backgroundImage: 'radial-gradient(#c9c9cf 1px, transparent 1px)', backgroundSize: '20px 20px' }}>
        <div className="absolute top-3 left-3 z-10 flex items-center gap-1 rounded-lg border bg-background p-1 shadow-sm">
          <Button size="icon-xs" variant="ghost" aria-label="Zoom out" onClick={() => zoom.current?.zoomOut(0.3)}><Minus /></Button>
          <span className="w-11 text-center text-xs tabular-nums">{Math.round(scale * 100)}%</span>
          <Button size="icon-xs" variant="ghost" aria-label="Zoom in" onClick={() => zoom.current?.zoomIn(0.3)}><Plus /></Button>
          <Button size="icon-xs" variant="ghost" aria-label="Fit" onClick={fit}><Maximize /></Button>
          {canEdit && (
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button size="xs" variant="ghost" />}>
                <Plus /> Artboard
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-48">
                {PRESETS.map((p) => (
                  <DropdownMenuItem key={p.name} onClick={() => addBoard(p)}>
                    {p.name} <span className="ml-auto text-xs text-muted-foreground">{p.w}×{p.h}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          <Button size="xs" variant="ghost" disabled={!boardFiles.length} onClick={() => setPreview(panelBoard && !componentName(panelBoard) ? panelBoard : boardFiles[0])}>
            <Play /> Preview
          </Button>
        </div>
        <TransformWrapper
          ref={zoom}
          initialScale={0.4}
          minScale={0.03}
          maxScale={4}
          limitToBounds={false}
          panning={{ excluded: ['board-strip'] }}
          // As in design tools: scrolling (a wheel, two fingers) moves the canvas; a pinch or Ctrl + scroll zooms.
          wheel={{ wheelDisabled: true }}
          trackPadPanning={{ disabled: false }}
          doubleClick={{ disabled: true }}
          onTransform={(_, s) => setScale(s.scale)}
          onInit={() => setTimeout(fit, 150)}
        >
          <TransformComponent wrapperStyle={{ width: '100%', height: '100%' }}>
            <DndContext onDragEnd={onDragEnd}>
              <div id={`canvas-${item.id}`} className="relative" style={{ width, height }}>
                {index.order.map((path) => {
                  const b = index.boards[path]
                  const f = store.current[path]
                  if (!b || !f) return null
                  return (
                    <Artboard
                      key={path}
                      id={`board-${item.id}-${path}`}
                      path={path}
                      board={b}
                      origin={{ x: left, y: top }}
                      scale={scale}
                      draggable={canEdit}
                      active={panelBoard === path}
                      source={f.content}
                      ctx={ctx}
                      reloadKey={nonce[path] ?? 0}
                      frameRef={(i, el) => { frames.current[frameKey(path, i)] = el }}
                      onLoad={(i) => attach(path, i)}
                      onActivate={() => { setActiveBoard(path); setSelected(null); setTab('design') }}
                    />
                  )
                })}
              </div>
            </DndContext>
          </TransformComponent>
        </TransformWrapper>
      </div>

      <aside data-ask-avoid className="flex min-h-0 flex-col border-l bg-background">
        <div className="border-b p-2">
          <Tabs value={tab} onValueChange={(v) => setTab(v as 'design' | 'system')}>
            <TabsList className="w-full">
              <TabsTrigger value="design">Design</TabsTrigger>
              <TabsTrigger value="system">System</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        <ScrollArea className="min-h-0 flex-1">
          {tab === 'system' ? (
            <SystemPanel
              tokens={store.current[TOKENS]?.content ?? '{}'}
              data={data}
              canEdit={canEdit}
              onChange={(m) => mutateJson(TOKENS, m)}
              onReplace={(json) => mutateJson<Record<string, unknown>>(TOKENS, (t) => {
                for (const k of Object.keys(t)) delete t[k]
                Object.assign(t, json)
              }, 0)}
            />
          ) : selected && selectedEl ? (
            <Inspector
              key={`${selected.board}:${selected.path}:${nonce[selected.board] ?? 0}`}
              el={selectedEl}
              spaceId={item.space_id}
              boards={boardFiles}
              components={ctx.components}
              variables={data.variables}
              canEdit={canEdit}
              onStyle={(prop, value) => {
                try {
                  setInlineStyles(selectedEl.getAttribute('style') ?? '', { [prop]: value })
                } catch (err) {
                  toast.error((err as Error).message)
                  return
                }
                mutate(selected.board, (d) => {
                  const t = elementAt(d, selected.path)
                  if (!t) return
                  const next = setInlineStyles(t.getAttribute('style') ?? '', { [prop]: value })
                  if (next) t.setAttribute('style', next)
                  else t.removeAttribute('style')
                })
              }}
              onAttr={(name, value) => mutate(selected.board, (d) => {
                const t = elementAt(d, selected.path)
                if (!t) return
                if (value === null) t.removeAttribute(name)
                else t.setAttribute(name, value)
              })}
              onText={(text) => mutate(selected.board, (d) => {
                const t = elementAt(d, selected.path)
                if (t) t.textContent = text
              })}
              onIcon={(name, svg) => {
                setExtraIcons((x) => ({ ...x, [name]: svg }))
                ctxRef.current = { ...ctxRef.current, icons: { ...ctxRef.current.icons, [name]: svg } }
                mutate(selected.board, (d) => elementAt(d, selected.path)?.setAttribute('name', name))
              }}
              onDuplicate={() => mutate(selected.board, (d) => {
                const t = elementAt(d, selected.path)
                t?.after(t.cloneNode(true))
              })}
              onMove={(dir) => {
                const parts = selected.path.split('/')
                const i = Number(parts.at(-1))
                const sibling = elementAt(selDoc!, [...parts.slice(0, -1), String(i + dir)].join('/'))
                if (!sibling) return
                mutate(selected.board, (d) => {
                  const t = elementAt(d, selected.path)
                  const s = elementAt(d, [...parts.slice(0, -1), String(i + dir)].join('/'))
                  if (t && s) (dir < 0 ? s.before(t) : s.after(t))
                })
                setSelected({ board: selected.board, path: [...parts.slice(0, -1), String(i + dir)].join('/') })
              }}
              onDelete={() => {
                mutate(selected.board, (d) => elementAt(d, selected.path)?.remove())
                setSelected(null)
              }}
              onMakeComponent={(name) => void makeComponent(selected.board, selected.path, name)}
              onDetach={() => detach(selected.board, selected.path)}
              onOpenComponent={(name) => showBoard(componentPath(name))}
            />
          ) : panelBoard && index.boards[panelBoard] ? (
            <BoardPanel
              itemId={item.id}
              path={panelBoard}
              board={index.boards[panelBoard]}
              modes={data.modes}
              canEdit={canEdit}
              frameDoc={(i) => frames.current[frameKey(panelBoard, i)]?.contentDocument ?? null}
              onChange={(patch) => editIndex((idx) => {
                if (idx.boards[panelBoard]) Object.assign(idx.boards[panelBoard], patch)
              })}
              onPreview={() => setPreview(panelBoard)}
            />
          ) : (
            <p className="p-4 text-sm text-muted-foreground">
              Click an artboard, or an element inside one, to see its properties. Double-click text to retype it. The System tab holds the colors, fonts and type styles every artboard uses.
            </p>
          )}
        </ScrollArea>
      </aside>

      {preview && (
        <PreviewDialog
          start={preview}
          index={index}
          sources={Object.fromEntries(boardFiles.map((p) => [p, store.current[p]?.content ?? '']))}
          ctx={ctx}
          modes={data.modes}
          onClose={() => setPreview(null)}
        />
      )}
    </div>
  )
}
