/**
 * Whiteboards, as in Miro or Claude's: an endless canvas of shapes, notes, text, arrows, pen strokes,
 * pictures and sections that people arrange together. The page draws it with Excalidraw; its elements
 * live in one Yjs document (board.<id>, stored in doc_state as wiki pages are): a map of elements by
 * id, each element whole, and a map of the pictures' files. People's pages write it as they draw;
 * agents write it here, over a Hocuspocus direct connection, so every open page shows the change at
 * once and nothing anyone else is doing is touched.
 */
import { generateNKeysBetween } from 'fractional-indexing'
import { HTTPException } from 'hono/http-exception'
import * as Y from 'yjs'
import { storedFile, storeImage } from '../assets/images.ts'
import type { Actor } from '../auth.ts'
import { hocuspocus } from '../collab.ts'
import { db, now } from '../db.ts'
import { type Item, markItemEdited } from '../spaces.ts'
import { cleanSvg } from './svg.ts'
import { Draft, type ElementChange, type ElementInput, elementName, type Files, forAgent, isLabel, isLinear, type XElement } from './elements.ts'

export const boardChannel = (itemId: string) => `board.${itemId}`
const ELEMENTS = 'elements'
const FILES = 'files'
export const MAX_ELEMENTS = 2000

export type BoardState = { elements: XElement[]; files: Files }

// Fractional indices compare by their characters' codes (0-9 < A-Z < a-z), as Excalidraw compares them, not by locale.
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
const byIndex = (a: XElement, b: XElement) => cmp(a.index ?? '\uffff', b.index ?? '\uffff') || cmp(a.id, b.id)

function stateOf(doc: Y.Doc): BoardState {
  const elements = [...(doc.getMap(ELEMENTS) as Y.Map<XElement>).values()].filter((e) => e && !e.isDeleted).sort(byIndex)
  const files = Object.fromEntries((doc.getMap(FILES) as Y.Map<Files[string]>).entries()) as Files
  return { elements, files }
}

/** The board as it is now, people's unsaved drawing included. Reading never opens a closed board. */
export function readBoard(itemId: string): BoardState {
  const open = hocuspocus.documents.get(boardChannel(itemId)) as unknown as Y.Doc | undefined
  if (open) return stateOf(open)
  const row = db.prepare('SELECT state FROM doc_state WHERE item_id = ?').get(itemId) as { state: Buffer } | undefined
  const doc = new Y.Doc()
  if (row) Y.applyUpdate(doc, new Uint8Array(row.state))
  return stateOf(doc)
}

/** A picture an agent places: one of this space's uploads (from add_asset), or its own drawing, stored as one. */
function imageChecker(spaceId: string) {
  return ({ src, svg }: { src?: string; svg?: string }) => {
    if (svg !== undefined) {
      const drawing = cleanSvg(svg)
      const file = storeImage(spaceId, 'drawing.svg', 'image/svg+xml', Buffer.from(drawing.svg))
      return { url: file.url, mimeType: 'image/svg+xml' }
    }
    src = src ?? ''
    const id = /^\/api\/uploads\/(f_[A-Za-z0-9_-]{12})$/.exec(src.trim())?.[1]
    const file = id ? storedFile(id) : undefined
    if (!file || file.space_id !== spaceId) throw new HTTPException(400, { message: `src "${src.slice(0, 80)}" is not a picture of this space. Store it with add_asset and give the url it returns, or draw it yourself with svg.` })
    if (!file.mime.startsWith('image/')) throw new HTTPException(400, { message: `${src} is a ${file.mime} file, not a picture.` })
    return { url: `/api/uploads/${file.id}`, mimeType: file.mime }
  }
}

/** Gives every new or moved element its place back to front (Excalidraw's fractional indices). */
function placeInOrder(state: BoardState, draft: Draft) {
  const els = draft.els
  const labelOf = (id: string) => {
    const ref = els.get(id)?.boundElements?.find((b) => b.type === 'text')
    return ref && els.has(ref.id) ? ref.id : null
  }
  // As they stand: kept elements by index, then new ones in the order made.
  const kept = state.elements.filter((e) => els.has(e.id)).map((e) => e.id)
  const fresh = [...draft.written].filter((id) => !kept.includes(id))
  let order = [...kept, ...fresh]
  const reindex = new Set(fresh)
  for (const { id, order: where } of draft.orders) {
    const group = [id, labelOf(id)].filter((x): x is string => !!x)
    order = order.filter((x) => !group.includes(x))
    order = where === 'front' ? [...order, ...group] : [...group, ...order]
    for (const g of group) reindex.add(g)
  }
  // A label sits just above what it labels.
  for (const id of [...order]) {
    const label = labelOf(id)
    if (!label) continue
    const at = order.indexOf(label)
    const box = order.indexOf(id)
    if (at === box + 1) continue
    order.splice(at, 1)
    order.splice(order.indexOf(id) + 1, 0, label)
    reindex.add(label)
  }
  let prev: string | null = null
  for (let i = 0; i < order.length; ) {
    const el = els.get(order[i])!
    if (!reindex.has(el.id) && el.index && (prev === null || el.index > prev)) {
      prev = el.index
      i++
      continue
    }
    // A run of elements needing a place: up to the next one that keeps its own.
    let j = i
    while (j < order.length) {
      const e = els.get(order[j])!
      if (!reindex.has(e.id) && e.index && (prev === null || e.index > prev)) break
      j++
    }
    const upper = j < order.length ? els.get(order[j])!.index : null
    const keys = generateNKeysBetween(prev, upper, j - i)
    for (let k = i; k < j; k++) {
      const e = els.get(order[k])!
      if (e.index !== keys[k - i]) {
        els.set(e.id, { ...e, index: keys[k - i], version: e.version + (draft.written.has(e.id) ? 0 : 1) })
        draft.written.add(e.id)
      }
    }
    prev = keys.at(-1)!
    i = j
  }
}

export type Edits = { add?: ElementInput[]; change?: ElementChange[]; remove?: string[] }

/** Applies edits to a board's elements, all or nothing; returns what was made and the new state. */
function applyEdits(state: BoardState, spaceId: string, actor: Actor, edits: Edits) {
  const draft = new Draft(state.elements, state.files, actor.agent ?? actor.user.name, imageChecker(spaceId))
  const added: string[] = []
  for (const input of edits.add ?? []) added.push(draft.add(input))
  for (const change of edits.change ?? []) draft.change(change)
  for (const id of edits.remove ?? []) draft.remove(id)
  placeInOrder(state, draft)
  const live = [...draft.els.values()].filter((e) => !e.isDeleted)
  if (live.length > MAX_ELEMENTS) throw new HTTPException(400, { message: `A board holds at most ${MAX_ELEMENTS} elements; this would make it ${live.length}.` })
  return { draft, added }
}

function writeDraft(doc: Y.Doc, draft: Draft, origin: string) {
  const elements = doc.getMap(ELEMENTS) as Y.Map<XElement>
  const files = doc.getMap(FILES) as Y.Map<Files[string]>
  doc.transact(() => {
    for (const id of draft.written) elements.set(id, draft.els.get(id)!)
    for (const id of draft.removed) elements.delete(id)
    for (const [id, f] of Object.entries(draft.files)) if (!files.has(id)) files.set(id, f)
  }, origin)
}

/** Stores a new board before anyone opens it, so everyone starts from the same one. */
export function createBoardState(item: Pick<Item, 'id' | 'space_id'>, actor: Actor, elements: ElementInput[]) {
  const { draft, added } = applyEdits({ elements: [], files: {} }, item.space_id, actor, { add: elements })
  const doc = new Y.Doc()
  writeDraft(doc, draft, 'agent')
  db.prepare('INSERT OR REPLACE INTO doc_state (item_id, state, updated_at) VALUES (?, ?, ?)').run(item.id, Buffer.from(Y.encodeStateAsUpdate(doc)), now())
  return { added, grown: draft.grown }
}

/** A board's elements and files copied in whole (a published board copied to another space). */
export function createBoardStateFrom(itemId: string, state: BoardState) {
  const doc = new Y.Doc()
  const elements = doc.getMap(ELEMENTS) as Y.Map<XElement>
  const files = doc.getMap(FILES) as Y.Map<Files[string]>
  doc.transact(() => {
    for (const el of state.elements) elements.set(el.id, el)
    for (const [id, f] of Object.entries(state.files)) files.set(id, f)
  })
  db.prepare('INSERT OR REPLACE INTO doc_state (item_id, state, updated_at) VALUES (?, ?, ?)').run(itemId, Buffer.from(Y.encodeStateAsUpdate(doc)), now())
}

/** Where an agent's cursor shows on the board while it works, then goes. */
const AGENT_COLOR = '#d97757'
const presence = new Map<string, ReturnType<typeof setTimeout>>()
let changes = 0
function showAgent(itemId: string, name: string, at: { x: number; y: number } | null, wrote: string[]) {
  const doc = hocuspocus.documents.get(boardChannel(itemId)) as unknown as { awareness?: { setLocalState(s: unknown): void } } | undefined
  if (!doc?.awareness || !at) return
  // `wrote`: the elements this change added or changed, for the open boards to show them being
  // built; `change` tells one change from the next.
  doc.awareness.setLocalState({ user: { name, color: AGENT_COLOR, agent: true }, pointer: { x: at.x, y: at.y, tool: 'pointer' }, button: 'up', wrote, change: ++changes })
  clearTimeout(presence.get(itemId))
  presence.set(
    itemId,
    setTimeout(() => {
      presence.delete(itemId)
      ;(hocuspocus.documents.get(boardChannel(itemId)) as unknown as { awareness?: { setLocalState(s: unknown): void } } | undefined)?.awareness?.setLocalState(null)
    }, 8000),
  )
}

/** The middle of what a change touched, for the agent's cursor. */
function middleOf(draft: Draft) {
  const els = [...draft.written].map((id) => draft.els.get(id)!).filter((e) => e && !isLabel(e))
  if (!els.length) return null
  const last = els.at(-1)!
  return { x: last.x + last.width / 2, y: last.y + last.height / 2 }
}

/** Applies an agent's edits to the live board in one change: all of them or, when one can't apply, none. */
export async function editBoard(item: Item, actor: Actor, edits: Edits) {
  if (!edits.add?.length && !edits.change?.length && !edits.remove?.length) throw new HTTPException(400, { message: 'No edits given: add, change or remove.' })
  const conn = await hocuspocus.openDirectConnection(boardChannel(item.id), {} as never)
  let result: ReturnType<typeof applyEdits>
  try {
    const doc = conn.document as unknown as Y.Doc
    result = applyEdits(stateOf(doc), item.space_id, actor, edits)
    writeDraft(doc, result.draft, 'agent')
  } finally {
    await conn.disconnect()
  }
  markItemEdited(item.id)
  showAgent(item.id, actor.agent ?? actor.user.name, middleOf(result.draft), [...result.draft.written])
  return { added: result.added, grown: result.draft.grown, removed: [...result.draft.removed] }
}

// ---- reading and checking ----

const box = (e: XElement) => ({ x: e.x, y: e.y, w: e.width, h: e.height })
function bounds(els: XElement[]) {
  if (!els.length) return null
  const x = Math.min(...els.map((e) => e.x))
  const y = Math.min(...els.map((e) => e.y))
  return { x: Math.round(x), y: Math.round(y), w: Math.round(Math.max(...els.map((e) => e.x + e.width)) - x), h: Math.round(Math.max(...els.map((e) => e.y + e.height)) - y) }
}

/** Facts about a board worth fixing before people read it. */
export function boardChecks(state: BoardState, grown?: Map<string, number>): string[] {
  const out: string[] = []
  const all = new Map(state.elements.map((e) => [e.id, e]))
  const name = (e: XElement) => `${e.id} "${elementName(e, all)}"`
  const shown = state.elements.filter((e) => !isLabel(e))
  if (!shown.length) return ['The board is empty.']
  for (const [id, asked] of grown ?? []) {
    const e = all.get(id)
    if (e) out.push(`${name(e)} was made taller, ${Math.round(asked)} → ${Math.round(e.height)}, to fit its words. Make it wider or say less if that is too tall.`)
  }
  // Things lying on each other (a section holds its things; arrows and lines cross what they join).
  const solid = shown.filter((e) => !isLinear(e) && e.type !== 'frame')
  const overlaps: string[] = []
  for (let i = 0; i < solid.length; i++) {
    for (let j = i + 1; j < solid.length; j++) {
      const a = box(solid[i])
      const b = box(solid[j])
      const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
      const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
      if (w <= 2 || h <= 2) continue
      // A picture or words placed inside a card are meant to be there.
      const inside = (o: ReturnType<typeof box>, i: ReturnType<typeof box>) => i.x >= o.x - 1 && i.y >= o.y - 1 && i.x + i.w <= o.x + o.w + 1 && i.y + i.h <= o.y + o.h + 1
      const onCard = (outer: XElement, inner: XElement) => (inner.type === 'image' || inner.type === 'text') && outer.type !== 'image' && outer.type !== 'text' && inside(box(outer), box(inner))
      if (onCard(solid[i], solid[j]) || onCard(solid[j], solid[i])) continue
      overlaps.push(`${name(solid[i])} and ${name(solid[j])} overlap (${Math.round(w)}×${Math.round(h)})`)
    }
  }
  if (overlaps.length) out.push(`${overlaps.slice(0, 8).join('; ')}${overlaps.length > 8 ? `; and ${overlaps.length - 8} more` : ''}.`)
  for (const e of shown) {
    if (e.type === 'frame') continue
    const s = e.frameId ? all.get(e.frameId) : undefined
    if (s) {
      if (e.x < s.x - 2 || e.y < s.y - 2 || e.x + e.width > s.x + s.width + 2 || e.y + e.height > s.y + s.height + 2) out.push(`${name(e)} sticks out of section ${name(s)}, which cuts it off there.`)
      continue
    }
    for (const f of shown.filter((x) => x.type === 'frame')) {
      const w = Math.min(e.x + e.width, f.x + f.width) - Math.max(e.x, f.x)
      const h = Math.min(e.y + e.height, f.y + f.height) - Math.max(e.y, f.y)
      if (w > 2 && h > 2 && !isLinear(e)) out.push(`${name(e)} lies across the edge of section ${name(f)}.`)
    }
    if (e.type === 'text' && e.autoResize && e.width > 720) out.push(`${name(e)} runs on one line ${Math.round(e.width)} wide; give it wrap (often 300 to 400).`)
  }
  const b = bounds(shown)
  if (b && (b.w > 8000 || b.h > 8000)) out.push(`The board spans ${b.w}×${b.h}; things far apart are hard to see together.`)
  return out
}

export function boardForAgent(state: BoardState) {
  const shown = state.elements.filter((e) => !isLabel(e))
  return { bounds: bounds(shown), count: shown.length, elements: forAgent(state.elements, state.files) }
}
