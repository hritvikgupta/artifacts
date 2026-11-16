/**
 * An Agent's run, saved as it goes (server/src/workflows/agent/steps.ts): rebuilt after a restart from its last try and
 * its last start, with the turn a restart cut handed back as it was (its tool calls, how often each was cut, the ones
 * that ended with their results, what the model said before them), the model requests a restart cut counted, and the
 * whole log kept and rendered (transcript). On a database of its own (a scratch folder), not the app's.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, describe, test } from 'node:test'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-steps-'))
process.env.ARTIFACTS_DATA_DIR = dir
const { db } = await import('../../../server/src/db.ts')
const { AgentSteps } = await import('../../../server/src/workflows/agent/steps.ts')
// The rows' run is not made here: this tests the steps alone.
db.pragma('foreign_keys = OFF')
after(() => fs.rmSync(dir, { recursive: true, force: true }))

const usage = { inputTokens: 100, outputTokens: 20, totalTokens: 120 }
const callOf = (id: string, toolName: string, input: unknown) => ({ type: 'tool-call' as const, toolCallId: id, toolName, input })
const resultOf = (id: string, toolName: string, value: string) => ({ type: 'tool-result' as const, toolCallId: id, toolName, output: { type: 'text' as const, value } })
const kinds = (runId: string) => (db.prepare("SELECT kind, data FROM workflow_agent_steps WHERE run_id = ? AND block_id = 'agent1' ORDER BY seq").all(runId) as Array<{ kind: string; data: string }>).map((r) => ({ kind: r.kind, data: JSON.parse(r.data) }))

describe("an Agent's saved run", () => {
  test('nothing saved: nothing to go on from', () => {
    assert.equal(new AgentSteps('run_a', 'agent1').load(), undefined)
  })

  test('a restart that cut a tool round: the done steps are kept, the cut turn comes back open, with what the model said', () => {
    const steps = new AgentSteps('run_b', 'agent1')
    const pdf = new Uint8Array([37, 80, 68, 70])
    steps.newTry()
    steps.begin({ model: 'm1', startedAt: 1000, instructions: [{ role: 'system', content: 'You are a workflow agent.' }], messages: [{ role: 'user', content: [{ type: 'text', text: 'Add the leads.' }, { type: 'file', data: pdf, mediaType: 'application/pdf' }] }] })
    // Step 1: its request, one call that ended, then the step.
    steps.request()
    steps.call({ id: 'c1', name: 'list_records', input: { table: 'Leads' }, startTime: 't1', replay: 'safe' })
    steps.result({ id: 'c1', result: '{"records":[]}', endTime: 't2', duration: 40, summary: '14 characters' })
    steps.step({ messages: [{ role: 'assistant', content: [callOf('c1', 'list_records', { table: 'Leads' })] }, { role: 'tool', content: [resultOf('c1', 'list_records', '{"records":[]}')] }], text: '', toolCalls: 1, usage })
    steps.write('db_1', false)
    // Step 2, cut in its tool round: the model said something, then two calls; the first ended, the second was running.
    const r2 = steps.request()
    steps.partial(r2, { text: 'Adding both now.', reasoning: 'Two people.' })
    steps.call({ id: 'c2', name: 'add_records', input: { rows: [{ Name: 'Ana' }] }, startTime: 't3' })
    steps.call({ id: 'c3', name: 'add_records', input: { rows: [{ Name: 'Ravi' }] }, startTime: 't3' })
    steps.result({ id: 'c2', result: '{"added":1}', endTime: 't4', duration: 60 })
    steps.delivery({ record: null, attempts: 1, ended: false, problems: ['/score: must be integer'] })

    const saved = new AgentSteps('run_b', 'agent1').load()!
    assert.equal(saved.model, 'm1')
    assert.equal(saved.startedAt, 1000)
    assert.deepEqual(saved.instructions, [{ role: 'system', content: 'You are a workflow agent.' }])
    assert.equal(saved.iterations, 1)
    assert.deepEqual(saved.tokens, { input: 100, output: 20, total: 120 })
    assert.equal(saved.toolsTime, 100)
    assert.deepEqual(saved.delivery, { record: null, attempts: 1, ended: false, problems: ['/score: must be integer'] })
    assert.deepEqual(saved.writes, { startedAt: 1000, touched: ['db_1'], made: [] })
    // The file comes back as base64 (the AI SDK reads either).
    const first = saved.messages[0] as { content: Array<{ type: string; data?: unknown }> }
    assert.equal(first.content[1].data, Buffer.from(pdf).toString('base64'))
    // The conversation holds the task and step 1; the cut turn is handed back open, not answered here.
    assert.deepEqual(saved.messages.map((m) => m.role), ['user', 'assistant', 'tool'])
    assert.equal(saved.said, 'Adding both now.')
    assert.deepEqual(
      saved.open.map((c) => ({ id: c.id, cuts: c.cuts, ended: !!c.done })),
      [
        { id: 'c2', cuts: 1, ended: true },
        { id: 'c3', cuts: 1, ended: false },
      ],
    )
    assert.equal(saved.open[0].done!.result, '{"added":1}')
    // Its request was answered (it called tools): no request is counted as cut.
    assert.equal(saved.cutRequests, 0)
    // The block's record of its tool calls: all three.
    assert.deepEqual(saved.calls.map(([id]) => id), ['c1', 'c2', 'c3'])
  })

  test('a call run again after a restart is saved again: its cuts are counted', () => {
    const steps = new AgentSteps('run_g', 'agent1')
    steps.begin({ model: 'm1', startedAt: 5, instructions: undefined, messages: [{ role: 'user', content: 'Look it up.' }] })
    steps.request()
    for (let i = 0; i < 3; i++) {
      steps.call({ id: 'w1', name: 'web_search', input: { q: 'x' }, startTime: `t${i}`, replay: 'safe' })
      steps.resumed()
    }
    const saved = new AgentSteps('run_g', 'agent1').load()!
    assert.deepEqual(saved.open.map((c) => [c.id, c.cuts, c.replay]), [['w1', 3, 'safe']])
  })

  test('a model request the restart cut: counted, and what the model had written of it is not given back', () => {
    const steps = new AgentSteps('run_h', 'agent1')
    steps.begin({ model: 'm1', startedAt: 5, instructions: undefined, messages: [{ role: 'user', content: 'Write it.' }] })
    const r = steps.request()
    steps.partial(r, { text: 'Half an ans', reasoning: '' })
    steps.resumed()
    steps.request()
    steps.resumed()
    const saved = new AgentSteps('run_h', 'agent1').load()!
    assert.equal(saved.cutRequests, 2)
    assert.deepEqual(saved.open, [])
    assert.equal(saved.last, undefined)
    assert.equal(saved.messages.length, 1)
    assert.ok(!JSON.stringify(saved.messages).includes('Half an ans'))
  })

  test('a step saved drops its request\'s partial answer; a partial for an earlier request is not written', () => {
    const steps = new AgentSteps('run_i', 'agent1')
    steps.begin({ model: 'm1', startedAt: 5, instructions: undefined, messages: [{ role: 'user', content: 'Say hi.' }] })
    const r = steps.request()
    steps.partial(r, { text: 'Hi', reasoning: '' })
    assert.deepEqual(kinds('run_i').at(-1), { kind: 'request', data: { partial: { text: 'Hi', reasoning: '' } } })
    steps.step({ messages: [{ role: 'assistant', content: [{ type: 'text', text: 'Hi.' }] }], text: 'Hi.', toolCalls: 0, usage })
    steps.partial(r, { text: 'Hi. late', reasoning: '' })
    assert.deepEqual(kinds('run_i').map((x) => x.kind), ['start', 'request', 'step'])
    assert.deepEqual(kinds('run_i')[1].data, {})
    const saved = new AgentSteps('run_i', 'agent1').load()!
    assert.deepEqual(saved.last, { text: 'Hi.', toolCalls: 0 })
    assert.equal(saved.cutRequests, 0)
  })

  test('a nudge goes into the conversation and leaves the turn to the model', () => {
    const steps = new AgentSteps('run_d', 'agent1')
    steps.begin({ model: 'm1', startedAt: 5, instructions: undefined, messages: [{ role: 'user', content: 'Answer.' }] })
    steps.request()
    steps.step({ messages: [{ role: 'assistant', content: [{ type: 'text', text: 'Done.' }] }], text: 'Done.', toolCalls: 0, usage })
    steps.delivery({ record: null, attempts: 1, ended: false, problems: [] })
    steps.nudge('You stopped without submitting.')
    const saved = new AgentSteps('run_d', 'agent1').load()!
    assert.equal(saved.last, undefined)
    assert.deepEqual(saved.messages.at(-1), { role: 'user', content: 'You stopped without submitting.' })
    assert.equal(saved.delivery!.attempts, 1)
  })

  test('a fallback model goes on from its own start, keeping the items written; a new try starts again; nothing is deleted', () => {
    const steps = new AgentSteps('run_e', 'agent1')
    steps.newTry()
    steps.begin({ model: 'm1', startedAt: 5, instructions: undefined, messages: [{ role: 'user', content: 'Go.' }] })
    steps.write('doc_1', true)
    steps.begin({ model: 'm2', startedAt: 9, instructions: undefined, messages: [{ role: 'user', content: 'Go.' }] })
    const saved = new AgentSteps('run_e', 'agent1').load()!
    assert.equal(saved.model, 'm2')
    assert.deepEqual(saved.writes, { startedAt: 5, touched: ['doc_1'], made: ['doc_1'] })
    // Retry on fail: a new try, which has not started its model yet.
    steps.newTry()
    assert.equal(new AgentSteps('run_e', 'agent1').load(), undefined)
    assert.deepEqual(kinds('run_e').map((x) => x.kind), ['try', 'start', 'write', 'start', 'try'])
  })

  test('restarts in a row: those with nothing saved between them', () => {
    const steps = new AgentSteps('run_j', 'agent1')
    assert.equal(steps.restartsInARow(), 0)
    steps.resumed()
    steps.resumed()
    assert.equal(steps.restartsInARow(), 2)
    steps.begin({ model: 'm1', startedAt: 5, instructions: undefined, messages: [{ role: 'user', content: 'Go.' }] })
    assert.equal(steps.restartsInARow(), 0)
    steps.resumed()
    assert.equal(steps.restartsInARow(), 1)
  })
})

describe("an Agent's log (transcript)", () => {
  test('every try, start, step and restart in order; what a restart cut is shown as cut', () => {
    const steps = new AgentSteps('run_k', 'agent1')
    steps.newTry()
    steps.begin({ model: 'm1', startedAt: 5, instructions: [{ role: 'system', content: 'SYSTEM PROMPT' }], messages: [{ role: 'user', content: [{ type: 'text', text: 'Find the year.' }, { type: 'file', data: new Uint8Array([1]), mediaType: 'application/pdf', filename: 'brief.pdf' }] }] })
    steps.request()
    steps.call({ id: 'w1', name: 'web_search', input: { q: 'eiffel' }, startTime: 't1', replay: 'safe' })
    steps.result({ id: 'w1', result: { results: ['1889'] }, endTime: 't2', duration: 5 })
    steps.step({
      messages: [
        { role: 'assistant', content: [{ type: 'reasoning', text: 'Search first.' }, { type: 'text', text: 'Searching.' }, callOf('w1', 'web_search', { q: 'eiffel' })] },
        { role: 'tool', content: [{ type: 'tool-result', toolCallId: 'w1', toolName: 'web_search', output: { type: 'json', value: { results: ['1889'] } } }] },
      ],
      text: 'Searching.',
      toolCalls: 1,
      usage,
    })
    // Cut in its tool round, then cut while it answered.
    const r = steps.request()
    steps.partial(r, { text: 'Saving it.', reasoning: '' })
    steps.call({ id: 'a1', name: 'add_records', input: { year: 1889 }, startTime: 't3' })
    steps.resumed()
    steps.result({ id: 'a1', error: 'INTERRUPTED TEXT', endTime: 't4', duration: 0 })
    const r2 = steps.request()
    steps.partial(r2, { text: 'The year is 18', reasoning: '' })
    steps.resumed()
    steps.request()
    steps.step({ messages: [{ role: 'assistant', content: [{ type: 'text', text: 'The year is 1889.' }] }], text: 'The year is 1889.', toolCalls: 0, usage })
    const t = new AgentSteps('run_k', 'agent1').transcript()
    const order = ['Started on m1', 'Find the year.', '[file] brief.pdf (application/pdf)', '## Step 1', '[reasoning]\nSearch first.', '[assistant]\nSearching.', '[tool call] web_search (w1) {"q":"eiffel"}', '[tool result] web_search (w1): {"results":["1889"]}', '## Cut by a restart', 'Saving it.', '[tool call] add_records (a1) {"year":1889}', '[no result] add_records (a1)', '## Artifacts restarted', '[tool error] add_records (a1): INTERRUPTED TEXT', '## Cut by a restart', 'as far as it had written', 'The year is 18', '## Artifacts restarted', '## Step 2', 'The year is 1889.']
    let at = 0
    for (const s of order) {
      const i = t.indexOf(s, at)
      assert.ok(i >= at, `"${s}" after position ${at} in:\n${t}`)
      at = i + s.length
    }
    assert.ok(!t.includes('SYSTEM PROMPT'), 'the instructions are not in the log')
  })
})
