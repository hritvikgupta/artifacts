/** What every tool file shares: the app's public address, result wrappers, and the caller. */
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { HTTPException } from 'hono/http-exception'
import type { Actor } from '../auth.ts'
import { itemUrl } from '../items.ts'
import type { Item } from '../spaces.ts'

export const PUBLIC_URL = (process.env.PUBLIC_URL ?? 'http://localhost:5710').replace(/\/$/, '')

/** A tool file registers its tools on the server for the agent making this request. */
export type ToolContext = { server: McpServer; actor: Actor }

export const text = (value: unknown): CallToolResult => ({
  content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
})

export const failure = (err: unknown): CallToolResult => ({
  isError: true,
  content: [{ type: 'text', text: err instanceof HTTPException ? err.message : (err as Error).message }],
})

/** Wraps a handler: its return value becomes the tool's JSON text; a thrown error becomes an error result. */
export function run<A>(fn: (args: A) => Promise<unknown> | unknown) {
  return async (args: A): Promise<CallToolResult> => {
    try {
      return text(await fn(args))
    } catch (err) {
      return failure(err)
    }
  }
}

export const spaceUrl = (spaceId: string) => `${PUBLIC_URL}/s/${spaceId}`

/** Which item a result is about: its id, its title, and the link people open it at. */
export const itemRef = (item: Item) => ({ item_id: item.id, title: item.title, url: itemUrl(PUBLIC_URL, item) })

/** What each kind of item is called, and the tools that work on it. */
const KINDS: Record<string, { name: string; tools: string }> = {
  sheet: { name: 'a spreadsheet', tools: 'sheet_inspect_workbook and the other sheet_ tools' },
  doc: { name: 'a document', tools: 'read_doc and edit_doc' },
  slides: { name: 'a slide deck', tools: 'read_slides and the slides_ tools' },
  design: { name: 'a design', tools: 'read_design, edit_design and write_design' },
  map: { name: 'a map', tools: 'read_map and update_map' },
  compare: { name: 'a comparison', tools: 'read_compare and update_compare' },
  dashboard: { name: 'a dashboard', tools: 'read_dashboard and update_dashboard' },
  form: { name: 'a form', tools: 'read_form, update_form and read_responses' },
  diagram: { name: 'a diagram', tools: 'read_diagram and update_diagram' },
  timeline: { name: 'a timeline', tools: 'read_timeline and update_timeline' },
  database: { name: 'a database', tools: 'read_database, list_records, add_records, update_records and update_database' },
  catalog: { name: 'a product catalog', tools: 'read_catalog and update_catalog' },
  kanban: { name: 'a Kanban board', tools: 'read_kanban and update_kanban' },
  poll: { name: 'a poll', tools: 'read_poll and update_poll' },
  calendar: { name: 'a calendar', tools: 'read_calendar and update_calendar' },
  scene: { name: 'a 3D scene', tools: 'read_scene and update_scene' },
  weather: { name: 'a weather map', tools: 'read_weather_map and update_weather_map' },
  stock: { name: 'a stock chart', tools: 'read_stock_chart and update_stock_chart' },
  invoice: { name: 'an invoice', tools: 'read_invoice and update_invoice' },
  wiki: { name: 'a wiki page', tools: 'read_wiki and update_wiki' },
  whiteboard: { name: 'a whiteboard', tools: 'read_whiteboard and update_whiteboard' },
  workflow: { name: 'a workflow', tools: 'read_workflow, edit_workflow, run_workflow and read_workflow_run' },
  media: { name: 'media (a video, a sound or a picture)', tools: 'read_media and update_media' },
  pdf: { name: 'a PDF', tools: 'read_pdf' },
  code: { name: 'a code item', tools: 'read_code, edit_code, code_history and code_diff' },
  page: { name: 'a working page', tools: 'read_page, edit_page, render_page, code_history and code_diff' },
  report: { name: 'a report', tools: 'read_report, update_report, render_report, code_history and code_diff' },
}

/** Throws unless `item` is of `type`, saying what the item is and which tools take it. */
export function expectKind(item: Item, type: string) {
  if (item.type === type) return
  const is = KINDS[item.type]
  throw new Error(`${item.id} (“${item.title}”) is ${is?.name ?? `a ${item.type}`}, not ${KINDS[type]?.name ?? `a ${type}`}: use ${is?.tools ?? 'the tools for its kind'}.`)
}
export const inviteUrl = (space: { id: string; share_token: string }) => `${PUBLIC_URL}/s/${space.id}?invite=${space.share_token}`

/**
 * A GridCraft or DeckCraft tool's text (its description, or its parameters' descriptions) with the
 * engine's tool names as Folio offers them: "find ids with list_commands" becomes
 * "sheet_list_commands". Names that are also plain words (select, key, filter) are left alone.
 */
export function withOurToolNames<T>(value: T, names: string[], prefix: string): T {
  const named = names.filter((n) => n.includes('_'))
  const re = new RegExp(`\\b(${named.join('|')})\\b`, 'g')
  const fix = (v: unknown, isText: boolean): unknown => {
    if (typeof v === 'string') return isText ? v.replace(re, `${prefix}$1`) : v
    if (Array.isArray(v)) return v.map((x) => fix(x, isText))
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fix(x, k === 'description')]))
    return v
  }
  return fix(value, true) as T
}

/**
 * Text that names the spreadsheet's engine (GridCraft, the open-source library in sheets/grid.ts) as
 * what it is to people and agents in Artifacts, "the spreadsheet engine", so the guide, the tools and
 * the docs made from them name one product: "List GridCraft commands" reads "List spreadsheet engine
 * commands", "GridCraft's 355 commands" "the spreadsheet engine's 355 commands".
 */
export function withoutEngineName(text: string) {
  return text
    .replace(/\bGridCraft (?=commands?\b)/g, 'spreadsheet engine ')
    .replace(/(^|[.!?]\s+|#\s+)GridCraft\b/g, '$1The spreadsheet engine')
    .replace(/\bGridCraft\b/g, 'the spreadsheet engine')
}

/** JPEG screenshots as MCP image content, each with a caption line before it. */
export function withImages(summary: unknown, images: Array<{ caption: string } & ({ jpeg: Buffer } | { png: Buffer })>): CallToolResult {
  return {
    content: [
      { type: 'text', text: typeof summary === 'string' ? summary : JSON.stringify(summary, null, 2) },
      ...images.flatMap((img) => [
        { type: 'text' as const, text: img.caption },
        'png' in img
          ? { type: 'image' as const, data: img.png.toString('base64'), mimeType: 'image/png' }
          : { type: 'image' as const, data: img.jpeg.toString('base64'), mimeType: 'image/jpeg' },
      ]),
    ],
  }
}
