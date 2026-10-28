/**
 * The authoritative copy of every spreadsheet: a GridCraft workbook in this process, the same
 * engine every browser runs (see sheets/grid.ts).
 *
 * A browser runs a person's command at once and sends it here as a step (the command with the tab
 * and selection it ran in). This engine replays it on its copy, gives it the next revision number,
 * and every open tab replays it in that order. Agents' tools run on this copy; their steps travel
 * the same way. Every message carries the content hash after it, so a copy that ended up different
 * (two people changing the same cells at once) notices and reloads this one.
 *
 * Stored as GridCraft's JSON (sheet_books), which a browser loads into an exact copy.
 *
 * Undo for agents is their own: before an agent's change the workbook is kept, and the agent can
 * put it back while nobody has changed the sheet since. GridCraft's undo stack would take back
 * whatever was last done here, a person's typing included.
 */
import { db, now } from '../db.ts'
import { Book, type SheetObject, type Step, type ToolOutcome } from './grid.ts'

/** The item's title, which GridCraft keeps as the workbook's title (sheet_inspect_workbook shows it). */
const titleOf = (itemId: string) => (db.prepare('SELECT title FROM items WHERE id = ?').get(itemId) as { title: string } | undefined)?.title ?? 'Spreadsheet'

export type Cell = string | number | boolean | null
export type SheetMessage =
  | { t: 'init' | 'resync'; book: string; hash: string; rev: number }
  | { t: 'steps'; rev: number; steps: Step[]; hash: string; by: string; author: string; cid?: string }
  | { t: 'reject'; cid?: string; reason: string }

/** An agent's change that can be taken back: the workbook before it, and the revisions around it. */
type Undo = { by: string; what: string; before: number; after: number; book: Uint8Array }

type Unit = {
  book: Book
  rev: number
  log: Array<{ rev: number; by: string }>
  saveTimer: NodeJS.Timeout | null
  undo: Undo[]
  /** After an undo the workbook is the one of this earlier revision, so the change before it can be undone too. */
  sameAs: number | null
}

/** A GridCraft tool to run, on a tab and with a selection for that call. */
export type ToolCall = { name: string; args: unknown; tab?: string; selection?: string }

const LOG_KEEP = 2000
const SAVE_DEBOUNCE = 800
const UNDO_KEEP = 20
/** GridCraft tools that only read: no copy is kept before them. */
const READS = new Set(['read_range', 'get_cell', 'inspect_workbook', 'evaluate_formula', 'list_commands', 'list_functions'])

class SheetEngine {
  private units = new Map<string, Unit>()
  private broadcast: (itemId: string, msg: SheetMessage) => void = () => {}
  private saved: Array<(itemId: string) => void> = []

  onBroadcast(fn: (itemId: string, msg: SheetMessage) => void) {
    this.broadcast = fn
  }

  /** Called after a workbook is written to the database: whatever reads it (dashboards) can look again. */
  onSaved(fn: (itemId: string) => void) {
    this.saved.push(fn)
  }

  // ---- lifecycle ----

  private unit(itemId: string): Unit {
    const loaded = this.units.get(itemId)
    if (loaded) return loaded
    const row = db.prepare('SELECT book, rev FROM sheet_books WHERE item_id = ?').get(itemId) as { book: Buffer; rev: number } | undefined
    if (!row) throw new Error(`No spreadsheet stored for ${itemId}.`)
    const unit: Unit = { book: Book.fromBytes(new Uint8Array(row.book), titleOf(itemId)), rev: row.rev, log: [], saveTimer: null, undo: [], sameAs: null }
    this.units.set(itemId, unit)
    return unit
  }

  /** A new workbook: each tab a name and rows of values (strings starting with "=" are formulas). */
  create(itemId: string, title: string, tabs: Array<{ name: string; rows?: Cell[][] }> = []) {
    const unit: Unit = { book: Book.blank(title), rev: 0, log: [], saveTimer: null, undo: [], sameAs: null }
    this.units.set(itemId, unit)
    const list = tabs.length ? tabs : [{ name: 'Sheet1', rows: [] }]
    list.forEach((tab, i) => {
      if (i === 0) this.run(unit, 'execute_command', { command: 'sheet.rename', params: { sheet: 0, name: tab.name } })
      else this.run(unit, 'execute_command', { command: 'home.insertSheet', params: { name: tab.name, before: i } })
      if (tab.rows?.length) this.run(unit, 'execute_command', { command: 'range.setValues', params: { range: `${quoteTab(tab.name)}!A1`, values: tab.rows } })
    })
    this.saveNow(itemId)
  }

  /** A workbook read from a file someone brought (.xlsx, .xlsm, .xls, .xlsb, .ods, .csv, .tsv). */
  createFromFile(itemId: string, title: string, bytes: Uint8Array, fileName: string) {
    const unit: Unit = { book: Book.fromFile(bytes, fileName, title), rev: 0, log: [], saveTimer: null, undo: [], sameAs: null }
    this.units.set(itemId, unit)
    this.saveNow(itemId)
  }

  /** Runs a GridCraft tool on a unit with nobody watching yet (creation). Throws its error. */
  private run(unit: Unit, name: string, args: unknown) {
    const out = JSON.parse(unit.book.callTool(name, JSON.stringify(args), 'Artifacts')) as ToolOutcome
    if (out.isError) throw new Error(out.result.map((r) => r.text).join(' '))
    return out
  }

  /** What a browser loads: the exact workbook (GridCraft JSON, base64), its hash and revision. */
  /** The content hash of the copy as it is now (no file is made). */
  hash(itemId: string): string {
    return this.unit(itemId).book.hash()
  }

  snapshot(itemId: string): { book: string; hash: string; rev: number } {
    const unit = this.unit(itemId)
    return { book: Buffer.from(unit.book.toJson()).toString('base64'), hash: unit.book.hash(), rev: unit.rev }
  }

  /**
   * Replays a browser's steps. `conflict` when they were made on this revision and still came out
   * different here. Steps made on an older revision (someone else's steps arrived in between) are
   * not a conflict by themselves: two people typing in different cells end up with the same
   * workbook in either order, and the sender's tab compares its copy with this one's hash once its
   * own steps come back, reloading only when they differ.
   */
  applyClient(itemId: string, by: string, author: string, msg: { steps: Step[]; base: number; hash?: string }) {
    const unit = this.unit(itemId)
    const before = unit.rev
    let hash: string
    try {
      hash = unit.book.apply(JSON.stringify(msg.steps), author)
    } catch (err) {
      console.error(`[sheet ${itemId}] steps from ${by} failed:`, (err as Error).message)
      return { ok: false as const }
    }
    unit.rev++
    unit.sameAs = null
    unit.log.push({ rev: unit.rev, by })
    if (unit.log.length > LOG_KEEP) unit.log.splice(0, unit.log.length - LOG_KEEP)
    this.scheduleSave(itemId)
    const conflict = msg.base === before && msg.hash !== undefined && msg.hash !== hash
    return { ok: true as const, rev: unit.rev, hash, conflict }
  }

  /**
   * Runs one of GridCraft's tools for an agent (`by`, signed `author`) on the tab `tab` (default:
   * the first) with `selection` selected. What it changed goes to every open tab as steps.
   */
  tool(itemId: string, by: string, author: string, name: string, args: unknown, at: { tab?: string; selection?: string } = {}): ToolOutcome {
    const command = name === 'execute_command' ? (args as { command?: unknown } | null)?.command : undefined
    return this.tools(itemId, by, author, [{ name, args, ...at }], typeof command === 'string' ? command : name)[0]
  }

  /**
   * Runs GridCraft tools one after another for an agent, stopping after the first that fails;
   * nothing else runs in between. `sheet_undo` takes them back together (`what` names them).
   */
  tools(itemId: string, by: string, author: string, calls: ToolCall[], what: string): ToolOutcome[] {
    const unit = this.unit(itemId)
    const before = unit.rev
    const kept = calls.every((c) => READS.has(c.name)) ? null : unit.book.toJson()
    const outcomes: ToolOutcome[] = []
    for (const c of calls) {
      const out = JSON.parse(unit.book.callTool(c.name, JSON.stringify(c.args ?? {}), author, c.tab ?? null, c.selection ?? null)) as ToolOutcome
      outcomes.push(out)
      if (out.steps.length) {
        unit.rev++
        unit.sameAs = null
        unit.log.push({ rev: unit.rev, by })
        if (unit.log.length > LOG_KEEP) unit.log.splice(0, unit.log.length - LOG_KEEP)
        this.scheduleSave(itemId)
        this.broadcast(itemId, { t: 'steps', rev: unit.rev, steps: out.steps, hash: out.hash, by, author })
      }
      if (out.isError) break
    }
    if (kept && unit.rev > before) {
      unit.undo.push({ by, what, before, after: unit.rev, book: kept })
      if (unit.undo.length > UNDO_KEEP) unit.undo.splice(0, unit.undo.length - UNDO_KEEP)
    }
    return outcomes
  }

  /**
   * Puts back the workbook from before `by`'s latest change, if nobody changed the sheet after it.
   * Every open tab reloads it.
   */
  undo(itemId: string, by: string): { undone: string; rev: number } {
    const unit = this.unit(itemId)
    const i = unit.undo.findLastIndex((e) => e.by === by)
    if (i < 0) throw new Error('Nothing of yours to undo in this sheet (your last 20 changes are kept while the server runs).')
    const last = unit.undo[i]
    if (unit.rev !== last.after && unit.sameAs !== last.after) {
      throw new Error(`The sheet was changed after your last change (${last.what}), so undoing it would take back that work too. Put the cells back yourself with the sheet tools.`)
    }
    const restored = Book.fromBytes(last.book, titleOf(itemId))
    unit.book.free()
    unit.book = restored
    unit.undo.splice(i, 1)
    unit.rev++
    unit.sameAs = last.before
    unit.log.push({ rev: unit.rev, by })
    this.saveNow(itemId)
    this.broadcast(itemId, { t: 'resync', ...this.snapshot(itemId) })
    return { undone: last.what, rev: unit.rev }
  }

  clipped(itemId: string): Array<{ tab: string; cell: string; text: string; need: number; have: number; blocked_by: string | null }> {
    return JSON.parse(this.unit(itemId).book.clipped())
  }

  objects(itemId: string): SheetObject[] {
    return JSON.parse(this.unit(itemId).book.objects())
  }

  tabs(itemId: string): Array<{ name: string; index: number }> {
    return JSON.parse(this.unit(itemId).book.tabs())
  }

  xlsx(itemId: string): Uint8Array {
    return this.unit(itemId).book.toXlsx()
  }

  csv(itemId: string, tab?: string): Uint8Array {
    return this.unit(itemId).book.toCsv(tab ?? null)
  }

  html(itemId: string, tab: string): string {
    return this.unit(itemId).book.toHtml(tab)
  }

  private scheduleSave(itemId: string) {
    const unit = this.units.get(itemId)
    if (!unit) return
    if (unit.saveTimer) clearTimeout(unit.saveTimer)
    unit.saveTimer = setTimeout(() => this.saveNow(itemId), SAVE_DEBOUNCE)
  }

  saveNow(itemId: string) {
    const unit = this.units.get(itemId)
    if (!unit) return
    if (unit.saveTimer) clearTimeout(unit.saveTimer)
    unit.saveTimer = null
    db.prepare(
      `INSERT INTO sheet_books (item_id, book, rev, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(item_id) DO UPDATE SET book = excluded.book, rev = excluded.rev, updated_at = excluded.updated_at`,
    ).run(itemId, Buffer.from(unit.book.toJson()), unit.rev, now())
    db.prepare('UPDATE items SET updated_at = ? WHERE id = ?').run(now(), itemId)
    for (const fn of this.saved) fn(itemId)
  }

  flushAll() {
    for (const id of this.units.keys()) this.saveNow(id)
  }

  drop(itemId: string) {
    const unit = this.units.get(itemId)
    if (unit?.saveTimer) clearTimeout(unit.saveTimer)
    unit?.book.free()
    this.units.delete(itemId)
  }
}

/** A tab name as a formula reference needs it: quoted unless it is a plain identifier. */
export const quoteTab = (name: string) => (/^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`)

export const sheets = new SheetEngine()
