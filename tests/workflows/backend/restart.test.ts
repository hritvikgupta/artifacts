/**
 * Runs that Artifacts restarts in the middle of go on (server/src/workflows/runs.ts resumeInterruptedRuns, engine.ts
 * replay, agent/steps.ts): real runs on the local server, which is restarted while each one is going.
 * - The blocks a run had finished are not run again, and the variables they set come back.
 * - A run waiting for a person still waits after the restart, and answering it finishes it.
 * - A child run (a Workflow block's) goes on through its parent's Workflow block, not as a second child run.
 * - A block cut while it ran counts the restart (it is not run again past 5); a block waiting for a person does not.
 * - An Agent goes on from its saved steps: what it did is kept, and nothing it did is done twice; its log is kept
 *   after the run.
 * - A tool call that only reads (web_search), cut while it ran, runs again.
 */
import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { account, removeItem, type Account } from '../lib/env.ts'
import { mcpClient } from '../lib/mcp.ts'
import { agentSteps, childRuns, restartDuring, storedRun, until } from '../lib/server.ts'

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

/** Starts a run and returns its id at once (it keeps going). */
async function start(itemId: string, input?: Record<string, unknown>) {
  const r = await mcp.call('run_workflow', { item_id: itemId, wait_seconds: 1, ...(input ? { workflow_input: input } : {}) })
  return r.run_id as string
}
const ended = (runId: string, seconds = 300) => until(`run ${runId} to end`, () => ['done', 'failed'].includes(storedRun(runId).status) && storedRun(runId), seconds)

describe('a run cut while it waits goes on from where it was', () => {
  let item = ''
  before(async () => {
    const w = await mcp.call('create_workflow', {
      space_id: a.spaceId,
      title: 'Test: restart during a wait',
      variables: [{ operation: 'add', name: 'count', type: 'number', value: 1 }],
      operations: [
        { operation_type: 'edit', block_id: 'start', params: { inputs: { inputFormat: [{ name: 'name', type: 'string' }] }, connections: { source: 'setcount' } } },
        { operation_type: 'add', block_id: 'setcount', params: { type: 'variables', name: 'Set count', inputs: { variables: [{ variableName: 'count', type: 'number', value: '5' }] }, connections: { source: 'pause' } } },
        { operation_type: 'add', block_id: 'pause', params: { type: 'wait', name: 'Pause', inputs: { timeValue: '15', timeUnit: 'seconds' }, connections: { source: 'done' } } },
        {
          operation_type: 'add',
          block_id: 'done',
          params: { type: 'response', name: 'Done', inputs: { dataMode: 'structured', builderData: [{ id: 'a', name: 'count', type: 'number', value: '<variable.count>' }, { id: 'b', name: 'name', type: 'string', value: '<start.name>' }] } },
        },
      ],
    })
    item = w.item_id
    made.push(item)
  })

  test('the finished blocks are not run again, the variable comes back, the wait runs again, and the run ends done', async () => {
    const runId = await start(item, { name: 'Ana' })
    const cut = await until('the wait to start', () => storedRun(runId).blocks.pause?.status === 'running' && storedRun(runId))
    const restartedAt = await restartDuring()
    // The wait it was cut in runs again, counting the restart.
    await until('the wait to count the restart', () => storedRun(runId).blocks.pause?.restarts === 1, 30)
    const run = await ended(runId)
    assert.equal(run.status, 'done', run.error ?? '')
    assert.deepEqual(run.output, { count: 5, name: 'Ana' })
    // Start and Set count are as they were before the restart: not run again.
    for (const id of ['start', 'setcount']) assert.deepEqual(run.blocks[id], cut.blocks[id], id)
    // The wait it was cut in ran again, after the restart, as the same block run (its start kept).
    assert.equal(run.blocks.pause.status, 'done')
    assert.equal(run.blocks.pause.started_at, cut.blocks.pause.started_at)
    assert.ok(run.blocks.pause.ended_at! > restartedAt)
  })
})

describe('a run waiting for a person still waits after a restart', () => {
  let item = ''
  before(async () => {
    const w = await mcp.call('create_workflow', {
      space_id: a.spaceId,
      title: 'Test: restart while a person is asked',
      operations: [
        { operation_type: 'edit', block_id: 'start', params: { connections: { source: 'ask' } } },
        { operation_type: 'add', block_id: 'ask', params: { type: 'human_in_the_loop', name: 'Ask', inputs: { inputFormat: [{ name: 'ok', type: 'boolean' }] }, connections: { source: 'done' } } },
        { operation_type: 'add', block_id: 'done', params: { type: 'response', name: 'Done', inputs: { dataMode: 'structured', builderData: [{ id: 'a', name: 'ok', type: 'boolean', value: '<ask.ok>' }] } } },
      ],
    })
    item = w.item_id
    made.push(item)
  })

  test('it is paused at the same block after the restart, and answering it finishes the run', async () => {
    const runId = await start(item)
    await until('the run to pause', () => storedRun(runId).status === 'paused')
    await restartDuring()
    const asked = await until('the block to ask again', () => storedRun(runId).blocks.ask?.status === 'waiting' && storedRun(runId))
    assert.equal(asked.status, 'paused')
    // It was waiting, not running, when it restarted: the restart is not counted.
    assert.equal(asked.blocks.ask.restarts, undefined)
    await mcp.call('resume_workflow_run', { item_id: item, run_id: runId, block_id: 'ask', values: { ok: true } })
    const run = await ended(runId, 60)
    assert.equal(run.status, 'done', run.error ?? '')
    assert.deepEqual(run.output, { ok: true })
  })
})

describe('a child run cut by a restart goes on through its parent', () => {
  let parent = ''
  before(async () => {
    const child = await mcp.call('create_workflow', {
      space_id: a.spaceId,
      title: 'Test: child (restart)',
      operations: [
        { operation_type: 'edit', block_id: 'start', params: { inputs: { inputFormat: [{ name: 'x', type: 'string' }] }, connections: { source: 'pause' } } },
        { operation_type: 'add', block_id: 'pause', params: { type: 'wait', name: 'Pause', inputs: { timeValue: '15', timeUnit: 'seconds' }, connections: { source: 'done' } } },
        { operation_type: 'add', block_id: 'done', params: { type: 'response', name: 'Done', inputs: { dataMode: 'structured', builderData: [{ id: 'a', name: 'x', type: 'string', value: '<start.x>' }] } } },
      ],
    })
    made.push(child.item_id)
    const p = await mcp.call('create_workflow', {
      space_id: a.spaceId,
      title: 'Test: parent (restart)',
      operations: [
        { operation_type: 'edit', block_id: 'start', params: { connections: { source: 'call' } } },
        { operation_type: 'add', block_id: 'call', params: { type: 'workflow_input', name: 'Call', inputs: { workflowId: child.item_id, inputMapping: { x: 'hi' } }, connections: { source: 'done' } } },
        { operation_type: 'add', block_id: 'done', params: { type: 'response', name: 'Done', inputs: { dataMode: 'structured', builderData: [{ id: 'a', name: 'result', type: 'object', value: '<call.result>' }] } } },
      ],
    })
    parent = p.item_id
    made.push(parent)
  })

  test('the parent goes on with the same child run, which finishes; no second child run is started', async () => {
    const runId = await start(parent)
    const child = await until('the child to wait', () => childRuns(runId).find((c) => c.blocks.pause?.status === 'running'))
    assert.equal(child.parent_block, 'call')
    await restartDuring()
    // The child's wait goes on (through its parent), counting the restart.
    await until('the child to go on', () => childRuns(runId).find((c) => c.id === child.id && c.blocks.pause?.restarts === 1), 30)
    const run = await ended(runId)
    assert.equal(run.status, 'done', run.error ?? '')
    assert.deepEqual(run.output, { result: { x: 'hi' } })
    const children = childRuns(runId)
    assert.equal(children.length, 1, JSON.stringify(children.map((c) => [c.id, c.status])))
    assert.equal(children[0].id, child.id)
    assert.equal(children[0].status, 'done')
  })
})

describe('an Agent cut by a restart goes on from its saved steps', () => {
  let item = ''
  let dbId = ''
  const PEOPLE = ['Ana Ruiz', 'Ravi Shah', 'Mei Lin', 'Omar Haddad']
  before(async () => {
    const d = await mcp.call('create_database', { space_id: a.spaceId, title: 'Leads (restart test)', tables: [{ name: 'Leads', fields: [{ name: 'Name', type: 'text' }] }] })
    dbId = d.item_id
    made.push(dbId)
    const w = await mcp.call('create_workflow', {
      space_id: a.spaceId,
      title: 'Test: restart during an Agent',
      operations: [
        { operation_type: 'edit', block_id: 'start', params: { connections: { source: 'agent' } } },
        {
          operation_type: 'add',
          block_id: 'agent',
          params: {
            type: 'agent',
            name: 'Adder',
            inputs: {
              task: `Add these four people to the Leads table of the "Leads (restart test)" database, one add_records call per person, one call at a time, in this order: ${PEOPLE.join(', ')}. Then answer.`,
              responseFormat: { type: 'object', properties: { count: { type: 'integer', description: 'How many records the Leads table holds when you finish' } }, required: ['count'], additionalProperties: false },
              artifacts: [{ action: 'update', itemId: dbId }],
            },
          },
        },
      ],
    })
    item = w.item_id
    made.push(item)
  })

  test('the steps before the restart are kept, the agent finishes, every person is added once, and its log stays', async () => {
    const runId = await start(item)
    // Cut it once it has added at least two people.
    await until('two add_records calls', () => agentSteps(runId).filter((s) => s.kind === 'call' && s.data.name === 'add_records').length >= 2, 300)
    const restartedAt = await restartDuring()
    const run = await ended(runId, 600)
    assert.equal(run.status, 'done', run.error ?? JSON.stringify(run.blocks.agent))
    // It went on from its saved steps once.
    assert.equal(agentSteps(runId).filter((s) => s.kind === 'resume').length, 1)
    const out = run.blocks.agent.output!
    // Its record of tool calls holds the calls from before the restart.
    const calls: Array<{ name: string; startTime: string; error?: string }> = out.toolCalls.list
    assert.ok(calls.filter((c) => c.name === 'add_records' && Date.parse(c.startTime) < restartedAt).length >= 2, JSON.stringify(calls.map((c) => [c.name, c.startTime, c.error])))
    // Every person once: nothing it did before the restart was done again.
    const records = await mcp.call('list_records', { item_id: dbId, table: 'Leads' })
    const names = (records.records as Array<{ Name: string }>).map((r) => r.Name).sort()
    assert.deepEqual(names, [...PEOPLE].sort())
    assert.equal(out.count, 4)
    // Its log stays after the run ended, the restart in it.
    const { AgentSteps } = await import('../../../server/src/workflows/agent/steps.ts')
    const log = new AgentSteps(runId, 'agent').transcript()
    assert.match(log, /## Artifacts restarted/)
    for (const p of PEOPLE) assert.ok(log.includes(p), p)
  })
})

describe('a tool call a restart cuts while it runs', () => {
  let item = ''
  before(async () => {
    const w = await mcp.call('create_workflow', {
      space_id: a.spaceId,
      title: 'Test: restart during a tool call',
      operations: [
        { operation_type: 'edit', block_id: 'start', params: { connections: { source: 'agent' } } },
        {
          operation_type: 'add',
          block_id: 'agent',
          params: {
            type: 'agent',
            name: 'Looker',
            inputs: {
              task: 'Search the web for the year the Eiffel Tower was completed, then answer.',
              responseFormat: { type: 'object', properties: { year: { type: 'integer' } }, required: ['year'], additionalProperties: false },
            },
          },
        },
      ],
    })
    item = w.item_id
    made.push(item)
  })

  test('runs again (it only reads), with the same call, and the run finishes', async () => {
    const runId = await start(item)
    const running = await until(
      'web_search to be running',
      () => {
        const rows = agentSteps(runId)
        const c = rows.find((r) => r.kind === 'call' && r.data.name === 'web_search')
        return c && !rows.some((r) => r.kind === 'result' && r.data.id === c.data.id) && c
      },
      300,
    )
    await restartDuring()
    const run = await ended(runId, 600)
    assert.equal(run.status, 'done', run.error ?? JSON.stringify(run.blocks.agent))
    // The cut call was saved twice (cut, then run again after the restart), with one result: the second run's.
    const rows = agentSteps(runId).filter((r) => r.data.id === running.data.id)
    assert.deepEqual(rows.map((r) => r.kind), ['call', 'call', 'result'], 'the restart came after web_search had ended; run the test again')
    assert.equal(rows[2].data.error, undefined)
    assert.deepEqual(rows[1].data.input, running.data.input)
    // The block's record has it with its result.
    const calls: Array<{ name: string; arguments: unknown; error?: string; result?: unknown }> = run.blocks.agent.output!.toolCalls.list
    const again = calls.filter((c) => c.name === 'web_search' && JSON.stringify(c.arguments) === JSON.stringify(running.data.input))
    assert.ok(again.length >= 1 && again.every((c) => !c.error), JSON.stringify(again))
    assert.equal(run.blocks.agent.output!.year, 1889)
  })
})
