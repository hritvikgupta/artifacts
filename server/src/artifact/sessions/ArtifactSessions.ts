/**
 * artifact's sessions (table artifact_sessions), each one pi conversation:
 * - a team chat's (`team`): one per chat (a document's, or the space's own: chat ''), made with the first @mention in it,
 *   never ended, for everyone who asks there;
 * - a person's own (`private`): the sessions of their Agent tab in a space, one per "New session", only theirs.
 */
import type { ConversationId } from '@earendil-works/pi-durable'
import { nanoid } from 'nanoid'
import { db, now } from '../../db.ts'
import type { ArtifactHarness } from '../runtime/ArtifactHarness.ts'

export type SessionRow = {
  id: string
  space_id: string
  kind: 'team' | 'private'
  chat: string | null
  user_id: string | null
  title: string
  conversation_id: ConversationId
  /** The newest message of its chat (or session) it has read. */
  read_until: number
  created_at: number
  updated_at: number
}

/** A private session as its owner's list shows it. */
export type SessionSummary = Pick<SessionRow, 'id' | 'title' | 'created_at' | 'updated_at'>

const summary = (s: SessionRow): SessionSummary => ({ id: s.id, title: s.title, created_at: s.created_at, updated_at: s.updated_at })

/** A session's name: its first message, on one line, cut at a word near 60 characters. */
export function titleOf(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim()
  if (line.length <= 60) return line
  const cut = line.slice(0, 60)
  return `${cut.slice(0, cut.lastIndexOf(' ') > 30 ? cut.lastIndexOf(' ') : 60)}…`
}

export class ArtifactSessions {
  constructor(private readonly harness: ArtifactHarness) {}

  get(id: string): SessionRow | null {
    return (db.prepare('SELECT * FROM artifact_sessions WHERE id = ?').get(id) as SessionRow | undefined) ?? null
  }

  /** A person's own session in a space, or null (another person's, another space's, or a chat's). */
  own(id: string, spaceId: string, userId: string): SessionRow | null {
    const s = this.get(id)
    return s && s.kind === 'private' && s.space_id === spaceId && s.user_id === userId ? s : null
  }

  /** A team chat's session, made with the first @mention in it. Callers make it one at a time per chat. */
  async team(spaceId: string, chat: string): Promise<SessionRow> {
    const found = db.prepare("SELECT * FROM artifact_sessions WHERE kind = 'team' AND space_id = ? AND chat = ?").get(spaceId, chat) as SessionRow | undefined
    if (found) return found
    return this.insert({ space_id: spaceId, kind: 'team', chat, user_id: null, title: '' })
  }

  /** A new session of a person's own. */
  async open(spaceId: string, userId: string, title: string): Promise<SessionSummary> {
    return summary(await this.insert({ space_id: spaceId, kind: 'private', chat: null, user_id: userId, title }))
  }

  /** A person's sessions in a space, the latest first. */
  mine(spaceId: string, userId: string): SessionSummary[] {
    const rows = db.prepare("SELECT * FROM artifact_sessions WHERE kind = 'private' AND space_id = ? AND user_id = ? ORDER BY updated_at DESC").all(spaceId, userId) as SessionRow[]
    return rows.map(summary)
  }

  /** The agent has read its chat up to `until`. */
  read(id: string, until: number): void {
    db.prepare('UPDATE artifact_sessions SET read_until = MAX(read_until, ?), updated_at = ? WHERE id = ?').run(until, now(), id)
  }

  /** Something was said in it. */
  touch(id: string): void {
    db.prepare('UPDATE artifact_sessions SET updated_at = ? WHERE id = ?').run(now(), id)
  }

  private async insert(s: Pick<SessionRow, 'space_id' | 'kind' | 'chat' | 'user_id' | 'title'>): Promise<SessionRow> {
    const conversation = await this.harness.create()
    const id = `as_${nanoid(12)}`
    const t = now()
    db.prepare(
      'INSERT INTO artifact_sessions (id, space_id, kind, chat, user_id, title, conversation_id, read_until, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)',
    ).run(id, s.space_id, s.kind, s.chat, s.user_id, s.title, conversation.id, t, t)
    return this.get(id)!
  }
}
