/**
 * How an Agent delivers its answer on pi: by one `submit` call, as AgentRun's node runner takes a node's record
 * (agent/runtime/node-runner.ts, record-tool.ts, record.ts), through the Agent's Harness (agent/runtime/BlockRun.ts), with a
 * scripted model and a database of its own (a scratch folder), not the app's.
 * - With a Response Format, the answer is its fields; without one, its text (AnswerFormat.TEXT, `content`).
 * - A record that fits is the answer, and ends the run: the model is asked nothing after it.
 * - Transport spellings are repaired first: a nested object or list sent as text, "5" for an integer, "false" for a
 *   boolean, "null" where the field admits null; a string an enum lists stays itself.
 * - A record that does not fit goes back with each problem by its path, as one of its 6 delivery attempts; the next
 *   that fits is the answer. With the 6 spent, the Agent fails for good (NodeFailure, final).
 * - An answer in plain text, with no submit, is told to submit (a nudge, one attempt).
 * - A provider that will not answer (its content filter) fails it as model_error, the failure the block tries its next
 *   model on.
 * - A schema whose top is not an object is refused before any request.
 * - What the model is told: `submit` with the answer's fields, and the task's end with the whole schema and the block's
 *   words on its answer.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, describe, test } from 'node:test'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-submit-'))
process.env.ARTIFACTS_DATA_DIR = dir
const { refused, runAgent, say, scriptedModels, submit, submitOffered, taskOf, toolResults } = await import('../lib/pi.ts')
const { NodeFailure } = await import('../../../server/src/workflows/agent/runtime/node-runner.ts')
const { lintRecordRoot } = await import('../../../server/src/workflows/agent/runtime/record.ts')
const { AnswerFormat } = await import('../../../server/src/workflows/agent/prompt/AnswerFormat.ts')
const models = scriptedModels()
after(() => {
  models.reset()
  fs.rmSync(dir, { recursive: true, force: true })
})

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
const RECORD = { lead: { name: 'Ana', city: 'Lisbon' }, kind: 'Sales', score: 4, hot: true, tags: ['inbound'] }
let n = 0
/** A run of its own for each Agent call (one journal each). */
const fresh = () => `run_${++n}`
/** The requests the next call makes. */
const since = (from: number) => models.asked.slice(from)

describe('a record that fits', () => {
  test('is the answer, as sent, and the model is asked nothing after it', async () => {
    const from = models.asked.length
    models.script([submit(RECORD), say('never asked')])
    const { record } = await runAgent({ runId: fresh(), schema: SCHEMA })
    assert.deepEqual(record, RECORD)
    assert.equal(since(from).length, 1)
  })

  test('without a Response Format, the answer is its text', async () => {
    models.script([submit({ content: 'Added 2 leads.' }), say('never asked')])
    const { record } = await runAgent({ runId: fresh() })
    assert.deepEqual(record, { content: 'Added 2 leads.' })
  })

  test('transport spellings are repaired before the check', async () => {
    models.script([submit({ lead: '{"name": "Ana", "city": "null"}', kind: 'none', score: '5', hot: 'false', tags: '["a", "b"]' }), say('never asked')])
    const { record } = await runAgent({ runId: fresh(), schema: SCHEMA })
    // "none" is one of kind's own values, so it stays; city admits null, so "null" there is null.
    assert.deepEqual(record, { lead: { name: 'Ana', city: null }, kind: 'none', score: 5, hot: false, tags: ['a', 'b'] })
  })
})

describe('a record that does not fit', () => {
  test('goes back with each problem by its path; the next that fits is the answer', async () => {
    const from = models.asked.length
    models.script([submit({ lead: { name: 'Ana' }, kind: 'Other', score: 4.5, hot: true, tags: [] }), submit(RECORD), say('never asked')])
    const { record } = await runAgent({ runId: fresh(), schema: SCHEMA })
    assert.deepEqual(record, RECORD)
    const asked = since(from)
    assert.equal(asked.length, 2)
    const [answer] = toolResults(asked[1].messages)
    assert.equal(answer.name, 'submit')
    assert.equal(answer.isError, true)
    assert.match(answer.text, /^REJECTED \(1\/6\) — submission does not satisfy the schema: .* Fix exactly those and resubmit\.$/)
    for (const field of ['/lead', '/kind', '/score']) assert.ok(answer.text.includes(field), `${field} in: ${answer.text}`)
  })

  test('6 that do not fit spend its delivery attempts: it fails for good', async () => {
    const from = models.asked.length
    models.script([...Array.from({ length: 6 }, () => submit({})), say('never asked')])
    await assert.rejects(runAgent({ runId: fresh(), schema: SCHEMA }), (err) => err instanceof NodeFailure && err.final && !err.unanswered && /did not submit \(its delivery attempts are spent\)$/.test(err.message))
    assert.equal(since(from).length, 6)
    assert.match(toolResults(since(from)[5].messages).at(-1)!.text, /^REJECTED \(5\/6\)/)
  })
})

describe('an answer that is not a submit', () => {
  test('in plain text: it is told to submit, and its submit is the answer', async () => {
    const from = models.asked.length
    models.script([say('I added both leads.'), submit({ content: 'I added both leads.' }), say('never asked')])
    const { record } = await runAgent({ runId: fresh() })
    assert.deepEqual(record, { content: 'I added both leads.' })
    const asked = since(from)
    assert.equal(asked.length, 2)
    assert.equal(asked[1].messages.filter((m) => m.role === 'user').at(-1)!.content, 'You stopped without submitting. Call submit with your answer, complete.')
  })

  test("refused by the provider (its content filter): it fails as model_error, and is not asked again", async () => {
    const from = models.asked.length
    models.script([refused(), say('never asked')])
    await assert.rejects(runAgent({ runId: fresh() }), (err) => err instanceof NodeFailure && err.unanswered?.reason === 'model_error')
    assert.equal(since(from).length, 1)
  })
})

describe('the schema and what the model is told', () => {
  test('a schema whose top is not an object is refused before any request', async () => {
    assert.deepEqual(lintRecordRoot(SCHEMA), [])
    assert.deepEqual(lintRecordRoot({ type: 'array', items: { type: 'string' } }), ['the record schema\'s root type must be "object", not "array"'])
    assert.deepEqual(lintRecordRoot('x'), ['the record schema must be a JSON Schema object'])
    const from = models.asked.length
    models.script([say('never asked')])
    await assert.rejects(runAgent({ runId: fresh(), schema: { type: 'array', items: { type: 'string' } } }), (err) => err instanceof NodeFailure && err.final && /cannot deliver a record of its schema/.test(err.message))
    assert.equal(since(from).length, 0)
  })

  test('submit offers the answer\'s fields; the task ends with the whole schema and the words on the answer', async () => {
    const from = models.asked.length
    models.script([submit(RECORD), submit({ content: 'x' })])
    await runAgent({ runId: fresh(), schema: SCHEMA, system: 'SYSTEM TEXT', user: '# Task\nScore the lead.' })
    await runAgent({ runId: fresh(), user: '# Task\nSay hi.' })
    const [withFormat, withText] = since(from)
    const offered = submitOffered(withFormat.messages)!
    assert.match(offered.description, /^Deliver your answer\. Submit it inline as the tool arguments\./)
    assert.deepEqual(Object.keys(offered.parameters.properties), Object.keys(SCHEMA.properties))
    assert.deepEqual(offered.parameters.properties.kind, { type: 'string', description: 'What the lead wants' })
    assert.deepEqual(withFormat.messages.find((m) => m.role === 'system')?.sections, { task: 'SYSTEM TEXT' })
    assert.equal(
      taskOf(withFormat.messages),
      [
        '# Task\nScore the lead.',
        'When you are done, call the `submit` tool ONCE with your answer as its arguments. The arguments are validated against the required schema; if validation fails you get the problems back and may fix and resubmit.',
        `Required JSON Schema (authoritative): ${JSON.stringify(SCHEMA)}`,
        AnswerFormat.words(true),
        'Only a successful `submit` call counts as delivering. Do not answer in plain text.',
      ].join('\n'),
    )
    // Without a Response Format: its text, as `content`.
    assert.deepEqual(Object.keys(submitOffered(withText.messages)!.parameters.properties), ['content'])
    assert.ok(taskOf(withText.messages).includes(`Required JSON Schema (authoritative): ${JSON.stringify(AnswerFormat.TEXT)}\n${AnswerFormat.words(false)}\n`))
  })
})
