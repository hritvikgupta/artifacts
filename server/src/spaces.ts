import crypto from 'node:crypto'
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { track } from './analytics.ts'
import type { Actor, User } from './auth.ts'
import { ARTIFACT_AGENT_ID, db, now } from './db.ts'
import { emitSpace } from './events.ts'
import { touched } from './presence.ts'

export type Role = 'view' | 'comment' | 'edit' | 'owner'
export type ItemType = 'sheet' | 'doc' | 'pdf' | 'slides' | 'design' | 'map' | 'compare' | 'dashboard' | 'form' | 'diagram' | 'timeline' | 'code' | 'page' | 'database' | 'catalog' | 'kanban' | 'poll' | 'calendar' | 'media' | 'scene' | 'weather' | 'stock' | 'invoice' | 'wiki' | 'report' | 'whiteboard' | 'workflow'
const ID_PREFIX: Record<ItemType, string> = { sheet: 's', doc: 'd', pdf: 'p', slides: 'k', design: 'g', map: 'mp', compare: 'cp', dashboard: 'db', form: 'fm', diagram: 'dg', timeline: 'tm', code: 'cd', page: 'pg', database: 'dt', catalog: 'pd', kanban: 'kb', poll: 'pl', calendar: 'cl', media: 'md', scene: 'sc', weather: 'wx', stock: 'sk', invoice: 'iv', wiki: 'wk', report: 'rp', whiteboard: 'wb', workflow: 'wf' }
const RANK: Record<Role, number> = { view: 0, comment: 1, edit: 2, owner: 3 }
export const SHARE_ROLES = ['view', 'comment', 'edit'] as const

export const atLeast = (role: Role | null, min: Role) => role !== null && RANK[role] >= RANK[min]

export type Space = {
  id: string
  title: string
  description: string
  owner_id: string
  created_by_agent: string | null
  share_token: string
  share_role: Role
  /** The brand its public pages and shared links show (one of its owner's brands), or none. */
  brand_id: string | null
  /** Its icon: a Lucide icon's name (lucide.dev), or none (its initial shows). */
  icon: string | null
  created_at: number
  updated_at: number
}

export type Item = {
  id: string
  space_id: string
  type: ItemType
  title: string
  position: number
  data: Record<string, unknown>
  created_by: string
  created_by_agent: string | null
  created_at: number
  updated_at: number
  /** On the web at its public address (Publish); the address itself is the owner's to hand out. */
  published?: boolean
}

type ItemRow = Omit<Item, 'data' | 'published'> & {
  data: string
  share_token?: string | null
  share_role?: string
  publish_slug?: string | null
  published_at?: number | null
  publish_download?: number
  publish_copy?: number
  publish_hash?: string | null
  publish_seen_at?: number | null
  publish_boards?: string | null
  publish_plain?: number
}

/** An item as it is handed out: its own invite link and public address are the space owner's to give, never part of it. */
const rowToItem = ({ share_token: _token, share_role: _role, publish_slug: _slug, published_at, publish_download: _download, publish_copy: _copy, publish_hash: _hash, publish_seen_at: _seen, publish_boards: _boards, publish_plain: _plain, ...row }: ItemRow): Item => ({
  ...row,
  data: JSON.parse(row.data),
  published: !!published_at,
})

export function createSpace(actor: Actor, title: string, description = ''): Space {
  const t = now()
  const space: Space = {
    id: nanoid(10),
    title: title.trim() || 'Untitled space',
    description,
    owner_id: actor.user.id,
    created_by_agent: actor.agent,
    share_token: crypto.randomBytes(12).toString('base64url'),
    share_role: 'comment',
    icon: null,
    // A new space wears its owner's default brand.
    brand_id: (db.prepare('SELECT id FROM brands WHERE owner_id = ? AND is_default = 1').get(actor.user.id) as { id: string } | undefined)?.id ?? null,
    created_at: t,
    updated_at: t,
  }
  db.prepare(
    `INSERT INTO spaces (id, title, description, owner_id, created_by_agent, share_token, share_role, brand_id, created_at, updated_at)
     VALUES (@id, @title, @description, @owner_id, @created_by_agent, @share_token, @share_role, @brand_id, @created_at, @updated_at)`,
  ).run(space)
  db.prepare('INSERT INTO members (space_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)').run(space.id, actor.user.id, 'owner', t)
  // An agent that starts a space is in it, as an editor.
  if (actor.agentId) {
    db.prepare('INSERT INTO agent_members (space_id, agent_id, role, added_by, joined_at) VALUES (?, ?, ?, ?, ?)').run(space.id, actor.agentId, 'edit', actor.user.id, t)
  }
  track(actor.user.id, 'space created', { agent: actor.agent })
  return space
}

export function getSpace(id: string): Space | null {
  return (db.prepare('SELECT * FROM spaces WHERE id = ?').get(id) as Space | undefined) ?? null
}

export function roleIn(spaceId: string, userId: string): Role | null {
  const row = db.prepare('SELECT role FROM members WHERE space_id = ? AND user_id = ?').get(spaceId, userId) as
    | { role: Role }
    | undefined
  return row?.role ?? null
}

/**
 * An agent's role in a space: what it was given there, never more than its owner holds; none once
 * its owner has left.
 */
export function agentRoleIn(spaceId: string, agentId: string, ownerId: string): Role | null {
  const row = db.prepare('SELECT role FROM agent_members WHERE space_id = ? AND agent_id = ?').get(spaceId, agentId) as { role: Role } | undefined
  const owner = roleIn(spaceId, ownerId)
  if (!row || !owner) return null
  return RANK[row.role] <= RANK[owner] ? row.role : owner
}

/** A person's role on an item shared with them on its own (Share › this item), apart from its space. */
export function itemRoleIn(itemId: string, userId: string): Role | null {
  const row = db.prepare('SELECT role FROM item_members WHERE item_id = ? AND user_id = ?').get(itemId, userId) as { role: Role } | undefined
  return row?.role ?? null
}

/** A person, or someone acting (a person, or an agent with its own membership). */
export type Who = User | Actor
const isActor = (who: Who): who is Actor => 'user' in who

export function roleOf(spaceId: string, who: Who): Role | null {
  if (isActor(who) && who.task) {
    if (who.task.spaceId !== spaceId || !who.agentId) return null
    // The built-in agent is in every space; it holds what the asker holds, at most edit.
    const role = who.agentId === ARTIFACT_AGENT_ID ? 'edit' : agentRoleIn(spaceId, who.agentId, who.user.id)
    return role && (RANK[role] <= RANK[who.task.cap] ? role : who.task.cap)
  }
  if (isActor(who) && who.agentId) return agentRoleIn(spaceId, who.agentId, who.user.id)
  return roleIn(spaceId, (isActor(who) ? who.user : who).id)
}

/**
 * `who`'s role on an item: their role in its space, or a person's role on the item itself when it
 * was shared with them on its own, whichever is more. Agents act only through their space.
 */
export function roleOfItem(item: Item, who: Who): Role | null {
  const inSpace = roleOf(item.space_id, who)
  if (isActor(who) && (who.agentId || who.task)) return inSpace
  const own = itemRoleIn(item.id, (isActor(who) ? who.user : who).id)
  if (!own) return inSpace
  return inSpace && RANK[inSpace] >= RANK[own] ? inSpace : own
}

/**
 * Loads a space and checks `who` holds at least `min` in it: a person their membership, an agent
 * its own. 404 rather than 403 for non-members.
 */
export function requireSpace(spaceId: string, who: Who, min: Role = 'view'): { space: Space; role: Role } {
  const space = getSpace(spaceId)
  const role = space ? roleOf(spaceId, who) : null
  if (!space || role === null) {
    const agent = isActor(who) && who.agentId
    throw new HTTPException(404, {
      message: agent
        ? `Space not found, or this agent (${who.agent}) has not been added to it. Someone in the space adds it from Share.`
        : 'Space not found, or you have not been given access.',
    })
  }
  if (!atLeast(role, min)) throw new HTTPException(403, { message: `This needs ${min} access; you have ${role}.` })
  if (isActor(who) && who.agentId) touched(who.agentId, spaceId)
  return { space, role }
}

const SPACE_COLUMNS = `s.id, s.title, s.description, s.owner_id, s.created_by_agent, s.share_role, s.brand_id, s.icon, s.created_at, s.updated_at,
  (SELECT COUNT(*) FROM items i WHERE i.space_id = s.id) AS item_count,
  (SELECT COUNT(*) FROM members mm WHERE mm.space_id = s.id) AS member_count,
  (SELECT COUNT(*) FROM agent_members am WHERE am.space_id = s.id) AS agent_count,
  (SELECT name FROM users u WHERE u.id = s.owner_id) AS owner_name`

/** The spaces `who` is in, newest activity first: a person's own, or the ones an agent was added to. */
export function listSpaces(who: Who) {
  if (isActor(who) && who.agentId) {
    const rows = db
      .prepare(`SELECT ${SPACE_COLUMNS} FROM spaces s JOIN agent_members a ON a.space_id = s.id AND a.agent_id = ? ORDER BY s.updated_at DESC`)
      .all(who.agentId) as Array<Space & { id: string }>
    return rows.flatMap((s) => {
      const role = roleOf(s.id, who)
      return role ? [{ ...s, role }] : []
    })
  }
  const userId = (isActor(who) ? who.user : who).id
  const member = db.prepare(`SELECT ${SPACE_COLUMNS}, m.role FROM spaces s JOIN members m ON m.space_id = s.id AND m.user_id = ? ORDER BY s.updated_at DESC`).all(userId) as Array<{ id: string; updated_at: number }>
  // Spaces where only some items were shared with them: those items, and nothing about the rest.
  const guest = db
    .prepare(
      `SELECT s.id, s.title, s.description, s.owner_id, s.created_by_agent, s.share_role, s.brand_id, s.icon, s.created_at, s.updated_at,
         COUNT(g.item_id) AS item_count, 0 AS member_count, 0 AS agent_count,
         (SELECT name FROM users u WHERE u.id = s.owner_id) AS owner_name, NULL AS role, 1 AS guest
       FROM item_members g JOIN items i ON i.id = g.item_id JOIN spaces s ON s.id = i.space_id
       WHERE g.user_id = ? AND s.id NOT IN (SELECT space_id FROM members WHERE user_id = ?)
       GROUP BY s.id`,
    )
    .all(userId, userId) as Array<{ id: string; updated_at: number }>
  return [...member, ...guest].sort((a, b) => b.updated_at - a.updated_at)
}

/** The items of a space shared with a person on their own (they are not in the space), each with their role on it. */
export function guestItems(spaceId: string, userId: string): Array<Item & { role: Role }> {
  const rows = db
    .prepare('SELECT i.*, g.role AS guest_role FROM item_members g JOIN items i ON i.id = g.item_id WHERE g.user_id = ? AND i.space_id = ? ORDER BY i.position')
    .all(userId, spaceId) as Array<ItemRow & { guest_role: Role }>
  return rows.map(({ guest_role, ...row }) => ({ ...rowToItem(row), role: guest_role }))
}

export function joinWithToken(spaceId: string, token: string, userId: string): Role | null {
  const space = getSpace(spaceId)
  if (!space || space.share_token !== token) return null
  const existing = roleIn(spaceId, userId)
  if (existing && atLeast(existing, space.share_role)) return existing
  db.prepare(
    `INSERT INTO members (space_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(space_id, user_id) DO UPDATE SET role = excluded.role`,
  ).run(spaceId, userId, space.share_role, now())
  emitSpace(spaceId, { type: 'members' })
  return space.share_role
}

export function updateSpace(spaceId: string, patch: { title?: string; description?: string; share_role?: Role; icon?: string | null }) {
  const space = getSpace(spaceId)!
  const next = { ...space, ...patch, updated_at: now() }
  db.prepare('UPDATE spaces SET title = ?, description = ?, share_role = ?, icon = ?, updated_at = ? WHERE id = ?').run(
    next.title, next.description, next.share_role, next.icon ?? null, next.updated_at, spaceId,
  )
  emitSpace(spaceId, { type: 'space' })
  return next
}

export function resetShareToken(spaceId: string) {
  db.prepare('UPDATE spaces SET share_token = ? WHERE id = ?').run(crypto.randomBytes(12).toString('base64url'), spaceId)
}

export function touchSpace(spaceId: string) {
  db.prepare('UPDATE spaces SET updated_at = ? WHERE id = ?').run(now(), spaceId)
}

export function listMembers(spaceId: string) {
  return db
    .prepare(
      `SELECT u.id, u.name, u.email, u.color, m.role, m.joined_at FROM members m JOIN users u ON u.id = m.user_id
       WHERE m.space_id = ? ORDER BY m.joined_at`,
    )
    .all(spaceId) as Array<User & { role: Role; joined_at: number }>
}

export function setMemberRole(spaceId: string, userId: string, role: Role | null) {
  if (role === null) {
    db.prepare('DELETE FROM members WHERE space_id = ? AND user_id = ? AND role != ?').run(spaceId, userId, 'owner')
    // Their agents leave with them.
    db.prepare('DELETE FROM agent_members WHERE space_id = ? AND agent_id IN (SELECT id FROM api_keys WHERE user_id = ?)').run(spaceId, userId)
    emitSpace(spaceId, { type: 'agents' })
  }
  else db.prepare('UPDATE members SET role = ? WHERE space_id = ? AND user_id = ? AND role != ?').run(role, spaceId, userId, 'owner')
  emitSpace(spaceId, { type: 'agents' })
  emitSpace(spaceId, { type: 'members' })
}

// ---- items ----

export function createItem(spaceId: string, type: ItemType, title: string, actor: Actor, data: Record<string, unknown> = {}): Item {
  const t = now()
  const last = db.prepare('SELECT MAX(position) AS p FROM items WHERE space_id = ?').get(spaceId) as { p: number | null }
  const item: Item = {
    id: `${ID_PREFIX[type]}_${nanoid(10)}`,
    space_id: spaceId,
    type,
    title: title.trim() || 'Untitled',
    position: (last.p ?? 0) + 1,
    data,
    created_by: actor.user.id,
    created_by_agent: actor.agent,
    created_at: t,
    updated_at: t,
  }
  db.prepare(
    `INSERT INTO items (id, space_id, type, title, position, data, created_by, created_by_agent, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(item.id, spaceId, type, item.title, item.position, JSON.stringify(data), actor.user.id, actor.agent, t, t)
  touchSpace(spaceId)
  emitSpace(spaceId, { type: 'items' })
  track(actor.user.id, 'item created', { kind: type, agent: actor.agent })
  return item
}

export function getItem(id: string): Item | null {
  const row = db.prepare('SELECT * FROM items WHERE id = ?').get(id) as (Omit<Item, 'data'> & { data: string }) | undefined
  return row ? rowToItem(row) : null
}

/**
 * Loads an item and checks `who` holds at least `min` on it: through its space, or, for a person,
 * the item shared with them on its own.
 */
export function requireItem(itemId: string, who: Who, min: Role = 'view') {
  const item = getItem(itemId)
  if (!item) throw new HTTPException(404, { message: `No item ${itemId}.` })
  const role = roleOfItem(item, who)
  // In the space (or with no access at all, which gets the space's "not found"): the space decides.
  const { space } = role === null || roleOf(item.space_id, who) !== null ? requireSpace(item.space_id, who) : { space: getSpace(item.space_id)! }
  if (!atLeast(role, min)) throw new HTTPException(403, { message: `This needs ${min} access; you have ${role}.` })
  return { item, space, role: role! }
}

// ---- one item shared on its own ----

/** An item's own invite link and the access it gives; the link is made the first time it is asked for. */
export function itemShare(itemId: string): { token: string; role: Role } {
  let row = db.prepare('SELECT share_token, share_role FROM items WHERE id = ?').get(itemId) as { share_token: string | null; share_role: Role }
  if (!row.share_token) {
    db.prepare('UPDATE items SET share_token = ? WHERE id = ? AND share_token IS NULL').run(crypto.randomBytes(12).toString('base64url'), itemId)
    row = db.prepare('SELECT share_token, share_role FROM items WHERE id = ?').get(itemId) as typeof row
  }
  return { token: row.share_token!, role: row.share_role }
}

export function setItemShareRole(itemId: string, role: Role) {
  db.prepare('UPDATE items SET share_role = ? WHERE id = ?').run(role, itemId)
}

export function resetItemShareToken(itemId: string) {
  db.prepare('UPDATE items SET share_token = ? WHERE id = ?').run(crypto.randomBytes(12).toString('base64url'), itemId)
}

/** Joins one item with its link: the person gets that item, not the space. Someone already holding as much keeps what they have. */
export function joinItemWithToken(itemId: string, token: string, userId: string): Role | null {
  const item = getItem(itemId)
  const row = item && (db.prepare('SELECT share_token, share_role FROM items WHERE id = ?').get(itemId) as { share_token: string | null; share_role: Role })
  if (!item || !row?.share_token || row.share_token !== token) return null
  const existing = roleOfItem(item, { id: userId } as User)
  if (existing && atLeast(existing, row.share_role)) return existing
  db.prepare(
    `INSERT INTO item_members (item_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(item_id, user_id) DO UPDATE SET role = excluded.role`,
  ).run(itemId, userId, row.share_role, now())
  emitSpace(item.space_id, { type: 'members' })
  return row.share_role
}

/** The people an item was shared with on its own who are not in its space (members have it anyway). */
export function listItemMembers(itemId: string) {
  return db
    .prepare(
      `SELECT u.id, u.name, u.email, u.color, g.role, g.joined_at FROM item_members g JOIN users u ON u.id = g.user_id JOIN items i ON i.id = g.item_id
       WHERE g.item_id = ? AND g.user_id NOT IN (SELECT user_id FROM members WHERE space_id = i.space_id) ORDER BY g.joined_at`,
    )
    .all(itemId) as Array<User & { role: Role; joined_at: number }>
}

export function setItemMemberRole(itemId: string, userId: string, role: Role | null) {
  if (role === null) db.prepare('DELETE FROM item_members WHERE item_id = ? AND user_id = ?').run(itemId, userId)
  else db.prepare('UPDATE item_members SET role = ? WHERE item_id = ? AND user_id = ?').run(role, itemId, userId)
  const item = getItem(itemId)
  if (item) emitSpace(item.space_id, { type: 'members' })
}

export function listItems(spaceId: string): Item[] {
  return (db.prepare('SELECT * FROM items WHERE space_id = ? ORDER BY position').all(spaceId) as Array<
    Omit<Item, 'data'> & { data: string }
  >).map(rowToItem)
}

export function updateItem(itemId: string, patch: { title?: string; position?: number }) {
  const item = getItem(itemId)!
  db.prepare('UPDATE items SET title = ?, position = ?, updated_at = ? WHERE id = ?').run(
    patch.title?.trim() || item.title, patch.position ?? item.position, now(), itemId,
  )
  emitSpace(item.space_id, { type: 'items' })
}

/** Replaces an item's own data (a map's places, a comparison's options): saved, marked edited, and every open tab refetches. */
export function setItemData(itemId: string, data: Record<string, unknown>) {
  const item = getItem(itemId)
  if (!item) return
  db.prepare('UPDATE items SET data = ?, updated_at = ? WHERE id = ?').run(JSON.stringify(data), now(), itemId)
  touchSpace(item.space_id)
  emitSpace(item.space_id, { type: 'items' })
}

export function markItemEdited(itemId: string) {
  const item = getItem(itemId)
  if (!item) return
  db.prepare('UPDATE items SET updated_at = ? WHERE id = ?').run(now(), itemId)
  touchSpace(item.space_id)
}

export function deleteItem(itemId: string) {
  const item = getItem(itemId)
  if (!item) return
  db.prepare('DELETE FROM items WHERE id = ?').run(itemId)
  emitSpace(item.space_id, { type: 'items' })
}
