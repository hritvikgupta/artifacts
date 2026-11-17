/**
 * An Agent block's run on pi, as AgentRun runs a workflow's agent node: AgentRun's durable node runner
 * (node-runner.ts, node.ts, record-tool.ts) over a pi-durable Harness on the Agent's journal in folio.db
 * (Journal.ts, through journal-storage.ts and JournalConnection.ts).
 *
 * - The journal: one per Agent block per workflow run (Journal.key), held by one Harness while the block runs.
 * - Its tools: one extension, `artifacts-agent`, installed in the Harness's registry before it opens, beside the node
 *   runner's own (`submit`, the task's section, the nudge). A conversation keeps the names of the extensions it selects,
 *   and after a restart the same extensions are installed before the Harness opens again, so pi resumes a cut turn with
 *   its tools (AgentRun's workflow loop installs a run's node tools before its Harness opens). A tool call pi resumes
 *   waits until the block has given its toolkit back what it wrote before the restart (`start`).
 * - The run's computer, when it has one: pi's coding tools as pi ships them (computer/RunComputer.ts), in their own
 *   extension, `artifacts-computer`, on the computer's environment. Each of their calls is logged from pi's tool events
 *   (beforeTool, afterTool); the Runs tab reads them from the journal, as pi recorded them.
 * - Its tries: the try of the block (Retry on fail) it is on is kept in the journal (TriesDoc). A block the engine runs
 *   again after a restart (`resumed`) goes on with the try it was on; any other call of the block is a new try. Each
 *   try's writes (the items its tools created or changed) are kept with it (WritesDoc), for its toolkit after a restart.
 * - One node attempt per try and model (`try-<n>/<model>`): the node runner finds an attempt's conversation again by it,
 *   and pi resumes what was in flight in it; an attempt that delivered its record makes no request.
 * - Its model requests: pi's own, through pi-ai, retried as AgentRun's MODEL_RETRY retries them; a task a restart cut
 *   too often in a row ends (pi's restartLimit, at Artifacts' RESTART_LIMIT).
 */
import { BACKGROUND_CONTEXT, withAbortSignal } from '@earendil-works/chord/context'
import type { Api, Model } from '@earendil-works/pi-ai'
import { createRegistry, defineDoc, defineDocFamily, defineExtension, defineTool, GenerationTask, Harness, hook, type ToolExecutionResult, type ToolRegistration, ToolTask, UsageDoc } from '@earendil-works/pi-durable'
import type { ExecutionEnv } from '@earendil-works/pi-durable/env'
import { canonicalSha256 } from '@parcha/agentrun-dsl/recovery'
import { RESTART_LIMIT } from '../../engine.ts'
import { cut, resultSummary } from '../../model/result.ts'
import type { Tokens, ToolCallRecord } from '../../model/types.ts'
import type { AgentTool } from '../tools/AgentTool.ts'
import { ToolAnswer } from '../tools/ToolAnswer.ts'
import type { ToolkitWrites } from '../tools/Toolkit.ts'
import { AgentModels } from './AgentModels.ts'
import { RunStorage } from './journal-storage.ts'
import { hostScope, NodeIndex } from './node.ts'
import { nodeRunner } from './node-runner.ts'
import { toolResult } from './pi-versions.ts'
import { Journal } from './Journal.ts'
import { JournalConnection } from './JournalConnection.ts'

/** The extension of the Agent's tools, the node runner's, and the run's computer's (pi's coding tools). */
const EXTENSION = 'artifacts-agent'
const NODES = 'agentrun-nodes'
const COMPUTER_EXTENSION = 'artifacts-computer'

/** AgentRun's MODEL_RETRY (its adapter loop's): up to 8 more attempts of a failed model request, 2s doubling to 30s apart. */
const MODEL_RETRY = { enabled: true, maxRetries: 8, baseDelayMs: 2_000, maxAgentDelayMs: 30_000 }

/**
 * The most characters a tool's answer reaches the model with (AgentRun's HOST_RESULT_MAX_CHARS), and pi's output limits
 * for it (AgentRun's HOST_TOOL_OUTPUT): pi's own default (50 KB or 2,000 lines, its head kept) would cut the end off an
 * answer of Artifacts' tools, such as a long item's JSON.
 */
const HOST_RESULT_MAX_CHARS = 120_000
const HOST_TOOL_OUTPUT = { maxLines: HOST_RESULT_MAX_CHARS + 1, maxBytes: HOST_RESULT_MAX_CHARS * 3 }

/** The try of the block the journal is on. */
const TriesDoc = defineDoc<{ tries: number }>({ kind: 'artifacts.agent.tries', version: 1, scope: 'session', initial: () => ({ tries: 0 }), checkpointWhen: () => false })
/** Each try's writes, by try (`try-<n>`). */
const WritesDoc = defineDocFamily<ToolkitWrites, null>({ kind: 'artifacts.agent.writes', version: 1, scope: 'session', family: true, initial: () => ({ startedAt: 0, touched: [], made: [] }), checkpointWhen: () => false })

/** How an Agent's run is opened. */
export type BlockRunOptions = {
  /** Its journal's key (Journal.key). */
  key: string
  /** Who runs, for the server log (the run and the block). */
  label: string
  tools: AgentTool[]
  /** The toolkit's writes now: kept after each call of a tool that may write. */
  writes: () => ToolkitWrites
  temperature?: number
  maxTokens?: number
  /** Tool rounds a run takes at most (Sim's MAX_TOOL_ITERATIONS); none: no limit. */
  maxTurns?: number
  /**
   * The workflow run's computer, which every Agent of the run shares (computer/RunComputer.ts): pi's environment over its
   * folder, that folder (the Agent's working directory), and pi's coding tools on it. None: the Agent has no computer.
   */
  computer?: { env: ExecutionEnv; cwd: string; tools: ToolRegistration[] }
}

/** One attempt of the node: its try, its model, and what it is given. */
export type AgentAttempt = { tries: number; model: Model<Api>; label: string; system: string; user: string; schema: Record<string, unknown>; instructions: string; signal: AbortSignal }

/** What an attempt's conversation did: its tool calls in order, its model steps, its tokens. */
export type AgentReport = { calls: ToolCallRecord[]; iterations: number; tokens: Tokens }

export class BlockRun {
  /** Opens an Agent's run on pi: its journal, its Harness with its tools, and the node runner over it. */
  static async open(o: BlockRunOptions): Promise<BlockRun> {
    const run = new BlockRun(o)
    await run.openHarness()
    return run
  }

  /** Each call of the Agent's own tools this process ran, and each call pi refused, by its call id. pi's coding tools'
   *  calls are not here: the Runs tab reads them from the journal. */
  private readonly calls = new Map<string, ToolCallRecord>()
  /** When each call of pi's coding tools started, by its call id: for its line in the server log. */
  private readonly started = new Map<string, number>()
  /** Each attempt's model and delivery words, by its session. */
  private readonly attempts = new Map<string, { model: Model<Api>; instructions: string }>()
  /** The try it is on (`try-<n>`): what its tools wrote is kept under it. */
  private tryKey: string | undefined
  /** Tool calls wait on it until the toolkit has what it wrote before a restart (`start`). */
  private readonly ready: Promise<void>
  private release!: () => void
  private readonly extension: ReturnType<typeof defineExtension>
  /** pi's coding tools on the run's computer, when the run has one. */
  private readonly computerExtension: ReturnType<typeof defineExtension> | undefined
  private readonly nodes: ReturnType<typeof nodeRunner>
  private storage!: RunStorage
  private harness!: Awaited<ReturnType<typeof Harness.open>>

  private constructor(private readonly o: BlockRunOptions) {
    this.ready = new Promise<void>((resolve) => (this.release = resolve))
    this.extension = defineExtension({ name: EXTENSION, tools: o.tools.map((t) => this.piTool(t)), hooks: this.hooks() })
    this.computerExtension = o.computer ? defineExtension({ name: COMPUTER_EXTENSION, tools: o.computer.tools }) : undefined
    this.nodes = nodeRunner(
      {
        agent: (node) => {
          const at = this.attempts.get(node.sessionId)!
          return {
            model: { provider: at.model.provider, modelId: at.model.id },
            extensions: this.computerExtension ? [this.extension, this.computerExtension] : [this.extension],
            ...(o.computer ? { cwd: o.computer.cwd } : {}),
            ...(o.maxTurns ? { maxTurns: o.maxTurns } : {}),
          }
        },
        record: (node) => ({ label: 'your answer', instructions: this.attempts.get(node.sessionId)!.instructions }),
        // An attempt is bound to its journal and its session (its try and model), whatever the block is named.
        digest: (node) => canonicalSha256({ journal: o.key, session: node.sessionId }),
      },
      { name: NODES },
    )
  }

  /**
   * The try this call of the block runs: the one it was on when `resumed` (a restart cut it), else the next one. With
   * it, what that try wrote before the restart, for the toolkit.
   */
  async begin(resumed: boolean): Promise<{ tries: number; writes: ToolkitWrites | undefined }> {
    let tries = 0
    await this.harness.commit(async (tx) => {
      const doc = await tx.doc(TriesDoc)
      if (!resumed || doc.tries === 0) doc.tries += 1
      tries = doc.tries
    }, BACKGROUND_CONTEXT)
    this.tryKey = `try-${tries}`
    const kept = resumed ? await this.harness.snapshot(WritesDoc, this.tryKey, BACKGROUND_CONTEXT) : undefined
    return { tries, writes: kept && kept.startedAt ? { startedAt: kept.startedAt, touched: [...kept.touched], made: [...kept.made] } : undefined }
  }

  /** The toolkit has what it wrote: tool calls run from now on, a call pi resumed among them. */
  start(): void {
    this.release()
  }

  /**
   * One attempt of the node (this try, on `model`), as AgentRun's node runner runs it: its record, delivered through
   * `submit`, and its conversation. Throws as the node runner does (NodeFailure: no record; the stop's reason).
   */
  async run(n: AgentAttempt): Promise<{ record: unknown; sessionId: string }> {
    const sessionId = `try-${n.tries}/${n.model.id}`
    this.attempts.set(sessionId, { model: n.model, instructions: n.instructions })
    const runner = this.nodes.on(hostScope(this.harness), withAbortSignal(n.signal, BACKGROUND_CONTEXT))
    const record = await runner.runNode({ kind: 'agent', label: n.label, system: [n.system], user: n.user, schema: n.schema, signal: n.signal, step: { sessionId, attempt: n.tries, earlierSessionIds: [] } })
    return { record, sessionId }
  }

  /** An attempt's conversation, once it has one. */
  async conversationOf(sessionId: string) {
    return (await this.harness.snapshot(NodeIndex, sessionId, BACKGROUND_CONTEXT))?.conversation ?? undefined
  }

  /**
   * What an attempt's conversation did, from the journal: its tool calls in order (each as this process saw it run, or,
   * cut by a restart or run before it, as pi recorded it), its model steps, and its tokens.
   */
  async report(sessionId: string): Promise<AgentReport> {
    const conversationId = (await this.harness.snapshot(NodeIndex, sessionId, BACKGROUND_CONTEXT))?.conversation
    if (conversationId == null) return { calls: [], iterations: 0, tokens: { input: 0, output: 0, total: 0 } }
    const entries = await Journal.entries(this.storage, conversationId)
    const out: ToolCallRecord[] = []
    const asked = new Map<string, { name: string; input: unknown; at: number }>()
    let iterations = 0
    for (const e of entries) {
      const message = (e as { model?: Array<Record<string, unknown>> }).model?.[0]
      if (!message) continue
      if (e.kind === 'pi.assistant') {
        iterations += 1
        for (const part of (message.content as Array<Record<string, unknown>>) ?? []) if (part.type === 'toolCall') asked.set(String(part.id), { name: String(part.name), input: part.arguments, at: Number(message.timestamp ?? 0) })
      } else if (e.kind === 'pi.tool-result') {
        const id = String(message.toolCallId)
        const seen = this.calls.get(id)
        if (seen) {
          out.push(seen)
          continue
        }
        const call = asked.get(id)
        const at = call?.at || Number(message.timestamp ?? 0)
        const end = Number(message.timestamp ?? at)
        const text = Journal.textOf(message.content)
        out.push({ name: call?.name ?? String(message.toolName), arguments: call?.input, ...(message.isError ? { error: text } : { result: text, summary: resultSummary(text) }), startTime: new Date(at).toISOString(), endTime: new Date(end).toISOString(), duration: Math.max(0, end - at) })
      }
    }
    const usage = await this.harness.snapshot(UsageDoc, conversationId as never, BACKGROUND_CONTEXT)
    const tokens = { input: 0, output: 0, total: 0 }
    // Input as Artifacts counted it before: every prompt token, those read from or written to the provider's cache included.
    for (const u of Object.values(usage?.models ?? {}) as unknown as Array<Record<string, number>>) {
      tokens.input += Number(u.input ?? 0) + Number(u.cacheRead ?? 0) + Number(u.cacheWrite ?? 0)
      tokens.output += Number(u.output ?? 0)
      tokens.total += Number(u.totalTokens ?? 0)
    }
    return { calls: out, iterations, tokens }
  }

  /** Lets the Harness go: what is in flight stays in the journal, for the next process to resume. */
  close(): Promise<void> {
    return this.harness.close(BACKGROUND_CONTEXT)
  }

  /** Its journal, and its Harness over it with the node runner's extension and its tools'. */
  private async openHarness(): Promise<void> {
    this.storage = await RunStorage.open(JournalConnection.shared(), this.o.key)
    const registry = createRegistry()
    registry.install(this.nodes.extension)
    registry.install(this.extension)
    if (this.computerExtension) registry.install(this.computerExtension)
    const computer = this.o.computer
    this.harness = await Harness.open(
      this.storage,
      {
        models: () => AgentModels.all(),
        registry,
        // Every conversation's environment: the run's computer, its folder the Agent's.
        ...(computer ? { env: () => computer.env } : {}),
        settings: { retry: MODEL_RETRY, restartLimit: RESTART_LIMIT },
        // Requests name no app to providers.
        identity: { attribution: null },
        onReport: (report) => console.error(`[workflows] ${this.o.label} · pi: ${report.kind}`, (report as { error?: unknown }).error ?? ''),
      },
      BACKGROUND_CONTEXT,
    )
  }

  /** One of its tools as pi runs it: logged, kept with the calls, and what it wrote kept with the try. */
  private piTool(t: AgentTool) {
    return defineTool({
      name: t.name,
      description: t.description,
      parameters: t.parameters as never,
      replay: t.replay === 'safe' ? 'safe' : 'unsafe',
      outputLimits: HOST_TOOL_OUTPUT,
      execute: async (args: unknown, api, context) => {
        // A call pi resumed after a restart runs once the toolkit has what it wrote before it.
        await this.ready
        const at = Date.now()
        const input = (args ?? {}) as Record<string, unknown>
        const record: ToolCallRecord = { name: t.name, arguments: input, startTime: new Date(at).toISOString(), endTime: '', duration: 0 }
        this.calls.set(api.callId, record)
        try {
          const answer = await t.run(input)
          record.result = answer instanceof ToolAnswer ? answer.text : answer
          record.summary = resultSummary(record.result)
          return BlockRun.answerOf(answer)
        } catch (err) {
          record.error = (err as Error).message
          return toolResult([{ type: 'text', text: record.error }], { isError: true })
        } finally {
          record.endTime = new Date().toISOString()
          record.duration = Date.now() - at
          // What it wrote is kept with the try, so a restart gives it back.
          if (t.replay !== 'safe' && this.tryKey) {
            const key = this.tryKey
            await api.commit(async (tx) => void Object.assign(await tx.doc(WritesDoc, key, null), this.o.writes()), context).catch((err) => console.error(`[workflows] ${this.o.label} · what ${t.name} wrote was not kept:`, (err as Error).message))
          }
          this.log(t.name, input, record)
        }
      },
    })
  }

  /**
   * The block's temperature and output limit on each request; each call of pi's coding tools logged as it ran (its
   * result as pi settled it, bash's output included); and a call pi answered itself (refused, unavailable, its
   * arguments invalid) kept with the calls.
   */
  private hooks() {
    const o = this.o
    const coding = new Set((o.computer?.tools ?? []).map((t) => t.name))
    const generation: Record<string, unknown> = {}
    if (o.temperature !== undefined || o.maxTokens !== undefined)
      generation.beforeProviderRequest = (request: { payload: unknown }) => ({
        payload: { ...(request.payload as object), ...(o.temperature !== undefined ? { temperature: o.temperature } : {}), ...(o.maxTokens !== undefined ? { max_tokens: o.maxTokens } : {}) },
      })
    return [
      ...(Object.keys(generation).length ? [hook(GenerationTask, generation as never)] : []),
      hook(ToolTask, {
        beforeTool: (call: { id: string; name: string }) => {
          if (coding.has(call.name)) this.started.set(call.id, Date.now())
          return undefined
        },
        afterTool: (call: { id: string; name: string; arguments?: unknown }, result: ToolExecutionResult) => {
          if (this.calls.has(call.id)) return undefined
          const at = this.started.get(call.id)
          this.started.delete(call.id)
          const now = new Date().toISOString()
          // pi's own refusal says why in its error diagnostics (harnessError), its output empty: pi reads a call's error so too.
          const why = (result.diagnostics ?? []).filter((d) => d.severity === 'error').map((d) => d.message).join('\n')
          const output = Journal.textOf(result.output)
          if (coding.has(call.name) && !(result.isError && output === '')) {
            // A call of pi's coding tools, as it ran: logged only; the Runs tab reads it from the journal.
            const from = at ?? Date.now()
            const ran: ToolCallRecord = { name: call.name, arguments: call.arguments, ...(result.isError ? { error: why || output } : { result: output, summary: resultSummary(output) }), startTime: new Date(from).toISOString(), endTime: now, duration: Date.now() - from }
            this.log(call.name, call.arguments, ran)
            return undefined
          }
          if (!result.isError) return undefined
          const record: ToolCallRecord = { name: call.name, arguments: call.arguments, error: why || output || 'refused', startTime: now, endTime: now, duration: 0 }
          this.calls.set(call.id, record)
          this.log(call.name, call.arguments, record)
          return undefined
        },
      } as never),
    ]
  }

  /** A tool call, in the server log. */
  private log(name: string, input: unknown, record: ToolCallRecord): void {
    const slug = input && typeof input === 'object' && typeof (input as { tool?: unknown }).tool === 'string' ? ` ${(input as { tool: string }).tool}` : ''
    console.log(`[workflows] ${this.o.label} · tool ${name}${slug} (${(record.duration / 1000).toFixed(1)}s): ${cut(input, 300)} → ${record.error ? `failed: ${record.error}` : record.summary}`)
  }

  /** A tool's answer as pi takes it: its text (a value as JSON), and the pictures it shows. */
  private static answerOf(answer: unknown): ToolExecutionResult {
    if (answer instanceof ToolAnswer) return { output: [{ type: 'text', text: answer.text }, ...answer.images.map((i) => ({ type: 'image' as const, data: i.data, mimeType: i.mimeType }))] } as ToolExecutionResult
    return toolResult([{ type: 'text', text: typeof answer === 'string' ? answer : (JSON.stringify(answer) ?? '') }])
  }
}
