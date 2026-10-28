/**
 * One-time move of spreadsheets stored by the Univer engine (table sheet_state, Univer workbook
 * JSON) to GridCraft (table sheet_books). Each workbook is rebuilt with GridCraft's own commands:
 * values and formulas, cell formatting, column widths and row heights, frozen panes, merges, tab
 * colours, conditional formats and dropdowns. Univer's cell comments move to Folio's comment
 * threads. Every formula result is compared with the one Univer had saved.
 *
 * Usage: npx tsx scripts/migrate-univer-sheets.ts   (backs the database up first; run once)
 */
import path from 'node:path'
import { nanoid } from 'nanoid'
import { DATA_DIR, db, now } from '../src/db.ts'
import { Book, type ToolOutcome } from '../src/sheets/grid.ts'

type Style = {
  bl?: number; it?: number; ul?: { s?: number }; fs?: number; ff?: string; cl?: { rgb?: string }; bg?: { rgb?: string }
  ht?: number; vt?: number; tb?: number; n?: { pattern?: string } | null
  bd?: Partial<Record<'t' | 'b' | 'l' | 'r', { s?: number; cl?: { rgb?: string } } | null>>
}
type UCell = { v?: string | number | boolean | null; f?: string; t?: number; s?: string | Style | null }
type URange = { startRow: number; startColumn: number; endRow: number; endColumn: number }
type USheet = {
  name: string; tabColor?: string; hidden?: number; freeze?: { xSplit: number; ySplit: number }
  mergeData?: URange[]; cellData?: Record<string, Record<string, UCell>>
  rowData?: Record<string, { h?: number; ia?: number; hd?: number }>; columnData?: Record<string, { w?: number; hd?: number }>
}
type UBook = { sheetOrder: string[]; sheets: Record<string, USheet>; styles?: Record<string, Style>; resources?: Array<{ name: string; data: string }> }

const col = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : col(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)))
const a1 = (r: number, c: number) => `${col(c)}${r + 1}`
const q = (tab: string) => (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(tab) ? tab : `'${tab.replace(/'/g, "''")}'`)
const area = (g: URange) => (g.startRow === g.endRow && g.startColumn === g.endColumn ? a1(g.startRow, g.startColumn) : `${a1(g.startRow, g.startColumn)}:${a1(g.endRow, g.endColumn)}`)
const hex = (c?: string) => {
  if (!c) return undefined
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c)
  if (m) return `#${m.slice(1, 4).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}`
  return /^#[0-9a-f]{3}$/i.test(c) ? `#${[...c.slice(1)].map((x) => x + x).join('')}` : c
}
// Univer BorderStyleTypes → GridCraft border styles.
const BORDER: Record<number, string> = { 1: 'thin', 2: 'hair', 3: 'dotted', 4: 'dashed', 7: 'double', 8: 'medium', 9: 'mediumDashed', 13: 'thick' }

function run(book: Book, command: string, params: unknown) {
  const out = JSON.parse(book.callTool('execute_command', JSON.stringify({ command, params }), 'Folio')) as ToolOutcome
  if (out.isError) throw new Error(`${command} ${JSON.stringify(params)}: ${out.result.map((r) => r.text).join(' ')}`)
  return out
}
function read(book: Book, tool: string, args: unknown) {
  const out = JSON.parse(book.callTool(tool, JSON.stringify(args), 'Folio')) as ToolOutcome
  return JSON.parse(out.result.map((r) => r.text).join(''))
}

function convert(id: string, title: string, data: UBook, warnings: string[]) {
  const book = Book.blank(title)
  const res = Object.fromEntries((data.resources ?? []).map((r) => [r.name, r.data ? JSON.parse(r.data) : {}]))
  const styleOf = (s: UCell['s']): Style | undefined => (typeof s === 'string' ? data.styles?.[s] : s ?? undefined)
  data.sheetOrder.forEach((sid, i) => {
    const s = data.sheets[sid]
    if (i === 0) run(book, 'sheet.rename', { sheet: 0, name: s.name })
    else run(book, 'home.insertSheet', { name: s.name, before: i })
  })
  for (const sid of data.sheetOrder) {
    const s = data.sheets[sid]
    const sheet = s.name
    // Commands act on the tab their range names (headless GridCraft has no "current tab" to switch).
    const at = (range: string) => `${q(sheet)}!${range}`
    const cells = Object.entries(s.cellData ?? {}).flatMap(([r, cols]) => Object.entries(cols).map(([c, cell]) => ({ r: Number(r), c: Number(c), cell })))
    // Values and formulas. Text stays text (parse: false), as Univer stored it.
    for (const { r, c, cell } of cells) {
      const value = cell.f ? cell.f : cell.v
      if (value === undefined || value === null || value === '') continue
      run(book, 'range.setValues', { range: at(a1(r, c)), values: [[value]], parse: false })
    }
    // Formatting, one cell at a time.
    for (const { r, c, cell } of cells) {
      const st = styleOf(cell.s)
      if (!st) continue
      const range = at(a1(r, c))
      const f: Record<string, unknown> = {}
      if (st.bl) f.bold = true
      if (st.it) f.italic = true
      if (st.ul?.s) f.underline = true
      if (st.fs) f.fontSize = st.fs
      if (st.ff) f.fontName = st.ff
      if (hex(st.cl?.rgb) && hex(st.cl?.rgb) !== '#000000') f.fontColor = hex(st.cl?.rgb)
      if (st.bg?.rgb && hex(st.bg.rgb) !== '#ffffff') f.fillColor = hex(st.bg.rgb)
      if (st.n?.pattern) f.numberFormat = st.n.pattern
      if (st.ht) f.horizontalAlign = (['', 'left', 'center', 'right', 'justify'] as const)[st.ht]
      if (st.tb === 3) f.wrapText = true
      if (Object.keys(f).length) {
        const out = JSON.parse(book.callTool('format_range', JSON.stringify({ range, ...f }), 'Folio')) as ToolOutcome
        if (out.isError) throw new Error(`format ${sheet}!${range}: ${out.result.map((x) => x.text).join(' ')}`)
      }
      if (st.vt) run(book, (['', 'home.alignTop', 'home.alignMiddle', 'home.alignBottom'] as const)[st.vt], { range })
      for (const [side, edge] of [['t', 'top'], ['b', 'bottom'], ['l', 'left'], ['r', 'right']] as const) {
        const e = st.bd?.[side]
        if (e?.s) run(book, 'home.drawBorder', { range, edge, style: BORDER[e.s] ?? 'thin', color: hex(e.cl?.rgb) ?? '#000000' })
      }
    }
    for (const [c, info] of Object.entries(s.columnData ?? {})) {
      if (info.w) run(book, 'home.columnWidth', { sheet, cols: `${col(Number(c))}:${col(Number(c))}`, width: info.w })
    }
    for (const [r, info] of Object.entries(s.rowData ?? {})) {
      if (info.h && info.ia === 0) run(book, 'home.rowHeight', { sheet, rows: `${Number(r) + 1}:${Number(r) + 1}`, height: info.h })
    }
    for (const g of s.mergeData ?? []) run(book, 'home.mergeCells', { range: at(area(g)) })
    if (s.freeze && (s.freeze.xSplit > 0 || s.freeze.ySplit > 0)) run(book, 'view.freezePanes', { sheet, cell: a1(s.freeze.ySplit, s.freeze.xSplit) })
    if (s.tabColor) run(book, 'sheet.tabColor', { sheet, color: hex(s.tabColor) })
    for (const rule of (res.SHEET_CONDITIONAL_FORMATTING_PLUGIN?.[sid] ?? []) as Array<{ rule: Record<string, unknown> & { style?: Style }; ranges: URange[] }>) {
      const r = rule.rule
      const style = { font: { bold: r.style?.bl ? true : undefined, color: hex(r.style?.cl?.rgb) }, fill: hex(r.style?.bg?.rgb) }
      const target = rule.ranges.map(area).join(' ')
      let gc: Record<string, unknown> | null = null
      if (r.type === 'highlightCell' && r.subType === 'number') gc = Array.isArray(r.value) ? { type: 'cellIs', operator: r.operator, value: r.value[0], value2: r.value[1], style } : { type: 'cellIs', operator: r.operator, value: r.value, style }
      else if (r.type === 'highlightCell' && r.subType === 'text' && r.operator === 'containsText') gc = { type: 'containsText', text: r.value, style }
      else if (r.type === 'highlightCell' && r.subType === 'formula') gc = { type: 'expression', formula: String(r.value).replace(/^=/, ''), style }
      if (!gc) {
        warnings.push(`${title} / ${sheet}: conditional format ${r.type} ${r.subType ?? ''} on ${target} not converted`)
        continue
      }
      for (const range of rule.ranges.map(area)) run(book, 'home.conditionalFormat', { range: at(range), rule: gc })
    }
    for (const v of (res.SHEET_DATA_VALIDATION_PLUGIN?.[sid] ?? []) as Array<{ type: string; ranges: URange[]; formula1?: string; error?: string; errorStyle?: number }>) {
      if (v.type !== 'list' || !v.formula1) {
        warnings.push(`${title} / ${sheet}: validation ${v.type} not converted`)
        continue
      }
      const items = v.formula1.startsWith('[') ? (JSON.parse(v.formula1) as string[]) : v.formula1.split(',')
      for (const range of v.ranges.map(area)) {
        run(book, 'data.validation', { range: at(range), type: 'list', formula1: `"${items.join(',')}"`, dropdown: true, errorStyle: 'stop', errorMessage: v.error })
      }
    }
  }

  // Every formula result against the one Univer saved.
  let compared = 0
  const differ: string[] = []
  for (const sid of data.sheetOrder) {
    const s = data.sheets[sid]
    for (const [r, cols] of Object.entries(s.cellData ?? {})) {
      for (const [c, cell] of Object.entries(cols)) {
        if (!cell.f) continue
        compared++
        const got = read(book, 'get_cell', { cell: `${q(s.name)}!${a1(Number(r), Number(c))}` }) as { value?: unknown }
        const value = got.value && typeof got.value === 'object' && 'error' in got.value ? (got.value as { error: string }).error : got.value
        const ok = typeof cell.v === 'number' ? Math.abs(Number(value) - cell.v) < 1e-9 : String(value) === String(cell.v)
        if (!ok) differ.push(`${s.name}!${a1(Number(r), Number(c))} ${cell.f}: Univer ${JSON.stringify(cell.v)}, GridCraft ${JSON.stringify(got.value)}`)
      }
    }
  }
  return { book, compared, differ, threads: res.SHEET_UNIVER_THREAD_COMMENT_PLUGIN ?? {} }
}

type UComment = { id: string; threadId: string; parentId?: string; ref: string; personId: string; dT: string; resolved?: boolean; text: { dataStream: string } }

function moveComments(item: { id: string; space_id: string }, data: UBook, threads: Record<string, UComment[]>) {
  let moved = 0
  for (const [sid, list] of Object.entries(threads)) {
    const tab = data.sheets[sid]?.name
    if (!tab) continue
    const byThread = new Map<string, UComment[]>()
    for (const c of list) byThread.set(c.threadId, [...(byThread.get(c.threadId) ?? []), c])
    for (const comments of byThread.values()) {
      const root = comments.find((c) => !c.parentId) ?? comments[0]
      const at = (c: UComment) => Date.parse(c.dT.replace(/\//g, '-').replace(' ', 'T')) || now()
      const id = `t_${nanoid(10)}`
      const anchor = { kind: 'cell', tab, sheetId: tab, cell: root.ref }
      db.prepare('INSERT INTO threads (id, space_id, item_id, anchor, quote, resolved, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
        id, item.space_id, item.id, JSON.stringify(anchor), `${tab}!${root.ref}`, root.resolved ? 1 : 0, at(root), at(comments.at(-1)!),
      )
      for (const c of comments) {
        const agent = /^agent:([^:]+):(.+)$/.exec(c.personId)
        db.prepare('INSERT INTO comments (id, thread_id, user_id, agent, body, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
          `c_${nanoid(10)}`, id, agent ? agent[1] : c.personId, agent ? agent[2] : null, c.text.dataStream.replace(/\r\n?/g, '\n').trimEnd(), at(c),
        )
        moved++
      }
    }
  }
  return moved
}

const old = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sheet_state'").get()
if (!old) {
  console.log('No sheet_state table: nothing to move.')
  process.exit(0)
}
const backup = path.join(DATA_DIR, `folio.db.before-gridcraft-${Date.now()}`)
db.exec(`VACUUM INTO '${backup.replace(/'/g, "''")}'`)
console.log('backup:', backup)

const rows = db.prepare('SELECT s.item_id, s.snapshot, s.rev, i.title, i.space_id FROM sheet_state s JOIN items i ON i.id = s.item_id').all() as Array<{ item_id: string; snapshot: string; rev: number; title: string; space_id: string }>
const warnings: string[] = []
let failed = false
for (const row of rows) {
  const data = JSON.parse(row.snapshot) as UBook
  const { book, compared, differ, threads } = convert(row.item_id, row.title, data, warnings)
  console.log(`${row.item_id} "${row.title}": ${data.sheetOrder.length} tabs, ${compared} formulas compared, ${differ.length} differ`)
  for (const d of differ) console.log('   DIFFERS', d)
  if (differ.length) failed = true
  db.transaction(() => {
    db.prepare('INSERT OR REPLACE INTO sheet_books (item_id, book, rev, updated_at) VALUES (?, ?, ?, ?)').run(row.item_id, Buffer.from(book.toJson()), row.rev, now())
    const moved = moveComments({ id: row.item_id, space_id: row.space_id }, data, threads)
    if (moved) console.log(`   ${moved} comments moved to Folio threads`)
  })()
}
for (const w of warnings) console.log('NOT CONVERTED:', w)
if (failed) {
  console.log('Some results differ: sheet_state kept for comparison.')
} else {
  db.exec('DROP TABLE sheet_state')
  console.log('sheet_state removed (the backup above still has it).')
}
