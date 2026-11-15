/**
 * The panel's Response Format fields (web/src/components/space/workflow/schema-fields.ts): every schema
 * reads into fields and writes back the same, key for key; each edit a person makes writes exactly that
 * change into the stored JSON Schema, and nothing else.
 */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { newField, readResponseFormat, responseFieldNames, type SchemaField, withKind, writeResponseFormat } from '../../../web/src/components/space/workflow/schema-fields.ts'
import { NOT_A_GROUP, SCHEMAS } from '../lib/schemas.ts'

const text = (v: unknown) => JSON.stringify(v, null, 2)
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v))
/** The shape of a stored format, read from its JSON as the panel gets it. */
const shapeOf = (schema: unknown) => {
  const s = readResponseFormat(clone(schema))
  assert.ok(s, 'reads')
  return s
}
/** A field by its path of names ("lead.address.city"; "[]" steps into a list's entries). */
function at(root: SchemaField, path: string): SchemaField {
  let f = root
  for (const part of path.split('.')) {
    if (part === '[]') f = f.item!
    else f = f.fields.find((x) => x.name === part)!
    assert.ok(f, `no field ${path}`)
  }
  return f
}
/** The root with the field at `path` replaced by what `change` makes of it (immutably, as the panel does). */
function edit(root: SchemaField, path: string[], change: (f: SchemaField) => SchemaField): SchemaField {
  if (!path.length) return change(root)
  const [head, ...tail] = path
  if (head === '[]') return { ...root, item: edit(root.item!, tail, change) }
  return { ...root, fields: root.fields.map((x) => (x.name === head ? edit(x, tail, change) : x)) }
}
const written = (s: { wrap: Record<string, unknown> | null; root: SchemaField }, root: SchemaField) => writeResponseFormat({ wrap: s.wrap, root })

describe('every schema reads into fields and writes back the same', () => {
  for (const [name, schema] of Object.entries(SCHEMAS)) {
    test(name, () => {
      const s = shapeOf(schema)
      assert.equal(s.root.kind, 'object', 'its top is shown as fields')
      // Key for key: the same keys, in the same order, with the same values.
      assert.equal(text(writeResponseFormat(s)), text(schema))
    })
  }
  test('stored as JSON: what the panel writes is the schema itself, an object, not its text', () => {
    for (const schema of Object.values(SCHEMAS)) {
      const v = writeResponseFormat(shapeOf(schema))
      assert.equal(typeof v, 'object')
      assert.deepEqual(v, schema)
    }
  })
  test('a format saved as text before (pretty or compact) reads the same and writes the same schema, as JSON', () => {
    for (const schema of Object.values(SCHEMAS)) {
      assert.deepEqual(writeResponseFormat(readResponseFormat(text(schema))!), schema)
      assert.deepEqual(writeResponseFormat(readResponseFormat(JSON.stringify(schema))!), schema)
    }
  })
})

describe('what each field is shown as', () => {
  test("03's choices are text fields with choices, not raw JSON", () => {
    const root = shapeOf(SCHEMAS.choices03).root
    assert.deepEqual(at(root, 'kind').choices, ['money_out', 'money_in', 'failed', 'pending', 'reversed', 'alert', 'not_a_transaction'])
    assert.equal(at(root, 'method').kind, 'string')
    assert.equal(root.fields.filter((f) => f.kind === 'json').length, 0)
  })
  test('nested groups, any depth', () => {
    const root = shapeOf(SCHEMAS.deep).root
    assert.equal(at(root, 'lead.address.geo.zone.code').kind, 'string')
    assert.deepEqual(at(root, 'lead.address.geo.zone.tier').choices, [1, 2, 3])
    assert.equal(at(root, 'lead.address.geo.zone.tier').kind, 'integer')
  })
  test('lists of text, of numbers, of groups, of lists', () => {
    const root = shapeOf(SCHEMAS.lists).root
    assert.deepEqual(at(root, 'tags.[]').choices, ['hot', 'warm', 'cold'])
    assert.equal(at(root, 'contacts.[]').kind, 'object')
    assert.equal(at(root, 'contacts.[].emails.[]').kind, 'string')
    assert.equal(at(root, 'contacts.[].role').nullable, true)
    assert.equal(at(root, 'matrix.[].[]').kind, 'integer')
  })
  test('null allowed, either order; extra keywords kept on their field', () => {
    const root = shapeOf(SCHEMAS.nullsAndExtras).root
    assert.equal(at(root, 'age').nullable, true)
    assert.equal(at(root, 'age').kind, 'integer')
    assert.deepEqual(at(root, 'age').rest, { minimum: 0, maximum: 130 })
    assert.equal(at(root, 'age').required, false)
    assert.equal(at(root, 'phone').required, true)
  })
  test('anyOf, $ref, const, oneOf and a list of two types are fields of their own JSON; the rest are fields', () => {
    const root = shapeOf(SCHEMAS.shaping).root
    assert.deepEqual(root.fields.map((f) => [f.name, f.kind]), [['total', 'json'], ['status', 'json'], ['version', 'json'], ['either', 'json'], ['mixed', 'json'], ['label', 'string']])
  })
  test('the wrapper { name, schema, strict } is kept around the schema', () => {
    const s = shapeOf(SCHEMAS.wrapped)
    assert.equal(s.wrap?.name, 'lead_answer')
    assert.deepEqual(responseFieldNames(s), ['name', 'score'])
  })
  test('a top that is not a group of fields has no fields (the panel shows its JSON); text that is not JSON reads as nothing; empty is an answer with no fields', () => {
    const top = shapeOf(NOT_A_GROUP)
    assert.notEqual(top.root.kind, 'object')
    assert.deepEqual(responseFieldNames(top), [])
    assert.equal(text(writeResponseFormat(top)), text(NOT_A_GROUP))
    assert.equal(readResponseFormat('{ not json'), null)
    for (const none of [null, '']) {
      const empty = readResponseFormat(none)!
      assert.equal(empty.root.kind, 'object')
      assert.equal(writeResponseFormat(empty), null)
    }
  })
})

describe('each edit writes exactly that change', () => {
  test('rename a field four levels down', () => {
    const s = shapeOf(SCHEMAS.deep)
    const root = edit(s.root, ['lead', 'address', 'geo', 'zone', 'code'], (f) => ({ ...f, name: 'region' }))
    const want = clone(SCHEMAS.deep) as any
    const zone = want.properties.lead.properties.address.properties.geo.properties.zone
    zone.properties = { region: zone.properties.code, tier: zone.properties.tier }
    zone.required = ['region', 'tier']
    assert.deepEqual(written(s, root), want)
  })
  test('add a choice, remove a choice, remove every choice', () => {
    const s = shapeOf(SCHEMAS.choices03)
    let root = edit(s.root, ['kind'], (f) => ({ ...f, choices: [...f.choices!, 'refund'] }))
    const want = clone(SCHEMAS.choices03) as any
    want.properties.kind.enum.push('refund')
    assert.deepEqual(written(s, root), want)
    root = edit(root, ['method'], (f) => ({ ...f, choices: f.choices!.filter((c) => c !== 'ATM') }))
    want.properties.method.enum = want.properties.method.enum.filter((c: string) => c !== 'ATM')
    assert.deepEqual(written(s, root), want)
    root = edit(root, ['category'], (f) => ({ ...f, choices: null }))
    delete want.properties.category.enum
    assert.deepEqual(written(s, root), want)
  })
  test('text becomes a group of fields, and gets a field inside', () => {
    const s = shapeOf(SCHEMAS.flat)
    let root = edit(s.root, ['need'], (f) => withKind(f, 'object'))
    root = edit(root, ['need'], (f) => ({ ...f, fields: [newField('seats', 'integer'), newField('by')] }))
    const want = clone(SCHEMAS.flat) as any
    want.properties.need = { type: 'object', properties: { seats: { type: 'integer' }, by: { type: 'string' } }, required: ['seats', 'by'], additionalProperties: false }
    assert.deepEqual(written(s, root), want)
  })
  test("a field added inside a list's entries", () => {
    const s = shapeOf(SCHEMAS.lists)
    const root = edit(s.root, ['contacts', '[]'], (f) => ({ ...f, fields: [...f.fields, { ...newField('since'), description: 'Year' }] }))
    const want = clone(SCHEMAS.lists) as any
    want.properties.contacts.items.properties.since = { type: 'string', description: 'Year' }
    want.properties.contacts.items.required.push('since')
    assert.deepEqual(written(s, root), want)
  })
  test('a list of text becomes a list of groups', () => {
    const s = shapeOf(SCHEMAS.lists)
    let root = edit(s.root, ['scores', '[]'], (f) => withKind(f, 'object'))
    root = edit(root, ['scores', '[]'], (f) => ({ ...f, fields: [newField('value', 'number')] }))
    const want = clone(SCHEMAS.lists) as any
    want.properties.scores.items = { type: 'object', properties: { value: { type: 'number' } }, required: ['value'], additionalProperties: false }
    assert.deepEqual(written(s, root), want)
  })
  test('may be empty: on writes [type, "null"], off writes the type back', () => {
    const s = shapeOf(SCHEMAS.flat)
    let root = edit(s.root, ['company'], (f) => ({ ...f, nullable: true }))
    const want = clone(SCHEMAS.flat) as any
    want.properties.company.type = ['string', 'null']
    assert.deepEqual(written(s, root), want)
    root = edit(root, ['company'], (f) => ({ ...f, nullable: false }))
    assert.deepEqual(written(s, root), SCHEMAS.flat)
    // A field written ["null", "integer"] keeps that order while it stays nullable.
    const n = shapeOf(SCHEMAS.nullsAndExtras)
    assert.deepEqual(written(n, edit(n.root, ['age'], (f) => ({ ...f, description: 'Years' }))).properties.age, { type: ['null', 'integer'], minimum: 0, maximum: 130, description: 'Years' })
  })
  test('required off and on; the order it was written in is kept while the same fields are required', () => {
    const s = shapeOf(SCHEMAS.requiredOrder)
    assert.deepEqual(written(s, edit(s.root, ['b'], (f) => ({ ...f, description: 'B' }))).required, ['c', 'a'])
    assert.deepEqual(written(s, edit(s.root, ['a'], (f) => ({ ...f, required: false }))).required, ['c'])
    assert.deepEqual(written(s, edit(s.root, ['b'], (f) => ({ ...f, required: true }))).required, ['a', 'b', 'c'])
  })
  test('a description added, changed, cleared; extra keywords stay', () => {
    const s = shapeOf(SCHEMAS.nullsAndExtras)
    let root = edit(s.root, ['ratio'], (f) => ({ ...f, description: 'Share' }))
    assert.deepEqual(written(s, root).properties.ratio, { type: 'number', exclusiveMinimum: 0, multipleOf: 0.01, description: 'Share' })
    root = edit(root, ['email'], (f) => ({ ...f, description: undefined }))
    assert.deepEqual(written(s, root).properties.email, { type: 'string', format: 'email', minLength: 3 })
  })
  test('a field of its own JSON: edited as JSON; to Text and back to JSON it is the same', () => {
    const s = shapeOf(SCHEMAS.shaping)
    const root = edit(s.root, ['status'], (f) => ({ ...f, json: { anyOf: [{ type: 'string', enum: ['open', 'closed', 'won'] }, { type: 'null' }] } }))
    assert.deepEqual(written(s, root).properties.status, { anyOf: [{ type: 'string', enum: ['open', 'closed', 'won'] }, { type: 'null' }] })
    // label (text) as JSON and back: unchanged.
    const asJson = edit(s.root, ['label'], (f) => withKind(f, 'json'))
    assert.deepEqual(written(s, asJson), SCHEMAS.shaping)
    const back = edit(asJson, ['label'], (f) => withKind(f, 'string'))
    assert.deepEqual(written(s, back), SCHEMAS.shaping)
  })
  test('a deep group as JSON and back to a group: the same, every level', () => {
    const s = shapeOf(SCHEMAS.deep)
    const there = edit(s.root, ['lead'], (f) => withKind(f, 'json'))
    const back = edit(there, ['lead'], (f) => withKind(f, 'object'))
    assert.deepEqual(written(s, back), SCHEMAS.deep)
  })
  test('the wrapper stays when a field changes', () => {
    const s = shapeOf(SCHEMAS.wrapped)
    const root = edit(s.root, ['score'], (f) => ({ ...f, choices: [1, 2, 3, 4, 5, 6] }))
    const want = clone(SCHEMAS.wrapped) as any
    want.schema.properties.score.enum.push(6)
    assert.deepEqual(written(s, root), want)
  })
  test('remove a field: gone from properties and required', () => {
    const s = shapeOf(SCHEMAS.guideExample)
    const root = { ...s.root, fields: s.root.fields.filter((f) => f.name !== 'score') }
    const want = clone(SCHEMAS.guideExample) as any
    delete want.properties.score
    want.required = ['category', 'summary']
    assert.deepEqual(written(s, root), want)
  })
  test('a new format from nothing: every field required, nothing else allowed', () => {
    const s = readResponseFormat('')!
    const root = { ...s.root, fields: [newField('name'), { ...newField('tier', 'integer'), choices: [1, 2] }, withKind(newField('tags'), 'array')] }
    assert.deepEqual(written(s, root), {
      type: 'object',
      properties: { name: { type: 'string' }, tier: { type: 'integer', enum: [1, 2] }, tags: { type: 'array', items: { type: 'string' } } },
      required: ['name', 'tier', 'tags'],
      additionalProperties: false,
    })
  })
  test('every field removed: the agent answers in text again (stored null)', () => {
    const s = shapeOf(SCHEMAS.flat)
    assert.equal(writeResponseFormat({ wrap: null, root: { ...s.root, fields: [] } }), null)
    const w = shapeOf(SCHEMAS.wrapped)
    assert.equal(writeResponseFormat({ wrap: w.wrap, root: { ...w.root, fields: [] } }), null)
    const fresh = readResponseFormat(null)!
    assert.equal(writeResponseFormat({ wrap: null, root: { ...fresh.root, fields: [] } }), null)
  })
  test('a field with no name yet is not written', () => {
    const s = shapeOf(SCHEMAS.flat)
    assert.deepEqual(written(s, { ...s.root, fields: [...s.root.fields, newField('')] }), SCHEMAS.flat)
  })
})
