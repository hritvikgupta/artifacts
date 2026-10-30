/**
 * A block of a spreadsheet read as rows under a header row, and written back cell by cell or row by row: how
 * Kanban boards read their cards and polls keep their votes. A block is a tab's used range, or a range given
 * ("B3:F200"); its header row names its columns.
 */
import { HTTPException } from 'hono/http-exception'
import type { Actor } from '../auth.ts'
import { quoteTab, sheets } from './engine.ts'

export type Raw = string | number | boolean | null | { error: string }
export type Cell = string | number | boolean | null
/** A sheet's rows under its header row; `row` is the sheet's row number, `row0` the header row's, `col0` the first column's index; `empty` when it holds no value at all. */
export type Block = { tab: string; col0: number; row0: number; end: number | null; header: string[]; rows: Array<{ row: number; values: Raw[]; text: string[] }>; empty: boolean }
/** Who a change is by (sheet_undo takes back only its own) and the name it is signed with. */
export type Writer = { by: string; author: string }

const bad = (message: string) => new HTTPException(400, { message })
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export const colIndex = (letters: string) => [...letters.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1
export function colLetters(i: number) {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}
export const RANGE = /^\$?([A-Za-z]{1,3})\$?(\d+):\$?([A-Za-z]{1,3})\$?(\d+)$/

/** A person's or an agent's change, so their sheet_undo takes it back. */
export const writerOf = (actor: Actor): Writer => ({ by: actor.agent ? `agent:${actor.user.id}:${actor.agent}` : `user:${actor.user.id}`, author: actor.agent ?? actor.user.name })

/** A block as it is now: the header row's names, and each row with any value (values and the text the sheet shows). */
export function readBlock(src: { sheet: string; tab?: string; range?: string }): Block {
  const call = (formatted: boolean) => {
    const range = src.range ? (src.tab ? `${quoteTab(src.tab)}!${src.range}` : src.range) : undefined
    const out = sheets.tool(src.sheet, 'block', 'Artifacts', 'read_range', { ...(range ? { range } : {}), formatted }, src.tab ? { tab: src.tab } : {})
    const text = out.result.map((r) => r.text).join('\n')
    if (out.isError) throw bad(`Can't read ${src.range ?? src.tab ?? 'the sheet'}: ${text.replace(/^read_range: /, '')}`)
    // An empty tab has no used range: no range, no values.
    return JSON.parse(text) as { range: string | null; sheet: string; values: Raw[][] | null }
  }
  const raw = call(false)
  const values = raw.values ?? []
  const shown = (call(true).values ?? []) as unknown as Array<Array<string | null>>
  const corner = /\$?([A-Z]+)\$?(\d+)(?::\$?[A-Z]+\$?\d+)?$/i.exec((raw.range ?? '').split('!').pop() ?? '')
  const col0 = corner ? colIndex(corner[1]) : 0
  const row0 = corner ? Number(corner[2]) : 1
  const header = (shown[0] ?? []).map((h, i) => String(h ?? '').trim() || `Column ${colLetters(col0 + i)}`)
  const rows = values
    .slice(1)
    .map((values, i) => ({ row: row0 + 1 + i, values, text: (shown[i + 1] ?? []).map((t) => String(t ?? '')) }))
    .filter((r) => r.values.some((v) => v !== null && v !== ''))
  const given = src.range ? RANGE.exec(src.range) : null
  return { tab: raw.sheet ?? src.tab ?? '', col0, row0, end: given ? Number(given[4]) : null, header, rows, empty: values.every((r) => r.every((v) => v === null || v === '')) }
}

export const headerAt = (b: Block, name: string) => b.header.findIndex((h) => same(h, name))
export function needHeader(b: Block, name: string, what: string) {
  const i = headerAt(b, name)
  if (i < 0) throw bad(`No column "${name}" (${what}) in the header row of ${b.tab}. Its columns: ${b.header.join(', ')}.`)
  return i
}

/** A cell of the block: its column (by index in the header row) on a sheet row. */
export const cellOf = (b: Block, column: number, row: number) => `${quoteTab(b.tab)}!${colLetters(b.col0 + column)}${row}`

function run(sheetId: string, writer: Writer, calls: Array<{ name: string; args: unknown }>, what: string) {
  if (!calls.length) return
  const out = sheets.tools(sheetId, writer.by, writer.author, calls, what)
  const failed = out.find((o) => o.isError)
  if (failed) throw bad(`Could not change the sheet: ${failed.result.map((r) => r.text).join(' ')}`)
}

/** Writes cells, as one change (sheet_undo takes it back). Strings are typed as into the cell: "12%", "2026-11-04". */
export function writeCells(sheetId: string, writer: Writer, cells: Array<{ cell: string; value: Cell }>, what: string) {
  run(sheetId, writer, cells.map((c) => ({ name: 'write_range', args: { range: c.cell, values: [[c.value]] } })), what)
}

/**
 * Takes rows out of the block and adds rows under its last, as one change: the block's cells of each row taken
 * out go (from the bottom up, so the rows still to go keep their numbers) and the cells under them move up;
 * cells beside the block stay. New rows give a value per header column.
 */
export function changeRows(sheetId: string, writer: Writer, b: Block, change: { remove?: number[]; add?: Cell[][] }, what: string) {
  const remove = [...new Set(change.remove ?? [])].sort((x, y) => y - x)
  const last = colLetters(b.col0 + b.header.length - 1)
  const calls: Array<{ name: string; args: unknown }> = remove.map((row) => ({
    name: 'execute_command',
    args: { command: 'home.deleteCells', params: { range: `${quoteTab(b.tab)}!${colLetters(b.col0)}${row}:${last}${row}`, shift: 'up' } },
  }))
  const add = change.add ?? []
  if (add.length) {
    const next = (b.rows.at(-1)?.row ?? b.row0) + 1 - remove.length
    if (b.end && next + add.length - 1 > b.end) throw bad(`The range ends at row ${b.end}; it has no room for ${add.length === 1 ? 'another row' : `${add.length} more rows`}. Widen it.`)
    calls.push({ name: 'write_range', args: { range: `${quoteTab(b.tab)}!${colLetters(b.col0)}${next}`, values: add.map((r) => b.header.map((_, i) => r[i] ?? null)) } })
  }
  run(sheetId, writer, calls, what)
}
