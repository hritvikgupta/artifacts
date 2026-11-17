/**
 * The Agent block (Sim's executor/handlers/agent/handler.ts, as Artifacts' workflow agent), run on pi as AgentRun runs a
 * workflow's agent node (runtime/BlockRun.ts): its task, what it is given from the run, its artifacts and apps
 * (tools/Toolkit.ts), its skills, its memory, its files, and the answer it owes, delivered by one `submit` call (its
 * Response Format's fields, or its text: prompt/AnswerFormat.ts).
 *
 * A block a restart of Artifacts cut (ctx.resumed) goes on in its journal: pi resumes what was in flight, and its toolkit
 * gets back what it wrote. A new try of the block (Retry on fail) starts again, in the same journal. Its journal stays
 * after the run as its log, which its later runs read with past_runs (tools/PastRunsTool.ts).
 */
import { artifactsOf, skillsOf } from '../../../../shared/workflow-blocks/index.ts'
import { type Actor } from '../../auth.ts'
import { getSpace } from '../../spaces.ts'
import { type RunDeps, structuredData } from '../blocks.ts'
import { type BlockContext, type BlockOutput, NonRetryableError } from '../engine.ts'
import { memoryKeyOf, rememberResult } from '../memory.ts'
import { responseMetadata } from '../model/result.ts'
import { fallbacksOf, modelOf, numberOr } from '../model/settings.ts'
import { BUILTIN, skillById } from '../skills.ts'
import { RunComputer } from './computer/RunComputer.ts'
import { AgentFiles } from './files/AgentFiles.ts'
import { AnswerFormat } from './prompt/AnswerFormat.ts'
import { RunInput } from './prompt/RunInput.ts'
import { SystemPrompt } from './prompt/SystemPrompt.ts'
import { TaskMessage } from './prompt/TaskMessage.ts'
import { AgentModels } from './runtime/AgentModels.ts'
import { BlockRun } from './runtime/BlockRun.ts'
import { Journal } from './runtime/Journal.ts'
import { NodeFailure } from './runtime/node-runner.ts'
import type { AgentTool } from './tools/AgentTool.ts'
import { LoadSkillTool } from './tools/LoadSkillTool.ts'
import { PastRunsTool } from './tools/PastRunsTool.ts'
import { Toolkit } from './tools/Toolkit.ts'
import { ViewFileTool } from './tools/ViewFileTool.ts'
import { WebSearchTool } from './tools/WebSearchTool.ts'

/** Sim's MAX_TOOL_ITERATIONS: the env var, else no limit. */
const MAX_TOOL_ITERATIONS = Number(process.env.MAX_TOOL_ITERATIONS) > 0 ? Number(process.env.MAX_TOOL_ITERATIONS) : undefined

/** The skills an Agent has: the ones the person attached to the step, and all it may load (Artifacts' own with them). */
type Skills = { attached: Array<{ name: string; description: string }>; all: Array<{ name: string; description: string }> }

/** The attempt that delivered the answer: its record, its session, its model. */
type Delivered = { record: unknown; sessionId: string; model: string }

export class AgentBlock {
  constructor(
    private readonly o: {
      ctx: BlockContext
      /** Who the workflow runs as. */
      actor: Actor
      spaceId: string
      deps: RunDeps
      blockId: string
      /** Who runs, for the server log (the run and the block). */
      label: string
    },
  ) {}

  /** The block's run, start to finish: its answer, the items it made or changed, and how it ran. */
  async run(): Promise<BlockOutput> {
    const { ctx, actor, spaceId, deps, blockId, label } = this.o
    const r = ctx.resolved
    const task = this.task()
    // With a Response Format, the record it owes is the format; without one, its answer's text.
    const answer = AnswerFormat.of(r.responseFormat)
    const model = modelOf(r.model)
    const skills = this.skills()
    const toolkit = await Toolkit.open({ actor, spaceId, artifacts: artifactsOf(ctx.values.artifacts), apps: deps.attachedApps(blockId) })
    try {
      const space = getSpace(spaceId)
      const files = await AgentFiles.read(r.files, spaceId)
      // The run's computer, shared by every Agent of the run (none where runs get none): its files given are put in it.
      const computer = await RunComputer.for({ runId: deps.runId, workflowId: deps.workflowId })
      if (computer && files.raw.length) await computer.put(files.raw)
      // Its own memory (memory.ts), no other Agent's: its final result is kept there when it answers, which past_runs lists.
      const memoryKey = memoryKeyOf(deps.workflowId, blockId)
      const user = new TaskMessage({
        task,
        input: this.input().text(),
        space: space?.title ?? spaceId,
        artifacts: toolkit.artifactLines,
        apps: toolkit.appLines,
        files: files.lines,
        ...(computer ? { computer: { root: computer.root, listing: await computer.listing() } } : {}),
      }).text()
      const tools = this.tools(toolkit, files, skills)

      const run = await BlockRun.open({
        key: Journal.key(deps.runId, blockId),
        label,
        tools,
        writes: () => toolkit.writes(),
        temperature: numberOr(r.temperature),
        maxTokens: numberOr(r.maxTokens),
        maxTurns: MAX_TOOL_ITERATIONS,
        ...(computer ? { computer: { env: computer.env(), cwd: computer.root, tools: computer.tools() } } : {}),
      })
      try {
        const started = Date.now()
        // The try it is on: after a restart, the one the restart cut; else a new one. Its writes come back to its toolkit.
        const { tries, writes } = await run.begin(!!ctx.resumed)
        if (writes) toolkit.restore(writes)
        run.start()
        const system = new SystemPrompt({ guide: toolkit.guide, builtin: BUILTIN, attached: skills.attached, ...(computer ? { computer: { root: computer.root } } : {}) }).text()
        const delivered = await this.deliver(run, { tries, model, system, user, answer })
        const report = await run.report(delivered.sessionId)
        const ended = Date.now()
        const toolsTime = report.calls.reduce((n, c) => n + c.duration, 0)
        console.log(`[workflows] ${label} · ${delivered.model}: ${report.iterations} model step${report.iterations === 1 ? '' : 's'}, ${report.calls.length} tool call${report.calls.length === 1 ? '' : 's'}, ${report.tokens.input.toLocaleString('en-US')} tokens in, ${report.tokens.output.toLocaleString('en-US')} out, ${((ended - started) / 1000).toFixed(1)}s`)
        const record = delivered.record as Record<string, unknown>
        const content = answer.format ? '' : String(record.content ?? '')
        const metadata = responseMetadata({ content, model: delivered.model, tokens: report.tokens, toolCalls: report.calls, timing: { startTime: new Date(started).toISOString(), endTime: new Date(ended).toISOString(), duration: ended - started, modelTime: Math.max(0, ended - started - toolsTime), toolsTime, iterations: report.iterations } })
        // The items it created or changed, from its own tool calls.
        const artifacts = toolkit.written()
        const output: BlockOutput = answer.format ? { ...record, artifacts, ...metadata } : { content, artifacts, ...metadata }
        // Its final result is kept in its own memory, once it has answered (a retried or resumed block keeps it once).
        rememberResult(spaceId, memoryKey, deps.runId, blockId, answer.format ? JSON.stringify(record) : content)
        return output
      } finally {
        await run.close().catch(() => {})
      }
    } finally {
      await toolkit.close().catch(() => {})
    }
  }

  /** Its Task: only the instruction. A block with none cannot run. */
  private task(): string {
    const t = this.o.ctx.resolved.task
    const task = typeof t === 'string' ? t.trim() : t === undefined || t === null ? '' : JSON.stringify(t)
    if (!task) throw new NonRetryableError('The agent has no task: write what this step must do under Task.')
    return task
  }

  /** The skills attached to this step (the space's own, picked on the block's Skills field), and Artifacts' built-in ones, always: load_skill loads any of them. */
  private skills(): Skills {
    const attached = skillsOf(this.o.ctx.resolved.skills)
      .map((c) => skillById(this.o.spaceId, c.skillId))
      .filter((x): x is NonNullable<typeof x> => !!x && !x.builtin)
    return { attached, all: [...BUILTIN, ...attached] }
  }

  /**
   * What it is given from the run (AgentRun's node `state`): the inputs its Inputs name, each under its name, typed; with
   * none named, the run's state: the event and every earlier answer.
   */
  private input(): RunInput {
    const { ctx, deps } = this.o
    const named = structuredData(ctx.resolved.inputs)
    if (Object.keys(named).length) return new RunInput(named)
    // A run by hand at an App event: no event came, so that App block's empty event is left out of the input.
    const handApp = deps.byHand?.type === 'app' ? deps.byHand.blockId : undefined
    return RunInput.fromRun(ctx.upstream().filter((p) => p.id !== handApp))
  }

  /**
   * Its tools: Artifacts' (scoped to the space and its artifacts), its apps', web search, past_runs, load_skill, and
   * view_file for its pictures. The ones that only read are replay-safe: a call a restart cut runs again.
   */
  private tools(toolkit: Toolkit, files: AgentFiles, skills: Skills): AgentTool[] {
    const { spaceId, deps, blockId } = this.o
    const tools: AgentTool[] = [...toolkit.tools, new WebSearchTool(), new PastRunsTool({ spaceId, workflowId: deps.workflowId, blockId, runId: deps.runId }), new LoadSkillTool(spaceId, skills.all.map((x) => x.name))]
    if (files.pictures.length) tools.push(new ViewFileTool(files.pictures))
    return tools
  }

  /**
   * Its answer, from the first model that delivers it: the block's model, then Sim's fallback models, which join on the
   * last try (the try counted in the journal, across restarts).
   */
  private async deliver(run: BlockRun, a: { tries: number; model: string; system: string; user: string; answer: AnswerFormat }): Promise<Delivered> {
    const { ctx, label } = this.o
    const fallbacks = fallbacksOf(ctx.resolved.fallbackModels, ctx.retry ? { ...ctx, retry: { attempt: a.tries, maxTries: ctx.retry.maxTries } } : ctx)
    const order = [a.model, ...fallbacks.filter((m, i, all) => m !== a.model && all.indexOf(m) === i)]
    let last: unknown
    for (const id of order) {
      try {
        const done = await run.run({ tries: a.tries, model: await AgentModels.model(id), label, system: a.system, user: a.user, schema: a.answer.schema, instructions: a.answer.instructions, signal: ctx.signal })
        return { ...done, model: id }
      } catch (err) {
        if (ctx.signal.aborted) throw err
        // It answered and did not deliver its record: it did its task, and another model would do it again.
        if (err instanceof NodeFailure && !err.unanswered) throw new NonRetryableError(err.message)
        // pi stopped it for good (a restart cut it too often, its turn limit): no model would go on.
        if (err instanceof NodeFailure && err.unanswered && err.unanswered.reason !== 'model_error') throw new NonRetryableError(err.message)
        last = err
        if (id !== order.at(-1)) console.error(`[workflows] ${label} · ${id} failed, trying the next model:`, (err as Error).message)
      }
    }
    throw last
  }
}
