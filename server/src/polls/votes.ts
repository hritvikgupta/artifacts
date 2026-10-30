/**
 * Where a poll's votes are kept: a spreadsheet tab or a database table of the space, one row (or record) per
 * vote — when, who (blank on an anonymous poll), the option, and the voter's id. People see the votes there
 * as they come in, sort and chart them like any other data; the poll counts them from there each time it is
 * opened. The voter id is made from the poll and the person with the server's secret: it finds a person's own
 * votes when they change them, and says nothing of who they are.
 */
import { HTTPException } from 'hono/http-exception'
import { signed } from '../auth.ts'
import { applyOps, context, type Field, recordsOf, tablesOf, valueText } from '../databases/database.ts'
import { type Block, type Cell, cellOf, changeRows, headerAt, readBlock, type Writer, writeCells } from '../sheets/block.ts'
import { getItem } from '../spaces.ts'

/** The columns (or fields) of a votes tab or table. */
export const COLUMNS = { at: 'Voted at (UTC)', who: 'Who', option: 'Option', voter: 'Voter ID' } as const
const NAMES = Object.values(COLUMNS)

export type VotesTo = { sheet: string; tab: string } | { database: string; table: string }
/** One vote as stored; `ref` is its sheet row number or its record id. */
export type VoteRow = { ref: string; at: string; who: string; option: string; voter: string }
export type NewVote = Omit<VoteRow, 'ref'>
/** Where the votes are, as people see it. */
export type VotesPlace = { kind: 'sheet' | 'database'; item_id: string; item_title: string; where: string }

const bad = (message: string) => new HTTPException(400, { message })
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
export const isSheet = (to: VotesTo): to is { sheet: string; tab: string } => 'sheet' in to
/** Votes are written by the poll, as form responses are by the form: whoever votes, the sheet says "Artifacts". */
const writer = (pollId: string): Writer => ({ by: `poll:${pollId}`, author: 'Artifacts' })

export const voterId = (pollId: string, userId: string) => `v_${signed(`poll:${pollId}:${userId}`).slice(0, 16)}`
/** A vote's time as the votes tab shows it: "2026-10-30 09:12". */
export const voteTime = (t = Date.now()) => new Date(t).toISOString().replace('T', ' ').slice(0, 16)

function sheetPart(to: { sheet: string; tab: string }) {
  const item = getItem(to.sheet)
  if (!item || item.type !== 'sheet') throw bad('The votes sheet is gone: connect another (Votes in).')
  const b = readBlock({ sheet: item.id, tab: to.tab })
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([k, name]) => [k, headerAt(b, name)])) as Record<keyof typeof COLUMNS, number>
  const missing = NAMES.filter((n) => headerAt(b, n) < 0)
  if (missing.length) throw bad(`The votes tab ${b.tab} of ${item.title} has no ${missing.map((m) => `"${m}"`).join(', ')} column in its header row; put it back, or connect the poll again (Votes in).`)
  return { item, b, at }
}

function databasePart(to: { database: string; table: string }) {
  const item = getItem(to.database)
  if (!item || item.type !== 'database') throw bad('The votes database is gone: connect another (Votes in).')
  const table = tablesOf(item.id).find((t) => t.id === to.table)
  if (!table) throw bad(`The votes table is gone from ${item.title}: connect another (Votes in).`)
  const field = (name: string) => table.fields.find((f) => same(f.name, name))
  const missing = NAMES.filter((n) => !field(n))
  if (missing.length) throw bad(`The votes table ${table.name} of ${item.title} has no ${missing.map((m) => `"${m}"`).join(', ')} field; put it back, or connect the poll again (Votes in).`)
  const fields = Object.fromEntries(Object.entries(COLUMNS).map(([k, name]) => [k, field(name)!])) as Record<keyof typeof COLUMNS, Field>
  return { item, table, fields }
}

export function readVotes(to: VotesTo): { rows: VoteRow[]; place: VotesPlace } {
  if (isSheet(to)) {
    const { item, b, at } = sheetPart(to)
    return {
      rows: b.rows.map((r) => ({ ref: String(r.row), at: r.text[at.at] ?? '', who: (r.text[at.who] ?? '').trim(), option: (r.text[at.option] ?? '').trim(), voter: (r.text[at.voter] ?? '').trim() })),
      place: { kind: 'sheet', item_id: item.id, item_title: item.title, where: b.tab },
    }
  }
  const { item, table, fields } = databasePart(to)
  const ctx = context(item)
  const text = (f: Field, v: unknown) => valueText(f, (v ?? null) as never, ctx).trim()
  return {
    rows: recordsOf(table.id).map((r) => ({ ref: r.id, at: text(fields.at, r.values[fields.at.id]), who: text(fields.who, r.values[fields.who.id]), option: text(fields.option, r.values[fields.option.id]), voter: text(fields.voter, r.values[fields.voter.id]) })),
    place: { kind: 'database', item_id: item.id, item_title: item.title, where: table.name },
  }
}

/** Takes votes out and adds new ones, as one change. */
export function writeVotes(pollId: string, to: VotesTo, change: { remove?: VoteRow[]; add?: NewVote[] }, what: string) {
  const remove = change.remove ?? []
  const add = change.add ?? []
  if (!remove.length && !add.length) return
  if (isSheet(to)) {
    const { item, b, at } = sheetPart(to)
    const row = (v: NewVote) => {
      const cells: Cell[] = b.header.map(() => null)
      cells[at.at] = v.at
      cells[at.who] = v.who || null
      cells[at.option] = v.option
      cells[at.voter] = v.voter
      return cells
    }
    changeRows(item.id, writer(pollId), b, { remove: remove.map((r) => Number(r.ref)), add: add.map(row) }, what)
    return
  }
  const { item, table, fields } = databasePart(to)
  applyOps(
    item,
    [
      ...(remove.length ? [{ op: 'delete_records' as const, table: table.id, ids: remove.map((r) => r.ref) }] : []),
      ...(add.length
        ? [{ op: 'add_records' as const, table: table.id, records: add.map((v) => ({ values: { [fields.at.id]: v.at, [fields.who.id]: v.who || null, [fields.option.id]: v.option, [fields.voter.id]: v.voter } })) }]
        : []),
    ],
    null,
  )
}

/** Every vote for `from` now says `to` (an option renamed): a sheet's cells, or a select's choice and its records. */
export function renameVotes(pollId: string, to: VotesTo, from: string, name: string) {
  if (isSheet(to)) {
    const { item, b, at } = sheetPart(to)
    const cells = b.rows.filter((r) => same(r.text[at.option] ?? '', from)).map((r) => ({ cell: cellOf(b, at.option, r.row), value: name }))
    if (cells.length) writeCells(item.id, writer(pollId), cells, `rename ${from}`)
    return
  }
  const { item, table, fields } = databasePart(to)
  const choice = fields.option.choices?.find((c) => same(c, from))
  if (fields.option.type === 'select' && choice) return void applyOps(item, [{ op: 'rename_choice', table: table.id, field: fields.option.id, from: choice, to: name }], null)
  const ids = recordsOf(table.id).filter((r) => same(String(r.values[fields.option.id] ?? ''), from)).map((r) => r.id)
  if (ids.length) applyOps(item, [{ op: 'update_records', table: table.id, records: ids.map((id) => ({ id, values: { [fields.option.id]: name } })) }], null)
}

/** A database's Option field lists the poll's options, in order, as its choices (and any other choice still used). */
export function syncChoices(to: VotesTo, titles: string[]) {
  if (isSheet(to)) return
  const { item, table, fields } = databasePart(to)
  if (fields.option.type !== 'select') return
  const used = new Set(recordsOf(table.id).map((r) => String(r.values[fields.option.id] ?? '').toLowerCase()))
  const choices = [...titles, ...(fields.option.choices ?? []).filter((c) => !titles.some((t) => same(t, c)) && used.has(c.toLowerCase()))]
  if (choices.join('\n') !== (fields.option.choices ?? []).join('\n')) applyOps(item, [{ op: 'change_field', table: table.id, field: fields.option.id, changes: { choices } }], null)
}

// ---- connecting a sheet tab or a database table ----

/** A sheet tab's header row made ready for votes: written on an empty tab, missing columns added after the last. */
export function sheetHeader(sheetId: string, b: Block, empty: boolean) {
  const missing = empty ? NAMES : NAMES.filter((n) => headerAt(b, n) < 0)
  if (!missing.length) return
  const start = empty ? 0 : b.header.length
  writeCells(sheetId, { by: 'poll', author: 'Artifacts' }, missing.map((name, i) => ({ cell: cellOf({ ...b, col0: empty ? 0 : b.col0 }, start + i, empty ? 1 : b.row0), value: name })), 'votes header')
}

/** The fields a votes table needs, given the poll's options for the Option select. */
export const voteFields = (titles: string[]) => [
  { name: COLUMNS.at, type: 'text' as const },
  { name: COLUMNS.who, type: 'text' as const },
  { name: COLUMNS.option, type: 'select' as const, choices: titles },
  { name: COLUMNS.voter, type: 'text' as const },
]
