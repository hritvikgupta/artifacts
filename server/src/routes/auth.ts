/** Accounts, sessions, WebSocket tokens and agent API keys. */
import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { agentIsListening } from '../agents.ts'
import {
  AGENT_KINDS, createApiKey, createSession, createUser, deleteApiKey, deleteSession, issueWsToken, listApiKeys, requireActor,
  SESSION_COOKIE, signed, userFromGoogle, verifyPassword,
  type User,
} from '../auth.ts'
import { db, now } from '../db.ts'
import { googleFinish, googleReady, googleStart } from '../google.ts'
import { body } from './util.ts'

export const auth = new Hono()

const cookieOpts = { httpOnly: true, sameSite: 'Lax' as const, path: '/', maxAge: 30 * 24 * 3600 }

/** The signed-in person as the app keeps them: who they are and the notices they have closed. */
function me(user: User) {
  const closed = db.prepare('SELECT notice_id FROM notices_closed WHERE user_id = ?').all(user.id) as Array<{ notice_id: string }>
  return { ...user, closed_notices: closed.map((r) => r.notice_id) }
}

auth.post('/auth/signup', async (c) => {
  const b = await body(c, z.object({ email: z.email(), name: z.string().min(1).max(80), password: z.string().min(8, 'at least 8 characters') }))
  const user = await createUser(b.email, b.name, b.password)
  setCookie(c, SESSION_COOKIE, createSession(user.id), cookieOpts)
  return c.json(me(user))
})

auth.post('/auth/login', async (c) => {
  const b = await body(c, z.object({ email: z.string(), password: z.string() }))
  const user = await verifyPassword(b.email, b.password)
  if (!user) throw new HTTPException(401, { message: 'Wrong email or password.' })
  setCookie(c, SESSION_COOKIE, createSession(user.id), cookieOpts)
  return c.json(me(user))
})

auth.post('/auth/logout', (c) => {
  const token = getCookie(c, SESSION_COOKIE)
  if (token) deleteSession(token)
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
  return c.json({ ok: true })
})

/** Which ways to sign in there are besides email and password. */
auth.get('/auth/providers', (c) => c.json({ google: googleReady() }))

/** Where to go after signing in: a page of this app (never another site), else Home. */
const nextPage = (next: string | undefined) => (next && /^\/(?![/\\])/.test(next) ? next : '/home')
const backToLogin = (next: string, error: string) => `/login?next=${encodeURIComponent(next)}&error=${encodeURIComponent(error)}`

/** What the Google callback checks: the state it was sent with, the PKCE verifier and the page to go back to, signed. */
const GOOGLE_COOKIE = 'folio_google'
const googleCookieOpts = { httpOnly: true, sameSite: 'Lax' as const, path: '/api/auth/google', maxAge: 600 }

/** Signing in with Google: off to Google to choose an account. */
auth.get('/auth/google', async (c) => {
  const next = nextPage(c.req.query('next'))
  if (!googleReady()) return c.redirect(backToLogin(next, 'Signing in with Google is not set up here.'))
  const { url, state, verifier } = await googleStart()
  const value = Buffer.from(JSON.stringify({ state, verifier, next })).toString('base64url')
  setCookie(c, GOOGLE_COOKIE, `${value}.${signed(value)}`, googleCookieOpts)
  return c.redirect(url)
})

/** Back from Google: the account checked, the person signed in (or their account made), and on to where they were going. */
auth.get('/auth/google/callback', async (c) => {
  const raw = getCookie(c, GOOGLE_COOKIE) ?? ''
  deleteCookie(c, GOOGLE_COOKIE, { path: googleCookieOpts.path })
  const [value, signature] = raw.split('.')
  const saved = value && signature === signed(value) ? (JSON.parse(Buffer.from(value, 'base64url').toString()) as { state: string; verifier: string; next: string }) : null
  const next = nextPage(saved?.next)
  if (c.req.query('error')) return c.redirect(backToLogin(next, c.req.query('error') === 'access_denied' ? 'Signing in with Google was cancelled.' : `Google said: ${c.req.query('error')}`))
  const code = c.req.query('code')
  if (!saved || !code || c.req.query('state') !== saved.state) return c.redirect(backToLogin(next, 'That Google sign-in had expired. Try again.'))
  try {
    const user = await userFromGoogle(await googleFinish(code, saved.verifier))
    setCookie(c, SESSION_COOKIE, createSession(user.id), cookieOpts)
    return c.redirect(next)
  } catch (err) {
    return c.redirect(backToLogin(next, `Signing in with Google failed: ${(err as Error).message}`))
  }
})

/** Who is signed in, and the notices (the getting-started guide, updates) they have closed. */
auth.get('/me', (c) => c.json(me(requireActor(c).user)))
auth.get('/ws-token', (c) => c.json({ token: issueWsToken(requireActor(c).user.id) }))

/** Agents (their keys) are made and revoked by their owner in the browser, never by an agent. */
const person = (c: Parameters<typeof requireActor>[0]) => {
  const actor = requireActor(c)
  if (actor.agentId) throw new HTTPException(403, { message: 'Agents and their keys are managed by their owner, in Artifacts settings.' })
  return actor
}

/** A notice closed for good, on every device. */
auth.post('/me/notices/:id/close', (c) => {
  const id = c.req.param('id')
  if (!/^[a-z0-9-]{1,80}$/.test(id)) throw new HTTPException(400, { message: 'No such notice.' })
  db.prepare('INSERT OR IGNORE INTO notices_closed (user_id, notice_id, closed_at) VALUES (?, ?, ?)').run(person(c).user.id, id, now())
  return c.json({ ok: true })
})

auth.get('/keys', (c) => c.json(listApiKeys(person(c).user.id).map((k) => ({ ...(k as { id: string }), online: agentIsListening((k as { id: string }).id) }))))
auth.post('/keys', async (c) => {
  const b = await body(c, z.object({ name: z.string().min(1).max(60), kind: z.enum(AGENT_KINDS).optional() }))
  return c.json(createApiKey(person(c).user.id, b.name, b.kind))
})
auth.delete('/keys/:id', (c) => {
  deleteApiKey(person(c).user.id, c.req.param('id'))
  return c.json({ ok: true })
})
