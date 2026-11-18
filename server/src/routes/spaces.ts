/** Spaces: listing, settings, joining by invite link, members; and one item shared on its own. */
import { type Context, Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { visibleAgents } from '../agents.ts'
import { requireActor } from '../auth.ts'
import { db } from '../db.ts'
import {
  createSpace, getSpace, guestItems, itemShare, joinItemWithToken, joinWithToken, listItemMembers, listItems, listMembers, listSpaces, requireItem,
  requireSpace, resetItemShareToken, resetShareToken, roleOf, roleOfItem, setItemMemberRole, setItemShareRole, setMemberRole, SHARE_ROLES, updateSpace,
} from '../spaces.ts'
import { body } from './util.ts'

export const spaces = new Hono()

spaces.get('/spaces', (c) => c.json(listSpaces(requireActor(c))))

spaces.post('/spaces', async (c) => {
  const b = await body(c, z.object({ title: z.string().max(200), description: z.string().max(2000).optional() }))
  return c.json(createSpace(requireActor(c), b.title, b.description))
})

spaces.get('/spaces/:id', (c) => {
  const actor = requireActor(c)
  const spaceId = c.req.param('id')
  const space = getSpace(spaceId)
  // Someone given only some items: those items, each with their role on it, and nothing else of the space.
  const shared = space && !actor.agentId && roleOf(spaceId, actor) === null ? guestItems(spaceId, actor.user.id) : []
  if (space && shared.length) {
    const owner = db.prepare('SELECT name FROM users WHERE id = ?').get(space.owner_id) as { name: string }
    return c.json({ space: { ...space, share_token: undefined, owner_name: owner.name }, role: null, guest: true, items: shared, members: [], agents: [] })
  }
  const { role } = requireSpace(spaceId, actor)
  const owner = db.prepare('SELECT name FROM users WHERE id = ?').get(space!.owner_id) as { name: string }
  return c.json({
    space: { ...space!, share_token: role === 'owner' ? space!.share_token : undefined, owner_name: owner.name },
    role,
    // An item shared with a member on its own can give them more than the space does.
    items: listItems(spaceId).map((i) => ({ ...i, role: roleOfItem(i, actor) })),
    members: listMembers(spaceId),
    // The space's owner sees every agent in it; others who can edit, only their own; the rest, none.
    agents: visibleAgents(spaceId, actor, role),
  })
})

spaces.patch('/spaces/:id', async (c) => {
  const actor = requireActor(c)
  const b = await body(
    c,
    z.object({
      title: z.string().min(1).max(200).optional(),
      description: z.string().max(2000).optional(),
      share_role: z.enum(SHARE_ROLES).optional(),
      // A Lucide icon's name ("rocket", "chart-bar"), or null for the initial.
      icon: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(64).nullable().optional(),
    }),
  )
  const { role } = requireSpace(c.req.param('id'), actor, 'edit')
  if (b.share_role && role !== 'owner') throw new HTTPException(403, { message: 'Only the owner changes link access.' })
  return c.json(updateSpace(c.req.param('id'), b))
})

/** Joins with an invite link: the space's (the whole space), or one item's (`item_id`: that item only). */
spaces.post('/spaces/:id/join', async (c) => {
  const actor = requireActor(c)
  const b = await body(c, z.object({ token: z.string(), item_id: z.string().optional() }))
  const space = joinWithToken(c.req.param('id'), b.token, actor.user.id)
  if (space) return c.json({ role: space, scope: 'space' })
  const item = b.item_id ? getSpace(c.req.param('id')) && joinItemWithToken(b.item_id, b.token, actor.user.id) : null
  if (item) return c.json({ role: item, scope: 'item' })
  throw new HTTPException(404, { message: 'This invite link is no longer valid. Ask for a new one.' })
})

// One item shared on its own. Its link and who has it are the space owner's to manage, as the space's link is.
const itemOwner = (c: Context, id: string) => {
  const { item } = requireItem(id, requireActor(c))
  requireSpace(item.space_id, requireActor(c), 'owner')
  return item
}

spaces.get('/items/:id/share', (c) => {
  const item = itemOwner(c, c.req.param('id'))
  return c.json({ ...itemShare(item.id), members: listItemMembers(item.id) })
})

spaces.patch('/items/:id/share', async (c) => {
  const item = itemOwner(c, c.req.param('id'))
  const b = await body(c, z.object({ share_role: z.enum(SHARE_ROLES) }))
  setItemShareRole(item.id, b.share_role)
  return c.json(itemShare(item.id))
})

spaces.post('/items/:id/share/reset', (c) => {
  const item = itemOwner(c, c.req.param('id'))
  resetItemShareToken(item.id)
  return c.json(itemShare(item.id))
})

spaces.patch('/items/:id/members/:userId', async (c) => {
  const item = itemOwner(c, c.req.param('id'))
  const b = await body(c, z.object({ role: z.enum([...SHARE_ROLES, 'remove']) }))
  setItemMemberRole(item.id, c.req.param('userId'), b.role === 'remove' ? null : b.role)
  return c.json({ ok: true })
})

spaces.post('/spaces/:id/share/reset', (c) => {
  requireSpace(c.req.param('id'), requireActor(c), 'owner')
  resetShareToken(c.req.param('id'))
  return c.json({ share_token: getSpace(c.req.param('id'))!.share_token })
})

spaces.patch('/spaces/:id/members/:userId', async (c) => {
  requireSpace(c.req.param('id'), requireActor(c), 'owner')
  const b = await body(c, z.object({ role: z.enum([...SHARE_ROLES, 'remove']) }))
  setMemberRole(c.req.param('id'), c.req.param('userId'), b.role === 'remove' ? null : b.role)
  return c.json({ ok: true })
})
