/** Comment threads on any item. */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { requireActor } from '../auth.ts'
import { createThread, deleteThread, listThreads, replyToThread, setThreadResolved, threadItem } from '../comments.ts'
import { db } from '../db.ts'
import { atLeast, getSpace, guestItems, requireItem, requireSpace, roleOf } from '../spaces.ts'
import { body } from './util.ts'

export const threads = new Hono()

threads.get('/spaces/:id/threads', (c) => {
  const actor = requireActor(c)
  const spaceId = c.req.param('id')
  // Someone given only some items sees the comments on those.
  const shared = !actor.agentId && getSpace(spaceId) && roleOf(spaceId, actor) === null ? new Set(guestItems(spaceId, actor.user.id).map((i) => i.id)) : null
  if (shared?.size) return c.json(listThreads({ spaceId, itemId: c.req.query('item') || undefined }).filter((t) => shared.has(t.item_id)))
  requireSpace(spaceId, actor)
  return c.json(listThreads({ spaceId, itemId: c.req.query('item') || undefined }))
})

/** Where a comment (or a chat message, routes/chat.ts) points, as the item's view describes it. */
export const anchorSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), quote: z.string().max(2000) }),
  z.object({ kind: z.literal('figure'), key: z.string().regex(/^[0-9a-f]{16}$/), n: z.number().int().min(1), label: z.string().max(200) }),
  z.object({
    kind: z.literal('pdf'),
    page: z.number().int().min(1),
    quote: z.string().max(2000),
    rects: z.array(z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() })).max(200),
  }),
  z.object({ kind: z.literal('cell'), tab: z.string(), sheetId: z.string(), cell: z.string().max(40) }),
  z.object({
    kind: z.literal('object'),
    tab: z.string(),
    object: z.enum(['chart', 'picture', 'shape', 'slicer']),
    id: z.number().int().min(0),
    label: z.string().max(200),
  }),
  z.object({ kind: z.literal('slide'), slide: z.number().int().min(1), slideId: z.number().int().min(0).optional(), shape: z.number().int().min(0).optional(), label: z.string().max(200).optional(), quote: z.string().max(500).optional(), from: z.tuple([z.number().int().min(0), z.number().int().min(0)]).optional(), to: z.tuple([z.number().int().min(0), z.number().int().min(0)]).optional(), cells: z.object({ from: z.tuple([z.number().int().min(0), z.number().int().min(0)]), to: z.tuple([z.number().int().min(0), z.number().int().min(0)]) }).optional() }),
  // A design's element, or a part of a working page (its CSS selector, and its HTML as the page had it when picked).
  z.object({ kind: z.literal('element'), board: z.string().max(100), path: z.string().max(1000), label: z.string().max(200), html: z.string().max(4000).optional() }),
  z.object({ kind: z.literal('place'), id: z.string().max(40), label: z.string().max(200) }),
  z.object({ kind: z.literal('ticker'), id: z.string().max(40), label: z.string().max(200) }),
  z.object({ kind: z.literal('entry'), id: z.string().max(40), label: z.string().max(200) }),
  z.object({ kind: z.literal('lines'), path: z.string().max(200), from: z.number().int().min(1), to: z.number().int().min(1), quote: z.string().max(2000).default('') }),
  z.object({ kind: z.literal('node'), id: z.string().max(40), ids: z.array(z.string().max(40)).max(200).optional(), label: z.string().max(200) }),
  z.object({ kind: z.literal('question'), name: z.string().max(40), label: z.string().max(300) }),
  z.object({ kind: z.literal('tile'), id: z.string().max(40), label: z.string().max(200) }),
  z.object({ kind: z.literal('record'), id: z.string().max(40), label: z.string().max(300) }),
  z.object({ kind: z.literal('product'), id: z.string().max(40), label: z.string().max(300) }),
  z.object({ kind: z.literal('card'), id: z.string().max(300), label: z.string().max(300) }),
  z.object({ kind: z.literal('event'), id: z.string().max(40), label: z.string().max(300) }),
  z.object({ kind: z.literal('clause'), id: z.string().max(40), label: z.string().max(300) }),
  z.object({ kind: z.literal('block'), id: z.string().max(40), label: z.string().max(300), quote: z.string().max(2000).optional() }),
  z.object({ kind: z.literal('moment'), at: z.number().min(0), label: z.string().max(40).default('') }),
  z.object({ kind: z.literal('spot'), x: z.number().min(0).max(1), y: z.number().min(0).max(1), label: z.string().max(80).default('') }),
  z.object({ kind: z.literal('part'), id: z.string().max(40), at: z.tuple([z.number(), z.number(), z.number()]).optional(), label: z.string().max(300).default('') }),
  z.object({ kind: z.literal('option'), id: z.string().max(40), criterion: z.string().max(40).optional(), label: z.string().max(300) }),
])

threads.post('/items/:id/threads', async (c) => {
  const actor = requireActor(c)
  const b = await body(c, z.object({ anchor: anchorSchema, body: z.string().min(1).max(10000) }))
  const { item } = requireItem(c.req.param('id'), actor, 'comment')
  return c.json(await createThread(item, actor, b.anchor, b.body))
})

threads.post('/threads/:id/replies', async (c) => {
  const actor = requireActor(c)
  const b = await body(c, z.object({ body: z.string().min(1).max(10000) }))
  requireItem(threadItem(c.req.param('id')).id, actor, 'comment')
  await replyToThread(c.req.param('id'), actor, b.body)
  return c.json({ ok: true })
})

threads.post('/threads/:id/resolve', async (c) => {
  const actor = requireActor(c)
  const b = await body(c, z.object({ resolved: z.boolean() }))
  requireItem(threadItem(c.req.param('id')).id, actor, 'comment')
  await setThreadResolved(c.req.param('id'), b.resolved)
  return c.json({ ok: true })
})

threads.delete('/threads/:id', async (c) => {
  const actor = requireActor(c)
  const { role } = requireItem(threadItem(c.req.param('id')).id, actor, 'comment')
  const first = db.prepare('SELECT user_id FROM comments WHERE thread_id = ? ORDER BY created_at LIMIT 1').get(c.req.param('id')) as
    | { user_id: string }
    | undefined
  if (first?.user_id !== actor.user.id && !atLeast(role, 'edit')) throw new HTTPException(403, { message: 'Only the author or an editor can delete this thread.' })
  await deleteThread(c.req.param('id'))
  return c.json({ ok: true })
})
