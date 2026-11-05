/**
 * Where a space lists its invoices: a tab of a spreadsheet or a table of a database, one row per invoice — Number,
 * Client, Amount, Due, Status (Draft, Sent, Paid). Picked once per space (invoice_lists). Every invoice of the space
 * is written there, and its row is kept up to date when the invoice changes, is published or is marked paid. A row
 * is found by its Number. People sort, filter and chart the list like any other sheet or database.
 */
import { HTTPException } from 'hono/http-exception'
import type { Actor } from '../auth.ts'
import { applyOps, context, type Field, findTable, recordsOf, seedTables, tablesOf, valueText } from '../databases/database.ts'
import { db } from '../db.ts'
import { type Cell, cellOf, headerAt, readBlock, type Writer, writeCells, writerOf } from '../sheets/block.ts'
import { sheets } from '../sheets/engine.ts'
import { createItem, deleteItem, getItem, type Item, listItems, requireItem } from '../spaces.ts'
import { invoiceData, isOnWeb, paymentOf, totals } from './invoice.ts'

export type InvoiceList = { sheet: string; tab: string } | { database: string; table: string }
/** Where the list is, as people read it; `problem` when it cannot be written. */
export type ListPlace = { kind: 'sheet' | 'database'; item_id: string; item_title: string; where: string; problem?: string }

export const COLUMNS = ['Number', 'Client', 'Amount', 'Due', 'Status'] as const
const STATUSES = ['Draft', 'Sent', 'Paid']
const TAB = 'Invoices'
/** Rows are written by the invoice, as votes are by a poll: the sheet's history says "Artifacts". */
const WRITER: Writer = { by: 'invoice', author: 'Artifacts' }

const bad = (message: string) => new HTTPException(400, { message })
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const isSheet = (l: InvoiceList): l is { sheet: string; tab: string } => 'sheet' in l

// ---- the space's choice ----

type ListRow = { sheet: string | null; tab: string | null; database: string | null; tbl: string | null }
export function listOf(spaceId: string): InvoiceList | null {
  const r = db.prepare('SELECT sheet, tab, database, tbl FROM invoice_lists WHERE space_id = ?').get(spaceId) as ListRow | undefined
  if (r?.sheet && r.tab) return { sheet: r.sheet, tab: r.tab }
  if (r?.database && r.tbl) return { database: r.database, table: r.tbl }
  return null
}
function setList(spaceId: string, l: InvoiceList | null) {
  if (!l) return void db.prepare('DELETE FROM invoice_lists WHERE space_id = ?').run(spaceId)
  db.prepare('INSERT INTO invoice_lists (space_id, sheet, tab, database, tbl) VALUES (?, ?, ?, ?, ?) ON CONFLICT(space_id) DO UPDATE SET sheet = excluded.sheet, tab = excluded.tab, database = excluded.database, tbl = excluded.tbl').run(
    spaceId, isSheet(l) ? l.sheet : null, isSheet(l) ? l.tab : null, isSheet(l) ? null : l.database, isSheet(l) ? null : l.table,
  )
}

// ---- reading and writing a row ----

function sheetPart(l: { sheet: string; tab: string }) {
  const item = getItem(l.sheet)
  if (!item || item.type !== 'sheet') throw bad('The invoices sheet is gone: pick where to list invoices again.')
  const b = readBlock({ sheet: item.id, tab: l.tab })
  const at = COLUMNS.map((n) => headerAt(b, n))
  const missing = COLUMNS.filter((_, i) => at[i] < 0)
  if (missing.length) throw bad(`The ${b.tab} tab of ${item.title} has no ${missing.map((m) => `"${m}"`).join(', ')} column in its header row: put it back, or pick the list again.`)
  return { item, b, at }
}
function databasePart(l: { database: string; table: string }) {
  const item = getItem(l.database)
  if (!item || item.type !== 'database') throw bad('The invoices database is gone: pick where to list invoices again.')
  const table = tablesOf(item.id).find((t) => t.id === l.table)
  if (!table) throw bad(`The invoices table is gone from ${item.title}: pick where to list invoices again.`)
  const fields = COLUMNS.map((n) => table.fields.find((f) => same(f.name, n)))
  const missing = COLUMNS.filter((_, i) => !fields[i])
  if (missing.length) throw bad(`The ${table.name} table of ${item.title} has no ${missing.map((m) => `"${m}"`).join(', ')} field: put it back, or pick the list again.`)
  return { item, table, fields: fields as Field[] }
}

/** Where the space's invoices are listed, or what is wrong with it; null when it has no list. */
export function listPlace(spaceId: string): ListPlace | null {
  const l = listOf(spaceId)
  if (!l) return null
  const item = getItem(isSheet(l) ? l.sheet : l.database)
  const base: ListPlace = { kind: isSheet(l) ? 'sheet' : 'database', item_id: item?.id ?? '', item_title: item?.title ?? '', where: isSheet(l) ? l.tab : '' }
  try {
    if (isSheet(l)) return { ...base, where: sheetPart(l).b.tab }
    return { ...base, where: databasePart(l).table.name }
  } catch (err) {
    return { ...base, problem: (err as Error).message }
  }
}

/** The row an invoice has: its number, client, total, due day and status. */
function rowOf(item: Item) {
  const d = invoiceData(item)
  return { Number: d.number, Client: d.client.company ?? '', Amount: totals(d).total, Due: d.due, Status: paymentOf(item.id) ? 'Paid' : isOnWeb(item.id) ? 'Sent' : 'Draft' }
}

/** Writes an invoice's row in its space's list (found by `before`, its number before a change, or its number now). */
function writeRow(item: Item, before?: string) {
  const l = listOf(item.space_id)
  if (!l) return
  const row = rowOf(item)
  const keys = [before, row.Number].filter(Boolean).map((k) => k!.trim().toLowerCase())
  if (isSheet(l)) {
    const { item: sheet, b, at } = sheetPart(l)
    const found = b.rows.find((r) => keys.includes((r.text[at[0]] ?? '').trim().toLowerCase()))
    if (b.end && !found && (b.rows.at(-1)?.row ?? b.row0) + 1 > b.end) throw bad(`The ${b.tab} tab's range has no room for another row.`)
    // Its cells as one change: the values, then the Amount as money and the Due day as a day (not a serial number).
    const at_row = found?.row ?? (b.rows.at(-1)?.row ?? b.row0) + 1
    const calls = [
      ...COLUMNS.map((c, i) => ({ name: 'write_range', args: { range: cellOf(b, at[i], at_row), values: [[row[c] as Cell]] } })),
      { name: 'format_range', args: { range: cellOf(b, at[2], at_row), numberFormat: '#,##0.00' } },
      { name: 'format_range', args: { range: cellOf(b, at[3], at_row), numberFormat: 'yyyy-mm-dd' } },
    ]
    const out = sheets.tools(sheet.id, WRITER.by, WRITER.author, calls, `invoice ${row.Number}`)
    const failed = out.find((o) => o.isError)
    if (failed) throw bad(`Could not write the invoice's row: ${failed.result.map((r) => r.text).join(' ')}`)
    return
  }
  const { item: dbItem, table, fields } = databasePart(l)
  const ctx = context(dbItem)
  const found = recordsOf(table.id).find((r) => keys.includes(valueText(fields[0], (r.values[fields[0].id] ?? null) as never, ctx).trim().toLowerCase()))
  const values = Object.fromEntries(COLUMNS.map((c, i) => [fields[i].id, row[c]]))
  applyOps(dbItem, [found ? { op: 'update_records', table: table.id, records: [{ id: found.id, values }] } : { op: 'add_records', table: table.id, records: [{ values }] }], null)
}

/** Keeps an invoice's row up to date; a list that cannot be written shows its problem on the invoice instead. */
export function syncRow(item: Item, before?: string) {
  try {
    writeRow(item, before)
  } catch (err) {
    console.warn(`invoice list for ${item.id}: ${(err as Error).message}`)
  }
}

// ---- picking the list ----

export type ListInput = { sheet?: string; database?: string; table?: string }

/** The database fields a list needs. */
const listFields = (currency: string) => [
  { name: 'Number', type: 'text' as const },
  { name: 'Client', type: 'text' as const },
  { name: 'Amount', type: 'number' as const, format: 'currency' as const, currency },
  { name: 'Due', type: 'date' as const },
  { name: 'Status', type: 'select' as const, choices: STATUSES },
]

/**
 * Where the space lists its invoices: a new database "Invoices" when nothing is given; a sheet (its Invoices tab,
 * made or given its missing columns); or a database (the table given, given its missing fields, or a new
 * Invoices table). Then every invoice of the space is written there.
 */
export function connectList(spaceId: string, actor: Actor, input: ListInput): ListPlace {
  const invoices = listItems(spaceId).filter((i) => i.type === 'invoice')
  const currency = invoices.length ? invoiceData(invoices[0]).currency : 'USD'
  let l: InvoiceList
  if (input.sheet && input.database) throw bad('Invoices are listed in a sheet or a database, one of them.')
  if (input.sheet) {
    const item = getItem(input.sheet)
    if (!item || item.space_id !== spaceId || item.type !== 'sheet') throw bad(`${input.sheet} is not a spreadsheet in this space.`)
    requireItem(item.id, actor, 'edit')
    const tabs = sheets.tabs(item.id).map((t) => t.name)
    if (!tabs.some((t) => same(t, TAB))) {
      const w = writerOf(actor)
      const out = sheets.tool(item.id, w.by, w.author, 'execute_command', { command: 'home.insertSheet', params: { name: TAB, before: tabs.length } })
      if (out.isError) throw bad(`Could not add the ${TAB} tab: ${out.result.map((r) => r.text).join(' ')}`)
    }
    const tab = sheets.tabs(item.id).map((t) => t.name).find((t) => same(t, TAB))!
    const b = readBlock({ sheet: item.id, tab })
    const missing = b.empty ? [...COLUMNS] : COLUMNS.filter((n) => headerAt(b, n) < 0)
    if (missing.length) {
      const start = b.empty ? 0 : b.header.length
      writeCells(item.id, WRITER, missing.map((name, i) => ({ cell: cellOf({ ...b, col0: b.empty ? 0 : b.col0 }, start + i, b.empty ? 1 : b.row0), value: name })), 'invoices header')
    }
    l = { sheet: item.id, tab }
  } else if (input.database) {
    const item = getItem(input.database)
    if (!item || item.space_id !== spaceId || item.type !== 'database') throw bad(`${input.database} is not a database in this space.`)
    requireItem(item.id, actor, 'edit')
    const tables = tablesOf(item.id)
    if (input.table) {
      const table = findTable(tables, input.table)
      const missing = listFields(currency).filter((f) => !table.fields.some((x) => same(x.name, f.name)))
      if (missing.length) applyOps(item, missing.map((field) => ({ op: 'add_field' as const, table: table.id, field })), actor)
      const status = tablesOf(item.id).find((t) => t.id === table.id)!.fields.find((f) => same(f.name, 'Status'))!
      if (status.type === 'select' && STATUSES.some((s) => !(status.choices ?? []).includes(s))) {
        applyOps(item, [{ op: 'change_field', table: table.id, field: status.id, changes: { choices: [...new Set([...(status.choices ?? []), ...STATUSES])] } }], actor)
      }
      l = { database: item.id, table: table.id }
    } else {
      const name = tables.some((t) => same(t.name, TAB)) ? `${TAB} ${tables.length + 1}` : TAB
      const made = applyOps(item, [{ op: 'add_table', name, fields: listFields(currency) }], actor)
      l = { database: item.id, table: made.tables[0] }
    }
  } else {
    const item = createItem(spaceId, 'database', 'Invoices', actor)
    try {
      const made = seedTables(item, [{ name: TAB, fields: listFields(currency) }], actor)
      l = { database: item.id, table: made.tables[0] }
    } catch (err) {
      deleteItem(item.id)
      throw err
    }
  }
  setList(spaceId, l)
  for (const inv of invoices.sort((a, b) => a.created_at - b.created_at)) syncRow(inv)
  return listPlace(spaceId)!
}

/** The space stops listing invoices; the rows already written stay where they are. */
export function disconnectList(spaceId: string) {
  setList(spaceId, null)
}

/** The sheets and databases of the space the actor can write a list into, with a database's tables. */
export function listTargets(spaceId: string, actor: Actor) {
  const editable = (id: string) => {
    try {
      requireItem(id, actor, 'edit')
      return true
    } catch {
      return false
    }
  }
  return listItems(spaceId)
    .filter((i) => (i.type === 'sheet' || i.type === 'database') && editable(i.id))
    .map((i) => ({ id: i.id, title: i.title, kind: i.type as 'sheet' | 'database', tables: i.type === 'database' ? tablesOf(i.id).map((t) => ({ id: t.id, name: t.name })) : [] }))
}
