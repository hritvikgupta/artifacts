/**
 * A workflow's runs: each one kept with what every block was given, what it returned and how long it
 * took, and the run's result (a Response block's data). A run works as the person who made the
 * workflow (their access in the space, their connected apps), whoever or whatever started it.
 *
 * A run waiting at a Human block is "paused" until a person resumes it from the workflow's page. It
 * waits in this server's memory: if Artifacts restarts meanwhile, the run ends, marked so.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { type Actor, getUser } from '../auth.ts'
import { db, now } from '../db.ts'
import { emitSpace } from '../events.ts'
import { getItem, type Item } from '../spaces.ts'
import { handlerFor, type RunDeps, workflowItemUrl } from './blocks.ts'
import { type BlockOutput, type BlockRunState, execute, NonRetryableError } from './engine.ts'
import { findBlock, upstreamOf, workflowData } from './workflow.ts'
import { appHasEvent, type BlockState, valuesOf, type WorkflowState } from '../../../shared/workflow-blocks/index.ts'
import { picksOf } from './app-pickers.ts'

db.exec(`
CREATE TABLE IF NOT EXISTS workflow_runs (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  started_by TEXT NOT NULL,
  only_block TEXT,
  input TEXT NOT NULL DEFAULT '{}',
  blocks TEXT NOT NULL DEFAULT '{}',
  error TEXT,
  started_at INTEGER NOT NULL,
  ended_at INTEGER
);
CREATE INDEX IF NOT EXISTS workflow_runs_item ON workflow_runs(item_id, started_at DESC);
`)
if (!(db.prepare("SELECT 1 FROM pragma_table_info('workflow_runs') WHERE name = 'output'").get())) db.exec('ALTER TABLE workflow_runs ADD COLUMN output TEXT')
if (!(db.prepare("SELECT 1 FROM pragma_table_info('workflow_runs') WHERE name = 'result_block'").get())) db.exec('ALTER TABLE workflow_runs ADD COLUMN result_block TEXT')
/**
 * Runs that were going (or waiting for a person) when the server last stopped ended with it. Called when
 * the server starts, not when this file loads: another process that loads it (a script, a tool) would
 * otherwise end the runs the server has going.
 */
export function endInterruptedRuns() {
  db.prepare("UPDATE workflow_runs SET status = 'failed', error = 'Artifacts restarted during this run.', ended_at = ? WHERE status IN ('running', 'paused')").run(now())
}

export type Run = {
  id: string
  item_id: string
  status: 'running' | 'paused' | 'done' | 'failed'
  started_by: string
  only_block: string | null
  input: Record<string, unknown>
  blocks: Record<string, BlockRunState>
  output: unknown
  /** The block the result came from: a Response block (its data), or the last block with no edge out to finish. */
  result_block: string | null
  error: string | null
  started_at: number
  ended_at: number | null
}
type Row = Omit<Run, 'input' | 'blocks' | 'output'> & { input: string; blocks: string; output: string | null }
const toRun = (r: Row): Run => {
  const run: Run = { ...r, input: JSON.parse(r.input), blocks: JSON.parse(r.blocks), output: r.output ? JSON.parse(r.output) : null, result_block: r.result_block ?? null }
  return run.result_block || run.status !== 'done' ? run : { ...run, result_block: resultBlockOf(run) }
}

/**
 * The block a run's result came from, for a run kept before that was recorded: by the engine's rule (a
 * Response block that ran ends the run with its data; else the last block with no edge out to finish).
 */
function resultBlockOf(run: Run): string | null {
  const item = getItem(run.item_id)
  if (!item) return null
  const d = workflowData(item)
  const done = Object.entries(run.blocks).filter(([id, s]) => s.status === 'done' && d.blocks[id]).sort(([, a], [, b]) => (a.ended_at ?? 0) - (b.ended_at ?? 0))
  const response = done.find(([id]) => d.blocks[id].type === 'response')
  if (response) return response[0]
  return done.filter(([id]) => !d.edges.some((e) => e.source === id)).at(-1)?.[0] ?? null
}

export const RUN_TIME_LIMIT_MS = 30 * 60_000

export function getRun(id: string): Run | null {
  const row = db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(id) as Row | undefined
  return row ? toRun(row) : null
}
export function listRuns(itemId: string, limit = 20): Run[] {
  return (db.prepare('SELECT * FROM workflow_runs WHERE item_id = ? ORDER BY started_at DESC LIMIT ?').all(itemId, limit) as Row[]).map(toRun)
}

const going = new Map<string, AbortController>()
/** Runs waiting at a Human block: run id → block id → what resumes it. */
const waiting = new Map<string, Map<string, (values: Record<string, unknown>) => void>>()

export function stopRun(id: string) {
  going.get(id)?.abort()
}

/** Resumes a run waiting at a Human block with what the person filled in. */
export function resumeRun(runId: string, blockId: string, values: Record<string, unknown>) {
  const resume = waiting.get(runId)?.get(blockId)
  if (!resume) throw new HTTPException(409, { message: 'This run is not waiting at that block (it may have been resumed, stopped, or Artifacts restarted).' })
  resume(values)
}

/** Who a workflow runs as: the person it was made for (who made it, or who asked an agent to), under the workflow's name. */
function runner(item: Item): Actor {
  const user = getUser(workflowData(item).runsAs ?? item.created_by)
  if (!user) throw new HTTPException(400, { message: 'The person who made this workflow no longer has an account.' })
  return { user, agent: `Workflow “${item.title}”`, agentId: null }
}

/** A trigger block that starts runs on an event: a Webhook Trigger, an RSS Feed, an App block with an event. */
const isEventTrigger = (b: BlockState) => b.enabled !== false && (b.type === 'generic_webhook' || b.type === 'rss' || (b.type === 'app' && appHasEvent(valuesOf(b))))

/**
 * Where a run starts. A delivery names its trigger and brings its event (a webhook's call, a feed's item, an
 * app's event); a schedule and a Workflow block start at the Start block. A run by hand (`manual`: Run, or
 * run_workflow) starts at the trigger it names, or at the Start block when that leads somewhere, or else at
 * the workflow's event trigger; with no event given, that trigger runs "by hand":
 * - an App event: no event comes. The App block hands on nothing and adds nothing; the Agents connected to it
 *   have the app's tools and do what their own task says. With no Agent connected to it, the run is refused;
 * - an RSS Feed: the feed's newest item (blocks.ts);
 * - a Webhook Trigger: the body of its last call, here; never called, the run is refused.
 */
function rootOf(item: Item, d: WorkflowState, opts: { trigger?: string; manual?: boolean; input?: Record<string, unknown>; chain?: string[] }): { root?: BlockState; byHand?: RunDeps['byHand']; input?: Record<string, unknown> } {
  const blocks = Object.values(d.blocks)
  let root: BlockState | undefined
  if (opts.trigger) {
    const named = d.blocks[opts.trigger]
    root = named && named.enabled !== false ? named : undefined
  } else {
    const start = blocks.find((b) => b.type === 'start_trigger' && b.enabled !== false)
    const events = opts.manual && !opts.chain ? blocks.filter(isEventTrigger) : []
    if (start && (events.length === 0 || d.edges.some((e) => e.source === start.id))) root = start
    else if (events.length === 1) root = events[0]
    else if (events.length > 1)
      throw new HTTPException(400, { message: `This workflow starts on ${events.length} events (${events.map((b) => b.name).join(', ')}): run it from one of them, with the run button in that block's panel.` })
  }
  if (!root || !opts.manual || opts.input !== undefined || !isEventTrigger(root)) return { root }
  if (root.type === 'generic_webhook') {
    // Its last call (a run it started; a run by hand reads the same and is not a call).
    const last = listRuns(item.id, 50).find((r) => r.started_by === 'webhook' && isRecord(r.blocks[root.id]?.output))
    if (!last) throw new HTTPException(400, { message: `The webhook "${root.name}" has not been called yet, so a run by hand has nothing to run on. Call its URL once (it is on the block); after that, Run uses its last call.` })
    return { root, input: last.blocks[root.id].output as Record<string, unknown> }
  }
  if (root.type === 'app') {
    const agents = d.edges.filter((e) => e.source === root.id).map((e) => d.blocks[e.target]).filter((b) => b?.type === 'agent' && b.enabled !== false)
    if (!agents.length) throw new HTTPException(400, { message: `Run by hand starts at "${root.name}" with no event, and no Agent is connected to it to get the item with its tools. Connect an Agent to "${root.name}", or wait for a real event.` })
  }
  return { root, byHand: { blockId: root.id, type: root.type } }
}
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Sim's MAX_CALL_CHAIN_DEPTH: how deep workflows may call workflows. */
const MAX_CALL_CHAIN_DEPTH = 25
export type ChildRun = { run: Run; child: Item }

/**
 * Starts a run and returns it at once; `done` resolves when it ends (with its whole result). Where it starts:
 * rootOf. `only` runs one block alone, reading the blocks before it from the workflow's last run that has them. A child run
 * (a Workflow block or a workflow tool calling this workflow) carries the chain of workflows above it,
 * stops when its parent stops, and works as its parent does.
 */
export function startRun(item: Item, opts: { startedBy: string; input?: Record<string, unknown>; only?: string; trigger?: string; manual?: boolean; chain?: string[]; signal?: AbortSignal; actor?: Actor; concurrent?: boolean }): { run: Run; done: Promise<Run> } {
  const d = workflowData(item)
  const blocks = Object.values(d.blocks)
  if (!blocks.length) throw new HTTPException(400, { message: 'This workflow has no blocks yet.' })
  const { root, byHand, input: handInput } = opts.only ? { root: undefined, byHand: undefined, input: undefined } : rootOf(item, d, opts)
  if (!opts.only && !root) throw new HTTPException(400, { message: opts.trigger ? `This workflow has no enabled trigger block "${opts.trigger}".` : 'This workflow has no Start block: add one and connect it to the first step.' })
  // A trigger's deliveries (a webhook's calls) each start their own run, as Sim's do; a run started by hand waits for the one going.
  if (!opts.chain && !opts.concurrent && [...going.keys()].some((id) => getRun(id)?.item_id === item.id)) throw new HTTPException(409, { message: 'This workflow is already running. Wait for it, or stop it.' })

  let given: Map<string, BlockOutput> | undefined
  let only: string | undefined
  if (opts.only) {
    only = findBlock(d, opts.only).id
    given = new Map()
    const last = listRuns(item.id, 10)
    for (const id of upstreamOf(d, only)) {
      const b = d.blocks[id]
      const out = last.map((r) => r.blocks[id]).find((s) => s?.status === 'done' && s.output)?.output
      if (!out) throw new HTTPException(400, { message: `"${b.name}" runs before this block and has no output from an earlier run. Run the whole workflow once first.` })
      given.set(id, out)
    }
  }

  const input = handInput ?? opts.input ?? {}
  const id = `run_${nanoid(12)}`
  const run: Run = { id, item_id: item.id, status: 'running', started_by: byHand || handInput ? `${opts.startedBy} (by hand)` : opts.startedBy, only_block: only ?? null, input, blocks: {}, output: null, result_block: null, error: null, started_at: now(), ended_at: null }
  db.prepare('INSERT INTO workflow_runs (id, item_id, status, started_by, only_block, input, blocks, started_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, item.id, 'running', run.started_by, run.only_block, JSON.stringify(input), '{}', run.started_at)
  const changed = () => emitSpace(item.space_id, { type: 'workflow', itemId: item.id })
  changed()
  console.log(`[workflow] run ${id} of "${item.title}" (${item.id}) started by ${run.started_by}${only ? `, only block ${only}` : root ? `, at "${root.name}"${byHand ? ' with no event (run by hand)' : ''}` : ''}`)

  const controller = new AbortController()
  opts.signal?.addEventListener('abort', () => controller.abort(), { once: true })
  const timer = setTimeout(() => controller.abort(), RUN_TIME_LIMIT_MS)
  const actor = opts.actor ?? runner(item)
  const chain = [...(opts.chain ?? []), item.id]
  // Another workflow of this space, run from a Workflow block or a workflow tool (Sim's workflow_executor).
  const runChild = async (workflowId: string, childInput: Record<string, unknown>): Promise<ChildRun> => {
    if (chain.length >= MAX_CALL_CHAIN_DEPTH) throw new NonRetryableError(`Maximum workflow call chain depth (${MAX_CALL_CHAIN_DEPTH}) exceeded.`)
    const child = getItem(workflowId)
    if (!child || child.type !== 'workflow' || child.space_id !== item.space_id) throw new NonRetryableError(`There is no workflow "${workflowId}" in this space.`)
    const { done } = startRun(child, { startedBy: `Workflow “${item.title}”`, input: childInput, chain, signal: controller.signal, actor })
    return { run: await done, child }
  }
  going.set(id, controller)
  const store = () => {
    // The run keeps every block's input and output whole, as the blocks after it were handed them.
    const stored = run.blocks
    const paused = Object.values(run.blocks).some((s) => s.status === 'waiting')
    db.prepare('UPDATE workflow_runs SET blocks = ?, status = ? WHERE id = ?').run(JSON.stringify(stored), paused ? 'paused' : 'running', id)
    changed()
  }
  const done = execute(d, handlerFor(actor, item.space_id, workflowItemUrl(item.space_id, item.id), input, { runId: id, workflowId: item.id, runChild, attachedApps: (agentId) => attachedApps(d, agentId), byHand }), {
    signal: controller.signal,
    root: root?.id,
    only,
    given,
    onBlock: (blockId, state) => {
      run.blocks[blockId] = state
      if (state.status === 'failed') console.error(`[workflow] run ${id} of "${item.title}" (${item.id}): block "${d.blocks[blockId]?.name ?? blockId}" failed: ${state.error}`)
      store()
    },
    waitForPerson: (blockId) =>
      new Promise((resolve, reject) => {
        // The time limit does not run while a person is asked: it starts again when they answer.
        clearTimeout(timer)
        const forRun = waiting.get(id) ?? new Map<string, (values: Record<string, unknown>) => void>()
        waiting.set(id, forRun)
        forRun.set(blockId, (values: Record<string, unknown>) => {
          forRun.delete(blockId)
          resolve(values)
        })
        controller.signal.addEventListener('abort', () => reject(new Error('The run was stopped.')))
      }),
  })
    .catch((err): { status: 'failed'; error: string; output?: unknown; from?: string } => ({ status: 'failed', error: (err as Error).message }))
    .then((result) => {
      clearTimeout(timer)
      going.delete(id)
      waiting.delete(id)
      db.prepare('UPDATE workflow_runs SET status = ?, error = ?, output = ?, result_block = ?, ended_at = ? WHERE id = ?').run(result.status, result.error ?? null, result.output === undefined ? null : JSON.stringify(result.output), result.from ?? null, now(), id)
      console.log(`[workflow] run ${id} of "${item.title}" (${item.id}) ${result.status} after ${((now() - run.started_at) / 1000).toFixed(1)}s${result.error ? `: ${result.error}` : ''}`)
      changed()
      // The run as kept, with its result.
      return { ...getRun(id)!, output: result.output ?? null }
    })
  return { run, done }
}

/** The App blocks connected to an Agent by an edge (enabled ones), with each one's app and picks: the Agent gets their tools and works with the picks. */
export function attachedApps(d: WorkflowState, agentId: string) {
  return d.edges
    .filter((e) => e.target === agentId)
    .map((e) => d.blocks[e.source])
    .filter((b) => b && b.type === 'app' && b.enabled !== false)
    .map((b) => ({ id: b.id, name: b.name, app: String(valuesOf(b).app ?? ''), picks: picksOf(valuesOf(b)) }))
}

/** A workflow by id, for something that starts it later (a schedule): null once it is gone. */
export const workflowItem = (itemId: string) => {
  const item = getItem(itemId)
  return item?.type === 'workflow' ? item : null
}
