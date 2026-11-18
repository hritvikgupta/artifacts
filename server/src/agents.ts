/**
 * Agents as members of spaces, and the work people hand them in the chat.
 *
 * An agent is an API key with a name and a kind (Claude Code, Codex, other). It joins a space like a
 * person, with a role of its own, and never holds more than its owner does there.
 *
 * An @mention of an agent in a space's chat lands in its inbox. The Folio helper on its owner's
 * computer listens (`openStream`), runs the agent on it and posts the answer. Each mention comes
 * with a task key: the agent works on it with that key, which reaches only that space and allows
 * only what the person who asked may do there, so nobody gets an agent to do what they could not.
 */
import crypto from 'node:crypto'
import { HTTPException } from 'hono/http-exception'
import type { Actor, User } from './auth.ts'
import { ARTIFACT_AGENT_ID, ARTIFACT_OWNER_ID, db, now } from './db.ts'
import { emitSpace } from './events.ts'
import { helperConnected, helperDisconnected, isOnline, setWorking, statusIn } from './presence.ts'
import type { Selection } from './selection.ts'
import { agentRoleIn, atLeast, getItem, getSpace, type Role, roleIn } from './spaces.ts'

const RANK: Record<Role, number> = { view: 0, comment: 1, edit: 2, owner: 3 }
const lower = (a: Role, b: Role): Role => (RANK[a] <= RANK[b] ? a : b)
const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex')

export type AgentRow = { id: string; user_id: string; name: string; kind: string }

export function getAgent(id: string): AgentRow | null {
  return (db.prepare('SELECT id, user_id, name, kind FROM api_keys WHERE id = ?').get(id) as AgentRow | undefined) ?? null
}

// ---- membership ----

export type SpaceAgent = {
  id: string
  name: string
  kind: string
  role: Role
  owner: { id: string; name: string; color: string }
  joined_at: number
  status: ReturnType<typeof statusIn>
}

/** The agents in a space, with the role each holds now and where it is. */
export function listSpaceAgents(spaceId: string): SpaceAgent[] {
  const rows = db
    .prepare(
      `SELECT k.id, k.name, k.kind, a.joined_at, u.id AS owner_id, u.name AS owner_name, u.color AS owner_color
       FROM agent_members a JOIN api_keys k ON k.id = a.agent_id JOIN users u ON u.id = k.user_id
       WHERE a.space_id = ? ORDER BY a.joined_at`,
    )
    .all(spaceId) as Array<{ id: string; name: string; kind: string; joined_at: number; owner_id: string; owner_name: string; owner_color: string }>
  const members = rows.flatMap((r) => {
    const role = agentRoleIn(spaceId, r.id, r.owner_id)
    if (!role) return []
    return [{
      id: r.id, name: r.name, kind: r.kind, role, joined_at: r.joined_at,
      owner: { id: r.owner_id, name: r.owner_name, color: r.owner_color },
      status: statusIn(r.id, spaceId),
    }]
  })
  // The built-in agent is in every space, first; it works with each asker's own access (shown as edit, its most).
  const builtIn: SpaceAgent = {
    id: ARTIFACT_AGENT_ID, name: 'artifact', kind: 'artifact', role: 'edit', joined_at: 0,
    owner: { id: ARTIFACT_OWNER_ID, name: 'Artifacts', color: '#3764e0' },
    status: statusIn(ARTIFACT_AGENT_ID, spaceId),
  }
  return [builtIn, ...members]
}

/** A person adds one of their own agents to a space they can edit, at most with their own role. */
export function addAgent(spaceId: string, user: User, agentId: string, role: Role) {
  if (agentId === ARTIFACT_AGENT_ID) throw new HTTPException(400, { message: 'artifact is built in: it is in every space already.' })
  const agent = getAgent(agentId)
  if (!agent || agent.user_id !== user.id) throw new HTTPException(404, { message: 'That is not one of your agents.' })
  const mine = roleIn(spaceId, user.id)
  if (!atLeast(mine, 'edit')) throw new HTTPException(403, { message: 'Adding an agent needs edit access to the space.' })
  if (role === 'owner') throw new HTTPException(400, { message: 'An agent can view, comment or edit; a space has one owner.' })
  db.prepare(
    `INSERT INTO agent_members (space_id, agent_id, role, added_by, joined_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(space_id, agent_id) DO UPDATE SET role = excluded.role`,
  ).run(spaceId, agentId, lower(role, mine!), user.id, now())
  emitSpace(spaceId, { type: 'agents' })
}

/** The space's owner, or the agent's owner, changes its role or takes it out (`null`). */
export function setAgentRole(spaceId: string, user: User, agentId: string, role: Role | null) {
  if (agentId === ARTIFACT_AGENT_ID) throw new HTTPException(400, { message: 'artifact is built in: it works with each person’s own access and is not set or removed.' })
  const agent = getAgent(agentId)
  const mine = roleIn(spaceId, user.id)
  if (!agent || (mine !== 'owner' && agent.user_id !== user.id)) {
    throw new HTTPException(403, { message: 'Only the space’s owner or the agent’s owner changes its access.' })
  }
  if (role === 'owner') throw new HTTPException(400, { message: 'An agent can view, comment or edit; a space has one owner.' })
  if (role === null) db.prepare('DELETE FROM agent_members WHERE space_id = ? AND agent_id = ?').run(spaceId, agentId)
  else db.prepare('UPDATE agent_members SET role = ? WHERE space_id = ? AND agent_id = ?').run(role, spaceId, agentId)
  emitSpace(spaceId, { type: 'agents' })
}

// ---- task keys: one per @mention ----

const TASK_HOURS = 2

/** A key for working on one mention: this space only, at most what `requester` may do in it. */
function issueTask(agentId: string, spaceId: string, messageId: string, requesterId: string) {
  const token = `ft_${crypto.randomBytes(24).toString('base64url')}`
  db.prepare(
    `INSERT INTO agent_tasks (token_hash, agent_id, space_id, message_id, requester_id, expires_at) VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(sha256(token), agentId, spaceId, messageId, requesterId, now() + TASK_HOURS * 3600_000)
  return token
}

type TaskRow = { agent_id: string; space_id: string; message_id: string; requester_id: string }

/** The actor a task key stands for, or null when it is unknown or expired. */
export function actorFromTask(token: string): Actor | null {
  const row = db.prepare('SELECT * FROM agent_tasks WHERE token_hash = ? AND expires_at > ?').get(sha256(token), now()) as TaskRow | undefined
  return actorFromTaskRow(row)
}

function actorFromTaskRow(row: TaskRow | undefined): Actor | null {
  const agent = row && getAgent(row.agent_id)
  const owner = agent && (db.prepare('SELECT id, email, name, color FROM users WHERE id = ?').get(agent.user_id) as User | undefined)
  if (!row || !agent || !owner) return null
  const requesterRole = roleIn(row.space_id, row.requester_id)
  if (!requesterRole) return null
  return { user: owner, agent: agent.name, agentId: agent.id, task: { spaceId: row.space_id, cap: requesterRole, messageId: row.message_id, requesterId: row.requester_id } }
}

// ---- inbox and the helper's stream ----

export type Mention = {
  message: ChatMessageLike
  space: { id: string; title: string }
  item: { id: string; title: string; type: string } | null
  /** What the person had selected in the item when they asked (the ask box over a selection): what it is and holds; else null. */
  selection: Selection | null
  from: { id: string; name: string; role: Role }
  /** The chat before it, oldest first. */
  recent: ChatMessageLike[]
  /** The key to work on it with (see above). */
  task_key: string
}
export type ChatMessageLike = { id: string; space_id: string; author: { name: string; agent: string | null }; body: string; created_at: number; item_id: string | null; session_id?: string | null; selection?: Selection | null }

type Stream = { send: (event: string, data: unknown) => void }
const streams = new Map<string, Set<Stream>>()

let loadRecent: (spaceId: string, itemId: string | null, before: number) => ChatMessageLike[] = () => []
/** chat.ts hands over how to read the chat (it imports this module, not the other way round). */
export function setRecentLoader(fn: typeof loadRecent) {
  loadRecent = fn
}

function mentionFor(agentId: string, message: ChatMessageLike & { user_id: string }): Mention | null {
  const space = getSpace(message.space_id)
  const role = roleIn(message.space_id, message.user_id)
  const from = db.prepare('SELECT id, name FROM users WHERE id = ?').get(message.user_id) as { id: string; name: string } | undefined
  if (!space || !role || !from || (agentId !== ARTIFACT_AGENT_ID && !agentRoleIn(space.id, agentId, getAgent(agentId)!.user_id))) return null
  const item = message.item_id ? getItem(message.item_id) : null
  return {
    message,
    space: { id: space.id, title: space.title },
    item: item ? { id: item.id, title: item.title, type: item.type } : null,
    selection: item ? (message.selection ?? null) : null,
    from: { ...from, role },
    // A private session's message (the built-in agent's only) has no chat around it.
    recent: message.session_id ? [] : loadRecent(space.id, message.item_id, message.created_at),
    task_key: issueTask(agentId, space.id, message.id, from.id),
  }
}

/** Puts a mention in each agent's inbox and hands it to their helper if it is listening. */
let runBuiltIn: (m: Mention) => void = () => {}
/** artifact.ts hands over how Folio runs its built-in agent. */
export function setBuiltInRunner(fn: typeof runBuiltIn) {
  runBuiltIn = fn
}

export function deliverMention(agentIds: string[], message: ChatMessageLike & { user_id: string }) {
  for (const agentId of agentIds) {
    db.prepare('INSERT OR IGNORE INTO agent_inbox (message_id, agent_id, status, updated_at) VALUES (?, ?, ?, ?)').run(message.id, agentId, 'waiting', now())
    // The built-in agent runs here, not on someone's computer.
    if (agentId === ARTIFACT_AGENT_ID) {
      const mention = mentionFor(agentId, message)
      if (mention) runBuiltIn(mention)
      continue
    }
    const listeners = streams.get(agentId)
    if (!listeners?.size) continue
    const mention = mentionFor(agentId, message)
    if (mention) for (const s of listeners) s.send('mention', mention)
  }
}

/** The helper connected: it is online, and gets every mention still waiting. */
export function openStream(agentId: string, stream: Stream, readMessage: (id: string) => (ChatMessageLike & { user_id: string }) | null) {
  let set = streams.get(agentId)
  if (!set) streams.set(agentId, (set = new Set()))
  set.add(stream)
  helperConnected(agentId)
  for (const mention of pendingMentions(agentId, readMessage)) stream.send('mention', mention)
  return () => {
    set!.delete(stream)
    helperDisconnected(agentId)
  }
}

/** The mentions an agent has not finished (waiting, or working when its helper or Artifacts stopped), oldest first. */
export function pendingMentions(agentId: string, readMessage: (id: string) => (ChatMessageLike & { user_id: string }) | null): Mention[] {
  const waiting = db
    .prepare("SELECT i.message_id FROM agent_inbox i JOIN messages m ON m.id = i.message_id WHERE i.agent_id = ? AND i.status IN ('waiting', 'working') ORDER BY m.created_at")
    .all(agentId) as Array<{ message_id: string }>
  return waiting.flatMap((w) => {
    const message = readMessage(w.message_id)
    const mention = message && mentionFor(agentId, message)
    return mention ? [mention] : []
  })
}

/**
 * The built-in agent working on one request (`messageId`): as its task key stands for it (actorFromTask), from the
 * request itself, with the asker's access in that space now; null once the request or the asker's access is gone.
 */
export function builtInActor(messageId: string): Actor | null {
  const m = db.prepare('SELECT space_id, user_id FROM messages WHERE id = ?').get(messageId) as { space_id: string; user_id: string } | undefined
  return m ? actorFromTaskRow({ agent_id: ARTIFACT_AGENT_ID, space_id: m.space_id, message_id: messageId, requester_id: m.user_id }) : null
}

export const INBOX_STATUSES = ['working', 'done', 'failed'] as const

/** A change on a request in a private session goes out only as a notice of the session (see SpaceEvent `session`). */
const sessionOf = (messageId: string) => (db.prepare('SELECT session_id FROM messages WHERE id = ?').get(messageId) as { session_id: string | null } | undefined)?.session_id ?? null

/** The helper started, finished or gave up on a mention. */
export function setInboxStatus(agentId: string, messageId: string, status: (typeof INBOX_STATUSES)[number], note?: string) {
  const row = db
    .prepare('SELECT i.status, m.space_id FROM agent_inbox i JOIN messages m ON m.id = i.message_id WHERE i.agent_id = ? AND i.message_id = ?')
    .get(agentId, messageId) as { status: string; space_id: string } | undefined
  if (!row) throw new HTTPException(404, { message: `No mention ${messageId} in this agent's inbox.` })
  db.prepare('UPDATE agent_inbox SET status = ?, note = ?, updated_at = ? WHERE agent_id = ? AND message_id = ?').run(status, note ?? null, now(), agentId, messageId)
  setWorking(agentId, row.space_id, status === 'working')
  const sessionId = sessionOf(messageId)
  emitSpace(row.space_id, sessionId ? { type: 'session', sessionId } : { type: 'inbox', messageId, agentId, status })
}

/**
 * Where each mention in a space stands, for the chat's "working…" and "offline" notes: the chats', and `viewerId`'s own
 * private sessions' (`sessionId`: that session's only).
 */
export function inboxFor(spaceId: string, viewerId: string, sessionId?: string) {
  const rows = db
    .prepare(
      `SELECT i.message_id, i.agent_id, i.status, i.note, i.updated_at FROM agent_inbox i JOIN messages m ON m.id = i.message_id
       WHERE m.space_id = ? AND m.created_at > ? AND ${sessionId ? 'm.session_id = ? AND m.user_id = ?' : 'm.session_id IS NULL'}`,
    )
    .all(...[spaceId, now() - 7 * 86400_000, ...(sessionId ? [sessionId, viewerId] : [])]) as Array<{ message_id: string; agent_id: string; status: string; note: string | null; updated_at: number }>
  return rows.map((r) => ({ ...r, steps: r.status === 'working' ? (activity.get(r.message_id) ?? []) : [] }))
}

// ---- what the built-in agent is doing on a mention, step by step, while it works ----

/** A tool call and whether it worked (`ok` null while it runs), or with `say` what the agent said it is doing next. */
export type Step = { tool: string; ok: boolean | null; say?: string }
const activity = new Map<string, Step[]>()

/** The steps so far on a mention: shown under it in the chat (or the private session) as they happen. */
export function setActivity(spaceId: string, messageId: string, agentId: string, steps: Step[], sessionId?: string | null) {
  activity.set(messageId, steps)
  emitSpace(spaceId, sessionId ? { type: 'session', sessionId } : { type: 'activity', messageId, agentId, steps })
}

export function clearActivity(messageId: string) {
  activity.delete(messageId)
}

/**
 * The space's agents that `actor` is shown and may @mention: the space's owner sees every agent in
 * it; anyone else who can edit sees only their own agents (another person's agent is theirs, not
 * shared with the space's people); people who can only view or comment see none. Agents see all.
 */
export function visibleAgents(spaceId: string, actor: Actor, role: Role | null): SpaceAgent[] {
  const all = listSpaceAgents(spaceId)
  if (actor.agentId || role === 'owner') return all
  if (!role) return []
  // Everyone in the space has the built-in agent; people who can edit also have their own agents.
  return all.filter((a) => a.id === ARTIFACT_AGENT_ID || (atLeast(role, 'edit') && a.owner.id === actor.user.id))
}

export const agentIsListening = isOnline
