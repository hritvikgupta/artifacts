/**
 * A person's private sessions with artifact in a space (the Agent tab): their list, a new one (made with its first
 * message), and each one's messages. Only the person whose session it is sees it or writes in it.
 */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { inboxFor } from '../agents.ts'
import { ArtifactAgent, titleOf } from '../artifact/index.ts'
import { requireActor } from '../auth.ts'
import { postMessage, sessionMessages } from '../chat.ts'
import { getItem, requireSpace } from '../spaces.ts'
import { body } from './util.ts'

export const sessionRoutes = new Hono()

/** People only: an agent's key has no Agent tab. */
const person = (c: Parameters<typeof requireActor>[0]) => {
  const actor = requireActor(c)
  if (actor.agentId) throw new HTTPException(403, { message: 'Sessions with artifact are people’s own; an agent talks in the chats.' })
  return actor
}

/** A message to artifact: its text, and the item open as it was written (what "this" means). */
const message = z.object({ body: z.string().trim().min(1, 'A message needs some text.').max(8000), item_id: z.string().optional() })

const openItem = (spaceId: string, itemId: string | undefined) => {
  if (itemId && getItem(itemId)?.space_id !== spaceId) throw new HTTPException(404, { message: `No item ${itemId} in this space.` })
  return itemId
}

/** The person's sessions in the space, the latest first. */
sessionRoutes.get('/spaces/:id/sessions', async (c) => {
  const actor = person(c)
  const { space } = requireSpace(c.req.param('id'), actor, 'comment')
  return c.json((await ArtifactAgent.ready()).sessions.mine(space.id, actor.user.id))
})

/** A new session, with its first message. */
sessionRoutes.post('/spaces/:id/sessions', async (c) => {
  const actor = person(c)
  const b = await body(c, message)
  const { space } = requireSpace(c.req.param('id'), actor, 'comment')
  const itemId = openItem(space.id, b.item_id)
  const { sessions } = await ArtifactAgent.ready()
  const session = await sessions.open(space.id, actor.user.id, titleOf(b.body))
  return c.json({ session, message: postMessage(actor, space.id, { body: b.body, item_id: itemId, session_id: session.id }) })
})

/** A session's messages, and where artifact stands on each request in it. */
sessionRoutes.get('/spaces/:id/sessions/:sessionId/messages', async (c) => {
  const actor = person(c)
  const { space } = requireSpace(c.req.param('id'), actor, 'comment')
  const session = (await ArtifactAgent.ready()).sessions.own(c.req.param('sessionId'), space.id, actor.user.id)
  if (!session) throw new HTTPException(404, { message: 'No such session of yours in this space.' })
  const before = Number(c.req.query('before')) || undefined
  return c.json({
    messages: sessionMessages(session.id, { before, limit: Number(c.req.query('limit')) || 100 }),
    inbox: inboxFor(space.id, actor.user.id, session.id),
  })
})

sessionRoutes.post('/spaces/:id/sessions/:sessionId/messages', async (c) => {
  const actor = person(c)
  const b = await body(c, message)
  const { space } = requireSpace(c.req.param('id'), actor, 'comment')
  const { sessions } = await ArtifactAgent.ready()
  const session = sessions.own(c.req.param('sessionId'), space.id, actor.user.id)
  if (!session) throw new HTTPException(404, { message: 'No such session of yours in this space.' })
  const sent = postMessage(actor, space.id, { body: b.body, item_id: openItem(space.id, b.item_id), session_id: session.id })
  sessions.touch(session.id)
  return c.json(sent)
})
