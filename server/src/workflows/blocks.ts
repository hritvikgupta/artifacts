/**
 * What each block does when a run reaches it: Sim's block handlers (apps/sim/executor/handlers/*),
 * rebuilt for Artifacts. Each takes what Sim's takes from its fields and hands on what Sim's hands on,
 * with Sim's errors. The models run through model.ts (Sim's provider request, on Artifacts' AI SDK
 * setup); an Agent's tools are Artifacts' own tools, the person's connected apps (Composio) and web
 * search, in place of Sim's integrations, custom tools and MCP servers.
 */
import fs from 'node:fs'
import { dynamicTool, type FilePart, jsonSchema, type ModelMessage, type TextPart } from 'ai'
import {
  FALLBACK_MODELS,
  MAX_FALLBACK_MODELS,
  skillsOf,
  valuesOf,
  branchesOf,
  fieldsOf,
  generateRouterV2Prompt,
  type InputField,
  metricsOf,
  artifactsOf,
  responseFormatOf,
  WORKFLOW_MODEL,
} from '../../../shared/workflow-blocks/index.ts'
import { type AppEventField } from '../../../shared/workflow-blocks/app.ts'
import { webSearch } from '../artifact/web.ts'
import { type Actor } from '../auth.ts'
import { PUBLIC_URL } from '../mcp/util.ts'
import { storedFile, uploadPath } from '../assets/images.ts'
import { getSpace } from '../spaces.ts'
import { type BlockContext, type BlockOutput, type Handler, NonRetryableError } from './engine.ts'
import { AGENT_MEMORY, appendTurn, conversationKey, fetchMemoryMessages, memoryOn, withinCap } from './memory.ts'
import { BUILTIN, loadSkillDescription, loadSkillSchema, skillById, skillByName } from './skills.ts'
import { inputText, systemPrompt, taskMessage } from './agent-prompt.ts'
import { agentToolkit } from './agent-tools.ts'
import { type Picks } from './app-pickers.ts'
import { evaluateExpression } from './expression.ts'
import { mergeToolParameters, type ModelResult, type ModelTool, requestModel, runAgent, schemaForModel } from './model.ts'
import { lintRecordRoot, RecordNotDelivered } from './record.ts'

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
/** The model a block names; Artifacts runs only its own (shared/workflow-blocks/models.ts). */
const modelOf = (v: unknown) => (v === WORKFLOW_MODEL ? v : WORKFLOW_MODEL)
const numberOr = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : Number(v))

/** What a run hands its blocks so they can run another workflow (Workflow block, workflow tools). */
export type RunDeps = {
  runId: string
  /** The workflow being run (an Agent with no Conversation ID keeps its memory under it and its block). */
  workflowId: string
  /** The App blocks connected to an Agent by an edge: each one's id and app (the Agent gets their tools). */
  attachedApps: (agentId: string) => Array<{ id: string; name: string; app: string; picks?: Picks }>
  /** A run by hand that started at an event trigger with no event (runs.ts rootOf): that block. */
  byHand?: { blockId: string; type: string }
  runChild: (workflowId: string, input: Record<string, unknown>) => Promise<{ run: { status: string; output: unknown; error: string | null }; child: { id: string; title: string } }> }

/**
 * Sim's fallback models for a block: the ones Artifacts offers, at most five. With Retry on fail they join
 * only on the last try (Sim's areFallbacksHeld).
 */
function fallbacksOf(v: unknown, ctx: BlockContext): string[] {
  if (ctx.retry && ctx.retry.attempt < ctx.retry.maxTries) return []
  const list = Array.isArray(v) ? v : typeof v === 'string' && v.trim().startsWith('[') ? (JSON.parse(v) as unknown[]) : []
  return list.map((m) => (typeof m === 'string' ? m : (m as { model?: string })?.model)).filter((m): m is string => !!m && FALLBACK_MODELS.some((f) => f.id === m)).slice(0, MAX_FALLBACK_MODELS)
}

/** Sim's createResponseMetadata: the model, its tokens, the tool calls, its timing. */
const metadata = (r: ModelResult) => ({
  model: r.model,
  tokens: r.tokens,
  toolCalls: { list: r.toolCalls.map((c) => ({ ...c, result: c.result })), count: r.toolCalls.length },
  providerTiming: r.timing,
})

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

// ---- Agent (Sim's executor/handlers/agent/handler.ts, as Artifacts' workflow agent: agent-prompt.ts, agent-tools.ts) ----

/**
 * The files an Agent reads (Sim's Files field): stored files of this space, given as file objects, their
 * ids, or an earlier block's files (a tag such as <start.files> arrives as their JSON). Each is read and
 * attached to the last user message: a picture as an image, a PDF as a file, a text file as its text.
 */
function agentFiles(v: unknown, spaceId: string): FilePart[] {
  let list: unknown[] = []
  if (Array.isArray(v)) list = v
  else if (typeof v === 'string' && v.trim()) {
    const t = v.trim()
    try {
      const parsed = JSON.parse(t)
      list = Array.isArray(parsed) ? parsed : [parsed]
    } catch {
      list = t.split(/[\s,]+/)
    }
  } else if (isRecord(v)) list = [v]
  return list.flatMap((f) => {
    const id = typeof f === 'string' ? f : isRecord(f) ? String(f.id ?? (typeof f.url === 'string' ? f.url.split('/').pop() : '') ?? '') : ''
    if (!id) return []
    const file = storedFile(id)
    if (!file || file.space_id !== spaceId) throw new Error(`There is no file "${id}" in this space.`)
    return [{ type: 'file' as const, data: fs.readFileSync(uploadPath(file.id)), mediaType: file.mime, filename: file.name }]
  })
}

async function agent(ctx: BlockContext, actor: Actor, spaceId: string, deps: RunDeps, blockId = '', label = ''): Promise<BlockOutput> {
  const r = ctx.resolved
  const str = (v: unknown) => (v === undefined || v === null ? undefined : String(v))
  const task = typeof r.task === 'string' ? r.task.trim() : r.task === undefined || r.task === null ? '' : JSON.stringify(r.task)
  if (!task) throw new NonRetryableError('The agent has no task: write what this step must do under Task.')
  // With a Response Format, the record the agent owes: its schema, delivered by one `submit` call (record.ts).
  const schema = responseFormatOf(r.responseFormat)?.schema
  const unfit = schema ? lintRecordRoot(schema) : []
  if (unfit.length) throw new NonRetryableError(`The Response Format cannot be an answer: ${unfit.join('; ')}.`)
  const record = schema ? { schema, label: 'your answer' } : undefined
  // Artifacts' built-in skills, always; the space's own ones picked on the block.
  const skills = [...BUILTIN, ...skillsOf(r.skills).map((c) => skillById(spaceId, c.skillId)).filter((x): x is NonNullable<typeof x> => !!x && !x.builtin)]
  const apps = deps.attachedApps(blockId)
  const kit = await agentToolkit({ actor, spaceId, artifacts: artifactsOf(ctx.values.artifacts), apps })
  const space = getSpace(spaceId)
  const system = [{ role: 'system' as const, content: systemPrompt(kit.guide, skills) }]
  // A run by hand at an App event: no event came, so that App block's empty event is left out of the input.
  const handApp = deps.byHand?.type === 'app' ? deps.byHand.blockId : undefined
  const userText = taskMessage({
        task,
        input: inputText(ctx.upstream().filter((p) => p.id !== handApp)),
        space: space?.title ?? spaceId,
        artifacts: kit.artifactLines,
        apps: kit.appLines,
        record: record ?? null,
  })

  // Sim's memory, always on: the conversation's newest kept messages come before this run's task.
  // Its conversation is the Conversation ID's (set by an agent), or, with none, this Agent's own (this workflow and block).
  const mem = AGENT_MEMORY
  const memoryKey = conversationKey(str(r.conversationId), deps.workflowId, blockId)
  const history = fetchMemoryMessages(spaceId, memoryKey, mem)
  const conversation: Array<{ role: 'user' | 'assistant'; content: string }> = [...history, { role: 'user', content: userText }]

  // Sim's attachFilesToLastUserMessage.
  const files = agentFiles(r.files, spaceId)
  const messages: ModelMessage[] = [...system, ...conversation]
  if (files.length) {
    const i = messages.map((m) => m.role).lastIndexOf('user')
    if (i === -1) throw new Error('Files require at least one user message in the agent prompt')
    const content = messages[i].content as string
    messages[i] = { role: 'user', content: [...(content ? [{ type: 'text', text: content } as TextPart] : []), ...files] }
  }

  // Its tools: Artifacts' (scoped to the space and its artifacts), its apps', web search, and load_skill.
  const tools: Record<string, ModelTool> = {}
  for (const t of kit.tools)
    tools[t.name] = { usageControl: 'auto', tool: dynamicTool({ description: t.description, inputSchema: jsonSchema(schemaForModel(t.inputSchema, t.fixed)), execute: (input) => t.run(mergeToolParameters(t.fixed, (input ?? {}) as Record<string, unknown>)) }) }
  tools.web_search = { usageControl: 'auto', tool: webSearch }
  {
    const names = skills.map((x) => x.name)
    tools.load_skill = {
      usageControl: 'auto',
      tool: dynamicTool({
        description: loadSkillDescription(names),
        inputSchema: jsonSchema(loadSkillSchema(names)),
        execute: async (input) => {
          const skill = skillByName(spaceId, String((input as { skill_name?: string }).skill_name ?? ''))
          if (!skill) throw new Error(`Skill "${(input as { skill_name?: string }).skill_name}" not found`)
          return { content: skill.content }
        },
      }),
    }
  }
  try {
    const result = await runAgent({ model: modelOf(r.model), fallbackModels: fallbacksOf(r.fallbackModels, ctx), messages, tools, record, temperature: numberOr(r.temperature), maxTokens: numberOr(r.maxTokens), signal: ctx.signal, label }).catch((err) => {
      // An agent that did not deliver its record did its task: a retry would do it again.
      throw err instanceof RecordNotDelivered ? new NonRetryableError(err.message) : err
    })
    // The items it created or changed, from its own tool calls.
    const artifacts = kit.written()
    // With a Response Format, the record it submitted (valid against the format): its fields, then the metadata.
    const output: BlockOutput = record ? { ...(result.record as Record<string, unknown>), artifacts, ...metadata(result) } : { content: result.content, artifacts, ...metadata(result) }
    const answer = record ? JSON.stringify(result.record) : result.content
    // Sim's persistResponseToMemory: this run's task and the agent's answer are kept together, once it has answered.
    if (memoryOn(mem) && answer)
      appendTurn(spaceId, memoryKey, mem, `${deps.runId}:${blockId}`, [
        { role: 'user', content: withinCap(userText, Math.max(0, userText.indexOf('\n\n# Input'))) },
        { role: 'assistant', content: withinCap(answer, 0) },
      ])
    return output
  } finally {
    await kit.close().catch(() => {})
  }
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

async function workflowBlock(ctx: BlockContext, deps: RunDeps): Promise<BlockOutput> {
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
  const { run, child } = await deps.runChild(id, isRecord(mapping) ? mapping : {})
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
    if (mode === 'structured' && r.builderData) return { data: parseObjectStrings(builderToJson(r.builderData as Prop[])) }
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
        return agent(ctx, actor, spaceId, deps, block.id, label)
      case 'workflow_input':
        return workflowBlock(ctx, deps)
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
