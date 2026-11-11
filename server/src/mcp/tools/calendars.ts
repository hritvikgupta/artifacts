/** Calendars: events on their days and times — make one, read it, change it, see it. */
import { viewerOf } from '../../auth.ts'
import { z } from 'zod'
import { addEvents, type Calendar, type CalendarView, changeEvent, COLORS, deleteEvents, type EventInput, resolveCalendar, setView, VIEWS } from '../../calendars/calendar.ts'
import { createCalendarItem, itemUrl } from '../../items.ts'
import { renderView } from '../../render/view.ts'
import { type Item, requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const fields = {
  title: z.string().describe('What it is, read in a small box on a month grid: "Launch: pricing page", "Ana — off", "Webinar: AI in finance".'),
  start: z.string().describe('Its day ("2026-11-12": a whole-day event) or day and time ("2026-11-12T09:30").'),
  end: z.string().describe('Its last day ("2026-11-14": on the 12th, 13th and 14th), or the time it ends ("2026-11-12T10:30"). Left out, one day (a timed event gets the calendar\'s default hour).'),
  location: z.string().describe('Where: a room, an address, a call link.'),
  notes: z.string().describe('What people need to know: the agenda, who comes, links.'),
  color: z.enum(COLORS).describe('Its color, for a kind of event people look for: one color per team, channel or type.'),
}
const newEvent = z.object({ title: fields.title, start: fields.start, end: fields.end.optional(), location: fields.location.optional(), notes: fields.notes.optional(), color: fields.color.optional() })
const view = z.enum(VIEWS).describe('What it opens on: month (the default), week (days with their hours) or list (the events in order, day by day).')

/** The calendar as an agent reads it: its events in date order (between from and to). */
function readable(item: Item, cal: Calendar, range: { from?: string; to?: string } = {}) {
  const inRange = cal.events.filter((e) => (!range.from || (e.end ?? e.start).slice(0, 10) >= range.from) && (!range.to || e.start.slice(0, 10) <= range.to))
  return {
    item_id: item.id,
    title: item.title,
    url: itemUrl(PUBLIC_URL, item),
    view: cal.view,
    count: cal.events.length,
    ...(range.from || range.to ? { shown: inRange.length } : {}),
    events: inRange.map(({ all_day: _a, ...e }) => e),
  }
}

/** What to fix before people use it. */
function checks(cal: Calendar): string[] {
  const out: string[] = []
  if (!cal.events.length) out.push('No events yet: add_events.')
  const untitled = cal.events.filter((e) => !e.title.trim()).length
  if (untitled) out.push(`${untitled} event${untitled === 1 ? ' has' : 's have'} no title.`)
  return out
}

export function registerCalendarTools({ server, actor }: ToolContext) {
  server.registerTool(
    'create_calendar',
    {
      description:
        'Add a calendar to a space: events on their days and times, by month, week or list, as in Google Calendar. Its events are its own (a title, a day or a time, an end, a place, notes, a color); people drag them to another day, click a day to add one, and open one to change it. Read guide topic "calendar" first; check it with render_calendar.',
      inputSchema: {
        space_id: z.string(),
        title: z.string().describe('What the calendar holds: "Content calendar", "Launch plan", "Team time off".'),
        view: view.optional(),
        events: z.array(newEvent).max(1000).optional(),
      },
    },
    run((a: { space_id: string; title: string; view?: CalendarView; events?: EventInput[] }) => {
      requireSpace(a.space_id, actor, 'edit')
      const item = createCalendarItem(a.space_id, actor, a.title, a)
      const cal = resolveCalendar(item)
      return { ...readable(item, cal), checks: checks(cal) }
    }),
  )

  server.registerTool(
    'read_calendar',
    {
      description: 'A calendar as it is now: its events in date order, each with its id (what update_calendar and comment take), title, start, end, location, notes and color. Give from and to to read only the events between two days.',
      inputSchema: {
        item_id: z.string(),
        from: z.string().optional().describe('Only events on or after this day (YYYY-MM-DD).'),
        to: z.string().optional().describe('Only events on or before this day (YYYY-MM-DD).'),
      },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id, from, to }: { item_id: string; from?: string; to?: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'calendar')
      return readable(item, resolveCalendar(item), { from, to })
    }),
  )

  server.registerTool(
    'update_calendar',
    {
      description:
        'Change a calendar: its title and the view it opens on; add events; change events (any of title, start, end, location, notes, color — a new start without an end moves the end with it, so the event keeps its length; end null clears it); delete events (only when the person asked for it). Changes apply in that order.',
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        view: view.optional(),
        add_events: z.array(newEvent).max(1000).optional(),
        change_events: z
          .array(
            z.object({
              event: z.string().describe('Its id from read_calendar.'),
              title: fields.title.optional(),
              start: fields.start.optional(),
              end: fields.end.nullable().optional(),
              location: fields.location.nullable().optional(),
              notes: fields.notes.nullable().optional(),
              color: fields.color.nullable().optional(),
            }),
          )
          .max(1000)
          .optional(),
        delete_events: z.array(z.string()).max(1000).optional().describe('Events deleted, by id. Deleting can\'t be undone.'),
      },
    },
    run((a: { item_id: string; title?: string; view?: CalendarView; add_events?: EventInput[]; change_events?: Array<EventInput & { event: string }>; delete_events?: string[] }) => {
      const fresh = () => {
        const { item } = requireItem(a.item_id, actor, 'edit')
        expectKind(item, 'calendar')
        return item
      }
      let item = fresh()
      if (a.view) setView(item, a.view)
      const added = a.add_events?.length ? addEvents(fresh(), actor, a.add_events) : []
      for (const { event, ...change } of a.change_events ?? []) changeEvent(fresh(), event, change)
      const deleted = a.delete_events?.length ? deleteEvents(fresh(), a.delete_events) : []
      if (a.title?.trim()) updateItem(a.item_id, { title: a.title })
      item = fresh()
      const cal = resolveCalendar(item)
      return { ...readable(item, cal), ...(added.length ? { added } : {}), ...(deleted.length ? { deleted } : {}), checks: checks(cal) }
    }),
  )

  server.registerTool(
    'render_calendar',
    {
      description: 'See a calendar as people do: a screenshot of the view it opens on (by default on the month of the next event), plus checks and errors the page hit. Give date to see another month or week.',
      inputSchema: {
        item_id: z.string(),
        date: z.string().optional().describe('A day in the month or week to show (YYYY-MM-DD).'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, date }: { item_id: string; date?: string }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'calendar')
        const r = await renderView(item, viewerOf(actor), { width: 1280, height: 900, max: 1, ...(date ? { params: { date } } : {}) })
        const cal = resolveCalendar(item)
        return withImages({ ...readable(item, cal), checks: checks(cal), page_errors: r.page_errors }, r.images.map((img) => ({ caption: `${item.title}:`, jpeg: img.jpeg })))
      } catch (err) {
        return failure(err)
      }
    },
  )
}
