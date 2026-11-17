/**
 * A run a restart cut goes on (server/src/workflows/engine.ts, `replay`): the blocks it had finished hand on their
 * stored results without running again (a Variables block makes its assignments again), the blocks it was running or
 * waiting at run again, told so (`resumed`), and the run ends as it would have. A block cut while it ran counts the
 * restart, and cut RESTART_LIMIT times in a row it is not run again (an Agent in a row with nothing of its work saved
 * between: its journal's entries; a waiting block is not counted).
 * The engine alone, with a stub handler.
 */
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { type BlockContext, type BlockRunState, execute, RESTART_LIMIT } from '../../../server/src/workflows/engine.ts'
import type { BlockState, EdgeState, WorkflowState } from '../../../shared/workflow-blocks/index.ts'

const block = (id: string, type: string, name: string, values: Record<string, unknown> = {}): BlockState => ({
  id,
  type,
  name,
  position: { x: 0, y: 0 },
  enabled: true,
  subBlocks: Object.fromEntries(Object.entries(values).map(([k, value]) => [k, { id: k, type: 'short-input', value }])) as BlockState['subBlocks'],
})
const edge = (source: string, target: string, sourceHandle = 'source'): EdgeState => ({ id: `${source}-${target}-${sourceHandle}`, source, target, sourceHandle, targetHandle: 'target' })

/** Start → Set count → Pause (a wait) → Done (a response reading the variable and the start's input). */
const flow: WorkflowState = {
  blocks: {
    start: block('start', 'start_trigger', 'Start'),
    setcount: block('setcount', 'variables', 'Set count', { variables: [{ variableName: 'count', type: 'number', value: '5' }] }),
    pause: block('pause', 'wait', 'Pause', { timeValue: '10', timeUnit: 'seconds' }),
    done: block('done', 'response', 'Done', { dataMode: 'json', data: { count: '<variable.count>', name: '<start.name>' } }),
  },
  edges: [edge('start', 'setcount'), edge('setcount', 'pause'), edge('pause', 'done')],
  variables: { v1: { id: 'v1', name: 'count', type: 'number', value: 1 } },
}

/** A stub handler: what each block does, recorded with what it was told. */
function stub() {
  const calls: Array<{ id: string; resumed?: boolean; resolved: Record<string, unknown> }> = []
  const handler = async (b: BlockState, ctx: BlockContext) => {
    calls.push({ id: b.id, resumed: ctx.resumed, resolved: ctx.resolved })
    if (b.type === 'start_trigger') return { name: 'fresh start' }
    if (b.type === 'variables') {
      const v = [...ctx.variables.values()].find((x) => x.name === 'count')!
      ctx.variables.set(v.id, { ...v, value: 5 })
      return { count: 5 }
    }
    if (b.type === 'wait') return { waitDuration: 10, status: 'completed' }
    if (b.type === 'response') return { data: ctx.resolved.data }
    throw new Error(`no stub for ${b.type}`)
  }
  return { calls, handler }
}

const stored = (status: BlockRunState['status'], output: Record<string, unknown> | undefined, at: number, error?: string): BlockRunState => ({ status, started_at: at, ended_at: status === 'running' ? undefined : at + 1, output, ...(error ? { error } : {}) })

describe('a run going on after a restart', () => {
  test('the blocks it had finished are not run again; the variable they set comes back; the cut block runs again, told so', async () => {
    const { calls, handler } = stub()
    const changed: string[] = []
    const replay = { start: stored('done', { name: 'Ana' }, 1000), setcount: stored('done', { count: 5 }, 1010), pause: stored('running', undefined, 1020) }
    const result = await execute(flow, handler, { signal: new AbortController().signal, root: 'start', replay, onBlock: (id) => changed.push(id), waitForPerson: async () => ({}) })
    assert.equal(result.status, 'done', result.error)
    // The Start block is not run again: its stored output (name "Ana") is what the response reads, not "fresh start".
    assert.deepEqual(result.output, { count: 5, name: 'Ana' })
    assert.deepEqual(calls.map((c) => c.id), ['setcount', 'pause', 'done'], 'Set count makes its assignment again; Start does not run')
    assert.equal(calls.find((c) => c.id === 'pause')!.resumed, true)
    assert.equal(calls.find((c) => c.id === 'done')!.resumed, false)
    // Only the blocks that ran after the restart are recorded again.
    assert.deepEqual([...new Set(changed)], ['pause', 'done'])
  })

  test('without the replay the variable would be its starting value: the assignment is what brings it back', async () => {
    const { handler } = stub()
    const noVariables = { ...flow, blocks: { ...flow.blocks, setcount: block('setcount', 'variables', 'Set count', { variables: [] }) } }
    const replay = { start: stored('done', { name: 'Ana' }, 1000), setcount: stored('done', {}, 1010), pause: stored('running', undefined, 1020) }
    const wrapped = async (b: BlockState, ctx: BlockContext) => (b.type === 'variables' ? {} : handler(b, ctx))
    const result = await execute(noVariables, wrapped, { signal: new AbortController().signal, root: 'start', replay, onBlock: () => {}, waitForPerson: async () => ({}) })
    assert.deepEqual(result.output, { count: 1, name: 'Ana' })
  })

  test('a block waiting for a person asks again', async () => {
    const human: WorkflowState = {
      blocks: { start: block('start', 'start_trigger', 'Start'), ask: block('ask', 'human_in_the_loop', 'Ask'), done: block('done', 'response', 'Done', { dataMode: 'json', data: { ok: '<ask.ok>' } }) },
      edges: [edge('start', 'ask'), edge('ask', 'done')],
    }
    const asked: string[] = []
    const handler = async (b: BlockState, ctx: BlockContext) => {
      if (b.type === 'human_in_the_loop') {
        assert.equal(ctx.resumed, true)
        return { ...(await ctx.waitForPerson({ url: 'x' })) }
      }
      if (b.type === 'response') return { data: ctx.resolved.data }
      return {}
    }
    const states: Record<string, string> = {}
    const result = await execute(human, handler, {
      signal: new AbortController().signal,
      root: 'start',
      replay: { start: stored('done', {}, 1000), ask: { status: 'waiting', started_at: 1001, output: { url: 'x' } } },
      onBlock: (id, s) => (states[id] = s.status),
      waitForPerson: async (blockId) => {
        asked.push(blockId)
        assert.equal(states[blockId], 'waiting')
        return { ok: true }
      },
    })
    assert.deepEqual(asked, ['ask'])
    assert.deepEqual(result.output, { ok: true })
  })

  test('a block it had finished with an error takes its error path again', async () => {
    const withError: WorkflowState = {
      blocks: {
        start: block('start', 'start_trigger', 'Start'),
        step: { ...block('step', 'wait', 'Step'), errorEnabled: true },
        fixed: block('fixed', 'response', 'Fixed', { dataMode: 'json', data: { why: '<step.error>' } }),
        fine: block('fine', 'response', 'Fine', { dataMode: 'json', data: { ok: true } }),
      },
      edges: [edge('start', 'step'), edge('step', 'fixed', 'error'), edge('step', 'fine')],
    }
    const { calls, handler } = stub()
    const result = await execute(withError, handler, { signal: new AbortController().signal, root: 'start', replay: { start: stored('done', {}, 1000), step: stored('failed', undefined, 1010, 'it broke') }, onBlock: () => {}, waitForPerson: async () => ({}) })
    assert.equal(result.status, 'done')
    assert.deepEqual(result.output, { why: 'it broke' })
    assert.deepEqual(calls.map((c) => c.id), ['fixed'])
  })

  test('a block cut while it ran counts the restart; cut 5 times in a row it is not run again', async () => {
    assert.equal(RESTART_LIMIT, 5)
    const replay = (restarts: number) => ({ start: stored('done', { name: 'Ana' }, 1000), setcount: stored('done', { count: 5 }, 1010), pause: { ...stored('running', undefined, 1020), ...(restarts ? { restarts } : {}) } })
    // Cut once before: it runs, counted 1 while it runs; cut 3 times before: counted 4.
    for (const [before, now] of [
      [0, 1],
      [3, 4],
    ]) {
      const { calls, handler } = stub()
      const seen: Array<number | undefined> = []
      const result = await execute(flow, handler, { signal: new AbortController().signal, root: 'start', replay: replay(before), onBlock: (id, s) => id === 'pause' && s.status === 'running' && seen.push(s.restarts), waitForPerson: async () => ({}) })
      assert.equal(result.status, 'done', result.error)
      assert.deepEqual(seen, [now])
      assert.ok(calls.some((c) => c.id === 'pause'))
    }
    // Cut 4 times before: this is the fifth; it is not run, and the run fails saying so.
    const { calls, handler } = stub()
    const result = await execute(flow, handler, { signal: new AbortController().signal, root: 'start', replay: replay(4), onBlock: () => {}, waitForPerson: async () => ({}) })
    assert.equal(result.status, 'failed')
    assert.match(result.error ?? '', /"Pause" failed: Artifacts restarted 5 times in a row while this block was running, so it was not run again\./)
    assert.ok(!calls.some((c) => c.id === 'pause'))
  })

  test('a block waiting for a person when the restart came is not counted', async () => {
    const human: WorkflowState = { blocks: { start: block('start', 'start_trigger', 'Start'), ask: block('ask', 'human_in_the_loop', 'Ask') }, edges: [edge('start', 'ask')] }
    const states: BlockRunState[] = []
    const handler = async (b: BlockState, ctx: BlockContext) => (b.type === 'human_in_the_loop' ? { ...(await ctx.waitForPerson({ url: 'x' })) } : {})
    const result = await execute(human, handler, {
      signal: new AbortController().signal,
      root: 'start',
      replay: { start: stored('done', {}, 1000), ask: { status: 'waiting', started_at: 1001, output: { url: 'x' }, restarts: 3 } },
      onBlock: (_id, s) => states.push(s),
      waitForPerson: async () => ({ ok: true }),
    })
    assert.equal(result.status, 'done', result.error ?? '')
    assert.ok(states.every((s) => s.restarts === undefined), JSON.stringify(states))
  })

  describe('an Agent (a block with saved work of its own: its journal)', () => {
    const withAgent: WorkflowState = { blocks: { start: block('start', 'start_trigger', 'Start'), agent: block('agent', 'agent', 'Agent') }, edges: [edge('start', 'agent')] }
    /** The Agent cut while it ran: `restarts` in a row before, at `progress` when it last started; its journal at `now`. */
    const goOn = async (cut: { restarts?: number; progress?: number }, now: number) => {
      const states: BlockRunState[] = []
      const ran: string[] = []
      const result = await execute(withAgent, async (b) => (ran.push(b.id), {}), {
        signal: new AbortController().signal,
        root: 'start',
        replay: { start: stored('done', {}, 1000), agent: { ...stored('running', undefined, 1001), ...cut } },
        progress: async (b) => (b.type === 'agent' ? now : undefined),
        onBlock: (id, s) => id === 'agent' && states.push(s),
        waitForPerson: async () => ({}),
      })
      return { result, ran, running: states.find((s) => s.status === 'running') }
    }

    test('its first start keeps how far its journal had got', async () => {
      const states: BlockRunState[] = []
      await execute(withAgent, async () => ({}), { signal: new AbortController().signal, root: 'start', progress: async (b) => (b.type === 'agent' ? 0 : undefined), onBlock: (id, s) => id === 'agent' && states.push(s), waitForPerson: async () => ({}) })
      assert.deepEqual(
        states.map((s) => [s.status, s.restarts, s.progress]),
        [
          ['running', undefined, 0],
          ['done', undefined, undefined],
        ],
      )
    })

    test('cut with nothing of its work saved since it started (before pi took it on): the restarts count in a row', async () => {
      const { result, ran, running } = await goOn({ restarts: 2, progress: 3 }, 3)
      assert.equal(result.status, 'done', result.error ?? '')
      assert.deepEqual([running?.restarts, running?.progress], [3, 3])
      assert.deepEqual(ran, ['agent'])
    })

    test('cut after its journal took entries since it started: the count starts again', async () => {
      const { result, running } = await goOn({ restarts: 4, progress: 3 }, 9)
      assert.equal(result.status, 'done', result.error ?? '')
      assert.deepEqual([running?.restarts, running?.progress], [1, 9])
    })

    test('cut 5 times in a row with nothing saved between: it is not run again, and the run fails saying so', async () => {
      const { result, ran } = await goOn({ restarts: 4, progress: 3 }, 3)
      assert.equal(result.status, 'failed')
      assert.match(result.error ?? '', /"Agent" failed: Artifacts restarted 5 times in a row while this block was running, with nothing of its work saved between, so it was not run again\./)
      assert.deepEqual(ran, [])
    })
  })
})
