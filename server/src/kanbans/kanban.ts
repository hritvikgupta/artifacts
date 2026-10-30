/**
 * Kanban boards: cards in columns, as on Trello, Jira or Linear. A board holds no records of its own: its
 * cards are the records of a database table, the rows of a spreadsheet, or both, read each time it is
 * opened (as a dashboard reads its numbers from its sheets). Each connection names the field — or the
 * sheet's column — whose value is a card's column; moving a card writes that value back to the database or
 * the sheet, so the table, the sheet and the board always agree. The board keeps only how it is laid out:
 * its columns in order (empty ones too) and the cards' order in their columns.
 */
import { HTTPException } from 'hono/http-exception'
import type { Actor } from '../auth.ts'
import { addRow, cellKind, databaseOf, deleteRows, describeLink, isDatabaseLink, type LinkInput, openInput, type RowField, rowDetails, sheetKey, sheetOf, shownValue, writeRow } from '../connections/rows.ts'
import { applyOps, type Field, primaryOf, recordsOf, valueText } from '../databases/database.ts'
import { cellOf, headerAt, needHeader, writeCells, writerOf } from '../sheets/block.ts'
import { getItem, type Item, requireItem, setItemData } from '../spaces.ts'

export { connectable } from '../connections/rows.ts'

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
export type Board = { description?: string; sources: BoardSource[]; columns: BoardColumn[]; problems: string[]; group?: string }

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
const isDatabase = (s: KanbanSource): s is DatabaseSource => isDatabaseLink(s)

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

// ---- connections ----

/** A connection as an agent or the Connect dialog gives it: names or ids, checked against the table or sheet. */
export type SourceInput = LinkInput & { group?: string; title?: string; fields?: string[] }

export function cleanSource(raw: SourceInput, spaceId: string): KanbanSource {
  const group = str(raw.group, 200)
  if (!group) throw bad('A connection needs group: the field (or the sheet\'s column) whose value is a card\'s column — a status, a stage, an owner.')
  const open = openInput(raw, spaceId)
  const shown = (fields: string[] | undefined, pick: (f: string) => string) => (fields ? { fields: [...new Set(fields.map(pick))].slice(0, 8) } : {})
  if (open.kind === 'database') {
    const g = open.field(group)
    if (!GROUP_TYPES.includes(g.type)) throw bad(`A card's column comes from a select, person or text field; ${g.name} is a ${g.type.replace('_', ' ')} field.`)
    return { ...open.link, group: g.id, ...(raw.title ? { title: open.field(raw.title).id } : {}), ...shown(raw.fields, (f) => open.field(f).id) }
  }
  return { ...open.link, group: open.column(group, 'group'), ...(raw.title ? { title: open.column(raw.title, 'title') } : {}), ...shown(raw.fields, (f) => open.column(f, 'fields')) }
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

/** The table, its group, title and shown fields, for a database connection; throws what is gone. */
function databaseParts(src: DatabaseSource) {
  const parts = databaseOf(src)
  const { table } = parts
  const group = table.fields.find((f) => f.id === src.group)
  if (!group) throw bad(`The field its columns come from is gone from ${table.name}.`)
  const title = table.fields.find((f) => f.id === src.title) ?? primaryOf(table)
  const shown = src.fields
    ? src.fields.map((id) => table.fields.find((f) => f.id === id)).filter((f): f is Field => !!f)
    : table.fields.filter((f) => f !== group && f !== title && SHOWN_TYPES.includes(f.type)).slice(0, 3)
  return { ...parts, group, title, shown }
}

function sheetParts(src: SheetSource) {
  const { item, b, k } = sheetOf(src)
  const g = needHeader(b, src.group, 'group')
  const t = src.title ? needHeader(b, src.title, 'title') : b.header.findIndex((_, i) => i !== g && i !== k)
  const shown = src.fields ? src.fields.map((f) => headerAt(b, f)).filter((i) => i >= 0) : b.header.map((_, i) => i).filter((i) => i !== g && i !== t && i !== k).slice(0, 2)
  return { item, b, g, t, k, shown }
}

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
        values: shown.map((f) => shownValue(f, r.values[f.id] ?? null, ctx, people)).filter((v) => v.text),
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
  return { ...describeLink(src), group: src.group, title: src.title ?? '', fields: src.fields ?? [] }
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

/**
 * The board as its public page shows it: the columns and their cards, and nothing of where they come from —
 * no tables, sheets or problems naming them. `group` names the cards' column field for the "No …" column.
 */
export function publicBoard(board: Board): Board {
  const groups = [...new Set(board.sources.filter((s) => !s.error).map((s) => s.group))]
  return { ...(board.description ? { description: board.description } : {}), sources: [], columns: board.columns, problems: [], ...(groups.length === 1 ? { group: groups[0] } : board.group ? { group: board.group } : {}) }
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
  writeRow(src, card.ref, values, actor, `card ${card.title || card.ref}`)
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
  // The card's title and column, in the field or column each comes from.
  const [titleRef, groupRef] = isDatabase(src) ? (({ title: t, group: g }) => [t.id, g.id])(databaseParts(src)) : (({ b, t, g }) => [t >= 0 ? b.header[t] : null, b.header[g]])(sheetParts(src))
  const values = { ...(input.values ?? {}), ...(titleRef ? { [titleRef]: title } : {}), ...(column ? { [groupRef]: column } : {}) }
  const key = addRow(src, values, actor, `card ${title}`)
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
  for (const src of data.sources) deleteRows(src, cards.filter((c) => c.source === src.id).map((c) => c.ref), actor)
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
      writeCells(src.sheet, writerOf(actor), cards.map((c) => ({ cell: cellOf(b, g, Number(c.ref)), value: name })), `rename ${col.name}`)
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

export type CardField = RowField

/** Every field of a card's record or row, with what can be changed from the board. */
export function cardDetails(item: Item, key: string) {
  const data = kanbanData(item)
  const { card, column } = findCard(resolveKanban(item), key)
  return { card, column, ...rowDetails(findSource(data, card.source), card.ref) }
}
