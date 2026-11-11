/**
 * Wiki pages, as in Notion: one long page of blocks, kept as one Yjs document (wiki.<id>, stored in
 * doc_state as a doc is). People edit it in BlockNote in the browser; agents through these functions,
 * over a Hocuspocus direct connection, so every open page shows the change at once. A change touches
 * only the blocks it names, so nobody's typing elsewhere on the page is overwritten.
 */
import { BlockNoteSchema, createBlockSpec, defaultBlockSpecs, filenameFromURL } from '@blocknote/core'
import { ServerBlockNoteEditor } from '@blocknote/server-util'
import { HTTPException } from 'hono/http-exception'
import * as Y from 'yjs'
import { artifactConfig, calloutConfig, safeAddress, subpageConfig, WIKI_FRAGMENT } from '../../../shared/wiki-blocks.ts'
import { hocuspocus } from '../collab.ts'
import { db, now } from '../db.ts'
import { getItem, type Item, markItemEdited, requireItem, type Who } from '../spaces.ts'

export const wikiChannel = (itemId: string) => `wiki.${itemId}`

export type WikiBlock = { id: string; type: string; props: Record<string, unknown>; content?: unknown; children: WikiBlock[] }
/** A block as it is given: only its type is needed. `content` is text, or BlockNote's inline content or table. */
export type BlockInput = { id?: string; type: string; props?: Record<string, unknown>; content?: unknown; children?: BlockInput[] }
/** Where a block goes: after or before another, or last inside one. Nothing given: at the end of the page. */
type Place = { after?: string; before?: string; inside?: string }
export type WikiEdit =
  | ({ op: 'insert'; blocks: BlockInput[] } & Place)
  | { op: 'update'; block: string; type?: string; props?: Record<string, unknown>; content?: unknown }
  | { op: 'delete'; block: string }
  | ({ op: 'move'; block: string } & Place)

// The server never draws a block: this only says what each one holds.
const held = (config: typeof calloutConfig | typeof subpageConfig | typeof artifactConfig) => createBlockSpec(config as never, { render: () => ({ dom: null as never }) } as never)()
const schema = BlockNoteSchema.create({
  blockSpecs: { ...defaultBlockSpecs, callout: held(calloutConfig), subpage: held(subpageConfig), artifact: held(artifactConfig) },
})
type PropRule = { default?: unknown; type?: string; values?: readonly unknown[] }
const blockSpecs = schema.blockSpecs as Record<string, { config: { content: 'inline' | 'plain' | 'table' | 'none'; propSchema: Record<string, PropRule> } }>
export const BLOCK_TYPES = Object.keys(blockSpecs)
const STYLES = Object.keys(schema.styleSpecs)

type Editor = {
  yDocToBlocks(doc: Y.Doc, fragment: string): WikiBlock[]
  yXmlFragmentToBlocks(fragment: Y.XmlFragment): WikiBlock[]
  blocksToYDoc(blocks: BlockInput[], fragment: string): Y.Doc
  blocksToYXmlFragment(blocks: BlockInput[], fragment: Y.XmlFragment): Y.XmlFragment
}
const editor = ServerBlockNoteEditor.create({ schema } as never) as unknown as Editor

const walk = (blocks: Array<BlockInput | WikiBlock>, fn: (b: BlockInput | WikiBlock) => void) => {
  for (const b of blocks) {
    fn(b)
    walk(b.children ?? [], fn)
  }
}

const bad = (message: string) => new HTTPException(400, { message })
const TEXT = 'text as a string, or inline parts: [{ type: "text", text, styles: { bold: true } }, { type: "link", href, content }]'
const TABLE = 'A table\'s content is { type: "tableContent", headerRows: 1, rows: [{ cells: ["a", "b"] }] }.'

const aBlock = (type: string) => `${/^[aeiou]/.test(type) ? 'An' : 'A'} ${type} block`
const holds = (type: string) => blockSpecs[type].config.content
const holdsText = (type: string) => holds(type) === 'inline' || holds(type) === 'plain'
const isEmpty = (content: unknown) => content === undefined || content === null || content === '' || (Array.isArray(content) && !content.length)

function knownType(type: unknown) {
  if (!BLOCK_TYPES.includes(type as string)) throw bad(`There is no block type "${type}". The types: ${BLOCK_TYPES.join(', ')}.`)
}

function checkAddress(address: string) {
  if (!safeAddress(address)) throw bad(`"${address.slice(0, 80)}" can't be on a page. Give a full https:// address, or the url add_asset returned.`)
}

function checkText(type: string, content: unknown) {
  if (isEmpty(content) || typeof content === 'string') return
  if (!Array.isArray(content)) throw bad(`${aBlock(type)}'s content is ${TEXT}.`)
  for (const part of content as Array<string | { type?: string; text?: unknown; styles?: object; href?: unknown; content?: unknown } | null>) {
    if (typeof part === 'string') continue
    if (part?.type === 'text' && typeof part.text === 'string') {
      const unknown = Object.keys(part.styles ?? {}).find((s) => !STYLES.includes(s))
      if (unknown) throw bad(`There is no style "${unknown}". The styles: ${STYLES.join(', ')}.`)
    } else if (part?.type === 'link' && typeof part.href === 'string') {
      checkAddress(part.href)
      checkText(type, part.content)
    } else throw bad(`${aBlock(type)}'s content is ${TEXT}. This part is neither: ${JSON.stringify(part)?.slice(0, 80)}.`)
  }
}

function checkTable(content: unknown) {
  const { type, rows } = (content ?? {}) as { type?: string; rows?: Array<{ cells?: unknown[] }> }
  if (type !== 'tableContent' || !Array.isArray(rows) || !rows.length || rows.some((r) => !Array.isArray(r?.cells) || !r.cells.length)) throw bad(TABLE)
  for (const row of rows) for (const cell of row.cells!) checkText('table', (cell as { type?: string; content?: unknown } | null)?.type === 'tableCell' ? (cell as { content?: unknown }).content : cell)
}

function checkProps(type: string, props: Record<string, unknown>) {
  const rules = blockSpecs[type].config.propSchema
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null) continue
    const rule = rules[key]
    if (!rule) throw bad(`${aBlock(type)} has no prop "${key}". Its props: ${Object.keys(rules).join(', ') || 'none'}.`)
    if (rule.values && !rule.values.includes(value)) throw bad(`${aBlock(type)}'s ${key} is one of ${rule.values.join(', ')}, not ${JSON.stringify(value)}.`)
    const kind = rule.type ?? typeof rule.default
    if (kind !== 'undefined' && typeof value !== kind) throw bad(`${aBlock(type)}'s ${key} is a ${kind}, not ${JSON.stringify(value)}.`)
    if (key === 'url' && value) checkAddress(value as string)
  }
}

/** What an agent gave for a block: its props and content. What people typed earlier is not judged. */
function checkGiven(type: string, props: Record<string, unknown> = {}, content?: unknown) {
  checkProps(type, props)
  if (content === undefined) return
  if (holds(type) === 'table') checkTable(content)
  else if (holds(type) === 'none') {
    if (!isEmpty(content)) throw bad(`${aBlock(type)} holds no text: leave out content.`)
  } else checkText(type, content)
}

const canOpen = (id: string, who: Who) => {
  try {
    return !!requireItem(id, who)
  } catch {
    return false
  }
}

function checkLinked(item: Pick<Item, 'space_id'>, who: Who | undefined, type: string, props?: Record<string, unknown>) {
  if (type !== 'artifact' && type !== 'subpage') return
  const id = props?.itemId as string | undefined
  if (!id) throw bad(`${aBlock(type)} needs props.itemId.`)
  const other = getItem(id)
  if (other?.space_id === item.space_id) {
    if (type === 'subpage' && other.type !== 'wiki') throw bad(`A subpage block links to a wiki page; ${id} is ${other.type}.`)
    return
  }
  // In another space: a link, and only to what the one adding it can open.
  if (type !== 'artifact' || !other || !who || !canOpen(id, who)) throw bad(`${id} is not an item of this space, or one you can open.`)
  if (!props?.link) throw bad(`${id} is in another space, so it can only be a link: give props.link: true.`)
}

/** Says what is wrong with blocks before anything changes, in words that say how to put it right. */
function checkBlocks(item: Pick<Item, 'space_id'>, who: Who | undefined, blocks: BlockInput[]) {
  for (const b of blocks) {
    knownType(b?.type)
    checkGiven(b.type, b.props, b.content)
    if (holds(b.type) === 'table' && isEmpty(b.content)) throw bad(TABLE)
    checkLinked(item, who, b.type, b.props)
    if (b.children !== undefined && !Array.isArray(b.children)) throw bad('A block\'s children are a list of blocks.')
    checkBlocks(item, who, b.children ?? [])
  }
}

/** Blocks going onto a page as new ones: the page gives them ids, so what read_wiki returned can go back in; a file shows its name. */
/**
 * New blocks get their ids here, one per block given: the same ids each time the same blocks are
 * read (the trial copy and the page), so what is about to be written can be named before it is.
 */
const freshIds = new WeakMap<object, string>()
function freshId(input: object) {
  let id = freshIds.get(input)
  if (!id) {
    id = crypto.randomUUID()
    freshIds.set(input, id)
  }
  return id
}

function asNew(blocks: BlockInput[]): BlockInput[] {
  return blocks.map((input) => ({ ...input, id: freshId(input) })).map(({ children, ...b }) => ({
    ...b,
    ...(b.type === 'file' && !b.props?.name && b.props?.url ? { props: { ...b.props, name: filenameFromURL(b.props.url as string) } } : {}),
    children: asNew(children ?? []),
  }))
}

/** BlockNote writing blocks that passed the checks; should it still refuse them, the agent is told what to do. */
function written<T>(write: () => T) {
  try {
    return write()
  } catch (err) {
    throw bad(`These blocks can't be written (${(err as Error).message}). The wikis guide shows each block.`)
  }
}

/** Stores the first blocks of a new page before anyone opens it, so everyone starts from the same one. */
export function createWikiState(item: Pick<Item, 'id' | 'space_id'>, blocks: BlockInput[], who?: Who) {
  checkBlocks(item, who, blocks)
  const doc = written(() => editor.blocksToYDoc(blocks.length ? asNew(blocks) : [{ type: 'paragraph' }], WIKI_FRAGMENT))
  db.prepare('INSERT OR REPLACE INTO doc_state (item_id, state, updated_at) VALUES (?, ?, ?)').run(item.id, Buffer.from(Y.encodeStateAsUpdate(doc)), now())
}

/** The page as it is now, people's unsaved typing included. Reading never opens a closed page, so it marks nothing as edited. */
export function readBlocks(itemId: string): WikiBlock[] {
  const open = hocuspocus.documents.get(wikiChannel(itemId)) as unknown as Y.Doc | undefined
  if (open) return editor.yDocToBlocks(open, WIKI_FRAGMENT)
  const row = db.prepare('SELECT state FROM doc_state WHERE item_id = ?').get(itemId) as { state: Buffer } | undefined
  const doc = new Y.Doc()
  if (row) Y.applyUpdate(doc, new Uint8Array(row.state))
  return editor.yDocToBlocks(doc, WIKI_FRAGMENT)
}

/** A live node copied to go elsewhere (Yjs' own clone drops attributes that are not text, such as a heading's level). */
function copyNode(node: Y.XmlElement | Y.XmlText): Y.XmlElement | Y.XmlText {
  if (node instanceof Y.XmlText) {
    const text = new Y.XmlText()
    text.applyDelta(node.toDelta())
    return text
  }
  const el = new Y.XmlElement(node.nodeName)
  for (const [key, value] of Object.entries(node.getAttributes())) el.setAttribute(key, value as string)
  el.insert(0, (node.toArray() as Array<Y.XmlElement | Y.XmlText>).map(copyNode))
  return el
}

/** Blocks as the live nodes that go into a page. */
function toNodes(blocks: BlockInput[]) {
  const fragment = new Y.Doc().getXmlFragment('blocks')
  written(() => editor.blocksToYXmlFragment(blocks, fragment))
  return ((fragment.get(0) as Y.XmlElement).toArray() as Y.XmlElement[]).map(copyNode) as Y.XmlElement[]
}

type Spot = { group: Y.XmlElement; index: number; node: Y.XmlElement }
const childGroup = (node: Y.XmlElement) => (node.toArray() as Y.XmlElement[]).find((n) => n.nodeName === 'blockGroup')

function find(group: Y.XmlElement, id: string): Spot | null {
  const nodes = group.toArray() as Y.XmlElement[]
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index]
    if (node.getAttribute('id') === id) return { group, index, node }
    const inner = childGroup(node)
    const hit = inner && find(inner, id)
    if (hit) return hit
  }
  return null
}

function rootOf(doc: Y.Doc) {
  const fragment = doc.getXmlFragment(WIKI_FRAGMENT)
  if (!fragment.length) fragment.insert(0, [new Y.XmlElement('blockGroup')])
  return fragment.get(0) as Y.XmlElement
}

function need(root: Y.XmlElement, id: string) {
  const spot = find(root, id)
  if (!spot) throw new HTTPException(400, { message: `There is no block ${id} on this page; read_wiki lists their ids.` })
  return spot
}

function insertAt(root: Y.XmlElement, nodes: Y.XmlElement[], { after, before, inside }: Place) {
  if ([after, before, inside].filter(Boolean).length > 1) throw new HTTPException(400, { message: 'Give one of after, before or inside.' })
  if (inside) {
    const { node } = need(root, inside)
    let group = childGroup(node)
    if (!group) {
      group = new Y.XmlElement('blockGroup')
      node.insert(node.length, [group])
    }
    group.insert(group.length, nodes)
  } else if (after || before) {
    const spot = need(root, (after ?? before)!)
    spot.group.insert(spot.index + (after ? 1 : 0), nodes)
  } else root.insert(root.length, nodes)
}

function remove(root: Y.XmlElement, { group, index }: Spot) {
  group.delete(index, 1)
  if (group.length) return
  // A page always has a block to type in; a block left with no children loses their group.
  if (group === root) root.insert(0, toNodes([{ type: 'paragraph' }]))
  else group.parent instanceof Y.XmlElement && group.parent.delete(group.parent.toArray().indexOf(group), 1)
}

function applyEdit(item: Pick<Item, 'space_id'>, who: Who, doc: Y.Doc, edit: WikiEdit) {
  const root = rootOf(doc)
  if (edit.op === 'insert') {
    if (!edit.blocks.length) throw new HTTPException(400, { message: 'insert needs blocks.' })
    checkBlocks(item, who, edit.blocks)
    insertAt(root, toNodes(asNew(edit.blocks)), edit)
  } else if (edit.op === 'delete') {
    remove(root, need(root, edit.block))
  } else if (edit.op === 'move') {
    const spot = need(root, edit.block)
    if ([edit.after, edit.before, edit.inside].includes(edit.block)) throw new HTTPException(400, { message: 'A block cannot move next to itself.' })
    const copy = copyNode(spot.node) as Y.XmlElement
    remove(root, spot)
    insertAt(rootOf(doc), [copy], edit)
  } else {
    // One block changes; it keeps its id, so comments stay on it, and the blocks under it.
    const spot = need(root, edit.block)
    let current: WikiBlock | undefined
    walk(editor.yDocToBlocks(doc, WIKI_FRAGMENT), (b) => {
      if (b.id === edit.block) current = b as WikiBlock
    })
    const was = current!
    const type = edit.type ?? was.type
    knownType(type)
    const same = type === was.type
    // Text goes on to a block that holds text. A divider or a picture holds none; a table's cells need saying what they become.
    const content = edit.content ?? (same || (holdsText(type) && holdsText(was.type)) ? was.content : undefined)
    if (holds(type) === 'table' && content === undefined) throw bad(TABLE)
    if (holds(was.type) === 'table' && holdsText(type) && edit.content === undefined) throw bad(`A table's cells don't fit in ${aBlock(type).toLowerCase()}: give its content.`)
    const next: BlockInput = { id: was.id, type, props: same ? { ...was.props, ...edit.props } : (edit.props ?? {}), content, children: was.children }
    checkGiven(type, edit.props, edit.content)
    checkLinked(item, who, type, next.props)
    const [node] = toNodes([next])
    spot.group.delete(spot.index, 1)
    spot.group.insert(spot.index, [node])
  }
}

/** The page's blocks as ids, in reading order, each with whether its parent is in `within`. */
function blockIds(doc: Y.Doc) {
  const out: Array<{ id: string; parent: string | null }> = []
  const visit = (blocks: Array<BlockInput | WikiBlock>, parent: string | null) => {
    for (const b of blocks) {
      if (b.id) out.push({ id: b.id, parent })
      visit(b.children ?? [], b.id ?? null)
    }
  }
  visit(editor.yDocToBlocks(doc, WIKI_FRAGMENT), null)
  return out
}

/** Where an agent's changes show while it works: the blocks each change wrote, then nothing. */
const AGENT_COLOR = '#c2255c'
const shown = new Map<string, ReturnType<typeof setTimeout>>()
let changes = 0
function showAgent(itemId: string, name: string, wrote: string[]) {
  const doc = hocuspocus.documents.get(wikiChannel(itemId)) as unknown as { awareness?: { setLocalState(s: unknown): void } } | undefined
  if (!doc?.awareness || !wrote.length) return
  // `wrote`: the blocks this change added or rewrote, for the open pages to show them being
  // built; `change` tells one change from the next.
  doc.awareness.setLocalState({ user: { name, color: AGENT_COLOR, agent: true }, wrote, change: ++changes })
  clearTimeout(shown.get(itemId))
  shown.set(
    itemId,
    setTimeout(() => {
      shown.delete(itemId)
      ;(hocuspocus.documents.get(wikiChannel(itemId)) as unknown as { awareness?: { setLocalState(s: unknown): void } } | undefined)?.awareness?.setLocalState(null)
    }, 8000),
  )
}

/** Applies an agent's edits to the live page in one change: all of them or, when one can't apply, none. */
export async function editWiki(item: Item, edits: WikiEdit[], who: Who) {
  if (!edits.length) throw new HTTPException(400, { message: 'No edits given.' })
  const conn = await hocuspocus.openDirectConnection(wikiChannel(item.id), {} as never)
  try {
    const doc = conn.document as unknown as Y.Doc
    // Tried on a copy first, so a block that does not exist changes nothing.
    const trial = new Y.Doc()
    Y.applyUpdate(trial, Y.encodeStateAsUpdate(doc))
    const before = new Set(blockIds(doc).map((b) => b.id))
    for (const edit of edits) applyEdit(item, who, trial, edit)
    // What it will write, read off the trial copy (new blocks keep their ids on the page): the new
    // blocks (not those inside another new one) and those it changes or moves. Named before the
    // change is made, so the open pages hide each block as it arrives and show it built.
    const touched = new Set(edits.flatMap((e) => (e.op === 'insert' || e.op === 'delete' ? [] : [e.block])))
    const after = blockIds(trial)
    const fresh = new Set(after.filter((b) => !before.has(b.id)).map((b) => b.id))
    const wrote = after.filter((b) => (fresh.has(b.id) && !(b.parent && fresh.has(b.parent))) || touched.has(b.id)).map((b) => b.id)
    const agent = 'agent' in who && typeof who.agent === 'string' ? who.agent : null
    if (agent) showAgent(item.id, agent, wrote)
    doc.transact(() => {
      for (const edit of edits) applyEdit(item, who, doc, edit)
    })
  } finally {
    await conn.disconnect()
  }
  markItemEdited(item.id)
}

const plain = (content: unknown): string => {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) return content.map((c) => (typeof c === 'string' ? c : plain((c as { text?: string; content?: unknown }).text ?? (c as { content?: unknown }).content))).join('')
  const rows = (content as { rows?: Array<{ cells: unknown[] }> } | undefined)?.rows
  if (rows) return rows.map((r) => r.cells.map((c) => plain((c as { content?: unknown }).content ?? c)).join(' | ')).join('\n')
  return ''
}

/** A block in words, for a comment's label. Everyone on the page reads it, so an item of another space is not named. */
export function blockLabel(block: WikiBlock, item: Pick<Item, 'space_id'>) {
  const text = plain(block.content).replace(/\s+/g, ' ').trim()
  if (text) return text.length > 80 ? `${text.slice(0, 80)}…` : text
  const id = block.props.itemId
  const other = typeof id === 'string' && id ? getItem(id) : null
  return other?.space_id === item.space_id ? other.title : `The ${block.type} block`
}

export function findBlock(blocks: WikiBlock[], id: string) {
  let found: WikiBlock | null = null
  walk(blocks, (b) => {
    if (b.id === id) found = b as WikiBlock
  })
  return found as WikiBlock | null
}

/** Blocks as an agent reads them: each one's id and type, only the props that were set, and plain text as a string. */
export function blocksForAgent(blocks: WikiBlock[]): unknown[] {
  return blocks.map((b) => {
    const defaults = blockSpecs[b.type]?.config.propSchema ?? {}
    const props = Object.fromEntries(Object.entries(b.props).filter(([k, v]) => v !== defaults[k]?.default))
    const inline = Array.isArray(b.content) && b.content.every((c) => c.type === 'text' && !Object.keys(c.styles ?? {}).length)
    const content = inline ? plain(b.content) : b.content
    return {
      id: b.id,
      type: b.type,
      ...(Object.keys(props).length ? { props } : {}),
      ...(content !== undefined && content !== '' ? { content } : {}),
      ...(b.children.length ? { children: blocksForAgent(b.children) } : {}),
    }
  })
}

/** The items a page links to or shows. */
export function referenced(blocks: WikiBlock[]) {
  const ids = new Set<string>()
  walk(blocks, (b) => {
    const id = (b.props as { itemId?: unknown } | undefined)?.itemId
    if ((b.type === 'artifact' || b.type === 'subpage') && typeof id === 'string' && id) ids.add(id)
  })
  return [...ids]
}

/**
 * What a published page may say about the items it links to or shows: those published themselves,
 * by their title and page. Of the others, nothing: their names are not public.
 */
export function publicLinks(blocks: WikiBlock[]) {
  const out: Record<string, { title: string; type: string; slug: string } | null> = {}
  for (const id of referenced(blocks)) {
    const other = getItem(id)
    const row = db.prepare('SELECT publish_slug, published_at FROM items WHERE id = ?').get(id) as { publish_slug: string | null; published_at: number | null } | undefined
    out[id] = other && row?.publish_slug && row.published_at ? { title: other.title, type: other.type, slug: row.publish_slug } : null
  }
  return out
}

/**
 * Blocks for a copy in someone else's space: what it linked to stays behind, so those blocks become
 * the titles the public page shows, and go when it shows none.
 */
export function copyableBlocks(blocks: WikiBlock[]): BlockInput[] {
  const links = publicLinks(blocks)
  const copy = (list: WikiBlock[]): BlockInput[] =>
    list.flatMap((b): BlockInput[] => {
      if (b.type !== 'artifact' && b.type !== 'subpage') return [{ ...b, id: undefined, children: copy(b.children) }]
      const title = links[String(b.props.itemId)]?.title
      return title ? [{ type: 'paragraph', content: title }] : []
    })
  return copy(blocks)
}
