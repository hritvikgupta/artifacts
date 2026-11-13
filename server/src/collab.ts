/**
 * One WebSocket endpoint (Hocuspocus) carries everything live:
 *   space.<id>  presence (who is here, on which item) + change notices, for the space's members
 *   item.<id>   presence on one item + its change notices, for everyone who has the item (people
 *               given it on its own follow this instead of the space's)
 *   doc.<id>    the Word-style document itself (Yjs, persisted in doc_state)
 *   sheet.<id>  spreadsheet edits as ordered GridCraft steps (stateless messages, sheets/engine.ts)
 *   deck.<id>   slide deck edits as ordered DeckCraft steps (stateless messages, slides/engine.ts)
 *   word.<id>   document edits as ordered WordCraft steps (stateless messages, words/engine.ts)
 *   code.<id>   a code item's or a working page's files (Yjs, persisted in doc_state, versions in code/versions.ts)
 *   wiki.<id>   a wiki page's blocks (Yjs, persisted in doc_state, wiki/wiki.ts)
 *   board.<id>  a whiteboard's elements and pictures (Yjs, persisted in doc_state, whiteboards/board.ts)
 */
import type { IncomingMessage } from 'node:http'
import type { Duplex } from 'node:stream'
import { Database } from '@hocuspocus/extension-database'
import { Hocuspocus } from '@hocuspocus/server'
import crossws from 'crossws/adapters/node'
import type * as Y from 'yjs'
import { type User, verifyWsToken } from './auth.ts'
import { filesOf, recordPersonEdit } from './code/versions.ts'
import { db, now } from './db.ts'
import { setBroadcaster } from './events.ts'
import { sheets } from './sheets/engine.ts'
import type { Step } from './sheets/grid.ts'
import type { Step as DeckStep } from './slides/craft.ts'
import { decks } from './slides/engine.ts'
import type { Step as WordStep } from './words/craft.ts'
import { words } from './words/engine.ts'
import { atLeast, getItem, markItemEdited, type Role, roleIn, roleOfItem } from './spaces.ts'

export type CollabContext = { user: User; role: Role; kind: 'space' | 'doc' | 'sheet' | 'deck' | 'word' | 'code' | 'wiki' | 'board'; id: string }

/** Channel kind → the item types it carries. */
const ITEM_KIND: Record<string, string[]> = { doc: ['doc'], sheet: ['sheet'], deck: ['slides'], word: ['doc'], code: ['code', 'page', 'report'], wiki: ['wiki'], board: ['whiteboard'] }
const STORED_KINDS = new Set(['doc', 'code', 'wiki', 'board'])
/** Who typed in each code document since it was last stored, for the version their edits go into. */
const lastEditor = new Map<string, string>()

/**
 * Saves people's typing not yet in a version as their version, before the server changes the
 * files itself (an agent's edit, a restore), so that change gets a version of its own.
 */
export function savePeopleTyping(itemId: string, doc: Y.Doc) {
  const name = `code.${itemId}`
  const editor = lastEditor.get(name)
  if (!editor) return
  recordPersonEdit(itemId, filesOf(doc), editor)
  lastEditor.delete(name)
}

type ChannelEngine = {
  snapshot(id: string): object
  applyClient(id: string, by: string, author: string, msg: { steps: unknown; base: number; hash?: string }): { ok: false } | { ok: true; rev: number; hash: string; conflict: boolean }
}
const sheetChannel: ChannelEngine = { snapshot: (id) => sheets.snapshot(id), applyClient: (id, by, author, m) => sheets.applyClient(id, by, author, { ...m, steps: m.steps as Step[] }) }
const deckChannel: ChannelEngine = { snapshot: (id) => decks.snapshot(id), applyClient: (id, by, author, m) => decks.applyClient(id, by, author, { ...m, steps: m.steps as DeckStep[] }) }
const wordChannel: ChannelEngine = { snapshot: (id) => words.snapshot(id), applyClient: (id, by, author, m) => words.applyClient(id, by, author, { ...m, steps: m.steps as WordStep[] }) }
const STEP_CHANNELS: Record<string, ChannelEngine> = { sheet: sheetChannel, deck: deckChannel, word: wordChannel }

function parseName(documentName: string) {
  const dot = documentName.indexOf('.')
  return { kind: documentName.slice(0, dot), id: documentName.slice(dot + 1) }
}

export const hocuspocus = new Hocuspocus<CollabContext>({
  quiet: true,
  debounce: 1500,
  maxDebounce: 8000,

  async onAuthenticate({ token, documentName, connectionConfig }) {
    const user = verifyWsToken(token)
    if (!user) throw new Error('Not signed in.')
    const { kind, id } = parseName(documentName)
    let role: Role | null
    if (ITEM_KIND[kind] || kind === 'item') {
      const item = getItem(id)
      if (!item || (kind !== 'item' && !ITEM_KIND[kind].includes(item.type))) throw new Error('No such item.')
      // An item's channels are open to whoever has the item: its space's members, and people given it on its own.
      role = roleOfItem(item, user)
    } else if (kind === 'space') role = roleIn(id, user.id)
    else throw new Error('Unknown document.')
    if (!role) throw new Error('No access.')
    // Docs hold Yjs content (comment highlights live in the doc, so commenters write there); code,
    // wiki pages and whiteboards are changed by editors only (their comments are threads beside them);
    // the other channels are presence + messages only. Everyone's cursor still shows on a board.
    connectionConfig.readOnly = kind === 'doc' ? !atLeast(role, 'comment') : kind === 'code' || kind === 'wiki' || kind === 'board' ? !atLeast(role, 'edit') : true
    return { user, role, kind, id } as CollabContext
  },

  async onChange({ documentName, context }) {
    const user = (context as CollabContext | undefined)?.user
    if (user && documentName.startsWith('code.')) lastEditor.set(documentName, user.id)
  },

  async onStateless({ connection, documentName, document, payload }) {
    const { kind, id } = parseName(documentName)
    const engine = STEP_CHANNELS[kind]
    if (!engine) return
    // Sheets, decks and documents work alike: the server's copy (GridCraft's, DeckCraft's, WordCraft's) replays each tab's steps in order.
    const ctx = connection.context as CollabContext
    let msg: { t: string; steps?: unknown; base?: number; hash?: string; cid?: string }
    try {
      msg = JSON.parse(payload)
    } catch {
      return
    }
    // A tab asks for the workbook or deck when it opens, and again when its copy no longer matches.
    if (msg.t === 'hello') {
      connection.sendStateless(JSON.stringify({ t: 'init', ...engine.snapshot(id) }))
      return
    }
    if (msg.t !== 'steps' || !Array.isArray(msg.steps) || typeof msg.base !== 'number') return
    if (!atLeast(ctx.role, 'edit')) {
      connection.sendStateless(JSON.stringify({ t: 'reject', cid: msg.cid, reason: `Your access is ${ctx.role}.` }))
      connection.sendStateless(JSON.stringify({ t: 'resync', ...engine.snapshot(id) }))
      return
    }
    const by = connection.socketId
    const author = ctx.user.name
    const result = engine.applyClient(id, by, author, { steps: msg.steps, base: msg.base, hash: msg.hash })
    if (!result.ok) {
      connection.sendStateless(JSON.stringify({ t: 'reject', cid: msg.cid, reason: 'The server could not apply that change.' }))
      connection.sendStateless(JSON.stringify({ t: 'resync', ...engine.snapshot(id) }))
      return
    }
    document.broadcastStateless(JSON.stringify({ t: 'steps', rev: result.rev, steps: msg.steps, hash: result.hash, by, author, cid: msg.cid }))
    if (result.conflict) connection.sendStateless(JSON.stringify({ t: 'resync', ...engine.snapshot(id) }))
  },

  extensions: [
    new Database({
      fetch: async ({ documentName }) => {
        const { kind, id } = parseName(documentName)
        if (!STORED_KINDS.has(kind)) return null
        const row = db.prepare('SELECT state FROM doc_state WHERE item_id = ?').get(id) as { state: Buffer } | undefined
        return row ? new Uint8Array(row.state) : null
      },
      store: async ({ documentName, state, document }) => {
        const { kind, id } = parseName(documentName)
        if (!STORED_KINDS.has(kind) || !getItem(id)) return
        // A person's typing goes into their version; an agent's change saved its own already.
        const editor = lastEditor.get(documentName)
        if (kind === 'code' && editor) {
          recordPersonEdit(id, filesOf(document as never), editor)
          lastEditor.delete(documentName)
        }
        db.prepare(
          `INSERT INTO doc_state (item_id, state, updated_at) VALUES (?, ?, ?)
           ON CONFLICT(item_id) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at`,
        ).run(id, Buffer.from(state), now())
        markItemEdited(id)
      },
    }),
  ],
})

setBroadcaster((documentName, payload) => hocuspocus.documents.get(documentName)?.broadcastStateless(payload))
sheets.onBroadcast((itemId, msg) => {
  hocuspocus.documents.get(`sheet.${itemId}`)?.broadcastStateless(JSON.stringify(msg))
})
decks.onBroadcast((itemId, msg) => {
  hocuspocus.documents.get(`deck.${itemId}`)?.broadcastStateless(JSON.stringify(msg))
})
words.onBroadcast((itemId, msg) => {
  hocuspocus.documents.get(`word.${itemId}`)?.broadcastStateless(JSON.stringify(msg))
})

/** Hocuspocus on our own HTTP server's /ws upgrades (same wiring as Hocuspocus' Server class). */
export function createWsUpgrade() {
  const ws = crossws({
    hooks: {
      open(peer) {
        const conn = hocuspocus.handleConnection(peer.websocket as never, peer.request as Request)
        ;(peer as unknown as { _hp: typeof conn })._hp = conn
        ;(peer.websocket as unknown as { on?: (e: string, cb: () => void) => void }).on?.('pong', () => conn.touch())
      },
      message(peer, message) {
        ;(peer as unknown as { _hp?: { handleMessage(d: Uint8Array): void } })._hp?.handleMessage(message.uint8Array())
      },
      close(peer, event) {
        ;(peer as unknown as { _hp?: { handleClose(e: { code?: number; reason?: string }): void } })._hp?.handleClose({
          code: event.code,
          reason: event.reason,
        })
      },
      error(peer, error) {
        console.error('[ws] error', peer.id, error)
      },
    },
  })
  return (req: IncomingMessage, socket: Duplex, head: Buffer) => ws.handleUpgrade(req, socket, head)
}
