/** Whiteboards: their elements and pictures, for drawing one without its live channel (an agent's screenshot of it). */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { requireActor } from '../auth.ts'
import { requireItem } from '../spaces.ts'
import { readBoard } from '../whiteboards/board.ts'

export const whiteboardRoutes = new Hono()

whiteboardRoutes.get('/items/:id/whiteboard', (c) => {
  const { item } = requireItem(c.req.param('id'), requireActor(c))
  if (item.type !== 'whiteboard') throw new HTTPException(400, { message: 'Not a whiteboard.' })
  return c.json(readBoard(item.id))
})
