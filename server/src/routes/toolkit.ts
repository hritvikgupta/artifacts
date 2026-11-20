/** The Tool kit page: the apps people connect through Composio, connecting and disconnecting. */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { requireActor } from '../auth.ts'
import { PUBLIC_URL } from '../mcp/util.ts'
import { connectApp, disconnectApp, toolkitApps } from '../toolkit.ts'
import { retryAppTriggers } from '../workflows/apps.ts'

export const toolkitRoutes = new Hono()

/** These routes are the browser's: a person connects their own apps; agents use them through the composio_ MCP tools. */
const person = (c: Parameters<typeof requireActor>[0]) => {
  const actor = requireActor(c)
  if (actor.agentId) throw new HTTPException(403, { message: 'Agents use connected apps with the MCP tools composio_list_apps, composio_search_tools, composio_get_tool_schemas and composio_execute_tool.' })
  return actor
}

const failed = (err: unknown) => new HTTPException(502, { message: (err as Error).message })

toolkitRoutes.get('/toolkit', async (c) => {
  const actor = person(c)
  if (!process.env.COMPOSIO_API_KEY) return c.json({ ready: false, apps: [] })
  try {
    const apps = await toolkitApps(actor.user.id)
    // Back from connecting an app: its events in this person's workflows switch on now.
    const connected = apps.filter((a) => a.connection?.status === 'ACTIVE').map((a) => a.toolkit)
    if (connected.length) void retryAppTriggers(actor.user.id, connected)
    return c.json({ ready: true, apps })
  } catch (err) {
    throw failed(err)
  }
})

toolkitRoutes.post('/toolkit/:app/connect', async (c) => {
  const actor = person(c)
  const app = c.req.param('app')
  // Back to the Tool kit on the site the person is on, with the app open.
  const origin = c.req.header('origin') ?? PUBLIC_URL
  // Or the page the person connected from (a workflow's App block), a path of this site.
  const b = (await c.req.json().catch(() => ({}))) as { back?: unknown }
  const back = typeof b.back === 'string' && b.back.startsWith('/') && !b.back.startsWith('//') ? b.back : `/toolkit?app=${encodeURIComponent(app)}`
  try {
    return c.json(await connectApp(actor.user.id, app, `${origin}${back}`))
  } catch (err) {
    throw failed(err)
  }
})

toolkitRoutes.delete('/toolkit/:app', async (c) => {
  const actor = person(c)
  try {
    return c.json(await disconnectApp(actor.user.id, c.req.param('app')))
  } catch (err) {
    throw failed(err)
  }
})
