/** Accounts, sessions, WebSocket tokens and agent API keys. */
import { Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { agentIsListening } from '../agents.ts'
import {
  AGENT_KINDS, createApiKey, createSession, createUser, deleteApiKey, deleteSession, issueWsToken, listApiKeys, requireActor,
  SESSION_COOKIE, verifyPassword,
} from '../auth.ts'
import { body } from './util.ts'

export const auth = new Hono()

const cookieOpts = { httpOnly: true, sameSite: 'Lax' as const, path: '/', maxAge: 30 * 24 * 3600 }

auth.post('/auth/signup', async (c) => {
  const b = await body(c, z.object({ email: z.email(), name: z.string().min(1).max(80), password: z.string().min(8, 'at least 8 characters') }))
  const user = await createUser(b.email, b.name, b.password)
  setCookie(c, SESSION_COOKIE, createSession(user.id), cookieOpts)
  return c.json(user)
})

auth.post('/auth/login', async (c) => {
  const b = await body(c, z.object({ email: z.string(), password: z.string() }))
  const user = await verifyPassword(b.email, b.password)
  if (!user) throw new HTTPException(401, { message: 'Wrong email or password.' })
  setCookie(c, SESSION_COOKIE, createSession(user.id), cookieOpts)
  return c.json(user)
})

auth.post('/auth/logout', (c) => {
  const token = getCookie(c, SESSION_COOKIE)
  if (token) deleteSession(token)
  deleteCookie(c, SESSION_COOKIE, { path: '/' })
  return c.json({ ok: true })
})

auth.get('/me', (c) => c.json(requireActor(c).user))
auth.get('/ws-token', (c) => c.json({ token: issueWsToken(requireActor(c).user.id) }))

/** Agents (their keys) are made and revoked by their owner in the browser, never by an agent. */
const person = (c: Parameters<typeof requireActor>[0]) => {
  const actor = requireActor(c)
  if (actor.agentId) throw new HTTPException(403, { message: 'Agents and their keys are managed by their owner, in Artifacts settings.' })
  return actor
}

auth.get('/keys', (c) => c.json(listApiKeys(person(c).user.id).map((k) => ({ ...(k as { id: string }), online: agentIsListening((k as { id: string }).id) }))))
auth.post('/keys', async (c) => {
  const b = await body(c, z.object({ name: z.string().min(1).max(60), kind: z.enum(AGENT_KINDS).optional() }))
  return c.json(createApiKey(person(c).user.id, b.name, b.kind))
})
auth.delete('/keys/:id', (c) => {
  deleteApiKey(person(c).user.id, c.req.param('id'))
  return c.json({ ok: true })
})
