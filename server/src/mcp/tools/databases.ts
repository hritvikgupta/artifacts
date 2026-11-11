/** Databases: Airtable-style tables of typed records — make one, read it, query records, change records and fields, see it. */
import { viewerOf } from '../../auth.ts'
import { z } from 'zod'
import { applyOps, asRecord, countRecords, FIELD_TYPES, type Filter, findTable, type Op, queryRecords, tablesOf } from '../../databases/database.ts'
import { createDatabaseItem, itemUrl } from '../../items.ts'
import { renderView } from '../../render/view.ts'
import { sheets } from '../../sheets/engine.ts'
import { getItem, type Item, requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const field = z.object({
  name: z.string().describe('What it holds, short: "Company", "Deal size", "Owner".'),
  type: z
    .enum(FIELD_TYPES)
    .describe('text (one line), long_text (notes), number, checkbox, select (one of its choices), multi_select (any of them), date (YYYY-MM-DD), url, email, phone, file (attachments), person (a member of the space), link (records of another table in this database).'),
  choices: z.array(z.string()).optional().describe('select, multi_select: the choices, in order. A value that is not one is added as a new choice.'),
  format: z.enum(['plain', 'currency', 'percent']).optional().describe('number: how it shows. percent takes 0.25 for 25%.'),
  currency: z.string().optional().describe('number with format currency: its code, default USD.'),
  decimals: z.number().int().min(0).max(6).optional().describe('number: decimal places shown.'),
  link: z.string().optional().describe('link: the table its records point at (name or id).'),
})
const values = z
  .record(z.string(), z.unknown())
  .describe('Values by field name: text and numbers as they are; checkbox true/false; select a choice; multi_select a list; date "YYYY-MM-DD"; person a member\'s name or email; link a list of the linked records\' first-field values (or ids); file a list of {url, name}.')
/** A record: its values, or { values, page } to give it a page too. */
const record = z.union([
  z.object({ values, page: z.string().describe('The record\'s page: notes, a brief, a description — Markdown, shown under its fields.') }).strict(),
  values,
])
const table = z.object({
  name: z.string(),
  fields: z.array(field).max(80).describe('In column order. The first field names each record (a name or title, as text).'),
  records: z.array(record).max(1000).optional(),
})

/** The database as an agent reads it: each table with its fields (ids, types, choices, links) and how many records. */
function overview(item: Item) {
  const tables = tablesOf(item.id)
  return tables.map((t) => ({
    id: t.id,
    name: t.name,
    fields: t.fields.map((f) => ({ id: f.id, name: f.name, type: f.type, ...(f.choices ? { choices: f.choices } : {}), ...(f.format ? { format: f.format } : {}), ...(f.currency ? { currency: f.currency } : {}), ...(f.link ? { link: tables.find((x) => x.id === f.link)?.name ?? f.link } : {}) })),
    records: countRecords(t.id),
  }))
}

export function registerDatabaseTools({ server, actor }: ToolContext) {
  server.registerTool(
    'create_database',
    {
      description:
        'Make a database in a space: Airtable-style tables of records with typed fields (text, numbers, choices, dates, people, attachments, links between tables). People see each table as a grid, add and edit records in it, and open a record\'s fields in a side panel. ' +
        'Give its tables with their fields and records; link fields can point at any table given; a record given as { values, page } also gets its page of notes (Markdown). Read guide topic "databases" first; check it with render_database.',
      inputSchema: {
        space_id: z.string(),
        title: z.string(),
        tables: z.array(table).min(1).max(30),
      },
    },
    run((a: { space_id: string; title: string; tables: Array<{ name: string; fields: Array<z.infer<typeof field>>; records?: Array<Record<string, unknown>> }> }) => {
      requireSpace(a.space_id, actor, 'edit')
      const item = createDatabaseItem(a.space_id, actor, a.title, a.tables)
      return { item_id: item.id, url: itemUrl(PUBLIC_URL, item), tables: overview(item) }
    }),
  )

  server.registerTool(
    'read_database',
    {
      description: 'A database as it is now, people\'s edits included: each table with its id, fields (id, name, type, choices, format, the table a link points at) and how many records. list_records gives the records.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'database')
      return { item_id: item.id, title: item.title, url: itemUrl(PUBLIC_URL, item), tables: overview(item) }
    }),
  )

  server.registerTool(
    'list_records',
    {
      description:
        'Records of one table, each with its id (what update_records, delete_records and comment take) and its values by field name as people read them (a person by name, links by the names of the records); pages: true adds each record\'s page (its notes, Markdown). Filter, search (fields and pages), sort and page through them; total says how many match.',
      inputSchema: {
        item_id: z.string(),
        table: z.string().describe('Its name or id.'),
        filters: z
          .array(z.object({ field: z.string(), op: z.enum(['is', 'is_not', 'contains', 'not_contains', 'gt', 'gte', 'lt', 'lte', 'empty', 'not_empty']), value: z.unknown().optional() }))
          .optional()
          .describe('All must hold. gt/lt compare numbers, and dates as YYYY-MM-DD.'),
        search: z.string().optional().describe('Words in any field.'),
        sort: z.array(z.object({ field: z.string(), desc: z.boolean().optional() })).optional(),
        fields: z.array(z.string()).optional().describe('Only these fields (default all).'),
        pages: z.boolean().optional().describe('Include each record\'s page (Markdown). Without it, has_page says which have one.'),
        limit: z.number().int().min(1).max(500).optional().describe('Default 100.'),
        offset: z.number().int().min(0).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    run((a: { item_id: string; table: string; filters?: Filter[]; search?: string; sort?: Array<{ field: string; desc?: boolean }>; fields?: string[]; limit?: number; offset?: number; pages?: boolean }) => {
      const { item } = requireItem(a.item_id, actor)
      expectKind(item, 'database')
      return queryRecords(item, a.table, a)
    }),
  )

  server.registerTool(
    'add_records',
    {
      description: 'Add records to a table (up to 1000 a call), at the end or after a record. Returns their ids. A select value that is not a choice yet is added as one.',
      inputSchema: {
        item_id: z.string(),
        table: z.string().describe('Its name or id.'),
        records: z.array(record).min(1).max(1000),
        after: z.string().optional().describe('A record id: the new records go after it (default: at the end).'),
      },
    },
    run((a: { item_id: string; table: string; records: Array<Record<string, unknown>>; after?: string }) => {
      const { item } = requireItem(a.item_id, actor, 'edit')
      expectKind(item, 'database')
      const out = applyOps(item, [{ op: 'add_records', table: a.table, records: a.records.map(asRecord), after: a.after }], actor)
      return { ok: true, ids: out.records, url: itemUrl(PUBLIC_URL, item) }
    }),
  )

  server.registerTool(
    'update_records',
    {
      description: 'Change records of a table by id: only the fields given change; null or "" clears one. page replaces the record\'s page (Markdown; "" clears it).',
      inputSchema: {
        item_id: z.string(),
        table: z.string(),
        records: z.array(z.object({ id: z.string(), values: values.optional(), page: z.string().optional().describe('The record\'s whole page, in Markdown.') })).min(1).max(1000),
      },
    },
    run((a: { item_id: string; table: string; records: Array<{ id: string; values?: Record<string, unknown>; page?: string }> }) => {
      const { item } = requireItem(a.item_id, actor, 'edit')
      expectKind(item, 'database')
      applyOps(item, [{ op: 'update_records', table: a.table, records: a.records }], actor)
      return { ok: true, updated: a.records.length }
    }),
  )

  server.registerTool(
    'delete_records',
    {
      description: 'Delete records of a table by id; links to them from other tables are taken off.',
      inputSchema: { item_id: z.string(), table: z.string(), ids: z.array(z.string()).min(1).max(5000) },
    },
    run((a: { item_id: string; table: string; ids: string[] }) => {
      const { item } = requireItem(a.item_id, actor, 'edit')
      expectKind(item, 'database')
      applyOps(item, [{ op: 'delete_records', table: a.table, ids: a.ids }], actor)
      return { ok: true, deleted: a.ids.length }
    }),
  )

  server.registerTool(
    'update_database',
    {
      description:
        'Change a database\'s shape. Any of: title; add_tables (with fields and records); rename_tables; remove_tables (with their records; links into them become text); add_fields; change_fields (by table and field name or id: a new name, type — values are converted through their text, what does not read is cleared — choices, format, link); remove_fields; move_fields (to a 0-based column; 0 makes it the first field, which names records). Applied in that order, all or none.',
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        add_tables: z.array(table).optional(),
        rename_tables: z.array(z.object({ table: z.string(), name: z.string() })).optional(),
        remove_tables: z.array(z.string()).optional(),
        add_fields: z.array(z.object({ table: z.string(), field, at: z.number().int().min(1).optional().describe('0-based column; default last.') })).optional(),
        change_fields: z.array(z.object({ table: z.string(), field: z.string(), changes: field.partial() })).optional(),
        remove_fields: z.array(z.object({ table: z.string(), field: z.string() })).optional(),
        move_fields: z.array(z.object({ table: z.string(), field: z.string(), to: z.number().int().min(0) })).optional(),
      },
    },
    run((a: {
      item_id: string
      title?: string
      add_tables?: Array<{ name: string; fields: Array<z.infer<typeof field>>; records?: Array<Record<string, unknown>> }>
      rename_tables?: Array<{ table: string; name: string }>
      remove_tables?: string[]
      add_fields?: Array<{ table: string; field: z.infer<typeof field>; at?: number }>
      change_fields?: Array<{ table: string; field: string; changes: Partial<z.infer<typeof field>> }>
      remove_fields?: Array<{ table: string; field: string }>
      move_fields?: Array<{ table: string; field: string; to: number }>
    }) => {
      const { item } = requireItem(a.item_id, actor, 'edit')
      expectKind(item, 'database')
      const ops: Op[] = [
        ...(a.add_tables ?? []).map((t): Op => ({ op: 'add_table', name: t.name, fields: t.fields.filter((f) => f.type !== 'link') })),
        ...(a.add_tables ?? []).flatMap((t) => t.fields.flatMap((f, at): Op[] => (f.type === 'link' ? [{ op: 'add_field', table: t.name, field: f, at }] : []))),
        ...(a.add_tables ?? []).filter((t) => t.records?.length).map((t): Op => ({ op: 'add_records', table: t.name, records: t.records!.map(asRecord) })),
        ...(a.rename_tables ?? []).map((r): Op => ({ op: 'rename_table', table: r.table, name: r.name })),
        ...(a.remove_tables ?? []).map((t): Op => ({ op: 'remove_table', table: t })),
        ...(a.add_fields ?? []).map((f): Op => ({ op: 'add_field', table: f.table, field: f.field, at: f.at })),
        ...(a.change_fields ?? []).map((f): Op => ({ op: 'change_field', table: f.table, field: f.field, changes: f.changes })),
        ...(a.remove_fields ?? []).map((f): Op => ({ op: 'remove_field', table: f.table, field: f.field })),
        ...(a.move_fields ?? []).map((f): Op => ({ op: 'move_field', table: f.table, field: f.field, to: f.to })),
      ]
      if (ops.length) applyOps(item, ops, actor)
      if (a.title?.trim()) updateItem(item.id, { title: a.title })
      return { ok: true, url: itemUrl(PUBLIC_URL, item), tables: overview(getItem(item.id)!) }
    }),
  )

  server.registerTool(
    'import_records',
    {
      description:
        'Fill a table from a range of one of the space\'s spreadsheets: the range\'s first row names the fields, each row under it is a record. A header that matches no field adds one (number when every value is a number, else text). Values are read as the sheet shows them; cleaned like add_records.',
      inputSchema: {
        item_id: z.string(),
        table: z.string().describe('The table to fill (name or id).'),
        sheet: z.string().describe('A spreadsheet in this space, by its item id.'),
        range: z.string().describe('"Tab!A1:F200" (no tab = the first): a header row and rows under it.'),
      },
    },
    run((a: { item_id: string; table: string; sheet: string; range: string }) => {
      const { item } = requireItem(a.item_id, actor, 'edit')
      expectKind(item, 'database')
      const src = getItem(a.sheet)
      if (!src || src.space_id !== item.space_id || src.type !== 'sheet') throw new Error(`${a.sheet} is not a spreadsheet in this space.`)
      const read = (formatted: boolean) => {
        const out = sheets.tool(src.id, 'database', 'Artifacts', 'read_range', { range: a.range, formatted })
        const text = out.result.map((r) => r.text).join('\n')
        if (out.isError) throw new Error(`Can't read ${a.range}: ${text}`)
        return (JSON.parse(text) as { values: unknown[][] }).values
      }
      const raw = read(false)
      const shown = read(true) as string[][]
      const header = (shown[0] ?? []).map((h) => String(h ?? '').trim())
      const rows = raw.slice(1).filter((r) => r.some((v) => v !== null && v !== ''))
      const tables = tablesOf(item.id)
      const target = findTable(tables, a.table)
      // Each header's field type: the field's, or for a new field number when every value is one, else text.
      const types = new Map(target.fields.map((f) => [f.name.toLowerCase(), f.type]))
      const ops: Op[] = []
      // A new field's type from what the sheet shows: dates as dates (not their serial numbers), numbers as numbers.
      const shownIn = (c: number) => rows.map((r) => String(shown[raw.indexOf(r)]?.[c] ?? '').trim()).filter(Boolean)
      header.forEach((h, c) => {
        if (!h || types.has(h.toLowerCase())) return
        const texts = shownIn(c)
        const numeric = rows.every((r) => r[c] === null || r[c] === '' || typeof r[c] === 'number')
        const dates = texts.length > 0 && texts.every((t) => /\d/.test(t) && /[-/]|[a-z]{3}/i.test(t) && !/^[-$€£]?[\d,.]+%?$/.test(t) && !Number.isNaN(Date.parse(t)))
        const type = dates ? 'date' : numeric ? 'number' : 'text'
        ops.push({ op: 'add_field', table: target.id, field: { name: h, type } })
        types.set(h.toLowerCase(), type)
      })
      // Numbers go in as numbers; everything else as the sheet shows it (a date as its text, not its serial).
      const records = rows.map((r) => ({ values: Object.fromEntries(header.flatMap((h, c) => (h ? [[h, types.get(h.toLowerCase()) === 'number' ? r[c] : (shown[raw.indexOf(r)]?.[c] ?? r[c])]] : []))) }))
      ops.push({ op: 'add_records', table: target.id, records })
      const out = applyOps(item, ops, actor)
      return { ok: true, added: out.records.length, new_fields: out.fields.length, url: itemUrl(PUBLIC_URL, item) }
    }),
  )

  server.registerTool(
    'render_database',
    {
      description: 'See a database as people do: a screenshot of one table\'s grid (the first by default), with a record\'s side panel open when record is given, and errors the page hit.',
      inputSchema: {
        item_id: z.string(),
        table: z.string().optional().describe('Its name or id; default the first.'),
        record: z.string().optional().describe('A record id: shows its side panel.'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, table, record }: { item_id: string; table?: string; record?: string }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'database')
        const t = table ? findTable(tablesOf(item.id), table) : tablesOf(item.id)[0]
        const r = await renderView(item, viewerOf(actor), { params: { table: t.id, ...(record ? { record } : {}) }, width: 1440, height: 860, max: 1 })
        return withImages({ url: itemUrl(PUBLIC_URL, item), table: t.name, page_errors: r.page_errors }, r.images.map((img) => ({ caption: `${t.name}:`, jpeg: img.jpeg })))
      } catch (err) {
        return failure(err)
      }
    },
  )
}
