import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Gantt, type IApi, type IScaleConfig, type ITask, Willow } from '@svar-ui/react-gantt'
import '@svar-ui/react-gantt/all.css'
import { ChevronDown, Diamond, GanttChart, MessageSquare, Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { api, atLeast, type Item, type Role, type Thread, type TimelineEntry } from '@/lib/api'
import { cn } from '@/lib/utils'
import { EntryDialog, type EntryForm, type Kind, type Op } from './timeline/EntryDialog'
import { ItemBar, useInItemRow, useItemAbout } from '@/components/space/ItemBar'

/** What a new comment would be on: an entry. */
export type TimelineSelection = { id: string; title: string }
type View = 'chart' | 'list'
/** How much time a cell holds: the whole plan fitted to the width, or a day, a week, a month per cell. */
type Zoom = 'fit' | 'day' | 'week' | 'month'
const ZOOMS: Record<Zoom, string> = { fit: 'Fit', day: 'Days', week: 'Weeks', month: 'Months' }

const DAY = 86_400_000
/** YYYY-MM-DD as a local date (the chart works in local days), and back. */
const toDate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
const toDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
const fmt = (s: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) => toDate(s).toLocaleDateString('en-US', opts)

const STATUS: Record<NonNullable<TimelineEntry['status']>, { label: string; dot: string; badge: string }> = {
  planned: { label: 'Planned', dot: 'bg-muted-foreground/50', badge: 'bg-muted text-muted-foreground' },
  active: { label: 'Active', dot: 'bg-blue-500', badge: 'bg-blue-50 text-blue-800' },
  done: { label: 'Done', dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-800' },
  at_risk: { label: 'At risk', dot: 'bg-amber-500', badge: 'bg-amber-50 text-amber-900' },
  blocked: { label: 'Blocked', dot: 'bg-rose-500', badge: 'bg-rose-50 text-rose-800' },
}

const UNIT_DAYS = { day: 1, week: 7, month: 30.44 } as const
/** The narrowest a cell reads at when everything is squeezed in (Fit), and the width it gets otherwise ("Oct 11" for a week). */
const MIN_CELL = { day: 26, week: 34, month: 44 } as const
const ROOMY_CELL = { day: 34, week: 72, month: 110 } as const
/** The unit a span reads best in: days up to seven weeks, weeks up to eight months, then months. */
const naturalZoom = (days: number): Zoom => (days <= 49 ? 'day' : days <= 240 ? 'week' : 'month')

/**
 * The scales for a span of days. Days, Weeks and Months give each cell a roomy width, widened to fill
 * `width` when the span is shorter, and scroll when it is longer. Fit squeezes the whole span into `width`
 * (the finest unit whose cells still read). The chart widens the span to whole units at both ends, so two
 * more are budgeted.
 */
function scaleFor(from: Date, to: Date, width: number, zoom: Zoom): { scales: IScaleConfig[]; cellWidth: number; pxPerDay: number; overflow: boolean } {
  const days = Math.max(1, Math.round((to.getTime() - from.getTime()) / DAY))
  const units = { day: days + 2, week: Math.ceil(days / 7) + 2, month: Math.ceil(days / 30.44) + 2 }
  const unit = zoom !== 'fit' ? zoom : ((['day', 'week', 'month'] as const).find((u) => units[u] * MIN_CELL[u] <= width && (u !== 'day' || days <= 62)) ?? 'month')
  const cellWidth = Math.max(zoom === 'fit' ? MIN_CELL[unit] : ROOMY_CELL[unit], Math.floor(width / units[unit]))
  const month = (d: Date) => d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  const scales: IScaleConfig[] =
    unit === 'day'
      ? [{ unit: 'month', step: 1, format: month }, { unit: 'day', step: 1, format: (d: Date) => String(d.getDate()) }]
      : unit === 'week'
        ? [{ unit: 'month', step: 1, format: month }, { unit: 'week', step: 1, format: (d: Date) => (cellWidth >= 60 ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : String(d.getDate())) }]
        : [{ unit: 'year', step: 1, format: (d: Date) => String(d.getFullYear()) }, { unit: 'month', step: 1, format: (d: Date) => d.toLocaleDateString('en-US', { month: cellWidth >= 90 ? 'long' : 'short' }) }]
  return { scales, cellWidth, pxPerDay: cellWidth / UNIT_DAYS[unit], overflow: units[unit] * cellWidth > width }
}

/** The width a bar's label takes (12 px type), with its status dot and comment count. */
const labelWidth = (text: string, dot: boolean, comments: number) => text.length * 6.8 + (dot ? 12 : 0) + (comments ? 30 : 0)
/** Whether a label fits inside a bar `width` px wide (with its padding); if not it goes beside the bar. */
const fitsInside = (width: number, label: number) => width >= label + 20

/** What the bars need from the view (their template has no props of ours): open comments per entry, and how wide a day is. */
const ChartContext = createContext<{ counts: Map<string, number>; open: (id: string) => void; pxPerDay: number }>({ counts: new Map(), open: () => {}, pxPerDay: 10 })

/**
 * A bar's label: inside the bar when it fits, beside it when the bar is too short to hold it (so no title
 * is cut off); a milestone's beside its diamond.
 */
function Bar({ data }: { data: ITask }) {
  const { counts, open, pxPerDay } = useContext(ChartContext)
  const n = counts.get(String(data.id)) ?? 0
  const status = (data.status as TimelineEntry['status']) ?? undefined
  if (data.type === 'milestone') {
    return (
      // Set to the right of the diamond, on the chart's own background, so no dependency line runs through it.
      <div className="pointer-events-none absolute inset-0">
        <span className="absolute top-1/2 left-[calc(100%+6px)] -translate-y-1/2 rounded-sm bg-background px-1 py-[3px] text-[12px] leading-none font-medium whitespace-nowrap text-foreground">{data.text}</span>
      </div>
    )
  }
  const width = data.start && data.end ? ((data.end.getTime() - data.start.getTime()) / DAY) * pxPerDay : 0
  const fits = fitsInside(width, labelWidth(data.text ?? '', !!status && status !== 'planned', n))
  return (
    // Above the bar's progress layer, which the chart positions over the bar.
    // Beside the bar it sits on the chart's own background, so no dependency line runs through it.
    <div className={cn('z-[1] flex min-w-0 items-center gap-1.5 text-[12px] leading-none font-medium whitespace-nowrap', fits ? 'relative h-full overflow-hidden px-2' : 'absolute top-1/2 left-[calc(100%+6px)] -translate-y-1/2 rounded-sm bg-background px-1 py-[3px] text-foreground')}>
      {status && status !== 'planned' && <span className={cn('size-1.5 shrink-0 rounded-full ring-1 ring-white/70', STATUS[status].dot)} />}
      <span className={cn(fits && 'truncate')}>{data.text}</span>
      {n > 0 && (
        <button
          type="button"
          aria-label="Open the comments on this entry"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            open(String(data.id))
          }}
          className={cn('inline-flex shrink-0 items-center gap-0.5 rounded bg-amber-100 px-1 text-[10px] text-amber-900', fits && 'ml-auto')}
        >
          <MessageSquare className="size-2.5" /> {n}
        </button>
      )}
    </div>
  )
}

/**
 * A timeline or roadmap: a Gantt chart (SVAR React Gantt) — phases spanning their entries, task bars,
 * milestone diamonds, dependency arrows — and a list by date, phase by phase. People with edit access add
 * entries (Add), edit one (Edit, or double-click it: the entry form), delete one (with Undo), drag bars to new
 * dates, drag progress and draw or remove dependencies; each is an operation the server applies. Zoom fits
 * the whole plan to the width or shows days, weeks or months. Selecting an entry is what a new comment is on.
 */
export function TimelineView({ item, role, threads, activeThreadId, onFocusThread, onSelection, render, initialView, onReady }: {
  item: Item
  role: Role
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (selection: TimelineSelection | null) => void
  /** Drawn for a screenshot: every row and the whole span in view, nothing to drag. */
  render?: boolean
  initialView?: View
  onReady?: () => void
}) {
  const entries = useMemo(() => item.data.entries ?? [], [item.data.entries])
  const dependencies = useMemo(() => item.data.dependencies ?? [], [item.data.dependencies])
  const [view, setView] = useState<View>(initialView ?? 'chart')
  const [zoomChoice, setZoom] = useState<Zoom | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [form, setForm] = useState<EntryForm | null>(null)
  const canEdit = atLeast(role, 'edit') && !render
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(1000)
  const ganttApi = useRef<IApi | null>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [view])

  useEffect(() => {
    // The chart draws in the frame after it mounts; two frames are enough for a screenshot.
    const id = requestAnimationFrame(() => requestAnimationFrame(() => onReady?.()))
    return () => cancelAnimationFrame(id)
  }, [onReady])

  const open = useMemo(() => {
    const by = new Map<string, Thread[]>()
    for (const t of threads) if (!t.resolved && t.anchor.kind === 'entry') by.set(t.anchor.id, [...(by.get(t.anchor.id) ?? []), t])
    return by
  }, [threads])
  const comments = useMemo(() => ({ counts: new Map([...open].map(([k, v]) => [k, v.length])), open: (id: string) => open.get(id) && onFocusThread(open.get(id)![0].id) }), [open, onFocusThread])

  useEffect(() => {
    const e = entries.find((x) => x.id === selected)
    onSelection(e ? { id: e.id, title: e.title } : null)
  }, [selected, entries, onSelection])

  // Opening an entry's comment in the panel selects it.
  useEffect(() => {
    const t = threads.find((x) => x.id === activeThreadId)
    if (t?.anchor.kind !== 'entry') return
    setSelected(t.anchor.id)
    ganttApi.current?.exec('select-task', { id: t.anchor.id, show: true })
    requestAnimationFrame(() => document.querySelector(`[data-entry="${t.anchor.kind === 'entry' ? t.anchor.id : ''}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))
  }, [activeThreadId, threads])

  // Our entries as the chart's tasks: an inclusive end becomes the chart's exclusive one (the day after).
  const tasks: ITask[] = useMemo(
    () =>
      entries.map((e) => ({
        id: e.id,
        text: e.title,
        type: e.kind === 'phase' ? 'summary' : e.kind === 'milestone' ? 'milestone' : 'task',
        start: toDate(e.start),
        end: e.kind === 'milestone' ? toDate(e.start) : addDays(toDate(e.end ?? e.start), 1),
        progress: e.progress ?? 0,
        parent: e.phase && entries.some((p) => p.id === e.phase) ? e.phase : 0,
        open: true,
        owner: e.owner ?? '',
        status: e.status,
      })),
    [entries],
  )
  const links = useMemo(() => dependencies.map((d) => ({ id: `${d.from}>${d.to}`, source: d.from, target: d.to, type: 'e2s' as const })), [dependencies])
  const span = useMemo(() => {
    if (!entries.length) return null
    const from = addDays(toDate(entries.map((e) => e.start).sort()[0]), -3)
    const to = addDays(toDate(entries.map((e) => e.end ?? e.start).sort().at(-1)!), 4)
    return { from, to }
  }, [entries])
  // Until someone picks a zoom, the span's own unit (weeks for a two-month plan).
  const zoom = zoomChoice ?? (span ? naturalZoom(Math.round((span.to.getTime() - span.from.getTime()) / DAY)) : 'week')
  // The table beside the chart keeps its three columns; only a narrow view drops Start.
  const gridWidth = render || width >= 820 ? 400 : 300
  const columns = [
    { id: 'text', header: 'Entry', flexgrow: 1 },
    { id: 'owner', header: 'Owner', width: 92 },
    ...(gridWidth >= 400 ? [{ id: 'start', header: 'Start', width: 72, align: 'center' as const, template: (v: Date) => (v ? v.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '') }] : []),
  ]
  // The span runs on past the last date by what the labels set beside the last bars and milestones need,
  // worked out again at the scale that span gets (a longer span can mean narrower days).
  const chartWidth = Math.max(240, width - gridWidth - 2)
  let end = span?.to
  let scale = span ? scaleFor(span.from, span.to, chartWidth, render ? 'fit' : zoom) : { scales: [], cellWidth: 40, pxPerDay: 10, overflow: false }
  for (let i = 0; span && end && i < 3; i++) {
    const px = scale.pxPerDay
    const reach = Math.max(
      ...entries.map((e) => {
        const right = addDays(toDate(e.end ?? e.start), e.kind === 'milestone' ? 0 : 1).getTime()
        const label = labelWidth(e.title, !!e.status && e.status !== 'planned', open.get(e.id)?.length ?? 0)
        const beside = e.kind === 'milestone' ? label + 20 : fitsInside(((right - toDate(e.start).getTime()) / DAY) * px, label) ? 0 : label + 12
        return right + (beside / px) * DAY
      }),
    )
    if (reach <= end.getTime()) break
    end = addDays(new Date(reach), 1)
    scale = scaleFor(span.from, end, chartWidth, render ? 'fit' : zoom)
  }
  const { scales, cellWidth, pxPerDay, overflow } = scale

  const chartContext = useMemo(() => ({ ...comments, pxPerDay }), [comments, pxPerDay])

  const post = (ops: Op[]) => api.post(`/items/${item.id}/timeline/ops`, { ops })
  const send = (ops: Op[]) => post(ops).catch((err) => toast.error((err as Error).message))

  /** A new entry of a kind: after the selected one, in its phase, starting the day after it ends; else after the last. */
  function add(kind: Kind) {
    const sel = entries.find((e) => e.id === selected)
    const last = entries.length ? entries.map((e) => e.end ?? e.start).sort().at(-1)! : null
    const from = sel ? addDays(toDate(sel.kind === 'phase' ? sel.start : (sel.end ?? sel.start)), sel.kind === 'phase' ? 0 : 1) : last ? addDays(toDate(last), 1) : new Date()
    setForm({
      mode: 'new',
      kind,
      start: toDay(from),
      end: toDay(addDays(from, kind === 'phase' ? 13 : 4)),
      phase: kind === 'phase' ? undefined : sel?.kind === 'phase' ? sel.id : sel?.phase,
      index: sel ? entries.indexOf(sel) + 1 : undefined,
    })
  }

  /** Deletes an entry; Undo puts it back where it was, with its dependencies and (for a phase) its entries. */
  function remove(id: string) {
    const e = entries.find((x) => x.id === id)
    if (!e) return
    const index = entries.indexOf(e)
    const deps = dependencies.filter((d) => d.from === id || d.to === id)
    const inside = e.kind === 'phase' ? entries.filter((x) => x.phase === id).map((x) => x.id) : []
    setForm(null)
    setSelected(null)
    post([{ op: 'delete', id }])
      .then(() =>
        toast(`Deleted “${e.title}”`, {
          action: { label: 'Undo', onClick: () => void send([{ op: 'add', entry: { ...e }, index }, ...inside.map((c): Op => ({ op: 'move', id: c, phase: id })), ...deps.map((d): Op => ({ op: 'link', from: d.from, to: d.to }))]) },
        }),
      )
      .catch((err) => toast.error((err as Error).message))
  }
  // The chart's handlers are set once; they reach the view's current state through this.
  const actions = useRef({ edit: (_id: string) => {}, remove })
  actions.current = { edit: (id: string) => canEdit && setForm({ mode: 'edit', id }), remove }

  function init(g: IApi) {
    ganttApi.current = g
    // The chart's own form opens ours; deleting goes through ours (with Undo); adding comes from the Add menu.
    g.intercept('show-editor', (ev) => {
      if (ev?.id !== undefined && ev.id !== null) actions.current.edit(String(ev.id))
      return false
    })
    g.intercept('delete-task', (ev) => {
      actions.current.remove(String(ev.id))
      return false
    })
    for (const action of ['add-task', 'move-task', 'copy-task', 'indent-task'] as const) g.intercept(action, () => false)
    g.on('select-task', (ev) => setSelected(String(ev.id)))
    g.on('update-task', (ev) => {
      if (ev.inProgress) return
      const t = g.getStores().data.getTask(ev.id)
      const e = entries.find((x) => x.id === String(ev.id))
      if (!t || !e) return
      if (ev.task.progress !== undefined && ev.task.start === undefined) return void send([{ op: 'progress', id: e.id, progress: Math.round(ev.task.progress) }])
      if (t.start && t.end && e.kind !== 'phase') send([{ op: 'dates', id: e.id, start: toDay(t.start), end: e.kind === 'milestone' ? undefined : toDay(addDays(t.end, -1)) }])
    })
    g.on('add-link', (ev) => ev.link.source !== undefined && ev.link.target !== undefined && send([{ op: 'link', from: String(ev.link.source), to: String(ev.link.target) }]))
    g.intercept('delete-link', (ev) => {
      const [from, to] = String(ev.id).split('>')
      if (from && to) send([{ op: 'unlink', from, to }])
      return true
    })
  }

  if (!entries.length) {
    return (
      <div className="grid h-full place-items-center px-6 text-center">
        <div className="max-w-sm">
          <GanttChart className="mx-auto size-8 text-pink-600" />
          <h2 className="mt-3 font-semibold">Nothing on this timeline yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">@mention an agent in the chat to lay out the plan — phases, tasks and milestones on their dates — from what you have agreed{canEdit ? ', or add the first entry yourself' : ''}.</p>
          {canEdit && (
            <div className="mt-4 flex justify-center gap-2">
              <Button size="sm" onClick={() => add('phase')}>
                <Plus /> Phase
              </Button>
              <Button size="sm" variant="outline" onClick={() => add('task')}>
                <Plus /> Task
              </Button>
            </div>
          )}
        </div>
        <EntryDialog form={form} entries={entries} dependencies={dependencies} onClose={() => setForm(null)} onSend={post} onDelete={remove} />
      </div>
    )
  }

  // The list: each phase with its entries by date; entries outside any phase last.
  const phases = entries.filter((e) => e.kind === 'phase')
  const groups = [
    ...phases.map((p) => ({ phase: p, rows: entries.filter((e) => e.phase === p.id) })),
    { phase: null as TimelineEntry | null, rows: entries.filter((e) => e.kind !== 'phase' && (!e.phase || !phases.some((p) => p.id === e.phase))) },
  ]
    .filter((g) => g.phase || g.rows.length)
    .map((g) => ({ ...g, rows: [...g.rows].sort((a, b) => a.start.localeCompare(b.start)) }))
  const dates = (e: TimelineEntry) => (e.kind === 'milestone' || !e.end || e.end === e.start ? fmt(e.start, { month: 'short', day: 'numeric', year: 'numeric' }) : `${fmt(e.start)} – ${fmt(e.end, { month: 'short', day: 'numeric', year: 'numeric' })}`)
  const row = (e: TimelineEntry) => {
    const t = open.get(e.id)
    return (
      <li
        key={e.id}
        data-entry={e.id}
        onClick={() => setSelected(e.id)}
        onDoubleClick={() => actions.current.edit(e.id)}
        className={cn('grid cursor-pointer grid-cols-[9.5rem_minmax(0,1fr)_auto] items-start gap-4 px-4 py-2.5 hover:bg-muted/40', selected === e.id && 'bg-muted/60', t && 'ring-2 ring-amber-300 ring-inset')}
      >
        <span className="pt-0.5 text-[13px] text-muted-foreground tabular-nums">{dates(e)}</span>
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 text-sm font-medium">
            {e.kind === 'milestone' && <Diamond className="size-3.5 shrink-0 fill-pink-500 text-pink-500" />}
            <span className="truncate">{e.title}</span>
          </span>
          {(e.owner || e.note) && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{[e.owner, e.note].filter(Boolean).join(' · ')}</span>}
          {e.kind === 'task' && e.progress !== undefined && e.progress > 0 && (
            <span className="mt-1.5 block h-1 w-40 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full bg-primary" style={{ width: `${e.progress}%` }} />
            </span>
          )}
        </span>
        <span className="flex items-center gap-2">
          {e.status && <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', STATUS[e.status].badge)}>{STATUS[e.status].label}</span>}
          {t && (
            <button
              type="button"
              aria-label="Open the comments on this entry"
              className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900"
              onClick={(ev) => {
                ev.stopPropagation()
                onFocusThread(t[0].id)
              }}
            >
              <MessageSquare className="size-3" /> {t.length}
            </button>
          )}
        </span>
      </li>
    )
  }

  // For a screenshot the chart is as tall as its rows; in the app it fills the view.
  const rowsHeight = tasks.length * 38 + 2 * 32 + 2 + (overflow ? 14 : 0)
  const chosen = entries.find((e) => e.id === selected)
  // Under the space page's row: its controls go there, its description into the row's ⋯ menu.
  const inRow = useInItemRow(item.id)
  useItemAbout(item.id, item.data.subtitle)
  return (
    <div className={cn('flex flex-col bg-muted/20', render ? 'min-h-svh' : 'h-full min-h-0')}>
      <ItemBar itemId={item.id} className="flex shrink-0 items-center gap-4 border-b bg-background px-5 py-3">
        {!inRow && (
          <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground" title={item.data.subtitle}>
            {item.data.subtitle ?? (span ? `${fmt(toDay(addDays(span.from, 3)), { month: 'short', day: 'numeric', year: 'numeric' })} – ${fmt(toDay(addDays(span.to, -4)), { month: 'short', day: 'numeric', year: 'numeric' })}` : '')}
          </p>
        )}
        {canEdit && (
          <div className="flex shrink-0 items-center gap-1.5">
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button size="sm" title="Add" />}>
                <Plus /> <span className="@max-[760px]/artifact:sr-only">Add</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem onClick={() => add('task')}>Task</DropdownMenuItem>
                <DropdownMenuItem onClick={() => add('milestone')}>Milestone</DropdownMenuItem>
                <DropdownMenuItem onClick={() => add('phase')}>Phase</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button size="sm" variant="outline" disabled={!chosen} title={chosen ? `Edit “${chosen.title}”` : 'Select an entry to edit it'} onClick={() => chosen && setForm({ mode: 'edit', id: chosen.id })}>
              <Pencil /> <span className="@max-[1100px]/artifact:sr-only">Edit</span>
            </Button>
            <Button size="icon-sm" variant="outline" disabled={!chosen} aria-label={chosen ? `Delete “${chosen.title}”` : 'Select an entry to delete it'} title={chosen ? `Delete “${chosen.title}”` : 'Select an entry to delete it'} onClick={() => chosen && remove(chosen.id)}>
              <Trash2 />
            </Button>
          </div>
        )}
        {view === 'chart' && !render && (
          <div className="flex shrink-0 rounded-lg bg-muted p-0.5 @max-[760px]/artifact:hidden" role="radiogroup" aria-label="Zoom">
            {(Object.keys(ZOOMS) as Zoom[]).map((z) => (
              <button
                key={z}
                type="button"
                role="radio"
                aria-checked={zoom === z}
                onClick={() => setZoom(z)}
                className={cn('rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors @max-[1100px]/artifact:px-2', zoom === z ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}
              >
                {ZOOMS[z]}
              </button>
            ))}
          </div>
        )}
        {/* A narrow row: the zoom as one menu. */}
        {view === 'chart' && !render && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button size="sm" variant="outline" className="hidden gap-1 @max-[760px]/artifact:inline-flex" aria-label={`Zoom: ${ZOOMS[zoom]}`} />}>
              {ZOOMS[zoom]} <ChevronDown className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-32">
              {(Object.keys(ZOOMS) as Zoom[]).map((z) => (
                <DropdownMenuItem key={z} onClick={() => setZoom(z)}>
                  {ZOOMS[z]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <div className="flex shrink-0 rounded-lg bg-muted p-0.5" role="tablist">
          {(['chart', 'list'] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={cn('rounded-md px-3 py-1 text-[13px] font-medium transition-colors @max-[1100px]/artifact:px-2', view === v ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}
            >
              {v === 'chart' ? 'Chart' : 'List'}
            </button>
          ))}
        </div>
      </ItemBar>
      {view === 'chart' ? (
        <div className={cn(!render && 'min-h-0 flex-1')}>
        <div ref={box} className="folio-gantt h-full bg-background" style={render ? { height: rowsHeight } : undefined}>
          <ChartContext.Provider value={chartContext}>
            <Willow>
              <Gantt
                key={`${scales.length}-${scales[1]?.unit}`}
                tasks={tasks}
                links={links}
                scales={scales}
                start={span?.from}
                end={end}
                cellWidth={cellWidth}
                cellHeight={38}
                scaleHeight={32}
                gridWidth={gridWidth}
                columns={columns}
                readonly={!canEdit}
                taskTemplate={Bar}
                init={init}
              />
            </Willow>
          </ChartContext.Provider>
        </div>
        </div>
      ) : (
        <div className={cn(!render && 'min-h-0 flex-1 overflow-y-auto')}>
          <div className="mx-auto max-w-4xl space-y-4 px-5 py-6">
            {groups.map((g) => (
              <section key={g.phase?.id ?? 'other'} className={cn('overflow-hidden rounded-xl border bg-background', g.phase && open.has(g.phase.id) && 'ring-2 ring-amber-300')}>
                <header data-entry={g.phase?.id} onClick={() => g.phase && setSelected(g.phase.id)} onDoubleClick={() => g.phase && actions.current.edit(g.phase.id)} className={cn('flex items-center gap-3 border-b px-4 py-3', g.phase && 'cursor-pointer', g.phase && selected === g.phase.id && 'bg-muted/60')}>
                  <h3 className="min-w-0 flex-1 truncate text-sm font-semibold">{g.phase?.title ?? 'Not in a phase'}</h3>
                  {g.phase && <span className="text-xs text-muted-foreground tabular-nums">{dates(g.phase)}</span>}
                  {g.phase?.status && <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', STATUS[g.phase.status].badge)}>{STATUS[g.phase.status].label}</span>}
                </header>
                <ul className="divide-y">{g.rows.map(row)}</ul>
              </section>
            ))}
          </div>
        </div>
      )}
      <EntryDialog form={form} entries={entries} dependencies={dependencies} onClose={() => setForm(null)} onSend={post} onDelete={remove} />
    </div>
  )
}
