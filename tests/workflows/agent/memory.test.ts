/**
 * Real runs of two Agents one after the other (Start → First → Second), twice, on the local server, in the scratch space:
 * - each Agent's memory is its own: after two runs, First's holds its own two results and nothing of Second's, and
 *   Second's its own; neither Agent's task carries its earlier runs;
 * - what an Agent gets of the other steps of its run is their final answers, under "This run so far";
 * - each Agent's log is kept after its run ends (its pi journal, agent/runtime/Journal.ts), for past_runs.
 * Read from what each Agent was given (the task message its journal starts with).
 */
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { account, removeItem, type Account } from '../lib/env.ts'
import { mcpClient } from '../lib/mcp.ts'
import { agentCalls, agentTask } from '../lib/server.ts'
import { lastResults, memoryKeyOf } from '../../../server/src/workflows/memory.ts'

let a: Account
let mcp: ReturnType<typeof mcpClient>
const made: string[] = []
before(async () => {
  a = await account()
  mcp = mcpClient(a)
})
after(() => {
  for (const id of made) removeItem(id)
})

/** The task message an Agent of a run was given: its sections by heading. */
function given(runId: string, blockId: string) {
  const text = agentTask(runId, blockId)
  assert.ok(text, `${blockId} has its task in its journal in ${runId}`)
  const sections: Record<string, string> = {}
  for (const part of text.split(/\n(?=# )/)) {
    const [head, ...body] = part.split('\n')
    sections[head.replace(/^# /, '').replace(/ \(.*$/, '')] = body.join('\n')
  }
  return sections
}

describe("two Agents' memories, across two runs", () => {
  let item = ''
  const runs: string[] = []
  before(async () => {
    const w = await mcp.call('create_workflow', {
      space_id: a.spaceId,
      title: 'Test: Agent memory',
      operations: [
        { operation_type: 'edit', block_id: 'start', params: { inputs: { inputFormat: [{ name: 'n', type: 'string' }] }, connections: { source: 'first' } } },
        { operation_type: 'add', block_id: 'first', params: { type: 'agent', name: 'First', inputs: { task: 'Answer with exactly this text and nothing else: ALPHA-<start.n>' }, connections: { source: 'second' } } },
        { operation_type: 'add', block_id: 'second', params: { type: 'agent', name: 'Second', inputs: { task: 'Answer with exactly this text and nothing else: BETA-<start.n>' } } },
      ],
    })
    item = w.item_id
    made.push(item)
    for (const n of ['one', 'two']) {
      const r = await mcp.runToEnd(item, { workflow_input: { n } })
      assert.equal(r.status, 'done', r.error ?? JSON.stringify(r.blocks))
      runs.push(r.run_id)
    }
  })

  test('the first run: Second gets First\'s answer in this run; no task carries earlier runs', () => {
    const second = given(runs[0], 'second')
    assert.match(second['This run so far'], /ALPHA-one/)
    for (const run of runs) for (const block of ['first', 'second']) assert.equal(given(run, block)['Your earlier runs'], undefined, `${run} ${block}`)
  })

  test('each Agent keeps its own results, and only its own', () => {
    assert.deepEqual(lastResults(a.spaceId, memoryKeyOf(item, 'first')).map((r) => r.result), ['ALPHA-one', 'ALPHA-two'])
    assert.deepEqual(lastResults(a.spaceId, memoryKeyOf(item, 'second')).map((r) => r.result), ['BETA-one', 'BETA-two'])
    const second = given(runs[1], 'second')
    // Of this run, First's final answer, not its work.
    assert.match(second['This run so far'], /ALPHA-two/)
    assert.doesNotMatch(second['This run so far'], /ALPHA-one/)
  })

  test("each Agent's log is kept after its run ended", () => {
    for (const run of runs)
      for (const block of ['first', 'second']) {
        assert.match(agentTask(run, block), /^# Task\n/, `${run} ${block}`)
        const submitted = agentCalls(run, block).filter((c) => c.name === 'submit' && c.result && !c.result.isError)
        assert.equal(submitted.length, 1, `${run} ${block}: ${JSON.stringify(agentCalls(run, block))}`)
        assert.equal(submitted[0].result!.text, 'Submitted. You are DONE; end your turn.')
      }
  })
})
