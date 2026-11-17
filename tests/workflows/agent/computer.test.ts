/**
 * A real run of two Agents sharing their run's computer (Start → Compute → Report back), on the local server, in the
 * scratch space, with the workflow model: Compute writes and runs a Python script in the computer and leaves its output
 * in a file; Report back reads that file and answers with it. After the run, its computer is deleted.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { after, before, describe, test } from 'node:test'
import { account, removeItem, type Account } from '../lib/env.ts'
import { mcpClient } from '../lib/mcp.ts'
import { agentCalls, until } from '../lib/server.ts'
import { ComputerStore } from '../../../server/src/workflows/agent/computer/ComputerStore.ts'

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

describe("two Agents in their run's computer", () => {
  let run: { run_id: string; status: string; error?: string; blocks?: unknown; result?: unknown }
  before(async () => {
    const w = await mcp.call('create_workflow', {
      space_id: a.spaceId,
      title: 'Test: Agent computer',
      operations: [
        { operation_type: 'edit', block_id: 'start', params: { connections: { source: 'compute' } } },
        { operation_type: 'add', block_id: 'compute', params: { type: 'agent', name: 'Compute', inputs: { task: 'In your computer, write a Python script fib.py that prints the first 20 Fibonacci numbers (starting 0, 1), one per line, run it with its output saved to fib.txt, and check the file. Answer with the path of the file.' }, connections: { source: 'report' } } },
        { operation_type: 'add', block_id: 'report', params: { type: 'agent', name: 'Report back', inputs: { task: 'Read fib.txt, which the step before you left in your computer, and answer with the sum of its numbers, as a number only.' } } },
      ],
    })
    made.push(w.item_id)
    run = await mcp.runToEnd(w.item_id, {})
  })

  test('the run finishes; the second Agent answers from the file the first one made', () => {
    assert.equal(run.status, 'done', run.error ?? JSON.stringify(run.blocks))
    // 0 + 1 + 1 + 2 + … + 4181 (the first 20) is 10945.
    assert.match(JSON.stringify(run), /10945/)
    assert.ok(agentCalls(run.run_id, 'compute').some((c) => c.name === 'bash'), 'Compute ran bash')
    assert.ok(agentCalls(run.run_id, 'report').some((c) => c.name === 'read' || c.name === 'bash'), 'Report back read the file')
  })

  test('one computer for the run, deleted at its end', async () => {
    const kept = ComputerStore.get(run.run_id)
    assert.ok(kept, 'the run had a computer')
    // The delete starts as the run ends and takes a moment (Docker removes the container).
    await until('the computer deleted', () => ComputerStore.get(run.run_id)?.status === 'released', 30, 250)
    assert.throws(() => execFileSync('docker', ['inspect', kept!.computerId], { stdio: 'pipe' }))
  })
})
