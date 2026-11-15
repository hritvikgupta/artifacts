/**
 * The workflow's model calls, on Artifacts' AI SDK setup (server/src/artifact/agent.ts):
 *
 * - runAgent: the Agent block. One AI SDK agent (ToolLoopAgent): its instructions (the base prompt), the
 *   conversation (memory, then this run's task with the output format written in it), and its tools. It
 *   calls its tools until the whole task is done, then gives its final answer; that answer, as the agent
 *   wrote it, is the block's. One loop, one answer: no second call, nothing taken out of it.
 * - requestModel: the Router and the Evaluator. One call, no tools, with their response format: for a
 *   model OpenRouter lists with structured_outputs it is sent as a JSON Schema; for any other model as a
 *   JSON object with Sim's schema instructions (generateSchemaInstructions, word for word).
 * - Either way the block's model is tried first, then each fallback model (Sim's walkModelCandidates).
 */
import { dynamicTool, generateText, InvalidToolInputError, isLoopFinished, isStepCount, jsonSchema, type JSONSchema7, type ModelMessage, type SystemModelMessage, ToolLoopAgent, type ToolSet } from 'ai'
import { DELIVERY_ATTEMPTS, deliver, deliveryTerminates, deliveryText, nudgeText, RecordNotDelivered, type RecordState, SUBMIT_TOOL, submitDefinition, unparsedSubmission } from './record.ts'

export type ResponseFormat = { name?: string; schema?: Record<string, unknown>; strict?: boolean }
export type ToolUse = 'auto' | 'force' | 'none'
export type ModelTool = { tool: ToolSet[string]; usageControl: ToolUse }
export type ToolCallRecord = { name: string; arguments: unknown; result?: unknown; error?: string; startTime: string; endTime: string; duration: number; /** The result's size and the lists in it with their lengths (e.g. "data.messages: 3"). */ summary?: string }
export type ModelResult = {
  content: string
  model: string
  tokens: { input: number; output: number; total: number }
  toolCalls: ToolCallRecord[]
  timing: { startTime: string; endTime: string; duration: number; modelTime: number; toolsTime: number; iterations: number }
  /** An Agent with a record to deliver: the record its `submit` call delivered, valid against the record's schema. */
  record?: unknown
}

const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * Why a model call failed, as OpenRouter says it: the HTTP status, its error message and code, and the
 * provider's own reason (its metadata: provider_name and raw), read from the AI SDK's APICallError (its
 * parsed data, else its response body). For a call the AI SDK retried, its last attempt.
 */
export function modelFailure(err: unknown) {
  const e = (isRec(err) && isRec(err.lastError) ? err.lastError : err) as Record<string, unknown>
  const body = typeof e?.responseBody === 'string' ? e.responseBody : undefined
  let parsed: unknown
  try {
    parsed = body ? JSON.parse(body) : undefined
  } catch {
    parsed = undefined
  }
  const data = isRec(e?.data) ? e.data : isRec(parsed) ? parsed : undefined
  const error = data && isRec(data.error) ? data.error : data
  const meta = error && isRec(error.metadata) ? error.metadata : {}
  return {
    message: String(e?.message ?? err),
    status: typeof e?.statusCode === 'number' ? e.statusCode : undefined,
    code: error?.code,
    provider: typeof meta.provider_name === 'string' ? meta.provider_name : undefined,
    reason: meta.raw === undefined ? undefined : typeof meta.raw === 'string' ? meta.raw : JSON.stringify(meta.raw),
    body,
  }
}
/**
 * A tool result in a few words, for the log and the run record: its size, and each list in it (to three levels
 * down) with how many entries it holds, e.g. "48,210 characters; data.messages: 3". The same for any tool.
 */
export function resultSummary(result: unknown): string {
  const text = typeof result === 'string' ? result : (JSON.stringify(result) ?? '')
  let value = result
  if (typeof result === 'string')
    try {
      value = JSON.parse(result)
    } catch {
      value = undefined
    }
  const lists: string[] = []
  const walk = (v: unknown, path: string, depth: number) => {
    if (lists.length >= 6 || depth > 3) return
    if (Array.isArray(v)) lists.push(`${path || 'list'}: ${v.length}`)
    else if (isRec(v)) for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k, depth + 1)
  }
  walk(value, '', 0)
  return `${text.length.toLocaleString('en-US')} characters${lists.length ? `; ${lists.join(', ')}` : ''}`
}
const cut = (v: unknown, n: number) => {
  const s = typeof v === 'string' ? v : JSON.stringify(v) ?? ''
  return s.length > n ? `${s.slice(0, n)}… (${s.length} characters)` : s
}

/** Sim's MAX_TOOL_ITERATIONS: the env var, else no limit. */
const MAX_TOOL_ITERATIONS = Number(process.env.MAX_TOOL_ITERATIONS) > 0 ? Number(process.env.MAX_TOOL_ITERATIONS) : Number.POSITIVE_INFINITY

/** Sim's generateSchemaInstructions (providers/utils.ts), word for word. */
export function generateSchemaInstructions(schema: unknown, schemaName?: string): string {
  const name = schemaName || 'response'
  return `IMPORTANT: You must respond with a valid JSON object that conforms to the following schema.
Do not include any text before or after the JSON object. Only output the JSON.

Schema name: ${name}
JSON Schema:
${JSON.stringify(schema, null, 2)}

Your response must be valid JSON that exactly matches this schema structure.`
}

// ---- Sim's getOpenRouterModelCapabilities: OpenRouter's public model list, kept 5 minutes ----

let capabilities: Map<string, { structuredOutputs: boolean; tools: boolean }> | null = null
let capabilitiesAt = 0
let refreshing: Promise<void> | undefined
async function refreshCapabilities() {
  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', { headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(5000) })
    if (!res.ok) return
    const data = (await res.json()) as { data?: Array<{ id: string; supported_parameters?: string[] }> }
    capabilities = new Map((data.data ?? []).map((m) => [m.id, { structuredOutputs: !!m.supported_parameters?.includes('structured_outputs'), tools: !!m.supported_parameters?.includes('tools') }]))
    capabilitiesAt = Date.now()
  } catch (err) {
    console.error('[workflows] OpenRouter model capabilities:', (err as Error).message)
  }
}
async function supportsNativeStructuredOutputs(model: string): Promise<boolean> {
  if (!capabilities || Date.now() - capabilitiesAt > 5 * 60_000) {
    refreshing ??= refreshCapabilities().finally(() => (refreshing = undefined))
    if (!capabilities) await refreshing
  }
  return capabilities?.get(model.replace(/^openrouter\//i, ''))?.structuredOutputs ?? false
}

/**
 * An AI SDK output that asks for JSON and hands the text back unparsed, as Sim's request does: with a
 * schema it is sent as json_schema, without one as json_object. Sim parses the answer itself.
 */
function jsonAnswer(format?: ResponseFormat) {
  return {
    name: 'json',
    responseFormat: Promise.resolve(format?.schema ? { type: 'json' as const, schema: format.schema as JSONSchema7, name: format.name || 'response_schema' } : { type: 'json' as const }),
    parseCompleteOutput: async ({ text }: { text: string }) => text,
    parsePartialOutput: async () => undefined,
    createElementStreamTransform: () => undefined,
  }
}

/** Sim's applyResponseFormat for OpenRouter: what the call sends for a response format. */
async function withFormat(model: string, messages: ModelMessage[], format: ResponseFormat) {
  if (await supportsNativeStructuredOutputs(model))
    return {
      messages,
      output: jsonAnswer({ ...format, schema: format.schema ?? (format as Record<string, unknown>) }),
      // Sim's buildJsonSchemaResponseFormat (strict unless the format says false) and require_parameters.
      providerOptions: { openrouter: { provider: { require_parameters: true }, strictJsonSchema: format.strict !== false } },
    }
  return { messages: [...messages, { role: 'user' as const, content: generateSchemaInstructions(format.schema ?? format, format.name) }], output: jsonAnswer(), providerOptions: undefined }
}

type Usage = { inputTokens?: number; outputTokens?: number; totalTokens?: number } | undefined
const add = (t: ModelResult['tokens'], u: Usage) => {
  t.input += u?.inputTokens ?? 0
  t.output += u?.outputTokens ?? 0
  t.total += u?.totalTokens ?? (u?.inputTokens ?? 0) + (u?.outputTokens ?? 0)
}

type BaseRequest = {
  model: string
  messages: ModelMessage[]
  temperature?: number
  maxTokens?: number
  signal: AbortSignal
  /** Sim's fallback models: tried once each, in order, when the request to `model` fails. */
  fallbackModels?: string[]
  /** Who asks, for the server log: the run and the block (e.g. "run_x · Read transaction"). */
  label?: string
}
/** The Router's and the Evaluator's request: one call, no tools, their response format. */
type ModelRequest = BaseRequest & { responseFormat?: ResponseFormat }
/**
 * The Agent's request: its tools, and, with a Response Format, the record it owes: the format's schema, delivered
 * by one `submit` call (record.ts), and how the model is told what it delivers ("the answer record").
 */
type AgentRequest = BaseRequest & { tools: Record<string, ModelTool>; record?: { schema: Record<string, unknown>; label: string } }

/**
 * Sim's walkModelCandidates (executor/utils/model-fallbacks.ts): the request goes to the block's model,
 * then to each fallback model (not repeating the first) until one answers. A stop ends it at once; when
 * every model fails, the last one's error is the block's. `model` in the result is the one that answered.
 */
async function walkModels<R extends BaseRequest>(req: R, once: (req: R, calls: Map<string, ToolCallRecord>, stage: { now: string }) => Promise<ModelResult>): Promise<ModelResult & { failedModels: string[] }> {
  const candidates = [req.model, ...(req.fallbackModels ?? []).filter((m, i, all) => m && m !== req.model && all.indexOf(m) === i)]
  const failedModels: string[] = []
  let last: unknown
  for (const model of candidates) {
    try {
      return { ...(await logged({ ...req, model }, once)), failedModels }
    } catch (err) {
      // An Agent that did not deliver its record did its task: another model would do it again.
      if (req.signal.aborted || err instanceof RecordNotDelivered) throw err
      failedModels.push(model)
      last = err
      if (model !== candidates.at(-1)) console.error(`[workflows] ${model} failed, trying the next model:`, (err as Error).message)
    }
  }
  throw last
}

/** The Router's and the Evaluator's model call. */
export function requestModel(req: ModelRequest) {
  return walkModels(req, answerOnce)
}

/** The Agent block's agent. */
export function runAgent(req: AgentRequest) {
  return walkModels(req, agentOnce)
}

/**
 * One model, one request. When it fails, the server log gets everything known about why: the model, where
 * it failed, OpenRouter's status and error with the provider's own reason and the response body, and the
 * tool calls made before it. The error the block shows carries the provider's reason too.
 */
async function logged<R extends BaseRequest>(req: R, once: (req: R, calls: Map<string, ToolCallRecord>, stage: { now: string }) => Promise<ModelResult>): Promise<ModelResult> {
  const calls = new Map<string, ToolCallRecord>()
  const stage = { now: 'start' }
  try {
    return await once(req, calls, stage)
  } catch (err) {
    if (req.signal.aborted || err instanceof RecordNotDelivered) throw err
    const f = modelFailure(err)
    console.error(
      `[workflows] ${req.label ?? 'workflow'} · model call failed: ${req.model}, at the ${stage.now}\n` +
        JSON.stringify(
          {
            message: f.message,
            status: f.status,
            code: f.code,
            provider: f.provider,
            reason: f.reason,
            body: f.body === undefined ? undefined : cut(f.body, 4000),
            toolCallsBefore: [...calls.values()].map((c) => ({ name: c.name, arguments: cut(c.arguments, 400), ...(c.error ? { error: c.error } : { result: cut(c.result, 300) }), ms: c.duration })),
          },
          null,
          2,
        ),
    )
    const said = [f.status ? `${f.status}` : '', f.provider ? `from ${f.provider}` : ''].filter(Boolean).join(', ')
    throw new Error(`${f.message}${said ? ` (${said})` : ''}${f.reason ? `: ${cut(f.reason, 600)}` : ''} [at the ${stage.now}]`, { cause: err })
  }
}

/** The system messages (the AI SDK takes them as instructions) and the conversation, apart. */
function split(req: BaseRequest) {
  const system = req.messages.filter((m): m is SystemModelMessage => m.role === 'system')
  return { instructions: system.length ? system : undefined, messages: req.messages.filter((m) => m.role !== 'system') }
}

function finished(req: BaseRequest, started: number, r: { content: string; tokens: ModelResult['tokens']; calls: Map<string, ToolCallRecord>; modelTime: number; toolsTime: number; iterations: number }): ModelResult {
  const ended = Date.now()
  console.log(`[workflows] ${req.label ?? 'workflow'} · ${req.model}: ${r.iterations} model step${r.iterations === 1 ? '' : 's'}, ${r.calls.size} tool call${r.calls.size === 1 ? '' : 's'}, ${r.tokens.input.toLocaleString('en-US')} tokens in, ${r.tokens.output.toLocaleString('en-US')} out, ${((ended - started) / 1000).toFixed(1)}s`)
  return {
    content: r.content,
    model: req.model,
    tokens: r.tokens,
    toolCalls: [...r.calls.values()],
    timing: { startTime: new Date(started).toISOString(), endTime: new Date(ended).toISOString(), duration: ended - started, modelTime: r.modelTime, toolsTime: r.toolsTime, iterations: r.iterations },
  }
}

/** The Router's and the Evaluator's call: one call, its response format with it. */
async function answerOnce(req: ModelRequest, calls: Map<string, ToolCallRecord>, stage: { now: string }): Promise<ModelResult> {
  const { openrouter } = await import('../artifact/agent.ts')
  const started = Date.now()
  const { instructions, messages } = split(req)
  stage.now = req.responseFormat ? 'answer (with its response format)' : 'answer'
  const f = req.responseFormat ? await withFormat(req.model, messages, req.responseFormat) : undefined
  const r = await generateText({
    model: openrouter(req.model),
    messages: f?.messages ?? messages,
    instructions,
    temperature: req.temperature,
    maxOutputTokens: req.maxTokens,
    abortSignal: req.signal,
    ...(f ? { output: f.output as never, providerOptions: f.providerOptions } : {}),
  })
  const tokens = { input: 0, output: 0, total: 0 }
  add(tokens, r.totalUsage)
  return finished(req, started, { content: r.text, tokens, calls, modelTime: Date.now() - started, toolsTime: 0, iterations: 1 })
}

/**
 * The Agent: one AI SDK ToolLoopAgent with its instructions and its tools, run on the conversation. It calls
 * tools until it has done the whole task and answers without one; that final answer is the block's.
 * - Tools left at "none" are not given. The first tool marked "force" is required on the first step; once
 *   the agent has called it, the next forced one is, then the choice is the agent's ("auto").
 * - No step limit unless MAX_TOOL_ITERATIONS is set (Sim's). An agent stopped by that limit while still
 *   calling tools has not finished its task: the block fails and says so.
 * - With a record owed (a Response Format), as AgentRun's node runner: the agent delivers it by one `submit`
 *   call, held to the schema (record.ts). A rejected record goes back to the agent with what is wrong; a
 *   delivered one, or the last attempt spent, ends the loop. An agent that stops without submitting is told to
 *   (the nudge) while it has an attempt left. With none delivered, the block fails (RecordNotDelivered).
 */
async function agentOnce(req: AgentRequest, calls: Map<string, ToolCallRecord>, stage: { now: string }): Promise<ModelResult> {
  const { openrouter } = await import('../artifact/agent.ts')
  const started = Date.now()
  let toolsTime = 0

  const owed = req.record
  const state: RecordState = { record: null, attempts: 0 }
  let problems: string[] = []
  let ended = false
  const all: Record<string, ModelTool> = { ...req.tools }
  if (owed) {
    const shown = submitDefinition(owed)
    all[SUBMIT_TOOL] = {
      usageControl: 'auto',
      tool: dynamicTool({
        description: shown.description,
        inputSchema: jsonSchema(shown.parameters as JSONSchema7),
        execute: async (input) => {
          const delivery = deliver(owed.schema, state, input)
          if (delivery.status === 'rejected') problems = delivery.problems
          if (deliveryTerminates(delivery)) ended = true
          const text = deliveryText(delivery)
          // A rejection is the tool's error, so the agent reads it as one.
          if (delivery.status === 'rejected') throw new Error(text)
          return text
        },
      }),
    }
  }

  const tools: ToolSet = {}
  const forced: string[] = []
  for (const [name, t] of Object.entries(all)) {
    if (t.usageControl === 'none') continue
    if (t.usageControl === 'force') forced.push(name)
    const run = t.tool.execute!
    tools[name] = {
      ...t.tool,
      execute: async (input: unknown, options: Parameters<typeof run>[1]) => {
        const at = Date.now()
        const record: ToolCallRecord = { name, arguments: input, startTime: new Date(at).toISOString(), endTime: '', duration: 0 }
        calls.set(options.toolCallId, record)
        try {
          const result = await run(input as never, options)
          record.result = result
          record.summary = resultSummary(result)
          return result
        } catch (err) {
          record.error = (err as Error).message
          throw err
        } finally {
          record.endTime = new Date().toISOString()
          record.duration = Date.now() - at
          toolsTime += record.duration
          // Every tool call, as it ends: which tool (an app's own tool by its slug), its arguments, and what came back.
          const slug = isRec(input) && typeof input.tool === 'string' ? ` ${input.tool}` : ''
          console.log(`[workflows] ${req.label ?? 'workflow'} · tool ${name}${slug} (${(record.duration / 1000).toFixed(1)}s): ${cut(input, 300)} → ${record.error ? `failed: ${record.error}` : record.summary}`)
        }
      },
    } as ToolSet[string]
  }

  const { instructions, messages } = split(req)
  const used = new Set<string>()
  const agent = new ToolLoopAgent({
    model: openrouter(req.model),
    instructions,
    tools,
    temperature: req.temperature,
    maxOutputTokens: req.maxTokens,
    toolChoice: forced.length ? { type: 'tool', toolName: forced[0] } : 'auto',
    // Sim: after a forced tool is used, the next one not yet used is forced; when none is left, auto.
    prepareStep: ({ steps }) => {
      for (const s of steps) for (const c of s.toolCalls) used.add(c.toolName)
      if (!forced.length || !steps.length) return undefined
      const left = forced.filter((n) => !used.has(n))
      return { toolChoice: left.length ? { type: 'tool' as const, toolName: left[0] } : ('auto' as const) }
    },
    stopWhen: [Number.isFinite(MAX_TOOL_ITERATIONS) ? isStepCount(MAX_TOOL_ITERATIONS + 1) : isLoopFinished(), () => ended],
    // A submit whose arguments are not JSON reaches the tool as their text, and is decided (and counted) there.
    repairToolCall: async ({ toolCall, error }) => (owed && toolCall.toolName === SUBMIT_TOOL && InvalidToolInputError.isInstance(error) ? { ...toolCall, input: JSON.stringify(unparsedSubmission(toolCall.input)) } : null),
  })

  stage.now = 'agent loop'
  const tokens = { input: 0, output: 0, total: 0 }
  let iterations = 0
  let conversation = messages
  let r = await agent.generate({ messages: conversation, abortSignal: req.signal })
  for (;;) {
    iterations += r.steps.length
    add(tokens, r.totalUsage)
    // It stopped with the record still owed and an attempt left: it is told to submit, and goes on (each nudge one attempt).
    if (!owed || ended || r.steps.at(-1)?.toolCalls.length || state.attempts >= DELIVERY_ATTEMPTS) break
    state.attempts += 1
    console.log(`[workflows] ${req.label ?? 'workflow'} · the agent stopped without submitting: told to (${state.attempts}/${DELIVERY_ATTEMPTS})`)
    conversation = [...conversation, ...r.responseMessages, { role: 'user', content: nudgeText(owed.label) }]
    r = await agent.generate({ messages: conversation, abortSignal: req.signal })
  }
  if (!ended && r.steps.at(-1)?.toolCalls.length) throw new Error(`The agent reached its limit of ${MAX_TOOL_ITERATIONS} tool steps before it finished its task.`)
  if (owed && state.record == null) {
    const spent = state.attempts >= DELIVERY_ATTEMPTS
    throw new RecordNotDelivered(`The agent did not submit ${owed.label} (${spent ? 'its delivery attempts are spent' : 'it ended its run without a record'})${problems.length ? `; its last submission: ${problems.join('; ')}` : ''}.`)
  }
  console.log(`[workflows] ${req.label ?? 'workflow'} · the agent's final answer: ${owed ? cut(state.record, 800) : r.text ? cut(r.text, 800) : '(empty)'}`)
  const result = finished(req, started, { content: r.text, tokens, calls, modelTime: Date.now() - started - toolsTime, toolsTime, iterations })
  return owed ? { ...result, record: state.record } : result
}

/** A tool's schema with the arguments the block fixes taken out (Sim's filterSchemaForLLM). */
export function schemaForModel(schema: Record<string, unknown>, fixed: Record<string, unknown>): JSONSchema7 {
  const properties = { ...((schema.properties as Record<string, unknown>) ?? {}) }
  const required = [...((schema.required as string[]) ?? [])]
  for (const [k, v] of Object.entries(fixed)) {
    if (v === undefined || v === null || v === '') continue
    delete properties[k]
    const i = required.indexOf(k)
    if (i > -1) required.splice(i, 1)
  }
  return { ...(schema as JSONSchema7), type: 'object', properties: properties as JSONSchema7['properties'], required }
}

/** The arguments a tool runs with: the model's, then the block's fixed ones over them (Sim's mergeToolParameters). */
export function mergeToolParameters(fixed: Record<string, unknown>, fromModel: Record<string, unknown>): Record<string, unknown> {
  const out = { ...fromModel }
  for (const [k, v] of Object.entries(fixed)) if (v !== undefined && v !== null && v !== '') out[k] = v
  return out
}

export { jsonSchema }
