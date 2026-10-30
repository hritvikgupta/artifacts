/**
 * Kanban boards: cards in columns, as on Trello, Jira or Linear. A board holds no records of its own: its
 * cards are the records of a database table, the rows of a spreadsheet, or both, read each time it is
 * opened (as a dashboard reads its numbers from its sheets). Each connection names the field — or the
 * sheet's column — whose value is a card's column; moving a card writes that value back to the database or
 * the sheet, so the table, the sheet and the board always agree. The board keeps only how it is laid out:
 * its columns in order (empty ones too) and the cards' order in their columns.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import type { Actor } from '../auth.ts'
import { applyOps, context, type Field, findField, findTable, primaryOf, recordsOf, tablesOf, type Value, valueText } from '../databases/database.ts'
import { quoteTab, sheets } from '../sheets/engine.ts'
import { getItem, type Item, listItems, listMembers, requireItem, roleOfItem, setItemData } from '../spaces.ts'

/** A database table's records as cards; `group`, `title` and `fields` are field ids. */
export type DatabaseSource = { id: string; database: string; table: string; group: string; title?: string; fields?: string[] }
/**
 * A spreadsheet's rows as cards: the rows under the header row of `range` on `tab` (default: the tab's
 * used range on the first tab). `group`, `title`, `fields` and `key` are the header row's names; `key` is a
 * column of ids that keeps a card's place and comments when rows move.
 */
export type SheetSource = { id: string; sheet: string; tab?: string; range?: string; group: string; title?: string; fields?: string[]; key?: string }
export type KanbanSource = DatabaseSource | SheetSource
export type KanbanData = {
  description?: string
  sources: KanbanSource[]
  /** The columns in order, by name: kept when empty. Names the data has that are not here follow them. */
  columns: string[]
  /** Cards placed by hand, by key, in order; the rest follow in their table's or sheet's order. */
  order?: string[]
}

/** What a card shows of a field: its text as people read it; `kind` is the field's type (a sheet's: text or number). */
export type CardValue = { field: string; name: string; kind: string; text: string; color?: string }
export type Card = { key: string; source: string; ref: string; title: string; values: CardValue[] }
export type BoardColumn = { name: string; cards: Card[] }
export type BoardSource = {
  id: string
  kind: 'database' | 'sheet'
  item_id: string
  item_title: string
  /** The table's name, or the tab (and range) the rows are on. */
  where: string
  /** A database's table id; a sheet's tab, range and key column, as connected. */
  table?: string
  tab?: string
  range?: string
  key?: string
  group: string
  title: string
  fields: string[]
  /** What is wrong with this connection (its table or column is gone); its cards are not on the board. */
  error?: string
}
export type Board = { description?: string; sources: BoardSource[]; columns: BoardColumn[]; problems: string[] }

export const MAX_SOURCES = 10
const MAX_CARDS = 2000
const MAX_COLUMNS = 60
/** A database field a card's column can come from: one value each, written back by name. */
const GROUP_TYPES: Field['type'][] = ['select', 'person', 'text']
/** Database fields a card shows when none are named. */
const SHOWN_TYPES: Field['type'][] = ['select', 'multi_select', 'person', 'date', 'number', 'checkbox']

const bad = (message: string) => new HTTPException(400, { message })
const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const isDatabase = (s: KanbanSource): s is DatabaseSource => 'database' in s

export function kanbanData(item: Item): KanbanData {
  const d = item.data as Partial<KanbanData>
  return {
    ...(typeof d.description === 'string' && d.description ? { description: d.description } : {}),
    sources: Array.isArray(d.sources) ? d.sources : [],
    columns: Array.isArray(d.columns) ? d.columns : [],
    ...(Array.isArray(d.order) && d.order.length ? { order: d.order } : {}),
  }
}

export function saveKanban(item: Item, data: KanbanData) {
  setItemData(item.id, {
    ...(data.description?.trim() ? { description: data.description.trim().slice(0, 2000) } : {}),
    sources: data.sources,
    columns: data.columns,
    ...(data.order?.length ? { order: data.order } : {}),
  } as Record<string, unknown>)
}

// ---- sheets ----

type Raw = string | number | boolean | null | { error: string }
/** A sheet's rows under its header row; `row` is the sheet's row number, `row0` the header row's, `col0` the first column's index. */
type Block = { tab: string; col0: number; row0: number; end: number | null; header: string[]; rows: Array<{ row: number; values: Raw[]; text: string[] }> }

const colIndex = (letters: string) => [...letters.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1
function colLetters(i: number) {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}
const RANGE = /^\$?([A-Za-z]{1,3})\$?(\d+):\$?([A-Za-z]{1,3})\$?(\d+)$/

/** The rows of a sheet connection as they are now: the header row's names, and each row with any value. */
function readBlock(src: Pick<SheetSource, 'sheet' | 'tab' | 'range'>): Block {
  const call = (formatted: boolean) => {
    const range = src.range ? (src.tab ? `${quoteTab(src.tab)}!${src.range}` : src.range) : undefined
    const out = sheets.tool(src.sheet, 'kanban', 'Artifacts', 'read_range', { ...(range ? { range } : {}), formatted }, src.tab ? { tab: src.tab } : {})
    const text = out.result.map((r) => r.text).join('\n')
    if (out.isError) throw bad(`Can't read ${src.range ?? src.tab ?? 'the sheet'}: ${text.replace(/^read_range: /, '')}`)
    return JSON.parse(text) as { range: string; sheet: string; values: Raw[][] }
  }
  const raw = call(false)
  const shown = call(true).values as unknown as Array<Array<string | null>>
  const corner = /\$?([A-Z]+)\$?(\d+)(?::\$?[A-Z]+\$?\d+)?$/i.exec(raw.range.split('!').pop() ?? '')
  const col0 = corner ? colIndex(corner[1]) : 0
  const row0 = corner ? Number(corner[2]) : 1
  const header = (shown[0] ?? []).map((h, i) => String(h ?? '').trim() || `Column ${colLetters(col0 + i)}`)
  const rows = raw.values
    .slice(1)
    .map((values, i) => ({ row: row0 + 1 + i, values, text: (shown[i + 1] ?? []).map((t) => String(t ?? '')) }))
    .filter((r) => r.values.some((v) => v !== null && v !== ''))
  const given = src.range ? RANGE.exec(src.range) : null
  return { tab: raw.sheet, col0, row0, end: given ? Number(given[4]) : null, header, rows }
}

const headerAt = (b: Block, name: string) => b.header.findIndex((h) => same(h, name))
function needHeader(b: Block, name: string, what: string) {
  const i = headerAt(b, name)
  if (i < 0) throw bad(`No column "${name}" (${what}) in the header row of ${b.tab}. Its columns: ${b.header.join(', ')}.`)
  return i
}

/** Writes cells of one sheet as `actor`, as one change (sheet_undo takes it back). */
function writeCells(sheetId: string, actor: Actor, cells: Array<{ cell: string; value: string | number | boolean | null }>, what: string) {
  const by = actor.agent ? `agent:${actor.user.id}:${actor.agent}` : `user:${actor.user.id}`
  const out = sheets.tools(sheetId, by, actor.agent ?? actor.user.name, cells.map((c) => ({ name: 'write_range', args: { range: c.cell, values: [[c.value]] } })), what)
  const failed = out.find((o) => o.isError)
  if (failed) throw bad(`Could not write the sheet: ${failed.result.map((r) => r.text).join(' ')}`)
}

// ---- connections ----

/** A connection as an agent or the Connect dialog gives it: names or ids, checked against the table or sheet. */
export type SourceInput = {
  id?: string
  database?: string
  table?: string
  sheet?: string
  tab?: string
  range?: string
  group?: string
  title?: string
  fields?: string[]
  key?: string
}

export function cleanSource(raw: SourceInput, spaceId: string): KanbanSource {
  const id = str(raw.id, 40) ?? `src_${nanoid(6)}`
  const group = str(raw.group, 200)
  if (!group) throw bad('A connection needs group: the field (or the sheet\'s column) whose value is a card\'s column — a status, a stage, an owner.')
  if (!raw.database === !raw.sheet) throw bad('A connection is a database (database and table) or a spreadsheet (sheet, and tab or range), one of them.')
  if (raw.database) {
    const item = getItem(raw.database)
    if (!item || item.space_id !== spaceId || item.type !== 'database') throw bad(`${raw.database} is not a database in this space. get_space lists the space's items.`)
    const tables = tablesOf(item.id)
    if (!raw.table && tables.length !== 1) throw bad(`Give table: one of ${tables.map((t) => t.name).join(', ')}.`)
    const table = raw.table ? findTable(tables, raw.table) : tables[0]
    const g = findField(table, group)
    if (!GROUP_TYPES.includes(g.type)) throw bad(`A card's column comes from a select, person or text field; ${g.name} is a ${g.type.replace('_', ' ')} field.`)
    const title = raw.title ? findField(table, raw.title) : undefined
    const fields = raw.fields?.map((f) => findField(table, f).id)
    return { id, database: item.id, table: table.id, group: g.id, ...(title ? { title: title.id } : {}), ...(fields ? { fields: [...new Set(fields)].slice(0, 8) } : {}) }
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
  const g = b.header[needHeader(b, group, 'group')]
  const title = raw.title ? b.header[needHeader(b, raw.title, 'title')] : undefined
  const fields = raw.fields?.map((f) => b.header[needHeader(b, f, 'fields')])
  const key = raw.key ? b.header[needHeader(b, raw.key, 'key')] : undefined
  return { id, sheet: sheet.id, ...(tab ? { tab: b.tab } : {}), ...(range ? { range } : {}), group: g, ...(title ? { title } : {}), ...(fields ? { fields: [...new Set(fields)].slice(0, 8) } : {}), ...(key ? { key } : {}) }
}

export function cleanSources(raw: SourceInput[], spaceId: string): KanbanSource[] {
  if (raw.length > MAX_SOURCES) throw bad(`A board reads up to ${MAX_SOURCES} tables and sheets.`)
  const out = raw.map((s) => cleanSource(s, spaceId))
  const ids = new Set<string>()
  for (const s of out) {
    if (ids.has(s.id)) throw bad(`Two connections have the id ${s.id}.`)
    ids.add(s.id)
  }
  return out
}

export function findSource(data: KanbanData, ref: string | undefined): KanbanSource {
  if (!data.sources.length) throw bad('The board is not connected to a database or a spreadsheet yet: give it sources.')
  if (!ref) {
    if (data.sources.length > 1) throw bad(`The board reads ${data.sources.length} tables and sheets; give source (${data.sources.map((s) => s.id).join(', ')}).`)
    return data.sources[0]
  }
  const s = data.sources.find((x) => x.id === ref)
  if (!s) throw bad(`No source ${ref} on this board. Its sources: ${data.sources.map((x) => x.id).join(', ')}.`)
  return s
}

// ---- reading ----

type Placed = Card & { column: string; n: number }

/** The table, its fields and the space's people, for a database connection; throws what is gone. */
function databaseParts(src: DatabaseSource) {
  const item = getItem(src.database)
  if (!item || item.type !== 'database') throw bad('Its database is gone.')
  const table = tablesOf(item.id).find((t) => t.id === src.table)
  if (!table) throw bad(`Its table is gone from ${item.title}.`)
  const group = table.fields.find((f) => f.id === src.group)
  if (!group) throw bad(`The field its columns come from is gone from ${table.name}.`)
  const title = table.fields.find((f) => f.id === src.title) ?? primaryOf(table)
  const shown = src.fields
    ? src.fields.map((id) => table.fields.find((f) => f.id === id)).filter((f): f is Field => !!f)
    : table.fields.filter((f) => f !== group && f !== title && SHOWN_TYPES.includes(f.type)).slice(0, 3)
  return { item, table, group, title, shown, ctx: context(item), people: listMembers(item.space_id) }
}

function sheetParts(src: SheetSource) {
  const item = getItem(src.sheet)
  if (!item || item.type !== 'sheet') throw bad('Its spreadsheet is gone.')
  const b = readBlock(src)
  const g = needHeader(b, src.group, 'group')
  const k = src.key ? needHeader(b, src.key, 'key') : -1
  const t = src.title ? needHeader(b, src.title, 'title') : b.header.findIndex((_, i) => i !== g && i !== k)
  const shown = src.fields ? src.fields.map((f) => headerAt(b, f)).filter((i) => i >= 0) : b.header.map((_, i) => i).filter((i) => i !== g && i !== t && i !== k).slice(0, 2)
  return { item, b, g, t, k, shown }
}

/** A sheet cell's kind on a card: a date is a number the sheet shows as a day ("2026-11-04"), as cards show a database's dates. */
const cellKind = (v: Raw, text: string) => (typeof v === 'number' ? (/^\d{4}-\d{2}-\d{2}$/.test(text) ? 'date' : 'number') : 'text')

const sheetKey = (src: SheetSource, k: number, r: Block['rows'][number]) => `${src.id}:${k >= 0 && r.text[k]?.trim() ? r.text[k].trim() : `r${r.row}`}`

function readSource(src: KanbanSource, cards: Placed[], names: string[]): BoardSource {
  if (isDatabase(src)) {
    const { item, table, group, title, shown, ctx, people } = databaseParts(src)
    if (group.type === 'select') names.push(...(group.choices ?? []))
    for (const r of recordsOf(table.id)) {
      cards.push({
        key: `${src.id}:${r.id}`,
        source: src.id,
        ref: r.id,
        title: valueText(title, r.values[title.id] ?? null, ctx),
        values: shown
          .map((f) => {
            const v = r.values[f.id] ?? null
            const p = f.type === 'person' ? people.find((x) => x.id === v) : undefined
            return { field: f.id, name: f.name, kind: f.type, text: valueText(f, v, ctx), ...(p ? { color: p.color } : {}) }
          })
          .filter((v) => v.text),
        column: valueText(group, r.values[group.id] ?? null, ctx).trim(),
        n: cards.length,
      })
    }
    return { id: src.id, kind: 'database', item_id: item.id, item_title: item.title, where: table.name, table: table.id, group: group.name, title: title.name, fields: shown.map((f) => f.name) }
  }
  const { item, b, g, t, k, shown } = sheetParts(src)
  for (const r of b.rows) {
    cards.push({
      key: sheetKey(src, k, r),
      source: src.id,
      ref: String(r.row),
      title: t >= 0 ? (r.text[t] ?? '') : '',
      values: shown.map((i) => ({ field: b.header[i], name: b.header[i], kind: cellKind(r.values[i], r.text[i] ?? ''), text: r.text[i] ?? '' })).filter((v) => v.text),
      column: (r.text[g] ?? '').trim(),
      n: cards.length,
    })
  }
  return {
    id: src.id,
    kind: 'sheet',
    item_id: item.id,
    item_title: item.title,
    where: src.range ? `${b.tab}!${src.range}` : b.tab,
    ...(src.tab ? { tab: src.tab } : {}),
    ...(src.range ? { range: src.range } : {}),
    ...(src.key ? { key: src.key } : {}),
    group: b.header[g],
    title: t >= 0 ? b.header[t] : '',
    fields: shown.map((i) => b.header[i]),
  }
}

function describe(src: KanbanSource): BoardSource {
  const item = getItem(isDatabase(src) ? src.database : src.sheet)
  const where = isDatabase(src) ? { table: src.table } : { ...(src.tab ? { tab: src.tab } : {}), ...(src.range ? { range: src.range } : {}), ...(src.key ? { key: src.key } : {}) }
  return { id: src.id, kind: isDatabase(src) ? 'database' : 'sheet', item_id: item?.id ?? '', item_title: item?.title ?? 'Removed', where: isDatabase(src) ? '' : (src.tab ?? ''), ...where, group: src.group, title: src.title ?? '', fields: src.fields ?? [] }
}

/**
 * The board as it is now: every connection's cards, in columns. The columns are the board's own (in its
 * order), then a select field's choices, then any other value the cards have; cards with no value sit in
 * a first column named "". In a column, cards placed by hand come first, in their order.
 */
export function resolveKanban(item: Item): Board {
  const data = kanbanData(item)
  const problems: string[] = []
  const cards: Placed[] = []
  const found: string[] = []
  const sources = data.sources.map((src) => {
    try {
      return readSource(src, cards, found)
    } catch (err) {
      const message = (err as Error).message
      problems.push(`${describe(src).item_title}: ${message}`)
      return { ...describe(src), error: message }
    }
  })
  if (cards.length > MAX_CARDS) problems.push(`${cards.length.toLocaleString('en-US')} cards; a board shows the first ${MAX_CARDS.toLocaleString('en-US')}. Connect a smaller table or range.`)
  const shown = cards.slice(0, MAX_CARDS)
  const names = new Map<string, string>()
  for (const n of [...data.columns, ...found, ...shown.map((c) => c.column)]) if (n && !names.has(n.toLowerCase())) names.set(n.toLowerCase(), n)
  if (names.size > MAX_COLUMNS) problems.push(`${names.size} columns; past about ${MAX_COLUMNS} a board can't be read. Group by a field with fewer values.`)
  const order = new Map((data.order ?? []).map((k, i) => [k, i]))
  const rank = (c: Placed) => order.get(c.key) ?? Number.MAX_SAFE_INTEGER
  const columns = [...(shown.some((c) => !c.column) ? [''] : []), ...names.values()].map((name) => ({
    name,
    cards: shown
      .filter((c) => same(c.column, name))
      .sort((a, b) => rank(a) - rank(b) || a.n - b.n)
      .map(({ column: _c, n: _n, ...card }) => card),
  }))
  return { ...(data.description ? { description: data.description } : {}), sources, columns, problems }
}

export function findCard(board: Board, key: string): { card: Card; column: string } {
  for (const col of board.columns) {
    const card = col.cards.find((c) => c.key === key)
    if (card) return { card, column: col.name }
  }
  throw bad(`No card ${key} on this board. read_kanban lists the cards with their keys.`)
}

// ---- changes ----

/** Sets fields of a card's record or row (by field name or id; a sheet's by header name), as `actor`. */
function writeCard(src: KanbanSource, card: Card, values: Record<string, unknown>, actor: Actor) {
  if (isDatabase(src)) {
    requireItem(src.database, actor, 'edit')
    const { item, table } = databaseParts(src)
    const given = Object.fromEntries(Object.entries(values).map(([k, v]) => [findField(table, k).id, v]))
    applyOps(item, [{ op: 'update_records', table: table.id, records: [{ id: card.ref, values: given }] }], actor)
    return
  }
  requireItem(src.sheet, actor, 'edit')
  const { b } = sheetParts(src)
  const row = Number(card.ref)
  const cells = Object.entries(values).map(([name, v]) => ({
    cell: `${quoteTab(b.tab)}!${colLetters(b.col0 + needHeader(b, name, 'a field'))}${row}`,
    value: v === undefined || v === '' ? null : (v as string | number | boolean | null),
  }))
  writeCells(src.sheet, actor, cells, `card ${card.title || row}`)
}

/** The group field's (or column's) name, for writing a card's column. */
function groupName(src: KanbanSource) {
  return isDatabase(src) ? databaseParts(src).group.id : src.group
}

/**
 * Moves a card to `column` (writing its group field or cell when the column changes), before the card
 * `before` (or last). The board keeps its columns as they are now, the new one included, so a column
 * stays when its last card leaves.
 */
export function moveCard(item: Item, actor: Actor, key: string, column: string, before?: string | null) {
  const data = kanbanData(item)
  const board = resolveKanban(item)
  const { card, column: from } = findCard(board, key)
  const name = column.trim().slice(0, 200)
  const target = board.columns.find((c) => same(c.name, name))?.name ?? name
  if (!same(target, from)) writeCard(findSource(data, card.source), card, { [groupName(findSource(data, card.source))]: target || null }, actor)
  const keys = (board.columns.find((c) => same(c.name, target))?.cards ?? []).map((c) => c.key).filter((k) => k !== key)
  const at = before ? keys.indexOf(before) : -1
  keys.splice(at < 0 ? keys.length : at, 0, key)
  const live = new Set(board.columns.flatMap((c) => c.cards.map((x) => x.key)))
  const order = [...(data.order ?? []).filter((k) => live.has(k) && !keys.includes(k)), ...keys]
  saveKanban(item, { ...data, columns: columnNames(board, target), order })
  return { card: key, column: target }
}

function columnNames(board: Board, add?: string) {
  const names = board.columns.map((c) => c.name).filter(Boolean)
  if (add && !names.some((n) => same(n, add))) names.push(add)
  return names
}

/** A new card in `column`: a record added to the table, or a row added under the sheet's last row. */
export function addCard(item: Item, actor: Actor, input: { source?: string; column: string; title: string; values?: Record<string, unknown> }) {
  const data = kanbanData(item)
  const src = findSource(data, input.source)
  const board = resolveKanban(item)
  const column = board.columns.find((c) => same(c.name, input.column))?.name ?? input.column.trim()
  const title = input.title.trim().slice(0, 500)
  let key: string
  if (isDatabase(src)) {
    requireItem(src.database, actor, 'edit')
    const { item: dbItem, table, group, title: titleField } = databaseParts(src)
    const values = { ...Object.fromEntries(Object.entries(input.values ?? {}).map(([k, v]) => [findField(table, k).id, v])), [titleField.id]: title, ...(column ? { [group.id]: column } : {}) }
    const made = applyOps(dbItem, [{ op: 'add_records', table: table.id, records: [{ values }] }], actor)
    key = `${src.id}:${made.records[0]}`
  } else {
    requireItem(src.sheet, actor, 'edit')
    const { b, g, t, k } = sheetParts(src)
    const row = (b.rows.at(-1)?.row ?? b.row0) + 1
    if (b.end && row > b.end) throw bad(`The range ${src.range} is full (its last row is ${b.end}); widen it to add cards.`)
    const cells: Array<string | number | boolean | null> = b.header.map(() => null)
    for (const [name, v] of Object.entries(input.values ?? {})) cells[needHeader(b, name, 'a field')] = v === undefined || v === '' ? null : (v as string | number | boolean | null)
    if (t >= 0) cells[t] = title
    if (column) cells[g] = column
    const by = actor.agent ? `agent:${actor.user.id}:${actor.agent}` : `user:${actor.user.id}`
    const out = sheets.tool(src.sheet, by, actor.agent ?? actor.user.name, 'write_range', { range: `${quoteTab(b.tab)}!${colLetters(b.col0)}${row}`, values: [cells] })
    if (out.isError) throw bad(`Could not add the row: ${out.result.map((r) => r.text).join(' ')}`)
    key = `${src.id}:${k >= 0 && cells[k] !== null ? String(cells[k]) : `r${row}`}`
  }
  if (column && !data.columns.some((n) => same(n, column))) saveKanban(item, { ...data, columns: columnNames(board, column) })
  return { card: key, column }
}

/** Changes a card's fields: its record's values, or its row's cells. */
export function editCard(item: Item, actor: Actor, key: string, values: Record<string, unknown>) {
  const data = kanbanData(item)
  const { card } = findCard(resolveKanban(item), key)
  if (!Object.keys(values).length) return { card: key }
  writeCard(findSource(data, card.source), card, values, actor)
  return { card: key }
}

/**
 * Deletes cards: their records from the database, or their rows' cells from the sheet (the block's cells
 * under each move up, so no empty row is left between the others). All are found first, and a sheet's rows
 * go from the bottom up, so a card known by its row number is still that row when its turn comes.
 */
export function deleteCards(item: Item, actor: Actor, keys: string[]) {
  const data = kanbanData(item)
  const board = resolveKanban(item)
  const cards = [...new Set(keys)].map((k) => findCard(board, k).card)
  for (const src of data.sources) {
    const mine = cards.filter((c) => c.source === src.id)
    if (!mine.length) continue
    if (isDatabase(src)) {
      requireItem(src.database, actor, 'edit')
      const { item: dbItem, table } = databaseParts(src)
      applyOps(dbItem, [{ op: 'delete_records', table: table.id, ids: mine.map((c) => c.ref) }], actor)
      continue
    }
    requireItem(src.sheet, actor, 'edit')
    const { b } = sheetParts(src)
    const rows = mine.map((c) => Number(c.ref)).sort((x, y) => y - x)
    const span = (row: number) => `${quoteTab(b.tab)}!${colLetters(b.col0)}${row}:${colLetters(b.col0 + b.header.length - 1)}${row}`
    const by = actor.agent ? `agent:${actor.user.id}:${actor.agent}` : `user:${actor.user.id}`
    const out = sheets.tools(src.sheet, by, actor.agent ?? actor.user.name, rows.map((row) => ({ name: 'execute_command', args: { command: 'home.deleteCells', params: { range: span(row), shift: 'up' } } })), `delete ${rows.length} row${rows.length === 1 ? '' : 's'}`)
    const failed = out.find((o) => o.isError)
    if (failed) throw bad(`Could not delete the rows: ${failed.result.map((r) => r.text).join(' ')}`)
  }
  const now = getItem(item.id)!
  const after = kanbanData(now)
  const gone = new Set(cards.map((c) => c.key))
  if (after.order?.some((k) => gone.has(k))) saveKanban(now, { ...after, order: after.order.filter((k) => !gone.has(k)) })
  return { deleted: cards.map((c) => c.key) }
}

/**
 * Renames a column: on the board, and in its tables and sheets — a select's choice (on the field and its
 * records), a text field's value, or the cells of a sheet's column. A column of a person field is a person
 * of the space and keeps their name.
 */
export function renameColumn(item: Item, actor: Actor, from: string, to: string) {
  const data = kanbanData(item)
  const board = resolveKanban(item)
  const col = board.columns.find((c) => c.name && same(c.name, from))
  if (!col) throw bad(`No column "${from}" on this board. Its columns: ${board.columns.map((c) => c.name).filter(Boolean).join(', ')}.`)
  const name = to.trim().slice(0, 200)
  if (!name) throw bad('A column needs a name.')
  if (board.columns.some((c) => c !== col && c.name && same(c.name, name))) throw bad(`There is already a column "${name}": move the cards there instead.`)
  if (name === col.name) return { column: name }
  for (const src of data.sources) {
    const cards = col.cards.filter((c) => c.source === src.id)
    if (isDatabase(src)) {
      let parts: ReturnType<typeof databaseParts>
      try {
        parts = databaseParts(src)
      } catch {
        continue
      }
      const { item: dbItem, table, group } = parts
      if (group.type === 'person') {
        if (cards.length) throw bad(`"${col.name}" is a person of this space (the columns come from ${group.name}, a person field); a person's column keeps their name.`)
        continue
      }
      const choice = group.choices?.find((c) => same(c, col.name))
      if (group.type === 'select' && choice) {
        requireItem(src.database, actor, 'edit')
        applyOps(dbItem, [{ op: 'rename_choice', table: table.id, field: group.id, from: choice, to: name }], actor)
      } else if (cards.length) {
        requireItem(src.database, actor, 'edit')
        applyOps(dbItem, [{ op: 'update_records', table: table.id, records: cards.map((c) => ({ id: c.ref, values: { [group.id]: name } })) }], actor)
      }
    } else if (cards.length) {
      requireItem(src.sheet, actor, 'edit')
      const { b, g } = sheetParts(src)
      writeCells(src.sheet, actor, cards.map((c) => ({ cell: `${quoteTab(b.tab)}!${colLetters(b.col0 + g)}${c.ref}`, value: name })), `rename ${col.name}`)
    }
  }
  const now = kanbanData(getItem(item.id)!)
  saveKanban(getItem(item.id)!, { ...now, columns: columnNames(board).map((n) => (same(n, col.name) ? name : n)) })
  return { column: name }
}

/** The board's columns in a new order, with new empty ones; a column with cards can't be left out. */
export function setColumns(item: Item, columns: string[]) {
  const data = kanbanData(item)
  const board = resolveKanban(item)
  const names: string[] = []
  for (const raw of columns) {
    const n = raw.trim().slice(0, 200)
    if (n && !names.some((x) => same(x, n))) names.push(n)
  }
  if (names.length > MAX_COLUMNS) throw bad(`A board holds up to ${MAX_COLUMNS} columns.`)
  const dropped = board.columns.filter((c) => c.name && c.cards.length && !names.some((n) => same(n, c.name)))
  if (dropped.length) throw bad(`${dropped.map((c) => `"${c.name}" has ${c.cards.length} card${c.cards.length === 1 ? '' : 's'}`).join('; ')}: move them to another column first.`)
  // A select field's choices are its columns too: they keep the board's order.
  for (const src of data.sources.filter(isDatabase)) {
    try {
      const { item: dbItem, table, group } = databaseParts(src)
      if (group.type !== 'select') continue
      const choices = [...names.filter((n) => group.choices?.some((c) => same(c, n))), ...(group.choices ?? []).filter((c) => !names.some((n) => same(n, c)))]
      if (choices.join('\n') !== (group.choices ?? []).join('\n')) applyOps(dbItem, [{ op: 'change_field', table: table.id, field: group.id, changes: { choices } }], null)
    } catch {
      // A connection that is gone has no choices to order.
    }
  }
  saveKanban(item, { ...data, columns: names })
}

// ---- a card's whole record ----

export type CardField = { id: string; name: string; kind: string; text: string; value: string | number | boolean | null; choices?: string[]; editable: boolean }

/** Every field of a card's record or row, with what can be changed from the board. */
export function cardDetails(item: Item, key: string) {
  const data = kanbanData(item)
  const { card, column } = findCard(resolveKanban(item), key)
  const src = findSource(data, card.source)
  if (isDatabase(src)) {
    const { item: dbItem, table, ctx, people } = databaseParts(src)
    const record = recordsOf(table.id).find((r) => r.id === card.ref)
    if (!record) throw bad('Its record is gone.')
    const fields: CardField[] = table.fields.map((f) => {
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
    return { card, column, source: { kind: 'database' as const, item_id: dbItem.id, item_title: dbItem.title, where: table.name }, fields }
  }
  const { item: sheetItem, b } = sheetParts(src)
  const row = b.rows.find((r) => String(r.row) === card.ref)
  if (!row) throw bad('Its row is gone.')
  const fields: CardField[] = b.header.map((h, i) => ({ id: h, name: h, kind: cellKind(row.values[i], row.text[i] ?? ''), text: row.text[i] ?? '', value: row.text[i] ?? null, editable: true }))
  return { card, column, source: { kind: 'sheet' as const, item_id: sheetItem.id, item_title: sheetItem.title, where: `${b.tab}!${colLetters(b.col0)}${row.row}` }, fields }
}

// ---- what a board can connect to ----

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
