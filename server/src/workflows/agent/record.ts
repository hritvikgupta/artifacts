/**
 * How an Agent with a Response Format delivers its answer: one `submit` tool call whose arguments are the answer,
 * held to the format's JSON Schema. Ported from AgentRun (github.com/Parcha-ai/agentrun, Apache-2.0):
 * packages/serve/src/workflow/record.ts (the record core) and record-tool.ts (`submitDefinition`, the nudge), as
 * they are, without what Artifacts' Agent does not have: the workspace-file envelope (the agent has no workspace),
 * host contracts and checks, and the second reading's reviewers (no verify clause).
 *
 * A submission is repaired as a transport spelling (stringified containers and scalars, a "null" where the field
 * admits null), then held to the schema. Every answer that is not a delivery spends one delivery attempt: a
 * rejection, or a nudge of an agent that stopped without submitting. The first valid record is the answer. When
 * the attempts are spent without one, the block fails (`RecordNotDelivered`).
 */
import { Compile } from 'typebox/compile'

/** Delivery attempts an Agent gets: rejections and nudges, each once (AgentRun's DELIVERY_ATTEMPTS). */
export const DELIVERY_ATTEMPTS = 6

/** The most schema violations one rejected delivery lists; the submit tool's description tells the model the number. */
export const VIOLATIONS_SHOWN = 8

/** The tool's name. */
export const SUBMIT_TOOL = 'submit'

/** Where a `submit` call whose arguments are not JSON carries their text to `deliver` (AgentRun's RAW): the AI SDK
 *  refuses such a call before the tool runs, and the agent's `repairToolCall` hands it on as `{ _raw: text }`, so
 *  every submit is a delivery attempt. */
export const RAW = '_raw'
export const unparsedSubmission = (text: string) => ({ [RAW]: text })

/** What the Agent owes and how much of its delivery is spent: the record once delivered, the attempts so far. */
export type RecordState = { record: unknown; attempts: number }

/** An Agent that did not deliver its answer: its attempts are spent, or it stopped without one. The block fails and is not retried. */
export class RecordNotDelivered extends Error {}

// ─── the schema a record is held to ───

/** What makes a schema one no `submit` call can satisfy: a call's arguments are an object, so the schema must be a
 *  JSON Schema object whose root type, when it names one, admits an object. Such a schema is refused before the
 *  agent runs. */
export function lintRecordRoot(schema: unknown): string[] {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return ['the record schema must be a JSON Schema object']
  const { type } = schema as { type?: unknown }
  const admitsObject = type === undefined || type === 'object' || (Array.isArray(type) && type.includes('object'))
  return admitsObject ? [] : [`the record schema's root type must be "object", not ${JSON.stringify(type)}`]
}

type Validator = { Check(value: unknown): boolean; Errors(value: unknown): Iterable<{ instancePath?: string; path?: string; message: string }> }
const validators = new WeakMap<object, Validator | null>()
/** The schema's compiled validator, or null for a schema the compiler refuses. */
function validatorOf(schema: unknown): Validator | null {
  if (!schema || typeof schema !== 'object') return null
  let validator = validators.get(schema)
  if (validator === undefined) {
    try {
      validator = Compile(schema as never) as unknown as Validator
    } catch {
      validator = null
    }
    validators.set(schema, validator)
  }
  return validator
}

// ─── transport repair ───

/** Where the schema expects an object or an array and the submitted value is a string that parses to one, the
 *  parsed value; where it expects a number, an integer, a boolean or null and admits no string, the scalar a
 *  string spells. Some model families serialise nested tool arguments as strings: the content is valid and
 *  every submit fails on its spelling. A string that parses to a container the field also admits is read as that
 *  container; only against a scalar does a field that admits a string keep the string. */
export function parseStringifiedContainers(value: unknown, schema: Record<string, unknown> | undefined, depth = 0, root?: unknown): unknown {
  if (depth > 6 || !schema || typeof schema !== 'object') return value
  // A `$ref` property carries no type of its own: it is read through the root schema (its `definitions` or `$defs`).
  const top = root ?? schema
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Spec = any
  const resolve = (spec: Spec): Spec => (spec && typeof spec === 'object' && typeof spec.$ref === 'string' ? (deref(spec, top) ?? spec) : spec)
  // Each schema once: one that refers to itself (through `$defs` or `definitions`) adds nothing the second time.
  const expected = (spec: Spec, seen = new Set<unknown>()): string[] => {
    const resolved = resolve(spec)
    if (!resolved || typeof resolved !== 'object' || seen.has(resolved)) return []
    seen.add(resolved)
    const types = Array.isArray(resolved.type) ? resolved.type : resolved.type ? [resolved.type] : []
    const anyOf: Spec[] = Array.isArray(resolved.anyOf) ? resolved.anyOf : []
    return [...types, ...anyOf.flatMap((variant) => expected(variant, seen))]
  }
  const repair = (input: unknown, rawSpec: Spec): unknown => {
    const spec = resolve(rawSpec)
    const wants = expected(spec)
    let current = input
    if (typeof current === 'string' && (wants.includes('object') || wants.includes('array'))) {
      const trimmed = current.trim()
      if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
        try {
          const parsed = JSON.parse(trimmed)
          const isObject = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          if ((isObject && wants.includes('object')) || (Array.isArray(parsed) && wants.includes('array'))) current = parsed
        } catch {
          /* Not JSON: the string stays for the validator to report. */
        }
      }
    }
    // A scalar is coerced only when the field does not accept a string, and never when the field lists that string
    // itself as a value. Integers must be exact; a decimal becomes the float64 that JSON.parse of the same literal yields.
    if (typeof current === 'string' && !wants.includes('string') && !listsValue(current, rawSpec, top)) {
      const trimmed = current.trim()
      if ((wants.includes('integer') || wants.includes('number')) && /^-?\d+$/.test(trimmed) && Number.isSafeInteger(Number(trimmed))) current = Number(trimmed)
      else if (wants.includes('number') && /^-?(?:0|[1-9]\d*)\.\d+$/.test(trimmed) && Number.isFinite(Number(trimmed))) current = JSON.parse(trimmed) as number
      else if (wants.includes('boolean') && (trimmed === 'true' || trimmed === 'false')) current = trimmed === 'true'
      else if (wants.includes('null') && trimmed === 'null') current = null
    }
    // An `anyOf`-wrapped object's nested fields live under the branch's properties, not the wrapper's.
    const flattenBranches = (candidate: Spec): Spec[] => [candidate, ...(Array.isArray(candidate?.anyOf) ? candidate.anyOf.flatMap(flattenBranches) : [])]
    if (current && typeof current === 'object' && !Array.isArray(current)) {
      const objectBranch = flattenBranches(spec).map((branch) => resolve(branch)).find((branch) => branch?.properties && typeof branch.properties === 'object')
      if (objectBranch) return parseStringifiedContainers(current, objectBranch, depth + 1, top)
    }
    if (Array.isArray(current)) {
      const arrayBranch = flattenBranches(spec).map((branch) => resolve(branch)).find((branch) => branch?.items && typeof branch.items === 'object')
      if (arrayBranch) return current.map((item) => repair(item, arrayBranch.items))
    }
    return current
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  const properties = (schema as { properties?: Record<string, unknown> }).properties || {}
  const next: Record<string, unknown> = { ...(value as Record<string, unknown>) }
  for (const [key, spec] of Object.entries(properties)) if (key in next) next[key] = repair(next[key], spec)
  return next
}

/** A local `$ref` (`#/definitions/<name>` or `#/$defs/<name>`) resolved against the record's root schema. One it
 *  cannot resolve reads as no schema. */
function deref(schema: unknown, root: unknown, hops = 0): unknown {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return schema
  const ref = (schema as Record<string, unknown>).$ref
  if (typeof ref !== 'string') return schema
  const match = ref.match(/^#\/(definitions|\$defs)\/([^/]+)$/)
  const table = match && root && typeof root === 'object' ? (root as Record<string, unknown>)[match[1]] : undefined
  const target = table && typeof table === 'object' ? (table as Record<string, unknown>)[match![2]] : undefined
  return target && hops < 16 ? deref(target, root, hops + 1) : undefined
}

function admitsNull(schema: unknown, root: unknown): boolean {
  schema = deref(schema, root)
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return false
  const spec = schema as Record<string, unknown>
  if (spec.type === 'null' || (Array.isArray(spec.type) && spec.type.includes('null'))) return true
  if (spec.const === null || (Array.isArray(spec.enum) && spec.enum.includes(null))) return true
  return [spec.anyOf, spec.oneOf].some((branches) => Array.isArray(branches) && branches.some((branch) => admitsNull(branch, root)))
}

function propertiesOf(schema: unknown, root: unknown): Record<string, unknown> {
  schema = deref(schema, root)
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return {}
  const spec = schema as Record<string, unknown>
  const fieldMap = !('type' in spec) && !('properties' in spec) && !('anyOf' in spec) && !('oneOf' in spec) ? spec : {}
  const direct = spec.properties && typeof spec.properties === 'object' && !Array.isArray(spec.properties) ? (spec.properties as Record<string, unknown>) : fieldMap
  const branches = [...(Array.isArray(spec.anyOf) ? spec.anyOf : []), ...(Array.isArray(spec.oneOf) ? spec.oneOf : [])]
  return Object.assign({}, ...branches.map((branch) => propertiesOf(branch, root)), direct)
}

function itemsOf(schema: unknown, root: unknown): unknown {
  schema = deref(schema, root)
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return undefined
  const spec = schema as Record<string, unknown>
  if (spec.items) return spec.items
  const branches = [...(Array.isArray(spec.anyOf) ? spec.anyOf : []), ...(Array.isArray(spec.oneOf) ? spec.oneOf : [])]
  return branches.map((branch) => itemsOf(branch, root)).find(Boolean)
}

// The spellings a model uses when it means "no value": one set, read by the finding and by the repair.
const NULL_SPELLINGS: ReadonlySet<string> = new Set(['null', 'none', 'n/a'])
const spellsNull = (value: unknown): value is string => typeof value === 'string' && NULL_SPELLINGS.has(value.trim().toLowerCase())

/** Whether a field's schema lists the string itself as a value: its own `const`, or a member of its own `enum`, or the
 *  same in the schema its local `$ref` names, or in any branch. */
function listsValue(value: string, schema: unknown, root: unknown, hops = 0): boolean {
  if (hops > 16 || !schema || typeof schema !== 'object' || Array.isArray(schema)) return false
  const spec = schema as Record<string, unknown>
  if (spec.const === value || (Array.isArray(spec.enum) && spec.enum.includes(value))) return true
  const target = deref(spec, root)
  if (target !== spec && listsValue(value, target, root, hops + 1)) return true
  return [spec.anyOf, spec.oneOf].some((branches) => Array.isArray(branches) && branches.some((branch) => listsValue(value, branch, root, hops + 1)))
}

/** A string that spells "no value" in a field that admits JSON null. A string the field's own enum or const lists
 *  exactly is one of its values, never a spelling of null. */
const spelledNull = (value: unknown, schema: unknown, root: unknown): boolean => spellsNull(value) && admitsNull(schema, root) && !listsValue(value, schema, root)

/** The path of every string that spells "no value" in a field whose schema admits JSON null and does not list it. */
export function nullSpellings(value: unknown, schema: unknown, root: unknown = schema, at = ''): string[] {
  if (spelledNull(value, schema, root)) return [at || '$']
  if (Array.isArray(value)) {
    const items = itemsOf(schema, root)
    return items ? value.flatMap((item, index) => nullSpellings(item, items, root, `${at}[${index}]`)) : []
  }
  if (!value || typeof value !== 'object') return []
  const properties = propertiesOf(schema, root)
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) => (Object.hasOwn(properties, key) ? nullSpellings(child, properties[key], root, at ? `${at}.${key}` : key) : []))
}

/** The record with every such string replaced by JSON null, in place. A repair the record as a whole refuses
 *  (it satisfied its schema before and does not after) is undone in full, so a spelling stays only where null
 *  is inadmissible. `""` is a value and stays. */
export function healNullSpellings<T>(record: T, schema: Record<string, unknown>): T {
  if (!record || typeof record !== 'object' || Array.isArray(record) || Object.getPrototypeOf(record) !== Object.prototype) return record
  if (!nullSpellings(record, schema).length) return record
  const validator = validatorOf(schema)
  const before = validator?.Check(record) ? structuredClone(record) : null
  const heal = (value: unknown, spec: unknown): unknown => {
    if (spelledNull(value, spec, schema)) return null
    if (Array.isArray(value)) {
      const items = itemsOf(spec, schema)
      if (items) value.forEach((item, index) => (value[index] = heal(item, items)))
      return value
    }
    if (!value || typeof value !== 'object') return value
    const properties = propertiesOf(spec, schema)
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (Object.hasOwn(properties, key)) (value as Record<string, unknown>)[key] = heal(child, properties[key])
    }
    return value
  }
  heal(record, schema)
  if (before && validator && !validator.Check(record)) {
    const fields = record as Record<string, unknown>
    for (const key of Object.keys(fields)) delete fields[key]
    Object.assign(fields, before)
  }
  return record
}

/** A record's transport spellings repaired against its schema, without touching `args`. */
export function repairRecord(args: unknown, schema: Record<string, unknown>): unknown {
  if (!args || typeof args !== 'object' || Array.isArray(args)) return args
  return healNullSpellings(structuredClone(parseStringifiedContainers(args, schema)), schema)
}

// ─── one submission, decided ───

/** What one submission came to. `spent` says the delivery attempts are gone and the Agent's run ends here. */
export type Delivery =
  | { status: 'already' }
  | { status: 'rejected'; attempts: number; spent: boolean; reason: string; problems: string[] }
  | { status: 'accepted'; record: unknown }

const SCHEMA_REASON = 'submission does not satisfy the schema'

/** Decide one `submit` call against the record's schema, on `state` (the record once delivered, the attempts spent). */
export function deliver(schema: Record<string, unknown>, state: RecordState, args: unknown, max = DELIVERY_ATTEMPTS): Delivery {
  if (state.record != null) return { status: 'already' }
  const reject = (problems: string[], reason = SCHEMA_REASON): Delivery => {
    state.attempts += 1
    return { status: 'rejected', attempts: state.attempts, spent: state.attempts >= max, reason, problems }
  }
  // Arguments that are not JSON (carried as their text): the model sends the record again, whole.
  // A record whose schema has a field of that name keeps it as its own.
  const carried = args && typeof args === 'object' && !Array.isArray(args) && Object.keys(args).length === 1 && typeof (args as Record<string, unknown>)[RAW] === 'string' && !Object.hasOwn(propertiesOf(schema, schema), RAW)
  const unparsed = carried ? String((args as Record<string, unknown>)[RAW]) : undefined
  if (unparsed !== undefined) {
    let why = 'they do not parse'
    try {
      JSON.parse(unparsed)
    } catch (error) {
      why = error instanceof Error ? error.message : String(error)
    }
    return reject([`the arguments are not JSON (${why}); they end: ${JSON.stringify(unparsed.slice(-80))}. Send the whole record again as JSON, every field with its value`], 'the submission is not JSON')
  }
  const validator = validatorOf(schema)
  const candidate = repairRecord(args, schema)
  // A "null" the repair could not heal sits where the record's other fields rule null out: the model writes the value.
  const unhealed = (candidate && typeof candidate === 'object' && !Array.isArray(candidate) ? nullSpellings(candidate, schema) : []).map(
    (path) => `${path}: violates "this field cannot be null in this record: the schema admits null for the field alone, but the record's other fields rule it out" — write the real value`,
  )
  if (unhealed.length) return reject(unhealed, 'the record violates host-owned contracts')
  if (!validator || !validator.Check(candidate))
    return reject(validator ? [...validator.Errors(candidate)].slice(0, VIOLATIONS_SHOWN).map((error) => `${error.instancePath || error.path || '/'}: ${error.message}`) : ['the record schema does not compile'])
  state.record = candidate
  state.attempts += 1
  return { status: 'accepted', record: candidate }
}

/** The `submit` tool's answer to the model for one delivery. */
export function deliveryText(delivery: Delivery, maxAttempts = DELIVERY_ATTEMPTS): string {
  const spentLine = 'The delivery attempts are spent; the run stops here.'
  switch (delivery.status) {
    case 'already':
      return 'Already submitted; the first valid record is authoritative.'
    case 'accepted':
      return 'Submitted. You are DONE; end your turn.'
    case 'rejected':
      return `REJECTED (${delivery.attempts}/${maxAttempts}) — ${delivery.reason}: ${delivery.problems.join('; ')}.${delivery.spent ? ` ${spentLine}` : ' Fix exactly those and resubmit.'}`
  }
}

/** Whether a delivery ends the Agent's run: a record was delivered, or the attempts are spent. */
export const deliveryTerminates = (delivery: Delivery): boolean => delivery.status === 'already' || delivery.status === 'accepted' || (delivery.status === 'rejected' && delivery.spent)

/** The delivery contract the Agent's task ends with: the authoritative schema. The model sees the exact schema only here. */
export function submitFooter(record: { label: string; schema: Record<string, unknown> }): string {
  return [
    `When you are done, call the \`${SUBMIT_TOOL}\` tool ONCE with ${record.label} as its arguments. The arguments are validated against the required schema; if validation fails you get the problems back and may fix and resubmit.`,
    `Required JSON Schema (authoritative): ${JSON.stringify(record.schema)}`,
    `Only a successful \`${SUBMIT_TOOL}\` call counts as delivering. Do not answer in plain text.`,
  ].join('\n')
}

/** What an Agent that stopped without a record is told, when its delivery has an attempt left for it. */
export const nudgeText = (label: string): string => `You stopped without submitting. Call ${SUBMIT_TOOL} with ${label}, complete.`

/**
 * The `submit` tool as the model is shown it: what it delivers, and the record's schema whole as its parameters.
 * Changed from AgentRun, which shows only the top-level fields with their plain types: on Artifacts' model, through
 * some of OpenRouter's providers, those parameters give arguments that are not the record (Cloudflare ended them
 * at `"score":` with no value, DeepInfra sent `"score": ""` for an integer), and the whole schema gives the record.
 * The tool runs every call whatever its arguments (no validation by the AI SDK): `deliver` decides it.
 */
export function submitDefinition(record: { schema: Record<string, unknown>; label: string }): { description: string; parameters: Record<string, unknown> } {
  return {
    description: `Deliver ${record.label}. Submit it inline as the tool arguments. It ends the run. These parameters are the output schema: submit validates the record against it and returns the violations to fix, up to ${VIOLATIONS_SHOWN} per call.`,
    parameters: record.schema,
  }
}
