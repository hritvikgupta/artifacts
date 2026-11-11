/** Timelines and roadmaps: phases, tasks and milestones on dates — make one, read it, change it, see it. */
import { viewerOf } from '../../auth.ts'
import { z } from 'zod'
import { createTimelineItem, itemUrl } from '../../items.ts'
import { renderView } from '../../render/view.ts'
import { requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { addEntries, changeEntry, ENTRY_KINDS, removeEntries, saveTimeline, shiftEntries, spans, STATUSES, type TimelineData, timelineChecks, timelineData } from '../../timelines/timeline.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const entryFields = {
  title: z.string().describe('What gets done: "Write launch post", "Beta opens".'),
  kind: z.enum(ENTRY_KINDS).optional().describe('phase (a group; without dates it spans its entries), task (start to end, default), milestone (one day).'),
  start: z.string().optional().describe('YYYY-MM-DD; a milestone is on this day. Required but for a phase, which without dates spans its entries.'),
  end: z.string().optional().describe('YYYY-MM-DD, the last day (included). Tasks: default the start day.'),
  phase: z.string().optional().describe('The phase it belongs to, by id.'),
  progress: z.number().min(0).max(100).optional().describe('Tasks and phases: how far along, 0–100.'),
  status: z.enum(STATUSES).optional(),
  owner: z.string().optional().describe('Who does it: "Ana", "Design team".'),
  note: z.string().optional().describe('One line of context.'),
  url: z.string().optional().describe('Its ticket or doc.'),
}
const entry = z.object({ id: z.string().optional().describe('Short and stable: lowercase letters, digits, _ and - ("design", "beta-launch"). Made from the title when left out.'), ...entryFields })
const entryChange = z.object({
  id: z.string().describe('The entry to change, by id.'),
  ...entryFields,
  title: z.string().optional(),
  kind: z.enum(ENTRY_KINDS).optional(),
  status: z.enum([...STATUSES, '']).optional(),
  progress: z.union([z.number().min(0).max(100), z.literal('')]).optional(),
})
const dependency = z.object({ from: z.string().describe('The entry that must finish first.'), to: z.string().describe('The entry that waits on it.') })

/** The entries in a few fields each: the ids an agent uses next, and where each sits. */
const listed = (d: TimelineData) => d.entries.map((e) => ({ id: e.id, title: e.title, kind: e.kind, start: e.start, ...(e.end && e.kind !== 'milestone' ? { end: e.end } : {}), ...(e.phase ? { phase: e.phase } : {}) }))

export function registerTimelineTools({ server, actor }: ToolContext) {

  server.registerTool(
    'create_timeline',
    {
      description:
        'Make a timeline or roadmap in a space: phases holding tasks and milestones on dates, with owners, status, progress and dependencies (what waits on what). People see a Gantt chart and a list by date; they drag bars to new dates, set progress, draw dependencies and comment on an entry. ' +
        'Give phases, then their tasks and milestones (phase = the phase id), then dependencies. Dates as YYYY-MM-DD, only real ones. Read guide topic "timelines" first; check it with render_timeline.',
      inputSchema: {
        space_id: z.string(),
        title: z.string(),
        subtitle: z.string().optional().describe('One line: what it plans and how sure the dates are.'),
        entries: z.array(entry).max(200),
        dependencies: z.array(dependency).optional(),
      },
    },
    run((a: { space_id: string; title: string; subtitle?: string; entries: Array<Record<string, unknown>>; dependencies?: Array<{ from: string; to: string }> }) => {
      requireSpace(a.space_id, actor, 'edit')
      const item = createTimelineItem(a.space_id, actor, a.title, a)
      const d = timelineData(item)
      return { item_id: item.id, url: itemUrl(PUBLIC_URL, item), entries: listed(d), from: d.entries.map((e) => e.start).sort()[0] ?? null, to: d.entries.map((e) => e.end ?? e.start).sort().at(-1) ?? null, checks: timelineChecks(d) }
    }),
  )

  server.registerTool(
    'read_timeline',
    {
      description: 'A timeline as it is now, people\'s edits included: its entries in order with ids (what update_timeline and comment take), kinds, dates (a phase with auto: true spans its entries), phase, progress, status, owner, note, url, and the dependencies, plus checks.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'timeline')
      const d = timelineData(item)
      return { item_id: item.id, title: item.title, url: itemUrl(PUBLIC_URL, item), ...d, checks: timelineChecks(d) }
    }),
  )

  server.registerTool(
    'update_timeline',
    {
      description:
        'Change a timeline. Any of: title, subtitle; add_entries (after the others); change_entries (by id: the fields you give replace those fields, "" clears one — status, progress, owner, note, phase, dates); shift_entries (move an entry by a number of days, with everything that waits on it when with_dependents — "Build slips a week"); remove_entries (ids; a phase\'s entries stay, outside any phase; their dependencies go); order_entries (every id, in the new order); add_dependencies; remove_dependencies. Applied in that order, all or nothing; read_timeline first for the ids — people may have changed it.',
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        subtitle: z.string().optional(),
        add_entries: z.array(entry).optional(),
        change_entries: z.array(entryChange).optional(),
        shift_entries: z
          .array(z.object({ id: z.string(), days: z.number().int().describe('Days later (negative: earlier).'), with_dependents: z.boolean().optional().describe('Also move every entry that waits on it, and what waits on those.') }))
          .optional(),
        remove_entries: z.array(z.string()).optional(),
        order_entries: z.array(z.string()).optional(),
        add_dependencies: z.array(dependency).optional(),
        remove_dependencies: z.array(dependency).optional(),
      },
    },
    run((a: {
      item_id: string; title?: string; subtitle?: string
      add_entries?: Array<Record<string, unknown>>; change_entries?: Array<Record<string, unknown> & { id: string }>; shift_entries?: Array<{ id: string; days: number; with_dependents?: boolean }>; remove_entries?: string[]; order_entries?: string[]
      add_dependencies?: Array<{ from: string; to: string }>; remove_dependencies?: Array<{ from: string; to: string }>
    }) => {
      const { item } = requireItem(a.item_id, actor, 'edit')
      expectKind(item, 'timeline')
      let d: TimelineData = timelineData(item)
      if (a.subtitle !== undefined) d = { ...d, subtitle: a.subtitle }
      if (a.add_entries) d = addEntries(d, a.add_entries)
      for (const c of a.change_entries ?? []) d = changeEntry(d, c.id, c)
      for (const sh of a.shift_entries ?? []) d = shiftEntries(d, sh.id, sh.days, sh.with_dependents)
      if (a.remove_entries?.length) d = removeEntries(d, a.remove_entries)
      if (a.order_entries) {
        const byId = new Map(d.entries.map((e) => [e.id, e]))
        if (a.order_entries.length !== d.entries.length || a.order_entries.some((id) => !byId.has(id))) throw new Error('order_entries lists every entry id once, in the new order (read_timeline gives them).')
        d = { ...d, entries: a.order_entries.map((id) => byId.get(id)!) }
      }
      for (const dep of a.add_dependencies ?? []) if (!d.dependencies.some((x) => x.from === dep.from && x.to === dep.to)) d = { ...d, dependencies: [...d.dependencies, { from: dep.from, to: dep.to }] }
      for (const dep of a.remove_dependencies ?? []) {
        if (!d.dependencies.some((x) => x.from === dep.from && x.to === dep.to)) throw new Error(`There is no dependency ${dep.from} → ${dep.to}. read_timeline lists them.`)
        d = { ...d, dependencies: d.dependencies.filter((x) => !(x.from === dep.from && x.to === dep.to)) }
      }
      const before = new Set(timelineData(item).entries.map((e) => e.id))
      saveTimeline(item, d)
      if (a.title?.trim()) updateItem(item.id, { title: a.title })
      const saved = { ...d, entries: spans(d.entries) }
      return { ok: true, url: itemUrl(PUBLIC_URL, item), entries: listed(saved), added: saved.entries.filter((e) => !before.has(e.id)).map((e) => e.id), checks: timelineChecks(saved) }
    }),
  )

  server.registerTool(
    'render_timeline',
    {
      description:
        'See a timeline as people do: a screenshot of the Gantt chart (view chart) or of the list by date (view list), plus checks — dependencies whose dates overlap, entries past their end and not done, entries outside any phase, empty phases, tasks without owners — and errors the page hit.',
      inputSchema: { item_id: z.string(), view: z.enum(['chart', 'list']).optional().describe('Default chart.') },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, view }: { item_id: string; view?: 'chart' | 'list' }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'timeline')
        const r = await renderView(item, viewerOf(actor), { params: { view: view ?? 'chart' }, width: 1440, height: 860, max: view === 'list' ? 3 : 1 })
        const d = timelineData(item)
        return withImages(
          { url: itemUrl(PUBLIC_URL, item), entries: d.entries.length, checks: timelineChecks(d), page_errors: r.page_errors },
          r.images.map((img, i) => ({ caption: `${view === 'list' ? 'List' : 'Chart'}${r.images.length > 1 ? `, part ${i + 1}` : ''}:`, jpeg: img.jpeg })),
        )
      } catch (err) {
        return failure(err)
      }
    },
  )

}
