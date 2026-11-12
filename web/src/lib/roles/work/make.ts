/**
 * What a role's page shows of an agent's work for it: the artifact the page opens on (the request that
 * made it, and the artifact itself: a sheet, a document, a report, a deck or a dashboard, whichever the
 * role's work is mostly made of) and six more requests, each with what it makes. Each is for one of the
 * role's tasks in O*NET 31.0 (`task` is O*NET's task ID; the build checks it is one of the role's).
 * Companies and people in them are made up.
 */
import type { ItemType } from '../../api.ts'

/** A request to an agent and what it makes: an artifact of `type` called `file`, for O*NET task `task`. */
export type Ask = { type: ItemType; file: string; task: number; text: string }

/** A table on the sheet: its header, its rows, and whether the last row sums up the others. */
export type Table = { head: string[]; rows: string[][]; total?: boolean }

/** The request that made the artifact the page opens on, what it is called and the O*NET task it is for. */
type Made = { prompt: string; file: string; task: number }

/**
 * A sheet: its main table (`head`, `rows`, `total`) with the row `mark` selected, under it a second
 * table, `more`, no wider than the first, and the sheet's tabs.
 */
export type SheetSample = Made & Table & { type: 'sheet'; tabs: string[]; mark: number; more: Table }

/** A block of a document's words: a heading, a paragraph, or a list (numbered when `numbered`). */
export type Block = { h: string } | { p: string } | { list: string[]; numbered?: true }

/**
 * A document's first page: a small line over the title (`kicker`), the title, lines such as To, From and
 * Date under it (`meta`), then its words. `pages` is how long the whole document is.
 */
export type DocSample = Made & { type: 'doc'; kicker?: string; title: string; meta?: Array<[string, string]>; body: Block[]; pages: number }

/**
 * A headline number: its label and value, the value it is compared with (`was`) and what that is (`vs`,
 * such as "vs Q2"), whether higher or lower is better, and on a dashboard its recent path (`trend`).
 */
export type Figure = { label: string; value: string; was?: string; vs?: string; better?: 'higher' | 'lower'; trend?: number[] }

/**
 * A chart: bars, a line or an area over `x`, one or more series. `fmt` writes a value, `#` standing for
 * the number: '$#m' is $4.2m, '#%' is 12%. Values are in the unit `fmt` shows (4.2 for $4.2m).
 */
export type Chart = { title: string; note?: string; kind: 'bar' | 'line' | 'area'; x: string[]; series: Array<{ name: string; values: number[] }>; fmt?: string; stacked?: true; horizontal?: true }

/** A report: who wrote it and when (`byline`), its title and the line on what it finds, three headline numbers, a chart, and its words. */
export type ReportSample = Made & { type: 'report'; byline: string; title: string; dek: string; figures: Figure[]; chart: Chart; body: Block[] }

/**
 * A deck: its slides' titles, the one shown (`at`), that slide's points and either its headline numbers
 * (`stats`, value and label) or a chart, and its speaker notes.
 */
export type SlidesSample = Made & { type: 'slides'; slides: string[]; at: number; points: string[]; stats?: Array<[string, string]>; chart?: Chart; notes: string }

/** A dashboard: the line over its tiles, the sheet it reads, four headline numbers with their trends, a chart and a table. */
export type DashboardSample = Made & { type: 'dashboard'; subtitle: string; source: string; figures: Figure[]; chart: Chart; table: Table & { title: string } }

/** The artifact a role's page opens on. */
export type Sample = SheetSample | DocSample | ReportSample | SlidesSample | DashboardSample

/**
 * A role's page: `lede` says what you give the agent and what it makes; `tasks`, where given, are the
 * O*NET tasks the page lists (otherwise the most important ones and those the work above is for).
 */
export type Work = { lede: string; sample: Sample; asks: Ask[]; tasks?: number[] }

export const ask = (type: ItemType, file: string, task: number, text: string): Ask => ({ type, file, task, text })
