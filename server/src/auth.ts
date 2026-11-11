import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import bcrypt from 'bcryptjs'
import type { Context, MiddlewareHandler } from 'hono'
import { getCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { DATA_DIR, db, now } from './db.ts'
import { actorFromTask } from './agents.ts'
import { trackSignup } from './analytics.ts'

export type User = { id: string; email: string; name: string; color: string }
/**
 * Who is acting: a person in the browser, or an agent holding that person's API key. An agent has
 * its own membership in each space (`agentId`); `agent` is its name, shown on what it does.
 */
export type Actor = {
  user: User
  agent: string | null
  agentId?: string | null
  /** Working on one @mention: that space only, at most `cap` (the asker's role there). */
  task?: { spaceId: string; cap: 'view' | 'comment' | 'edit' | 'owner'; messageId: string; requesterId: string }
}

/**
 * Whose eyes a page is drawn with for an agent's picture of it: on an @mention, the person who
 * asked (the agent holds what they hold there; its own account, the built-in agent's above all,
 * may be in no space at all); otherwise the agent's owner.
 */
export function viewerOf(actor: Actor): string {
  return actor.task?.requesterId ?? actor.user.id
}

export const SESSION_COOKIE = 'folio_session'
const SESSION_TTL = 30 * 24 * 3600 * 1000
const COLORS = ['#2563eb', '#16a34a', '#db2777', '#ea580c', '#7c3aed', '#0891b2', '#ca8a04', '#dc2626']

const secretFile = path.join(DATA_DIR, 'secret')
if (!fs.existsSync(secretFile)) fs.writeFileSync(secretFile, crypto.randomBytes(32).toString('hex'))
const SECRET = fs.readFileSync(secretFile, 'utf8').trim()

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex')

export function publicUser(row: { id: string; email: string; name: string; color: string }): User {
  return { id: row.id, email: row.email, name: row.name, color: row.color }
}

export function getUser(id: string): User | null {
  const row = db.prepare('SELECT id, email, name, color FROM users WHERE id = ?').get(id) as User | undefined
  return row ? publicUser(row) : null
}

export async function createUser(email: string, name: string, password: string): Promise<User> {
  const normalized = email.trim().toLowerCase()
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(normalized)) {
    throw new HTTPException(409, { message: 'An account with this email already exists.' })
  }
  const count = (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n
  const user = { id: `u_${nanoid(12)}`, email: normalized, name: name.trim(), color: COLORS[count % COLORS.length] }
  db.prepare('INSERT INTO users (id, email, name, password_hash, color, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    user.id, user.email, user.name, await bcrypt.hash(password, 10), user.color, now(),
  )
  trackSignup(user, 'email')
  return user
}

/**
 * The person a Google account signs in as: the one it signed in as before; else the account with its email (Google
 * checked the email is theirs), now linked to it; else a new account, with a random password nobody knows.
 */
export async function userFromGoogle(google: { sub: string; email: string; name: string }): Promise<User> {
  const linked = db.prepare('SELECT id, email, name, color FROM users WHERE google_id = ?').get(google.sub) as User | undefined
  if (linked) return publicUser(linked)
  const email = google.email.trim().toLowerCase()
  const same = db.prepare('SELECT id, email, name, color FROM users WHERE email = ?').get(email) as User | undefined
  if (same) {
    db.prepare('UPDATE users SET google_id = ? WHERE id = ?').run(google.sub, same.id)
    return publicUser(same)
  }
  const count = (db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number }).n
  const user = { id: `u_${nanoid(12)}`, email, name: google.name.trim().slice(0, 80) || email.split('@')[0], color: COLORS[count % COLORS.length] }
  db.prepare('INSERT INTO users (id, email, name, password_hash, color, created_at, google_id) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    user.id, user.email, user.name, await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10), user.color, now(), google.sub,
  )
  trackSignup(user, 'google')
  return user
}

export async function verifyPassword(email: string, password: string): Promise<User | null> {
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase()) as
    | (User & { password_hash: string })
    | undefined
  if (!row || !(await bcrypt.compare(password, row.password_hash))) return null
  return publicUser(row)
}

export function createSession(userId: string): string {
  const token = crypto.randomBytes(32).toString('base64url')
  db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
    token, userId, now(), now() + SESSION_TTL,
  )
  return token
}

export function deleteSession(token: string) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token)
}

export function userFromSession(token: string | undefined): User | null {
  if (!token) return null
  const row = db.prepare('SELECT user_id, expires_at FROM sessions WHERE token = ?').get(token) as
    | { user_id: string; expires_at: number }
    | undefined
  if (!row || row.expires_at < now()) return null
  return getUser(row.user_id)
}

// ---- API keys (agents) ----

export const AGENT_KINDS = ['claude_code', 'codex', 'other'] as const
export type AgentKind = (typeof AGENT_KINDS)[number]

export function createApiKey(userId: string, name: string, kind: AgentKind = 'other') {
  const key = `fk_${crypto.randomBytes(24).toString('base64url')}`
  const id = `k_${nanoid(10)}`
  db.prepare('INSERT INTO api_keys (id, user_id, name, key_hash, prefix, created_at, kind) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
    id, userId, name.trim() || 'Agent', sha256(key), key.slice(0, 10), now(), kind,
  )
  return { id, key }
}

/** A person's agent keys, each with the spaces it was added to (all it sees) and its role there. */
export function listApiKeys(userId: string) {
  const keys = db
    .prepare(
      `SELECT k.id, k.name, k.kind, k.prefix, k.created_at, k.last_used_at,
        (SELECT COUNT(*) FROM agent_members a WHERE a.agent_id = k.id) AS space_count
       FROM api_keys k WHERE k.user_id = ? ORDER BY k.created_at DESC`,
    )
    .all(userId) as Array<{ id: string }>
  const spaces = db
    .prepare('SELECT a.agent_id, a.space_id, a.role FROM agent_members a JOIN api_keys k ON k.id = a.agent_id WHERE k.user_id = ? ORDER BY a.joined_at')
    .all(userId) as Array<{ agent_id: string; space_id: string; role: string }>
  return keys.map((k) => ({ ...k, spaces: spaces.filter((s) => s.agent_id === k.id).map(({ space_id, role }) => ({ space_id, role })) }))
}

export function deleteApiKey(userId: string, id: string) {
  db.prepare('DELETE FROM api_keys WHERE id = ? AND user_id = ?').run(id, userId)
}

/** Who a bearer key stands for: an agent's own key (fk_) or a key for one @mention (ft_). */
export function actorFromApiKey(key: string | undefined): (Actor & { keyName: string }) | null {
  if (key?.startsWith('ft_')) {
    const task = actorFromTask(key)
    return task ? { ...task, keyName: task.agent ?? '' } : null
  }
  if (!key?.startsWith('fk_')) return null
  const row = db.prepare('SELECT id, user_id, name FROM api_keys WHERE key_hash = ?').get(sha256(key)) as
    | { id: string; user_id: string; name: string }
    | undefined
  if (!row) return null
  const user = getUser(row.user_id)
  if (!user) return null
  db.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?').run(now(), row.id)
  return { user, agent: row.name, agentId: row.id, keyName: row.name }
}

/** A value derived from `text` with the server's secret: the same text gives the same value, and nobody can work back from it. */
export const signed = (text: string) => crypto.createHmac('sha256', SECRET).update(text).digest('base64url')

// ---- WebSocket tokens: short-lived, signed, so the browser never needs the session cookie in JS ----

export function issueWsToken(userId: string): string {
  const body = `${userId}.${now() + 12 * 3600 * 1000}`
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url')
  return `${body}.${sig}`
}

export function verifyWsToken(token: string): User | null {
  const [userId, exp, sig] = token.split('.')
  if (!userId || !exp || !sig) return null
  const expected = crypto.createHmac('sha256', SECRET).update(`${userId}.${exp}`).digest('base64url')
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null
  if (Number(exp) < now()) return null
  return getUser(userId)
}

// ---- Hono middleware ----

declare module 'hono' {
  interface ContextVariableMap {
    actor: Actor | null
  }
}

export const resolveActor: MiddlewareHandler = async (c, next) => {
  const bearer = c.req.header('authorization')?.replace(/^Bearer\s+/i, '')
  const fromKey = actorFromApiKey(bearer)
  if (fromKey) c.set('actor', { user: fromKey.user, agent: fromKey.agent, agentId: fromKey.agentId, task: fromKey.task })
  else {
    const user = userFromSession(getCookie(c, SESSION_COOKIE))
    c.set('actor', user ? { user, agent: null } : null)
  }
  await next()
}

export function requireActor(c: Context): Actor {
  const actor = c.get('actor')
  if (!actor) throw new HTTPException(401, { message: 'Sign in first.' })
  return actor
}
