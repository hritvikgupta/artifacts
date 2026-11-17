/**
 * The App block's picks: the app's own things a person picks by name from their own account (a spreadsheet and its
 * sheet, a label, a channel, a base…), kept with their ids, as Sim's selectors do (apps/sim/lib/selectors), so
 * nobody has to find an id. The Agents the block is connected to are told to work only with them, event or no
 * event (agent/tools/Toolkit.ts), and an event setting of the same name takes them (withPicks, apps.ts).
 *
 * Composio's event settings say only what a field is (a description, examples), not where its choices come from,
 * and its tool definitions do not describe their answers. So each picker names, for a field of an app's events, the
 * Composio tool that lists the person's things, with the settings it needs first. The choices are read from the
 * tool's answer: its list (named, or else the longest list in it), each entry's id and name (named, or else the
 * usual keys: id, gid, key; name, title, summary, displayName…), an entry that is plain text being both.
 *
 * Checked against the person's real answers: Gmail labels, Google Sheets spreadsheets and their sheet names. The
 * others follow each tool's name and required inputs; when one cannot list, the field still takes typed text.
 */
import { CONNECT } from '../../../shared/toolkits.ts'
import { executeTool } from '../toolkit.ts'

export type Picker = {
  /** What it is, as people say it (Spreadsheet, Channel…). */
  title: string
  /** The other names the app's events give this setting (Sheets: sheet_name and sheet_title). */
  aliases?: string[]
  /** The Composio tool that lists the choices (it only reads). */
  tool: string
  /** Its arguments, from the event's other settings and what is typed in the search; null while a setting it needs is empty. */
  args?: (settings: Record<string, unknown>, search: string) => Record<string, unknown> | null
  /** The tool searches by what is typed (the account is asked again), not only the list already shown. */
  searchable?: boolean
  /** The settings to fill first (e.g. the spreadsheet before its sheet). */
  dependsOn?: string[]
  /** Where the list is in the answer's data, and each entry's id and name (dot paths). */
  list?: string
  id?: string
  label?: string
}
export type Choice = { id: string; label: string }

const needs = (...keys: string[]) => (s: Record<string, unknown>) => (keys.every((k) => s[k] !== undefined && s[k] !== null && s[k] !== '') ? Object.fromEntries(keys.map((k) => [k, s[k]])) : null)

/**
 * By Composio toolkit, then by the setting's name: the app's own things a person picks on the App block (what its
 * Agent works with, and what its event uses). `aliases` are other names the app's events give the same setting.
 */
export const PICKERS: Record<string, Record<string, Picker>> = {
  gmail: {
    labelIds: { title: 'Label', tool: 'GMAIL_LIST_LABELS', list: 'labels', id: 'id', label: 'name' },
  },
  googlesheets: {
    spreadsheet_id: { title: 'Spreadsheet', tool: 'GOOGLESHEETS_SEARCH_SPREADSHEETS', args: (_, q) => (q ? { query: q, search_type: 'name', max_results: 100 } : { max_results: 100 }), searchable: true, list: 'spreadsheets', id: 'id', label: 'name' },
    sheet_name: { title: 'Sheet', tool: 'GOOGLESHEETS_GET_SHEET_NAMES', args: needs('spreadsheet_id'), dependsOn: ['spreadsheet_id'], aliases: ['sheet_title'], list: 'sheet_names' },
  },
  googlecalendar: {
    calendarId: { title: 'Calendar', tool: 'GOOGLECALENDAR_LIST_CALENDARS', label: 'summary' },
  },
  googledrive: {
    folder_id: { title: 'Folder', tool: 'GOOGLEDRIVE_FIND_FOLDER' },
    file_id: { title: 'File', tool: 'GOOGLEDRIVE_FIND_FILE' },
    drive_id: { title: 'Shared drive', tool: 'GOOGLEDRIVE_LIST_SHARED_DRIVES', aliases: ['driveId'] },
  },
  googledocs: {
    document_id: { title: 'Document', tool: 'GOOGLEDOCS_SEARCH_DOCUMENTS' },
  },
  outlook: {
    folder_id: { title: 'Folder', tool: 'OUTLOOK_LIST_MAIL_FOLDERS', label: 'displayName' },
  },
  slack: {
    channel_id: { title: 'Channel', tool: 'SLACK_LIST_ALL_CHANNELS' },
  },
  notion: {
    page_id: { title: 'Page', tool: 'NOTION_SEARCH_NOTION_PAGE', aliases: ['parent_page_id'] },
  },
  jira: {
    project_id: { title: 'Project', tool: 'JIRA_GET_ALL_PROJECTS' },
    board_id: { title: 'Board', tool: 'JIRA_LIST_BOARDS' },
  },
  confluence: {
    space_id: { title: 'Space', tool: 'CONFLUENCE_LIST_SPACES' },
    page_id: { title: 'Page', tool: 'CONFLUENCE_SEARCH_PAGES', aliases: ['pageId', 'parent_page_id'] },
  },
  github: {
    owner: { title: 'Owner', tool: 'GITHUB_LIST_REPOSITORIES_FOR_THE_AUTHENTICATED_USER', id: 'owner.login', label: 'owner.login' },
    repo: { title: 'Repository', tool: 'GITHUB_LIST_REPOSITORIES_FOR_THE_AUTHENTICATED_USER', id: 'name', label: 'full_name' },
  },
  airtable: {
    baseId: { title: 'Base', tool: 'AIRTABLE_LIST_BASES' },
    tableId: { title: 'Table', tool: 'AIRTABLE_GET_BASE_SCHEMA', args: needs('baseId'), dependsOn: ['baseId'] },
  },
  mailchimp: {
    list_id: { title: 'Audience', tool: 'MAILCHIMP_GET_LISTS_INFO' },
  },
  zoom: {
    user_id: { title: 'User', tool: 'ZOOM_LIST_USERS', label: 'email' },
    meeting_id: { title: 'Meeting', tool: 'ZOOM_LIST_MEETINGS', args: () => ({ user_id: 'me' }), label: 'topic' },
    webinar_id: { title: 'Webinar', tool: 'ZOOM_LIST_WEBINARS', args: () => ({ user_id: 'me' }), label: 'topic' },
  },
  one_drive: {
    drive_id: { title: 'Drive', tool: 'ONE_DRIVE_LIST_DRIVES' },
  },
}

/** An app's pickers as the panel shows them: each setting's title, what it needs first, whether it searches, its other names. */
export function pickersOf(app: string): Record<string, { title: string; dependsOn: string[]; searchable: boolean; aliases: string[] }> {
  const toolkit = CONNECT[app]
  return Object.fromEntries(Object.entries((toolkit && PICKERS[toolkit]) || {}).map(([field, p]) => [field, { title: p.title, dependsOn: p.dependsOn ?? [], searchable: !!p.searchable, aliases: p.aliases ?? [] }]))
}

/** What a person picked on an App block, by setting: its title and the things picked (id and name). */
export type Picks = Record<string, { title: string; items: Choice[] }>

/**
 * The things picked on an App block. A block saved before the picks were on the block (its event settings held
 * them) gives those, by id, until they are picked again.
 */
export function picksOf(values: Record<string, unknown>): Picks {
  const toolkit = CONNECT[String(values.app ?? '')]
  const reg = (toolkit && PICKERS[toolkit]) || {}
  const given = isRec(values.picks) ? values.picks : {}
  const config = isRec(values.eventConfig) ? values.eventConfig : {}
  const out: Picks = {}
  for (const [field, p] of Object.entries(reg)) {
    const g = given[field]
    const items = isRec(g) && Array.isArray(g.items) ? (g.items as unknown[]).filter((x): x is Choice => isRec(x) && typeof x.id === 'string' && !!x.id).map((x) => ({ id: x.id, label: typeof x.label === 'string' && x.label ? x.label : x.id })) : []
    if (items.length) {
      out[field] = { title: p.title, items }
      continue
    }
    // Before the picks: the event's own setting (under its name or an alias), by id.
    for (const name of [field, ...(p.aliases ?? [])]) {
      const v = config[name]
      const ids = (Array.isArray(v) ? v : [v]).filter((x): x is string | number => (typeof x === 'string' && x !== '') || typeof x === 'number').map(String)
      if (ids.length) {
        out[field] = { title: p.title, items: ids.map((id) => ({ id, label: id })) }
        break
      }
    }
  }
  return out
}

/**
 * An event's settings with the block's picks in them: each setting a pick covers (by its name or an alias) takes
 * the picked id, the first one where the setting takes one value, all of them where it takes a list. A setting
 * already there keeps its place, so the settings are the same as before when the picks are.
 */
export function withPicks(app: string, eventConfig: Record<string, unknown>, picks: Picks, properties: Record<string, { type?: string }>): Record<string, unknown> {
  const toolkit = CONNECT[app]
  const reg = (toolkit && PICKERS[toolkit]) || {}
  const out = { ...eventConfig }
  for (const [name, prop] of Object.entries(properties)) {
    const field = Object.entries(reg).find(([f, p]) => f === name || p.aliases?.includes(name))?.[0]
    const items = field ? picks[field]?.items : undefined
    if (!items?.length) continue
    out[name] = prop.type === 'array' ? items.map((x) => x.id) : items[0].id
  }
  return out
}

/** The event settings a pick on the block covers (shown on the block, not among the event's settings). */
export function coveredSettings(app: string): string[] {
  const toolkit = CONNECT[app]
  return Object.entries((toolkit && PICKERS[toolkit]) || {}).flatMap(([f, p]) => [f, ...(p.aliases ?? [])])
}

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const at = (v: unknown, path: string): unknown => path.split('.').reduce<unknown>((o, k) => (isRec(o) ? o[k] : undefined), v)

/** The longest list in an answer (to four levels down) whose entries are objects or text. */
function longestList(v: unknown, depth = 0): unknown[] {
  if (Array.isArray(v)) return v.some((x) => isRec(x) || typeof x === 'string') ? v : []
  if (!isRec(v) || depth > 4) return []
  let best: unknown[] = []
  for (const x of Object.values(v)) {
    const l = longestList(x, depth + 1)
    if (l.length > best.length) best = l
  }
  return best
}
const ID_KEYS = ['id', 'gid', 'key']
const LABEL_KEYS = ['name', 'title', 'summary', 'displayName', 'display_name', 'full_name', 'subject', 'email', 'login', 'label']
/** A title given as rich text (a list of { plain_text } runs, as Notion gives it). */
const richText = (v: unknown) => (Array.isArray(v) ? v.map((r) => (isRec(r) && typeof r.plain_text === 'string' ? r.plain_text : '')).join('') : '')
function labelOf(o: Record<string, unknown>): string {
  for (const k of LABEL_KEYS) if (typeof o[k] === 'string' && o[k]) return o[k] as string
  const props = isRec(o.properties) ? Object.values(o.properties) : []
  for (const p of props) if (isRec(p) && p.type === 'title') return richText(p.title)
  return richText(o.title)
}

/** The choices a tool's answer gives for a picker. */
export function choicesOf(data: unknown, p: Picker): Choice[] {
  const list = p.list ? at(data, p.list) : longestList(data)
  const seen = new Set<string>()
  const out: Choice[] = []
  for (const x of Array.isArray(list) ? list : []) {
    let id = ''
    let label = ''
    if (typeof x === 'string') id = label = x
    else if (isRec(x)) {
      const rawId = p.id ? at(x, p.id) : ID_KEYS.map((k) => x[k]).find((v) => v !== undefined && v !== null && v !== '')
      id = rawId === undefined || rawId === null ? '' : String(rawId)
      const rawLabel = p.label ? at(x, p.label) : labelOf(x)
      label = typeof rawLabel === 'string' && rawLabel ? rawLabel : id
    }
    if (!id || seen.has(id)) continue
    seen.add(id)
    out.push({ id, label })
  }
  return out.slice(0, 500)
}

/** Lists a setting's choices from the person's own account (the person a workflow runs as). */
export async function pickChoices(userId: string, app: string, field: string, settings: Record<string, unknown>, connectAt: string, search = ''): Promise<{ choices: Choice[]; waitingFor?: string[] }> {
  const toolkit = CONNECT[app]
  const p = toolkit ? PICKERS[toolkit]?.[field] : undefined
  if (!toolkit || !p) throw new Error(`"${field}" of ${app} has no picker: type it.`)
  const args = p.args ? p.args(settings, search.trim()) : {}
  if (!args) return { choices: [], waitingFor: p.dependsOn ?? [] }
  let r: Awaited<ReturnType<typeof executeTool>>
  try {
    r = await executeTool(userId, p.tool, args, connectAt, [toolkit])
  } catch (err) {
    // Composio's own words for an app the person has not connected.
    if (/no active connection/i.test((err as Error).message)) throw new Error(`This app is not connected for the person this workflow runs as. Connect it in Tool kit to pick from it.`)
    throw err
  }
  if (r.error) throw new Error(String(r.error))
  return { choices: choicesOf(r.data, p) }
}
