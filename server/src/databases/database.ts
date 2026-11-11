/**
 * Databases: Airtable-style tables in one item — each table has typed fields and records. The web app
 * draws a table with the Dice UI data grid and a record's fields in a side panel; agents use the database
 * tools. Tables (with their fields) and records live in their own SQLite tables (db_tables, db_records),
 * not in the item's data, so a table can hold thousands of records. Every change goes through applyOps,
 * which checks it, saves it in one transaction and tells the space's open tabs.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import type { Actor } from '../auth.ts'
import { db, now } from '../db.ts'
import { emitSpace } from '../events.ts'
import { type Item, listMembers, markItemEdited } from '../spaces.ts'

export const FIELD_TYPES = ['text', 'long_text', 'number', 'checkbox', 'select', 'multi_select', 'date', 'url', 'email', 'phone', 'file', 'person', 'link'] as const
export type FieldType = (typeof FIELD_TYPES)[number]
export type NumberFormat = 'plain' | 'currency' | 'percent'
export type Field = {
  id: string
  name: string
  type: FieldType
  /** select, multi_select: the choices, in order. */
  choices?: string[]
  /** number: how it shows ("currency" in `currency`, "percent" of 0–1), and its decimals. */
  format?: NumberFormat
  currency?: string
  decimals?: number
  /** link: the table in this database whose records it points at. */
  link?: string
  /** The column's width in px, as people set it. */
  width?: number
}
export type Table = { id: string; item_id: string; name: string; position: number; fields: Field[]; created_at: number }
export type FileValue = { id: string; name: string; size: number; type: string; url: string }
export type Value = string | number | boolean | string[] | FileValue[] | null
/** A record: its values by field id, and its page — the notes and text under its fields, in Markdown (as a Notion page). */
export type DbRecord = { id: string; values: Record<string, Value>; page: string | null; created_by: string | null; created_at: number; updated_at: number }

export const MAX_TABLES = 30
export const MAX_FIELDS = 80
export const MAX_RECORDS = 20000
export const MAX_PAGE = 200_000

const bad = (message: string) => new HTTPException(400, { message })
const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)

// ---- reading ----

type TableRow = Omit<Table, 'fields'> & { fields: string }
type RecordRow = Omit<DbRecord, 'values'> & { table_id: string; data: string; position: number }
const toTable = (r: TableRow): Table => ({ ...r, fields: JSON.parse(r.fields) as Field[] })
const toRecord = (r: RecordRow): DbRecord => ({ id: r.id, values: JSON.parse(r.data) as Record<string, Value>, page: r.page ?? null, created_by: r.created_by, created_at: r.created_at, updated_at: r.updated_at })
/** A page as given: Markdown text, or null for none. */
function cleanPage(page: unknown): string | null {
  if (page === null || page === undefined) return null
  if (typeof page !== 'string') throw bad('A page is Markdown text.')
  if (page.length > MAX_PAGE) throw bad(`A page holds up to ${MAX_PAGE.toLocaleString('en-US')} characters.`)
  return page.trim() ? page : null
}

export function tablesOf(itemId: string): Table[] {
  return (db.prepare('SELECT * FROM db_tables WHERE item_id = ? ORDER BY position').all(itemId) as TableRow[]).map(toTable)
}

export function recordsOf(tableId: string): DbRecord[] {
  return (db.prepare('SELECT * FROM db_records WHERE table_id = ? ORDER BY position').all(tableId) as RecordRow[]).map(toRecord)
}

export const countRecords = (tableId: string) => (db.prepare('SELECT COUNT(*) AS n FROM db_records WHERE table_id = ?').get(tableId) as { n: number }).n

/** A table by its id or its name (any case). */
export function findTable(tables: Table[], ref: string): Table {
  const t = tables.find((x) => x.id === ref) ?? tables.find((x) => x.name.toLowerCase() === ref.trim().toLowerCase())
  if (!t) throw bad(`No table "${ref}" in this database. Its tables: ${tables.map((x) => `${x.name} (${x.id})`).join(', ') || 'none'}.`)
  return t
}

/** A field by its id or its name (any case). */
export function findField(table: Table, ref: string): Field {
  const f = table.fields.find((x) => x.id === ref) ?? table.fields.find((x) => x.name.toLowerCase() === ref.trim().toLowerCase())
  if (!f) throw bad(`No field "${ref}" in ${table.name}. Its fields: ${table.fields.map((x) => x.name).join(', ')}.`)
  return f
}

/** What a record is called: its first field, as text. */
export const primaryOf = (table: Table) => table.fields[0]

/** A value as people read it: choices and text as they are, a person by name, links by the names of what they point at. */
export function valueText(field: Field, value: Value, ctx: Pick<Ctx, 'people' | 'labels'>): string {
  if (value === null || value === undefined) return ''
  if (field.type === 'checkbox') return value ? 'Yes' : 'No'
  if (field.type === 'person') return ctx.people().find((p) => p.id === value)?.name ?? String(value)
  if (field.type === 'link') return (value as string[]).map((id) => ctx.labels(field.link!).get(id) ?? id).join(', ')
  if (field.type === 'file') return (value as FileValue[]).map((f) => f.name).join(', ')
  if (Array.isArray(value)) return value.join(', ')
  return String(value)
}

// ---- values ----

/** What cleaning a value needs: the space's people, and each linked table's record labels (loaded when first asked). */
type Ctx = {
  spaceId: string
  people: () => Array<{ id: string; name: string; email: string }>
  /** A table's records by id → their label (first field as text). */
  labels: (tableId: string) => Map<string, string>
  /** Fields whose choices grew while cleaning (saved with the table). */
  grew: Set<Field>
}

export function context(item: Item): Ctx {
  let people: Array<{ id: string; name: string; email: string }> | null = null
  const labels = new Map<string, Map<string, string>>()
  return {
    spaceId: item.space_id,
    people: () => (people ??= listMembers(item.space_id).map((m) => ({ id: m.id, name: m.name, email: m.email }))),
    labels: (tableId) => {
      if (!labels.has(tableId)) {
        const row = db.prepare('SELECT * FROM db_tables WHERE id = ?').get(tableId) as TableRow | undefined
        const table = row ? toTable(row) : null
        const first = table && primaryOf(table)
        labels.set(tableId, new Map(table ? recordsOf(table.id).map((r) => [r.id, first ? valueText(first, r.values[first.id] ?? null, { people: () => [], labels: () => new Map() }) : r.id]) : []))
      }
      return labels.get(tableId)!
    },
    grew: new Set(),
  }
}

const DATE = /^(\d{4})-(\d{2})-(\d{2})/
function toDate(raw: unknown): string {
  const s = String(raw).trim()
  const m = DATE.exec(s)
  if (m) return `${m[1]}-${m[2]}-${m[3]}`
  const t = Date.parse(s)
  if (Number.isNaN(t)) throw new Error(`"${s}" is not a date (give it as YYYY-MM-DD)`)
  return new Date(t).toISOString().slice(0, 10)
}

function choice(field: Field, raw: unknown, ctx: Ctx): string {
  const s = String(raw).trim().slice(0, 200)
  const found = field.choices?.find((c) => c.toLowerCase() === s.toLowerCase())
  if (found) return found
  // A new choice is added to the field, as Airtable does when it reads one.
  if ((field.choices?.length ?? 0) >= 200) throw new Error(`${field.name} has 200 choices; "${s}" is not one of them`)
  field.choices = [...(field.choices ?? []), s]
  ctx.grew.add(field)
  return s
}

/** A value as given, checked and in the field's form; null for empty. Throws what is wrong with it. */
export function cleanValue(field: Field, raw: unknown, ctx: Ctx): Value {
  if (raw === null || raw === undefined || raw === '' || (Array.isArray(raw) && !raw.length)) return null
  switch (field.type) {
    case 'text':
    case 'phone':
    case 'url':
      return String(raw).trim().slice(0, 2000) || null
    case 'long_text':
      return String(raw).slice(0, 100_000)
    case 'email': {
      const s = String(raw).trim()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw new Error(`"${s}" is not an email address`)
      return s.slice(0, 320)
    }
    case 'number': {
      if (typeof raw === 'number') {
        if (!Number.isFinite(raw)) throw new Error(`${raw} is not a number`)
        return raw
      }
      const s = String(raw).trim()
      if (!s) return null
      // A number as people write one: a sign, a currency sign or code ("$", "EUR"), the digits with their
      // separators, a percent. Words are not a number: "not numeric" is refused, never read as 0.
      const m = s.replace(/[,\s_]/g, '').match(/^([+-]?)(?:[$€£¥₹]|[A-Za-z]{3})?([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%?)$/i)
      const n = m ? Number(m[2]) * (m[1] === '-' ? -1 : 1) : NaN
      if (!Number.isFinite(n)) throw new Error(`"${s}" is not a number`)
      return m![3] ? n / 100 : n
    }
    case 'checkbox':
      if (typeof raw === 'boolean') return raw
      if (/^(true|yes|y|1|x|✓|checked)$/i.test(String(raw).trim())) return true
      if (/^(false|no|n|0|unchecked)$/i.test(String(raw).trim())) return false
      throw new Error(`"${String(raw)}" is not yes or no`)
    case 'select':
      return choice(field, Array.isArray(raw) ? raw[0] : raw, ctx)
    case 'multi_select': {
      const list = Array.isArray(raw) ? raw : String(raw).split(',')
      return [...new Set(list.map((x) => String(x).trim()).filter(Boolean).map((x) => choice(field, x, ctx)))]
    }
    case 'date':
      return toDate(raw)
    case 'person': {
      const s = String(raw).trim()
      const people = ctx.people()
      const p = people.find((x) => x.id === s) ?? people.find((x) => x.email.toLowerCase() === s.toLowerCase()) ?? people.find((x) => x.name.toLowerCase() === s.toLowerCase())
      if (!p) throw new Error(`"${s}" is not a member of this space (its people: ${people.map((x) => x.name).join(', ')})`)
      return p.id
    }
    case 'link': {
      const labels = ctx.labels(field.link!)
      const byLabel = new Map([...labels].map(([id, label]) => [label.toLowerCase(), id]))
      const list = Array.isArray(raw) ? raw : String(raw).split(',')
      return [
        ...new Set(
          list.map((x) => String(x).trim()).filter(Boolean).map((x) => {
            const id = labels.has(x) ? x : byLabel.get(x.toLowerCase())
            if (!id) throw new Error(`no record "${x}" in the linked table (give its id, or its first field exactly)`)
            return id
          }),
        ),
      ]
    }
    case 'file': {
      const list = (Array.isArray(raw) ? raw : [raw]) as Array<Record<string, unknown> | string>
      return list.slice(0, 20).map((f) => {
        const o = typeof f === 'string' ? { url: f } : f
        const url = str(o.url, 2000)
        if (!url || !(/^\/api\/uploads\/f_[\w-]+$/.test(url) || /^https?:\/\//.test(url))) throw new Error('a file needs a url: an upload of this space (/api/uploads/…) or an https link')
        return { id: str(o.id, 40) ?? `fl_${nanoid(8)}`, name: str(o.name, 200) ?? decodeURIComponent(url.split('/').pop() || 'file'), size: typeof o.size === 'number' ? o.size : 0, type: str(o.type, 100) ?? '', url }
      })
    }
  }
}

/** The values given (by field id or name), checked; `keep` are the record's values now. */
function cleanValues(table: Table, given: Record<string, unknown>, ctx: Ctx, keep: Record<string, Value> = {}): Record<string, Value> {
  const out: Record<string, Value> = { ...keep }
  for (const [ref, raw] of Object.entries(given ?? {})) {
    const field = findField(table, ref)
    try {
      const v = cleanValue(field, raw, ctx)
      if (v === null) delete out[field.id]
      else out[field.id] = v
    } catch (err) {
      throw bad(`${table.name} › ${field.name}: ${(err as Error).message}.`)
    }
  }
  return out
}

// ---- fields ----

export type FieldInput = { name?: string; type?: FieldType; choices?: string[]; format?: NumberFormat; currency?: string; decimals?: number; link?: string; width?: number }

/** A field as given, checked against its table and database. */
function cleanField(input: FieldInput, table: Table, tables: Table[], base?: Field): Field {
  const name = str(input.name, 100) ?? base?.name
  if (!name) throw bad('Every field needs a name.')
  if (table.fields.some((f) => f.id !== base?.id && f.name.toLowerCase() === name.toLowerCase())) throw bad(`${table.name} already has a field "${name}".`)
  const type = input.type ?? base?.type ?? 'text'
  if (!FIELD_TYPES.includes(type)) throw bad(`Field "${name}" has type "${String(type)}"; use one of ${FIELD_TYPES.join(', ')}.`)
  const field: Field = { id: base?.id ?? `fld_${nanoid(8)}`, name, type }
  if (type === 'select' || type === 'multi_select') {
    const given = input.choices ?? (base?.type === 'select' || base?.type === 'multi_select' ? base.choices : undefined) ?? []
    field.choices = [...new Set(given.map((c) => String(c).trim().slice(0, 200)).filter(Boolean))].slice(0, 200)
  }
  if (type === 'number') {
    const format = input.format ?? base?.format
    if (format && !['plain', 'currency', 'percent'].includes(format)) throw bad(`Field "${name}": format is plain, currency or percent.`)
    if (format && format !== 'plain') field.format = format
    if (format === 'currency') field.currency = (str(input.currency, 3) ?? base?.currency ?? 'USD').toUpperCase()
    const decimals = input.decimals ?? base?.decimals
    if (decimals !== undefined) field.decimals = Math.max(0, Math.min(6, Math.round(decimals)))
  }
  if (type === 'link') {
    const ref = input.link ?? base?.link
    if (!ref) throw bad(`Link field "${name}" needs link: the table its records point at.`)
    field.link = findTable(tables, ref).id
  }
  const width = input.width ?? base?.width
  if (typeof width === 'number') field.width = Math.max(60, Math.min(800, Math.round(width)))
  return field
}

/** A value of one type as the field's new type: through its text, as Airtable converts; what does not read is cleared. */
function convert(from: Field, to: Field, value: Value, ctx: Ctx): Value {
  if (value === null) return null
  if (from.type === to.type && from.link === to.link) return value
  const parts = from.type === 'link' ? (value as string[]).map((id) => ctx.labels(from.link!).get(id) ?? id) : from.type === 'multi_select' ? (value as string[]) : [valueText(from, value, ctx)]
  try {
    return cleanValue(to, to.type === 'multi_select' || to.type === 'link' ? parts : parts.join(', '), ctx)
  } catch {
    return null
  }
}

// ---- changes ----

export type Op =
  | { op: 'add_table'; name: string; fields?: FieldInput[]; records?: Array<Record<string, unknown>> }
  | { op: 'rename_table'; table: string; name: string }
  | { op: 'remove_table'; table: string }
  | { op: 'move_table'; table: string; to: number }
  | { op: 'add_field'; table: string; field: FieldInput; at?: number }
  | { op: 'change_field'; table: string; field: string; changes: FieldInput }
  | { op: 'remove_field'; table: string; field: string }
  | { op: 'move_field'; table: string; field: string; to: number }
  /** A select's (or multi-select's) choice renamed, on the field and on every record that has it. */
  | { op: 'rename_choice'; table: string; field: string; from: string; to: string }
  | { op: 'add_records'; table: string; records: Array<{ id?: string; values: Record<string, unknown>; page?: string | null }>; after?: string | null }
  | { op: 'update_records'; table: string; records: Array<{ id: string; values?: Record<string, unknown>; page?: string | null }> }
  | { op: 'delete_records'; table: string; ids: string[] }

export type OpsResult = { tables: string[]; fields: string[]; records: string[] }

const saveFields = (table: Table) => db.prepare('UPDATE db_tables SET fields = ? WHERE id = ?').run(JSON.stringify(table.fields), table.id)
const saveRecord = (id: string, values: Record<string, Value>) => db.prepare('UPDATE db_records SET data = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(values), now(), id)

function addTable(item: Item, tables: Table[], name: string, fields: FieldInput[] | undefined): Table {
  if (tables.length >= MAX_TABLES) throw bad(`A database holds up to ${MAX_TABLES} tables.`)
  const clean = str(name, 100)
  if (!clean) throw bad('A table needs a name.')
  if (tables.some((t) => t.name.toLowerCase() === clean.toLowerCase())) throw bad(`There is already a table "${clean}".`)
  const table: Table = { id: `tbl_${nanoid(8)}`, item_id: item.id, name: clean, position: Math.max(0, ...tables.map((t) => t.position)) + 1, fields: [], created_at: now() }
  tables.push(table)
  for (const f of fields?.length ? fields : [{ name: 'Name', type: 'text' as const }]) table.fields.push(cleanField(f, table, tables))
  if (table.fields.length > MAX_FIELDS) throw bad(`A table holds up to ${MAX_FIELDS} fields.`)
  db.prepare('INSERT INTO db_tables (id, item_id, name, position, fields, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(table.id, item.id, table.name, table.position, JSON.stringify(table.fields), table.created_at)
  return table
}

function addRecords(table: Table, records: Array<{ id?: string; values: Record<string, unknown>; page?: string | null }>, after: string | null | undefined, ctx: Ctx, actor: Actor | null): string[] {
  const count = countRecords(table.id)
  if (count + records.length > MAX_RECORDS) throw bad(`A table holds up to ${MAX_RECORDS.toLocaleString('en-US')} records; ${table.name} has ${count.toLocaleString('en-US')}.`)
  // New records go after `after` (between it and the next one), or at the end.
  const positions = db.prepare('SELECT id, position FROM db_records WHERE table_id = ? ORDER BY position').all(table.id) as Array<{ id: string; position: number }>
  const at = after ? positions.findIndex((p) => p.id === after) : -1
  if (after && at === -1) throw bad(`No record ${after} in ${table.name}.`)
  const start = at === -1 ? (positions.at(-1)?.position ?? 0) : positions[at].position
  const end = at === -1 ? start + records.length + 1 : (positions[at + 1]?.position ?? start + records.length + 1)
  const step = (end - start) / (records.length + 1)
  const t = now()
  const insert = db.prepare('INSERT INTO db_records (id, table_id, position, data, page, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  return records.map((r, i) => {
    const id = str(r.id, 40) && /^rec_[\w-]+$/.test(r.id!) ? r.id! : `rec_${nanoid(10)}`
    insert.run(id, table.id, start + step * (i + 1), JSON.stringify(cleanValues(table, r.values ?? {}, ctx)), cleanPage(r.page), actor?.user.id ?? null, t, t)
    return id
  })
}

/** Applies the changes in order, all or none, then tells the space's open tabs. */
export function applyOps(item: Item, ops: Op[], actor: Actor | null): OpsResult {
  const result: OpsResult = { tables: [], fields: [], records: [] }
  db.transaction(() => {
    const tables = tablesOf(item.id)
    const ctx = context(item)
    for (const o of ops) {
      if (o.op === 'add_table') {
        const table = addTable(item, tables, o.name, o.fields)
        result.tables.push(table.id)
        if (o.records?.length) result.records.push(...addRecords(table, o.records.map(asRecord), null, ctx, actor))
        continue
      }
      const table = findTable(tables, o.table)
      if (o.op === 'rename_table') {
        const name = str(o.name, 100)
        if (!name) throw bad('A table needs a name.')
        if (tables.some((t) => t !== table && t.name.toLowerCase() === name.toLowerCase())) throw bad(`There is already a table "${name}".`)
        table.name = name
        db.prepare('UPDATE db_tables SET name = ? WHERE id = ?').run(name, table.id)
      } else if (o.op === 'remove_table') {
        if (tables.length === 1) throw bad('A database keeps at least one table.')
        // Links into it become text: the names of what they pointed at.
        for (const other of tables.filter((t) => t !== table)) {
          for (const f of other.fields.filter((x) => x.type === 'link' && x.link === table.id)) {
            const text: Field = { id: f.id, name: f.name, type: 'text', ...(f.width ? { width: f.width } : {}) }
            for (const r of recordsOf(other.id)) if (r.id && r.values[f.id] != null) saveRecord(r.id, { ...r.values, [f.id]: convert(f, text, r.values[f.id], ctx) })
            Object.assign(f, text)
            delete f.link
            saveFields(other)
          }
        }
        db.prepare('DELETE FROM db_tables WHERE id = ?').run(table.id)
        tables.splice(tables.indexOf(table), 1)
      } else if (o.op === 'move_table') {
        const rest = tables.filter((t) => t !== table)
        rest.splice(Math.max(0, Math.min(rest.length, o.to)), 0, table)
        rest.forEach((t, i) => db.prepare('UPDATE db_tables SET position = ? WHERE id = ?').run((t.position = i + 1), t.id))
        tables.splice(0, tables.length, ...rest)
      } else if (o.op === 'add_field') {
        if (table.fields.length >= MAX_FIELDS) throw bad(`A table holds up to ${MAX_FIELDS} fields.`)
        const field = cleanField(o.field, table, tables)
        table.fields.splice(o.at === undefined ? table.fields.length : Math.max(1, Math.min(table.fields.length, o.at)), 0, field)
        saveFields(table)
        result.fields.push(field.id)
      } else if (o.op === 'change_field') {
        const old = findField(table, o.field)
        const next = cleanField(o.changes, table, tables, old)
        if (old.type !== next.type || old.link !== next.link) for (const r of recordsOf(table.id)) if (r.values[old.id] != null) saveRecord(r.id, { ...r.values, [old.id]: convert(old, next, r.values[old.id], ctx) })
        // Choices taken away are taken off the records that had them.
        else if (next.choices && old.choices?.some((c) => !next.choices!.includes(c))) {
          for (const r of recordsOf(table.id)) {
            const v = r.values[old.id]
            const kept = Array.isArray(v) ? (v as string[]).filter((c) => next.choices!.includes(c)) : typeof v === 'string' && !next.choices.includes(v) ? null : v
            if (JSON.stringify(kept) !== JSON.stringify(v)) saveRecord(r.id, { ...r.values, [old.id]: Array.isArray(kept) && !kept.length ? null : kept })
          }
        }
        table.fields[table.fields.indexOf(old)] = next
        saveFields(table)
      } else if (o.op === 'remove_field') {
        const field = findField(table, o.field)
        if (table.fields.length === 1) throw bad(`${table.name} keeps at least one field.`)
        table.fields = table.fields.filter((f) => f !== field)
        saveFields(table)
        for (const r of recordsOf(table.id)) {
          if (!(field.id in r.values)) continue
          const { [field.id]: _gone, ...rest } = r.values
          saveRecord(r.id, rest)
        }
      } else if (o.op === 'move_field') {
        const field = findField(table, o.field)
        const rest = table.fields.filter((f) => f !== field)
        rest.splice(Math.max(0, Math.min(rest.length, o.to)), 0, field)
        table.fields = rest
        saveFields(table)
      } else if (o.op === 'rename_choice') {
        const field = findField(table, o.field)
        if (field.type !== 'select' && field.type !== 'multi_select') throw bad(`${field.name} has no choices to rename.`)
        const to = str(o.to, 200)
        if (!to) throw bad('A choice needs a name.')
        const at = field.choices?.indexOf(o.from) ?? -1
        if (at < 0) throw bad(`${field.name} has no choice "${o.from}".`)
        if (field.choices!.some((c, i) => i !== at && c.toLowerCase() === to.toLowerCase())) throw bad(`${field.name} already has a choice "${to}".`)
        field.choices![at] = to
        saveFields(table)
        for (const r of recordsOf(table.id)) {
          const v = r.values[field.id]
          const next = Array.isArray(v) ? (v as string[]).map((c) => (c === o.from ? to : c)) : v === o.from ? to : v
          if (JSON.stringify(next) !== JSON.stringify(v)) saveRecord(r.id, { ...r.values, [field.id]: next as Value })
        }
      } else if (o.op === 'add_records') {
        result.records.push(...addRecords(table, o.records, o.after, ctx, actor))
      } else if (o.op === 'update_records') {
        const get = db.prepare('SELECT * FROM db_records WHERE id = ? AND table_id = ?')
        for (const r of o.records) {
          const row = get.get(r.id, table.id) as RecordRow | undefined
          if (!row) throw bad(`No record ${r.id} in ${table.name}.`)
          if (r.values && Object.keys(r.values).length) saveRecord(r.id, cleanValues(table, r.values, ctx, toRecord(row).values))
          if (r.page !== undefined) db.prepare('UPDATE db_records SET page = ?, updated_at = ? WHERE id = ?').run(cleanPage(r.page), now(), r.id)
          result.records.push(r.id)
        }
      } else if (o.op === 'delete_records') {
        const del = db.prepare('DELETE FROM db_records WHERE id = ? AND table_id = ?')
        for (const id of o.ids) del.run(id, table.id)
        // Links to them are taken off the records that had them.
        for (const other of tables) {
          for (const f of other.fields.filter((x) => x.type === 'link' && x.link === table.id)) {
            for (const r of recordsOf(other.id)) {
              const v = r.values[f.id] as string[] | undefined
              if (v?.some((id) => o.ids.includes(id))) {
                const kept = v.filter((id) => !o.ids.includes(id))
                saveRecord(r.id, kept.length ? { ...r.values, [f.id]: kept } : Object.fromEntries(Object.entries(r.values).filter(([k]) => k !== f.id)))
              }
            }
          }
        }
      }
    }
    for (const field of ctx.grew) {
      const owner = tables.find((t) => t.fields.some((f) => f.id === field.id))
      if (owner) saveFields(owner)
    }
  })()
  markItemEdited(item.id)
  // An agent's change names the records it wrote, so open pages show them being built.
  emitSpace(item.space_id, actor?.agent ? { type: 'database', itemId: item.id, agent: actor.agent, records: [...new Set(result.records)] } : { type: 'database', itemId: item.id })
  return result
}

/** A new database: the tables given, or one table to fill (Name, Notes, Status and three empty records). */
/** A record as an agent gives it: its values by field name, or { values, page }. */
export function asRecord(r: Record<string, unknown>): { values: Record<string, unknown>; page?: string | null } {
  const keys = Object.keys(r)
  if (keys.includes('values') && keys.every((k) => k === 'values' || k === 'page') && r.values && typeof r.values === 'object') return { values: r.values as Record<string, unknown>, page: r.page as string | undefined }
  return { values: r }
}

export function seedTables(item: Item, tables: Array<{ name: string; fields?: FieldInput[]; records?: Array<Record<string, unknown>> }> | undefined, actor: Actor) {
  const given = tables?.length
    ? tables
    : [{ name: 'Table 1', fields: [{ name: 'Name', type: 'text' as const }, { name: 'Notes', type: 'long_text' as const }, { name: 'Status', type: 'select' as const, choices: ['To do', 'In progress', 'Done'] }], records: [{}, {}, {}] }]
  // Tables first, then their records: a link field can point at a table given after it.
  const ops: Op[] = given.map((t) => ({ op: 'add_table', name: t.name, fields: (t.fields ?? []).filter((f) => f.type !== 'link') }))
  // Link fields go in after every table exists, each at the column it was given in.
  for (const t of given) (t.fields ?? []).forEach((f, at) => f.type === 'link' && ops.push({ op: 'add_field', table: t.name, field: f, at }))
  for (const t of given) if (t.records?.length) ops.push({ op: 'add_records', table: t.name, records: t.records.map(asRecord) })
  return applyOps(item, ops, actor)
}

// ---- views ----

/** The tables with their fields and counts, and the space's people (for person fields). */
export function databaseView(item: Item) {
  return {
    tables: tablesOf(item.id).map((t) => ({ id: t.id, name: t.name, fields: t.fields, count: countRecords(t.id) })),
    people: listMembers(item.space_id).map((m) => ({ id: m.id, name: m.name, color: m.color })),
  }
}

/** A table's records, and the labels of the records its link fields point at. */
export function recordsView(item: Item, tableRef: string) {
  const tables = tablesOf(item.id)
  const table = findTable(tables, tableRef)
  const ctx = context(item)
  const links = Object.fromEntries([...new Set(table.fields.filter((f) => f.type === 'link').map((f) => f.link!))].map((id) => [id, [...ctx.labels(id)].map(([rid, label]) => ({ id: rid, label }))]))
  // Pages are read one at a time (recordPage): a table of long pages would be heavy to send whole.
  return { table: table.id, records: recordsOf(table.id).map((r) => ({ ...r, page: null, has_page: !!r.page })), links }
}

/** One record's page (Markdown), or null. */
export function recordPage(item: Item, recordId: string) {
  return { id: recordId, page: findRecord(item, recordId).record.page }
}

export type Filter = { field: string; op: 'is' | 'is_not' | 'contains' | 'not_contains' | 'gt' | 'gte' | 'lt' | 'lte' | 'empty' | 'not_empty'; value?: unknown }

/** Whether a value passes a filter: `text` is the value as people read it (valueText). */
export function passesFilter(flt: Filter, f: Field, v: Value, text: string): boolean {
  const want = flt.value === undefined || flt.value === null ? '' : String(flt.value).toLowerCase()
  const t = text.toLowerCase()
  const n = typeof v === 'number' ? v : Number(t)
  switch (flt.op) {
    case 'is': return f.type === 'checkbox' ? !!v === /^(true|yes|1)$/.test(want) : t === want
    case 'is_not': return f.type === 'checkbox' ? !!v !== /^(true|yes|1)$/.test(want) : t !== want
    case 'contains': return t.includes(want)
    case 'not_contains': return !t.includes(want)
    case 'gt': return f.type === 'date' ? t > want : n > Number(want)
    case 'gte': return f.type === 'date' ? t >= want : n >= Number(want)
    case 'lt': return f.type === 'date' ? t < want : n < Number(want)
    case 'lte': return f.type === 'date' ? t <= want : n <= Number(want)
    case 'empty': return v === null
    case 'not_empty': return v !== null
    default: throw bad(`Filter op "${String(flt.op)}"; use is, is_not, contains, not_contains, gt, gte, lt, lte, empty, not_empty.`)
  }
}

/** Records for an agent: values by field name as people read them, filtered, searched, sorted and paged. */
export function queryRecords(item: Item, tableRef: string, q: { filters?: Filter[]; search?: string; sort?: Array<{ field: string; desc?: boolean }>; limit?: number; offset?: number; fields?: string[]; pages?: boolean }) {
  const tables = tablesOf(item.id)
  const table = findTable(tables, tableRef)
  const ctx = context(item)
  const shown = q.fields?.length ? q.fields.map((f) => findField(table, f)) : table.fields
  const text = (r: DbRecord, f: Field) => valueText(f, r.values[f.id] ?? null, ctx)
  let rows = recordsOf(table.id)
  for (const flt of q.filters ?? []) {
    const f = findField(table, flt.field)
    rows = rows.filter((r) => passesFilter(flt, f, r.values[f.id] ?? null, text(r, f)))
  }
  if (q.search?.trim()) {
    const s = q.search.trim().toLowerCase()
    rows = rows.filter((r) => table.fields.some((f) => text(r, f).toLowerCase().includes(s)) || !!r.page?.toLowerCase().includes(s))
  }
  for (const srt of [...(q.sort ?? [])].reverse()) {
    const f = findField(table, srt.field)
    rows = [...rows].sort((a, b) => {
      const x = a.values[f.id] ?? null
      const y = b.values[f.id] ?? null
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : text(a, f).localeCompare(text(b, f), 'en', { numeric: true })
      return srt.desc ? -c : c
    })
  }
  const offset = Math.max(0, q.offset ?? 0)
  const limit = Math.max(1, Math.min(500, q.limit ?? 100))
  return {
    table: { id: table.id, name: table.name },
    total: rows.length,
    offset,
    records: rows.slice(offset, offset + limit).map((r) => ({
      id: r.id,
      ...Object.fromEntries(shown.map((f) => [f.name, f.type === 'number' || f.type === 'checkbox' ? (r.values[f.id] ?? null) : text(r, f) || null])),
      ...(q.pages ? { page: r.page } : r.page ? { has_page: true } : {}),
    })),
    ...(offset + limit < rows.length ? { next_offset: offset + limit } : {}),
  }
}

/** A record by id in a database (for comments): its table and label. */
export function findRecord(item: Item, id: string): { table: Table; record: DbRecord; label: string } {
  const row = db.prepare('SELECT r.* FROM db_records r JOIN db_tables t ON t.id = r.table_id WHERE r.id = ? AND t.item_id = ?').get(id, item.id) as RecordRow | undefined
  if (!row) throw bad(`No record ${id} in this database.`)
  const table = toTable(db.prepare('SELECT * FROM db_tables WHERE id = ?').get(row.table_id) as TableRow)
  const record = toRecord(row)
  const first = primaryOf(table)
  return { table, record, label: (first && valueText(first, record.values[first.id] ?? null, context(item))) || 'Untitled record' }
}

// ---- published version and copies ----

export type Snapshot = {
  tables: Array<{ id: string; name: string; fields: Field[]; records: DbRecord[] }>
  people: Array<{ id: string; name: string; color: string }>
}

/** The whole database as it is now: what its public page shows and a copy is made from. */
export function snapshot(item: Item): Snapshot {
  return {
    tables: tablesOf(item.id).map((t) => ({ id: t.id, name: t.name, fields: t.fields, records: recordsOf(t.id) })),
    people: listMembers(item.space_id).map((m) => ({ id: m.id, name: m.name, color: m.color })),
  }
}

/**
 * A copy's tables and records from a snapshot: new ids for tables and records, links pointed at the new
 * records. People fields are cleared: the copy's space has its own people.
 */
export function restoreSnapshot(item: Item, snap: Snapshot) {
  const tableIds = new Map(snap.tables.map((t) => [t.id, `tbl_${nanoid(8)}`]))
  const recordIds = new Map<string, string>(snap.tables.flatMap((t) => t.records.map((r): [string, string] => [r.id, `rec_${nanoid(10)}`])))
  const t0 = now()
  db.transaction(() => {
    snap.tables.forEach((t, i) => {
      const fields = t.fields.map((f) => (f.type === 'link' ? { ...f, link: tableIds.get(f.link!) } : f))
      db.prepare('INSERT INTO db_tables (id, item_id, name, position, fields, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(tableIds.get(t.id), item.id, t.name, i + 1, JSON.stringify(fields), t0)
      const insert = db.prepare('INSERT INTO db_records (id, table_id, position, data, page, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)')
      t.records.forEach((r, j) => {
        const values: Record<string, Value> = {}
        for (const f of fields) {
          const v = r.values[f.id]
          if (v == null || f.type === 'person') continue
          values[f.id] = f.type === 'link' ? (v as string[]).map((id) => recordIds.get(id)).filter((id): id is string => !!id) : v
        }
        insert.run(recordIds.get(r.id), tableIds.get(t.id), j + 1, JSON.stringify(values), r.page ?? null, t0, t0)
      })
    })
  })()
}
