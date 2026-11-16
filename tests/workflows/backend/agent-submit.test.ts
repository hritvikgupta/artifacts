/**
 * How an Agent with a Response Format delivers its answer (server/src/workflows/agent/record.ts, ported from AgentRun's
 * record core), with no model: each `submit` call decided against the format's schema.
 * - a record that fits is accepted, once; a second submit is answered "already";
 * - transport spellings are repaired first: a nested object or list sent as text, "5" for an integer, "true" for a
 *   boolean, "null" where the field admits null; a string an enum lists stays itself;
 * - a record that does not fit is rejected with each problem by its path, and every rejection spends one of the
 *   6 attempts; the sixth says the run stops; arguments that are not JSON are a rejection too;
 * - a schema whose top is not an object is refused before the agent runs;
 * - what the model is told: the tool's parameters (the whole schema) and the task's footer.
 */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { DELIVERY_ATTEMPTS, deliver, deliveryText, deliveryTerminates, lintRecordRoot, nudgeText, type RecordState, submitDefinition, submitFooter, unparsedSubmission } from '../../../server/src/workflows/agent/record.ts'

const SCHEMA = {
  type: 'object',
  properties: {
    lead: { type: 'object', properties: { name: { type: 'string' }, city: { type: ['string', 'null'] } }, required: ['name', 'city'], additionalProperties: false },
    kind: { type: 'string', enum: ['Sales', 'Support', 'none'], description: 'What the lead wants' },
    score: { type: 'integer' },
    hot: { type: 'boolean' },
    tags: { type: 'array', items: { type: 'string' } },
  },
  required: ['lead', 'kind', 'score', 'hot', 'tags'],
  additionalProperties: false,
}
const fresh = (): RecordState => ({ record: null, attempts: 0 })

describe('a record that fits', () => {
  test('is accepted as sent, and ends the run; a second submit is "already"', () => {
    const state = fresh()
    const record = { lead: { name: 'Ana', city: 'Lisbon' }, kind: 'Sales', score: 4, hot: true, tags: ['inbound'] }
    const d = deliver(SCHEMA, state, record)
    assert.deepEqual(d, { status: 'accepted', record })
    assert.equal(deliveryText(d), 'Submitted. You are DONE; end your turn.')
    assert.equal(deliveryTerminates(d), true)
    assert.deepEqual(state, { record, attempts: 1 })
    assert.deepEqual(deliver(SCHEMA, state, { ...record, score: 1 }), { status: 'already' })
    assert.deepEqual(state.record, record)
  })
  test('transport spellings are repaired before the check', () => {
    const state = fresh()
    const d = deliver(SCHEMA, state, { lead: '{"name": "Ana", "city": "null"}', kind: 'none', score: '5', hot: 'false', tags: '["a", "b"]' })
    assert.equal(d.status, 'accepted')
    // "none" is one of kind's own values, so it stays; city admits null, so "null" there is null.
    assert.deepEqual(state.record, { lead: { name: 'Ana', city: null }, kind: 'none', score: 5, hot: false, tags: ['a', 'b'] })
  })
})

describe('a record that does not fit', () => {
  test('is rejected with each problem by its path, and the agent is told to fix them', () => {
    const state = fresh()
    const d = deliver(SCHEMA, state, { lead: { name: 'Ana' }, kind: 'Other', score: 4.5, hot: true, tags: [] })
    assert.equal(d.status, 'rejected')
    if (d.status !== 'rejected') return
    assert.equal(d.attempts, 1)
    assert.equal(d.spent, false)
    assert.ok(d.problems.some((p) => p.startsWith('/lead')), d.problems.join('\n'))
    assert.ok(d.problems.some((p) => p.startsWith('/kind')), d.problems.join('\n'))
    assert.ok(d.problems.some((p) => p.startsWith('/score')), d.problems.join('\n'))
    assert.match(deliveryText(d), /^REJECTED \(1\/6\) — submission does not satisfy the schema: .* Fix exactly those and resubmit\.$/)
    assert.equal(deliveryTerminates(d), false)
    assert.equal(state.record, null)
  })
  test('every rejection spends an attempt; the last one says the run stops', () => {
    const state = fresh()
    let last = deliver(SCHEMA, state, {})
    for (let i = 1; i < DELIVERY_ATTEMPTS; i++) last = deliver(SCHEMA, state, {})
    assert.equal(last.status, 'rejected')
    if (last.status !== 'rejected') return
    assert.equal(last.attempts, DELIVERY_ATTEMPTS)
    assert.equal(last.spent, true)
    assert.match(deliveryText(last), /The delivery attempts are spent; the run stops here\.$/)
    assert.equal(deliveryTerminates(last), true)
  })
  test('arguments that are not JSON (carried as their text) are a rejection, counted, that says how they end', () => {
    const state = fresh()
    const d = deliver(SCHEMA, state, unparsedSubmission('{"lead":{"name":"Ana","city":"Pune"},"kind":"Sales","score":'))
    assert.equal(d.status, 'rejected')
    if (d.status !== 'rejected') return
    assert.equal(d.attempts, 1)
    assert.equal(d.reason, 'the submission is not JSON')
    assert.match(d.problems[0], /^the arguments are not JSON \(.+\); they end: ".*\\"score\\":"\. Send the whole record again as JSON/)
    // A schema with a field of that name keeps it as its own: it is then decided as a record.
    const own = { type: 'object', properties: { _raw: { type: 'string' } }, required: ['_raw'] }
    assert.equal(deliver(own, fresh(), { _raw: 'text' }).status, 'accepted')
  })
  test('a "null" where the field does not admit null is not repaired', () => {
    const d = deliver(SCHEMA, fresh(), { lead: { name: 'Ana', city: 'x' }, kind: 'Sales', score: 1, hot: true, tags: ['null'] })
    // tags' items are strings: "null" there is a value.
    assert.equal(d.status, 'accepted')
  })
})

describe('the schema and what the model is told', () => {
  test('a schema whose top is not an object is refused', () => {
    assert.deepEqual(lintRecordRoot(SCHEMA), [])
    assert.deepEqual(lintRecordRoot({ type: 'array', items: { type: 'string' } }), ['the record schema\'s root type must be "object", not "array"'])
    assert.deepEqual(lintRecordRoot('x'), ['the record schema must be a JSON Schema object'])
  })
  test("the tool's parameters are the whole schema; the footer holds it too", () => {
    const shown = submitDefinition({ schema: SCHEMA, label: 'your answer' })
    assert.deepEqual(shown.parameters, SCHEMA)
    assert.match(shown.description, /^Deliver your answer\./)
    const footer = submitFooter({ schema: SCHEMA, label: 'your answer' })
    assert.ok(footer.includes(`Required JSON Schema (authoritative): ${JSON.stringify(SCHEMA)}`))
    assert.ok(footer.startsWith('When you are done, call the `submit` tool ONCE with your answer as its arguments.'))
    assert.equal(nudgeText('your answer'), 'You stopped without submitting. Call submit with your answer, complete.')
  })
})
