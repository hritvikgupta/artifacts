/**
 * An Agent going on after a restart (server/src/workflows/agent/loop.ts, pi-durable's rules), and its streamed answer
 * saved as it comes. On the AI SDK's mock model, wrapped by the workflows' retry, and a database of its own.
 * - The turn a restart cut: a call that had ended keeps its result; one cut while it ran runs again when its tool only
 *   reads (replay-safe), else it is answered as cut (INTERRUPTED) and not run; one cut 5 times is not run again. The
 *   model reads them as that turn, with what it had said before them.
 * - A model request a restart cut is a failed attempt: it is asked again after the wait, without what it had written
 *   of it; past the 8 retries the agent fails.
 * - While the model answers, what it has written is saved under its request; once the step is saved it is dropped.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { after, describe, test } from 'node:test'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-resume-'))
process.env.ARTIFACTS_DATA_DIR = dir
const { db } = await import('../../../server/src/db.ts')
const { AgentSteps, INTERRUPTED } = await import('../../../server/src/workflows/agent/steps.ts')
const { AgentLoop } = await import('../../../server/src/workflows/agent/loop.ts')
const { withRetry } = await import('../../../server/src/workflows/model/retry.ts')
db.pragma('foreign_keys = OFF')
after(() => fs.rmSync(dir, { recursive: true, force: true }))

// The AI SDK as the server has it.
const fromServer = createRequire(new URL('../../../server/package.json', import.meta.url))
const ai = (await import(fromServer.resolve('ai'))) as typeof import('ai')
const { MockLanguageModelV4 } = (await import(fromServer.resolve('ai/test'))) as typeof import('ai/test')
const { dynamicTool, jsonSchema, simulateReadableStream } = ai

const FAST = { maxRetries: 3, baseDelayMs: 5, maxDelayMs: 20 }
const usage = { inputTokens: { total: 3, noCache: 3, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 2, text: 2, reasoning: 0 } }
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms))
async function until<T>(what: string, check: () => T | undefined | false, ms = 5000): Promise<T> {
  const end = Date.now() + ms
  for (;;) {
    const v = check()
    if (v) return v
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`)
    await sleep(20)
  }
}

/** The model streaming `deltas` as one text answer, `delay` ms apart; each request's prompt is kept. */
function answering(deltas: string[], delay = 0) {
  const prompts: unknown[] = []
  const model = new MockLanguageModelV4({
    doStream: async (options) => {
      prompts.push(options.prompt)
      return {
        stream: simulateReadableStream({
          chunkDelayInMs: delay,
          chunks: [
            { type: 'stream-start' as const, warnings: [] },
            { type: 'text-start' as const, id: 't' },
            ...deltas.map((delta) => ({ type: 'text-delta' as const, id: 't', delta })),
            { type: 'text-end' as const, id: 't' },
            { type: 'finish' as const, finishReason: { unified: 'stop' as const, raw: 'stop' }, usage },
          ],
        }),
      }
    },
  })
  return { model, prompts }
}

/** A tool that counts its runs; `safe` marks it replay-safe. */
function tool(answer: string, safe: boolean) {
  const ran: unknown[] = []
  return {
    ran,
    def: {
      usageControl: 'auto' as const,
      ...(safe ? { replay: 'safe' as const } : {}),
      tool: dynamicTool({
        description: answer,
        inputSchema: jsonSchema({ type: 'object' }),
        execute: async (input) => {
          ran.push(input)
          return answer
        },
      }),
    },
  }
}

const TASK = [
  { role: 'system' as const, content: 'You are a workflow agent.' },
  { role: 'user' as const, content: 'Add the leads.' },
]
function loopFor(runId: string, model: InstanceType<typeof MockLanguageModelV4>, tools: Record<string, any>, signal = new AbortController().signal) {
  const steps = new AgentSteps(runId, 'agent1')
  const saved = steps.load()
  const req = { model: 'mock', messages: TASK, tools, steps, signal, label: 'test' }
  return new AgentLoop(req, new Map(), { now: '' }, saved, async (_id, label, carry) => withRetry(model, label, FAST, carry))
}
const rows = (runId: string) => (db.prepare("SELECT kind, data FROM workflow_agent_steps WHERE run_id = ? AND block_id = 'agent1' ORDER BY seq").all(runId) as Array<{ kind: string; data: string }>).map((r) => ({ kind: r.kind, data: JSON.parse(r.data) }))
/** The run a restart cut in its tool round: the model said `said`, then made `calls` (each [id, name, cut times, result?]). */
function cutInTools(runId: string, said: string, calls: Array<[string, string, number, string?, boolean?]>) {
  const steps = new AgentSteps(runId, 'agent1')
  steps.newTry()
  steps.begin({ model: 'mock', startedAt: 1, instructions: [TASK[0]], messages: [TASK[1]] })
  const r = steps.request()
  steps.partial(r, { text: said, reasoning: '' })
  for (const [id, name, cuts, result, safe] of calls) {
    for (let i = 0; i < cuts; i++) steps.call({ id, name, input: { id }, startTime: 't', ...(safe ? { replay: 'safe' as const } : {}) })
    if (result) steps.result({ id, result, endTime: 't', duration: 1 })
  }
  steps.resumed()
}

describe('the turn a restart cut', () => {
  test('ended calls keep their result, a cut read runs again, a cut write is answered as cut; the model reads that turn', async () => {
    cutInTools('run_a', 'Adding both.', [
      ['c1', 'lookup', 1, undefined, true],
      ['c2', 'add', 1],
      ['c3', 'add', 1, 'added Ravi'],
    ])
    const lookup = tool('found Ana', true)
    const add = tool('added', false)
    const { model, prompts } = answering(['All ', 'done.'])
    const result = await loopFor('run_a', model, { lookup: lookup.def, add: add.def }).run()
    assert.equal(result.content, 'All done.')
    // The read ran again, with the same input; the write did not.
    assert.deepEqual(lookup.ran, [{ id: 'c1' }])
    assert.deepEqual(add.ran, [])
    // The model got that turn: what it said, its three calls, and their results.
    const prompt = prompts[0] as Array<{ role: string; content: any }>
    const turn = prompt.slice(-2)
    assert.deepEqual(turn[0].content.map((p: any) => (p.type === 'text' ? p.text : p.toolCallId)), ['Adding both.', 'c1', 'c2', 'c3'])
    assert.deepEqual(
      turn[1].content.map((p: any) => [p.toolCallId, p.output.type, p.output.value]),
      [
        ['c1', 'text', 'found Ana'],
        ['c2', 'error-text', INTERRUPTED],
        ['c3', 'text', 'added Ravi'],
      ],
    )
    // The block's record of its tool calls says so too.
    const calls = Object.fromEntries(result.toolCalls.map((c) => [c.arguments && (c.arguments as { id: string }).id, c]))
    assert.equal(calls.c1.result, 'found Ana')
    assert.equal(calls.c2.error, INTERRUPTED)
    // Saved: the read's second run and its result, the write's answer, and that turn as a step; a later restart goes
    // on after it, in order.
    const after = new AgentSteps('run_a', 'agent1').load()!
    assert.deepEqual(after.open, [])
    assert.deepEqual(after.last, { text: 'All done.', toolCalls: 0 })
    assert.deepEqual(after.messages.map((m) => m.role), ['user', 'assistant', 'tool', 'assistant'])
    assert.equal(rows('run_a').filter((r) => r.kind === 'call' && r.data.id === 'c1').length, 2)
  })

  test('a read cut 5 times in a row is not run again', async () => {
    cutInTools('run_b', '', [['c1', 'lookup', 5, undefined, true]])
    const lookup = tool('found', true)
    const { model, prompts } = answering(['Gave up on it.'])
    await loopFor('run_b', model, { lookup: lookup.def }).run()
    assert.deepEqual(lookup.ran, [])
    const results = (prompts[0] as Array<{ role: string; content: any }>).at(-1)!.content
    assert.equal(results[0].output.value, 'Tool lookup was interrupted 5 times in a row; it is not run again.')
  })

  test('a call saved as replay-safe whose tool no longer is: not run again', async () => {
    cutInTools('run_c', '', [['c1', 'lookup', 1, undefined, true]])
    const lookup = tool('found', false)
    const { model, prompts } = answering(['ok'])
    await loopFor('run_c', model, { lookup: lookup.def }).run()
    assert.deepEqual(lookup.ran, [])
    assert.equal((prompts[0] as Array<{ content: any }>).at(-1)!.content[0].output.value, INTERRUPTED)
  })
})

describe('a model request a restart cut', () => {
  function cutRequests(runId: string, n: number) {
    const steps = new AgentSteps(runId, 'agent1')
    steps.newTry()
    steps.begin({ model: 'mock', startedAt: 1, instructions: [TASK[0]], messages: [TASK[1]] })
    for (let i = 0; i < n; i++) {
      const r = steps.request()
      steps.partial(r, { text: `Half an answer ${i}`, reasoning: '' })
      steps.resumed()
    }
  }

  test('is a failed attempt: asked again after its wait (2s for the first), without what it had written', async () => {
    cutRequests('run_d', 1)
    const { model, prompts } = answering(['Whole answer.'])
    const at = Date.now()
    const result = await loopFor('run_d', model, {}).run()
    assert.ok(Date.now() - at >= 1900, `waited ${Date.now() - at}ms`)
    assert.equal(result.content, 'Whole answer.')
    assert.equal(prompts.length, 1)
    assert.ok(!JSON.stringify(prompts[0]).includes('Half an answer'))
  })

  test('past the 8 retries the agent fails, and no request is sent', async () => {
    cutRequests('run_e', 9)
    const { model, prompts } = answering(['never'])
    await assert.rejects(loopFor('run_e', model, {}).run(), /9 times in a row: its 8 retries are spent/)
    assert.equal(prompts.length, 0)
  })
})

describe('the streamed answer', () => {
  test('is saved under its request while it comes, and dropped once the step is saved', async () => {
    const { model } = answering(['Hello ', 'there, ', 'Ana.'], 150)
    const running = loopFor('run_f', model, {}).run()
    const during = await until('the partial answer', () => rows('run_f').find((r) => r.kind === 'request' && r.data.partial))
    assert.match(during.data.partial.text, /^Hello /)
    assert.ok(!rows('run_f').some((r) => r.kind === 'step'), 'saved before the step ended')
    const result = await running
    assert.equal(result.content, 'Hello there, Ana.')
    assert.deepEqual(rows('run_f').map((r) => r.kind), ['start', 'request', 'step'])
    assert.deepEqual(rows('run_f')[1].data, {})
  })

  test('a stop while it streams leaves what was written in the log, as a request cut, not in what goes back to the model', async () => {
    const { model } = answering(['The year ', 'is ', '1889.'], 200)
    const stop = new AbortController()
    const running = loopFor('run_g', model, {}, stop.signal).run()
    await until('the partial answer', () => rows('run_g').find((r) => r.kind === 'request' && r.data.partial))
    stop.abort(new Error('stopped'))
    await assert.rejects(running)
    const saved = new AgentSteps('run_g', 'agent1').load()!
    assert.equal(saved.cutRequests, 1)
    assert.ok(!JSON.stringify(saved.messages).includes('The year'))
    assert.match(new AgentSteps('run_g', 'agent1').transcript(), /as far as it had written\n\[assistant\]\nThe year/)
  })
})
