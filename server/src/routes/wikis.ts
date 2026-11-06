/** Wiki pages: their blocks, for drawing one without its live channel (an agent's screenshot of it). */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { requireActor } from '../auth.ts'
import { requireItem } from '../spaces.ts'
import { readBlocks } from '../wiki/wiki.ts'

export const wikiRoutes = new Hono()

/** What a link on a page shows of an item in another space, to those who can open it. */
wikiRoutes.get('/items/:id/link', (c) => {
  const { item, space } = requireItem(c.req.param('id'), requireActor(c))
  return c.json({ id: item.id, title: item.title, type: item.type, space_id: item.space_id, space_title: space.title })
})

wikiRoutes.get('/items/:id/wiki', (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c))
  if (item.type !== 'wiki') throw new HTTPException(400, { message: 'Not a wiki page.' })
  return c.json({ blocks: readBlocks(item.id) })
})
