/**
 * An Agent's Response Format, a JSON Schema, as the fields people edit in the panel, and back.
 *
 * Every schema reads into fields and writes back as the same schema, key for key and in the same order:
 * - a field is text, a number, a whole number, yes / no, a group of fields (an object, any depth) or a list
 *   (of any of these); text and numbers may be limited to choices (enum); any field may also allow null;
 * - whatever else a field states (minimum, format, pattern, a title, a default…) is kept on it as written;
 * - a field the controls cannot describe (anyOf, $ref, a const, a list of several types…) is a field of
 *   its own JSON, edited as such, with the fields around it still shown as fields.
 * What is stored is the JSON Schema the server, the MCP tools and agents read, as before.
 */

export type FieldKind = 'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array' | 'json'
export const FIELD_KINDS: Array<{ id: FieldKind; label: string }> = [
  { id: 'string', label: 'Text' },
  { id: 'number', label: 'Number' },
  { id: 'integer', label: 'Whole number' },
  { id: 'boolean', label: 'Yes / no' },
  { id: 'object', label: 'Group of fields' },
  { id: 'array', label: 'List' },
  { id: 'json', label: 'JSON Schema' },
]

export type SchemaField = {
  /** Its name in its group ('' for a list's entries and for the whole answer). */
  name: string
  kind: FieldKind
  /** undefined when the schema states none. */
  description: string | undefined
  /** Text and numbers: the only values allowed (enum); null for any value. */
  choices: Array<string | number> | null
  /** It may also be null (its type is [kind, "null"]). */
  nullable: boolean
  /** Listed in its group's required. */
  required: boolean
  /** A group: its fields, in order. */
  fields: SchemaField[]
  /** A list: what each entry is. */
  item: SchemaField | null
  /** Every keyword the controls do not edit (minimum, format, additionalProperties…), kept as written. */
  rest: Record<string, unknown>
  /** kind json: the field's schema as written. */
  json: unknown
  /** As written, so an unchanged schema writes back the same: its keys in order, its type, its required list. */
  written: { keys: string[]; type?: unknown; required?: string[] }
}

/** A Response Format: the { name, schema, strict } around the schema when it has one, and the answer's fields. */
export type ResponseShape = { wrap: Record<string, unknown> | null; root: SchemaField }

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
/** The keywords the controls edit; any other is kept as written. */
const OWN = new Set(['type', 'description', 'enum', 'properties', 'required', 'items'])
/** Keywords that change what a field is, beyond what the controls show: such a field is edited as its JSON. */
const SHAPING = new Set(['$ref', '$dynamicRef', 'anyOf', 'oneOf', 'allOf', 'not', 'if', 'then', 'else', 'const', 'prefixItems', 'patternProperties', 'unevaluatedProperties', 'unevaluatedItems', 'contains'])
const KINDS = new Set(['string', 'number', 'integer', 'boolean', 'object', 'array'])

/** A new field: text, required (a new answer's fields are all required, as a strict schema wants). */
export function newField(name = '', kind: FieldKind = 'string'): SchemaField {
  const f: SchemaField = { name, kind: 'string', description: undefined, choices: null, nullable: false, required: true, fields: [], item: null, rest: {}, json: undefined, written: { keys: [] } }
  return withKind(f, kind)
}

/**
 * The field as another kind. Its name, description, required and null stay; what the new kind has its
 * own (a group's fields, a list's entries, choices) starts empty; a group starts closed (no other fields),
 * as a strict schema wants. To JSON Schema, the field's schema so far becomes its JSON; from JSON Schema
 * to the kind that JSON describes, it reads as that kind's controls.
 */
export function withKind(f: SchemaField, kind: FieldKind): SchemaField {
  if (kind === f.kind && f.written.keys.length) return f
  if (kind === 'json') return { ...f, kind, json: f.kind === 'json' ? f.json : writeField(f) }
  // From its JSON to the kind that JSON is: read as fields.
  if (f.kind === 'json') {
    const read = readField(f.name, f.json, f.required)
    if (read.kind === kind) return read
  }
  const choices = (kind === 'string' || kind === 'number' || kind === 'integer') && f.choices && f.choices.every((c) => typeof c === (kind === 'string' ? 'string' : 'number')) ? f.choices : null
  const rest = kind === 'object' ? { additionalProperties: false } : {}
  return { ...f, kind, choices, fields: kind === 'object' ? (f.kind === 'object' ? f.fields : []) : [], item: kind === 'array' ? (f.item ?? newField()) : null, rest: f.kind === kind ? f.rest : rest, json: undefined, written: { keys: [] } }
}

/** One field of a schema; a field the controls cannot describe is kept as its JSON. */
export function readField(name: string, s: unknown, required: boolean): SchemaField {
  const asJson: SchemaField = { ...newField(name), kind: 'json', required, json: s, written: { keys: [] } }
  if (!isObject(s) || Object.keys(s).some((k) => SHAPING.has(k))) return asJson
  let kind: unknown = s.type
  let nullable = false
  if (Array.isArray(s.type)) {
    const others = s.type.filter((t) => t !== 'null')
    if (s.type.length !== 2 || others.length !== 1) return asJson
    kind = others[0]
    nullable = true
  }
  if (typeof kind !== 'string' || !KINDS.has(kind)) return asJson
  if (s.description !== undefined && typeof s.description !== 'string') return asJson
  let choices: Array<string | number> | null = null
  if (s.enum !== undefined) {
    const want = kind === 'string' ? 'string' : kind === 'number' || kind === 'integer' ? 'number' : null
    if (!want || !Array.isArray(s.enum) || !s.enum.length || !s.enum.every((c) => typeof c === want)) return asJson
    choices = [...(s.enum as Array<string | number>)]
  }
  const f: SchemaField = {
    ...newField(name),
    kind: kind as FieldKind,
    description: s.description as string | undefined,
    choices,
    nullable,
    required,
    rest: Object.fromEntries(Object.entries(s).filter(([k]) => !OWN.has(k))),
    written: { keys: Object.keys(s), type: s.type, required: Array.isArray(s.required) ? [...(s.required as string[])] : undefined },
  }
  if (kind === 'object') {
    if (s.items !== undefined || (s.properties !== undefined && !isObject(s.properties))) return asJson
    const props = (s.properties ?? {}) as Record<string, unknown>
    const req = s.required
    if (req !== undefined && (!Array.isArray(req) || !req.every((r) => typeof r === 'string' && Object.hasOwn(props, r)))) return asJson
    f.fields = Object.entries(props).map(([k, v]) => readField(k, v, Array.isArray(req) && req.includes(k)))
  } else if (kind === 'array') {
    if (s.properties !== undefined || s.required !== undefined || !isObject(s.items)) return asJson
    f.item = readField('', s.items, false)
  } else if (s.properties !== undefined || s.required !== undefined || s.items !== undefined) return asJson
  return f
}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))

/** A field's schema: as written when unchanged; a change written in the same places. */
export function writeField(f: SchemaField): unknown {
  if (f.kind === 'json') return f.json
  const out: Record<string, unknown> = {}
  const typeNow = f.nullable ? [f.kind, 'null'] : f.kind
  const writtenType = f.written.type
  out.type = Array.isArray(writtenType) && Array.isArray(typeNow) && sameSet(writtenType as string[], typeNow) ? writtenType : typeNow
  if (f.description !== undefined) out.description = f.description
  if (f.choices) out.enum = f.choices
  if (f.kind === 'object') {
    const named = f.fields.filter((x) => x.name)
    if (named.length || f.written.keys.includes('properties') || !f.written.keys.length) out.properties = Object.fromEntries(named.map((x) => [x.name, writeField(x)]))
    const required = named.filter((x) => x.required).map((x) => x.name)
    const before = f.written.required
    if (required.length || before || !f.written.keys.length) out.required = before && sameSet(before, required) ? before : required
  }
  if (f.kind === 'array' && f.item) out.items = writeField(f.item)
  Object.assign(out, f.rest)
  // The keys in the order they were written; new ones after them.
  const order = [...f.written.keys.filter((k) => Object.hasOwn(out, k)), ...Object.keys(out).filter((k) => !f.written.keys.includes(k))]
  return Object.fromEntries(order.map((k) => [k, out[k]]))
}

/**
 * The fields of a stored Response Format (JSON; text from a workflow saved before is read as JSON). None (null,
 * empty) is no format (an answer in text): an answer with no fields. null when text is not JSON at all. A schema whose top is not a group of fields reads as
 * a root of kind json (the server reads an answer's fields from the top level only).
 */
export function readResponseFormat(v: unknown): ResponseShape | null {
  let o: unknown = v
  if (typeof v === 'string') {
    if (!v.trim()) return { wrap: null, root: newField('', 'object') }
    try {
      o = JSON.parse(v)
    } catch {
      return null
    }
  }
  if (o === undefined || o === null || o === '') return { wrap: null, root: newField('', 'object') }
  if (!isObject(o)) return { wrap: null, root: readField('', o, true) }
  const wrapped = isObject(o.schema)
  return { wrap: wrapped ? o : null, root: readField('', wrapped ? o.schema : o, true) }
}

/** The Response Format to store, as JSON: the schema (in its { name, schema, strict } when it had one); null for an answer with no fields. */
export function writeResponseFormat({ wrap, root }: ResponseShape): unknown {
  if (root.kind === 'object' && !root.fields.some((x) => x.name)) return null
  const schema = writeField(root)
  return wrap ? { ...wrap, schema } : schema
}

/** The answer's field names, for the canvas card ("name, company, …"). */
export const responseFieldNames = (shape: ResponseShape | null) => (shape?.root.kind === 'object' ? shape.root.fields.map((f) => f.name).filter(Boolean) : [])

/** A field's other keywords in words, for the panel ("minimum 1 · format email"). */
export function restInWords(rest: Record<string, unknown>): string {
  return Object.entries(rest)
    .filter(([k]) => k !== 'additionalProperties')
    .map(([k, v]) => `${k} ${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join(' · ')
}
