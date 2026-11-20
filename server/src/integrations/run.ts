/**
 * Runs an integration's tool for a person, as Sim's executor runs one (apps/sim/tools/index.ts and
 * tools/request-transport.ts, commit 50dd74c0):
 * - its params: the person's saved connection fills those named by the integration's fields in use
 *   (shared/integrations.ts; a field may fill several, as AWS's key fills accessKeyId and awsAccessKeyId), and its
 *   credential adds what Sim's saved credential would (credentials.ts); the agent gives the rest. A field the tool lets
 *   the agent set too (`user-or-llm`, a MySQL database) takes the agent's value when it gives one. Missing params take
 *   their `default`; a required one still missing is refused.
 * - a file param takes an Artifacts upload (its URL or id), which the tool reads if the person may open it; a file a
 *   tool returns (S3 get object, a Supabase download, a Databricks chart) is kept in the space the call names.
 * - Call any API: `{{NAME}}` in the agent's input is the person's secret of that name, put in when the request is
 *   sent, and taken back out of the answer, so the agent never holds it.
 * - an in-process tool: its `operation.input(params)` goes to its service's operation (operations/<service>/), whose
 *   Response the tool's transformResponse reads; an HTTP tool: its request (url, method, headers, body as Sim encodes
 *   it) is sent to a public address only, connected to the address checked (and so on for each redirect), 202/204/205
 *   answer { status }, and transformResponse (else the JSON) is its output. A failed answer is an error in the
 *   service's own words.
 * - the agent sees each tool's params but the connection's (toolSchema), so a password never reaches a model.
 */
import { randomUUID } from 'node:crypto'
import http from 'node:http'
import https from 'node:https'
import zlib from 'node:zlib'
import { fieldInUse, INTEGRATION_BY_ID, type IntegrationInfo } from '../../../shared/integrations.ts'
import { storedFile, storeFile } from '../assets/images.ts'
import { PUBLIC_URL } from '../mcp/util.ts'
import { checkAwsIdentity, CREDENTIAL_PARAMS, credentialParams } from './credentials.ts'
import { getErrorMessage } from './kit/errors.ts'
import { uploadIdOf } from './kit/files.ts'
import { createPinnedLookup, DEFAULT_MAX_RESPONSE_BYTES, validateUrlWithDNS } from './kit/input-validation.ts'
import { type ExecutableToolConfig, isInternalToolConfig, type ToolConfig, type ToolParam, type ToolResponse } from './kit/types.ts'
import { OPERATIONS, TOOL_BY_ID, TOOLS_OF } from './registry.ts'
import { type ConnectionValues, IntegrationStore } from './store.ts'

/** How long one tool call may take. */
const CALL_TIMEOUT_MS = 5 * 60_000
/** The longest a tool's own deadline (Call any API's timeout) may be: Sim's 10 minutes. */
const MAX_DEADLINE_MS = 10 * 60_000
const MAX_REDIRECTS = 5

/** The id a saved connection is kept under: its own, or the one it shares (every AWS service: "aws"). */
export const connectionIdOf = (info: IntegrationInfo) => info.connectionId ?? info.id
/** Whether a tool of it runs only once the person connects it (Call any API's secrets are optional). */
export const needsConnection = (info: IntegrationInfo) => info.fields.some((f) => f.required)

const agentMaySet = (p: ToolParam) => p.visibility === 'user-or-llm' || p.visibility === 'llm-only'

/** The params the connection (its fields, its credential) fills, which the agent does not give. */
function connectionParams(integration: string, tool: ExecutableToolConfig): Set<string> {
  const owned = new Set(CREDENTIAL_PARAMS[integration] ?? [])
  for (const f of INTEGRATION_BY_ID[integration]?.fields ?? [])
    for (const name of f.params ?? [f.id]) if (tool.params[name] && !agentMaySet(tool.params[name])) owned.add(name)
  return owned
}

/** The params the agent gives: every param but the connection's own and the hidden ones (a file is the agent's to give). */
function agentParams(integration: string, tool: ExecutableToolConfig): Array<[string, ToolParam]> {
  const owned = connectionParams(integration, tool)
  return Object.entries(tool.params).filter(([name, p]) => !owned.has(name) && (p.visibility !== 'hidden' || p.type === 'file'))
}

const JSON_TYPE: Record<string, string> = { string: 'string', number: 'number', boolean: 'boolean', array: 'array', object: 'object', json: 'object', file: 'string' }
const FILE_NOTE = 'An Artifacts file: its URL (…/api/uploads/<id>) or id, from a space the person can open.'

/** A tool's input schema as the agent sees it: its params without the connection's. */
export function toolSchema(toolId: string): { name: string; description: string; integration: string; inputSchema: Record<string, unknown> } {
  const found = TOOL_BY_ID.get(toolId)
  if (!found) throw new Error(`There is no integration tool "${toolId}". integration_list names them.`)
  const properties: Record<string, unknown> = {}
  const required: string[] = []
  const filledBy = new Set((INTEGRATION_BY_ID[found.integration]?.fields ?? []).flatMap((f) => f.params ?? [f.id]))
  for (const [name, p] of agentParams(found.integration, found.tool)) {
    const type = JSON_TYPE[p.type] ?? 'string'
    const description = p.type === 'file' ? `${FILE_NOTE} ${p.description ?? ''}`.trim() : p.description
    properties[name] = {
      ...(p.type === 'json' ? {} : { type }),
      ...(description ? { description } : {}),
      ...(p.items ? { items: p.items } : type === 'array' ? { items: {} } : {}),
      ...(p.default !== undefined ? { default: p.default } : {}),
    }
    // A param the connection fills when the agent leaves it out is not required of the agent.
    if (p.required && !filledBy.has(name)) required.push(name)
  }
  return { name: found.tool.name, description: found.tool.description, integration: found.integration, inputSchema: { type: 'object', properties, ...(required.length ? { required } : {}) } }
}

/** Every tool of these integrations, in a line each: what an agent picks from. */
export function toolList(integrations: string[]) {
  return integrations.flatMap((id) => (TOOLS_OF[id] ?? []).map((t) => ({ tool: t.id, integration: id, name: t.name, description: t.description })))
}

/** An Artifacts file the agent named, as a tool's file input (kit/files.ts reads it, once the person's access is checked). */
function fileInput(value: unknown): unknown {
  const ref = typeof value === 'string' ? value : value && typeof value === 'object' ? ((value as { url?: unknown }).url ?? (value as { id?: unknown }).id ?? (value as { key?: unknown }).key) : undefined
  const id = typeof ref === 'string' ? uploadIdOf(ref) : undefined
  if (!id) throw new Error(`A file is given as an Artifacts file: its URL (${PUBLIC_URL}/api/uploads/<id>) or id. Got ${JSON.stringify(value).slice(0, 120)}.`)
  const file = storedFile(id)
  if (!file) throw new Error(`There is no Artifacts file ${id}.`)
  return { id, key: id, url: `/api/uploads/${id}`, name: file.name, size: file.size, type: file.mime }
}

/** The params a call runs with: the agent's, the connection's over them (but where the agent may set it), defaults last. */
function paramsOf(integration: string, tool: ExecutableToolConfig, args: Record<string, unknown>, saved: ConnectionValues | undefined): Record<string, unknown> {
  const fields = INTEGRATION_BY_ID[integration]?.fields ?? []
  const params: Record<string, unknown> = {}
  const agentMay = new Set(agentParams(integration, tool).map(([name]) => name))
  for (const [k, v] of Object.entries(args)) {
    if (!agentMay.has(k) || v === undefined || v === null || v === '') continue
    params[k] = tool.params[k].type === 'file' ? fileInput(v) : v
  }
  const values: Record<string, unknown> = Object.fromEntries(fields.map((f) => [f.id, saved?.[f.id] ?? f.default]))
  for (const f of fields) {
    if (!fieldInUse(f, values)) continue
    const value = values[f.id]
    if (value === undefined || value === '') continue
    for (const name of f.params ?? [f.id]) {
      if (!tool.params[name]) continue
      if (!(agentMaySet(tool.params[name]) && params[name] !== undefined)) params[name] = value
    }
  }
  for (const [name, p] of Object.entries(tool.params)) if (params[name] === undefined && p.default !== undefined) params[name] = p.default
  return params
}

/** A required param still missing, refused in words: the connection's when it would come from there. */
function refuseMissing(integration: string, tool: ExecutableToolConfig, params: Record<string, unknown>) {
  const missing = Object.entries(tool.params).filter(([name, p]) => p.required && (params[name] === undefined || params[name] === ''))
  if (!missing.length) return
  const owned = connectionParams(integration, tool)
  const fromConnection = missing.filter(([name]) => owned.has(name)).map(([n]) => n)
  if (fromConnection.length) throw new Error(`${INTEGRATION_BY_ID[integration]?.name ?? integration} is not connected: its ${fromConnection.join(', ')} come from the person's connection in Tool kit.`)
  throw new Error(`${tool.id} needs ${missing.map(([n]) => n).join(', ')}.`)
}

const SECRET_REF = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g

/** Call any API's `{{NAME}}`s replaced by the person's secrets, everywhere in its input. */
function withSecrets(value: unknown, secrets: Record<string, string>): unknown {
  if (typeof value === 'string')
    return value.replace(SECRET_REF, (_, name: string) => {
      if (!(name in secrets)) throw new Error(`There is no secret named ${name}. The person adds secrets to Call any API in Tool kit; the ones saved are: ${Object.keys(secrets).join(', ') || 'none'}.`)
      return secrets[name]
    })
  if (Array.isArray(value)) return value.map((v) => withSecrets(v, secrets))
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withSecrets(v, secrets)]))
  return value
}

/** An answer with every secret's value written back as its `{{NAME}}` (an API that echoes a header, an error quoting the URL). */
function withoutSecrets(output: Record<string, unknown>, secrets: Record<string, string>): Record<string, unknown> {
  const pairs = Object.entries(secrets).filter(([, v]) => v.length >= 4)
  if (!pairs.length) return output
  let text = JSON.stringify(output)
  for (const [name, value] of pairs) text = text.split(JSON.stringify(value).slice(1, -1)).join(`{{${name}}}`)
  return JSON.parse(text) as Record<string, unknown>
}

const isBytes = (v: unknown): v is Uint8Array => v instanceof Uint8Array
const TEXT_TYPE = /^(text\/|application\/(json|xml|csv|x-ndjson|yaml))/

/**
 * The files a tool returned ({ name, mimeType, data: bytes }), kept: in the space the call names, as Artifacts files
 * the agent links to; with no space, a small text file's text, else what it was and that it was not kept.
 */
export function keepFiles(value: unknown, spaceId: string | undefined): unknown {
  if (Array.isArray(value)) return value.map((v) => keepFiles(v, spaceId))
  if (!value || typeof value !== 'object' || isBytes(value)) return value
  const o = value as Record<string, unknown>
  if (isBytes(o.data) && (typeof o.name === 'string' || typeof o.mimeType === 'string')) {
    const name = typeof o.name === 'string' ? o.name : 'file'
    const mimeType = typeof o.mimeType === 'string' ? o.mimeType : 'application/octet-stream'
    const bytes = Buffer.from(o.data)
    if (spaceId) {
      const stored = storeFile(spaceId, name, mimeType, bytes)
      return { name, mimeType, size: bytes.length, url: `${PUBLIC_URL}${stored.url}`, file_id: stored.id }
    }
    if (TEXT_TYPE.test(mimeType) && bytes.length <= 200_000) return { name, mimeType, size: bytes.length, text: bytes.toString('utf8') }
    return { name, mimeType, size: bytes.length, kept: false, note: 'Not kept: run the tool again with space_id to keep the file in a space.' }
  }
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, keepFiles(v, spaceId)]))
}

/** A failed answer's words: the service's own message when its body carries one. */
async function failureOf(response: Response, toolId: string): Promise<Error> {
  const text = await response.text().catch(() => '')
  let data: unknown = text
  try {
    data = JSON.parse(text)
  } catch {}
  const said = data && typeof data === 'object' ? ((data as { error?: unknown }).error ?? (data as { message?: unknown }).message) : data
  const words = typeof said === 'string' ? said : said && typeof said === 'object' && typeof (said as { message?: unknown }).message === 'string' ? (said as { message: string }).message : text
  return new Error(`${toolId} failed (${response.status}${response.statusText ? ` ${response.statusText}` : ''}): ${String(words || 'no message').slice(0, 2000)}`)
}

/** A request body as bytes and its content type: a form or a file encoded as fetch would. */
async function bodyBytes(body: unknown): Promise<{ bytes?: Buffer; contentType?: string }> {
  if (body === undefined || body === null) return {}
  if (typeof body === 'string') return { bytes: Buffer.from(body) }
  const encoded = new Request('http://body.invalid', { method: 'POST', body: body as BodyInit })
  return { bytes: Buffer.from(await encoded.arrayBuffer()), contentType: encoded.headers.get('content-type') ?? undefined }
}

/** One request connected to the address checked, its whole answer read (at most `limit` bytes), not following redirects. */
function pinnedRequest(url: URL, resolvedIP: string, o: { method: string; headers: Headers; body?: Buffer; signal: AbortSignal; limit: number }): Promise<{ status: number; statusText: string; headers: Headers; body: Buffer }> {
  const lib = url.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    const req = lib.request(url, { method: o.method, headers: Object.fromEntries(o.headers), lookup: createPinnedLookup(resolvedIP), signal: o.signal, ...(url.protocol === 'https:' ? { servername: url.hostname } : {}) }, (res) => {
      const chunks: Buffer[] = []
      let size = 0
      res.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > o.limit) req.destroy(new Error(`The answer is over ${o.limit} bytes`))
        else chunks.push(chunk)
      })
      res.on('error', reject)
      res.on('end', () => {
        const headers = new Headers()
        for (let i = 0; i < res.rawHeaders.length; i += 2) headers.append(res.rawHeaders[i], res.rawHeaders[i + 1])
        // Decoded as fetch decodes it: the answer's bytes as the service meant them, its encoding headers dropped.
        let body = Buffer.concat(chunks)
        const encoding = (headers.get('content-encoding') ?? '').trim().toLowerCase()
        try {
          if (encoding === 'gzip' || encoding === 'x-gzip') body = zlib.gunzipSync(body, { maxOutputLength: o.limit })
          else if (encoding === 'deflate') body = zlib.inflateSync(body, { maxOutputLength: o.limit })
          else if (encoding === 'br') body = zlib.brotliDecompressSync(body, { maxOutputLength: o.limit })
          else if (encoding === 'zstd') body = zlib.zstdDecompressSync(body, { maxOutputLength: o.limit })
        } catch (err) {
          return reject(new Error(`The answer's ${encoding} encoding could not be read: ${(err as Error).message}`))
        }
        if (encoding && encoding !== 'identity') {
          headers.delete('content-encoding')
          headers.delete('content-length')
        }
        resolve({ status: res.statusCode ?? 0, statusText: res.statusMessage ?? '', headers, body })
      })
    })
    req.on('error', reject)
    if (o.body) req.write(o.body)
    req.end()
  })
}

/** An HTTP tool's request sent as Sim's executor sends it, to public addresses only; its answer as a Response. */
async function sendRequest(tool: ToolConfig, params: Record<string, unknown>, signal: AbortSignal): Promise<Response> {
  if (typeof params.proxyUrl === 'string' && params.proxyUrl.trim()) throw new Error(`${tool.id}: Artifacts sends requests directly; a proxy is not supported.`)
  let url = typeof tool.request.url === 'function' ? tool.request.url(params) : tool.request.url
  let method = String(typeof tool.request.method === 'function' ? tool.request.method(params) : (params.method as string) || tool.request.method || 'GET').toUpperCase()
  const headers = new Headers(tool.request.headers ? tool.request.headers(params) : {})
  let body: Buffer | undefined
  if (method !== 'GET' && method !== 'HEAD' && tool.request.body) {
    const b = tool.request.body(params)
    const contentType = headers.get('content-type')
    const preformatted = contentType === 'application/x-ndjson' || contentType === 'application/x-www-form-urlencoded'
    const raw = preformatted && b && typeof b === 'object' && 'body' in b ? (b as { body: unknown }).body : b instanceof FormData || b instanceof URLSearchParams || b instanceof Blob ? b : typeof b === 'string' ? b : JSON.stringify(b)
    const encoded = await bodyBytes(raw)
    body = encoded.bytes
    if (encoded.contentType && (b instanceof FormData || !contentType)) headers.set('content-type', encoded.contentType)
  }
  const policy = tool.request.redirectPolicy?.(params)
  const sensitive = new Set(['authorization', 'cookie', 'proxy-authorization', ...(policy?.sensitiveHeaders ?? []).map((h) => h.toLowerCase())])
  const deadline = tool.timeoutParamIsDeadline && Number(params.timeout) > 0 ? AbortSignal.any([signal, AbortSignal.timeout(Math.min(Number(params.timeout), MAX_DEADLINE_MS))]) : signal
  for (let hop = 0; ; hop++) {
    const target = new URL(url)
    const checked = await validateUrlWithDNS(url, 'url')
    if (!checked.isValid) throw new Error(`${tool.id} may not send to ${target.host}: ${checked.error}`)
    const answer = await pinnedRequest(target, checked.resolvedIP, { method, headers, body, signal: deadline, limit: DEFAULT_MAX_RESPONSE_BYTES })
    const location = answer.headers.get('location')
    if ([301, 302, 303, 307, 308].includes(answer.status) && location && hop < MAX_REDIRECTS) {
      const next = new URL(location, target)
      if (next.origin !== target.origin && (tool.request.stripAuthOnRedirect || policy?.sendCredentialsOnCrossOriginRedirect === false)) for (const h of sensitive) headers.delete(h)
      if (answer.status === 303 || ((answer.status === 301 || answer.status === 302) && method === 'POST')) {
        method = 'GET'
        body = undefined
        headers.delete('content-type')
        headers.delete('content-length')
      }
      url = next.toString()
      continue
    }
    const empty = answer.status === 204 || answer.status === 205 || answer.status === 304 || method === 'HEAD'
    return new Response(empty ? null : new Uint8Array(answer.body), { status: answer.status, statusText: answer.statusText, headers: answer.headers })
  }
}

async function runResolved(integration: string, tool: ExecutableToolConfig, params: Record<string, unknown>, o: { userId: string; signal?: AbortSignal }): Promise<ToolResponse> {
  const signal = o.signal ? AbortSignal.any([o.signal, AbortSignal.timeout(CALL_TIMEOUT_MS)]) : AbortSignal.timeout(CALL_TIMEOUT_MS)
  if (isInternalToolConfig(tool)) {
    const handler = OPERATIONS[integration]
    if (!handler) throw new Error(`${tool.id} runs in process, and ${integration} has no operations here.`)
    const response = await handler({ toolId: tool.id, input: tool.operation.input(params), headers: new Headers(), context: { userId: o.userId, workspaceId: o.userId }, requestId: randomUUID(), signal })
    if (!response.ok) throw await failureOf(response, tool.id)
    if (tool.transformResponse) return (await tool.transformResponse(response, params, { signal })) as ToolResponse
    return { success: true, output: (await response.json()) as Record<string, unknown> }
  }
  const response = await sendRequest(tool, params, signal)
  if (!response.ok) throw await failureOf(response, tool.id)
  if (response.status === 202 || response.status === 204 || response.status === 205) return { success: true, output: { status: response.status } }
  let result: ToolResponse = tool.transformResponse ? ((await tool.transformResponse(response, params, { signal })) as ToolResponse) : { success: true, output: (await response.json()) as Record<string, unknown> }
  if (tool.postProcess && result.success) result = await tool.postProcess(result, params, async (id, p) => ({ success: true, output: await runTool(o.userId, id, p, { signal }) }), { signal })
  return result
}

/** A call's full params: the agent's and the connection's (paramsOf), what its credential adds, and Call any API's secrets. */
async function resolveParams(integration: string, tool: ExecutableToolConfig, args: Record<string, unknown>, saved: ConnectionValues | undefined, o: { userId: string; signal?: AbortSignal }) {
  let params = paramsOf(integration, tool, args, saved)
  Object.assign(params, await credentialParams(integration, saved, { userId: o.userId, params, signal: o.signal }))
  const secrets = integration === 'http' ? ((saved?.secrets as Record<string, string> | undefined) ?? {}) : undefined
  if (secrets) params = withSecrets(params, secrets) as Record<string, unknown>
  refuseMissing(integration, tool, params)
  return { params, secrets }
}

/**
 * One integration tool run for the person, with their saved connection: its output (the tool's own shape), or an error
 * in words. `only`: the integrations this caller may use (a workflow Agent's App blocks); a tool of another is refused.
 * `spaceId`: where a file the tool returns is kept (the caller may edit it).
 */
export async function runTool(userId: string, toolId: string, args: Record<string, unknown>, o: { signal?: AbortSignal; only?: string[]; spaceId?: string } = {}): Promise<Record<string, unknown>> {
  const found = TOOL_BY_ID.get(toolId)
  if (!found) throw new Error(`There is no integration tool "${toolId}". integration_list names them.`)
  if (o.only && !o.only.includes(found.integration)) throw new Error(`${toolId} is a tool of ${found.integration}, which is not one of this Agent's integrations (${o.only.join(', ')}). Connect an App block for ${found.integration} to it.`)
  const info = INTEGRATION_BY_ID[found.integration]
  const saved = info.fields.length ? IntegrationStore.get(userId, connectionIdOf(info))?.values : undefined
  if (needsConnection(info) && !saved) throw new Error(`${info.name} is not connected. The person connects it in Tool kit; then its tools run.`)
  let result: ToolResponse
  let secrets: Record<string, string> | undefined
  try {
    const resolved = await resolveParams(found.integration, found.tool, args, saved, { userId, signal: o.signal })
    secrets = resolved.secrets
    result = await runResolved(found.integration, found.tool, resolved.params, { userId, signal: o.signal })
  } catch (err) {
    const message = getErrorMessage(err, `${toolId} failed`)
    throw new Error(secrets ? (withoutSecrets({ message }, secrets).message as string) : message)
  }
  if (!result.success) throw new Error(result.error || `${toolId} failed`)
  const output = keepFiles(result.output, o.spaceId) as Record<string, unknown>
  return secrets ? withoutSecrets(output, secrets) : output
}

/**
 * A connection's details tried before they are saved: the integration's check (shared/integrations.ts) run with them,
 * or AWS's own check of a key. The error in words when they do not work.
 */
export async function checkConnection(userId: string, integration: string, values: ConnectionValues): Promise<void> {
  const info = INTEGRATION_BY_ID[integration]
  if (!info?.check) return
  if ('awsIdentity' in info.check) return checkAwsIdentity(values, AbortSignal.timeout(30_000))
  const found = TOOL_BY_ID.get(info.check.tool)
  if (!found) throw new Error(`${integration}'s check names no tool.`)
  const { params } = await resolveParams(integration, found.tool, info.check.args, values, { userId })
  // Oracle reads its connection by reference: the one being tried, not one saved before.
  const result = integration === 'oracledb' ? await IntegrationStore.trying(userId, integration, values, () => runResolved(integration, found.tool, params, { userId })) : await runResolved(integration, found.tool, params, { userId })
  if (!result.success) throw new Error(result.error || `${info.name} did not answer`)
}
