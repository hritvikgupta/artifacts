/**
 * Forms and surveys: questions people answer in the space, one response each (they can change it).
 * The questions live in the item's data in Folio's own shape, which becomes SurveyJS JSON for the browser
 * (SurveyJS Form Library, MIT, draws the form and checks the answers as people type). Responses are rows
 * of form_responses; a form can keep a spreadsheet of them up to date.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { addImageFromUrl, storedFile } from '../assets/images.ts'
import type { Actor } from '../auth.ts'
import { brandView, spaceBrand } from '../brands.ts'
import { fontHref, googleFamily } from '../design/fonts.ts'
import { db, now } from '../db.ts'
import { emitSpace } from '../events.ts'
import { type Cell, quoteTab, sheets } from '../sheets/engine.ts'
import { getItem, type Item, setItemData } from '../spaces.ts'

export const QUESTION_TYPES = ['short_text', 'long_text', 'number', 'email', 'date', 'single_choice', 'multi_choice', 'dropdown', 'image_choice', 'rating', 'nps', 'yes_no', 'ranking', 'matrix', 'image'] as const
export type QuestionType = (typeof QUESTION_TYPES)[number]
const CHOICE_TYPES: QuestionType[] = ['single_choice', 'multi_choice', 'dropdown', 'image_choice', 'ranking']
/** A picture or video between the questions: shown, never answered. */
export const isAsked = (q: Question) => q.type !== 'image'

export type Question = {
  /** Its id: the key its answers are stored under, and what expressions refer to as {name}. */
  name: string
  type: QuestionType
  title: string
  description?: string
  required?: boolean
  /** single_choice, multi_choice, dropdown, image_choice, ranking: the options. */
  choices?: string[]
  /** image_choice: a picture per choice, in the same order. */
  images?: string[]
  /** image_choice: people may pick more than one. */
  multiple?: boolean
  /** image: the picture or video shown (a picture in the space, a .mp4 or .webm file, or a YouTube link); its title is what it shows, for screen readers. */
  url?: string
  /** single_choice, multi_choice, dropdown: an "Other" option with a text box. */
  other?: boolean
  /** multi_choice, image_choice with multiple: at most this many picked. */
  max_choices?: number
  /** number: the range allowed; rating: the scale (default 1 to 5). */
  min?: number
  max?: number
  /** rating and nps: what the ends of the scale mean. */
  min_label?: string
  max_label?: string
  /** matrix: the things rated (rows) on one scale (columns). */
  rows?: string[]
  columns?: string[]
  placeholder?: string
  /** SurveyJS expressions on other answers: "{role} = 'Engineer'". */
  visible_if?: string
  required_if?: string
  /** Questions with the same page, one after another, share a page; the page's title. */
  page?: string
}

/** How the form looks: pictures around it, its colour and font, or the space's brand. */
export type FormLook = {
  /** A wide picture across the top. */
  cover?: string
  /** A logo beside the title. */
  logo?: string
  /** A picture or video beside the questions (above them on narrow screens): a picture, a .mp4 or .webm file, or a YouTube link. */
  side?: string
  /** Words beside the questions, with the side picture, in Markdown: a heading, paragraphs, lists, **bold**, [links](https://…). */
  side_text?: string
  /** Where the side picture sits in its panel: top (the words under it), center, or bottom (the words above it). Default top. */
  side_position?: 'top' | 'center' | 'bottom'
  /** A picture behind the whole form. */
  background?: string
  /** The main colour (buttons, chosen answers, focus) as #rrggbb. */
  color?: string
  /** A Google Fonts family for all its text. */
  font?: string
  /** The space's brand: its colours and fonts, and its logo when the form has none. `color` and `font` still win. */
  brand?: boolean
}

export type FormData = {
  look?: FormLook
  description?: string
  submit_label?: string
  /** What people see after they send it (plain text, paragraphs by blank lines). */
  thank_you?: string
  /** No new responses. */
  closed?: boolean
  /** People's names are not shown with their answers. */
  anonymous?: boolean
  /** A spreadsheet kept up to date with the responses, and how many rows were last written to it. */
  sheet?: string
  sheet_rows?: number
  questions: Question[]
}

export const MAX_QUESTIONS = 60
const NAME = /^[a-z][a-z0-9_]{0,39}$/
const bad = (message: string) => new HTTPException(400, { message })
const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const list = (v: unknown, max: number, each = 200) => {
  const out = Array.isArray(v) ? v.map((x) => str(x, each)).filter((x): x is string => !!x) : []
  if (out.length > max) throw bad(`At most ${max} items in a list (got ${out.length}).`)
  return out.length ? out : undefined
}
const compact = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T
/** A YouTube video's id, from a watch, short, embed or youtu.be link. */
const youtubeId = (url: string) => url.match(/^https:\/\/(?:(?:www|m)\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,20})/)?.[1] ?? null
/** What a link shows: a YouTube video, a video file, or a picture. */
export const mediaKind = (url: string): 'youtube' | 'video' | 'image' => (youtubeId(url) ? 'youtube' : /^https:\/\/[^?#]+\.(mp4|webm)([?#]|$)/i.test(url) ? 'video' : 'image')
const STORED = /^\/api\/uploads\/f_[A-Za-z0-9_-]{12}$/

/** A link the form can show: a picture stored in the space, or an https address (YouTube links as their embed address). */
function mediaUrl(v: unknown, what: string, video: boolean): string | undefined {
  const url = str(v, 2000)
  if (!url) return undefined
  if (STORED.test(url)) return url
  if (!/^https:\/\//.test(url)) throw bad(`${what}: give a picture stored in the space (add_asset gives one) or an https address.`)
  const id = youtubeId(url)
  if (!video && mediaKind(url) !== 'image') throw bad(`${what} takes a picture, not a video.`)
  return id ? `https://www.youtube.com/embed/${id}` : url
}

/**
 * Pictures named by a web address are copied into the space first, so the form keeps showing them and its
 * published page can serve them; videos (files and YouTube) stay links. Pictures already in the space are
 * checked to be this space's.
 */
async function stored(spaceId: string, url: unknown): Promise<unknown> {
  if (typeof url !== 'string' || !url.trim()) return url
  const u = url.trim()
  if (STORED.test(u)) {
    if (storedFile(u.split('/').pop()!)?.space_id !== spaceId) throw bad(`${u} is not a picture in this space.`)
    return u
  }
  if (!/^https:\/\//.test(u) || mediaKind(u) !== 'image') return u
  return (await addImageFromUrl(spaceId, u)).url
}

/** The pictures in questions and in a look, stored in the space before they are checked. */
export async function storeMedia(spaceId: string, questions: Array<Record<string, unknown>> | undefined, look: Record<string, unknown> | undefined) {
  for (const q of questions ?? []) {
    if (q.url !== undefined) q.url = await stored(spaceId, q.url)
    if (Array.isArray(q.images)) q.images = await Promise.all(q.images.map((x) => stored(spaceId, x)))
  }
  for (const k of ['cover', 'logo', 'side', 'background'] as const) if (look?.[k] !== undefined) look[k] = await stored(spaceId, look[k])
}

/** A look as given, checked: links, a #rrggbb colour, a font Google Fonts has. */
export function cleanLook(raw: Record<string, unknown> | undefined): FormLook | undefined {
  if (!raw) return undefined
  if (raw.side_position !== undefined && !['top', 'center', 'bottom'].includes(raw.side_position as string)) throw bad(`side_position is top, center or bottom (got ${String(raw.side_position)}).`)
  const color = str(raw.color, 7)
  if (color && !/^#[0-9a-f]{6}$/i.test(color)) throw bad(`The colour is ${color}; give it as #rrggbb.`)
  const font = str(raw.font, 80)
  const family = font ? googleFamily(font) : null
  if (font && !family) throw bad(`"${font}" is not a Google Fonts family (find_fonts lists them).`)
  const look = compact({
    cover: mediaUrl(raw.cover, 'The cover', false),
    logo: mediaUrl(raw.logo, 'The logo', false),
    side: mediaUrl(raw.side, 'The side picture or video', true),
    side_text: typeof raw.side_text === 'string' && raw.side_text.trim() ? raw.side_text.trim().slice(0, 3000) : undefined,
    side_position: raw.side_position === 'center' || raw.side_position === 'bottom' ? (raw.side_position as 'center' | 'bottom') : undefined,
    background: mediaUrl(raw.background, 'The background', false),
    color: color?.toLowerCase(),
    font: family?.family,
    brand: raw.brand === true || undefined,
  })
  return Object.keys(look).length ? look : undefined
}

/** A form's look as the page uses it: the look, its font's stylesheet, and the space's brand when it asks for it. */
export function lookOf(spaceId: string, look: FormLook | undefined) {
  const brand = look?.brand ? spaceBrand(spaceId) : null
  return { look: look ?? {}, font_href: look?.font ? fontHref([look.font]) : null, brand: brand ? brandView(brand) : null }
}

export const nameFrom = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'q_$1').slice(0, 40) || 'question'

export function cleanQuestion(raw: Record<string, unknown>): Question {
  const title = str(raw.title, 300)
  if (!title) throw bad('Every question needs a title.')
  const name = str(raw.name, 40) ?? nameFrom(title)
  if (!NAME.test(name)) throw bad(`Question name "${name}" must be lowercase letters, digits and _, starting with a letter.`)
  const type = raw.type as QuestionType
  if (!QUESTION_TYPES.includes(type)) throw bad(`"${title}" has type "${String(raw.type)}"; use one of ${QUESTION_TYPES.join(', ')}.`)
  if (type === 'image') {
    const url = mediaUrl(raw.url, `"${title}"`, true)
    if (!url) throw bad(`"${title}" is an image block: give url (a picture, a video file or a YouTube link); its title says what it shows.`)
    return compact({ name, type, title, url, visible_if: str(raw.visible_if, 300), page: str(raw.page, 120) })
  }
  const q: Question = {
    name,
    type,
    title,
    description: str(raw.description, 500),
    required: raw.required === true || undefined,
    placeholder: type === 'short_text' || type === 'long_text' || type === 'number' || type === 'email' ? str(raw.placeholder, 120) : undefined,
    visible_if: str(raw.visible_if, 300),
    required_if: str(raw.required_if, 300),
    page: str(raw.page, 120),
  }
  if (CHOICE_TYPES.includes(type)) {
    q.choices = list(raw.choices, 40)
    if (!q.choices || q.choices.length < 2) throw bad(`"${title}" is ${type}: give at least two choices.`)
    if (new Set(q.choices).size !== q.choices.length) throw bad(`"${title}" lists a choice twice.`)
    if (type !== 'ranking' && type !== 'image_choice') q.other = raw.other === true || undefined
    if (type === 'multi_choice') q.max_choices = num(raw.max_choices)
  }
  if (type === 'image_choice') {
    const images = Array.isArray(raw.images) ? raw.images.map((x, i) => mediaUrl(x, `"${title}", picture ${i + 1}`, false)) : []
    if (images.length !== q.choices!.length || images.some((x) => !x)) throw bad(`"${title}" is image_choice: give images, one picture per choice in the same order (${q.choices!.length}).`)
    q.images = images as string[]
    q.multiple = raw.multiple === true || undefined
    if (q.multiple) q.max_choices = num(raw.max_choices)
  }
  if (type === 'number') [q.min, q.max] = [num(raw.min), num(raw.max)]
  if (type === 'rating') {
    q.min = num(raw.min) ?? 1
    q.max = num(raw.max) ?? 5
    if (!Number.isInteger(q.min) || !Number.isInteger(q.max) || q.max - q.min < 1 || q.max - q.min > 10) throw bad(`"${title}": a rating runs between two whole numbers, 2 to 11 steps (got ${q.min} to ${q.max}).`)
  }
  if (type === 'rating' || type === 'nps') [q.min_label, q.max_label] = [str(raw.min_label, 60), str(raw.max_label, 60)]
  if (type === 'matrix') {
    q.rows = list(raw.rows, 30)
    q.columns = list(raw.columns, 10, 60)
    if (!q.rows?.length || !q.columns || q.columns.length < 2) throw bad(`"${title}" is a matrix: give rows (the things rated) and at least two columns (the scale).`)
  }
  return compact(q)
}

/** The questions, checked together: unique names, and expressions that only name questions that exist. */
export function cleanQuestions(raw: Array<Record<string, unknown>>): Question[] {
  if (raw.length > MAX_QUESTIONS) throw bad(`A form holds up to ${MAX_QUESTIONS} questions.`)
  const out = raw.map(cleanQuestion)
  checkQuestions(out)
  return out
}

export function checkQuestions(questions: Question[]) {
  const names = new Set<string>()
  for (const q of questions) {
    if (names.has(q.name)) throw bad(`Two questions have the name "${q.name}".`)
    names.add(q.name)
  }
  for (const q of questions) {
    for (const expr of [q.visible_if, q.required_if]) {
      for (const [, ref] of (expr ?? '').matchAll(/\{([^}]+)\}/g)) {
        if (!names.has(ref)) throw bad(`"${q.title}" refers to {${ref}}, which is not a question here. The names are: ${[...names].join(', ')}.`)
      }
    }
  }
}

export function formData(item: Item): FormData {
  const d = item.data as Partial<FormData>
  return { ...d, questions: Array.isArray(d.questions) ? d.questions : [] }
}

export function saveForm(item: Item, data: FormData) {
  if (data.questions.length > MAX_QUESTIONS) throw bad(`A form holds up to ${MAX_QUESTIONS} questions.`)
  checkQuestions(data.questions)
  setItemData(item.id, compact({ ...data, description: data.description || undefined, thank_you: data.thank_you || undefined, submit_label: data.submit_label || undefined }))
}

export function findQuestion(data: FormData, ref: string | number): Question {
  const q = typeof ref === 'number' ? data.questions[ref - 1] : data.questions.find((x) => x.name === ref)
  if (!q) throw bad(`No question ${ref} on this form. read_form lists them by name.`)
  return q
}

// ---- SurveyJS ----

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

function surveyQuestion(q: Question): Record<string, unknown> {
  const base = compact({ name: q.name, title: q.title, description: q.description, isRequired: q.required, visibleIf: q.visible_if, requiredIf: q.required_if })
  switch (q.type) {
    case 'short_text':
      return { ...base, type: 'text', placeholder: q.placeholder }
    case 'long_text':
      return { ...base, type: 'comment', placeholder: q.placeholder, autoGrow: true }
    case 'number':
      return compact({ ...base, type: 'text', inputType: 'number', min: q.min, max: q.max, placeholder: q.placeholder })
    case 'email':
      return { ...base, type: 'text', inputType: 'email', placeholder: q.placeholder, validators: [{ type: 'email' }] }
    case 'date':
      return { ...base, type: 'text', inputType: 'date' }
    case 'single_choice':
      return compact({ ...base, type: 'radiogroup', choices: q.choices, showOtherItem: q.other })
    case 'multi_choice':
      return compact({ ...base, type: 'checkbox', choices: q.choices, showOtherItem: q.other, maxSelectedChoices: q.max_choices })
    case 'dropdown':
      return compact({ ...base, type: 'dropdown', choices: q.choices, showOtherItem: q.other })
    case 'image_choice':
      return compact({
        ...base,
        type: 'imagepicker',
        choices: q.choices!.map((c, i) => ({ value: c, text: c, imageLink: q.images?.[i] })),
        showLabel: true,
        imageFit: 'cover',
        multiSelect: q.multiple,
        maxSelectedChoices: q.multiple ? q.max_choices : undefined,
      })
    case 'image': {
      const kind = mediaKind(q.url!)
      return compact({ name: q.name, type: 'image', imageLink: q.url, altText: q.title, contentMode: kind, imageFit: 'contain', imageWidth: '100%', imageHeight: kind === 'image' ? 'auto' : '360px', visibleIf: q.visible_if })
    }
    case 'rating':
      return compact({ ...base, type: 'rating', rateMin: q.min, rateMax: q.max, rateDescriptionLocation: q.min_label || q.max_label ? 'bottom' : undefined, minRateDescription: q.min_label, maxRateDescription: q.max_label })
    case 'nps':
      return compact({ ...base, type: 'rating', rateMin: 0, rateMax: 10, displayMode: 'buttons', rateDescriptionLocation: 'bottom', minRateDescription: q.min_label ?? 'Not likely', maxRateDescription: q.max_label ?? 'Very likely' })
    case 'yes_no':
      return { ...base, type: 'boolean', displayMode: 'radio', labelTrue: 'Yes', labelFalse: 'No', swapOrder: true }
    case 'ranking':
      return { ...base, type: 'ranking', choices: q.choices }
    case 'matrix':
      return { ...base, type: 'matrix', rows: q.rows, columns: q.columns, isAllRowRequired: q.required }
  }
}

/** The form as SurveyJS JSON: questions grouped into pages, "Other" answers stored as the text typed. */
export function surveyJson(item: Item, data: FormData) {
  const pages: Array<{ name: string; title?: string; elements: unknown[] }> = []
  for (const q of data.questions) {
    const last = pages.at(-1)
    if (!last || (q.page && q.page !== last.title)) pages.push(compact({ name: `page${pages.length + 1}`, title: q.page, elements: [] as unknown[] }))
    pages.at(-1)!.elements.push(surveyQuestion(q))
  }
  const thanks = data.thank_you?.split(/\n\s*\n/).map((p) => `<p>${escape(p.trim())}</p>`).join('')
  return compact({
    title: item.title,
    description: data.description,
    completeText: data.submit_label ?? 'Send',
    completedHtml: thanks ?? '<h3>Thank you</h3><p>Your answers were sent.</p>',
    showQuestionNumbers: 'on',
    storeOthersAsComment: false,
    pages,
  })
}

// ---- responses ----

export type Answer = string | number | boolean | string[] | Record<string, string> | null
export type Response = { id: string; user_id: string; user_name: string; data: Record<string, Answer>; created_at: number; updated_at: number }

/** Answers as sent, kept to the form's questions and to sane sizes. */
function cleanAnswers(data: FormData, raw: Record<string, unknown>): Record<string, Answer> {
  const out: Record<string, Answer> = {}
  for (const q of data.questions.filter(isAsked)) {
    const v = raw[q.name]
    if (v === undefined || v === null || v === '') continue
    if (typeof v === 'string') out[q.name] = v.slice(0, 5000)
    else if (typeof v === 'number' || typeof v === 'boolean') out[q.name] = v
    else if (Array.isArray(v)) out[q.name] = v.slice(0, 50).map((x) => String(x).slice(0, 300))
    else if (typeof v === 'object') out[q.name] = Object.fromEntries(Object.entries(v as object).slice(0, 40).map(([k, x]) => [k.slice(0, 200), String(x).slice(0, 200)]))
  }
  return out
}

/** One person's answers: their response is created, or replaced when they answered before. */
export function submitResponse(item: Item, actor: Actor, raw: Record<string, unknown>) {
  saveAnswers(item, raw, undefined, (answers, t) =>
    db.prepare(
      `INSERT INTO form_responses (id, item_id, user_id, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(item_id, user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
    ).run(`rs_${nanoid(10)}`, item.id, actor.user.id, JSON.stringify(answers), t, t),
  )
}

/**
 * Answers to a published form from someone without an account: one response per browser (`visitor`),
 * checked against the questions as published (`asked`).
 */
export function submitVisitorResponse(item: Item, visitor: string, raw: Record<string, unknown>, asked?: FormData) {
  saveAnswers(item, raw, asked, (answers, t) =>
    db.prepare(
      `INSERT INTO form_visitor_responses (id, item_id, visitor, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(item_id, visitor) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`,
    ).run(`rv_${nanoid(10)}`, item.id, visitor, JSON.stringify(answers), t, t),
  )
}

function saveAnswers(item: Item, raw: Record<string, unknown>, asked: FormData | undefined, store: (answers: Record<string, Answer>, t: number) => void) {
  const data = formData(item)
  if (data.closed) throw new HTTPException(403, { message: 'This form is closed.' })
  const answers = cleanAnswers(asked ?? data, raw)
  if (!Object.keys(answers).length) throw bad('Answer at least one question.')
  store(answers, now())
  emitSpace(item.space_id, { type: 'form', itemId: item.id })
  if (data.sheet) {
    try {
      writeSheet(item, data)
    } catch (err) {
      console.error(`[form ${item.id}] updating its sheet failed:`, (err as Error).message)
    }
  }
}

/** Everyone's answers, oldest first: people with an account, and visitors to the published form. */
export function responses(itemId: string): Response[] {
  const rows = db
    .prepare(
      `SELECT r.id, r.user_id, u.name AS user_name, r.data, r.created_at, r.updated_at FROM form_responses r JOIN users u ON u.id = r.user_id WHERE r.item_id = ?
       UNION ALL
       SELECT v.id, 'visitor:' || v.visitor, 'Visitor', v.data, v.created_at, v.updated_at FROM form_visitor_responses v WHERE v.item_id = ?
       ORDER BY created_at`,
    )
    .all(itemId, itemId) as Array<Omit<Response, 'data'> & { data: string }>
  return rows.map((r) => ({ ...r, data: JSON.parse(r.data) }))
}

export function myResponse(itemId: string, userId: string) {
  const row = db.prepare('SELECT data, updated_at FROM form_responses WHERE item_id = ? AND user_id = ?').get(itemId, userId) as { data: string; updated_at: number } | undefined
  return row ? { data: JSON.parse(row.data) as Record<string, Answer>, updated_at: row.updated_at } : null
}

/** A visitor's own answers to a published form, as their browser sent them. */
export function visitorResponse(itemId: string, visitor: string) {
  const row = db.prepare('SELECT data, updated_at FROM form_visitor_responses WHERE item_id = ? AND visitor = ?').get(itemId, visitor) as { data: string; updated_at: number } | undefined
  return row ? { data: JSON.parse(row.data) as Record<string, Answer>, updated_at: row.updated_at } : null
}

export function responseCount(itemId: string) {
  const n = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE item_id = ?`).get(itemId) as { n: number }).n
  return n('form_responses') + n('form_visitor_responses')
}

/** Per question, what people answered: counts for choices, the average and spread for scales, the texts. */
export function summarize(data: FormData, list: Response[]) {
  return data.questions.filter(isAsked).map((q) => {
    const answers = list.map((r) => r.data[q.name]).filter((a) => a !== undefined && a !== null)
    const base = { name: q.name, title: q.title, type: q.type, answered: answers.length }
    const count = (keys: string[], values: string[]) => {
      const counts = Object.fromEntries(keys.map((k) => [k, 0])) as Record<string, number>
      const other: string[] = []
      for (const v of values) if (v in counts) counts[v]++
      else other.push(v)
      return { counts, ...(other.length ? { other } : {}) }
    }
    switch (q.type) {
      case 'single_choice':
      case 'dropdown':
        return { ...base, ...count(q.choices!, answers.map(String)) }
      case 'multi_choice':
      case 'image_choice':
        return { ...base, ...count(q.choices!, answers.flatMap((a) => (Array.isArray(a) ? a : [String(a)]))) }
      case 'yes_no':
        return { ...base, counts: { Yes: answers.filter((a) => a === true).length, No: answers.filter((a) => a === false).length } }
      case 'rating':
      case 'nps': {
        const nums = answers.map(Number).filter(Number.isFinite)
        const [lo, hi] = q.type === 'nps' ? [0, 10] : [q.min ?? 1, q.max ?? 5]
        const counts = Object.fromEntries(Array.from({ length: hi - lo + 1 }, (_, i) => [String(lo + i), nums.filter((n) => n === lo + i).length]))
        const average = nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100 : null
        const nps = q.type === 'nps' && nums.length ? Math.round(((nums.filter((n) => n >= 9).length - nums.filter((n) => n <= 6).length) / nums.length) * 100) : undefined
        return compact({ ...base, average, counts, nps })
      }
      case 'number': {
        const nums = answers.map(Number).filter(Number.isFinite)
        return { ...base, average: nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100 : null, min: nums.length ? Math.min(...nums) : null, max: nums.length ? Math.max(...nums) : null }
      }
      case 'ranking': {
        // Average place of each choice (1 = ranked first); lower is preferred.
        const places = Object.fromEntries(q.choices!.map((c) => [c, [] as number[]]))
        for (const a of answers) if (Array.isArray(a)) a.forEach((c, i) => places[c]?.push(i + 1))
        return { ...base, average_place: Object.fromEntries(Object.entries(places).map(([c, p]) => [c, p.length ? Math.round((p.reduce((x, y) => x + y, 0) / p.length) * 100) / 100 : null])) }
      }
      case 'matrix': {
        const rows = Object.fromEntries(q.rows!.map((row) => [row, Object.fromEntries(q.columns!.map((c) => [c, 0]))])) as Record<string, Record<string, number>>
        for (const a of answers) if (a && typeof a === 'object' && !Array.isArray(a)) for (const [row, c] of Object.entries(a)) if (rows[row] && c in rows[row]) rows[row][c]++
        return { ...base, rows }
      }
      default:
        return { ...base, texts: answers.map(String).slice(-50) }
    }
  })
}

// ---- the responses sheet ----

const flat = (a: Answer | undefined): Cell => (a === undefined || a === null ? null : Array.isArray(a) ? a.join(', ') : typeof a === 'object' ? Object.entries(a).map(([k, v]) => `${k}: ${v}`).join('; ') : a)
const TAB = 'Responses'

/** Writes every response to the form's sheet's Responses tab, one row each, clearing rows left from before. */
export function writeSheet(item: Item, data: FormData) {
  const sheet = data.sheet ? getItem(data.sheet) : null
  if (!sheet || sheet.type !== 'sheet') throw bad('The form has no responses sheet. responses_to_sheet makes one.')
  const list = responses(item.id)
  const asked = data.questions.filter(isAsked)
  const header: Cell[] = ['Sent (UTC)', ...(data.anonymous ? [] : ['Who']), ...asked.map((q) => q.title)]
  const rows: Cell[][] = list.map((r) => [new Date(r.updated_at).toISOString().replace('T', ' ').slice(0, 16), ...(data.anonymous ? [] : [r.user_name]), ...asked.map((q) => flat(r.data[q.name]))])
  const before = data.sheet_rows ?? 0
  const width = header.length
  const blank = Array.from({ length: Math.max(0, before - rows.length) }, () => Array<Cell>(width).fill(null))
  const tabs = sheets.tabs(sheet.id).map((t) => t.name)
  const calls = [
    ...(tabs.includes(TAB) ? [] : [{ name: 'execute_command', args: { command: 'home.insertSheet', params: { name: TAB, before: 0 } } }]),
    { name: 'execute_command', args: { command: 'range.setValues', params: { range: `${quoteTab(TAB)}!A1`, values: [header, ...rows, ...blank] } } },
  ]
  const out = sheets.tools(sheet.id, `form:${item.id}`, 'Artifacts', calls, 'responses')
  const failed = out.find((o) => o.isError)
  if (failed) throw bad(`Could not write the responses: ${failed.result.map((r) => r.text).join(' ')}`)
  if (rows.length !== before) setItemData(item.id, { ...data, sheet_rows: rows.length })
  return { sheet: sheet.id, rows: rows.length }
}
