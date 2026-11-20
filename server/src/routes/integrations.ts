/**
 * The Tool kit page's integrations (shared/integrations.ts): each with its tools and the person's connection, saving a
 * connection (its details tried first, then sealed) and removing it. The browser's alone: agents use the integrations
 * through the MCP tools integration_list, integration_tool_schemas and integration_run.
 */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { fieldInUse, INTEGRATION_BY_ID, INTEGRATIONS, type IntegrationEntry, type IntegrationInfo, isSecretField } from '../../../shared/integrations.ts'
import { requireActor } from '../auth.ts'
import { TOOLS_OF } from '../integrations/registry.ts'
import { checkConnection, connectionIdOf } from '../integrations/run.ts'
import { type ConnectionValues, IntegrationStore } from '../integrations/store.ts'

export const integrationRoutes = new Hono()

const person = (c: Parameters<typeof requireActor>[0]) => {
  const actor = requireActor(c)
  if (actor.agentId) throw new HTTPException(403, { message: 'Agents use integrations with the MCP tools integration_list, integration_tool_schemas and integration_run.' })
  return actor
}

/**
 * The integration with the person's connection, its secrets left out: a password or a key file is never sent back, and
 * of Call any API's secrets only their names are.
 */
function entryOf(info: IntegrationInfo, userId: string): IntegrationEntry {
  const saved = info.fields.length ? IntegrationStore.get(userId, connectionIdOf(info)) : undefined
  const values: Record<string, string | number | boolean> = {}
  for (const f of info.fields) {
    const v = saved?.values[f.id]
    if (v === undefined) continue
    if (f.type === 'secrets') values[f.id] = Object.keys(v as Record<string, string>).join(', ')
    else if (!isSecretField(f)) values[f.id] = v as string | number | boolean
  }
  return { ...info, tools: TOOLS_OF[info.id]?.length ?? 0, connection: saved ? { since: saved.createdAt, values } : null }
}

/** Call any API's secrets as given: { NAME: value }, a name as an environment variable's; a value left empty keeps the saved one. */
function secretsOf(given: unknown, before: Record<string, string> | undefined): Record<string, string> {
  if (given === undefined || given === null || given === '') return before ?? {}
  if (typeof given !== 'object' || Array.isArray(given)) throw new HTTPException(400, { message: 'Secrets are { NAME: value }.' })
  const out: Record<string, string> = {}
  for (const [name, value] of Object.entries(given as Record<string, unknown>)) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new HTTPException(400, { message: `"${name}" is not a secret's name: letters, digits and _, not starting with a digit.` })
    const v = typeof value === 'string' ? value : ''
    if (v) out[name] = v
    else if (before?.[name]) out[name] = before[name]
    else throw new HTTPException(400, { message: `The secret ${name} has no value.` })
  }
  return out
}

const integrationOf = (id: string) => {
  const info = INTEGRATION_BY_ID[id]
  if (!info) throw new HTTPException(404, { message: `"${id}" is not an integration.` })
  return info
}

integrationRoutes.get('/integrations', (c) => {
  const actor = person(c)
  return c.json({ integrations: INTEGRATIONS.map((i) => entryOf(i, actor.user.id)) })
})

/** A connection saved: its details as the fields say (a secret left empty keeps the saved one), tried, then sealed. */
integrationRoutes.put('/integrations/:id', async (c) => {
  const actor = person(c)
  const info = integrationOf(c.req.param('id'))
  if (!info.fields.length) throw new HTTPException(400, { message: `${info.name} needs no connection.` })
  const body = (await c.req.json().catch(() => ({}))) as { values?: Record<string, unknown> }
  const given = body.values && typeof body.values === 'object' ? body.values : {}
  const before = IntegrationStore.get(actor.user.id, connectionIdOf(info))?.values
  const values: ConnectionValues = {}
  const chosen = Object.fromEntries(info.fields.map((f) => [f.id, given[f.id] ?? f.default]))
  for (const f of info.fields) {
    if (!fieldInUse(f, chosen)) continue
    if (f.type === 'secrets') {
      const secrets = secretsOf(given[f.id], before?.[f.id] as Record<string, string> | undefined)
      if (Object.keys(secrets).length) values[f.id] = secrets
      continue
    }
    let v = given[f.id]
    if ((v === undefined || v === '') && isSecretField(f) && before?.[f.id] !== undefined) v = before[f.id]
    if (v === undefined || v === '') v = f.default
    if (v === undefined || v === '') {
      if (f.required) throw new HTTPException(400, { message: `${f.label} is required.` })
      continue
    }
    if (f.type === 'number') {
      const n = Number(v)
      if (!Number.isFinite(n)) throw new HTTPException(400, { message: `${f.label} is a number.` })
      values[f.id] = n
    } else if (f.type === 'boolean') values[f.id] = v === true || v === 'true'
    else if (f.type === 'select') {
      if (!f.options?.some((o) => o.value === String(v))) throw new HTTPException(400, { message: `${f.label} is one of ${f.options?.map((o) => o.value).join(', ')}.` })
      values[f.id] = String(v)
    } else values[f.id] = f.type === 'textarea' ? String(v) : String(v).trim()
  }
  try {
    await checkConnection(actor.user.id, info.id, values)
  } catch (err) {
    throw new HTTPException(400, { message: `${info.name} did not connect: ${(err as Error).message}` })
  }
  IntegrationStore.save(actor.user.id, connectionIdOf(info), values)
  return c.json(entryOf(info, actor.user.id))
})

integrationRoutes.delete('/integrations/:id', (c) => {
  const actor = person(c)
  const info = integrationOf(c.req.param('id'))
  return c.json({ removed: IntegrationStore.remove(actor.user.id, connectionIdOf(info)) })
})
