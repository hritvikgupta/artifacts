/**
 * A calendar, as in Google Calendar: events on their days and times, by month, week or list. Its events are
 * its own (calendar_events on the server). Dragging an event to another day or time, or its edge to another
 * end, saves it; a click on a day adds one there; a click on an event opens it beside the calendar, where its
 * title, days, times, place, notes and color are changed. Built on FullCalendar's shadcn/ui event calendar,
 * which takes the app's theme.
 */
import { useEffect, useMemo, useState } from 'react'
import { type EventChangeInfo, type EventInput, useCalendarController } from '@fullcalendar/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, MessageSquare, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { EventCalendar } from '@/components/event-calendar/event-calendar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { api, atLeast, type CalendarColor, type CalendarData, type CalendarEvent, type Item, type Role, type Thread } from '@/lib/api'
import { cn } from '@/lib/utils'

/** What a new comment would be on: an event. */
export type CalendarSelection = { id: string; title: string }

/** The calendar's views, by what it keeps: a month grid, a week of hours, the month as a list. */
const VIEWS = { month: 'dayGridMonth', week: 'timeGridWeek', list: 'listMonth' } as const
/** An event's colors: the app's chart colors, in their order. */
const COLORS: Record<CalendarColor, string> = {
  blue: 'var(--chart-1)',
  orange: 'var(--chart-2)',
  teal: 'var(--chart-3)',
  yellow: 'var(--chart-4)',
  pink: 'var(--chart-5)',
  green: 'var(--chart-6)',
  purple: 'var(--chart-7)',
  red: 'var(--chart-8)',
}
const pad = (n: number) => String(n).padStart(2, '0')
/** A date as the calendar keeps days and times: in the viewer's own clock, "2026-11-04" and "14:30". */
const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const timeOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`
const shiftDay = (day: string, n: number) => {
  const [y, m, d] = day.split('-').map(Number)
  return dayOf(new Date(y, m - 1, d + n))
}
/** A day as people read it: "Wed, Nov 4". */
const dayText = (day: string) => {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

export function CalendarView({ item, role, threads, activeThreadId, onFocusThread, onSelection, render, onReady, source, initialDate }: {
  item: Item
  role: Role
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (selection: CalendarSelection | null) => void
  /**
   * Drawn for a screenshot: nothing to drag or open, and exactly the window's height, as in the app (a page
   * taller than the window is captured by growing the window, and the week's grid redraws mid-capture).
   */
  render?: boolean
  onReady?: () => void
  /** On a public page: where its events come from (events open, nothing changes). */
  source?: string
  /** A day in the month or week it opens on (a screenshot of another month). */
  initialDate?: string
}) {
  const queryClient = useQueryClient()
  const controller = useCalendarController()
  const query = useQuery({
    queryKey: ['calendar', item.id, item.updated_at, source],
    queryFn: () => api.get<CalendarData>(source ? `${source}/calendar` : `/items/${item.id}/calendar`),
    placeholderData: (prev) => prev,
  })
  const cal = query.data
  const canEdit = atLeast(role, 'edit') && !render && !source
  const [open, setOpen] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<CalendarEvent | null>(null)
  /** The day (and time) a new event is being made on. */
  const [adding, setAdding] = useState<{ day: string; time: string | null } | null>(null)

  const reload = () => queryClient.invalidateQueries({ queryKey: ['calendar', item.id] })
  const failed = (err: unknown) => {
    toast.error((err as Error).message)
    void reload()
  }
  const save = (id: string, change: Record<string, unknown>) => api.patch(`/items/${item.id}/calendar/events/${id}`, change).then(reload, failed)

  const comments = useMemo(() => {
    const by = new Map<string, Thread[]>()
    for (const t of threads) if (!t.resolved && t.anchor.kind === 'event') by.set(t.anchor.id, [...(by.get(t.anchor.id) ?? []), t])
    return by
  }, [threads])
  const openEvent = cal?.events.find((e) => e.id === open)

  const events = useMemo<EventInput[]>(
    () =>
      (cal?.events ?? []).map((e) => ({
        id: e.id,
        title: e.title || 'Untitled',
        start: e.start,
        // The calendar's end is the moment after: the day after a whole-day event's last.
        ...(e.end ? { end: e.all_day ? shiftDay(e.end, 1) : e.end } : {}),
        allDay: e.all_day,
        ...(e.color ? { color: COLORS[e.color] } : {}),
        ...(comments.has(e.id) ? { className: 'ring-2 ring-amber-400' } : {}),
      })),
    [cal, comments],
  )

  useEffect(() => {
    onSelection(openEvent && !source ? { id: openEvent.id, title: openEvent.title || 'Untitled event' } : null)
  }, [openEvent, source, onSelection])

  // Opening an event's comment in the panel opens the event and goes to its day.
  useEffect(() => {
    const t = threads.find((x) => x.id === activeThreadId)
    if (t?.anchor.kind !== 'event') return
    const id = t.anchor.id
    setOpen(id)
    const ev = cal?.events.find((e) => e.id === id)
    if (ev) controller.gotoDate(ev.start.slice(0, 10))
  }, [activeThreadId, threads, cal, controller])

  useEffect(() => {
    if (!cal) return
    // The calendar draws its grid after this render: ready on the frame after.
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => onReady?.()))
    return () => cancelAnimationFrame(raf)
  }, [cal, onReady])

  /** Where it opens: the day asked for; for a screenshot, the next event's (or the last one's) day; otherwise today. */
  const start = useMemo(() => {
    if (initialDate) return initialDate
    if (!render || !cal?.events.length) return undefined
    const today = dayOf(new Date())
    return (cal.events.find((e) => (e.end ?? e.start).slice(0, 10) >= today) ?? cal.events.at(-1)!).start.slice(0, 10)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- where it opens is decided once
  }, [cal === undefined])

  if (query.isPending) return <div className="h-full" />
  if (query.isError) return <p className="p-8 text-sm text-destructive">{(query.error as Error).message}</p>
  if (!cal) return null

  /** An event dragged to another day or time, or its end dragged. */
  function changed(info: EventChangeInfo) {
    const e = cal!.events.find((x) => x.id === info.event.id)
    const s = info.event.start
    if (!e || !s) return info.revert()
    const allDay = info.event.allDay
    const en = info.event.end
    // The calendar's end is the moment after; an event keeps a whole day's last day. An end the calendar
    // dropped (a timed event made a whole day) is cleared.
    const end = en ? (allDay ? shiftDay(dayOf(en), -1) : `${dayOf(en)}T${timeOf(en)}`) : e.end ? null : undefined
    api.patch(`/items/${item.id}/calendar/events/${e.id}`, { start: allDay ? dayOf(s) : `${dayOf(s)}T${timeOf(s)}`, ...(end !== undefined ? { end } : {}) }).then(reload, (err) => {
      info.revert()
      failed(err)
    })
  }

  return (
    <div className={cn('flex bg-background', render ? 'h-svh' : 'relative h-full min-h-0')}>
      <div data-calendar className="min-w-0 flex-1">
        <EventCalendar
          controller={controller}
          className="h-full"
          height="100%"
          borderless
          availableViews={Object.values(VIEWS)}
          initialView={VIEWS[cal.view]}
          {...(start ? { initialDate: start } : {})}
          addButton={canEdit ? { text: 'New event', click: () => setAdding({ day: dayOf(new Date()), time: null }) } : undefined}
          events={events}
          eventColor="var(--chart-1)"
          editable={canEdit}
          dayMaxEvents
          nowIndicator
          eventClick={(info) => !render && setOpen(info.event.id)}
          // Each event's element carries its id (the ask box finds the open event's).
          eventDidMount={(info) => {
            info.el.dataset.event = info.event.id
          }}
          eventDrop={changed}
          eventResize={changed}
          dateClick={canEdit ? (info) => setAdding({ day: dayOf(info.date), time: info.allDay ? null : timeOf(info.date) }) : undefined}
        />
      </div>
      {/* An open event sits beside the calendar, which keeps its toolbar and every day in reach; on a phone it covers it. */}
      {openEvent && !render && (
        <div data-ask-avoid className="max-md:absolute max-md:inset-0 max-md:z-20 md:relative md:w-[380px] md:shrink-0">
          <EventPanel
            key={openEvent.id}
            event={openEvent}
            canEdit={canEdit}
            threads={comments.get(openEvent.id) ?? []}
            onFocusThread={onFocusThread}
            onSave={(change) => save(openEvent.id, change)}
            onClose={() => setOpen(null)}
            onDelete={() => setDeleting(openEvent)}
          />
        </div>
      )}
      {adding && (
        <NewEvent
          at={adding}
          onClose={() => setAdding(null)}
          onAdd={(input) =>
            api.post<CalendarEvent>(`/items/${item.id}/calendar/events`, input).then(
              (made) => {
                setAdding(null)
                void reload()
                setOpen(made.id)
              },
              (err) => toast.error((err as Error).message),
            )
          }
        />
      )}
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete “{deleting?.title || 'Untitled'}”?</DialogTitle>
            <DialogDescription>It is taken off the calendar for good.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const id = deleting!.id
                setDeleting(null)
                setOpen(null)
                api.del(`/items/${item.id}/calendar/events/${id}`).then(reload, failed)
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** An open event: its title, whether it is a whole day, its start and end, place, notes and color — each saved as it changes. */
function EventPanel({ event: e, canEdit, threads, onFocusThread, onSave, onClose, onDelete }: {
  event: CalendarEvent
  canEdit: boolean
  threads: Thread[]
  onFocusThread: (id: string) => void
  onSave: (change: Record<string, unknown>) => void
  onClose: () => void
  onDelete: () => void
}) {
  const startDay = e.start.slice(0, 10)
  const startTime = e.all_day ? '' : e.start.slice(11, 16)
  const endDay = e.end?.slice(0, 10) ?? ''
  const endTime = e.end && !e.all_day ? e.end.slice(11, 16) : ''
  /** A whole day made a time (9:00–10:00, on the same days), or a time made a whole day. */
  function setAllDay(on: boolean) {
    if (on) onSave({ start: startDay, end: endDay && endDay !== startDay ? endDay : null })
    else onSave({ start: `${startDay}T09:00`, end: `${endDay || startDay}T10:00` })
  }
  return (
    <aside className="absolute inset-y-0 right-0 z-20 flex w-[380px] max-w-full flex-col border-l bg-background shadow-[-12px_0_32px_-12px_rgb(0_0_0/0.18)]">
      <div className="flex h-10 shrink-0 items-center gap-1.5 border-b px-3">
        <span aria-hidden className="size-2.5 rounded-full" style={{ background: COLORS[e.color ?? 'blue'] }} />
        <span className="truncate text-[12px] text-muted-foreground">{e.all_day ? dayText(startDay) : `${dayText(startDay)}, ${startTime}`}</span>
        <div className="ml-auto flex items-center">
          {canEdit && (
            <Button variant="ghost" size="icon-xs" aria-label="Delete" title="Delete" onClick={onDelete}>
              <Trash2 />
            </Button>
          )}
          <Button variant="ghost" size="icon-xs" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-6">
        <Field value={e.title} label="Title" placeholder="Untitled" readOnly={!canEdit} onCommit={(title) => onSave({ title })} className="h-auto px-2 py-1 text-[19px] leading-snug font-semibold" />
        {threads.length > 0 && (
          <button type="button" onClick={() => onFocusThread(threads[0].id)} className="mt-1.5 ml-2 inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
            <MessageSquare className="size-3" /> {threads.length} {threads.length === 1 ? 'comment' : 'comments'}
          </button>
        )}
        <dl className="mt-3 grid grid-cols-[88px_minmax(0,1fr)] items-center gap-x-2 gap-y-1.5 text-[13px]">
          <dt className="text-muted-foreground">All day</dt>
          <dd>
            <Switch checked={e.all_day} disabled={!canEdit} aria-label="All day" onCheckedChange={(on) => setAllDay(on)} />
          </dd>
          <dt className="text-muted-foreground">Starts</dt>
          <dd className="flex gap-1.5">
            <Input type="date" aria-label="Start day" value={startDay} disabled={!canEdit} onChange={(x) => x.target.value && onSave({ start: e.all_day ? x.target.value : `${x.target.value}T${startTime}` })} className="h-8 min-w-0 flex-1" />
            {!e.all_day && <Input type="time" aria-label="Start time" value={startTime} disabled={!canEdit} onChange={(x) => x.target.value && onSave({ start: `${startDay}T${x.target.value}` })} className="h-8 w-[7.5rem] shrink-0" />}
          </dd>
          <dt className="text-muted-foreground">Ends</dt>
          <dd className="flex gap-1.5">
            <Input
              type="date"
              aria-label="End day"
              value={endDay}
              min={startDay}
              disabled={!canEdit}
              onChange={(x) => onSave({ end: x.target.value ? (e.all_day ? x.target.value : `${x.target.value}T${endTime || startTime}`) : null })}
              className="h-8 min-w-0 flex-1"
            />
            {!e.all_day && <Input type="time" aria-label="End time" value={endTime} disabled={!canEdit} onChange={(x) => x.target.value && onSave({ end: `${endDay || startDay}T${x.target.value}` })} className="h-8 w-[7.5rem] shrink-0" />}
          </dd>
          <dt className="text-muted-foreground">Location</dt>
          <dd>
            <Field value={e.location ?? ''} label="Location" placeholder="Add a place" readOnly={!canEdit} onCommit={(location) => onSave({ location: location || null })} />
          </dd>
          <dt className="text-muted-foreground">Color</dt>
          <dd className="flex flex-wrap gap-1.5 py-1">
            {(Object.keys(COLORS) as CalendarColor[]).map((c) => (
              <button
                key={c}
                type="button"
                disabled={!canEdit}
                aria-label={c}
                aria-pressed={(e.color ?? 'blue') === c}
                onClick={() => onSave({ color: c })}
                className="grid size-5 place-items-center rounded-full text-white disabled:cursor-default"
                style={{ background: COLORS[c] }}
              >
                {(e.color ?? 'blue') === c && <Check className="size-3" />}
              </button>
            ))}
          </dd>
        </dl>
        <Notes value={e.notes ?? ''} readOnly={!canEdit} onCommit={(notes) => onSave({ notes: notes || null })} />
      </div>
    </aside>
  )
}

/** One line typed into: saved when it loses focus or on Enter; Escape leaves it as it was. */
function Field({ value, label, placeholder, readOnly, onCommit, className }: { value: string; label: string; placeholder: string; readOnly: boolean; onCommit: (value: string) => void; className?: string }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  return (
    <input
      value={text}
      aria-label={label}
      placeholder={placeholder}
      readOnly={readOnly}
      onChange={(x) => setText(x.target.value)}
      onBlur={() => text.trim() !== value && onCommit(text.trim())}
      onKeyDown={(x) => {
        if (x.key === 'Enter') x.currentTarget.blur()
        if (x.key === 'Escape') {
          setText(value)
          x.currentTarget.blur()
        }
      }}
      className={cn('h-8 w-full rounded-md bg-transparent px-2 outline-none placeholder:text-muted-foreground/60 hover:bg-muted/60 focus:bg-muted/60 focus:ring-1 focus:ring-ring read-only:hover:bg-transparent', className)}
    />
  )
}

/** The event's notes: saved when the box loses focus. */
function Notes({ value, readOnly, onCommit }: { value: string; readOnly: boolean; onCommit: (value: string) => void }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  if (readOnly && !value) return null
  return (
    <Textarea
      value={text}
      aria-label="Notes"
      placeholder="Notes: the agenda, who comes, links"
      readOnly={readOnly}
      onChange={(x) => setText(x.target.value)}
      onBlur={() => text.trim() !== value && onCommit(text.trim())}
      className="mt-4 min-h-28 resize-y text-[13px]"
    />
  )
}

/** A new event on a day (and, from the week's hours, at a time): its title, its day and time. */
function NewEvent({ at, onClose, onAdd }: { at: { day: string; time: string | null }; onClose: () => void; onAdd: (input: { title: string; start: string; end?: string }) => Promise<unknown> }) {
  const [title, setTitle] = useState('')
  const [day, setDay] = useState(at.day)
  const [time, setTime] = useState(at.time ?? '')
  const [busy, setBusy] = useState(false)
  async function save() {
    if (!title.trim() || !day || busy) return
    setBusy(true)
    // A time gets an hour, as on Google Calendar.
    const end = time ? (([h, m]) => (h < 23 ? `${day}T${pad(h + 1)}:${pad(m)}` : `${day}T23:59`))(time.split(':').map(Number)) : undefined
    await onAdd({ title: title.trim(), start: time ? `${day}T${time}` : day, ...(end ? { end } : {}) })
    setBusy(false)
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New event</DialogTitle>
          <DialogDescription>
            {day ? dayText(day) : ''}
            {time ? `, ${time}` : ', all day'}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(x) => {
            x.preventDefault()
            void save()
          }}
        >
          <Input autoFocus aria-label="Title" placeholder="Title" value={title} onChange={(x) => setTitle(x.target.value)} />
          <div className="flex gap-2">
            <Input type="date" aria-label="Day" value={day} onChange={(x) => setDay(x.target.value)} className="flex-1" />
            <Input type="time" aria-label="Time" value={time} onChange={(x) => setTime(x.target.value)} className="w-32" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!title.trim() || !day || busy}>
              Add event
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
