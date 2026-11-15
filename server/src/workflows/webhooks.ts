/**
 * The Webhook Trigger's URL, as Sim's /api/webhooks/trigger/[path] route and its generic provider
 * (apps/sim/app/api/webhooks/trigger/[path]/route.ts, lib/webhooks/processor.ts,
 * lib/webhooks/providers/generic.ts, lib/core/idempotency/service.ts) receive a call:
 *
 * 1. The body is read (10 MB at most): JSON, a form (its "payload" field as JSON, or its fields), or
 *    multipart (each field's text, a file's name); empty is {}.
 * 2. The path names a Webhook Trigger block. None: a POST gets 404, another method 405.
 * 3. POST is taken; GET, PUT, PATCH and DELETE only with "Accept Other HTTP Methods".
 * 4. With "Require Authentication", the token must come as "Authorization: Bearer TOKEN", or in the
 *    Secret Header Name when one is set (only that one), compared in constant time.
 * 5. A delivery id (the Deduplication Field's value, or a sender's delivery header) seen in the last
 *    7 days starts no run.
 * 6. The run starts from this block, whose output is the body with "query" (when the URL has one),
 *    "method" (with other methods on) and "headers" (with that switch on, credentials withheld)
 *    merged in, the body's own fields winning. Fields of type file[] in the Input Format are stored as
 *    the space's files.
 * 7. The caller is answered at once, not when the run ends: {"message": "Webhook processed"}, or the
 *    custom status and body.
 *
 * Changed for Artifacts: the URL works once the workflow is saved (Sim's, once deployed), and "Verify
 * Test Events" answers a probe (GET, HEAD, or a POST with an empty body) with 200 for two minutes after
 * a save with it on (Sim's, for two minutes while the deploy registers the URL).
 */
import { randomUUID, timingSafeEqual } from 'node:crypto'
import { Hono } from 'hono'
import { db, now } from '../db.ts'
import { storeFile } from '../assets/images.ts'
import { PUBLIC_URL } from '../mcp/util.ts'
import type { Item } from '../spaces.ts'
import { valuesOf, type BlockState, type WorkflowState } from '../../../shared/workflow-blocks/index.ts'
import { startRun, workflowItem } from './runs.ts'
import { onWorkflowSaved, workflowData } from './workflow.ts'

db.exec(`
CREATE TABLE IF NOT EXISTS workflow_webhooks (
  path TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  block_id TEXT NOT NULL,
  verify_until INTEGER,
  created_at INTEGER NOT NULL,
  UNIQUE (item_id, block_id)
);
CREATE TABLE IF NOT EXISTS workflow_webhook_deliveries (
  key TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);
`)

/** Sim's WEBHOOK_MAX_BODY_BYTES default, its webhook dedupe window and its pending-verification time. */
const MAX_BODY_BYTES = 10 * 1024 * 1024
const DEDUPE_MS = 7 * 24 * 60 * 60_000
const VERIFY_MS = 120_000

type Hook = { path: string; item_id: string; block_id: string; verify_until: number | null }

export const webhookUrl = (path: string) => `${PUBLIC_URL}/api/webhooks/trigger/${path}`

/** The URL of each Webhook Trigger block of a workflow: block id → URL. */
export function webhookUrls(itemId: string): Record<string, string> {
  const rows = db.prepare('SELECT block_id, path FROM workflow_webhooks WHERE item_id = ?').all(itemId) as Array<{ block_id: string; path: string }>
  return Object.fromEntries(rows.map((r) => [r.block_id, webhookUrl(r.path)]))
}

/** Each Webhook Trigger block keeps one path for as long as it exists; a save with "Verify Test Events" on opens the probe window. */
function sync(item: Item, d: WorkflowState) {
  const hooks = Object.values(d.blocks).filter((b) => b.type === 'generic_webhook')
  const kept = new Set(hooks.map((b) => b.id))
  for (const row of db.prepare('SELECT block_id FROM workflow_webhooks WHERE item_id = ?').all(item.id) as Array<{ block_id: string }>) {
    if (!kept.has(row.block_id)) db.prepare('DELETE FROM workflow_webhooks WHERE item_id = ? AND block_id = ?').run(item.id, row.block_id)
  }
  for (const b of hooks) {
    const verifyUntil = valuesOf(b).verifyTestEvents === true ? now() + VERIFY_MS : null
    db.prepare(
      `INSERT INTO workflow_webhooks (path, item_id, block_id, verify_until, created_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (item_id, block_id) DO UPDATE SET verify_until = excluded.verify_until`,
    ).run(randomUUID(), item.id, b.id, verifyUntil, now())
  }
}

export function startWebhooks() {
  onWorkflowSaved(() => {}, sync)
}

// ---- receiving a call ----

const text = (body: string | null, status: number, headers: Record<string, string> = {}) => new Response(body, { status, headers })
const json = (body: unknown, status = 200) => Response.json(body, { status })
const methodNotAllowed = () => text('Method not allowed', 405, { Allow: 'POST' })
const notDeliverable = (method: string) => (method === 'POST' ? text('Not Found', 404) : methodNotAllowed())
const flag = (v: unknown) => v === true || v === 'true'

/** Sim's parseWebhookBody. */
async function parseBody(req: Request): Promise<{ body: unknown } | Response> {
  const declared = Number(req.headers.get('content-length') ?? 0)
  if (declared > MAX_BODY_BYTES) return text('Request body too large', 413)
  const buffer = Buffer.from(await req.arrayBuffer())
  if (buffer.length > MAX_BODY_BYTES) return text('Request body too large', 413)
  const raw = buffer.toString('utf8')
  if (!raw) return { body: {} }
  try {
    const type = req.headers.get('content-type') ?? ''
    if (type.includes('application/x-www-form-urlencoded')) {
      const form = new URLSearchParams(raw)
      const payload = form.get('payload')
      return { body: payload ? JSON.parse(payload) : Object.fromEntries(form.entries()) }
    }
    if (type.includes('multipart/form-data')) {
      const form = await new Response(raw, { headers: { 'content-type': type } }).formData()
      const fields: Record<string, unknown> = {}
      for (const [key, value] of form.entries()) fields[key] = typeof value === 'string' ? value : value.name
      return { body: fields }
    }
    return { body: JSON.parse(raw) }
  } catch {
    return text('Invalid payload format', 400)
  }
}

/** Sim's pending-verification probe for the generic provider. */
const isProbe = (method: string, body: unknown) =>
  method === 'GET' || method === 'HEAD' || (method === 'POST' && (!body || (typeof body === 'object' && Object.keys(body as object).length === 0)))

/** Sim's safeCompare. */
function safeEqual(a: string, b: string) {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/** Sim's verifyTokenAuth: the configured header only, or else a Bearer token. */
function tokenOk(req: Request, token: string, headerName: string | undefined) {
  if (headerName) {
    const value = req.headers.get(headerName.toLowerCase())
    return !!value && safeEqual(value, token)
  }
  const auth = req.headers.get('authorization')
  return !!auth?.toLowerCase().startsWith('bearer ') && safeEqual(auth.slice(7), token)
}

/** Sim's CREDENTIAL_HEADER_NAMES: headers never handed to the run. */
const CREDENTIAL_HEADERS = new Set(['authorization', 'authentication', 'proxy-authorization', 'www-authenticate', 'proxy-authenticate', 'cookie', 'set-cookie', 'api-key', 'apikey', 'x-api-key', 'x-apikey', 'x-api-token', 'x-auth-token', 'x-auth-key', 'x-access-token', 'x-secret', 'x-secret-key', 'x-token', 'x-functions-key', 'x-amz-security-token', 'x-goog-api-key', 'x-csrf-token', 'x-xsrf-token', 'x-sim-idempotency-key'])

/** Sim's exposedHeaders: the request's headers less credentials, the secret header, and any value carrying the token. */
function exposedHeaders(headers: Headers, config: Record<string, unknown>) {
  const withheldName = typeof config.secretHeaderName === 'string' ? config.secretHeaderName.toLowerCase() : undefined
  const token = typeof config.token === 'string' && config.token.length >= 8 ? config.token : undefined
  const out: Record<string, string> = {}
  headers.forEach((value, name) => {
    const lower = name.toLowerCase()
    if (CREDENTIAL_HEADERS.has(lower) || lower === withheldName) return
    if (token !== undefined && value.includes(token)) return
    out[lower] = value
  })
  return out
}

/** Sim's mergeRequestData: metadata under reserved keys, the body's own fields winning; a body that is not an object is kept as it is. */
function mergeRequestData(body: unknown, data: Record<string, string | Record<string, string>>) {
  const entries = Object.entries(data).filter(([, v]) => (typeof v === 'string' ? v.length > 0 : Object.keys(v).length > 0))
  if (!entries.length || !body || typeof body !== 'object' || Array.isArray(body)) return body
  const merged: Record<string, unknown> = { ...(body as Record<string, unknown>) }
  for (const [k, v] of entries) if (!Object.hasOwn(body, k)) merged[k] = v
  return merged
}

/** Sim's createWebhookIdempotencyKey: the delivery headers it reads, in its order (the Deduplication Field's value comes as the first). */
const DELIVERY_HEADERS = ['x-sim-idempotency-key', 'webhook-id', 'x-webhook-id', 'x-shopify-webhook-id', 'x-github-delivery', 'x-gitlab-event-uuid', 'x-event-id', 'x-teams-notification-id', 'svix-id', 'linear-delivery', 'greenhouse-event-id', 'x-zm-request-id', 'x-atlassian-webhook-identifier', 'idempotency-key']
function deliveryKey(hook: Hook, headers: Headers, body: unknown, field: unknown): string | null {
  let fromField: string | undefined
  if (typeof field === 'string' && field && body) {
    const v = field.split('.').reduce<unknown>((acc, k) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[k] : undefined), body)
    if (v !== undefined && v !== null && typeof v !== 'object') fromField = String(v)
  }
  // A caller's own x-sim-idempotency-key header is not taken (Sim drops it before reading the others).
  const id = fromField ?? DELIVERY_HEADERS.slice(1).map((h) => headers.get(h)).find(Boolean)
  return id ? `${hook.item_id}:${hook.block_id}:${id}` : null
}
/** True the first time a key is seen in 7 days (and remembers it). */
function firstDelivery(key: string) {
  db.prepare('DELETE FROM workflow_webhook_deliveries WHERE created_at < ?').run(now() - DEDUPE_MS)
  return db.prepare('INSERT OR IGNORE INTO workflow_webhook_deliveries (key, created_at) VALUES (?, ?)').run(key, now()).changes === 1
}

/** Input Format fields of type file[]: each file sent ({ name, data as base64 or a data: URL, mimeType }) stored as the space's file. */
function storeInputFiles(spaceId: string, block: BlockState, input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return
  const format = valuesOf(block).inputFormat
  const fields = (Array.isArray(format) ? format : []) as Array<{ name?: string; type?: string }>
  for (const f of fields.filter((x) => x.type === 'file[]' && x.name)) {
    const value = (input as Record<string, unknown>)[f.name!]
    if (!value || typeof value !== 'object') continue
    const files = (Array.isArray(value) ? value : [value]) as Array<Record<string, unknown>>
    ;(input as Record<string, unknown>)[f.name!] = files.map((file) => {
      const name = typeof file.name === 'string' ? file.name : ''
      const data = typeof file.data === 'string' ? file.data : ''
      if (!name || !data) throw new Error(`Invalid workflow upload input for field "${f.name}": each file needs a name and data.`)
      let mime = typeof file.mimeType === 'string' ? file.mimeType : typeof file.mime === 'string' ? file.mime : ''
      let base64 = data
      if (data.startsWith('data:')) {
        const at = data.indexOf(';base64,')
        if (at === -1) throw new Error(`Missing base64 marker for file: ${name}`)
        mime ||= data.slice(5, at)
        base64 = data.slice(at + 8)
      }
      return storeFile(spaceId, name, mime || 'application/octet-stream', Buffer.from(base64, 'base64'))
    })
  }
}

/** Sim's generic formatSuccessResponse: the custom acknowledgement, or null for the default. */
function customResponse(config: Record<string, unknown>): Response | null {
  if (config.responseMode !== 'custom') return null
  const code = Number(config.responseStatusCode) || 200
  const status = code >= 100 && code <= 599 ? code : 200
  // The body is a JSON field, stored as JSON: none (null) is an empty reply, anything else is sent as that JSON.
  const body = config.responseBody
  if (body === undefined || body === null || body === '') return text(null, status)
  return json(body, status)
}

async function deliver(req: Request, path: string): Promise<Response> {
  const method = req.method
  const hook = db.prepare('SELECT * FROM workflow_webhooks WHERE path = ?').get(path) as Hook | undefined
  const probing = !!hook?.verify_until && hook.verify_until > now()
  // Sim answers a GET probe before anything else.
  if ((method === 'GET' || method === 'HEAD') && probing) return json({ status: 'ok', message: 'Webhook endpoint verified' })

  const parsed = await parseBody(req)
  if (parsed instanceof Response) return parsed
  const { body } = parsed

  const item = hook ? workflowItem(hook.item_id) : null
  const block = item && hook ? workflowData(item).blocks[hook.block_id] : undefined
  if (!hook || !item || !block || block.type !== 'generic_webhook' || block.enabled === false) return notDeliverable(method)
  const config = valuesOf(block)
  if (method !== 'POST' && !(flag(config.acceptOtherMethods) && ['GET', 'HEAD', 'PUT', 'PATCH', 'DELETE'].includes(method))) return methodNotAllowed()
  if (probing && isProbe(method, body)) return json({ status: 'ok', message: 'Webhook endpoint verified' })

  if (flag(config.requireAuth)) {
    const token = typeof config.token === 'string' ? config.token : ''
    if (!token) return text('Unauthorized - Authentication required but no token configured', 401)
    const headerName = typeof config.secretHeaderName === 'string' && config.secretHeaderName.trim() ? config.secretHeaderName.trim() : undefined
    if (!tokenOk(req, token, headerName)) return text('Unauthorized - Invalid authentication token', 401)
  }

  const answer = customResponse(config) ?? json({ message: 'Webhook processed' })
  const key = deliveryKey(hook, req.headers, body, config.idempotencyField)
  if (key && !firstDelivery(key)) return answer

  const query = Object.fromEntries(new URL(req.url).searchParams)
  const input = mergeRequestData(body, {
    ...(flag(config.acceptOtherMethods) ? { method } : {}),
    query,
    ...(flag(config.exposeRequestHeaders) ? { headers: exposedHeaders(req.headers, config) } : {}),
  })
  try {
    storeInputFiles(item.space_id, block, input)
  } catch (err) {
    return json({ error: (err as Error).message }, 400)
  }
  try {
    startRun(item, { startedBy: 'webhook', trigger: hook.block_id, input: input as Record<string, unknown>, concurrent: true })
  } catch (err) {
    console.error(`[workflow] ${item.id} webhook run did not start: ${(err as Error).message}`)
    return json({ error: 'Internal server error' }, 500)
  }
  return answer
}

export const webhookRoutes = new Hono()
webhookRoutes.on(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], '/webhooks/trigger/:path', (c) => deliver(c.req.raw, c.req.param('path')))
