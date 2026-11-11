/**
 * A whiteboard: an endless canvas of shapes, sticky notes, text, arrows, pen strokes, pictures and
 * sections that people arrange together, drawn by Excalidraw. Everyone on the board sees the others'
 * cursors and selections, and an agent's cursor while it writes. The board lives in its live channel
 * (board.<id>, kept in step by whiteboard/sync.ts). Comments are on elements: pick one (or drag a box
 * round several) and comment, or ask an agent about it.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { HocuspocusProvider } from '@hocuspocus/provider'
import { CaptureUpdateAction, convertToExcalidrawElements, Excalidraw, getCommonBounds, restoreElements } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AppState, BinaryFileData, ExcalidrawImperativeAPI, ExcalidrawInitialDataState } from '@excalidraw/excalidraw/types'
import { useQuery } from '@tanstack/react-query'
import { MessageSquare } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { api, atLeast, type Item, type Role, type Thread } from '@/lib/api'
import { buildWithSwarm, SWARM_INK } from '@/lib/agentSwarm'
import { openChannel } from '@/lib/collab'
import { BoardBar, StyleBar, useBoardView } from './whiteboard/BoardBar'
import { shortcut } from './whiteboard/commands'
import { BoardSync, fileData } from './whiteboard/sync'

// Excalidraw's fonts come from this site (scripts/excalidraw-assets.mjs copies them), not a CDN.
;(window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = '/excalidraw/'

/** What a new comment or a question to an agent would be on: elements, by id, and what to call them. */
export type WhiteboardSelection = { ids: string[]; label: string }

type Stored = { elements: ExcalidrawElement[]; files: Record<string, { mimeType: string; url: string }> }

/** How new things look: clean lines, Nunito (as agents' text), a grid to line things up on. */
const LOOK: Partial<AppState> = {
  currentItemFontFamily: 6,
  currentItemRoughness: 0,
  currentItemStrokeWidth: 1,
  currentItemRoundness: 'round',
  gridModeEnabled: true,
  gridSize: 20,
  gridStep: 5,
}

const NOTE_FILL = '#ffec99'

/** The light or dark set of whatever the board sits in. */
function useThemeOf() {
  const ref = useRef<HTMLDivElement>(null)
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  useLayoutEffect(() => setTheme(ref.current?.closest('.dark') ? 'dark' : 'light'), [])
  return [ref, theme] as const
}

/** An element's words, else what it is: for "Comment on …" and the ask box. */
function nameOf(el: ExcalidrawElement, all: Map<string, ExcalidrawElement>) {
  const labelId = el.boundElements?.find((b) => b.type === 'text')?.id
  const words = el.type === 'text' ? el.originalText : labelId ? (all.get(labelId) as { originalText?: string } | undefined)?.originalText : el.type === 'frame' ? el.name : null
  if (words?.trim()) {
    const one = words.replace(/\s+/g, ' ').trim()
    return one.length > 40 ? `${one.slice(0, 40)}…` : one
  }
  if (el.customData?.note) return 'Note'
  const kinds: Record<string, string> = { rectangle: 'Box', ellipse: 'Ellipse', diamond: 'Diamond', arrow: 'Arrow', line: 'Line', freedraw: 'Drawing', image: 'Picture', frame: 'Section', text: 'Text', embeddable: 'Embed' }
  return kinds[el.type] ?? 'Element'
}

/** An element's own words: a text's, or the label on a box. */
function wordsOf(el: ExcalidrawElement, all: Map<string, ExcalidrawElement>) {
  if (el.type === 'text') return el.originalText
  const labelId = el.boundElements?.find((b) => b.type === 'text')?.id
  return labelId ? ((all.get(labelId) as { originalText?: string } | undefined)?.originalText ?? '') : ''
}

/**
 * What an agent writes on the board, shown being built: the server names the elements each change
 * wrote (in its awareness state, beside its cursor), and a frame is built over each of them, in the
 * order written, with its words typed in.
 */
function BoardSwarm({ excalidraw, provider }: { excalidraw: ExcalidrawImperativeAPI; provider: HocuspocusProvider }) {
  const layer = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const awareness = provider.awareness
    if (!awareness) return
    const seen = new Map<number, number>()
    const stops: Array<() => void> = []
    const timers: number[] = []
    // Changes made before the board opened are drawn already.
    for (const [client, state] of awareness.getStates()) {
      const change = (state as { change?: unknown }).change
      if (typeof change === 'number') seen.set(client, change)
    }
    const build = (ids: string[], tries: number, moved = false) => {
      const root = layer.current
      if (!root) return
      const all = new Map(excalidraw.getSceneElements().map((e) => [e.id, e]))
      // A label is built with the box it is on.
      const wanted = [...new Set(ids.map((id) => all.get(id)).flatMap((e) => (e ? [e.type === 'text' && e.containerId ? e.containerId : e.id] : [])))]
      const els = wanted.flatMap((id) => (all.get(id) ? [all.get(id)!] : []))
      // The elements arrive in their own message, just after the agent's cursor: wait for them.
      if (els.length < new Set(ids).size && tries < 10) {
        timers.push(window.setTimeout(() => build(ids, tries + 1), 100))
        return
      }
      if (!els.length) return
      const st = excalidraw.getAppState()
      const z = st.zoom.value
      // Written out of view: the board goes there first, as it follows the agent's cursor.
      const [x1, y1, x2, y2] = getCommonBounds(els)
      const seen = (x1 + st.scrollX) * z >= 0 && (y1 + st.scrollY) * z >= 0 && (x2 + st.scrollX) * z <= st.width && (y2 + st.scrollY) * z <= st.height
      if (!seen && !moved) {
        excalidraw.scrollToContent(els, { fitToViewport: true, viewportZoomFactor: 0.8, animate: true, duration: 300 })
        timers.push(window.setTimeout(() => build(ids, tries, true), 380))
        return
      }
      const made: HTMLElement[] = []
      const parts = els.map((el) => {
        const box = document.createElement('div')
        const fontSize = (el as { fontSize?: number }).fontSize ?? 20
        Object.assign(box.style, {
          position: 'absolute',
          left: `${(el.x + st.scrollX) * z}px`,
          top: `${(el.y + st.scrollY) * z}px`,
          width: `${Math.max(el.width, 4) * z}px`,
          height: `${Math.max(el.height, 4) * z}px`,
          display: 'grid',
          placeItems: 'center',
          textAlign: 'center',
          color: 'transparent',
          font: `${fontSize * z}px Nunito, sans-serif`,
          overflow: 'hidden',
        })
        box.textContent = wordsOf(el, all)
        root.appendChild(box)
        made.push(box)
        return { el: box, label: nameOf(el, all) }
      })
      stops.push(buildWithSwarm(root, parts, SWARM_INK.whiteboard, () => made.forEach((m) => m.remove()), false))
    }
    const onChange = () => {
      for (const [client, state] of awareness.getStates()) {
        const s = state as { user?: { agent?: boolean }; wrote?: unknown; change?: unknown }
        if (!s.user?.agent || typeof s.change !== 'number' || !Array.isArray(s.wrote) || seen.get(client) === s.change) continue
        seen.set(client, s.change)
        const ids = s.wrote.filter((x): x is string => typeof x === 'string')
        timers.push(window.setTimeout(() => build(ids, 0), 60))
      }
    }
    awareness.on('change', onChange)
    return () => {
      awareness.off('change', onChange)
      for (const t of timers) clearTimeout(t)
      for (const stop of stops) stop()
    }
  }, [excalidraw, provider])
  return <div ref={layer} className="pointer-events-none absolute inset-0 z-[4] overflow-hidden" aria-hidden />
}

/** The selection as people mean it: a label picked means the box it is on. */
function picked(elements: readonly ExcalidrawElement[], ids: string[]) {
  const all = new Map(elements.map((e) => [e.id, e]))
  const out = new Set<string>()
  for (const id of ids) {
    const el = all.get(id)
    if (!el || el.isDeleted) continue
    out.add(el.type === 'text' && el.containerId ? el.containerId : el.id)
  }
  const list = [...out].flatMap((id) => (all.get(id) ? [all.get(id)!] : []))
  if (!list.length) return null
  const first = nameOf(list[0], all)
  return { ids: list.map((e) => e.id), label: list.length === 1 ? first : `${first} and ${list.length - 1} more`, elements: list }
}

/**
 * Resolves once Excalidraw has loaded its starting scene: until then anything put on the canvas is
 * replaced by its initialData.
 */
function whenLoaded(excalidraw: ExcalidrawImperativeAPI) {
  return new Promise<void>((resolve) => {
    let frameId = 0
    const check = () => {
      if (excalidraw.getAppState().isLoading) frameId = requestAnimationFrame(check)
      else resolve()
    }
    check()
    return () => cancelAnimationFrame(frameId)
  })
}

/** Fits elements (or an area) into the canvas. */
function fit(excalidraw: ExcalidrawImperativeAPI, area: { x: number; y: number; w: number; h: number } | null, pad = 48) {
  const st = excalidraw.getAppState()
  let box = area
  if (!box) {
    const shown = excalidraw.getSceneElements()
    if (!shown.length) return
    const [x1, y1, x2, y2] = getCommonBounds(shown)
    box = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
  }
  const zoom = Math.min(Math.max(Math.min((st.width - pad * 2) / Math.max(box.w, 1), (st.height - pad * 2) / Math.max(box.h, 1)), 0.1), 2)
  excalidraw.updateScene({
    appState: {
      zoom: { value: zoom as AppState['zoom']['value'] },
      scrollX: st.width / 2 / zoom - (box.x + box.w / 2),
      scrollY: st.height / 2 / zoom - (box.y + box.h / 2),
    },
    captureUpdate: CaptureUpdateAction.NEVER,
  })
}

export type WhiteboardViewProps = {
  item: Item
  role: Role
  me?: { id: string; name: string; color: string }
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (selection: WhiteboardSelection | null) => void
  /** Where the selection is on screen, for the ask box over it. */
  onAskRect?: (fn: (() => DOMRect | null) | null) => void
  /** Drawn for a screenshot: read once, the whole board (or `area`) fitted in, nothing to click. */
  render?: boolean
  area?: string | null
  onReady?: () => void
}

/** Opens the board's live channel; the canvas starts once the first sync has arrived. */
function useBoardChannel(itemId: string, on: boolean) {
  const [state, setState] = useState<{ provider: HocuspocusProvider; synced: boolean } | null>(null)
  useEffect(() => {
    if (!on) return
    const provider = openChannel(`board.${itemId}`, { onSynced: () => setState((s) => (s ? { ...s, synced: true } : s)) })
    setState({ provider, synced: false })
    return () => {
      provider.destroy()
      setState(null)
    }
  }, [itemId, on])
  return state?.synced ? state.provider : null
}

const Loading = () => (
  <div className="grid h-full place-items-center bg-background">
    <Skeleton className="h-2/3 w-2/3" />
  </div>
)

export function WhiteboardView(props: WhiteboardViewProps) {
  const provider = useBoardChannel(props.item.id, !props.render)
  if (props.render) return <RenderBoard item={props.item} area={props.area ?? null} onReady={props.onReady} />
  return <div className="relative h-full w-full">{provider ? <LiveBoard key={props.item.id} {...props} provider={provider} /> : <Loading />}</div>
}

/** The board people work on, live. */
function LiveBoard({ item, role, me, provider, threads, activeThreadId, onFocusThread, onSelection, onAskRect }: WhiteboardViewProps & { provider: HocuspocusProvider }) {
  const canEdit = atLeast(role, 'edit')
  const [frame, theme] = useThemeOf()
  const [excalidraw, setExcalidraw] = useState<ExcalidrawImperativeAPI | null>(null)
  const sync = useRef<BoardSync | null>(null)
  // What a viewer or commenter picked by clicking (Excalidraw's view mode selects nothing itself).
  const [viewerPick, setViewerPick] = useState<string[]>([])
  const selection = useRef('')
  const latest = useRef({ onSelection, canEdit })
  latest.current = { onSelection, canEdit }

  useEffect(() => {
    if (!excalidraw) return
    let s: BoardSync | null = null
    let gone = false
    void whenLoaded(excalidraw).then(() => {
      if (gone) return
      s = new BoardSync(provider.document, provider.awareness ?? null, excalidraw, { me: me ?? { id: 'me', name: 'Someone', color: '#3764e0' }, canEdit, spaceId: item.space_id })
      sync.current = s
      requestAnimationFrame(() => fit(excalidraw, null))
    })
    return () => {
      gone = true
      s?.destroy()
      sync.current = null
    }
  }, [excalidraw, provider, canEdit, me, item.space_id])

  const report = useCallback((elements: readonly ExcalidrawElement[], ids: string[], editing: boolean) => {
    const sel = editing ? null : picked(elements, ids)
    const key = sel ? sel.ids.join(',') : ''
    if (key === selection.current) return
    selection.current = key
    latest.current.onSelection(sel ? { ids: sel.ids, label: sel.label } : null)
  }, [])

  // Stable for Excalidraw (it re-renders when its props change, and calls onChange after each render).
  const onChange = useCallback(
    (elements: readonly ExcalidrawElement[], appState: AppState, files: Parameters<BoardSync['changed']>[2]) => {
      sync.current?.changed(elements, appState, files)
      if (latest.current.canEdit) report(elements, Object.keys(appState.selectedElementIds), !!appState.editingTextElement || !!appState.newElement)
    },
    [report],
  )
  const onPointerUpdate = useCallback((p: Parameters<BoardSync['pointer']>[0]) => sync.current?.pointer(p), [])
  const initialData = useMemo(() => ({ appState: { ...LOOK, viewBackgroundColor: theme === 'dark' ? '#121212' : '#ffffff' } }) as ExcalidrawInitialDataState, [theme])
  const UIOptions = useMemo(
    () => ({ canvasActions: { loadScene: false, saveToActiveFile: false, toggleTheme: false, clearCanvas: canEdit, changeViewBackgroundColor: canEdit, export: { saveFileToDisk: true }, saveAsImage: true } }),
    [canEdit],
  )

  // Where the selection is on screen (the ask box sits over it).
  useEffect(() => {
    if (!onAskRect || !excalidraw) return
    onAskRect(() => {
      const st = excalidraw.getAppState()
      const ids = canEdit ? Object.keys(st.selectedElementIds) : viewerPick
      const sel = picked(excalidraw.getSceneElements(), ids)
      const host = frame.current?.getBoundingClientRect()
      if (!sel || !host) return null
      const [x1, y1, x2, y2] = getCommonBounds(sel.elements)
      const z = st.zoom.value
      return new DOMRect(host.left + (x1 + st.scrollX) * z, host.top + (y1 + st.scrollY) * z, (x2 - x1) * z, (y2 - y1) * z)
    })
    return () => onAskRect(null)
  }, [onAskRect, excalidraw, canEdit, viewerPick, frame])

  // A comment opened: its element is brought into view and picked.
  useEffect(() => {
    const t = threads.find((x) => x.id === activeThreadId)
    if (!excalidraw || !t || t.anchor.kind !== 'node') return
    const ids = t.anchor.ids?.length ? t.anchor.ids : [t.anchor.id]
    const els = excalidraw.getSceneElements().filter((e) => ids.includes(e.id))
    if (!els.length) return
    excalidraw.scrollToContent(els, { animate: true, duration: 300 })
    if (canEdit) excalidraw.updateScene({ appState: { selectedElementIds: Object.fromEntries(els.map((e) => [e.id, true])) }, captureUpdate: CaptureUpdateAction.NEVER })
    else setViewerPick(els.map((e) => e.id))
  }, [activeThreadId, threads, excalidraw, canEdit])

  /** A sticky note in the middle of the view, its words ready to type. */
  const addNote = useCallback(() => {
    if (!excalidraw) return
    const st = excalidraw.getAppState()
    const x = st.width / 2 / st.zoom.value - st.scrollX - 100
    const y = st.height / 2 / st.zoom.value - st.scrollY - 100
    const [note] = convertToExcalidrawElements([
      { type: 'rectangle', x, y, width: 200, height: 200, backgroundColor: NOTE_FILL, strokeColor: 'transparent', strokeWidth: 1, roughness: 0, fillStyle: 'solid', roundness: { type: 3 }, customData: { note: true } },
    ])
    excalidraw.updateScene({ elements: [...excalidraw.getSceneElementsIncludingDeleted(), note], appState: { selectedElementIds: { [note.id]: true } }, captureUpdate: CaptureUpdateAction.IMMEDIATELY })
    // Enter on a picked box starts typing in it, as in Excalidraw itself.
    requestAnimationFrame(() => shortcut.type(frame.current))
  }, [excalidraw, frame])
  const view = useBoardView(excalidraw)
  const host = useCallback(() => frame.current, [frame])

  // A viewer or commenter clicks an element to comment on it (the topmost one under the pointer); a drag pans.
  const downAt = useRef<{ x: number; y: number } | null>(null)
  const pickAt = (e: React.PointerEvent) => {
    const from = downAt.current
    downAt.current = null
    if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 4) return
    if (canEdit || !excalidraw || (e.target as HTMLElement).closest('button, [role="menu"], [data-style-bar]')) return
    const host = frame.current?.getBoundingClientRect()
    if (!host) return
    const st = excalidraw.getAppState()
    const sx = (e.clientX - host.left) / st.zoom.value - st.scrollX
    const sy = (e.clientY - host.top) / st.zoom.value - st.scrollY
    const els = excalidraw.getSceneElements()
    const hit = [...els].reverse().find((el) => !(el.type === 'text' && el.containerId) && el.type !== 'frame' && sx >= el.x && sx <= el.x + el.width && sy >= el.y && sy <= el.y + el.height)
    const ids = hit ? [hit.id] : []
    setViewerPick(ids)
    report(els, ids, false)
  }

  const open = useMemo(() => threads.filter((t) => !t.resolved && t.anchor.kind === 'node'), [threads])

  return (
    <div className="absolute inset-0 flex flex-col">
      <BoardBar excalidraw={excalidraw} host={host} view={view} canEdit={canEdit} title={item.title} onNote={addNote} onFit={() => excalidraw && fit(excalidraw, null)} note="Click something on the board to comment on it." />
      <div ref={frame} className="whiteboard relative min-h-0 flex-1" onPointerDown={(e) => (downAt.current = { x: e.clientX, y: e.clientY })} onPointerUp={pickAt} data-whiteboard={item.id}>
        <Excalidraw
          excalidrawAPI={setExcalidraw}
          initialData={initialData}
          onChange={onChange}
          onPointerUpdate={onPointerUpdate}
          isCollaborating
          viewModeEnabled={!canEdit}
          theme={theme}
          aiEnabled={false}
          name={item.title}
          UIOptions={UIOptions}
        />
        {excalidraw && <BoardSwarm excalidraw={excalidraw} provider={provider} />}
        {excalidraw && <Pins excalidraw={excalidraw} threads={open} activeThreadId={activeThreadId} onFocusThread={onFocusThread} picked={canEdit ? [] : viewerPick} />}
        {view.empty && (
          <div className="pointer-events-none absolute inset-0 z-[3] grid place-items-center p-6 text-center">
            <div>
              <p className="text-[15px] font-medium text-foreground/70">{canEdit ? 'An empty board' : 'This board is empty'}</p>
              {canEdit && <p className="mt-1 text-[13px] text-muted-foreground">Pick a tool above, or add a note. An agent can lay out a whole board for you too.</p>}
            </div>
          </div>
        )}
        {canEdit && excalidraw && view.picked.length > 0 && !view.busy && (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 z-[5] flex justify-center">
            <StyleBar excalidraw={excalidraw} host={host} picked={view.picked} />
          </div>
        )}
      </div>
    </div>
  )
}

/** Comment pins on the elements people talk about, and a viewer's picked element; they follow the canvas. */
function Pins({ excalidraw, threads, activeThreadId, onFocusThread, picked: pick }: { excalidraw: ExcalidrawImperativeAPI; threads: Thread[]; activeThreadId: string | null; onFocusThread: (id: string) => void; picked: string[] }) {
  const [, setTick] = useState(0)
  const ids = useMemo(() => new Set([...pick, ...threads.flatMap((t) => (t.anchor.kind === 'node' ? [t.anchor.id] : []))]), [pick, threads])
  useEffect(() => {
    let frameId = 0
    let last = ''
    const look = () => {
      cancelAnimationFrame(frameId)
      frameId = requestAnimationFrame(() => {
        const st = excalidraw.getAppState()
        const els = excalidraw.getSceneElements().filter((e) => ids.has(e.id))
        const sig = `${st.scrollX},${st.scrollY},${st.zoom.value},${els.map((e) => `${e.id}:${e.version}`).join(',')}`
        if (sig === last) return
        last = sig
        setTick((t) => t + 1)
      })
    }
    const offs = [excalidraw.onChange(look), excalidraw.onScrollChange(look)]
    look()
    return () => {
      cancelAnimationFrame(frameId)
      for (const off of offs) off()
    }
  }, [excalidraw, ids])
  if (!ids.size) return null
  const st = excalidraw.getAppState()
  const els = new Map(excalidraw.getSceneElements().map((e) => [e.id, e]))
  const z = st.zoom.value
  const at = (x: number, y: number) => ({ left: (x + st.scrollX) * z, top: (y + st.scrollY) * z })
  return (
    // Above Excalidraw's canvases (z-index 1 and 2), below its toolbars and panels (4).
    <div className="pointer-events-none absolute inset-0 z-[3] overflow-hidden">
      {pick.flatMap((id) => {
        const el = els.get(id)
        if (!el) return []
        return [<div key={`pick-${id}`} className="absolute rounded-sm outline-2 outline-offset-4 outline-blue-500" style={{ ...at(el.x, el.y), width: el.width * z, height: el.height * z }} />]
      })}
      {threads.flatMap((t) => {
        if (t.anchor.kind !== 'node') return []
        const el = els.get(t.anchor.id)
        if (!el) return []
        return [
          <button
            key={t.id}
            type="button"
            data-thread={t.id}
            onClick={() => onFocusThread(t.id)}
            className={`pointer-events-auto absolute flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full rounded-bl-none border shadow-sm ${t.id === activeThreadId ? 'border-amber-500 bg-amber-300' : 'border-amber-400 bg-amber-100'}`}
            style={at(el.x + el.width, el.y)}
            title={`${t.comments.length} comment${t.comments.length === 1 ? '' : 's'}`}
          >
            <MessageSquare className="size-3.5 text-amber-900" />
          </button>,
        ]
      })}
    </div>
  )
}

/** A board read once and drawn with nothing to change (a published page, a screenshot). */
function StillBoard({ board, files, theme, render, area, title, onDrawn }: { board: Stored; files: BinaryFileData[]; theme: 'light' | 'dark'; render?: boolean; area?: string | null; title?: string; onDrawn?: (excalidraw: ExcalidrawImperativeAPI) => void }) {
  const [excalidraw, setExcalidraw] = useState<ExcalidrawImperativeAPI | null>(null)
  const initialData = useMemo(
    () => ({ elements: restoreElements(board.elements, null, { repairBindings: true }), files: Object.fromEntries(files.map((f) => [f.id, f])), appState: { ...LOOK, gridModeEnabled: false, viewBackgroundColor: theme === 'dark' ? '#121212' : '#ffffff' } }),
    [board, files, theme],
  ) as ExcalidrawInitialDataState
  useEffect(() => {
    if (!excalidraw) return
    const parts = area?.split(',').map(Number)
    const box = parts?.length === 4 && parts.every(Number.isFinite) ? { x: parts[0], y: parts[1], w: parts[2], h: parts[3] } : null
    void whenLoaded(excalidraw).then(() =>
      requestAnimationFrame(() => {
        fit(excalidraw, box, render ? 32 : 48)
        onDrawn?.(excalidraw)
      }),
    )
  }, [excalidraw, area, render, onDrawn])
  const view = useBoardView(excalidraw)
  const host = useRef<HTMLDivElement>(null)
  const canvas = (
    <div ref={host} className="whiteboard relative min-h-0 flex-1">
      <Excalidraw excalidrawAPI={setExcalidraw} initialData={initialData} viewModeEnabled zenModeEnabled={render} theme={theme} aiEnabled={false} />
    </div>
  )
  if (render) return <div className="absolute inset-0 flex flex-col">{canvas}</div>
  return (
    <div className="absolute inset-0 flex flex-col">
      <BoardBar excalidraw={excalidraw} host={() => host.current} view={view} canEdit={false} title={title ?? 'Whiteboard'} onNote={() => {}} onFit={() => excalidraw && fit(excalidraw, null)} />
      {canvas}
    </div>
  )
}

/**
 * The board for an agent's screenshot: the whole board (or an area) fitted to the window, once its
 * fonts and pictures have loaded, and what the page measured: pictures that did not load, and words
 * that measure differently here than where they were placed.
 */
function RenderBoard({ item, area, onReady }: { item: Item; area: string | null; onReady?: () => void }) {
  const [ref, theme] = useThemeOf()
  const board = useQuery({
    queryKey: ['whiteboard', item.id],
    queryFn: async () => {
      const b = await api.get<Stored>(`/items/${item.id}/whiteboard`)
      return { ...b, loaded: await fileData(b.files) }
    },
  })
  const onDrawn = useCallback(
    async (excalidraw: ExcalidrawImperativeAPI) => {
      const checks: string[] = []
      const stored = board.data!
      // Each picture, loaded as the board loads it.
      const images = excalidraw.getSceneElements().filter((e) => e.type === 'image')
      await Promise.all(
        images.map(
          (el) =>
            new Promise<void>((resolve) => {
              const file = el.type === 'image' && el.fileId ? stored.files[el.fileId] : undefined
              if (!file) {
                checks.push(`Picture ${el.id} has no file.`)
                return resolve()
              }
              const img = new Image()
              img.onload = () => resolve()
              img.onerror = () => {
                checks.push(`Picture ${el.id} did not load (${file.url}).`)
                resolve()
              }
              img.src = file.url
            }),
        ),
      )
      await document.fonts.ready
      // The words as this page measures them, against where they were placed.
      const measured = new Map(restoreElements(stored.elements, null, { refreshDimensions: true, repairBindings: true }).map((e) => [e.id, e]))
      for (const el of stored.elements) {
        const m = measured.get(el.id)
        if (el.type !== 'text' || !m || m.type !== 'text') continue
        if (Math.abs(m.width - el.width) > 2 || Math.abs(m.height - el.height) > 2) checks.push(`Words of ${el.containerId ?? el.id} measure ${Math.round(m.width)}×${Math.round(m.height)} here, but were placed as ${Math.round(el.width)}×${Math.round(el.height)}.`)
      }
      ;(window as unknown as { __folioRender: unknown }).__folioRender = { checks }
      // Excalidraw draws pictures and fonts as they arrive: a moment for the last of them.
      setTimeout(() => onReady?.(), 900)
    },
    [board.data, onReady],
  )
  return (
    <div ref={ref} className="relative h-svh w-full">
      {board.data ? <StillBoard board={board.data} files={board.data.loaded} theme={theme} render area={area} onDrawn={onDrawn} /> : null}
    </div>
  )
}

/** A whiteboard on its published page: the board as published, to look around and export. */
export function WhiteboardPublic({ source, title }: { source: string; title?: string }) {
  const [ref, theme] = useThemeOf()
  const board = useQuery({
    queryKey: ['public-whiteboard', source],
    queryFn: async () => {
      const b = await api.get<Stored>(`${source}/whiteboard`)
      return { ...b, loaded: await fileData(b.files) }
    },
  })
  return (
    <div ref={ref} className="relative h-full min-h-[70svh] w-full">
      {board.data ? <StillBoard board={board.data} files={board.data.loaded} theme={theme} title={title} /> : <Loading />}
    </div>
  )
}

