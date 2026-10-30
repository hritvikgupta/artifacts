/**
 * Calendars: events on days and at times, as in Google Calendar. A calendar's events are its own, a row each
 * in the calendar_events table: a title, a day ("2026-11-04", a whole-day event) or a time
 * ("2026-11-04T14:30"), an end (its last day, or the time it ends), a place, notes and a color. The item
 * keeps only the view it opens on. Every change is told to the space, so open calendars show it at once.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import type { Actor } from '../auth.ts'
import { db, now } from '../db.ts'
import { emitSpace } from '../events.ts'
import { type Item, setItemData } from '../spaces.ts'

export const VIEWS = ['month', 'week', 'list'] as const
export type CalendarView = (typeof VIEWS)[number]
/** An event's color: the app's chart colors. */
export const COLORS = ['blue', 'orange', 'teal', 'yellow', 'pink', 'green', 'purple', 'red'] as const
export type EventColor = (typeof COLORS)[number]

export type CalendarEvent = {
  id: string
  title: string
  /** "2026-11-04" for a whole day, "2026-11-04T14:30" for a time. */
  start: string
  /** Its last day ("2026-11-06": on the 4th, 5th and 6th), or the time it ends; left out, one day (or the default length). */
  end?: string
  all_day: boolean
  location?: string
  notes?: string
  color?: EventColor
}
export type Calendar = { view: CalendarView; events: CalendarEvent[] }
/** An event as given: by an agent, or the page. */
export type EventInput = { title?: string; start?: string; end?: string | null; location?: string | null; notes?: string | null; color?: string | null }

type Row = { id: string; item_id: string; title: string; start: string; end: string | null; location: string | null; notes: string | null; color: string | null; created_by: string | null; created_at: number; updated_at: number }

const MAX_EVENTS = 5000
const GIVEN = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?)?$/

const bad = (message: string) => new HTTPException(400, { message })
const pad = (n: number) => String(n).padStart(2, '0')
const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

export function calendarView(item: Item): CalendarView {
  const v = (item.data as { view?: CalendarView }).view
  return v && VIEWS.includes(v) ? v : 'month'
}

export function setView(item: Item, view: CalendarView) {
  setItemData(item.id, view === 'month' ? {} : { view })
}

// ---- days and times ----

/** A day and, for an event at a time, the time ("14:30"). */
type Moment = { day: string; time: string | null }
const momentText = (m: Moment) => (m.time ? `${m.day}T${m.time}` : m.day)
const minutesOf = (m: Moment) => Date.parse(`${m.day}T00:00:00Z`) / 60_000 + (m.time ? Number(m.time.slice(0, 2)) * 60 + Number(m.time.slice(3)) : 0)
function fromMinutes(total: number, timed: boolean): Moment {
  const d = new Date(total * 60_000)
  return { day: d.toISOString().slice(0, 10), time: timed ? `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : null }
}

/** A day or a time as given: "2026-11-04", "2026-11-04T14:30" or "2026-11-04 14:30". */
function readMoment(raw: string, what: string): Moment {
  const m = GIVEN.exec(raw.trim())
  const t = m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN
  if (!m || Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== `${m[1]}-${m[2]}-${m[3]}` || (m[4] && (Number(m[4]) > 23 || Number(m[5]) > 59))) {
    throw bad(`${what} is a day ("2026-11-04") or a day and a time ("2026-11-04T14:30"); "${raw}" is not one.`)
  }
  return { day: `${m[1]}-${m[2]}-${m[3]}`, time: m[4] ? `${pad(Number(m[4]))}:${m[5]}` : null }
}

/** An event's start and end together: both days or both times, the end not before the start. */
function checkSpan(s: Moment, e: Moment | null) {
  if (!e) return
  if (!!s.time !== !!e.time) throw bad('start and end are both days ("2026-11-04"), or both times ("2026-11-04T14:30").')
  if (minutesOf(e) < minutesOf(s) || (s.time && minutesOf(e) === minutesOf(s))) throw bad(`The end (${momentText(e)}) is before the start (${momentText(s)}).`)
}

function readColor(v: unknown): EventColor | null {
  if (v === null || v === undefined || v === '') return null
  const c = String(v).trim().toLowerCase()
  if (!COLORS.includes(c as EventColor)) throw bad(`color is one of ${COLORS.join(', ')}; "${String(v)}" is not.`)
  return c as EventColor
}

// ---- reading ----

const toEvent = (r: Row): CalendarEvent => ({
  id: r.id,
  title: r.title,
  start: r.start,
  ...(r.end ? { end: r.end } : {}),
  all_day: !r.start.includes('T'),
  ...(r.location ? { location: r.location } : {}),
  ...(r.notes ? { notes: r.notes } : {}),
  ...(r.color ? { color: r.color as EventColor } : {}),
})

/** The calendar's events in date order (whole days before times on the same day). */
export function listEvents(itemId: string): CalendarEvent[] {
  const rows = db.prepare('SELECT * FROM calendar_events WHERE item_id = ? ORDER BY substr(start, 1, 10), length(start), start, title, created_at').all(itemId) as Row[]
  return rows.map(toEvent)
}

export function resolveCalendar(item: Item): Calendar {
  return { view: calendarView(item), events: listEvents(item.id) }
}

export function findEvent(item: Item, id: string): CalendarEvent {
  const r = db.prepare('SELECT * FROM calendar_events WHERE id = ? AND item_id = ?').get(id, item.id) as Row | undefined
  if (!r) throw bad(`No event ${id} on this calendar. read_calendar lists the events with their ids.`)
  return toEvent(r)
}

// ---- changes ----

const told = (item: Item) => emitSpace(item.space_id, { type: 'calendar', itemId: item.id })

/** New events, checked, in one go; their ids in order. */
export function addEvents(item: Item, actor: Actor | null, inputs: EventInput[]): string[] {
  const count = (db.prepare('SELECT COUNT(*) AS n FROM calendar_events WHERE item_id = ?').get(item.id) as { n: number }).n
  if (count + inputs.length > MAX_EVENTS) throw bad(`A calendar holds up to ${MAX_EVENTS.toLocaleString('en-US')} events.`)
  const rows = inputs.map((input, i) => {
    if (!input.start) throw bad(`Event ${i + 1} needs start: its day ("2026-11-04") or day and time ("2026-11-04T14:30").`)
    const s = readMoment(input.start, 'start')
    const e = input.end ? readMoment(input.end, 'end') : null
    checkSpan(s, e)
    return { id: `ev_${nanoid(10)}`, title: text(input.title, 500) ?? '', start: momentText(s), end: e ? momentText(e) : null, location: text(input.location, 500), notes: text(input.notes, 10_000), color: readColor(input.color) }
  })
  const t = now()
  const insert = db.prepare('INSERT INTO calendar_events (id, item_id, title, start, end, location, notes, color, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
  db.transaction(() => {
    for (const r of rows) insert.run(r.id, item.id, r.title, r.start, r.end, r.location, r.notes, r.color, actor?.user.id ?? null, t, t)
    db.prepare('UPDATE items SET updated_at = ? WHERE id = ?').run(t, item.id)
  })()
  if (rows.length) told(item)
  return rows.map((r) => r.id)
}

/**
 * Changes an event. A new start without an end moves the end with it, so the event keeps its length; end
 * null clears it. Only what is given changes.
 */
export function changeEvent(item: Item, id: string, change: EventInput) {
  const ev = findEvent(item, id)
  const s = change.start !== undefined ? readMoment(change.start, 'start') : readMoment(ev.start, 'start')
  let e: Moment | null = ev.end ? readMoment(ev.end, 'end') : null
  if (change.end !== undefined) e = change.end ? readMoment(change.end, 'end') : null
  else if (change.start !== undefined && e) {
    const was = readMoment(ev.start, 'start')
    if (!!was.time !== !!s.time) throw bad(`${ev.title || 'This event'} has an end: give end too when moving it between a whole day and a time (or end: null to clear it).`)
    e = fromMinutes(minutesOf(e) + minutesOf(s) - minutesOf(was), !!s.time)
  }
  checkSpan(s, e)
  const next = {
    title: change.title !== undefined ? (text(change.title, 500) ?? '') : ev.title,
    start: momentText(s),
    end: e ? momentText(e) : null,
    location: change.location !== undefined ? text(change.location, 500) : (ev.location ?? null),
    notes: change.notes !== undefined ? text(change.notes, 10_000) : (ev.notes ?? null),
    color: change.color !== undefined ? readColor(change.color) : (ev.color ?? null),
  }
  const t = now()
  db.transaction(() => {
    db.prepare('UPDATE calendar_events SET title = ?, start = ?, end = ?, location = ?, notes = ?, color = ?, updated_at = ? WHERE id = ?').run(next.title, next.start, next.end, next.location, next.notes, next.color, t, id)
    db.prepare('UPDATE items SET updated_at = ? WHERE id = ?').run(t, item.id)
  })()
  told(item)
  return findEvent(item, id)
}

export function deleteEvents(item: Item, ids: string[]) {
  const gone = [...new Set(ids)].map((id) => findEvent(item, id).id)
  const t = now()
  db.transaction(() => {
    for (const id of gone) db.prepare('DELETE FROM calendar_events WHERE id = ?').run(id)
    db.prepare('UPDATE items SET updated_at = ? WHERE id = ?').run(t, item.id)
  })()
  if (gone.length) told(item)
  return gone
}

/** A copy's events: the same events in another calendar. */
export function copyEvents(from: CalendarEvent[], to: Item, actor: Actor) {
  addEvents(to, actor, from.map(({ id: _id, all_day: _a, ...e }) => e))
}
