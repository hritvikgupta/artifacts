/**
 * Real runs of two Agents one after the other (Start → First → Second), twice, on the local server, in the scratch space:
 * - each Agent's memory is its own: in the second run, First reads its own first result under "Your earlier runs"
 *   and nothing of Second's; Second reads its own;
 * - what an Agent gets of the other steps of its run is their final answers, under "This run so far";
 * - each Agent's log is kept after its run ends (workflow_agent_steps), for past_runs.
 * Read from what each Agent was given (the task message its saved run starts with).
 */
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { account, removeItem, type Account } from '../lib/env.ts'
import { mcpClient } from '../lib/mcp.ts'
import { agentSteps } from '../lib/server.ts'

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
  const start = agentSteps(runId).find((r) => r.block_id === blockId && r.kind === 'start')
  assert.ok(start, `${blockId} saved its start in ${runId}`)
  const user = start.data.messages.find((m: { role: string }) => m.role === 'user')
  const text: string = typeof user.content === 'string' ? user.content : user.content.map((p: { text?: string }) => p.text ?? '').join('')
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

  test('the first run: neither Agent has earlier runs; Second gets First\'s answer in this run', () => {
    const first = given(runs[0], 'first')
    assert.equal(first['Your earlier runs'].trim(), 'None: this is the first run of this step.')
    const second = given(runs[0], 'second')
    assert.match(second['This run so far'], /ALPHA-one/)
    assert.equal(second['Your earlier runs'].trim(), 'None: this is the first run of this step.')
  })

  test('the second run: each Agent reads its own earlier result, and only its own', () => {
    const first = given(runs[1], 'first')
    assert.match(first['Your earlier runs'], new RegExp(`\\(run ${runs[0]}\\)\\nALPHA-one`))
    assert.doesNotMatch(first['Your earlier runs'], /BETA/)
    const second = given(runs[1], 'second')
    assert.match(second['Your earlier runs'], new RegExp(`\\(run ${runs[0]}\\)\\nBETA-one`))
    assert.doesNotMatch(second['Your earlier runs'], /ALPHA/)
    // Of this run, First's final answer, not its work.
    assert.match(second['This run so far'], /ALPHA-two/)
    assert.doesNotMatch(second['This run so far'], /ALPHA-one/)
  })

  test("each Agent's log is kept after its run ended", () => {
    for (const run of runs)
      for (const block of ['first', 'second']) {
        const kinds = agentSteps(run).filter((r) => r.block_id === block).map((r) => r.kind)
        assert.deepEqual([kinds[0], kinds[1]], ['try', 'start'], `${run} ${block}`)
        assert.ok(kinds.includes('step'), `${run} ${block}: ${kinds.join(',')}`)
      }
  })
})
