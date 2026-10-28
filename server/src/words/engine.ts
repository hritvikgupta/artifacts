/**
 * The authoritative copy of every document: a WordCraft document in this process, the same engine
 * every browser runs (see words/craft.ts).
 *
 * A browser runs a person's command at once and sends it here as steps (the commands WordCraft
 * recorded, the first with the selection it started from). This engine replays them on its copy,
 * gives them the next revision number, and every open tab replays them in that order. Agents' tools
 * run on this copy; their steps travel the same way. Every message carries the content hash after
 * it, so a copy that ended up different (two people changing the same words at once) notices and
 * reloads this one.
 *
 * Stored as a .docx (word_docs), which a browser opens into an exact copy. Documents made before
 * WordCraft (Tiptap, in doc_state) are converted through HTML the first time they are opened; their
 * old state stays where it was.
 *
 * Undo for agents is their own: before an agent's change the document is kept, and the agent can
 * put it back while nobody has changed the document since.
 */
import { TiptapTransformer } from '@hocuspocus/transformer'
import { generateHTML } from '@tiptap/html'
import type { JSONContent } from '@tiptap/core'
import * as Y from 'yjs'
import { inlineImages } from '../assets/images.ts'
import { db, now } from '../db.ts'
import { docExtensions } from '../docs/schema.ts'
import { getItem } from '../spaces.ts'
import { type Figure, type Step, type ToolOutcome, WordDoc } from './craft.ts'

db.exec(`
CREATE TABLE IF NOT EXISTS word_docs (
  item_id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  docx BLOB NOT NULL,
  rev INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);`)

export type WordMessage =
  | { t: 'init' | 'resync'; docx: string; hash: string; rev: number }
  | { t: 'steps'; rev: number; steps: Step[]; hash: string; by: string; author: string; cid?: string }
  | { t: 'reject'; cid?: string; reason: string }

type Undo = { by: string; what: string; before: number; after: number; docx: Uint8Array }

type Unit = {
  doc: WordDoc
  rev: number
  saveTimer: NodeJS.Timeout | null
  undo: Undo[]
  /** After an undo the document is the one of this earlier revision, so the change before it can be undone too. */
  sameAs: number | null
}

const SAVE_DEBOUNCE = 800
const UNDO_KEEP = 20
/** WordCraft tools that only read: no copy is kept before them. */
const READS = new Set(['inspect_document', 'get_text', 'list_commands', 'render_page', 'select_text'])

/** Whether steps change the document: caret and selection moves don't (and other copies keep their own). */
const edits = (steps: Step[]) => steps.some((s) => !s.id.startsWith('caret.') && !s.id.startsWith('select.'))

const DOCX = 'document.docx'

/** A document from before WordCraft (Tiptap's Yjs state) as HTML, its pictures written in. */
function legacyHtml(itemId: string): string | null {
  const row = db.prepare('SELECT state FROM doc_state WHERE item_id = ?').get(itemId) as { state: Buffer } | undefined
  if (!row) return null
  const ydoc = new Y.Doc()
  Y.applyUpdate(ydoc, new Uint8Array(row.state))
  const json = TiptapTransformer.extensions(docExtensions).fromYdoc(ydoc, 'default') as JSONContent
  const body = generateHTML(json.content?.length ? json : { type: 'doc', content: [{ type: 'paragraph' }] }, docExtensions)
  const item = getItem(itemId)
  const html = `<!doctype html><html><head><meta charset="utf-8"><title></title></head><body>${body}</body></html>`
  return item ? inlineImages(html, item.space_id) : html
}

class WordEngine {
  private units = new Map<string, Unit>()
  private broadcast: (itemId: string, msg: WordMessage) => void = () => {}

  onBroadcast(fn: (itemId: string, msg: WordMessage) => void) {
    this.broadcast = fn
  }

  private unit(itemId: string): Unit {
    const loaded = this.units.get(itemId)
    if (loaded) return loaded
    const row = db.prepare('SELECT docx, rev FROM word_docs WHERE item_id = ?').get(itemId) as { docx: Buffer; rev: number } | undefined
    if (row) {
      const unit = this.fresh(WordDoc.fromBytes(new Uint8Array(row.docx), DOCX), row.rev)
      this.units.set(itemId, unit)
      return unit
    }
    const html = legacyHtml(itemId)
    if (html === null) throw new Error(`No document stored for ${itemId}.`)
    const unit = this.fresh(this.canonical(WordDoc.fromBytes(Buffer.from(html), 'document.html')), 0)
    this.units.set(itemId, unit)
    this.saveNow(itemId)
    return unit
  }

  /** The document as a browser will open it: read back from its own .docx, so both copies start the same. */
  private canonical(doc: WordDoc): WordDoc {
    const bytes = doc.save('docx')
    doc.free()
    return WordDoc.fromBytes(bytes, DOCX)
  }

  private fresh(doc: WordDoc, rev: number): Unit {
    return { doc, rev, saveTimer: null, undo: [], sameAs: null }
  }

  /** A new document: blank, or read from a file (.docx, .md, .html, .txt, .odt, .rtf, .doc). */
  create(itemId: string, file?: { bytes: Uint8Array; name: string }) {
    const doc = file ? this.canonical(WordDoc.fromBytes(file.bytes, file.name)) : WordDoc.blank()
    this.units.set(itemId, this.fresh(doc, 0))
    this.saveNow(itemId)
  }

  /** What a browser loads: the exact document (.docx, base64), its hash and revision. */
  /** The content hash of the copy as it is now (no file is made). */
  hash(itemId: string): string {
    return this.unit(itemId).doc.hash()
  }

  snapshot(itemId: string): { docx: string; hash: string; rev: number } {
    const unit = this.unit(itemId)
    return { docx: Buffer.from(unit.doc.save('docx')).toString('base64'), hash: unit.doc.hash(), rev: unit.rev }
  }

  /**
   * Replays a browser's steps. `conflict` when they were made on this revision and still came out
   * different here. Steps made on an older revision (someone else's steps arrived in between) are
   * not a conflict by themselves: the sender's tab compares its copy with this one's hash once its
   * own steps come back, reloading only when they differ.
   */
  applyClient(itemId: string, by: string, author: string, msg: { steps: Step[]; base: number; hash?: string }) {
    const unit = this.unit(itemId)
    const before = unit.rev
    let hash: string
    try {
      hash = unit.doc.apply(JSON.stringify(msg.steps), author)
    } catch (err) {
      console.error(`[word ${itemId}] steps from ${by} failed:`, (err as Error).message)
      return { ok: false as const }
    }
    this.bump(itemId, unit)
    const conflict = msg.base === before && msg.hash !== undefined && msg.hash !== hash
    return { ok: true as const, rev: unit.rev, hash, conflict }
  }

  private bump(itemId: string, unit: Unit) {
    unit.rev++
    unit.sameAs = null
    this.scheduleSave(itemId)
  }

  /**
   * Runs WordCraft tools one after another for an agent (`by`, signed `author`), stopping after the
   * first that fails; nothing else runs in between. What they change goes to every open tab as
   * steps. `undo` takes them back together (`what` names them).
   */
  tools(itemId: string, by: string, author: string, calls: Array<{ name: string; args: unknown }>, what: string): ToolOutcome[] {
    const unit = this.unit(itemId)
    const before = unit.rev
    const kept = calls.every((c) => READS.has(c.name)) ? null : unit.doc.save('docx')
    const outcomes: ToolOutcome[] = []
    for (const c of calls) {
      const out = JSON.parse(unit.doc.callTool(c.name, JSON.stringify(c.args ?? {}), author)) as ToolOutcome
      outcomes.push(out)
      // A call that only moved the server's selection changes nothing anyone else sees: the next
      // change's first step carries the selection it starts from.
      if (edits(out.steps)) {
        this.bump(itemId, unit)
        this.broadcast(itemId, { t: 'steps', rev: unit.rev, steps: out.steps, hash: out.hash, by, author })
      }
      if (out.isError) break
    }
    if (kept && unit.rev > before) {
      unit.undo.push({ by, what, before, after: unit.rev, docx: kept })
      if (unit.undo.length > UNDO_KEEP) unit.undo.splice(0, unit.undo.length - UNDO_KEEP)
    }
    return outcomes
  }

  tool(itemId: string, by: string, author: string, name: string, args: unknown): ToolOutcome {
    const command = name === 'execute' ? (args as { command?: unknown } | null)?.command : undefined
    return this.tools(itemId, by, author, [{ name, args }], typeof command === 'string' ? command : name)[0]
  }

  /** Puts back the document from before `by`'s latest change, if nobody changed it after. Every open tab reloads it. */
  undo(itemId: string, by: string): { undone: string; rev: number } {
    const unit = this.unit(itemId)
    const i = unit.undo.findLastIndex((e) => e.by === by)
    if (i < 0) throw new Error('Nothing of yours to undo in this document (your last 20 changes are kept while the server runs).')
    const last = unit.undo[i]
    if (unit.rev !== last.after && unit.sameAs !== last.after) {
      throw new Error(`The document was changed after your last change (${last.what}), so undoing it would take back that work too. Change it back yourself.`)
    }
    unit.doc.free()
    unit.doc = WordDoc.fromBytes(last.docx, DOCX)
    unit.undo.splice(i, 1)
    unit.rev++
    unit.sameAs = last.before
    this.saveNow(itemId)
    this.broadcast(itemId, { t: 'resync', ...this.snapshot(itemId) })
    return { undone: last.what, rev: unit.rev }
  }

  /** The document's plain text, paragraphs on their own lines. */
  text(itemId: string): string {
    const out = JSON.parse(this.unit(itemId).doc.callTool('get_text', '{}', '')) as ToolOutcome
    const text = out.result.find((r) => r.type === 'text')
    return text && 'text' in text ? ((JSON.parse(text.text) as { text?: string }).text ?? '') : ''
  }

  /** Whether `quote` is in the document, any run of spaces and line breaks counting as one space. */
  hasText(itemId: string, quote: string): boolean {
    const squash = (s: string) => s.split(/\s+/).filter(Boolean).join(' ')
    return squash(this.text(itemId)).includes(squash(quote))
  }

  /** The pictures, charts, diagrams, shapes, text boxes and groups in the body, in reading order. */
  figures(itemId: string): Figure[] {
    return JSON.parse(this.unit(itemId).doc.figures()) as Figure[]
  }

  /** The document as a file: `docx`, `pdf`, `odt`, `rtf`, `html`, `md`, `txt`. */
  file(itemId: string, format: string): Uint8Array {
    return this.unit(itemId).doc.save(format)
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
      `INSERT INTO word_docs (item_id, docx, rev, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(item_id) DO UPDATE SET docx = excluded.docx, rev = excluded.rev, updated_at = excluded.updated_at`,
    ).run(itemId, Buffer.from(unit.doc.save('docx')), unit.rev, now())
    db.prepare('UPDATE items SET updated_at = ? WHERE id = ?').run(now(), itemId)
  }

  flushAll() {
    for (const id of this.units.keys()) this.saveNow(id)
  }

  drop(itemId: string) {
    const unit = this.units.get(itemId)
    if (unit?.saveTimer) clearTimeout(unit.saveTimer)
    unit?.doc.free()
    this.units.delete(itemId)
  }
}

export const words = new WordEngine()
