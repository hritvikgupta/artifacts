/**
 * An Agent's journal on pi (agent/runtime/BlockRun.ts and Journal.ts over AgentRun's RunStorage, agent/runtime/journal-storage.ts): everything one
 * Agent block does in one workflow run, as pi records it, in folio.db's pi_ tables under `<run id>/<block id>`. With a
 * scripted model and a database of its own (a scratch folder), not the app's.
 * - One journal per Agent block per run: another block's, or the same block's in another run, is another journal.
 * - Its tries: each call of the block is a new try (Retry on fail); a block a restart cut goes on in the try it was on.
 * - What a try wrote (its toolkit's items) is kept with the try, and given back when the block goes on in it.
 * - One attempt per try and model: a fallback model is an attempt of its own; an attempt that delivered its answer is
 *   asked nothing again.
 * - Its report: the tool calls in order, each with its result or error (one pi answered itself among them), the model
 *   steps, the tokens.
 * - Its log (Journal transcript): each attempt under its try and model, in order: the task, what the model thought and said,
 *   each tool call with what came back, the nudge, the answer; never the system prompt.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, describe, test } from 'node:test'
import { fauxAssistantMessage, fauxText, fauxThinking, fauxToolCall } from '@earendil-works/pi-ai/providers/faux'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-journal-'))
process.env.ARTIFACTS_DATA_DIR = dir
const { call, refused, runAgent, say, scriptedModels, submit, testTool, writesOf } = await import('../lib/pi.ts')
const { BlockRun } = await import('../../../server/src/workflows/agent/runtime/BlockRun.ts')
const { Journal } = await import('../../../server/src/workflows/agent/runtime/Journal.ts')
const { AgentModels } = await import('../../../server/src/workflows/agent/runtime/AgentModels.ts')
const { NodeFailure } = await import('../../../server/src/workflows/agent/runtime/node-runner.ts')
const { AnswerFormat } = await import('../../../server/src/workflows/agent/prompt/AnswerFormat.ts')
const { JournalConnection } = await import('../../../server/src/workflows/agent/runtime/JournalConnection.ts')
const models = scriptedModels()
after(() => {
  models.reset()
  fs.rmSync(dir, { recursive: true, force: true })
})

/** The places `parts` are at in `text`, in order: each after the one before. */
function inOrder(text: string, parts: string[]) {
  let at = 0
  for (const part of parts) {
    const i = text.indexOf(part, at)
    assert.ok(i >= at, `"${part}" after position ${at} in:\n${text}`)
    at = i + part.length
  }
}

describe("an Agent's journal", () => {
  test("one per Agent block per run, in the pi tables under '<run id>/<block id>'", async () => {
    models.script([submit({ content: 'a1' }), submit({ content: 'a2' }), submit({ content: 'b1' })])
    await runAgent({ runId: 'run_a', blockId: 'agent1', user: '# Task\nTask of run_a agent1' })
    await runAgent({ runId: 'run_a', blockId: 'agent2', user: '# Task\nTask of run_a agent2' })
    await runAgent({ runId: 'run_b', blockId: 'agent1', user: '# Task\nTask of run_b agent1' })
    assert.equal(Journal.key('run_a', 'agent1'), 'run_a/agent1')
    const keys = (await JournalConnection.shared().all<{ run_id: string }>("SELECT run_id FROM pi_metadata WHERE run_id LIKE 'run_a/%' OR run_id LIKE 'run_b/%' ORDER BY run_id")).map((r) => r.run_id)
    assert.deepEqual(keys, ['run_a/agent1', 'run_a/agent2', 'run_b/agent1'])
    assert.equal(await new Journal('run_a/agent1').exists(), true)
    assert.equal(await new Journal('run_c/agent1').exists(), false)
    // Each journal holds its own Agent's work alone.
    const log = await new Journal('run_a/agent1').transcript()
    assert.ok(log.includes('Task of run_a agent1'))
    assert.ok(!log.includes('Task of run_a agent2') && !log.includes('Task of run_b agent1'))
  })

  test('a new try for each call of the block; one a restart cut goes on in its try, and asks nothing again once answered', async () => {
    const from = models.asked.length
    models.script([submit({ content: 'try 1' }), submit({ content: 'try 2' }), submit({ content: 'try 3' })])
    const first = await runAgent({ runId: 'run_t' })
    const second = await runAgent({ runId: 'run_t' })
    assert.deepEqual([first.tries, second.tries], [1, 2])
    // The engine runs the block again after a restart (resumed): the same try, whose attempt had answered.
    const resumed = await runAgent({ runId: 'run_t', resumed: true })
    assert.equal(resumed.tries, 2)
    assert.deepEqual(resumed.record, { content: 'try 2' })
    assert.equal(models.asked.length - from, 2, 'the answered attempt asked nothing again')
    const third = await runAgent({ runId: 'run_t' })
    assert.deepEqual([third.tries, third.record], [3, { content: 'try 3' }])
    // A block that goes on with nothing in its journal starts its first try.
    models.script([submit({ content: 'x' })])
    assert.equal((await runAgent({ runId: 'run_t0', resumed: true })).tries, 1)
  })

  test('what a try wrote is kept with it and given back when the block goes on in it; a new try starts with nothing', async () => {
    const before = writesOf(1000)
    const add = testTool('add_records', { run: async () => (before.wrote('db_1', true), '{"item_id":"db_1"}') })
    models.script([call('add_records', { rows: [{ Name: 'Ana' }] }), submit({ content: 'added' })])
    await runAgent({ runId: 'run_w', tools: [add.tool], writes: before })
    const after = writesOf()
    const goneOn = await runAgent({ runId: 'run_w', resumed: true, tools: [add.tool], writes: after })
    assert.deepEqual(goneOn.restored, { startedAt: 1000, touched: ['db_1'], made: ['db_1'] })
    assert.deepEqual(after.now(), { startedAt: 1000, touched: ['db_1'], made: ['db_1'] })
    models.script([submit({ content: 'again' })])
    assert.equal((await runAgent({ runId: 'run_w', tools: [add.tool] })).restored, undefined)
    assert.equal(add.ran.length, 1)
  })

  test('a fallback model is an attempt of its own in the same try, and its log is under it', async () => {
    const from = models.asked.length
    models.script([refused(), submit({ content: 'from faux-2' })])
    const run = await BlockRun.open({ key: Journal.key('run_f', 'agent1'), label: 'test run_f', tools: [], writes: writesOf().now })
    const at = { label: 'test run_f', system: 'S', user: '# Task\nFind it.', schema: AnswerFormat.TEXT, instructions: AnswerFormat.words(false), signal: new AbortController().signal }
    try {
      const { tries } = await run.begin(false)
      run.start()
      await assert.rejects(run.run({ ...at, tries, model: await AgentModels.model('faux-1') }), (err) => err instanceof NodeFailure && err.unanswered?.reason === 'model_error')
      const done = await run.run({ ...at, tries, model: await AgentModels.model('faux-2') })
      assert.deepEqual(done.record, { content: 'from faux-2' })
      assert.equal(done.sessionId, 'try-1/faux-2')
    } finally {
      await run.close()
    }
    assert.deepEqual(models.asked.slice(from).map((a) => a.model), ['faux-1', 'faux-2'])
    inOrder(await new Journal('run_f/agent1').transcript(), ['## Try 1 on faux-1', 'Find it.', '[model error]', '## Try 1 on faux-2', 'Find it.', '[tool call] submit'])
  })
})

describe("an Agent's report", () => {
  test('its tool calls in order, each with its result or error, one pi refused among them; its model steps and tokens', async () => {
    const lookup = testTool('lookup', { safe: true, answer: { found: 'Ana Ruiz' } })
    const add = testTool('add_records', { run: async () => Promise.reject(new Error('The sheet is gone.')) })
    models.script([call('lookup', { q: 'Ana' }), call('add_records', { name: 'Ana' }), call('delete_everything', {}), submit({ content: 'Could not add Ana.' })])
    const { report } = await runAgent({ runId: 'run_r', tools: [lookup.tool, add.tool] })
    assert.deepEqual(
      report.calls.map((c) => [c.name, c.arguments, c.result ?? null, c.error ?? null]),
      [
        ['lookup', { q: 'Ana' }, { found: 'Ana Ruiz' }, null],
        ['add_records', { name: 'Ana' }, null, 'The sheet is gone.'],
        ['delete_everything', {}, null, 'Tool delete_everything is not available'],
        ['submit', { content: 'Could not add Ana.' }, 'Submitted. You are DONE; end your turn.', null],
      ],
    )
    assert.ok(report.calls.every((c) => Date.parse(c.endTime) >= Date.parse(c.startTime)))
    assert.equal(report.iterations, 4)
    assert.ok(report.tokens.input > 0 && report.tokens.output > 0, JSON.stringify(report.tokens))
    assert.equal(report.tokens.total, report.tokens.input + report.tokens.output)
  })
})

describe("an Agent's log", () => {
  test('each attempt under its try and model: the task, what it thought and said, each call and its result, the nudge; not the system prompt', async () => {
    const search = testTool('web_search', { safe: true, answer: { results: ['1889'] } })
    models.script([
      fauxAssistantMessage([fauxThinking('Search first.'), fauxText('Searching.'), fauxToolCall('web_search', { q: 'eiffel' }, { id: 'w1' })], { stopReason: 'toolUse' }),
      say('The year is 1889.'),
      submit({ content: 'The Eiffel Tower was completed in 1889.' }),
    ])
    await runAgent({ runId: 'run_k', system: 'SYSTEM PROMPT', user: '# Task\nFind the year.', tools: [search.tool] })
    const log = await new Journal('run_k/agent1').transcript()
    inOrder(log, [
      '## Try 1 on faux-1',
      '[user',
      'Find the year.',
      '[reasoning]\nSearch first.',
      '[assistant',
      'Searching.',
      '[tool call] web_search (w1) {"q":"eiffel"}',
      '[tool result] web_search (w1): {"results":["1889"]}',
      '[assistant',
      'The year is 1889.',
      '[user',
      'You stopped without submitting. Call submit with your answer, complete.',
      '[tool call] submit',
      '{"content":"The Eiffel Tower was completed in 1889."}',
      '[tool result] submit',
      'Submitted. You are DONE; end your turn.',
    ])
    assert.ok(!log.includes('SYSTEM PROMPT'), 'the system prompt is not in the log')
  })
})
