/**
 * What an Agent knows of its own earlier runs, and nothing of another Agent's:
 * - its memory (server/src/workflows/memory.ts): its own (this workflow's block), each run's final result kept once,
 *   the newest 5 read back oldest first, the run going on left out;
 * - its prompt (agent/prompt/): "This run so far" (the event and the earlier steps' answers); its earlier runs are not in it;
 * - past_runs (agent/tools/PastRunsTool.ts): the list of its own earlier runs, one run's log (its pi journal, as
 *   Journal's transcript renders it) a page at a time, and where a text occurs in them; never another block's, another workflow's, or the
 *   run going on.
 * On a database of its own (a scratch folder), not the app's; the Agents' runs on a scripted model (lib/pi.ts).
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
const { RunInput } = await import('../../../server/src/workflows/agent/prompt/RunInput.ts')
const { SystemPrompt } = await import('../../../server/src/workflows/agent/prompt/SystemPrompt.ts')
const { TaskMessage } = await import('../../../server/src/workflows/agent/prompt/TaskMessage.ts')
const { structuredData } = await import('../../../server/src/workflows/blocks.ts')
const { Journal } = await import('../../../server/src/workflows/agent/runtime/Journal.ts')
const { PastRunsTool } = await import('../../../server/src/workflows/agent/tools/PastRunsTool.ts')
const { runAgent, scriptedModels, submit } = await import('../lib/pi.ts')
db.pragma('foreign_keys = OFF')
// The runs' table as runs.ts makes it (its columns past_runs reads).
db.exec("CREATE TABLE IF NOT EXISTS workflow_runs (id TEXT PRIMARY KEY, item_id TEXT NOT NULL, status TEXT NOT NULL, started_by TEXT NOT NULL, only_block TEXT, input TEXT NOT NULL DEFAULT '{}', blocks TEXT NOT NULL DEFAULT '{}', error TEXT, started_at INTEGER NOT NULL, ended_at INTEGER)")
const models = scriptedModels()
after(() => {
  models.reset()
  fs.rmSync(dir, { recursive: true, force: true })
})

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
  test('Task, This run so far, then its artifacts, apps and answer; no earlier runs', () => {
    const text = new TaskMessage({ task: 'Add the leads.', input: '{}', space: 'Sales', artifacts: [], apps: [] }).text()
    const heads = text.split('\n').filter((l) => l.startsWith('# '))
    assert.deepEqual(heads, ['# Task', '# This run so far', '# Your artifacts (in the space "Sales")', '# Your apps', '# Your answer'])
    // What reaches it, as JSON (AgentRun's promptState): with no Inputs, the run's state, each earlier answer under its
    // step's name (the run's own bookkeeping left out, a condition as its branch); with Inputs, only those, typed.
    const parts = [
      { name: 'Start', type: 'start_trigger', output: { email: 'ana@x.example' } },
      { name: 'Read the leads', type: 'agent', output: { leads: [{ n: 1 }], model: 'm', tokens: { input: 5 }, toolCalls: { list: [] } } },
      { name: 'Hot', type: 'condition', output: { selectedTitle: 'if', conditionResult: true } },
    ]
    assert.deepEqual(RunInput.fromRun(parts).given, { Start: { email: 'ana@x.example' }, 'Read the leads': { leads: [{ n: 1 }] }, Hot: { branch: 'if' } })
    assert.equal(RunInput.fromRun(parts).text(), JSON.stringify(RunInput.fromRun(parts).given, null, 2))
    assert.equal(new RunInput({}).text(), 'Nothing reached this step: the run started here.')
    // Inputs rows (as the Response builder's: a name, a type, a value; a whole tag resolved to its value) make the object.
    assert.deepEqual(structuredData([{ id: 'a', name: 'leads', type: 'array', value: [{ n: 1 }] }, { id: 'b', name: 'icp', type: 'string', value: 'Fintechs' }]), { leads: [{ n: 1 }], icp: 'Fintechs' })
    assert.deepEqual(structuredData(undefined), {})
    // Its skills: the ones attached to the step in a section of their own, saying how to load them, when and how to use
    // them; Artifacts' own in the list it may load from. A step with none attached has no such section.
    const builtin = [{ name: 'workflow-step', description: 'How to do a step.' }]
    const system = new SystemPrompt({ guide: 'GUIDE', builtin, attached: [{ name: 'lead', description: 'Score an inbound lead.' }] }).text()
    assert.ok(system.includes('## Skills attached to this step'))
    assert.ok(system.includes('- How to load one: call load_skill with skill_name set to its name, exactly as written below.'))
    assert.ok(system.includes('- When: load every one of them before you start the task, before any other tool call.'))
    assert.ok(system.includes('\n- lead: Score an inbound lead.'))
    const available = system.slice(system.indexOf('<available_skills>'))
    assert.ok(available.includes('<skill name="workflow-step">') && !available.includes('lead'))
    assert.ok(system.indexOf('## Skills attached to this step') < system.indexOf("## Artifacts' guide"))
    assert.ok(!new SystemPrompt({ guide: 'GUIDE', builtin }).text().includes('## Skills attached to this step'))
    // Its files, when it has any, before its answer.
    const withFiles = new TaskMessage({ task: 'Read it.', input: '', space: 'Sales', artifacts: [], apps: [], files: ['## brief.txt (text/plain)\nThe brief.'] }).text()
    assert.deepEqual(withFiles.split('\n').filter((l) => l.startsWith('# ')).slice(-2), ['# Your files', '# Your answer'])
  })
})

describe('past_runs', () => {
  const run = (id: string, item: string, at: number, blocks: Record<string, unknown>, status = 'done') =>
    db.prepare('INSERT INTO workflow_runs (id, item_id, status, started_by, blocks, started_at, ended_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, item, status, 'test', JSON.stringify(blocks), at, at + 1000)
  /** The Agent `blockId` ran in run `runId` on pi, given `task`, and answered `answer`: its journal is its log. */
  const log = async (runId: string, blockId: string, task: string, answer: string) => {
    models.script([submit({ content: answer })])
    await runAgent({ runId, blockId, user: `# Task\n${task}` })
  }
  // Its own runs (pr_1, pr_2, and pr_now going on), another block's run of the same workflow, the same block in another
  // workflow, and a run of this workflow its block did not run in.
  const LONG = `Lead list: ${'Ana Ruiz, '.repeat(1200)}needle-lead at the end.`
  const ready = (async () => {
    run('pr_1', 'wf_p', 1000, { ag: { status: 'done' } })
    await log('pr_1', 'ag', LONG, 'Added 1201 leads.')
    rememberResult('sp_p', memoryKeyOf('wf_p', 'ag'), 'pr_1', 'ag', 'Added 1201 leads.')
    run('pr_2', 'wf_p', 2000, { ag: { status: 'failed', error: 'The sheet is gone.' } }, 'failed')
    await log('pr_2', 'ag', 'Add the leads.', 'Could not.')
    run('pr_3', 'wf_p', 3000, { other: { status: 'done' } })
    await log('pr_3', 'other', 'Another step', 'needle-lead elsewhere')
    run('pr_4', 'wf_q', 4000, { ag: { status: 'done' } })
    await log('pr_4', 'ag', 'Another workflow', 'needle-lead elsewhere')
    run('pr_5', 'wf_p', 4500, { other: { status: 'done' } })
    run('pr_now', 'wf_p', 5000, { ag: { status: 'running' } }, 'running')
    await log('pr_now', 'ag', 'This run', 'needle-lead now')
  })()
  const t = new PastRunsTool({ spaceId: 'sp_p', workflowId: 'wf_p', blockId: 'ag', runId: 'pr_now' })
  const call = async (input: Record<string, unknown>) => {
    await ready
    return (await t.run(input)) as any
  }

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
    assert.equal(first.text + rest.text, await Journal.of('pr_1', 'ag').transcript())
    assert.match(rest.text, /Added 1201 leads\./)
  })

  test("a text found in its own runs' logs, each place with where to read it from; never in another's", async () => {
    const found = await call({ query: 'NEEDLE-lead' })
    assert.equal(found.searched_runs, 2)
    assert.deepEqual(found.hits.map((h: any) => h.run_id), ['pr_1'])
    const page = await call({ run_id: 'pr_1', offset: found.hits[0].offset })
    assert.match(page.text, /needle-lead at the end/)
  })

  test("another block's run, another workflow's, one its block did not run in, and the run going on cannot be read", async () => {
    await assert.rejects(call({ run_id: 'pr_3' }), /no earlier run "pr_3" of this step/)
    await assert.rejects(call({ run_id: 'pr_4' }), /no earlier run "pr_4" of this step/)
    await assert.rejects(call({ run_id: 'pr_5' }), /no earlier run "pr_5" of this step/)
    await assert.rejects(call({ run_id: 'pr_now' }), /is this run/)
  })
})
