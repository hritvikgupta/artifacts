/**
 * The chats: each document in a space has its own, beside it, like a group chat about that document;
 * the space has one too, for what is not about any one document (item_id null). People @mention an
 * agent to hand it work (agents.ts delivers it); the agent answers in the same chat.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { deliverMention, setRecentLoader, visibleAgents } from './agents.ts'
import type { Actor } from './auth.ts'
import { anchorSummary, type ChatAnchor, type Selection } from './selection.ts'
import { ARTIFACT_AGENT_ID, db, now } from './db.ts'
import { emitSpace } from './events.ts'
import { getItem, roleIn, roleOf } from './spaces.ts'

export type Mention = { kind: 'user' | 'agent'; id: string; name: string }

export type ChatMessage = {
  id: string
  space_id: string
  author: { id: string; name: string; color: string; agent: string | null; agent_id: string | null; agent_kind: string | null }
  body: string
  mentions: Mention[]
  item_id: string | null
  /**
   * A message of a person's private session with the built-in agent (the Agent tab; artifact/sessions), not of a chat:
   * only they and the agent see it. `item_id` is then the item they had open when they wrote.
   */
  session_id: string | null
  /** What the writer had selected in the item, when they asked from the box over a selection. */
  anchor: ChatAnchor | null
  /** That selection as it was when the message was sent: what the element is and holds (selection.ts). */
  selection: Selection | null
  reply_to: string | null
  created_at: number
}

type Row = {
  id: string; space_id: string; user_id: string; agent_id: string | null; agent: string | null; body: string; mentions: string
  item_id: string | null; session_id: string | null; anchor: string | null; selection: string | null; reply_to: string | null; created_at: number; user_name: string; user_color: string; agent_kind: string | null
}

const SELECT = `SELECT m.*, u.name AS user_name, u.color AS user_color, k.kind AS agent_kind
  FROM messages m JOIN users u ON u.id = m.user_id LEFT JOIN api_keys k ON k.id = m.agent_id`

const toMessage = (r: Row): ChatMessage & { user_id: string } => ({
  id: r.id,
  space_id: r.space_id,
  user_id: r.user_id,
  author: { id: r.user_id, name: r.user_name, color: r.user_color, agent: r.agent, agent_id: r.agent_id, agent_kind: r.agent_kind },
  body: r.body,
  mentions: JSON.parse(r.mentions),
  item_id: r.item_id,
  session_id: r.session_id,
  anchor: r.anchor ? (JSON.parse(r.anchor) as ChatAnchor) : null,
  selection: r.selection ? (JSON.parse(r.selection) as Selection) : r.anchor ? { summary: anchorSummary(JSON.parse(r.anchor) as ChatAnchor), anchor: JSON.parse(r.anchor) as ChatAnchor } : null,
  reply_to: r.reply_to,
  created_at: r.created_at,
})

const clampLimit = (limit: number | undefined) => Math.min(Math.max(limit ?? 50, 1), 200)

/** One chat's messages oldest first (a document's, or the space's own when `itemId` is null): the latest `limit`, or the `limit` before `before`. */
export function listMessages(spaceId: string, itemId: string | null, opts: { before?: number; limit?: number } = {}) {
  const rows = db
    .prepare(`${SELECT} WHERE m.space_id = ? AND m.item_id IS ? AND m.session_id IS NULL AND m.created_at < ? ORDER BY m.created_at DESC LIMIT ?`)
    .all(spaceId, itemId, opts.before ?? Number.MAX_SAFE_INTEGER, clampLimit(opts.limit)) as Row[]
  return rows.reverse().map(toMessage)
}

/** Everything said in one chat after `after` and up to `until`, oldest first. */
export function chatSince(spaceId: string, itemId: string | null, after: number, until: number) {
  const rows = db.prepare(`${SELECT} WHERE m.space_id = ? AND m.item_id IS ? AND m.session_id IS NULL AND m.created_at > ? AND m.created_at <= ? ORDER BY m.created_at`).all(spaceId, itemId, after, until) as Row[]
  return rows.map(toMessage)
}

/** A private session's messages oldest first: the latest `limit`, or the `limit` before `before`. */
export function sessionMessages(sessionId: string, opts: { before?: number; limit?: number } = {}) {
  const rows = db
    .prepare(`${SELECT} WHERE m.session_id = ? AND m.created_at < ? ORDER BY m.created_at DESC LIMIT ?`)
    .all(sessionId, opts.before ?? Number.MAX_SAFE_INTEGER, clampLimit(opts.limit)) as Row[]
  return rows.reverse().map(toMessage)
}

/** Everything said in a private session after `after` and up to `until`, oldest first. */
export function sessionSince(sessionId: string, after: number, until: number) {
  const rows = db.prepare(`${SELECT} WHERE m.session_id = ? AND m.created_at > ? AND m.created_at <= ? ORDER BY m.created_at`).all(sessionId, after, until) as Row[]
  return rows.map(toMessage)
}

export function getMessage(id: string) {
  const row = db.prepare(`${SELECT} WHERE m.id = ?`).get(id) as Row | undefined
  return row ? toMessage(row) : null
}

// An agent handed a mention gets the conversation before it in the same chat, for context.
setRecentLoader((spaceId, itemId, before) => listMessages(spaceId, itemId, { before, limit: 15 }).map((m) => ({ ...m, author: { name: m.author.name, agent: m.author.agent } })))

/**
 * Posts a message. A person's @mentions of agents in the space go to those agents' inboxes; an
 * agent's own mentions are only text (agents don't set each other off). An agent working on a
 * mention answers it unless it says otherwise.
 *
 * With `session_id` (a private session of the person's own, which the caller checked), it is the person's request to
 * the built-in agent there: it goes to the agent without an @mention, and only a notice of it goes out on the space's
 * channel. A reply to a session's message is in that session too.
 */
export function postMessage(actor: Actor, spaceId: string, input: { body: string; mentions?: Array<{ kind: 'user' | 'agent'; id: string }>; item_id?: string; reply_to?: string; anchor?: ChatAnchor; selection?: Selection; session_id?: string }) {
  const body = input.body.trim()
  if (!body) throw new HTTPException(400, { message: 'A message needs some text.' })
  if (body.length > 8000) throw new HTTPException(400, { message: 'A message is at most 8,000 characters.' })
  const replyTo = input.reply_to ?? actor.task?.messageId ?? null
  const answering = replyTo ? (db.prepare('SELECT item_id, session_id FROM messages WHERE id = ? AND space_id = ?').get(replyTo, spaceId) as { item_id: string | null; session_id: string | null } | undefined) : null
  if (replyTo && !answering) throw new HTTPException(400, { message: `No message ${replyTo} in this space.` })
  const sessionId = input.session_id ?? answering?.session_id ?? null
  // A reply goes in the chat of the message it answers.
  const itemId = input.item_id ?? answering?.item_id ?? null
  if (itemId && getItem(itemId)?.space_id !== spaceId) throw new HTTPException(400, { message: `No item ${itemId} in this space.` })
  if (input.anchor && !itemId) throw new HTTPException(400, { message: 'A selection is in an item: send its item_id with it.' })

  // A person @mentions only the agents they are shown: the space's owner any, others their own (if they can edit).
  const agents = visibleAgents(spaceId, actor, roleOf(spaceId, actor))
  const mentions: Mention[] = []
  // A person's message in their private session is for the built-in agent, asked or not.
  if (sessionId && !actor.agentId) mentions.push({ kind: 'agent', id: ARTIFACT_AGENT_ID, name: 'artifact' })
  for (const m of sessionId ? [] : (input.mentions ?? [])) {
    if (mentions.some((x) => x.kind === m.kind && x.id === m.id)) continue
    if (m.kind === 'agent') {
      const a = agents.find((x) => x.id === m.id)
      if (!a) throw new HTTPException(403, { message: 'You can @mention your own agents in this space (with edit access), and the space’s owner any of its agents.' })
      mentions.push({ kind: 'agent', id: a.id, name: a.name })
    } else {
      const u = db.prepare('SELECT id, name FROM users WHERE id = ?').get(m.id) as { id: string; name: string } | undefined
      if (!u || !roleIn(spaceId, u.id)) throw new HTTPException(400, { message: 'That person is not in this space.' })
      mentions.push({ kind: 'user', id: u.id, name: u.name })
    }
  }

  // What was selected, looked up by the caller (routes/chat.ts) in the item before the message is saved.
  const selection = input.anchor ? (input.selection ?? { summary: anchorSummary(input.anchor), anchor: input.anchor }) : null
  const id = `m_${nanoid(12)}`
  db.prepare(
    `INSERT INTO messages (id, space_id, user_id, agent_id, agent, body, mentions, item_id, session_id, anchor, selection, reply_to, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, spaceId, actor.user.id, actor.agentId ?? null, actor.agent, body, JSON.stringify(mentions), itemId, sessionId, input.anchor ? JSON.stringify(input.anchor) : null, selection ? JSON.stringify(selection) : null, replyTo, now())
  const message = getMessage(id)!
  emitSpace(spaceId, sessionId ? { type: 'session', sessionId } : { type: 'chat', message })
  if (!actor.agentId) {
    const asked = mentions.filter((m) => m.kind === 'agent').map((m) => m.id)
    if (asked.length) deliverMention(asked, message)
  }
  return message
}
