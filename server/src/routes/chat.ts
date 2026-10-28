/**
 * The chats (each document's, and the space's own), the agents in a space, and the line the Folio helper on an agent owner's computer
 * keeps open to hear its @mentions.
 */
import fs from 'node:fs'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { streamSSE } from 'hono/streaming'
import { z } from 'zod'
import { addAgent, getAgent, INBOX_STATUSES, inboxFor, openStream, setAgentRole, setInboxStatus, visibleAgents } from '../agents.ts'
import { requireActor } from '../auth.ts'
import { getMessage, listMessages, postMessage } from '../chat.ts'
import { getItem, requireSpace, SHARE_ROLES } from '../spaces.ts'
import { body } from './util.ts'

export const chat = new Hono()

/** A chat's messages: the document `item`'s, or the space's own without it. */
chat.get('/spaces/:id/messages', (c) => {
  const actor = requireActor(c)
  const { space, role } = requireSpace(c.req.param('id'), actor)
  const itemId = c.req.query('item') || null
  if (itemId && getItem(itemId)?.space_id !== space.id) throw new HTTPException(404, { message: `No item ${itemId} in this space.` })
  const before = Number(c.req.query('before')) || undefined
  // Where agents stand on requests: only the agents this person is shown.
  const shown = new Set(visibleAgents(space.id, actor, role).map((a) => a.id))
  return c.json({ messages: listMessages(space.id, itemId, { before, limit: Number(c.req.query('limit')) || 50 }), inbox: inboxFor(space.id).filter((i) => shown.has(i.agent_id)) })
})

chat.post('/spaces/:id/messages', async (c) => {
  const actor = requireActor(c)
  const b = await body(
    c,
    z.object({
      body: z.string().max(8000),
      mentions: z.array(z.object({ kind: z.enum(['user', 'agent']), id: z.string() })).max(20).optional(),
      item_id: z.string().optional(),
      reply_to: z.string().optional(),
    }),
  )
  const { space } = requireSpace(c.req.param('id'), actor, 'comment')
  return c.json(postMessage(actor, space.id, b))
})

/** The space's agents this person is shown (see visibleAgents). */
chat.get('/spaces/:id/agents', (c) => {
  const actor = requireActor(c)
  const { space, role } = requireSpace(c.req.param('id'), actor)
  return c.json(visibleAgents(space.id, actor, role))
})

/** Only people manage which agents are in a space. */
const person = (c: Parameters<typeof requireActor>[0]) => {
  const actor = requireActor(c)
  if (actor.agentId) throw new HTTPException(403, { message: 'Agents can’t add or remove agents; a person does it from Share.' })
  return actor
}

chat.post('/spaces/:id/agents', async (c) => {
  const actor = person(c)
  const b = await body(c, z.object({ agent_id: z.string(), role: z.enum(SHARE_ROLES) }))
  const { space, role } = requireSpace(c.req.param('id'), actor, 'edit')
  addAgent(space.id, actor.user, b.agent_id, b.role)
  return c.json(visibleAgents(space.id, actor, role))
})

chat.patch('/spaces/:id/agents/:agentId', async (c) => {
  const actor = person(c)
  const b = await body(c, z.object({ role: z.enum([...SHARE_ROLES, 'remove']) }))
  const { space, role } = requireSpace(c.req.param('id'), actor)
  setAgentRole(space.id, actor.user, c.req.param('agentId'), b.role === 'remove' ? null : b.role)
  return c.json(visibleAgents(space.id, actor, role))
})

/**
 * The helper's line (Server-Sent Events), opened with the agent's own key: `hello` once, then a
 * `mention` for each @mention waiting or new. While it is open the agent shows as online.
 */
chat.get('/agent/stream', (c) => {
  const actor = requireActor(c)
  if (!actor.agentId || actor.task) throw new HTTPException(403, { message: 'Open the stream with the agent’s own key (fk_…).' })
  const agent = getAgent(actor.agentId)!
  return streamSSE(c, async (stream) => {
    const send = (event: string, data: unknown) => void stream.writeSSE({ event, data: JSON.stringify(data) })
    send('hello', { agent: { id: agent.id, name: agent.name, kind: agent.kind }, owner: { id: actor.user.id, name: actor.user.name } })
    const close = openStream(agent.id, { send }, getMessage)
    let closed = false
    // Offline the moment the helper goes, not at the next keep-alive.
    stream.onAbort(() => {
      if (closed) return
      closed = true
      close()
    })
    // A comment line now and then keeps proxies from closing a quiet stream.
    while (!closed) {
      await stream.sleep(25_000)
      if (!closed) await stream.write(': keep-alive\n\n')
    }
  })
})

chat.post('/agent/inbox/:messageId', async (c) => {
  const actor = requireActor(c)
  if (!actor.agentId) throw new HTTPException(403, { message: 'Only an agent reports on its inbox.' })
  const b = await body(c, z.object({ status: z.enum(INBOX_STATUSES), note: z.string().max(500).optional() }))
  setInboxStatus(actor.agentId, c.req.param('messageId'), b.status, b.note)
  return c.json({ ok: true })
})

/** The helper itself, to download and run with Node: `node artifacts-agent.mjs --url … --key fk_… --run claude`. */
const HELPER = new URL('../../../helper/artifacts-agent.mjs', import.meta.url)
chat.get('/helper/artifacts-agent.mjs', (c) => {
  c.header('content-type', 'text/javascript; charset=utf-8')
  c.header('content-disposition', 'attachment; filename="artifacts-agent.mjs"')
  return c.body(fs.readFileSync(HELPER, 'utf8'))
})
