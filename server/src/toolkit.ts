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
  const session = await composio().create(composioUser(userId), { toolkits: [toolkit], manageConnections: false })
  const request = await session.authorize(toolkit, { callbackUrl: back })
  if (!request.redirectUrl) throw new Error('Composio gave no sign-in page for this app.')
  return { url: request.redirectUrl }
}

/** Removes the person's connections to the app; Composio forgets the sign-in. */
export async function disconnectApp(userId: string, app: string) {
  const toolkit = CONNECT[app]
  if (!toolkit) throw new Error(`"${app}" is not in the Tool kit.`)
  const mine = (await accountsOf(userId)).filter((a) => a.toolkit.slug === toolkit)
  for (const a of mine) await composio().connectedAccounts.delete(a.id)
  sessions.delete(userId)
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

/** One Composio session per person, over every Tool kit app, reused for half an hour. */
const sessions = new Map<string, { at: number; session: Awaited<ReturnType<Composio['create']>> }>()
async function sessionOf(userId: string) {
  const kept = sessions.get(userId)
  if (kept && Date.now() - kept.at < HOUR / 2) return kept.session
  const session = await composio().create(composioUser(userId), { toolkits: TOOLKITS, manageConnections: false })
  sessions.set(userId, { at: Date.now(), session })
  return session
}

type SearchResult = { toolkit_connection_statuses?: Array<{ toolkit: string; has_active_connection: boolean; status_message?: string }> } & Record<string, unknown>

/**
 * Composio's tool search over the person's Tool kit: the tools for each job, their input schemas
 * and how to use them, and which of those apps the person has connected.
 */
export async function searchTools(userId: string, useCases: string[], connectAt: string) {
  const session = await sessionOf(userId)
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
export async function toolSchemas(userId: string, tools: string[]) {
  const session = await sessionOf(userId)
  const result = await session.executeMeta('COMPOSIO_GET_TOOL_SCHEMAS', { tool_slugs: tools })
  if (result.error) throw new Error(String(result.error))
  return result.data
}

/** Runs one of an app's tools with the person's connection. */
export async function executeTool(userId: string, tool: string, args: Record<string, unknown>, connectAt: string) {
  const session = await sessionOf(userId)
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

/** The person's Tool kit as an agent reads it: each app, its toolkit slug, and whether it is connected. */
export async function appsForAgent(userId: string) {
  const live = await activeConnections(userId)
  return Object.entries(CONNECT).map(([app, toolkit]) => ({ app, toolkit, connected: live.has(toolkit) }))
}
