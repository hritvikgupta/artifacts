/**
 * The authoritative copy of every slide deck: a DeckCraft presentation in this process, the same
 * engine every browser runs (see slides/craft.ts).
 *
 * A browser runs a person's command at once and sends it here as steps (the commands DeckCraft
 * journaled, the first with the selection it started from). This engine replays them on its copy,
 * gives them the next revision number, and every open tab replays them in that order. Agents' tools
 * run on this copy; their steps travel the same way. Every message carries the content hash after
 * it, so a copy that ended up different (two people changing the same text at once) notices and
 * reloads this one.
 *
 * Stored as DeckCraft's own file (deck_books), which a browser loads into an exact copy. Decks made
 * before DeckCraft (Slidev markdown) are converted the first time they are opened.
 *
 * Undo for agents is their own: before an agent's change the deck is kept, and the agent can put it
 * back while nobody has changed the deck since.
 */
import { db, now } from '../db.ts'
import { Deck, type SlideCheck, type SlideInfo, type Step, type ToolOutcome } from './craft.ts'
import { legacyDeck } from './migrate.ts'

export type DeckMessage =
  | { t: 'init' | 'resync'; deck: string; hash: string; rev: number }
  | { t: 'steps'; rev: number; steps: Step[]; hash: string; by: string; author: string; cid?: string }
  | { t: 'reject'; cid?: string; reason: string }

type Undo = { by: string; what: string; before: number; after: number; deck: Uint8Array }

type Unit = {
  deck: Deck
  rev: number
  log: Array<{ rev: number; by: string }>
  saveTimer: NodeJS.Timeout | null
  undo: Undo[]
  /** After an undo the deck is the one of this earlier revision, so the change before it can be undone too. */
  sameAs: number | null
}

const LOG_KEEP = 2000
const SAVE_DEBOUNCE = 800
const UNDO_KEEP = 20
/** DeckCraft tools that only read: no copy is kept before them. */
const READS = new Set(['inspect_document', 'inspect_slide', 'list_commands', 'render_slide'])

class DeckEngine {
  private units = new Map<string, Unit>()
  private broadcast: (itemId: string, msg: DeckMessage) => void = () => {}

  onBroadcast(fn: (itemId: string, msg: DeckMessage) => void) {
    this.broadcast = fn
  }

  // ---- lifecycle ----

  private unit(itemId: string): Unit {
    const loaded = this.units.get(itemId)
    if (loaded) return loaded
    const row = db.prepare('SELECT deck, rev FROM deck_books WHERE item_id = ?').get(itemId) as { deck: Buffer; rev: number } | undefined
    if (row) {
      const unit = this.fresh(Deck.fromBytes(new Uint8Array(row.deck), 'deck.deckcraft', itemId), row.rev)
      this.units.set(itemId, unit)
      this.attachSlideIds(itemId, unit.deck)
      return unit
    }
    // A deck from before DeckCraft: built once from its Slidev markdown, then stored as DeckCraft's.
    const old = legacyDeck(itemId)
    if (!old) throw new Error(`No slide deck stored for ${itemId}.`)
    const unit = this.fresh(old, 0)
    this.units.set(itemId, unit)
    this.saveNow(itemId)
    this.attachSlideIds(itemId, unit.deck)
    return unit
  }

  /**
   * Comments made on a slide before DeckCraft name it by number only; they get its id (what the page
   * outlines and goes to, and what moving slides doesn't change) the first time the deck loads.
   */
  private attachSlideIds(itemId: string, deck: Deck) {
    const rows = db.prepare(`SELECT id, anchor FROM threads WHERE item_id = ? AND json_extract(anchor, '$.kind') = 'slide' AND json_extract(anchor, '$.slideId') IS NULL`).all(itemId) as Array<{ id: string; anchor: string }>
    if (!rows.length) return
    const slides = JSON.parse(deck.slides()) as Array<{ id: number }>
    for (const r of rows) {
      const a = JSON.parse(r.anchor) as { slide: number }
      const slide = slides[a.slide - 1]
      if (slide) db.prepare('UPDATE threads SET anchor = ? WHERE id = ?').run(JSON.stringify({ ...a, slideId: slide.id }), r.id)
    }
  }

  private fresh(deck: Deck, rev: number): Unit {
    return { deck, rev, log: [], saveTimer: null, undo: [], sameAs: null }
  }

  /** A new deck: a title slide, or the slides of a file (DeckCraft's own, .pptx, or an outline in .md / .txt). */
  create(itemId: string, title: string, file?: { bytes: Uint8Array; name: string }) {
    const deck = file ? Deck.fromBytes(file.bytes, file.name, title) : Deck.blank(title)
    this.units.set(itemId, this.fresh(deck, 0))
    this.saveNow(itemId)
  }

  /** What a browser loads: the exact deck (DeckCraft's file, base64), its hash and revision. */
  /** The content hash of the copy as it is now (no file is made). */
  hash(itemId: string): string {
    return this.unit(itemId).deck.hash()
  }

  snapshot(itemId: string): { deck: string; hash: string; rev: number } {
    const unit = this.unit(itemId)
    return { deck: Buffer.from(unit.deck.save('deckcraft')).toString('base64'), hash: unit.deck.hash(), rev: unit.rev }
  }

  /**
   * Replays a browser's steps. `conflict` when they were made on this revision and still came out
   * different here. Steps made on an older revision (someone else's steps arrived in between) are
   * not a conflict by themselves: two people typing in different text boxes end up with the same
   * deck in either order, and the sender's tab compares its copy with this one's hash once its own
   * steps come back, reloading only when they differ.
   */
  applyClient(itemId: string, by: string, author: string, msg: { steps: Step[]; base: number; hash?: string }) {
    const unit = this.unit(itemId)
    const before = unit.rev
    let hash: string
    try {
      hash = unit.deck.apply(JSON.stringify(msg.steps), author)
    } catch (err) {
      console.error(`[deck ${itemId}] steps from ${by} failed:`, (err as Error).message)
      return { ok: false as const }
    }
    this.bump(itemId, unit, by)
    const conflict = msg.base === before && msg.hash !== undefined && msg.hash !== hash
    return { ok: true as const, rev: unit.rev, hash, conflict }
  }

  private bump(itemId: string, unit: Unit, by: string) {
    unit.rev++
    unit.sameAs = null
    unit.log.push({ rev: unit.rev, by })
    if (unit.log.length > LOG_KEEP) unit.log.splice(0, unit.log.length - LOG_KEEP)
    this.scheduleSave(itemId)
  }

  /**
   * Runs DeckCraft tools one after another for an agent (`by`, signed `author`), stopping after the
   * first that fails; nothing else runs in between. What they change goes to every open tab as
   * steps. `undo` takes them back together (`what` names them).
   */
  tools(itemId: string, by: string, author: string, calls: Array<{ name: string; args: unknown }>, what: string): ToolOutcome[] {
    const unit = this.unit(itemId)
    const before = unit.rev
    const kept = calls.every((c) => READS.has(c.name)) ? null : unit.deck.save('deckcraft')
    const outcomes: ToolOutcome[] = []
    for (const c of calls) {
      const out = JSON.parse(unit.deck.callTool(c.name, JSON.stringify(c.args ?? {}), author)) as ToolOutcome
      outcomes.push(out)
      if (out.steps.length) {
        this.bump(itemId, unit, by)
        this.broadcast(itemId, { t: 'steps', rev: unit.rev, steps: out.steps, hash: out.hash, by, author })
      }
      if (out.isError) break
    }
    if (kept && unit.rev > before) {
      unit.undo.push({ by, what, before, after: unit.rev, deck: kept })
      if (unit.undo.length > UNDO_KEEP) unit.undo.splice(0, unit.undo.length - UNDO_KEEP)
    }
    return outcomes
  }

  tool(itemId: string, by: string, author: string, name: string, args: unknown): ToolOutcome {
    const command = name === 'run_command' ? (args as { command?: unknown } | null)?.command : undefined
    return this.tools(itemId, by, author, [{ name, args }], typeof command === 'string' ? command : name)[0]
  }

  /** Puts back the deck from before `by`'s latest change, if nobody changed the deck after it. Every open tab reloads it. */
  undo(itemId: string, by: string): { undone: string; rev: number } {
    const unit = this.unit(itemId)
    const i = unit.undo.findLastIndex((e) => e.by === by)
    if (i < 0) throw new Error('Nothing of yours to undo in this deck (your last 20 changes are kept while the server runs).')
    const last = unit.undo[i]
    if (unit.rev !== last.after && unit.sameAs !== last.after) {
      throw new Error(`The deck was changed after your last change (${last.what}), so undoing it would take back that work too. Change the slides back yourself.`)
    }
    const restored = Deck.fromBytes(last.deck, 'deck.deckcraft', itemId)
    unit.deck.free()
    unit.deck = restored
    unit.undo.splice(i, 1)
    unit.rev++
    unit.sameAs = last.before
    unit.log.push({ rev: unit.rev, by })
    this.saveNow(itemId)
    this.broadcast(itemId, { t: 'resync', ...this.snapshot(itemId) })
    return { undone: last.what, rev: unit.rev }
  }

  slides(itemId: string): SlideInfo[] {
    return JSON.parse(this.unit(itemId).deck.slides())
  }

  checks(itemId: string): SlideCheck[] {
    return JSON.parse(this.unit(itemId).deck.checks())
  }

  /** A command that only reads (slide.inspect, document.inspect…), with its answer. */
  query(itemId: string, command: string, params: unknown = {}): unknown {
    return JSON.parse(this.unit(itemId).deck.query(command, JSON.stringify(params)))
  }

  /** Where `quote` is on slide `index` (0-based): in shape `shape`, or the first shape that has it. */
  findText(itemId: string, index: number, shape: number | undefined, quote: string): { shape: number; from: [number, number]; to: [number, number]; quote: string } | null {
    const found = this.unit(itemId).deck.findText(index, shape ?? null, quote)
    return found ? JSON.parse(found) : null
  }

  render(itemId: string, index: number, scale = 1): Uint8Array {
    return this.unit(itemId).deck.renderSlide(index, scale)
  }

  /** The deck as a file: `pptx`, `pdf`, `outline`, or `deckcraft`. */
  file(itemId: string, format: string): Uint8Array {
    return this.unit(itemId).deck.save(format)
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
      `INSERT INTO deck_books (item_id, deck, rev, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(item_id) DO UPDATE SET deck = excluded.deck, rev = excluded.rev, updated_at = excluded.updated_at`,
    ).run(itemId, Buffer.from(unit.deck.save('deckcraft')), unit.rev, now())
    db.prepare('UPDATE items SET updated_at = ? WHERE id = ?').run(now(), itemId)
  }

  flushAll() {
    for (const id of this.units.keys()) this.saveNow(id)
  }

  drop(itemId: string) {
    const unit = this.units.get(itemId)
    if (unit?.saveTimer) clearTimeout(unit.saveTimer)
    unit?.deck.free()
    this.units.delete(itemId)
  }
}

export const decks = new DeckEngine()
