/**
 * The workflow run engine, ported from Sim's executor (github.com/simstudioai/sim, Apache-2.0:
 * apps/sim/executor/execution/engine.ts and edge-manager.ts, variables/resolvers/block.ts), without
 * loops and parallel sections, which Artifacts' workflows do not have.
 *
 * As in Sim: a run starts at one trigger block (Start for a run by hand, Schedule for a scheduled one)
 * and takes in the blocks reachable from it. A queue of ready blocks runs them, each started the moment
 * every edge into it is settled, so blocks that do not wait on each other run at the same time. When a
 * block finishes, each edge out of it is taken or not by its handle: "source" when it worked, "error"
 * when it failed, "condition-<id>" when the condition chose that branch, "router-<id>" when the router
 * chose that route. An edge not taken is switched off with everything only it leads to. A Response block
 * ends the run. `<blockname.field>` and `<variable.name>` in a block's fields are replaced by their
 * values just before the block runs.
 *
 * A run a restart of Artifacts cut goes on (`replay`, its blocks as stored): each block it had finished hands on
 * its stored result again, in the same way, without running (a Variables block makes its assignments again, as
 * the run's variables are not stored); a block it was running or waiting at runs again, told so (`resumed`).
 */
import { type BlockState, type EdgeState, getBlock, jsonFieldsOf, outputsOf, refName, retryPolicyOf, valuesOf, variableValue, wholeTag, type WorkflowState, type WorkflowVariable } from '../../../shared/workflow-blocks/index.ts'

/** A failure that is not retried (Sim's NonRetryableExecutionError, and a child workflow's failure, whose own blocks already retried). */
export class NonRetryableError extends Error {}

/**
 * pi-durable's settings.restartLimit (default 5): restarts of Artifacts in a row that may cut one piece of work before
 * it is not run again. A block cut while it ran counts here (runNode); an Agent with nothing of its work saved between
 * (its journal took no entry), and pi counts each of its model requests and tool calls too, at this limit
 * (agent/runtime/BlockRun.ts); a Workflow block's are counted by its child run's blocks.
 */
export const RESTART_LIMIT = 5

export type BlockOutput = Record<string, unknown> & { error?: string }
export type BlockRunState = {
  status: 'running' | 'waiting' | 'done' | 'failed' | 'skipped'
  started_at?: number
  ended_at?: number
  input?: unknown
  output?: BlockOutput
  error?: string
  /** How many tries it took, when it was retried. */
  tries?: number
  /** While it runs: how many restarts of Artifacts in a row cut it in this run (RESTART_LIMIT). */
  restarts?: number
  /** While it runs: how far its own saved work had got when it last started (an Agent: its journal's entries). */
  progress?: number
}
/** A run's end; `from` is the block its output came from (a Response block, or the last block with no edge out to finish). */
export type RunResult = { status: 'done' | 'failed'; error?: string; output?: unknown; from?: string }

/** What a block's handler gets, as Sim's executor hands it a block's resolved inputs and the run's context. */
export type BlockContext = {
  /** The block's fields as written. */
  values: Record<string, unknown>
  /** The block's fields with their references resolved (Sim's resolveInputs); a condition's expressions are left as written. */
  resolved: Record<string, unknown>
  /** A condition expression with its references bound (Sim's condition formatting). */
  bindCondition: (code: string) => { code: string; scope: Record<string, unknown> }
  /** The output of the block whose edge leads into this one (the first such edge), as Sim's Condition reads it. */
  sourceOutput: Record<string, unknown> | undefined
  /** The answers of every block before this one on its paths that has run (the event first), in the order they finished: an Agent's input. */
  upstream: () => Array<{ id: string; name: string; type: string; output: Record<string, unknown> }>
  /** The block an edge out of this one by `handle` leads to, as Sim's selectedPath names it. */
  targetOf: (handle: string) => { blockId: string; blockType: string; blockTitle: string } | null
  /** The run's workflow variables (Sim's ctx.workflowVariables), by id. */
  variables: Map<string, WorkflowVariable>
  signal: AbortSignal
  /** Pauses the run until a person resumes this block (Human); resolves with what they filled in. */
  waitForPerson: (pause: unknown) => Promise<Record<string, unknown>>
  /** Sim's retry attempt (Retry on fail is always on for every block but triggers, Human and Note): fallback models join only on the last try. */
  retry?: { attempt: number; maxTries: number }
  /**
   * A restart of Artifacts cut this block while it ran (or waited), and the run goes on: this is its first try
   * since. An Agent goes on in its journal (agent/runtime/BlockRun.ts), a Workflow block with the child run it had started; any other
   * block runs again (a Human block asks again).
   */
  resumed?: boolean
}
export type Handler = (block: BlockState, ctx: BlockContext) => Promise<BlockOutput>

type Node = { block: BlockState; incoming: Set<string>; outgoing: EdgeState[] }
const edgeKey = (e: { source: string; target: string; sourceHandle: string }) => JSON.stringify([e.source, e.target, e.sourceHandle])

/** Sim's EdgeManager: which edges are taken, which are switched off, and which blocks are ready. */
class EdgeManager {
  private deactivated = new Set<string>()
  private activated = new Set<string>()
  constructor(private nodes: Map<string, Node>) {}

  /** Sim's shouldActivateEdge. */
  private taken(e: EdgeState, output: BlockOutput): boolean {
    if (e.sourceHandle.startsWith('condition-')) return output.selectedOption === e.sourceHandle.slice('condition-'.length)
    if (e.sourceHandle.startsWith('router-')) return output.selectedRoute === e.sourceHandle.slice('router-'.length)
    if (e.sourceHandle === 'error') return !!output.error
    if (e.sourceHandle === 'source') return !output.error
    return true
  }

  private activeIncoming(node: Node, except?: string): number {
    let count = 0
    for (const sourceId of node.incoming) {
      const source = this.nodes.get(sourceId)
      if (source?.outgoing.some((e) => e.target === node.block.id && edgeKey(e) !== except && !this.deactivated.has(edgeKey(e)))) count++
    }
    return count
  }

  isReady(node: Node) {
    return node.incoming.size === 0 || this.activeIncoming(node) === 0
  }

  private deactivate(e: EdgeState, cascade: Set<string>, isCascade = false) {
    const key = edgeKey(e)
    if (this.deactivated.has(key)) return
    this.deactivated.add(key)
    const target = this.nodes.get(e.target)
    if (!target) return
    if (isCascade && this.activated.has(e.target)) cascade.add(e.target)
    if (this.activeIncoming(target, key) > 0 || this.activated.has(e.target)) return
    for (const out of target.outgoing) this.deactivate(out, cascade, true)
  }

  /** Sim's processOutgoingEdges: the blocks that became ready because `node` finished with `output`. */
  finish(node: Node, output: BlockOutput): string[] {
    const ready: string[] = []
    const taken = node.outgoing.filter((e) => this.taken(e, output))
    const dropped = node.outgoing.filter((e) => !this.taken(e, output))
    for (const e of taken) this.activated.add(e.target)
    const cascade = new Set<string>()
    for (const e of dropped) this.deactivate(e, cascade)
    for (const e of taken) this.nodes.get(e.target)?.incoming.delete(node.block.id)
    const targets = new Set(taken.map((e) => e.target))
    for (const id of targets) if (this.isReady(this.nodes.get(id)!)) ready.push(id)
    for (const id of [...cascade, ...dropped.map((e) => e.target)]) {
      if (ready.includes(id) || targets.has(id) || !this.activated.has(id)) continue
      if (this.isReady(this.nodes.get(id)!)) ready.push(id)
    }
    return ready
  }
}

// ---- references: <blockname.field> and <variable.name> (Sim's executor/variables) ----

// A path segment may hold a dash (Sim's tags read <webhook.headers.x-event-name>; its invalid characters are + * / = < > ! & |).
const REF = /<([a-zA-Z0-9_][a-zA-Z0-9_ -]*)((?:\.[a-zA-Z0-9_-]+|\[\d+\])*)>/g

/** Sim's RESOLVED_EMPTY: a known block that produced nothing for this reference (it did not run, or the field is empty). */
const EMPTY = Symbol('empty')
/** A reference's value; undefined when it names no block or variable (Sim leaves that text as written). */
type Resolved = undefined | typeof EMPTY | { value: unknown }
type Lookup = (name: string, path: string) => Resolved

function dig(value: unknown, path: string): unknown {
  let at = value
  for (const m of path.matchAll(/\.([a-zA-Z0-9_-]+)|\[(\d+)\]/g)) {
    if (at === null || at === undefined) return undefined
    at = m[1] !== undefined ? (at as Record<string, unknown>)[m[1]] : (at as unknown[])[Number(m[2])]
  }
  return at
}

/** Sim's formatValueForBlock outside conditions: text stays text, an object or list is its JSON, anything else its String(). */
const asText = (v: unknown) => (typeof v === 'string' ? v : v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v))

/**
 * A field's value with every reference in its text replaced, as Sim's resolveTemplate does for every
 * block but a condition and a function: always text. A reference to no block or variable stays as
 * written; one to a known block that did not run (or an empty field of one) becomes "".
 */
function resolveWith(value: unknown, lookup: Lookup): unknown {
  if (typeof value === 'string')
    return value.replace(REF, (text, name: string, path: string) => {
      const hit = lookup(name, path)
      return hit === undefined ? text : hit === EMPTY ? '' : asText(hit.value)
    })
  if (Array.isArray(value)) return value.map((v) => resolveWith(v, lookup))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveWith(v, lookup)]))
  return value
}

/**
 * A JSON field's value (a Response's data, a Response Format, branches) with its references filled: a string that
 * is one reference and nothing else becomes that value as it is, keeping its type (a number, a list, an object;
 * nothing is null); a reference inside longer text is filled in as text.
 */
function resolveJsonWith(value: unknown, lookup: Lookup): unknown {
  if (typeof value === 'string') {
    const tag = wholeTag(value)
    if (!tag) return resolveWith(value, lookup)
    const hit = lookup(tag.name, tag.path)
    return hit === undefined ? value : hit === EMPTY ? null : hit.value
  }
  if (Array.isArray(value)) return value.map((v) => resolveJsonWith(v, lookup))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveJsonWith(v, lookup)]))
  return value
}

/** A block's values with their references filled: its JSON fields as JSON (resolveJsonWith), the rest as text. */
function resolveValues(type: string, values: Record<string, unknown>, lookup: Lookup): Record<string, unknown> {
  const json = jsonFieldsOf(type)
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k, json.has(k) ? resolveJsonWith(v, lookup) : resolveWith(v, lookup)]))
}

/** Which quote, if any, the text before `at` leaves open: Sim's getCodeStringQuoteContext for JavaScript. */
function quoteAt(code: string, at: number): '"' | "'" | '`' | null {
  let open: '"' | "'" | '`' | null = null
  for (let i = 0; i < at; i++) {
    const ch = code[i]
    if (open) {
      if (ch === '\\') i++
      else if (ch === open) open = null
    } else if (ch === '"' || ch === "'" || ch === '`') open = ch
  }
  return open
}

/**
 * A condition's expression with its references bound, as Sim's resolveTemplateWithoutConditionFormatting
 * leaves it: inside a quoted string a value is that string's escaped text; elsewhere it is the value
 * itself (bound to a name in the returned scope, which is what Sim's inlined literal stands for), and a
 * known block that did not run is null.
 */
function bindCondition(code: string, lookup: Lookup): { code: string; scope: Record<string, unknown> } {
  const scope: Record<string, unknown> = {}
  let n = 0
  const out = code.replace(REF, (text, name: string, path: string, at: number) => {
    const hit = lookup(name, path)
    if (hit === undefined) return text
    const quote = quoteAt(code, at)
    if (quote) {
      const raw = hit === EMPTY ? '' : asText(hit.value)
      const escaped = JSON.stringify(raw).slice(1, -1)
      return quote === '"' ? escaped : quote === "'" ? escaped.replace(/'/g, "\\'") : escaped.replace(/`/g, '\\`').replace(/\$\{/g, '\\${')
    }
    if (hit === EMPTY) return 'null'
    const key = `__ref${n++}`
    scope[key] = hit.value
    return key
  })
  return { code: out, scope }
}

// ---- the run ----

export async function execute(
  d: WorkflowState,
  handler: Handler,
  opts: {
    signal: AbortSignal
    onBlock: (id: string, state: BlockRunState) => void
    /** The trigger block the run starts at. */
    root?: string
    /** Run this one block alone. */
    only?: string
    /** Outputs of blocks before `only`, by block id. */
    given?: Map<string, BlockOutput>
    /** A run a restart cut, going on: its blocks as stored (onBlock is not called again for those it had finished). */
    replay?: Record<string, BlockRunState>
    /**
     * How far a block's own saved work has got in this run (an Agent: its journal's entries), for a block that keeps
     * any: a block whose work moved on since it last started counts the restarts that cut it from 1 again.
     */
    progress?: (block: BlockState) => Promise<number | undefined>
    waitForPerson: (blockId: string, pause: unknown) => Promise<Record<string, unknown>>
  },
): Promise<RunResult> {
  // The blocks this run can reach from where it starts.
  const start = opts.only ?? opts.root
  if (!start) return { status: 'failed', error: 'This workflow has no Start or Schedule block to start from.' }
  const reach = new Set<string>([start])
  if (!opts.only) {
    const walk = (id: string) => {
      for (const e of d.edges) if (e.source === id && !reach.has(e.target)) {
        reach.add(e.target)
        walk(e.target)
      }
    }
    walk(start)
  }
  const usable = (b: BlockState | undefined): b is BlockState => !!b && b.enabled !== false && b.type !== 'note'
  const nodes = new Map<string, Node>([...reach].map((id) => d.blocks[id]).filter(usable).map((b) => [b.id, { block: b, incoming: new Set<string>(), outgoing: [] }]))
  for (const e of d.edges) {
    const from = nodes.get(e.source)
    const to = nodes.get(e.target)
    if (!from || !to) continue
    from.outgoing.push(e)
    to.incoming.add(e.source)
  }
  const edges = new EdgeManager(nodes)
  // Each block's output this run, by block id (Sim's blockStates).
  const outputs = new Map<string, BlockOutput>(opts.given ?? [])
  // The order blocks finished in (those given beforehand first), and the blocks before a block on its paths.
  const finished: string[] = [...(opts.given?.keys() ?? [])]
  const before = (id: string) => {
    const seen = new Set<string>()
    const walk = (at: string) => {
      for (const e of d.edges) if (e.target === at && !seen.has(e.source)) {
        seen.add(e.source)
        walk(e.source)
      }
    }
    walk(id)
    return seen
  }
  // The run starts with each variable's saved value (Sim: "Each run starts with the saved initial values").
  const variables = new Map<string, WorkflowVariable>(Object.values(d.variables ?? {}).map((v) => [v.id, { ...v }]))
  const byName = new Map(Object.values(d.blocks).map((b) => [refName(b.name), b]))

  /** Sim's resolvers: <variable.name> (WorkflowResolver) and <blockname.path> (BlockResolver). */
  const lookup: Lookup = (rawName, path) => {
    const name = refName(rawName)
    if (name === 'variable') {
      const m = path.match(/^\.([a-zA-Z0-9_]+)(.*)$/)
      if (!m) return undefined
      const v = [...variables.values()].find((x) => refName(x.name) === refName(m[1]) || x.id === m[1])
      if (!v) return undefined
      const value = dig(variableValue(v.value, v.type), m[2])
      return value === undefined ? EMPTY : { value }
    }
    const block = byName.get(name)
    if (!block) return undefined
    const output = outputs.get(block.id)
    if (output === undefined) return EMPTY
    if (!path) return { value: output }
    const value = dig(output, path)
    if (value !== undefined) return { value }
    // Sim's assertPathInSchema: a field the block's outputs do not declare is an error; a declared one that is empty resolves empty.
    const field = path.replace(/^\./, '').split(/[.[]/)[0]
    const declared = Object.keys(outputsOf(block))
    if (declared.length && !declared.includes(field) && !Object.hasOwn(output, field))
      throw new Error(`"${path.replace(/^\./, '')}" doesn't exist on block "${block.name}". Available fields: ${[...new Set([...declared, ...Object.keys(output)])].join(', ') || 'none'}`)
    return EMPTY
  }

  const states = new Map<string, BlockRunState>()
  const set = (id: string, state: BlockRunState) => {
    states.set(id, state)
    opts.onBlock(id, state)
  }

  let failure: string | undefined
  // Sim's finalOutput: a Response block's, or else the output of the last block with no edge out to finish.
  let responded: { output: unknown; from: string } | undefined
  let finalOutput: unknown
  let finalFrom: string | undefined
  const queue: string[] = nodes.has(start) ? [start] : []
  const running = new Set<Promise<void>>()

  /** When a block a resumed run had finished ended (it goes back in that order); any other block, after them. */
  const endedBefore = (id: string) => {
    const s = opts.replay?.[id]
    return s && (s.status === 'done' || s.status === 'failed') ? (s.ended_at ?? 0) : Number.POSITIVE_INFINITY
  }

  const runNode = async (id: string) => {
    const node = nodes.get(id)!
    const saved = opts.replay?.[id]
    const replayed = saved?.status === 'done' || saved?.status === 'failed'
    const started_at = saved?.started_at ?? Date.now()
    const values = valuesOf(node.block)
    let resolved: Record<string, unknown> = values
    let output: BlockOutput
    // What the run records as the block's input: a secret field (Sim's password, a webhook's token) as •••,
    // and no text field (a trigger's setup steps are words on the panel, not a value).
    const subs = getBlock(node.block.type)?.subBlocks ?? []
    const secret = new Set(subs.filter((s) => s.password).map((s) => s.id))
    const words = new Set(subs.filter((s) => s.type === 'text').map((s) => s.id))
    const shown = (input: Record<string, unknown>) =>
      secret.size || words.size ? Object.fromEntries(Object.entries(input).filter(([k]) => !words.has(k)).map(([k, v]) => [k, secret.has(k) && v ? '•••' : v])) : input
    const contextOf = (retry?: { attempt: number; maxTries: number }): BlockContext => {
      const source = d.edges.find((e) => e.target === id && outputs.has(e.source))
      return {
        values,
        resolved,
        bindCondition: (code) => bindCondition(code, lookup),
        sourceOutput: source ? outputs.get(source.source) : undefined,
        upstream: () => {
          const earlier = before(id)
          return finished.filter((x) => earlier.has(x) && outputs.has(x)).map((x) => ({ id: x, name: d.blocks[x]?.name ?? x, type: d.blocks[x]?.type ?? '', output: outputs.get(x) as Record<string, unknown> }))
        },
        targetOf: (handle) => {
          const e = d.edges.find((x) => x.source === id && x.sourceHandle === handle)
          const t = e && d.blocks[e.target]
          return t ? { blockId: t.id, blockType: t.type, blockTitle: t.name } : null
        },
        variables,
        signal: opts.signal,
        waitForPerson: async (pause) => {
          set(id, { status: 'waiting', started_at, input: shown(resolved), output: pause as BlockOutput })
          return opts.waitForPerson(id, pause)
        },
        retry,
        // Only its first try since the restart goes on from where it was; a retry starts again.
        resumed: !!saved && (!retry || retry.attempt === 1),
      }
    }
    if (replayed) {
      // A block the run had finished before the restart: its stored result, as it was handed on then.
      states.set(id, saved)
      if (saved.status === 'failed') {
        output = { error: saved.error ?? 'Failed.' }
        if (!node.outgoing.some((e) => e.sourceHandle === 'error')) failure ??= `"${node.block.name}" failed: ${output.error}`
      } else {
        output = saved.output ?? {}
        // The run's variables are not stored: a Variables block's assignments are made again (it only sets them).
        if (node.block.type === 'variables') {
          resolved = resolveValues(node.block.type, values, lookup)
          await handler(node.block, contextOf())
        }
      }
    } else
      try {
        // A condition's expressions are bound when it runs (Sim formats them as code, not text).
        resolved = node.block.type === 'condition' ? values : resolveValues(node.block.type, values, lookup)
        // A block a restart cut while it ran counts the restart (a Workflow block's are counted by its child run's blocks):
        // in a row, so one whose own saved work moved on since it last started (an Agent's journal) counts from 1 again.
        // Cut RESTART_LIMIT times in a row, it is not run again (pi-durable's restart limit).
        const progress = await opts.progress?.(node.block)
        const cut = saved?.status === 'running' && node.block.type !== 'workflow_input'
        const restarts = cut ? (progress !== undefined && progress !== saved.progress ? 1 : (saved.restarts ?? 0) + 1) : undefined
        set(id, { status: 'running', started_at, input: shown(resolved), ...(restarts ? { restarts } : {}), ...(progress !== undefined ? { progress } : {}) })
        if (restarts && restarts >= RESTART_LIMIT)
          throw new NonRetryableError(`Artifacts restarted ${restarts} times in a row while this block was running${progress !== undefined ? ', with nothing of its work saved between' : ''}, so it was not run again.`)
        const policy = retryPolicyOf(node.block)
        // Sim's Retry on fail: the whole block again, after a wait, until its tries run out; a stop or a
        // non-retryable failure ends it at once.
        let tryNo = 1
        for (;;) {
          try {
            output = await handler(node.block, contextOf(policy ? { attempt: tryNo, maxTries: policy.maxTries } : undefined))
            break
          } catch (err) {
            if (!policy || tryNo >= policy.maxTries || opts.signal.aborted || err instanceof NonRetryableError) throw err
            tryNo++
            await new Promise((ok) => setTimeout(ok, policy.waitBetweenTriesMs))
          }
        }
        set(id, { status: 'done', started_at, ended_at: Date.now(), input: shown(resolved), output, ...(tryNo > 1 ? { tries: tryNo } : {}) })
      } catch (err) {
        const error = opts.signal.aborted ? 'The run was stopped.' : (err as Error).message
        output = { error }
        set(id, { status: 'failed', started_at, ended_at: Date.now(), input: shown(resolved), error })
        // As in Sim: a failure with no "error" edge to follow fails the run.
        if (!node.outgoing.some((e) => e.sourceHandle === 'error')) failure ??= `"${node.block.name}" failed: ${error}`
      }
    outputs.set(id, output)
    // In the order blocks finished (a replayed block back in its place among the others the run had finished).
    const at = finished.findIndex((x) => endedBefore(x) > endedBefore(id))
    if (at === -1) finished.push(id)
    else finished.splice(at, 0, id)
    // A Response block ends the run with its data (Sim's engine stops there).
    if (node.block.type === 'response' && !output.error) responded ??= { output: output.data, from: id }
    else if (!responded && node.outgoing.length === 0) {
      finalOutput = output
      finalFrom = id
    }
    if (opts.only || failure || responded || opts.signal.aborted) return
    for (const next of edges.finish(node, output)) if (!states.has(next) && !queue.includes(next)) queue.push(next)
  }

  // Sim's processQueue: start everything ready, wait for any to finish, repeat.
  while (queue.length || running.size) {
    while (queue.length && !failure && !responded && !opts.signal.aborted) {
      const id = queue.shift()!
      const p: Promise<void> = runNode(id).finally(() => running.delete(p))
      running.add(p)
    }
    if (failure || responded || opts.signal.aborted) queue.length = 0
    if (running.size) await Promise.race(running)
  }

  if (!opts.only) for (const id of nodes.keys()) if (!states.has(id)) set(id, { status: 'skipped' })
  if (opts.signal.aborted) return { status: 'failed', error: 'The run was stopped.' }
  if (failure) return { status: 'failed', error: failure }
  return { status: 'done', output: responded ? responded.output : finalOutput, from: responded ? responded.from : finalFrom }
}
