/**
 * The blocks an Artifacts workflow is built from: Sim's own (github.com/simstudioai/sim, Apache-2.0),
 * and what a workflow made of them stores: Sim's workflow state, its blocks keyed by id (each with its
 * fields' values under `subBlocks`) and its edges. The page and the server both read this file.
 */
import { AgentBlock } from './agent.ts'
import { AppBlock, appHasEvent, type AppEventField } from './app.ts'
import { ConditionBlock } from './condition.ts'
import { EvaluatorBlock, type Metric } from './evaluator.ts'
import { GenericWebhookBlock } from './generic_webhook.ts'
import { HumanInTheLoopBlock } from './human_in_the_loop.ts'
import { NoteBlock } from './note.ts'
import { ResponseBlock } from './response.ts'
import { RouterV2Block } from './router.ts'
import { RssBlock } from './rss.ts'
import { StartTriggerBlock } from './start_trigger.ts'
import type { BlockConfig, OutputFieldDefinition, PrimitiveValueType, SubBlockConfig } from './types.ts'
import { evaluateSubBlockCondition } from './types.ts'
import { VariablesBlock } from './variables.ts'
import { WaitBlock } from './wait.ts'
import { WorkflowInputBlock } from './workflow_input.ts'

export * from './types.ts'
export { ARTIFACT_KINDS } from './agent.ts'
export { appHasEvent } from './app.ts'
export { generateEvaluatorPrompt, generateResponseFormat, type Metric } from './evaluator.ts'
export { FALLBACK_MODELS, MAX_FALLBACK_MODELS, WORKFLOW_MODEL } from './models.ts'
export { generateRouterV2Prompt } from './router.ts'
export { scheduleCron } from './schedule.ts'

/** Triggers first, then the blocks, in the order Sim's toolbar lists them. */
export const BLOCKS: BlockConfig[] = [StartTriggerBlock, GenericWebhookBlock, RssBlock, AppBlock, AgentBlock, ConditionBlock, RouterV2Block, EvaluatorBlock, WorkflowInputBlock, HumanInTheLoopBlock, VariablesBlock, WaitBlock, ResponseBlock, NoteBlock]
const BY_TYPE = new Map(BLOCKS.map((b) => [b.type, b]))
export const getBlock = (type: string) => BY_TYPE.get(type)
export const BLOCK_TYPES = BLOCKS.map((b) => b.type)

// ---- what a workflow stores (Sim's workflow state) ----

export type SubBlockState = { id: string; type: string; value: unknown }
export type BlockState = {
  id: string
  type: string
  name: string
  position: { x: number; y: number }
  subBlocks: Record<string, SubBlockState>
  enabled: boolean
  /** Sim's card toggle: the block gets an "error" handle, taken when it fails. */
  errorEnabled?: boolean
}

/** Sim's BlockRetryConfig (packages/workflow-types). */
export type BlockRetryConfig = { enabled: boolean; maxTries: number; waitBetweenTriesMs: number }
/** Retry on fail is always on in Artifacts, at Sim's defaults: 3 tries in all, 1 second apart. */
export const BLOCK_RETRY = { tries: 3, waitMs: 1000 } as const
/** The retry policy a run follows (Sim's resolveBlockRetryConfig, always on), or null for a block that runs once. */
export function retryPolicyOf(block: BlockState): BlockRetryConfig | null {
  return isRetryEligible(block.type) ? { enabled: true, maxTries: BLOCK_RETRY.tries, waitBetweenTriesMs: BLOCK_RETRY.waitMs } : null
}
/** Sim's isRetryEligibleBlock: not a Human block (it pauses), not a trigger, not a note. */
export const isRetryEligible = (type: string) => type !== 'human_in_the_loop' && type !== 'note' && getBlock(type)?.category !== 'triggers'
export type EdgeState = { id: string; source: string; target: string; sourceHandle: string; targetHandle: string }
/** Sim's workflow variable: a name, a type and the value every run starts with (Sim's Variables panel). */
export type VariableType = 'plain' | 'number' | 'boolean' | 'object' | 'array'
export const VARIABLE_TYPES: VariableType[] = ['plain', 'number', 'boolean', 'object', 'array']
export type WorkflowVariable = { id: string; name: string; type: VariableType; value: unknown }

/**
 * A workflow's computer (its VM): what each of its runs' computers is made with. Each run gets its own, shared by the
 * run's Agents and deleted when the run ends; the workflow's files are kept in Data (the person's) and copied into every
 * run's computer, under files/ in its folder.
 * The sizes are shapes every VM service we use makes: Agent37 makes only 2 CPU / 4 GB, 4 / 8, 4 / 16 and 4 / 32; Docker
 * makes any.
 */
export type ComputerSize = 'small' | 'medium' | 'large'
export const COMPUTER_SIZES: Array<{ id: ComputerSize; label: string; cpus: number; memoryMb: number }> = [
  { id: 'small', label: 'Small', cpus: 2, memoryMb: 4096 },
  { id: 'medium', label: 'Medium', cpus: 4, memoryMb: 8192 },
  { id: 'large', label: 'Large', cpus: 4, memoryMb: 16384 },
]
/** A file kept in Data (the person's, usable from any space), as Data answers it, given to every run's computer. */
export type ComputerFile = { id: string; name: string; size: number; type?: string; url?: string }
/** `internet`: whether the computer reaches the internet (packages install, pages load). */
export type WorkflowComputer = { size: ComputerSize; internet: boolean; files: ComputerFile[] }
export const COMPUTER_DEFAULT: WorkflowComputer = { size: 'small', internet: true, files: [] }
/** A workflow's computer as stored, anything missing or unknown at its default. */
export function computerOf(v: unknown): WorkflowComputer {
  const r = v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
  const size = COMPUTER_SIZES.some((s) => s.id === r.size) ? (r.size as ComputerSize) : COMPUTER_DEFAULT.size
  const files = (Array.isArray(r.files) ? r.files : [])
    .filter((f): f is ComputerFile => !!f && typeof f === 'object' && typeof (f as ComputerFile).id === 'string' && typeof (f as ComputerFile).name === 'string')
    .map((f) => ({ id: f.id, name: f.name, size: Number(f.size) || 0, ...(typeof f.type === 'string' ? { type: f.type } : {}), ...(typeof f.url === 'string' ? { url: f.url } : {}) }))
  return { size, internet: typeof r.internet === 'boolean' ? r.internet : COMPUTER_DEFAULT.internet, files }
}

/** `runsAs`: the person a run works as (their access, their connected apps): who the workflow was made for. `computer`:
 *  its runs' computer, when it was set (unset: the server's own size and network). */
export type WorkflowState = { description?: string; blocks: Record<string, BlockState>; edges: EdgeState[]; variables?: Record<string, WorkflowVariable>; runsAs?: string; computer?: WorkflowComputer }

/** A block's name as references spell it (Sim's normalizeWorkflowBlockName): "Agent 1" is <agent1.content>. */
export const refName = (name: string) => name.toLowerCase().replace(/\s+/g, '').replace(/\./g, '')

/**
 * A workflow variable's value as a run reads it (Sim's VariableManager.resolveForExecution): plain stays
 * as written; a number, boolean, object or array is read from its text, with Sim's fallbacks.
 */
export function variableValue(value: unknown, type: VariableType): unknown {
  if (value === '' || value === undefined || value === null) return value
  if (type === 'plain') return typeof value === 'string' ? value : String(value)
  const unquoted = typeof value === 'string' ? value.replace(/^["'](.*)["']$/s, '$1') : value
  switch (type) {
    case 'number': {
      if (typeof unquoted === 'number') return unquoted
      const n = Number(unquoted)
      return Number.isNaN(n) ? 0 : n
    }
    case 'boolean':
      return typeof unquoted === 'boolean' ? unquoted : String(unquoted).toLowerCase().trim() === 'true'
    case 'object':
      if (unquoted && typeof unquoted === 'object' && !Array.isArray(unquoted)) return unquoted
      try {
        if (typeof unquoted === 'string' && unquoted.trim().startsWith('{')) return JSON.parse(unquoted)
        return typeof unquoted === 'object' ? unquoted : { value: unquoted }
      } catch {
        return {}
      }
    case 'array':
      if (Array.isArray(unquoted)) return unquoted
      try {
        if (typeof unquoted === 'string' && unquoted.trim().startsWith('[')) return JSON.parse(unquoted)
        return [unquoted]
      } catch {
        return []
      }
  }
}

/** Field id → value. */
export function valuesOf(block: BlockState): Record<string, unknown> {
  return Object.fromEntries(Object.values(block.subBlocks).map((s) => [s.id, s.value]))
}

/** The value a field starts with on a new block: Sim's `value()` or `defaultValue`, and for its list fields their first rows. */
export function initialValue(sub: SubBlockConfig, blockId: string): unknown {
  if (sub.value) return sub.value({})
  if (sub.defaultValue !== undefined) return sub.defaultValue
  if (sub.type === 'condition-input') return [{ id: `${blockId}-if`, title: 'if', value: '' }, { id: `${blockId}-else`, title: 'else', value: '' }]
  if (sub.type === 'router-input') return [{ id: `${blockId}-route1`, title: 'route1', value: '' }]
  return null
}

/** A new block of `type`, its fields at their starting values. */
export function newBlock(type: string, id: string, name: string, position: { x: number; y: number }): BlockState {
  const config = getBlock(type)
  if (!config) throw new Error(`There is no block type "${type}". The types: ${BLOCK_TYPES.join(', ')}.`)
  const subBlocks: Record<string, SubBlockState> = {}
  for (const sub of config.subBlocks) if (!subBlocks[sub.id]) subBlocks[sub.id] = { id: sub.id, type: sub.type, value: initialValue(sub, id) }
  return { id, type, name, position, subBlocks, enabled: true }
}

/**
 * The fields the side panel shows for a block's values, as Sim's panel decides: not hidden, their
 * condition met, and advanced ones only when "Show advanced" is on. A field id may be declared more than
 * once for different conditions (Sim's temperature): the first whose condition holds is shown.
 */
export function visibleSubBlocks(config: BlockConfig, values: Record<string, unknown>, advanced: boolean): SubBlockConfig[] {
  const seen = new Set<string>()
  return config.subBlocks.filter((sub) => {
    if (sub.hidden || sub.agentOnly || seen.has(sub.id)) return false
    if (sub.mode === 'advanced' && !advanced) return false
    if (!evaluateSubBlockCondition(sub.condition, values)) return false
    seen.add(sub.id)
    return true
  })
}

/** Whether a field must be filled, with its condition. */
export const isRequired = (sub: SubBlockConfig, values: Record<string, unknown>) =>
  sub.required === true || (typeof sub.required === 'object' && evaluateSubBlockCondition(sub.required, values))

export const optionsOf = (sub: SubBlockConfig, values: Record<string, unknown>) => (typeof sub.options === 'function' ? sub.options({ values }) : (sub.options ?? []))

// ---- the list fields' values, read as Sim's fields store them ----

const parsed = <T>(v: unknown): T[] => {
  if (Array.isArray(v)) return v as T[]
  if (typeof v === 'string' && v.trim().startsWith('[')) {
    try {
      const a = JSON.parse(v)
      return Array.isArray(a) ? (a as T[]) : []
    } catch {
      return []
    }
  }
  return []
}
export type Branch = { id: string; title: string; value: string }
export type InputField = { id?: string; name: string; type: 'string' | 'number' | 'boolean' | 'object' | 'array' | 'file[]'; value?: string; description?: string }
export type VariableAssignment = { id?: string; variableName: string; type: 'string' | 'plain' | 'number' | 'boolean' | 'object' | 'array' | 'json'; value: string }
export type Message = { role: 'system' | 'user' | 'assistant'; content: string }
/** An Agent saved before Task and Artifacts: its Tools entries (Sim's tool-input), read only to carry it over. */
export type ToolEntry = { type: 'artifacts' | 'composio' | 'web' | 'workflow'; title?: string; toolId?: string; params?: Record<string, unknown>; usageControl?: 'auto' | 'force' | 'none' }
/**
 * One of an Agent's artifacts: a kind of item it creates (a report, a sheet…: ARTIFACT_KINDS), or an item of
 * the space it updates (by id).
 */
export type ArtifactEntry = { action: 'create'; kind: string } | { action: 'update'; itemId: string }
export const branchesOf = (v: unknown) => parsed<Branch>(v)
export const fieldsOf = (v: unknown) => parsed<InputField>(v).filter((f) => f && typeof f.name === 'string')
export const assignmentsOf = (v: unknown) => parsed<VariableAssignment>(v).filter((a) => a && typeof a.variableName === 'string')
export const metricsOf = (v: unknown) => parsed<Metric>(v).filter((m) => m && typeof m.name === 'string')
export const messagesOf = (v: unknown) => parsed<Message>(v)
export const artifactsOf = (v: unknown): ArtifactEntry[] =>
  parsed<Record<string, unknown>>(v).flatMap((a): ArtifactEntry[] =>
    a && a.action === 'create' && typeof a.kind === 'string' ? [{ action: 'create', kind: a.kind }] : a && a.action === 'update' && typeof a.itemId === 'string' ? [{ action: 'update', itemId: a.itemId }] : [],
  )
/** An Agent's tool entries as saved before (read only to carry them over); an entry saved as "apps" is the composio one. */
export const toolsOf = (v: unknown): ToolEntry[] =>
  parsed<Omit<ToolEntry, 'type'> & { type: string }>(v)
    .filter((t) => t && typeof t.type === 'string')
    .map((t) => (t.type === 'apps' ? { ...t, type: 'composio' } : t))
    .filter((t): t is ToolEntry => t.type === 'artifacts' || t.type === 'composio' || t.type === 'web' || t.type === 'workflow')
/** An Agent's skills (Sim's skill-input value): this space's own skills, by id (the built-in ones are always on). */
export type SkillChoice = { skillId: string; name?: string }
export const skillsOf = (v: unknown) => parsed<SkillChoice>(v).filter((s) => s && typeof s.skillId === 'string')
/** A file as a block holds and hands it on (Sim's UserFile): a stored file of the space. */
export type FileRef = { id: string; name: string; type: string; size: number; url: string }

/** A field of a JSON Schema as the outputs read it: its type (one name, or a list such as ["string", "null"]), its words, its own fields. */
export type SchemaProperty = { type?: string | string[]; description?: string; properties?: Record<string, unknown>; items?: unknown }
/** An agent's Response Format: Sim takes the JSON Schema itself, or { name, schema, strict } around it. */
export function responseSchemaOf(v: unknown): { type: 'object'; properties: Record<string, SchemaProperty>; required?: string[] } | null {
  let o: unknown = v
  if (typeof v === 'string') {
    if (!v.trim()) return null
    try {
      o = JSON.parse(v)
    } catch {
      return null
    }
  }
  if (!o || typeof o !== 'object') return null
  const s = ((o as { schema?: unknown }).schema ?? o) as { type?: string; properties?: Record<string, SchemaProperty> }
  return s.properties && typeof s.properties === 'object' ? { type: 'object', properties: s.properties, required: (s as { required?: string[] }).required } : null
}

/**
 * Sim's parseResponseFormat (executor/handlers/shared/response-format.ts): empty is none; a bare JSON
 * Schema is wrapped as { name: 'response_schema', schema, strict: true }; { name, schema, strict } is
 * taken as is; text that is still an unresolved <reference>, or is not JSON, is none.
 */
export function responseFormatOf(v: unknown): { name?: string; schema?: Record<string, unknown>; strict?: boolean } | undefined {
  if (!v || v === '') return undefined
  let o: unknown = v
  if (typeof v === 'string') {
    const t = v.trim()
    if (!t || (t.startsWith('<') && t.includes('>'))) return undefined
    try {
      o = JSON.parse(t)
    } catch {
      return undefined
    }
  }
  if (!o || typeof o !== 'object') return undefined
  const f = o as { name?: string; schema?: Record<string, unknown>; strict?: boolean }
  return !f.schema && !f.name ? { name: 'response_schema', schema: o as Record<string, unknown>, strict: true } : f
}

const FIELD_TYPE: Record<string, PrimitiveValueType> = { string: 'string', plain: 'string', number: 'number', boolean: 'boolean', object: 'json', json: 'json', array: 'array', 'file[]': 'array', integer: 'number' }
/** The fields Sim's Agent adds after a structured answer's own (processStructuredResponse), overwriting any of the same name. */
export const AGENT_METADATA_OUTPUTS: Record<string, OutputFieldDefinition> = {
  artifacts: { type: 'array', description: 'The items this step created or changed: [{ id, type, title, url, created }]' },
  model: { type: 'string', description: 'Model used for generation' },
  tokens: { type: 'json', description: 'Token usage statistics: { input, output, total }' },
  toolCalls: { type: 'json', description: 'Tool calls made: { list, count }' },
  providerTiming: { type: 'json', description: 'Provider timing information' },
}

/**
 * What a block hands on, by field: its type's outputs, and those that come from its own settings (as Sim's
 * executor makes them). A block with its error port on also hands on `error`: when it fails, Sim's
 * executor makes its output `{ error }` and the run goes on along the error connection.
 */
export function outputsOf(block: BlockState): Record<string, OutputFieldDefinition> {
  const own = ownOutputs(block)
  return block.errorEnabled ? { ...own, error: { type: 'string', description: 'Why it failed, on its error path' } } : own
}

function ownOutputs(block: BlockState): Record<string, OutputFieldDefinition> {
  const config = getBlock(block.type)
  if (!config) return {}
  const values = valuesOf(block)
  const own = (fields: InputField[]) => Object.fromEntries(fields.map((f) => [f.name, { type: FIELD_TYPE[f.type] ?? 'string', description: f.description }]))
  switch (block.type) {
    case 'start_trigger':
      return { ...config.outputs, ...own(fieldsOf(values.inputFormat)) }
    case 'human_in_the_loop':
      return { ...config.outputs, ...own(fieldsOf(values.inputFormat)) }
    case 'agent': {
      // A structured answer's fields at the top level (a group's own fields under it, any depth), then Sim's metadata (which wins on a clash).
      const schema = responseSchemaOf(values.responseFormat)
      return schema ? { ...Object.fromEntries(Object.entries(schema.properties).map(([k, p]) => [k, schemaOutput(p)])), ...AGENT_METADATA_OUTPUTS } : config.outputs
    }
    case 'evaluator':
      return { ...config.outputs, ...Object.fromEntries(metricsOf(values.metrics).map((m) => [m.name.toLowerCase(), { type: 'number' as const, description: m.description }])) }
    case 'variables':
      return Object.fromEntries(assignmentsOf(values.variables).filter((a) => a.variableName).map((a) => [a.variableName, { type: FIELD_TYPE[a.type] ?? 'string' }]))
    case 'app':
      // With an event picked, the event's fields (Composio's payload schema, kept on the block); without one, nothing.
      return appHasEvent(values) && Array.isArray(values.eventOutputs) ? Object.fromEntries((values.eventOutputs as AppEventField[]).map((f) => [f.name, { type: FIELD_TYPE[f.type] ?? 'json', description: f.description }])) : {}
    default:
      return config.outputs
  }
}

/**
 * A Response Format field as an output: its type (the one that is not "null" in a list such as
 * ["string", "null"]; a field with no plain type, such as an anyOf, is json), its words, and, for a group
 * of fields, its own fields as outputs too.
 */
function schemaOutput(p: unknown): OutputFieldDefinition {
  const s = (p && typeof p === 'object' && !Array.isArray(p) ? p : {}) as SchemaProperty
  const type = Array.isArray(s.type) ? s.type.find((t) => t !== 'null') : s.type
  const out: OutputFieldDefinition = { type: FIELD_TYPE[type ?? ''] ?? 'json', ...(typeof s.description === 'string' ? { description: s.description } : {}) }
  if (type === 'object' && s.properties && typeof s.properties === 'object' && !Array.isArray(s.properties))
    out.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, schemaOutput(v)]))
  return out
}

/** Every output of a block as a path, a group's own fields included ("score", "address", "address.city"), with its definition. */
export function outputPaths(outputs: Record<string, OutputFieldDefinition>, prefix = ''): Array<{ path: string; output: OutputFieldDefinition }> {
  return Object.entries(outputs).flatMap(([k, o]) => [{ path: `${prefix}${k}`, output: o }, ...(o.properties ? outputPaths(o.properties, `${prefix}${k}.`) : [])])
}

/**
 * Where a tag's path leaves what a block's outputs declare: the part of the path it names that does not
 * exist, and the fields that do there; null when every name down the path is declared (or a field's
 * inside is not declared, as a list's entries or an object with no fields of its own, which any path reads).
 */
export function undeclaredPath(outputs: Record<string, OutputFieldDefinition>, path: string): { at: string; known: string[] } | null {
  let level: Record<string, OutputFieldDefinition> | undefined = outputs
  const walked: string[] = []
  for (const part of path.replace(/^\./, '').split(/\.|(?=\[)/).filter(Boolean)) {
    if (part.startsWith('[')) return null
    if (!level || !Object.keys(level).length) return null
    if (!Object.hasOwn(level, part)) return { at: [...walked, part].join('.'), known: Object.keys(level) }
    walked.push(part)
    level = level[part].properties
  }
  return null
}

/** The handles an edge can leave a block by (Sim's): a branch per condition or route; "source", and "error" when the block's error output is on. */
export function handlesOf(block: BlockState): string[] {
  const values = valuesOf(block)
  if (block.type === 'note') return []
  const error = block.errorEnabled ? ['error'] : []
  if (block.type === 'condition') return [...branchesOf(values.conditions).map((b) => `condition-${b.id}`), ...error]
  if (block.type === 'router_v2') return [...branchesOf(values.routes).map((b) => `router-${b.id}`), ...error]
  if (getBlock(block.type)?.category === 'triggers') return ['source']
  return ['source', ...error]
}

/** Every <name.path> in a value, wherever it sits. */
// A path segment may hold a dash (Sim's tags read <webhook.headers.x-event-name>; its invalid characters are + * / = < > ! & |).
const REF = /<([a-zA-Z0-9_][a-zA-Z0-9_ -]*)((?:\.[a-zA-Z0-9_-]+|\[\d+\])*)>/g
export function referencesIn(value: unknown, out: Array<{ name: string; path: string; text: string }> = []) {
  if (typeof value === 'string') for (const m of value.matchAll(REF)) out.push({ name: refName(m[1]), path: m[2].replace(/^\./, ''), text: m[0] })
  else if (Array.isArray(value)) for (const v of value) referencesIn(v, out)
  else if (value && typeof value === 'object') for (const v of Object.values(value)) referencesIn(v, out)
  return out
}

/** The tag that starts at `at` in `text`, as written (its name and path as the tag spells them), or null. */
function tagAt(text: string, at: number): { text: string; name: string; path: string } | null {
  const re = new RegExp(REF.source, 'y')
  re.lastIndex = at
  const m = re.exec(text)
  return m ? { text: m[0], name: m[1], path: m[2] } : null
}

/** A text that is one tag and nothing else (`"<agent.score>"`): its name and path as written, or null. */
export function wholeTag(text: string): { name: string; path: string } | null {
  const tag = tagAt(text, 0)
  return tag && tag.text === text ? tag : null
}

/**
 * The fields whose value is JSON: a code field written in JSON (an Agent's Response Format, a Response's data,
 * a Webhook's reply body), a Condition's branches and a Router's routes. They are stored as JSON, not as its text.
 */
export const isJsonField = (sub: { type: string; language?: string } | undefined) =>
  !!sub && (sub.type === 'condition-input' || sub.type === 'router-input' || (sub.type === 'code' && sub.language === 'json'))
/** A block type's JSON fields, by id. */
export const jsonFieldsOf = (type: string) => new Set((getBlock(type)?.subBlocks ?? []).filter(isJsonField).map((s) => s.id))

/** JSON text with each <tag> that stands where a value goes written as a string: `{"n": <start.count>}` is `{"n": "<start.count>"}`. */
function tagsAsStrings(text: string): string {
  let out = ''
  let inString = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inString) {
      out += ch
      if (ch === '\\' && i + 1 < text.length) out += text[++i]
      else if (ch === '"') inString = false
      continue
    }
    const tag = ch === '<' ? tagAt(text, i) : null
    if (tag) {
      out += JSON.stringify(tag.text)
      i += tag.text.length - 1
    } else {
      if (ch === '"') inString = true
      out += ch
    }
  }
  return out
}

/**
 * A JSON field's value as JSON. Its text is read as JSON in which a <tag> may stand where a value goes: that tag
 * becomes the string "<tag>", which a run fills with the tag's value, keeping its type (a number stays a number).
 * Nothing (empty text) is null. Text that is not JSON gives its parser's error.
 */
export function jsonFieldValue(v: unknown): { value: unknown } | { error: string } {
  if (v === undefined || v === null) return { value: null }
  if (typeof v !== 'string') return { value: v }
  const text = v.trim()
  if (!text) return { value: null }
  try {
    return { value: JSON.parse(tagsAsStrings(text)) }
  } catch (e) {
    return { error: (e as Error).message }
  }
}
