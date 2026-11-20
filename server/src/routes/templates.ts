/** The Templates page: the workflow templates, open to anyone; cloning one into a new space of one's own needs an account. */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { requireActor } from '../auth.ts'
import { cloneTemplate, templateCard, templateOf, templatePreview, templates } from '../templates.ts'

export const templateRoutes = new Hono()

const found = (slug: string) => {
  const t = templateOf(slug)
  if (!t) throw new HTTPException(404, { message: 'No such template.' })
  return t
}

templateRoutes.get('/templates', (c) => c.json({ templates: templates().map(templateCard) }))

templateRoutes.get('/templates/:slug', (c) => c.json(templatePreview(found(c.req.param('slug')))))

templateRoutes.post('/templates/:slug/clone', (c) => {
  const actor = requireActor(c)
  if (actor.agentId) throw new HTTPException(403, { message: 'People clone templates, in the browser.' })
  return c.json(cloneTemplate(found(c.req.param('slug')), actor))
})
