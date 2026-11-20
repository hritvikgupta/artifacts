/**
 * The Tool kit: people connect the apps they already use (Gmail, Slack, Salesforce, … the role
 * pages' apps, shared/toolkits.ts) through Composio, and their agents use those apps' tools.
 *
 * Composio keeps the sign-ins and runs the tools; Artifacts keeps nothing of them. A person is the
 * Composio user `artifacts_<user id>` (one Composio project serves several apps, so the prefix says
 * whose a connection is). The key is COMPOSIO_API_KEY in server/.env.local.
 */
import { Composio } from '@composio/core'
import { CONNECT, type ToolkitApp } from '../../shared/toolkits.ts'
import { type Actor } from './auth.ts'
import { ARTIFACT_AGENT_ID } from './db.ts'

const API = 'https://backend.composio.dev/api/v3.1'
const HOUR = 60 * 60_000

let client: Composio | null = null
function composio() {
  if (!process.env.COMPOSIO_API_KEY) throw new Error('Connected apps are not set up on this server (COMPOSIO_API_KEY is missing).')
  return (client ??= new Composio())
}

const composioUser = (userId: string) => `artifacts_${userId}`
const TOOLKITS = Object.values(CONNECT)

// ---- what each app is (Composio's catalogue, kept for a few hours) ----

type CatalogEntry = { slug: string; meta: { description: string; tools_count: number }; composio_managed_auth_schemes?: string[] }
let catalog: { at: number; bySlug: Map<string, CatalogEntry> } | null = null

async function catalogue() {
  if (catalog && Date.now() - catalog.at < 6 * HOUR) return catalog.bySlug
  const bySlug = new Map<string, CatalogEntry>()
  let cursor = ''
  do {
    const url = new URL(`${API}/toolkits`)
    url.searchParams.set('limit', '1000')
    if (cursor) url.searchParams.set('cursor', cursor)
    const res = await fetch(url, { headers: { 'x-api-key': process.env.COMPOSIO_API_KEY ?? '' } })
    if (!res.ok) throw new Error(`Composio's list of apps did not load (${res.status}).`)
    const page = (await res.json()) as { items: CatalogEntry[]; next_cursor?: string | null }
    for (const t of page.items) if (TOOLKITS.includes(t.slug)) bySlug.set(t.slug, t)
    cursor = page.next_cursor ?? ''
  } while (cursor)
  catalog = { at: Date.now(), bySlug }
  return bySlug
}

// ---- a person's connections ----

type Account = { id: string; status: string; createdAt: string; toolkit: { slug: string } }

async function accountsOf(userId: string): Promise<Account[]> {
  const out: Account[] = []
  let cursor: string | undefined
  do {
    const page = await composio().connectedAccounts.list({ userIds: [composioUser(userId)], toolkitSlugs: TOOLKITS, limit: 100, cursor })
    out.push(...(page.items as Account[]))
    cursor = page.nextCursor ?? undefined
  } while (cursor)
  return out
}

/** The person's live connection for each toolkit (the newest, when there are several). */
async function activeConnections(userId: string) {
  const live = new Map<string, Account>()
  for (const a of await accountsOf(userId)) {
    if (a.status !== 'ACTIVE') continue
    const had = live.get(a.toolkit.slug)
    if (!had || had.createdAt < a.createdAt) live.set(a.toolkit.slug, a)
  }
  return live
}

/** Every Tool kit app with what it is and the person's connection to it. */
export async function toolkitApps(userId: string): Promise<ToolkitApp[]> {
  const [info, live] = await Promise.all([catalogue(), activeConnections(userId)])
  return Object.entries(CONNECT).map(([id, toolkit]) => {
    const t = info.get(toolkit)
    const c = live.get(toolkit)
    return {
      id,
      toolkit,
      description: t?.meta.description ?? '',
      tools: t?.meta.tools_count ?? 0,
      auth: t?.composio_managed_auth_schemes?.length ? 'sign_in' : 'key',
      connection: c ? { id: c.id, status: c.status, since: c.createdAt } : null,
    }
  })
}

/** Composio's page where the person signs in to the app (or gives its key); they come back to `back`. */
export async function connectApp(userId: string, app: string, back: string) {
  const toolkit = CONNECT[app]
  if (!toolkit) throw new Error(`"${app}" is not in the Tool kit.`)
  const session = await createSession(userId, [toolkit])
  const request = await session.authorize(toolkit, { callbackUrl: back })
  if (!request.redirectUrl) throw new Error('Composio gave no sign-in page for this app.')
  return { url: request.redirectUrl }
}

// ---- apps whose sign-in Composio cannot set up by itself ----

/**
 * The project's own sign-in setup (Composio's "auth config") of each app Composio refused to set one up for by itself:
 * an app signed in to with the person's key whose setup takes a value (Brex's API base URL), or that Composio just does
 * not make (Infisical). Learnt from Composio's refusal (code 4300), kept for the life of the process.
 */
const ownSetup = new Map<string, string>()

const composioApi = (path: string, init?: RequestInit) =>
  fetch(`https://backend.composio.dev/api/v3${path}`, { ...init, headers: { 'x-api-key': process.env.COMPOSIO_API_KEY ?? '', 'Content-Type': 'application/json', ...(init?.headers ?? {}) } })

type AuthField = { name: string; required?: boolean; default?: string | null }
type AuthDetail = { mode: string; fields?: { auth_config_creation?: { required?: AuthField[]; optional?: AuthField[] } } }

/**
 * The app's sign-in setup in the project: one there already (not Composio's own), else one made of the app's first
 * sign-in kind that is not OAuth (the person's key or token) whose setup values all have Composio's defaults. An app
 * with none needs a sign-in app of Artifacts' own, which is not made here.
 */
async function setupOf(toolkit: string): Promise<string> {
  const listed = await composioApi(`/auth_configs?toolkit_slug=${encodeURIComponent(toolkit)}&limit=50`)
  if (!listed.ok) throw new Error(`Composio's sign-in setups for ${toolkit} did not load (${listed.status}).`)
  const items = ((await listed.json()) as { items?: Array<{ id: string; status?: string; is_composio_managed?: boolean; toolkit?: { slug?: string } }> }).items ?? []
  const had = items.find((i) => i.toolkit?.slug === toolkit && i.status !== 'DISABLED' && !i.is_composio_managed)
  if (had) return had.id
  const t = await composioApi(`/toolkits/${encodeURIComponent(toolkit)}`)
  if (!t.ok) throw new Error(`Composio's details of ${toolkit} did not load (${t.status}).`)
  const details = ((await t.json()) as { auth_config_details?: AuthDetail[] }).auth_config_details ?? []
  const kind = details.find((d) => !/OAUTH/.test(d.mode) && (d.fields?.auth_config_creation?.required ?? []).every((f) => f.default))
  if (!kind) throw new Error(`${toolkit} has no sign-in Composio sets up without a sign-in app of Artifacts' own.`)
  const credentials = Object.fromEntries((kind.fields?.auth_config_creation?.required ?? []).map((f) => [f.name, f.default]))
  const made = await composioApi('/auth_configs', { method: 'POST', body: JSON.stringify({ toolkit: { slug: toolkit }, auth_config: { type: 'use_custom_auth', authScheme: kind.mode, credentials } }) })
  if (!made.ok) throw new Error(`Composio did not make the sign-in setup for ${toolkit} (${made.status}).`)
  return ((await made.json()) as { auth_config: { id: string } }).auth_config.id
}

/** A Composio session over the person's apps, naming the project's own setup for each app Composio does not set up itself. */
async function createSession(userId: string, toolkits: string[]) {
  const make = () => {
    const authConfigs = Object.fromEntries(toolkits.filter((t) => ownSetup.has(t)).map((t) => [t, ownSetup.get(t)!]))
    return composio().create(composioUser(userId), { toolkits, manageConnections: false, ...(Object.keys(authConfigs).length ? { authConfigs } : {}) })
  }
  try {
    return await make()
  } catch (err) {
    // "The following toolkits require auth configs but none exist and cannot be auto-created: brex, infisical."
    const refused = /cannot be auto-created:\s*([a-z0-9_,\s-]+)/i.exec((err as Error).message)?.[1]?.split(',').map((x) => x.trim()).filter((x) => toolkits.includes(x))
    if (!refused?.length) throw err
    for (const toolkit of refused) ownSetup.set(toolkit, await setupOf(toolkit))
    return make()
  }
}

/** Removes the person's connections to the app; Composio forgets the sign-in. */
export async function disconnectApp(userId: string, app: string) {
  const toolkit = CONNECT[app]
  if (!toolkit) throw new Error(`"${app}" is not in the Tool kit.`)
  const mine = (await accountsOf(userId)).filter((a) => a.toolkit.slug === toolkit)
  for (const a of mine) await composio().connectedAccounts.delete(a.id)
  for (const key of sessions.keys()) if (key.startsWith(`${userId}|`)) sessions.delete(key)
  return { removed: mine.length }
}

// ---- agents using a person's apps ----

/**
 * Whose apps an agent works with, or null: the built-in agent works for whoever asked it; an agent
 * of someone's own works with its owner's apps, and only on its owner's own requests (someone
 * else's request must not reach into the owner's mail or files, nor theirs into the owner's agent).
 */
export function appsOwner(actor: Actor): string | null {
  if (actor.agentId === ARTIFACT_AGENT_ID) return actor.task?.requesterId ?? null
  if (actor.task && actor.task.requesterId !== actor.user.id) return null
  return actor.user.id
}

/**
 * One Composio session per person and set of apps, reused for half an hour: over every Tool kit app
 * (an outside agent), or over the apps attached to a workflow Agent (its App blocks), whose search
 * then finds only those apps' tools.
 */
const sessions = new Map<string, { at: number; session: Awaited<ReturnType<Composio['create']>> }>()
async function sessionOf(userId: string, toolkits: string[] = TOOLKITS) {
  const key = `${userId}|${[...toolkits].sort().join(',')}`
  const kept = sessions.get(key)
  if (kept && Date.now() - kept.at < HOUR / 2) return kept.session
  const session = await createSession(userId, toolkits)
  sessions.set(key, { at: Date.now(), session })
  return session
}

type SearchResult = { toolkit_connection_statuses?: Array<{ toolkit: string; has_active_connection: boolean; status_message?: string }> } & Record<string, unknown>

/**
 * Composio's tool search over the person's Tool kit (or the given apps only): the tools for each job,
 * their input schemas and how to use them, and which of those apps the person has connected.
 */
export async function searchTools(userId: string, useCases: string[], connectAt: string, toolkits?: string[]) {
  const session = await sessionOf(userId, toolkits)
  const result = await session.executeMeta('COMPOSIO_SEARCH_TOOLS', { queries: useCases.map((use_case) => ({ use_case })) })
  if (result.error) throw new Error(String(result.error))
  const data = result.data as SearchResult
  // Connecting happens in the Tool kit, not through Composio's own connection tool.
  for (const s of data.toolkit_connection_statuses ?? []) {
    if (!s.has_active_connection) s.status_message = `Not connected. The person connects ${s.toolkit} in Tool kit (${connectAt}); then its tools run.`
    else delete s.status_message
  }
  return data
}

/** The input schemas of tools whose slugs a search returned (it gives some as references only). */
export async function toolSchemas(userId: string, tools: string[], toolkits?: string[]) {
  await onlyThese(tools, toolkits)
  const session = await sessionOf(userId, toolkits)
  const result = await session.executeMeta('COMPOSIO_GET_TOOL_SCHEMAS', { tool_slugs: tools })
  if (result.error) throw new Error(String(result.error))
  return result.data
}

/** One Composio tool by its slug: its name, what it does, its toolkit and its input schema (kept an hour). */
const tools = new Map<string, { at: number; tool: Promise<{ slug: string; name: string; description: string; toolkit: string; inputSchema: Record<string, unknown> }> }>()
export function composioTool(slug: string) {
  const kept = tools.get(slug)
  if (kept && Date.now() - kept.at < HOUR) return kept.tool
  const tool = composio()
    .tools.getRawComposioToolBySlug(slug)
    .then((t) => ({ slug: t.slug, name: t.name, description: t.description ?? t.name, toolkit: t.toolkit?.slug ?? '', inputSchema: (t.inputParameters ?? { type: 'object', properties: {} }) as Record<string, unknown> }))
  tools.set(slug, { at: Date.now(), tool })
  tool.catch(() => tools.delete(slug))
  return tool
}

/** Refuses a tool of an app outside the given ones (an Agent's attached apps). */
async function onlyThese(slugs: string[], toolkits?: string[]) {
  if (!toolkits) return
  for (const slug of slugs) {
    const t = await composioTool(slug).catch(() => null)
    if (t && !toolkits.includes(t.toolkit)) throw new Error(`${slug} is a tool of ${t.toolkit}, which is not one of this Agent's apps (${toolkits.join(', ')}). Attach an App block for ${t.toolkit} to use it.`)
  }
}

/** Runs one of an app's tools with the person's connection (only the given apps' tools, when given). */
export async function executeTool(userId: string, tool: string, args: Record<string, unknown>, connectAt: string, toolkits?: string[]) {
  await onlyThese([tool], toolkits)
  const session = await sessionOf(userId, toolkits)
  try {
    const result = await session.execute(tool, args)
    return { data: result.data, error: result.error ?? null, log_id: result.logId ?? null }
  } catch (err) {
    // Composio's own message, without its JSON around it; an app not connected says where to connect it.
    const detail = (err as { error?: { error?: { message?: string; slug?: string } } }).error?.error
    if (!detail?.message) throw err
    throw new Error(detail.slug === 'ToolRouterV2_NoActiveConnection' ? `${detail.message} The person connects it in Tool kit (${connectAt}).` : detail.message)
  }
}

/** The person's Tool kit (or the given apps only) as an agent reads it: each app, its toolkit slug, and whether it is connected. */
export async function appsForAgent(userId: string, toolkits?: string[]) {
  const live = await activeConnections(userId)
  return Object.entries(CONNECT)
    .filter(([, toolkit]) => !toolkits || toolkits.includes(toolkit))
    .map(([app, toolkit]) => ({ app, toolkit, connected: live.has(toolkit) }))
}

// ---- the App block: an app's trigger events and tools, and its triggers switched on for a person ----

/** One of an app's trigger events: its settings (a JSON Schema) and the event's fields (a JSON Schema). */
export type AppEvent = { slug: string; name: string; description: string; config: { properties?: Record<string, Record<string, unknown>>; required?: string[] }; payload: { properties?: Record<string, Record<string, unknown>> } }
export type AppTool = { slug: string; name: string; description: string }
const appEvents = new Map<string, { at: number; v: Promise<AppEvent[]> }>()
const appToolLists = new Map<string, { at: number; v: Promise<AppTool[]> }>()

/** The trigger events Composio has for an app (kept an hour). */
export function appTriggerTypes(toolkit: string): Promise<AppEvent[]> {
  const kept = appEvents.get(toolkit)
  if (kept && Date.now() - kept.at < HOUR) return kept.v
  const v = composio()
    .triggers.listTypes({ toolkits: [toolkit], limit: 200 })
    .then((r) => ((r.items ?? []) as Array<Record<string, unknown>>).map((t) => ({ slug: String(t.slug), name: String(t.name ?? t.slug), description: String(t.description ?? ''), config: (t.config ?? {}) as AppEvent['config'], payload: (t.payload ?? {}) as AppEvent['payload'] })))
  appEvents.set(toolkit, { at: Date.now(), v })
  v.catch(() => appEvents.delete(toolkit))
  return v
}

/** The tools Composio has for an app (kept an hour). */
export function appTools(toolkit: string): Promise<AppTool[]> {
  const kept = appToolLists.get(toolkit)
  if (kept && Date.now() - kept.at < HOUR) return kept.v
  const v = composio()
    .tools.getRawComposioTools({ toolkits: [toolkit], limit: 1000 })
    .then((list) => list.map((t) => ({ slug: t.slug, name: t.name, description: t.description ?? t.name })))
  appToolLists.set(toolkit, { at: Date.now(), v })
  v.catch(() => appToolLists.delete(toolkit))
  return v
}

/** Whether the person has a live connection to the app. */
export async function appConnected(userId: string, toolkit: string) {
  return (await activeConnections(userId)).has(toolkit)
}

/** Switches an app's trigger event on for the person's connection; returns Composio's trigger id. */
export async function createAppTrigger(userId: string, event: string, config: Record<string, unknown>) {
  const r = await composio().triggers.create(composioUser(userId), event, { triggerConfig: config })
  return r.triggerId
}

export async function deleteAppTrigger(triggerId: string) {
  await composio().triggers.delete(triggerId)
}

/** Composio's live delivery of trigger events (no webhook URL is set on the shared Composio project). */
export async function listenAppTriggers(on: (event: { id: string; triggerSlug: string; userId: string; payload?: Record<string, unknown>; metadata?: { id?: string } }) => void) {
  if (!process.env.COMPOSIO_API_KEY) return
  await composio().triggers.subscribe(on as never)
}
