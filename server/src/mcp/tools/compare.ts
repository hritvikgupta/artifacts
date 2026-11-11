/** Comparisons: options side by side on the same criteria — make one, read it, change it, see it. */
import { viewerOf } from '../../auth.ts'
import { z } from 'zod'
import {
  addCriteria, addOptions, bestByCriterion, changeCriterion, changeOption, clearValue, compareData, type CompareData, CRITERION_TYPES,
  fillImages, gaps, removeCriteria, removeOptions, saveCompare, setValue,
} from '../../compare/compare.ts'
import { createCompareItem, itemUrl } from '../../items.ts'
import { renderView } from '../../render/view.ts'
import { type Item, requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const SOURCES =
  'Every value comes from a page you read (the product page, a spec sheet, a pricing page, a review) — never from memory; give that page as source. Give null when you looked and did not find it: the table shows "Not found".'

const criterionFields = {
  label: z.string().describe('What the row is called: "Price", "Battery life".'),
  type: z.enum(CRITERION_TYPES).optional().describe('What its values are: text (default), number, money, percent, rating, yes_no.'),
  group: z.string().optional().describe('Rows with the same group sit together under it: "Pricing", "Performance".'),
  unit: z.string().optional().describe('number: what it is in — "GB", "hours", "per month".'),
  currency: z.string().optional().describe('money: an ISO code, default USD.'),
  max: z.number().optional().describe('rating: what it is out of, default 5.'),
  better: z.enum(['higher', 'lower']).optional().describe('Which way is better (numbers, money, percents, ratings, yes/no); the table marks the best in the row.'),
  highlight: z.boolean().optional().describe('Shown on the cards too: the three or four criteria that decide it.'),
  note: z.string().optional().describe('What it means or how it was measured.'),
}
const criterion = z.object({ key: z.string().optional().describe('Its id in values: lowercase letters, digits and _ ("battery_hours"); made from the label when left out.'), ...criterionFields })
const criterionChange = z.object({ key: z.string().describe('The criterion to change, by key.'), ...criterionFields, label: z.string().optional(), better: z.enum(['higher', 'lower', '']).optional() })

const scalar = z.union([z.string(), z.number(), z.boolean(), z.null()])
const cell = z.union([scalar, z.object({ value: scalar, note: z.string().optional().describe('A few words: "with the 2-year plan".'), source: z.string().optional().describe('The page it came from.'), image: z.string().optional().describe('A picture of this value, an http(s) address of an image on its page: the case, the colour, the screen. Shown in the table cell.') })])
const values = z
  .record(z.string(), cell)
  .optional()
  .describe('Criterion key → its value: a number for number/money/percent/rating, true/false for yes_no, text for text, null when not found; or { value, note, source, image }.')

const optionFields = {
  title: z.string().describe('Its name: "MacBook Air 13 (M4)".'),
  subtitle: z.string().optional().describe('One line under it: the maker, the plan, the model year.'),
  badge: z.string().optional().describe('A second label, as reviewers use them: "Runner-up", "Budget pick", "Upgrade pick" (the pick has its own).'),
  best_for: z.string().optional().describe('Who or what it suits, in a few words: "small teams on a budget".'),
  image: z.string().optional().describe('A picture of it: an http(s) address of an image on its page. Left out, Artifacts uses the picture its url\'s page offers for previews, when it has one.'),
  url: z.string().optional().describe('Its page: where to buy it, sign up or read more.'),
  link_label: z.string().optional().describe('The button for url: "Buy at Apple", "See pricing".'),
  summary: z.string().optional().describe('Two sentences on what it is and who it suits.'),
  pros: z.array(z.string()).optional().describe('Up to eight short strengths, each from its sources.'),
  cons: z.array(z.string()).optional().describe('Up to eight short weaknesses.'),
  pick: z.boolean().optional().describe('The one you recommend; at most one. Its card shows the verdict.'),
  why: z.string().optional().describe('Why it is the pick, from the values; shown only when there is no verdict.'),
  values,
}
const option = z.object(optionFields)
const optionChange = z.object({ id: z.string().describe('The option, by the id read_compare gives.'), ...optionFields, title: z.string().optional() })

/** The ids an agent uses next: criteria keys and option ids, in order. */
const listed = (d: CompareData) => ({ criteria: d.criteria.map((c) => ({ key: c.key, label: c.label, type: c.type })), options: d.options.map((o) => ({ id: o.id, title: o.title, ...(o.pick ? { pick: true } : {}) })) })

/** What read_compare and the edits return: the comparison as the agent works with it. */
function view(item: Item, data: CompareData) {
  return {
    item_id: item.id,
    title: item.title,
    subtitle: data.subtitle ?? null,
    verdict: data.verdict ?? null,
    url: itemUrl(PUBLIC_URL, item),
    criteria: data.criteria,
    options: data.options,
    best: bestByCriterion(data),
    missing: gaps(data),
  }
}

/** Facts about a comparison worth fixing before people read it; each names what to change. */
function checks(data: CompareData): string[] {
  const out: string[] = []
  const n = data.options.length
  if (n < 2) out.push(`It has ${n} option${n === 1 ? '' : 's'}; a comparison needs two or more.`)
  if (!data.criteria.length) out.push('It has no criteria: the table is empty. add_criteria, then set_values.')
  const g = gaps(data)
  const noValue = g.filter((x) => x.no_value.length)
  if (noValue.length) out.push(`No value yet (shown as "—"): ${noValue.map((x) => `${x.criterion} (${x.no_value.join(', ')})`).join('; ')}. Look each up; give null when you did not find it.`)
  const notFound = g.filter((x) => x.not_found.length)
  if (notFound.length) out.push(`Values not found: ${notFound.map((x) => `${x.criterion} (${x.not_found.join(', ')})`).join('; ')}.`)
  const noSource = g.filter((x) => x.no_source.length)
  if (noSource.length) out.push(`Values without a source: ${noSource.map((x) => `${x.criterion} (${x.no_source.join(', ')})`).join('; ')}.`)
  const imgs = data.options.filter((o) => o.image).length
  if (imgs && imgs < n) out.push(`${n - imgs} option${n - imgs === 1 ? ' has' : 's have'} no image while the others do: ${data.options.filter((o) => !o.image).map((o) => o.title).join(', ')}.`)
  const noUrl = data.options.filter((o) => !o.url)
  if (noUrl.length) out.push(`No url (no button on its card): ${noUrl.map((o) => o.title).join(', ')}.`)
  const pick = data.options.find((o) => o.pick)
  if (!pick && n > 1) out.push('No pick: mark the one you recommend — or say in the verdict why there is none.')
  if (pick && !data.verdict && !pick.why) out.push(`${pick.title} is the pick but there is no verdict saying why: give the verdict.`)
  if (!data.verdict && n > 1) out.push('No verdict: two or three sentences with the answer, the trade-off, and when another option is the better choice.')
  // Numbers written as text cannot be lined up or marked best.
  const numeric = /^[-+]?[$€£¥₹]?\s?\d[\d,]*(\.\d+)?\s?(%|[a-zA-Z]{1,8})?$/
  for (const c of data.criteria.filter((x) => x.type === 'text')) {
    const texts = data.options.map((o) => o.values[c.key]?.value).filter((v): v is string => typeof v === 'string')
    if (texts.length >= 2 && texts.every((t) => numeric.test(t.trim()))) out.push(`"${c.label}" is text but its values are numbers (${texts.slice(0, 3).join(', ')}): make it number (with unit), money or percent, and give the numbers, so the table can line them up and mark the best.`)
  }
  for (const [field, name] of [['summary', 'a summary'], ['pros', 'pros or cons'], ['best_for', 'best_for']] as const) {
    const have = data.options.filter((o) => (field === 'pros' ? o.pros?.length || o.cons?.length : o[field]))
    if (have.length && have.length < n) out.push(`${have.length} of ${n} options have ${name}, so the cards differ in length: ${data.options.filter((o) => !have.includes(o)).map((o) => o.title).join(', ')} ${n - have.length === 1 ? 'has' : 'have'} none.`)
  }
  const highlighted = data.criteria.filter((c) => c.highlight).length
  if (!highlighted && data.criteria.length) out.push('No criterion has highlight: the cards show no values. Highlight the three or four that decide it.')
  if (highlighted > 5) out.push(`${highlighted} criteria are highlighted; the cards read best with three or four.`)
  return out
}

export function registerCompareTools({ server, actor }: ToolContext) {

  server.registerTool(
    'create_compare',
    {
      description:
        'Make a comparison in a space: two to twelve options — products, tools, vendors, plans, candidates — side by side on the same criteria. People see a card for each option (the pick first, with why) and a table with the criteria in rows and the options in columns, the best value in each row marked; they comment on an option or on one value. ' +
        `Give the criteria first (key, label, type, better, highlight), then the options, each with its values by criterion key. ${SOURCES} Read guide topic "compare" first; check it with render_compare.`,
      inputSchema: {
        space_id: z.string(),
        title: z.string().describe('What is being compared: "Laptops for the design team".'),
        subtitle: z.string().optional().describe('One line: what these are and how they were chosen.'),
        verdict: z.string().optional().describe('The bottom line in two or three sentences, from the values.'),
        criteria: z.array(criterion).max(40),
        options: z.array(option).max(12),
      },
    },
    run(async (a: { space_id: string; title: string; subtitle?: string; verdict?: string; criteria: Array<Record<string, unknown>>; options: Array<Record<string, unknown>> }) => {
      requireSpace(a.space_id, actor, 'edit')
      const item = createCompareItem(a.space_id, actor, a.title, a)
      const { data, filled } = await fillImages(null, compareData(item))
      if (filled.length) saveCompare(item, data)
      return { item_id: item.id, url: itemUrl(PUBLIC_URL, item), ...listed(data), ...(filled.length ? { images_from_pages: filled } : {}), checks: checks(data) }
    }),
  )

  server.registerTool(
    'read_compare',
    {
      description: 'A comparison as it is now: title, subtitle, verdict, its criteria (by key), its options in order with their ids (what update_compare and comment take) and values, the best option(s) per criterion, and what is missing.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'compare')
      return view(item, compareData(item))
    }),
  )

  server.registerTool(
    'update_compare',
    {
      description:
        'Change a comparison. Any of: title, subtitle, verdict; add_criteria (after the others); change_criteria (by key: the fields you give replace those fields, "" clears one; values must fit a new type); remove_criteria (keys, with their values); order_criteria (every key, in the new order); ' +
        'add_options; change_options (by id: fields replace, "" clears one, values merge — the keys you give replace those values; pick: true moves the pick to it); remove_options (ids); order_options (every id); set_values (one value at a time: option id, criterion key, value — null for not found —, note, source); clear_values (option id, criterion key: back to no value). ' +
        `Applied in that order, all or nothing. ${SOURCES} read_compare first for the ids — people may have changed it.`,
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        subtitle: z.string().optional(),
        verdict: z.string().optional(),
        add_criteria: z.array(criterion).optional(),
        change_criteria: z.array(criterionChange).optional(),
        remove_criteria: z.array(z.string()).optional(),
        order_criteria: z.array(z.string()).optional(),
        add_options: z.array(option).optional(),
        change_options: z.array(optionChange).optional(),
        remove_options: z.array(z.string()).optional(),
        order_options: z.array(z.string()).optional(),
        set_values: z
          .array(z.object({ option: z.string().describe('Option id.'), criterion: z.string().describe('Criterion key.'), value: scalar, note: z.string().optional(), source: z.string().optional(), image: z.string().optional().describe('A picture of this value.') }))
          .optional(),
        clear_values: z.array(z.object({ option: z.string(), criterion: z.string() })).optional(),
      },
    },
    run(async (a: {
      item_id: string; title?: string; subtitle?: string; verdict?: string
      add_criteria?: Array<Record<string, unknown>>; change_criteria?: Array<Record<string, unknown> & { key: string }>; remove_criteria?: string[]; order_criteria?: string[]
      add_options?: Array<Record<string, unknown>>; change_options?: Array<Record<string, unknown> & { id: string }>; remove_options?: string[]; order_options?: string[]
      set_values?: Array<{ option: string; criterion: string; value: string | number | boolean | null; note?: string; source?: string; image?: string }>
      clear_values?: Array<{ option: string; criterion: string }>
    }) => {
      const { item } = requireItem(a.item_id, actor, 'edit')
      expectKind(item, 'compare')
      const old = compareData(item)
      let d = old
      if (a.subtitle !== undefined) d = { ...d, subtitle: a.subtitle || undefined }
      if (a.verdict !== undefined) d = { ...d, verdict: a.verdict || undefined }
      if (a.add_criteria) d = addCriteria(d, a.add_criteria)
      for (const c of a.change_criteria ?? []) d = changeCriterion(d, c.key, c)
      if (a.remove_criteria?.length) d = removeCriteria(d, a.remove_criteria)
      if (a.order_criteria) {
        const byKey = new Map(d.criteria.map((c) => [c.key, c]))
        if (a.order_criteria.length !== d.criteria.length || a.order_criteria.some((k) => !byKey.has(k))) throw new Error('order_criteria lists every criterion key once, in the new order (read_compare gives them).')
        d = { ...d, criteria: a.order_criteria.map((k) => byKey.get(k)!) }
      }
      if (a.add_options) d = addOptions(d, a.add_options)
      for (const c of a.change_options ?? []) d = changeOption(d, c.id, c)
      if (a.remove_options?.length) d = removeOptions(d, a.remove_options)
      if (a.order_options) {
        const byId = new Map(d.options.map((o) => [o.id, o]))
        if (a.order_options.length !== d.options.length || a.order_options.some((id) => !byId.has(id))) throw new Error('order_options lists every option id once, in the new order (read_compare gives them).')
        d = { ...d, options: a.order_options.map((id) => byId.get(id)!) }
      }
      for (const v of a.set_values ?? []) d = setValue(d, v.option, v.criterion, v)
      for (const v of a.clear_values ?? []) d = clearValue(d, v.option, v.criterion)
      const { data: withImages, filled } = await fillImages(old, d)
      d = withImages
      saveCompare(item, d)
      if (a.title?.trim()) updateItem(item.id, { title: a.title })
      const had = { options: new Set(old.options.map((o) => o.id)), criteria: new Set(old.criteria.map((c) => c.key)) }
      return {
        ok: true,
        url: itemUrl(PUBLIC_URL, item),
        ...listed(d),
        added: { options: d.options.filter((o) => !had.options.has(o.id)).map((o) => o.id), criteria: d.criteria.filter((c) => !had.criteria.has(c.key)).map((c) => c.key) },
        ...(filled.length ? { images_from_pages: filled } : {}),
        checks: checks(d),
      }
    }),
  )

  server.registerTool(
    'render_compare',
    {
      description:
        'See a comparison as people do: screenshots of the cards view and of the table (the window widens to show every column), plus checks — values not found or without a source, options without an image or a url, no pick or a pick without why, no highlighted criteria — and errors the page hit.',
      inputSchema: {
        item_id: z.string(),
        view: z.enum(['cards', 'table', 'both']).optional().describe('Default both.'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, view: which }: { item_id: string; view?: 'cards' | 'table' | 'both' }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'compare')
        const views = which === 'cards' ? ['cards'] : which === 'table' ? ['table'] : ['cards', 'table']
        const shots = []
        const errors: string[] = []
        for (const v of views) {
          const r = await renderView(item, viewerOf(actor), { params: { view: v }, width: 1280, height: 860, max: 2 })
          errors.push(...r.page_errors)
          shots.push(...r.images.map((img, i) => ({ caption: `${v === 'cards' ? 'Cards' : 'Table'}${r.images.length > 1 ? `, part ${i + 1}` : ''} (${r.width}px wide${r.more_below !== undefined && i === r.images.length - 1 ? '; more below' : ''}):`, jpeg: img.jpeg })))
        }
        const data = compareData(item)
        return withImages({ url: itemUrl(PUBLIC_URL, item), options: data.options.length, criteria: data.criteria.length, checks: checks(data), page_errors: [...new Set(errors)] }, shots)
      } catch (err) {
        return failure(err)
      }
    },
  )

}
