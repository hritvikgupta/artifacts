/**
 * What an Agent knows of its own earlier runs, and nothing of another Agent's:
 * - its memory (server/src/workflows/memory.ts): its own (this workflow's block), each run's final result kept once,
 *   the newest 5 read back oldest first, the run going on left out;
 * - its prompt (agent/prompt.ts): "This run so far" (the event and the earlier steps' answers), then "Your earlier runs";
 * - past_runs (agent/history.ts): the list of its own earlier runs, one run's log a page at a time, and where a text
 *   occurs in them; never another block's, another workflow's, or the run going on.
 * On a database of its own (a scratch folder), not the app's.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, describe, test } from 'node:test'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-history-'))
process.env.ARTIFACTS_DATA_DIR = dir
const { db } = await import('../../../server/src/db.ts')
const { adoptConversationMemories, lastResults, memoryKeyOf, rememberResult, RUNS_REMEMBERED } = await import('../../../server/src/workflows/memory.ts')
const { earlierRunsText, taskMessage } = await import('../../../server/src/workflows/agent/prompt.ts')
const { AgentSteps } = await import('../../../server/src/workflows/agent/steps.ts')
const { pastRunsTool } = await import('../../../server/src/workflows/agent/history.ts')
db.pragma('foreign_keys = OFF')
// The runs' table as runs.ts makes it (its columns past_runs reads).
db.exec("CREATE TABLE IF NOT EXISTS workflow_runs (id TEXT PRIMARY KEY, item_id TEXT NOT NULL, status TEXT NOT NULL, started_by TEXT NOT NULL, only_block TEXT, input TEXT NOT NULL DEFAULT '{}', blocks TEXT NOT NULL DEFAULT '{}', error TEXT, started_at INTEGER NOT NULL, ended_at INTEGER)")
after(() => fs.rmSync(dir, { recursive: true, force: true }))

describe("an Agent's memory", () => {
  const mine = memoryKeyOf('wf_1', 'agent_a')
  const other = memoryKeyOf('wf_1', 'agent_b')

  test('its own: another Agent of the same workflow, or the same block id in another workflow, has another', () => {
    assert.equal(mine, 'agent:wf_1:agent_a')
    assert.notEqual(memoryKeyOf('wf_2', 'agent_a'), mine)
    rememberResult('sp_1', mine, 'run_1', 'agent_a', 'mine 1')
    rememberResult('sp_1', other, 'run_1', 'agent_b', 'theirs 1')
    assert.deepEqual(lastResults('sp_1', mine).map((r) => r.result), ['mine 1'])
    assert.deepEqual(lastResults('sp_1', other).map((r) => r.result), ['theirs 1'])
  })

  test('the newest 5 results, oldest first, with their run; the run going on is left out; a run keeps one', () => {
    for (let i = 2; i <= 7; i++) rememberResult('sp_1', mine, `run_${i}`, 'agent_a', `mine ${i}`)
    // A retried or resumed block in the same run keeps its result once.
    rememberResult('sp_1', mine, 'run_7', 'agent_a', 'mine 7, again')
    assert.equal(RUNS_REMEMBERED, 5)
    const last = lastResults('sp_1', mine)
    assert.deepEqual(last.map((r) => [r.runId, r.result]), [3, 4, 5, 6, 7].map((i) => [`run_${i}`, `mine ${i}`]))
    assert.ok(last.every((r) => typeof r.at === 'number'))
    assert.deepEqual(lastResults('sp_1', mine, undefined, 'run_7').map((r) => r.result), ['mine 2', 'mine 3', 'mine 4', 'mine 5', 'mine 6'])
  })

  test("what was kept under a Conversation ID moves to the Agent that named it; an id two Agents named, to each", () => {
    const agent = (conversationId: string) => ({ type: 'agent', subBlocks: { conversationId: { id: 'conversationId', type: 'short-input', value: conversationId } } })
    const wf = (id: string, blocks: Record<string, unknown>) =>
      db.prepare("INSERT INTO items (id, space_id, type, title, position, data, created_by, created_at, updated_at) VALUES (?, 'sp_c', 'workflow', ?, 0, ?, 'u_1', 0, 0)").run(id, id, JSON.stringify({ blocks }))
    wf('wf_c1', { writer: agent('gaps'), other: agent('') })
    wf('wf_c2', { a: agent('shared') })
    wf('wf_c3', { b: agent('shared') })
    rememberResult('sp_c', 'gaps', 'run_1', 'writer', 'Jupiter has 95 moons.')
    rememberResult('sp_c', 'shared', 'run_2', 'a', 'Shared answer.')
    adoptConversationMemories()
    assert.deepEqual(lastResults('sp_c', memoryKeyOf('wf_c1', 'writer')).map((r) => r.result), ['Jupiter has 95 moons.'])
    assert.deepEqual(lastResults('sp_c', memoryKeyOf('wf_c1', 'other')), [])
    assert.deepEqual(lastResults('sp_c', memoryKeyOf('wf_c2', 'a')).map((r) => r.result), ['Shared answer.'])
    assert.deepEqual(lastResults('sp_c', memoryKeyOf('wf_c3', 'b')).map((r) => r.result), ['Shared answer.'])
    // Once: the ids' memories are gone, and a second pass changes nothing.
    assert.deepEqual(lastResults('sp_c', 'gaps'), [])
    adoptConversationMemories()
    assert.equal(lastResults('sp_c', memoryKeyOf('wf_c1', 'writer')).length, 1)
  })

  test('a result past 100KB is kept cut, saying where the whole is', () => {
    rememberResult('sp_1', memoryKeyOf('wf_1', 'big'), 'run_1', 'big', 'x'.repeat(200 * 1024))
    const [r] = lastResults('sp_1', memoryKeyOf('wf_1', 'big'))
    assert.ok(Buffer.byteLength(r.result) <= 100 * 1024)
    assert.match(r.result, /read it with past_runs/)
  })
})

describe("the Agent's prompt", () => {
  test('Task, This run so far, Your earlier runs, then its artifacts, apps and answer', () => {
    const earlier = earlierRunsText([{ runId: 'run_3', at: Date.UTC(2026, 10, 1, 9), result: 'Added 2 leads.' }])
    assert.equal(earlier, '## 2026-11-01T09:00:00.000Z (run run_3)\nAdded 2 leads.')
    assert.equal(earlierRunsText([]), 'None: this is the first run of this step.')
    const text = taskMessage({ task: 'Add the leads.', input: '## Start (start_trigger)\n{}', earlier, space: 'Sales', artifacts: [], apps: [], record: null })
    const heads = text.split('\n').filter((l) => l.startsWith('# '))
    assert.deepEqual(heads, ['# Task', '# This run so far', '# Your earlier runs', '# Your artifacts (in the space "Sales")', '# Your apps', '# Your answer'])
    assert.ok(text.indexOf('Added 2 leads.') > text.indexOf('# Your earlier runs'))
  })
})

describe('past_runs', () => {
  const run = (id: string, item: string, at: number, blocks: Record<string, unknown>, status = 'done') =>
    db.prepare('INSERT INTO workflow_runs (id, item_id, status, started_by, blocks, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, item, status, 'test', JSON.stringify(blocks), at, at + 1000)
  const log = (runId: string, blockId: string, task: string, answer: string) => {
    const s = new AgentSteps(runId, blockId)
    s.newTry()
    s.begin({ model: 'm1', startedAt: 1, instructions: undefined, messages: [{ role: 'user', content: task }] })
    s.request()
    s.step({ messages: [{ role: 'assistant', content: [{ type: 'text', text: answer }] }], text: answer, toolCalls: 0, usage: undefined })
  }
  // Its own runs (pr_1, pr_2, and pr_now going on), another block's run of the same workflow, the same block in another workflow.
  const LONG = `Lead list: ${'Ana Ruiz, '.repeat(1200)}needle-lead at the end.`
  run('pr_1', 'wf_p', 1000, { ag: { status: 'done' } })
  log('pr_1', 'ag', LONG, 'Added 1201 leads.')
  rememberResult('sp_p', memoryKeyOf('wf_p', 'ag'), 'pr_1', 'ag', 'Added 1201 leads.')
  run('pr_2', 'wf_p', 2000, { ag: { status: 'failed', error: 'The sheet is gone.' } }, 'failed')
  log('pr_2', 'ag', 'Add the leads.', 'Could not.')
  run('pr_3', 'wf_p', 3000, { other: { status: 'done' } })
  log('pr_3', 'other', 'Another step', 'needle-lead elsewhere')
  run('pr_4', 'wf_q', 4000, { ag: { status: 'done' } })
  log('pr_4', 'ag', 'Another workflow', 'needle-lead elsewhere')
  run('pr_now', 'wf_p', 5000, { ag: { status: 'running' } }, 'running')
  log('pr_now', 'ag', 'This run', 'needle-lead now')
  const t = pastRunsTool({ spaceId: 'sp_p', workflowId: 'wf_p', blockId: 'ag', runId: 'pr_now' })
  const call = (input: Record<string, unknown>) => (t.execute as (i: unknown, o: unknown) => Promise<any>)(input, { toolCallId: 'x', messages: [] })

  test('the list: its own earlier runs only, newest first, with how each ended and its result', async () => {
    const list = await call({})
    assert.equal(list.total, 2)
    assert.equal(list.next_offset, null)
    assert.deepEqual(
      list.runs.map((r: any) => [r.run_id, r.status, r.error ?? null, r.result]),
      [
        ['pr_2', 'failed', 'The sheet is gone.', null],
        ['pr_1', 'done', null, 'Added 1201 leads.'],
      ],
    )
  })

  test("one run's log, 8,000 characters a page, the next page from next_offset", async () => {
    const first = await call({ run_id: 'pr_1' })
    assert.equal(first.text.length, 8000)
    assert.equal(first.next_offset, 8000)
    assert.ok(first.total_chars > 8000)
    const rest = await call({ run_id: 'pr_1', offset: first.next_offset })
    assert.equal(rest.next_offset, null)
    assert.equal(first.text + rest.text, new AgentSteps('pr_1', 'ag').transcript())
    assert.match(rest.text, /Added 1201 leads\./)
  })

  test("a text found in its own runs' logs, each place with where to read it from; never in another's", async () => {
    const found = await call({ query: 'NEEDLE-lead' })
    assert.equal(found.searched_runs, 2)
    assert.deepEqual(found.hits.map((h: any) => h.run_id), ['pr_1'])
    const page = await call({ run_id: 'pr_1', offset: found.hits[0].offset })
    assert.match(page.text, /needle-lead at the end/)
  })

  test("another block's run, another workflow's, and the run going on cannot be read", async () => {
    await assert.rejects(call({ run_id: 'pr_3' }), /no earlier run "pr_3" of this step/)
    await assert.rejects(call({ run_id: 'pr_4' }), /no earlier run "pr_4" of this step/)
    await assert.rejects(call({ run_id: 'pr_now' }), /is this run/)
  })
})
