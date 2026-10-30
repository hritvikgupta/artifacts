/**
 * An item's connection to the space's data: a database table, or a spreadsheet block (a tab's used range, or
 * a range, under a header row). Kanban boards read their cards through one; what people change on them (a
 * card's column, a new card, one deleted) is written back here, into the record or the row, as the person or
 * agent who did it.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import type { Actor } from '../auth.ts'
import { applyOps, context, type Field, findField, findTable, recordsOf, tablesOf, type Value, valueText } from '../databases/database.ts'
import { type Block, type Cell, cellOf, changeRows, colLetters, needHeader, RANGE, type Raw, readBlock, writeCells, writerOf } from '../sheets/block.ts'
import { sheets } from '../sheets/engine.ts'
import { getItem, type Item, listItems, listMembers, requireItem, roleOfItem } from '../spaces.ts'

/** A database table's records; `table` is its id. */
export type DatabaseLink = { id: string; database: string; table: string }
/** A spreadsheet's rows under a header row: on `tab` (default the first), in `range` (default its used range); `key` is a header naming a column of ids. */
export type SheetLink = { id: string; sheet: string; tab?: string; range?: string; key?: string }
export type Link = DatabaseLink | SheetLink
/** A connection as it is given: ids or names, checked against the space. */
export type LinkInput = { id?: string; database?: string; table?: string; sheet?: string; tab?: string; range?: string; key?: string }

const bad = (message: string) => new HTTPException(400, { message })
const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
export const isDatabaseLink = (l: Link): l is DatabaseLink => 'database' in l

/**
 * A connection as given, checked: the item is a database or spreadsheet of the space, the table or the block
 * exists. `field` resolves a field (by name or id) or a column (by its header) of it, saying what it is for
 * when it is not there.
 */
export function openInput(raw: LinkInput, spaceId: string) {
  const id = str(raw.id, 40) ?? `src_${nanoid(6)}`
  if (!raw.database === !raw.sheet) throw bad('A connection is a database (database and table) or a spreadsheet (sheet, and tab or range), one of them.')
  if (raw.database) {
    const item = getItem(raw.database)
    if (!item || item.space_id !== spaceId || item.type !== 'database') throw bad(`${raw.database} is not a database in this space. get_space lists the space's items.`)
    const tables = tablesOf(item.id)
    if (!raw.table && tables.length !== 1) throw bad(`Give table: one of ${tables.map((t) => t.name).join(', ')}.`)
    const table = raw.table ? findTable(tables, raw.table) : tables[0]
    const link: DatabaseLink = { id, database: item.id, table: table.id }
    return { link, kind: 'database' as const, field: (name: string) => findField(table, name), fields: table.fields }
  }
  const sheet = getItem(raw.sheet!)
  if (!sheet || sheet.space_id !== spaceId || sheet.type !== 'sheet') throw bad(`${raw.sheet} is not a spreadsheet in this space. get_space lists the space's items.`)
  let tab = str(raw.tab, 100)
  let range = str(raw.range, 40)
  // "Tasks!A1:F40" names its tab.
  if (range?.includes('!')) {
    const at = range.lastIndexOf('!')
    tab = range.slice(0, at).replace(/^'(.*)'$/, '$1').replace(/''/g, "'")
    range = range.slice(at + 1)
  }
  if (range && !RANGE.exec(range)) throw bad(`range is a block with its header row on top, "A1:F200"; "${range}" is not one. Leave it out to use every row of the tab.`)
  const b = readBlock({ sheet: sheet.id, tab, range })
  const column = (name: string, what: string) => b.header[needHeader(b, name, what)]
  const key = raw.key ? column(raw.key, 'key') : undefined
  const link: SheetLink = { id, sheet: sheet.id, ...(tab ? { tab: b.tab } : {}), ...(range ? { range } : {}), ...(key ? { key } : {}) }
  return { link, kind: 'sheet' as const, column, block: b }
}

/** The table, its fields, how values read, and the space's people; throws what is gone. */
export function databaseOf(link: DatabaseLink) {
  const item = getItem(link.database)
  if (!item || item.type !== 'database') throw bad('Its database is gone.')
  const table = tablesOf(item.id).find((t) => t.id === link.table)
  if (!table) throw bad(`Its table is gone from ${item.title}.`)
  return { item, table, ctx: context(item), people: listMembers(item.space_id) }
}

/** The block as it is now, and its key column's index (-1 without one); throws what is gone. */
export function sheetOf(link: SheetLink) {
  const item = getItem(link.sheet)
  if (!item || item.type !== 'sheet') throw bad('Its spreadsheet is gone.')
  const b = readBlock(link)
  return { item, b, k: link.key ? needHeader(b, link.key, 'key') : -1 }
}

/** A row's key: the connection and its record id, its key column's value, or its row number. */
export const sheetKey = (link: SheetLink, k: number, r: Block['rows'][number]) => `${link.id}:${k >= 0 && r.text[k]?.trim() ? r.text[k].trim() : `r${r.row}`}`

/** A sheet cell's kind: a date is a number the sheet shows as a day ("2026-11-04"), as a database's dates. */
export const cellKind = (v: Raw, text: string) => (typeof v === 'number' ? (/^\d{4}-\d{2}-\d{2}$/.test(text) ? 'date' : 'number') : 'text')

/** A database value as a card or an event shows it: its text, its type, and a person's color. */
export function shownValue(f: Field, v: Value, ctx: ReturnType<typeof context>, people: Array<{ id: string; color: string }>) {
  const p = f.type === 'person' ? people.find((x) => x.id === v) : undefined
  return { field: f.id, name: f.name, kind: f.type, text: valueText(f, v, ctx), ...(p ? { color: p.color } : {}) }
}

/** Where a connection reads, as people read it; for one that is gone, what is known. */
export function describeLink(link: Link) {
  const item = getItem(isDatabaseLink(link) ? link.database : link.sheet)
  const base = { id: link.id, kind: isDatabaseLink(link) ? ('database' as const) : ('sheet' as const), item_id: item?.id ?? '', item_title: item?.title ?? 'Removed' }
  if (isDatabaseLink(link)) {
    const table = item ? tablesOf(item.id).find((t) => t.id === link.table) : undefined
    return { ...base, where: table?.name ?? '', table: link.table }
  }
  return { ...base, where: link.range ? `${link.tab ?? ''}${link.tab ? '!' : ''}${link.range}` : (link.tab ?? ''), ...(link.tab ? { tab: link.tab } : {}), ...(link.range ? { range: link.range } : {}), ...(link.key ? { key: link.key } : {}) }
}

/** Sets fields of a record or a row (a database's by field name or id; a sheet's by header), as `actor`. */
export function writeRow(link: Link, ref: string, values: Record<string, unknown>, actor: Actor, what: string) {
  if (!Object.keys(values).length) return
  if (isDatabaseLink(link)) {
    requireItem(link.database, actor, 'edit')
    const { item, table } = databaseOf(link)
    const given = Object.fromEntries(Object.entries(values).map(([k, v]) => [findField(table, k).id, v]))
    applyOps(item, [{ op: 'update_records', table: table.id, records: [{ id: ref, values: given }] }], actor)
    return
  }
  requireItem(link.sheet, actor, 'edit')
  const { b } = sheetOf(link)
  const row = Number(ref)
  writeCells(link.sheet, writerOf(actor), Object.entries(values).map(([name, v]) => ({ cell: cellOf(b, needHeader(b, name, 'a field'), row), value: v === undefined || v === '' ? null : (v as Cell) })), what)
}

/** A new record in the table, or a row under the sheet's last (a database's values by field name or id; a sheet's by header); its key. */
export function addRow(link: Link, values: Record<string, unknown>, actor: Actor, what: string): string {
  if (isDatabaseLink(link)) {
    requireItem(link.database, actor, 'edit')
    const { item, table } = databaseOf(link)
    const given = Object.fromEntries(Object.entries(values).map(([k, v]) => [findField(table, k).id, v]))
    const made = applyOps(item, [{ op: 'add_records', table: table.id, records: [{ values: given }] }], actor)
    return `${link.id}:${made.records[0]}`
  }
  requireItem(link.sheet, actor, 'edit')
  const { b, k } = sheetOf(link)
  const row = (b.rows.at(-1)?.row ?? b.row0) + 1
  if (b.end && row > b.end) throw bad(`The range ${link.range} is full (its last row is ${b.end}); widen it to add more.`)
  const cells: Cell[] = b.header.map(() => null)
  for (const [name, v] of Object.entries(values)) cells[needHeader(b, name, 'a field')] = v === undefined || v === '' ? null : (v as Cell)
  changeRows(link.sheet, writerOf(actor), b, { add: [cells] }, what)
  return `${link.id}:${k >= 0 && cells[k] !== null ? String(cells[k]) : `r${row}`}`
}

/**
 * Deletes records, or rows' cells (the block's cells under each move up, so no empty row is left between the
 * others; from the bottom up, so a row known by its number is still that row when its turn comes).
 */
export function deleteRows(link: Link, refs: string[], actor: Actor) {
  if (!refs.length) return
  if (isDatabaseLink(link)) {
    requireItem(link.database, actor, 'edit')
    const { item, table } = databaseOf(link)
    applyOps(item, [{ op: 'delete_records', table: table.id, ids: refs }], actor)
    return
  }
  requireItem(link.sheet, actor, 'edit')
  const { b } = sheetOf(link)
  changeRows(link.sheet, writerOf(actor), b, { remove: refs.map(Number) }, `delete ${refs.length} row${refs.length === 1 ? '' : 's'}`)
}

export type RowField = { id: string; name: string; kind: string; text: string; value: string | number | boolean | null; choices?: string[]; editable: boolean }

/** Every field of a record or a row, with what can be changed from the item that shows it. */
export function rowDetails(link: Link, ref: string) {
  if (isDatabaseLink(link)) {
    const { item, table, ctx, people } = databaseOf(link)
    const record = recordsOf(table.id).find((r) => r.id === ref)
    if (!record) throw bad('Its record is gone.')
    const fields: RowField[] = table.fields.map((f) => {
      const v: Value = record.values[f.id] ?? null
      const text = valueText(f, v, ctx)
      return {
        id: f.id,
        name: f.name,
        kind: f.type,
        text,
        value: f.type === 'checkbox' ? !!v : f.type === 'number' ? (typeof v === 'number' ? v : null) : f.type === 'person' ? text || null : typeof v === 'string' ? v : text || null,
        ...(f.type === 'select' ? { choices: f.choices ?? [] } : f.type === 'person' ? { choices: people.map((p) => p.name) } : {}),
        editable: !['multi_select', 'link', 'file'].includes(f.type),
      }
    })
    return { source: { kind: 'database' as const, item_id: item.id, item_title: item.title, where: table.name }, fields }
  }
  const { item, b } = sheetOf(link)
  const row = b.rows.find((r) => String(r.row) === ref)
  if (!row) throw bad('Its row is gone.')
  const fields: RowField[] = b.header.map((h, i) => ({ id: h, name: h, kind: cellKind(row.values[i], row.text[i] ?? ''), text: row.text[i] ?? '', value: row.text[i] ?? null, editable: true }))
  return { source: { kind: 'sheet' as const, item_id: item.id, item_title: item.title, where: `${b.tab}!${colLetters(b.col0)}${row.row}` }, fields }
}

/** The space's databases (tables and fields) and spreadsheets (tabs and their header rows) `who` can open. */
export function connectable(item: Item, who: Actor) {
  const visible = listItems(item.space_id).filter((i) => (i.type === 'database' || i.type === 'sheet') && roleOfItem(i, who) !== null)
  return {
    databases: visible
      .filter((i) => i.type === 'database')
      .map((d) => ({ id: d.id, title: d.title, tables: tablesOf(d.id).map((t) => ({ id: t.id, name: t.name, fields: t.fields.map((f) => ({ id: f.id, name: f.name, type: f.type })) })) })),
    sheets: visible
      .filter((i) => i.type === 'sheet')
      .map((s) => ({
        id: s.id,
        title: s.title,
        tabs: sheets.tabs(s.id).map(({ name }) => {
          try {
            return { name, header: readBlock({ sheet: s.id, tab: name }).header }
          } catch {
            return { name, header: [] as string[] }
          }
        }),
      })),
  }
}
