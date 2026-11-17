/**
 * What each block does when a run reaches it: Sim's block handlers (apps/sim/executor/handlers/*),
 * rebuilt for Artifacts. Each takes what Sim's takes from its fields and hands on what Sim's hands on,
 * with Sim's errors. The Router and the Evaluator ask the model through model/request.ts (Sim's provider
 * request, on Artifacts' AI SDK setup); the Agent is agent/AgentBlock.ts, with Artifacts' own tools, the
 * person's connected apps (Composio) and web search, in place of Sim's integrations, custom tools and
 * MCP servers.
 */
import {
  valuesOf,
  branchesOf,
  fieldsOf,
  generateRouterV2Prompt,
  type InputField,
  metricsOf,
} from '../../../shared/workflow-blocks/index.ts'
import { type AppEventField } from '../../../shared/workflow-blocks/app.ts'
import { type Actor } from '../auth.ts'
import { PUBLIC_URL } from '../mcp/util.ts'
import { AgentBlock } from './agent/index.ts'
import { type BlockContext, type BlockOutput, type Handler, NonRetryableError } from './engine.ts'
import { type Picks } from './app-pickers.ts'
import { evaluateExpression } from './expression.ts'
import { requestModel } from './model/request.ts'
import { fallbacksOf, modelOf } from './model/settings.ts'

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** What a run hands its blocks so they can run another workflow (Workflow block, workflow tools). */
export type RunDeps = {
  runId: string
  /** The workflow being run (an Agent keeps its memory under it and its block). */
  workflowId: string
  /** The App blocks connected to an Agent by an edge: each one's id and app (the Agent gets their tools). */
  attachedApps: (agentId: string) => Array<{ id: string; name: string; app: string; picks?: Picks }>
  /** A run by hand that started at an event trigger with no event (runs.ts rootOf): that block. */
  byHand?: { blockId: string; type: string }
  /**
   * Runs another workflow of the space for the Workflow block `blockId` (a child run of this run). `resume`: the
   * block was cut by a restart, and the child run it had started goes on (or, if it ended, is its result).
   */
  runChild: (workflowId: string, input: Record<string, unknown>, from: { blockId: string; resume: boolean }) => Promise<{ run: { status: string; output: unknown; error: string | null }; child: { id: string; title: string } }>
}

// ---- Start (Sim's executor/utils/start-block.ts, buildUnifiedStartOutput) ----

/** Sim's coerceValue. */
function coerceValue(type: string | undefined, value: unknown): unknown {
  if (value === undefined || value === null) return value
  switch (type) {
    case 'string':
      return typeof value === 'string' ? value : String(value)
    case 'number': {
      if (typeof value === 'number') return value
      const n = Number(value)
      return Number.isNaN(n) ? value : n
    }
    case 'boolean':
      if (typeof value === 'boolean') return value
      if (value === 'true' || value === '1' || value === 1) return true
      if (value === 'false' || value === '0' || value === 0) return false
      return value
    case 'object':
    case 'array':
      if (typeof value === 'string')
        try {
          return JSON.parse(value)
        } catch {
          return value
        }
      return value
    default:
      return value
  }
}

const RESERVED = ['error', 'selectedOption', 'selectedRoute', '_pauseMetadata']

function start(blockName: string, inputFormat: InputField[], given: Record<string, unknown>): BlockOutput {
  const reserved = inputFormat.map((f) => f.name.trim()).filter((n) => RESERVED.includes(n))
  if (reserved.length)
    throw new Error(`Start block "${blockName}" cannot use reserved input format field name(s): ${reserved.join(', ')}. These names control workflow execution and cannot be used as Start outputs. Rename these fields before running the workflow. Reserved names are: ${RESERVED.join(', ')}.`)
  const structured: Record<string, unknown> = {}
  for (const field of inputFormat) {
    const name = field.name.trim()
    if (!name) continue
    let value: unknown
    if (isRecord(given.input) && Object.hasOwn(given.input, name)) value = given.input[name]
    else if (Object.hasOwn(given, name)) value = given[name]
    if (value === undefined || value === null) value = field.value
    const coerced = coerceValue(field.type, value)
    // Sim's coerceDeclaredValue: a number or boolean field holds only that.
    if (coerced !== undefined && coerced !== null && !(typeof value === 'string' && value.trim() === '')) {
      const ok = field.type === 'number' ? typeof coerced === 'number' && Number.isFinite(coerced) : field.type === 'boolean' ? typeof coerced === 'boolean' : true
      if (!ok) {
        const expected = field.type === 'number' ? 'a number' : 'true or false'
        const shown = typeof value === 'string' ? JSON.stringify(value) : String(value)
        throw new Error(`Start block "${blockName}" field "${name}" expects ${expected} but received ${shown.length > 80 ? `${shown.slice(0, 80)}…` : shown}. Send ${expected} or omit the field.`)
      }
    }
    structured[name] = coerced
  }
  const output: Record<string, unknown> = { ...structured }
  for (const [key, value] of Object.entries(given)) {
    if (Object.hasOwn(structured, key)) continue
    if (value !== undefined && value !== null) output[key] = value
    else if (!Object.hasOwn(output, key)) output[key] = value
  }
  if (!Object.hasOwn(output, 'input')) output.input = typeof given.input === 'string' && given.input ? given.input : undefined
  else if (output.input === '') output.input = undefined
  const clash = Object.keys(output).filter((k) => RESERVED.includes(k))
  if (clash.length)
    throw new Error(`Start block "${blockName}" cannot use reserved runtime input field name(s): ${clash.join(', ')}. These names control workflow execution and cannot be used as Start outputs. Rename these fields before running the workflow. Reserved names are: ${RESERVED.join(', ')}.`)
  return output
}

// ---- An event trigger run by hand (Run, with no event) ----

/** An RSS Feed run by hand: the feed's newest item, as a new item's run gets it. */
async function rssByHand(values: Record<string, unknown>): Promise<BlockOutput> {
  const { newestEvent } = await import('./pollers.ts')
  const event = await newestEvent('rss', values)
  if (!event) throw new NonRetryableError('Run by hand: the feed has no items, so there is nothing to run on.')
  return event
}

/**
 * An App event block, run by hand: no event came, so it hands on its event's fields empty (a tag that reads one
 * reads ""). It fetches nothing and adds nothing: the Agents connected to it have the app's tools and do what
 * their own task says.
 */
function appEventByHand(values: Record<string, unknown>): BlockOutput {
  const fields = Array.isArray(values.eventOutputs) ? (values.eventOutputs as AppEventField[]) : []
  return Object.fromEntries(fields.map((f) => [f.name, null]))
}

// ---- Workflow (Sim's executor/handlers/workflow/handler.ts) ----

async function workflowBlock(ctx: BlockContext, deps: RunDeps, blockId: string): Promise<BlockOutput> {
  const id = String(ctx.resolved.workflowId ?? '').trim()
  if (!id) throw new Error('Select the workflow to run.')
  let mapping: unknown = ctx.resolved.inputMapping ?? {}
  if (typeof mapping === 'string') {
    try {
      mapping = mapping.trim() ? JSON.parse(mapping) : {}
    } catch {
      mapping = {}
    }
  }
  const { run, child } = await deps.runChild(id, isRecord(mapping) ? mapping : {}, { blockId, resume: !!ctx.resumed })
  // Sim's mapChildOutputToParent: a child that failed fails this block (its own blocks already retried).
  if (run.status !== 'done') throw new NonRetryableError(`"${child.title}" failed: ${run.error ?? 'Child workflow execution failed'}`)
  return { success: true, childWorkflowName: child.title, childWorkflowId: child.id, result: run.output ?? {} }
}

// ---- Condition (Sim's executor/handlers/condition/handler.ts) ----

const isElse = (title: unknown) => typeof title === 'string' && title.trim().toLowerCase() === 'else'

function condition(ctx: BlockContext): BlockOutput {
  let conditions: Array<{ id: string; title: string; value: string }>
  try {
    const raw = ctx.values.conditions
    conditions = Array.isArray(raw) ? raw : JSON.parse(typeof raw === 'string' ? raw || '[]' : '[]')
  } catch (err) {
    throw new Error(`Invalid conditions format: ${(err as Error).message}`)
  }
  // `context` in an expression is the output of the block that leads into the condition.
  const evalContext = isRecord(ctx.sourceOutput) ? { ...ctx.sourceOutput } : {}
  // What the condition hands on of that block's output (Sim's filterSourceOutput).
  const { _pauseMetadata, error, providerTiming, tokens, toolCalls, model, cost, ...source } = evalContext
  void [_pauseMetadata, error, providerTiming, tokens, toolCalls, model, cost]

  // An else branch wins as soon as it is reached; only the branches before it are tested, in order.
  const elseIndex = conditions.findIndex((c) => isElse(c.title))
  const testable = elseIndex === -1 ? conditions : conditions.slice(0, elseIndex)
  let matched: (typeof conditions)[number] | null = null
  for (const c of testable) {
    const expression = String(c.value || '')
    let value: unknown = false
    try {
      if (expression.trim()) {
        const { code, scope } = ctx.bindCondition(expression)
        value = evaluateExpression(code, { ...scope, context: evalContext })
      }
    } catch (err) {
      throw new Error(`Evaluation error in condition "${c.title}": ${(err as Error).message}`)
    }
    if (value) {
      matched = c
      break
    }
  }
  const selected = matched ?? (elseIndex === -1 ? null : conditions[elseIndex])
  if (!selected) return { ...source, conditionResult: false, selectedPath: null, selectedOption: null, selectedTitle: null }
  return { ...source, conditionResult: matched !== null, selectedPath: ctx.targetOf(`condition-${selected.id}`), selectedOption: selected.id, selectedTitle: selected.title }
}

// ---- Router v2 (Sim's executor/handlers/router/handler.ts, executeV2) ----

async function router(ctx: BlockContext, label = ''): Promise<BlockOutput> {
  const r = ctx.resolved
  const routes = branchesOf(r.routes)
  if (!routes.length) throw new Error('No routes defined for router')
  const context = typeof r.context === 'string' ? r.context : JSON.stringify(r.context ?? '')
  const result = await requestModel({
    model: modelOf(r.model),
    messages: [
      { role: 'system', content: generateRouterV2Prompt(context, routes) },
      { role: 'user', content: JSON.stringify([{ role: 'user', content: context }]) },
    ],
    temperature: 0.1,
    fallbackModels: fallbacksOf(r.fallbackModels, ctx),
    responseFormat: {
      name: 'router_response',
      schema: { type: 'object', properties: { route: { type: 'string', description: 'The selected route ID or NO_MATCH' }, reasoning: { type: 'string', description: 'Brief explanation of why this route was chosen' } }, required: ['route', 'reasoning'], additionalProperties: false },
      strict: true,
    },
    signal: ctx.signal, label,
  })
  let chosen: string
  let reasoning = ''
  try {
    const parsed = JSON.parse(result.content)
    chosen = parsed.route?.trim() || ''
    reasoning = parsed.reasoning || ''
  } catch {
    chosen = result.content.trim()
  }
  if (chosen.toUpperCase() === 'NO_MATCH') throw new Error(reasoning ? `Router could not determine a matching route: ${reasoning}` : 'Router could not determine a matching route for the given context')
  const route = routes.find((x) => x.id === chosen)
  if (!route) throw new Error(`Router could not determine a valid route. LLM response: "${result.content}". Available route IDs: ${routes.map((x) => x.id).join(', ')}`)
  return {
    context: r.context,
    model: result.model,
    tokens: result.tokens,
    selectedRoute: route.id,
    reasoning,
    selectedPath: ctx.targetOf(`router-${route.id}`) ?? { blockId: '', blockType: 'unknown', blockTitle: route.title },
  }
}

// ---- Evaluator (Sim's executor/handlers/evaluator/handler.ts) ----

function processContent(content: unknown): string {
  if (typeof content === 'string') {
    const t = content.trim()
    if (t.startsWith('{') || t.startsWith('[')) {
      try {
        const parsed = JSON.parse(t)
        if (parsed) return JSON.stringify(parsed, null, 2)
      } catch {
        return content
      }
    }
    return content
  }
  if (typeof content === 'object') return JSON.stringify(content, null, 2)
  return String(content || '')
}

function extractJSON(text: string): Record<string, unknown> {
  const parse = (s: string) => {
    try {
      return JSON.parse(s.trim()) as Record<string, unknown>
    } catch {
      return {}
    }
  }
  const t = text.trim()
  const full = t.match(/(\{[\s\S]*\})/)
  if (full) return parse(full[0])
  if (t.includes('{') && t.includes('}')) return parse(t.substring(t.indexOf('{'), t.lastIndexOf('}') + 1))
  return parse(t)
}

async function evaluator(ctx: BlockContext, label = ''): Promise<BlockOutput> {
  const r = ctx.resolved
  const metrics = Array.isArray(r.metrics) ? (r.metrics as Array<{ name?: string; description?: string; range?: { min: number; max: number } }>) : metricsOf(r.metrics)
  const content = processContent(r.content)
  const descriptions = metrics.filter((m) => m?.name && m.range).map((m) => `"${m.name}" (${m.range!.min}-${m.range!.max}): ${m.description || ''}`).join('\n')
  const properties: Record<string, { type: 'number' }> = {}
  for (const m of metrics) if (m?.name) properties[m.name.toLowerCase()] = { type: 'number' }
  const systemPrompt = `You are an evaluation agent. Analyze this content against the metrics and provide scores.

    Metrics:
    ${descriptions}

    Content:
    ${content}

    Return a JSON object with each metric name as a key and a numeric score as the value. No explanations, only scores.`
  const result = await requestModel({
    model: modelOf(r.model),
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: JSON.stringify([{ role: 'user', content: 'Please evaluate the content provided in the system prompt. Return ONLY a valid JSON with metric scores.' }], null, 2) },
    ],
    temperature: 0.1,
    fallbackModels: fallbacksOf(r.fallbackModels, ctx),
    responseFormat: { name: 'evaluation_response', schema: { type: 'object', properties, required: metrics.filter((m) => m?.name).map((m) => m.name!.toLowerCase()), additionalProperties: false }, strict: true },
    signal: ctx.signal, label,
  })
  const parsed = extractJSON(result.content)
  const scores: Record<string, number> = {}
  for (const m of metrics) {
    if (!m?.name) continue
    const lower = m.name.toLowerCase()
    const key = parsed[m.name] !== undefined ? m.name : parsed[lower] !== undefined ? lower : Object.keys(parsed).find((k) => k.toLowerCase() === lower)
    scores[lower] = key === undefined ? 0 : Number(parsed[key])
  }
  return { content: r.content, model: result.model, tokens: result.tokens, ...scores }
}

// ---- Human in the loop (Sim's executor/handlers/human-in-the-loop/handler.ts and its resume) ----

type Prop = { id?: string; name?: string; type?: string; value?: unknown }

/** Sim's convertPropertyValue / convertBuilderDataToJson (executor/utils/builder-data.ts). */
const isReference = (v: unknown) => typeof v === 'string' && v.trim().startsWith('<') && v.trim().includes('>')
const tryJson = (s: string, fallback: unknown) => {
  try {
    return JSON.parse(s)
  } catch {
    return fallback
  }
}
function convertProperty(p: Prop): unknown {
  switch (p.type) {
    case 'object':
      if (Array.isArray(p.value)) return builderToJson(p.value as Prop[])
      return typeof p.value === 'string' && !isReference(p.value) ? tryJson(p.value, p.value) : p.value
    case 'array': {
      if (Array.isArray(p.value)) return p.value.map((item) => (isRecord(item) && typeof item.type === 'string' ? (item.type === 'object' && Array.isArray(item.value) ? builderToJson(item.value as Prop[]) : item.value) : item))
      if (typeof p.value === 'string' && !isReference(p.value)) {
        const parsed = tryJson(p.value, p.value)
        return Array.isArray(parsed) ? parsed : p.value
      }
      return p.value
    }
    case 'number': {
      if (isReference(p.value)) return p.value
      const n = Number(p.value)
      return Number.isNaN(n) ? p.value : n
    }
    case 'boolean':
      return isReference(p.value) ? p.value : p.value === 'true' || p.value === true
    default:
      return p.value
  }
}
/**
 * A builder's rows (each a name, a type and a value) as the object they make, each value typed (Sim's structured data):
 * a Response's data, and an Agent's Inputs. A value that is one tag keeps its value's type.
 */
export const structuredData = (rows: unknown) => parseObjectStrings(builderToJson(Array.isArray(rows) ? (rows as Prop[]) : [])) as Record<string, unknown>
function builderToJson(props: Prop[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (!Array.isArray(props)) return out
  for (const p of props) if (p?.name?.trim()) out[p.name] = convertProperty(p)
  return out
}
/** Sim's parseObjectStrings (executor/utils/json.ts). */
function parseObjectStrings(data: unknown): unknown {
  if (typeof data === 'string') {
    try {
      const parsed = JSON.parse(data)
      return typeof parsed === 'object' && parsed !== null ? parseObjectStrings(parsed) : parsed
    } catch {
      return data
    }
  }
  if (Array.isArray(data)) return data.map(parseObjectStrings)
  if (isRecord(data)) return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, parseObjectStrings(v)]))
  return data
}
/** Sim's normalizeResponseStructure: the Display Data as name / type / value rows, nested objects flattened to dotted names. */
function responseStructure(props: unknown, prefix = ''): Array<{ name: string; type: string; value: unknown }> {
  if (!Array.isArray(props)) return []
  const out: Array<{ name: string; type: string; value: unknown }> = []
  for (const p of props as Prop[]) {
    const name = typeof p?.name === 'string' ? p.name.trim() : ''
    if (!name) continue
    const path = prefix ? `${prefix}.${name}` : name
    if (p.type === 'object' && Array.isArray(p.value)) {
      const nested = responseStructure(p.value, path)
      if (nested.length) {
        out.push(...nested)
        continue
      }
    }
    out.push({ name: path, type: String(p.type ?? 'string'), value: convertProperty(p) })
  }
  return out
}
/** Sim's normalizeInputFormat: the Resume Form's fields. */
function normalizeInputFormat(v: unknown) {
  if (!Array.isArray(v)) return []
  return v.flatMap((f: Record<string, unknown>, index) => {
    const name = typeof f?.name === 'string' ? f.name.trim() : ''
    if (!name) return []
    const str = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : undefined)
    return [{ id: typeof f.id === 'string' && f.id ? f.id : `field_${index}`, name, label: str(f.label) ?? name, type: str(f.type) ?? 'string', description: str(f.description), placeholder: str(f.placeholder), value: f.value, required: f.required === true, options: Array.isArray(f.options) ? f.options : undefined }]
  })
}

async function human(ctx: BlockContext, url: string): Promise<BlockOutput> {
  const inputFormat = normalizeInputFormat(ctx.resolved.inputFormat)
  const structure = responseStructure(ctx.resolved.builderData)
  const headers = { 'Content-Type': 'application/json' }
  const data = { operation: 'human', responseStructure: structure, inputFormat, submission: null }
  const response = { data, status: 200, headers, operation: 'human', responseStructure: structure, inputFormat, submission: null }
  const defaults = Object.fromEntries(inputFormat.map((f) => [f.name, f.value !== undefined ? f.value : null]))
  // The run pauses here with this output; the person answers on the workflow's page.
  const paused = { ...defaults, response, url }
  const resumeInput = await ctx.waitForPerson(paused)
  const submission = isRecord(resumeInput.submission) ? resumeInput.submission : resumeInput
  const submittedAt = new Date().toISOString()
  return { ...paused, response: { ...response, data: { ...data, submission, submittedAt } }, submission, resumeInput, submittedAt, url, ...submission }
}

// ---- Variables (Sim's executor/handlers/variables/handler.ts) ----

function parseValueByType(value: unknown, type: string, name: string): unknown {
  if (value === null || value === undefined || value === '') return type === 'number' ? 0 : type === 'boolean' ? false : type === 'array' ? [] : type === 'object' ? {} : ''
  if (type === 'string' || type === 'plain') return typeof value === 'string' ? value : String(value)
  if (type === 'number') {
    if (typeof value === 'number') return value
    if (typeof value === 'string') {
      const t = value.trim()
      if (t === '') return 0
      const n = Number(t)
      if (Number.isNaN(n)) throw new Error(`Invalid number value for variable "${name}": "${value}". Expected a valid number.`)
      return n
    }
    throw new Error(`Invalid type for variable "${name}": expected number, got ${typeof value}`)
  }
  if (type === 'boolean') {
    if (typeof value === 'boolean') return value
    if (typeof value === 'string') {
      const l = value.toLowerCase().trim()
      if (l === 'true') return true
      if (l === 'false') return false
      throw new Error(`Invalid boolean value for variable "${name}": "${value}". Expected "true" or "false".`)
    }
    return Boolean(value)
  }
  if (type === 'object' || type === 'array') {
    if (typeof value === 'object' && value !== null) return value
    if (typeof value === 'string' && value.trim()) {
      let parsed: unknown
      try {
        parsed = JSON.parse(value)
      } catch (err) {
        throw new Error(`Invalid JSON for variable "${name}": ${(err as Error).message}`)
      }
      if (typeof parsed === 'object' && parsed !== null) return parsed
      throw new Error(`Invalid JSON for variable "${name}": parsed value is not an object or array`)
    }
    return type === 'array' ? [] : {}
  }
  return value
}

function variables(ctx: BlockContext): BlockOutput {
  const rows = Array.isArray(ctx.resolved.variables) ? ctx.resolved.variables : []
  const output: BlockOutput = {}
  const trimmed = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
  for (const [index, raw] of rows.entries()) {
    const row = isRecord(raw) ? raw : {}
    const selected = trimmed(row.variableId) ? ctx.variables.get(trimmed(row.variableId)!) : undefined
    const name = trimmed(row.variableName) ?? selected?.name
    if (!name) {
      if (row.value !== undefined && row.value !== null && !(typeof row.value === 'string' && !row.value.trim()))
        throw new Error(`Variables block execution failed: Assignment ${index + 1} sets a value but names no variable. Select a workflow variable for it (variableName), or remove the row.`)
      continue
    }
    const target = selected ?? [...ctx.variables.values()].find((v) => v.name === name)
    const type = trimmed(row.type) ?? target?.type ?? 'string'
    let value: unknown
    try {
      value = parseValueByType(row.value, type, name)
    } catch (err) {
      throw new Error(`Variables block execution failed: ${(err as Error).message}`)
    }
    // A variable the workflow does not have is still handed on, as in Sim (which only warns).
    if (target) ctx.variables.set(target.id, { ...target, value })
    output[name] = value
  }
  return output
}

// ---- Wait (Sim's executor/handlers/wait/handler.ts, in-process) ----

async function wait(ctx: BlockContext): Promise<BlockOutput> {
  const amount = Number.parseFloat(String(ctx.resolved.timeValue || '10'))
  const unit = String(ctx.resolved.timeUnit || 'seconds')
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Wait amount must be a positive number')
  const unitMs: Record<string, number> = { seconds: 1000, minutes: 60_000, hours: 3_600_000, days: 86_400_000 }
  if (!(unit in unitMs)) throw new Error(`Unknown wait unit: ${unit}`)
  const ms = Math.round(amount * unitMs[unit])
  if (ms > 5 * 60_000) throw new Error('Wait time exceeds maximum of 5 minutes; enable async mode to wait up to 30 days')
  const completed = await new Promise<boolean>((done) => {
    if (ctx.signal.aborted) return done(false)
    const onAbort = () => {
      clearTimeout(t)
      done(false)
    }
    const t = setTimeout(() => {
      ctx.signal.removeEventListener('abort', onAbort)
      done(true)
    }, ms)
    ctx.signal.addEventListener('abort', onAbort, { once: true })
  })
  return { waitDuration: ms, status: completed ? 'completed' : 'cancelled' }
}

// ---- Response (Sim's executor/handlers/response/handler.ts) ----

function response(ctx: BlockContext): BlockOutput {
  const r = ctx.resolved
  try {
    const mode = r.dataMode || 'structured'
    if (mode === 'json' && r.data) {
      if (typeof r.data === 'string') return { data: tryJson(r.data, r.data) }
      return { data: r.data }
    }
    if (mode === 'structured' && r.builderData) return { data: structuredData(r.builderData) }
    return { data: r.data || {} }
  } catch (err) {
    return { data: { error: 'Response block execution failed', message: (err as Error).message || 'Unknown error' } }
  }
}

/** The handler a run uses: `actor` is who the workflow runs as, `input` what the run was started with. */
export function handlerFor(actor: Actor, spaceId: string, itemUrl: string, input: Record<string, unknown>, deps: RunDeps): Handler {
  return async (block, ctx) => {
    // For the server log: which run and which block a model request or tool call belongs to.
    const label = `${deps.runId} · ${block.name}`
    switch (block.type) {
      case 'start_trigger':
        return start(block.name, fieldsOf(ctx.resolved.inputFormat), input)
      case 'generic_webhook':
      case 'rss':
      case 'app':
        // Run by hand with no event: an RSS Feed takes the feed's newest item; an App event hands on nothing (its Agents fetch).
        if (deps.byHand?.blockId === block.id && block.type === 'rss') return rssByHand(ctx.values)
        if (deps.byHand?.blockId === block.id && block.type === 'app') return appEventByHand(ctx.values)
        // Sim's TriggerBlockHandler: a trigger's output is what started the run (the webhook's payload, the feed item, the app's event).
        return input
      case 'agent':
        return new AgentBlock({ ctx, actor, spaceId, deps, blockId: block.id, label }).run()
      case 'workflow_input':
        return workflowBlock(ctx, deps, block.id)
      case 'condition':
        return condition(ctx)
      case 'router_v2':
        return router(ctx, label)
      case 'evaluator':
        return evaluator(ctx, label)
      case 'human_in_the_loop':
        return human(ctx, itemUrl)
      case 'variables':
        return variables(ctx)
      case 'wait':
        return wait(ctx)
      case 'response':
        return response(ctx)
      default:
        throw new Error(`No handler found for block type: ${block.type}`)
    }
  }
}

export const workflowItemUrl = (spaceId: string, itemId: string) => `${PUBLIC_URL}/s/${spaceId}/${itemId}`
