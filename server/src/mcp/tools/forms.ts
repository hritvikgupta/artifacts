/** Forms and surveys: make one, read it, change it, read the answers, keep them in a sheet, see it. */
import { viewerOf } from '../../auth.ts'
import { z } from 'zod'
import { checkQuestions, cleanLook, cleanQuestion, cleanQuestions, findQuestion, formData, type FormData, isAsked, QUESTION_TYPES, responseCount, responses, saveForm, storeMedia, summarize } from '../../forms/form.ts'
import { linkSheet } from '../../forms/sheet.ts'
import { createFormItem, itemUrl } from '../../items.ts'
import { renderView } from '../../render/view.ts'
import { getItem, requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const questionFields = {
  type: z.enum(QUESTION_TYPES).describe('short_text, long_text, number, email, date, single_choice, multi_choice, dropdown, image_choice (pick a picture), rating, nps (0–10), yes_no, ranking, matrix (several rows on one scale); image is not a question: a picture or video shown between them.'),
  title: z.string().describe('The question as people read it: "How did you hear about us?" For an image block: what it shows, for screen readers (not shown).'),
  description: z.string().optional().describe('A line under it that helps answer it.'),
  required: z.boolean().optional(),
  choices: z.array(z.string()).optional().describe('single_choice, multi_choice, dropdown, image_choice, ranking: the options, in order.'),
  images: z.array(z.string()).optional().describe('image_choice: a picture per choice, in the same order — a picture in the space (add_asset, find_images) or an https address (stored in the space for you).'),
  multiple: z.boolean().optional().describe('image_choice: people may pick more than one (max_choices to cap).'),
  url: z.string().optional().describe('image: the picture or video — a picture in the space or an https address (pictures are stored in the space for you), a .mp4 or .webm file, or a YouTube link.'),
  other: z.boolean().optional().describe('single_choice, multi_choice, dropdown: add "Other" with a text box.'),
  max_choices: z.number().int().min(1).optional().describe('multi_choice, image_choice with multiple: at most this many.'),
  min: z.number().optional().describe('number: the lowest allowed; rating: the scale\'s first value (default 1).'),
  max: z.number().optional().describe('number: the highest allowed; rating: the scale\'s last value (default 5).'),
  min_label: z.string().optional().describe('rating, nps: what the low end means — "Not at all".'),
  max_label: z.string().optional().describe('rating, nps: what the high end means — "Extremely".'),
  rows: z.array(z.string()).optional().describe('matrix: the things rated, one per row.'),
  columns: z.array(z.string()).optional().describe('matrix: the scale every row is rated on — "Poor", "Fair", "Good".'),
  placeholder: z.string().optional(),
  visible_if: z.string().optional().describe('Show it only when an earlier answer says so, as a SurveyJS expression: "{role} = \'Engineer\'", "{rating} <= 2", "{tools} contains \'Slack\'".'),
  required_if: z.string().optional().describe('Required only when this expression is true.'),
  page: z.string().optional().describe('The page title; questions in a row with the same page share a page. Leave out for one page.'),
}
const question = z.object({ name: z.string().optional().describe('Its id: lowercase letters, digits and _ ("role", "team_size"); answers are stored under it, expressions refer to it as {name}. Made from the title when left out.'), ...questionFields })
const questionChange = z.object({ name: z.string().describe('The question to change, by name (names cannot change: the answers are kept under them).'), ...questionFields, type: z.enum(QUESTION_TYPES).optional(), title: z.string().optional() })

const settings = {
  description: z.string().optional().describe('Under the title: what it is for, how long it takes, who sees the answers.'),
  submit_label: z.string().optional().describe('The send button: "Send", "Submit feedback". Default "Send".'),
  thank_you: z.string().optional().describe('What people see after they send it.'),
  anonymous: z.boolean().optional().describe('Hide who answered from everyone, the responses sheet included.'),
  look: z
    .object({
      cover: z.string().optional().describe('A wide picture across the top.'),
      logo: z.string().optional().describe('A logo beside the title.'),
      side: z.string().optional().describe('A picture or video beside the questions on wide screens (above them on phones): a picture, a .mp4 or .webm file, or a YouTube link.'),
      side_text: z.string().optional().describe('Words in the side panel, in Markdown: a heading, a few lines, a list, **bold**, [links](https://…). With or without a side picture.'),
      side_position: z.enum(['top', 'center', 'bottom']).optional().describe('Where the side picture sits in its panel: top (the words under it, the default), center, or bottom (the words above it).'),
      background: z.string().optional().describe('A picture behind the whole form.'),
      color: z.string().optional().describe('The main colour — buttons, chosen answers, focus — as #rrggbb.'),
      font: z.string().optional().describe('A Google Fonts family for all its text (find_fonts lists them).'),
      brand: z.boolean().optional().describe("Use the space's brand: its colours, fonts and logo (color, font and logo given here still win)."),
    })
    .optional()
    .describe('How it looks. Pictures are a picture in the space (add_asset, find_images) or an https address, stored in the space for you. In update_form the parts given replace those parts; "" clears one.'),
}

function checks(data: FormData): string[] {
  const out: string[] = []
  const asked = data.questions.filter(isAsked)
  if (!asked.length) out.push('It has no questions yet.')
  if (asked.length > 25) out.push(`${asked.length} questions; past about 25, people stop answering. Cut, or split into pages.`)
  const required = asked.filter((q) => q.required).length
  if (asked.length && required === asked.length && asked.length > 3) out.push('Every question is required; keep required for the answers you cannot do without.')
  for (const q of asked) {
    if (q.type === 'long_text' && asked.indexOf(q) === 0) out.push(`It opens with a long-text question ("${q.title}"); open with one that is quick to answer.`)
    if (q.type === 'single_choice' && (q.choices?.length ?? 0) > 12) out.push(`"${q.title}" has ${q.choices!.length} choices; use dropdown past about 12.`)
  }
  if (!data.description) out.push('No description: say what it is for and how long it takes.')
  if (data.closed) out.push('It is closed: nobody can send answers.')
  if (data.sheet && !getItem(data.sheet)) out.push('Its responses sheet was deleted; responses_to_sheet makes a new one.')
  return out
}

export function registerFormTools({ server, actor }: ToolContext) {

  server.registerTool(
    'create_form',
    {
      description:
        'Make a form or survey in a space: questions people in the space answer once each (they can change their answers) — short and long text, number, email, date, single and multiple choice, dropdown, picture choice, rating, NPS, yes/no, ranking and matrix — with required questions, conditions (visible_if) and pages, pictures and videos between the questions, and a look (cover, logo, a picture or video beside the questions, background, colour, font, or the space\'s brand). ' +
        'You read the answers with read_responses and can keep them in a spreadsheet with responses_to_sheet. People comment on a question. Read guide topic "forms" first; check it with render_form.',
      inputSchema: { space_id: z.string(), title: z.string(), ...settings, questions: z.array(question).max(60) },
    },
    run(async (a: { space_id: string; title: string; questions: Array<Record<string, unknown>>; look?: Record<string, unknown> } & Partial<Omit<FormData, 'questions' | 'look'>>) => {
      requireSpace(a.space_id, actor, 'edit')
      await storeMedia(a.space_id, a.questions, a.look)
      const item = createFormItem(a.space_id, actor, a.title, a)
      const data = formData(item)
      return { item_id: item.id, url: itemUrl(PUBLIC_URL, item), questions: data.questions.map((q) => q.name), checks: checks(data) }
    }),
  )

  server.registerTool(
    'read_form',
    {
      description: 'A form as it is now: its settings, its questions in order by name (what update_form and comment take), how many people answered, whether it is closed, and its responses sheet.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'form')
      const { sheet_rows: _rows, ...data } = formData(item)
      return { item_id: item.id, title: item.title, url: itemUrl(PUBLIC_URL, item), ...data, responses: responseCount(item.id), sheet_url: data.sheet && getItem(data.sheet) ? itemUrl(PUBLIC_URL, getItem(data.sheet)!) : null }
    }),
  )

  server.registerTool(
    'update_form',
    {
      description:
        'Change a form. Any of: title and the settings (look: the parts given replace those parts, "" clears one); closed (true stops new answers, false opens it again); add_questions (after the others); change_questions (by name: the fields you give replace those fields, "" clears one); remove_questions (names; their answers stay in the responses); order_questions (every name, in the new order). Applied in that order. ' +
        'People who answered keep their answers; a changed question shows their old answer if it still fits.',
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        ...settings,
        closed: z.boolean().optional(),
        add_questions: z.array(question).optional(),
        change_questions: z.array(questionChange).optional(),
        remove_questions: z.array(z.string()).optional(),
        order_questions: z.array(z.string()).optional(),
      },
    },
    run(async (a: { item_id: string; title?: string; closed?: boolean; add_questions?: Array<Record<string, unknown>>; change_questions?: Array<Record<string, unknown> & { name: string }>; remove_questions?: string[]; order_questions?: string[]; look?: Record<string, unknown> } & Partial<Omit<FormData, 'questions' | 'look'>>) => {
      const { item } = requireItem(a.item_id, actor, 'edit')
      expectKind(item, 'form')
      const data = formData(item)
      await storeMedia(item.space_id, [...(a.add_questions ?? []), ...(a.change_questions ?? [])], a.look)
      const look: Record<string, unknown> = { ...data.look }
      for (const [k, v] of Object.entries(a.look ?? {})) look[k] = v === '' ? undefined : v
      let questions = [...data.questions]
      if (a.add_questions) questions = [...questions, ...cleanQuestions(a.add_questions)]
      for (const c of a.change_questions ?? []) {
        const old = findQuestion({ ...data, questions }, c.name)
        const merged: Record<string, unknown> = { ...old }
        for (const [k, v] of Object.entries(c)) merged[k] = v === '' ? undefined : v
        questions = questions.map((q) => (q.name === old.name ? cleanQuestion(merged) : q))
      }
      if (a.remove_questions?.length) {
        for (const n of a.remove_questions) findQuestion({ ...data, questions }, n)
        questions = questions.filter((q) => !a.remove_questions!.includes(q.name))
      }
      if (a.order_questions) {
        const byName = new Map(questions.map((q) => [q.name, q]))
        if (a.order_questions.length !== questions.length || a.order_questions.some((n) => !byName.has(n))) throw new Error('order_questions lists every question name once, in the new order (read_form gives them).')
        questions = a.order_questions.map((n) => byName.get(n)!)
      }
      checkQuestions(questions)
      const given = (k: 'description' | 'submit_label' | 'thank_you') => (a[k] !== undefined ? a[k] : data[k])
      const next: FormData = {
        ...data,
        description: given('description'),
        submit_label: given('submit_label'),
        thank_you: given('thank_you'),
        anonymous: (a.anonymous ?? data.anonymous) || undefined,
        closed: (a.closed ?? data.closed) || undefined,
        look: a.look ? cleanLook(look) : data.look,
        questions,
      }
      saveForm(item, next)
      if (a.title?.trim()) updateItem(item.id, { title: a.title })
      return { ok: true, url: itemUrl(PUBLIC_URL, item), questions: questions.map((q) => q.name), checks: checks(next) }
    }),
  )

  server.registerTool(
    'read_responses',
    {
      description:
        'What people answered: per question a summary (counts per choice, the average and spread of ratings, the NPS score, the average place in rankings, counts per matrix row, the texts written), and — with all — every response with who sent it (unless the form is anonymous) and when.',
      inputSchema: { item_id: z.string(), all: z.boolean().optional().describe('Also every response, newest last.'), limit: z.number().int().min(1).max(500).optional().describe('With all: the newest this many (default 100).') },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id, all, limit }: { item_id: string; all?: boolean; limit?: number }) => {
      const { item } = requireItem(item_id, actor, 'edit')
      expectKind(item, 'form')
      const data = formData(item)
      const list = responses(item.id)
      return {
        responses: list.length,
        summary: summarize(data, list),
        ...(all ? { all: list.slice(-(limit ?? 100)).map((r) => ({ who: data.anonymous ? null : r.user_name, at: new Date(r.updated_at).toISOString(), answers: r.data })) } : {}),
      }
    }),
  )

  server.registerTool(
    'responses_to_sheet',
    {
      description: 'Keep a form\'s responses in a spreadsheet in the same space: one row per response, a column per question, on a tab named Responses. Made the first time; from then on every new or changed response updates it. Returns the sheet — build charts or a dashboard from it.',
      inputSchema: { item_id: z.string() },
    },
    run(async ({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor, 'edit')
      expectKind(item, 'form')
      const out = await linkSheet(item, actor)
      const sheet = getItem(out.sheet)!
      return { sheet_id: sheet.id, url: itemUrl(PUBLIC_URL, sheet), rows: out.rows, tab: 'Responses' }
    }),
  )

  server.registerTool(
    'render_form',
    {
      description:
        'See a form as people do: screenshots of every page of questions laid out in one column (view form), or of the responses summary (view responses), plus checks — too many questions, every question required, a long-text opener, no description — and errors the page hit.',
      inputSchema: { item_id: z.string(), view: z.enum(['form', 'responses']).optional().describe('Default form.') },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, view }: { item_id: string; view?: 'form' | 'responses' }) => {
      try {
        const { item } = requireItem(item_id, actor, view === 'responses' ? 'edit' : 'view')
        expectKind(item, 'form')
        const r = await renderView(item, viewerOf(actor), { params: { view: view ?? 'form' }, width: 1100, height: 900, max: 3 })
        const data = formData(item)
        return withImages(
          { url: itemUrl(PUBLIC_URL, item), questions: data.questions.filter(isAsked).length, responses: responseCount(item.id), checks: checks(data), page_errors: r.page_errors, ...(r.more_below !== undefined ? { more_below: true } : {}) },
          r.images.map((img, i) => ({ caption: `${view === 'responses' ? 'Responses' : 'Form'}, part ${i + 1}:`, jpeg: img.jpeg })),
        )
      } catch (err) {
        return failure(err)
      }
    },
  )

}
