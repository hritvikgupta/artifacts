/**
 * The Agent block's agent: one AI SDK ToolLoopAgent with its instructions and its tools, run on the conversation
 * (memory, then this run's task). It calls its tools until it has done the whole task, then answers; that answer,
 * as the agent wrote it, is the block's. One loop, one answer: no second call, nothing taken out of it.
 *
 * - The block's model is tried first, then each fallback model (model/fallbacks.ts); each model request is retried
 *   when the provider fails (model/retry.ts).
 * - Tools left at "none" are not given. The first tool marked "force" is required until the agent has called it,
 *   then the next one, then the choice is the agent's ("auto").
 * - No step limit unless MAX_TOOL_ITERATIONS is set (Sim's). An agent stopped by that limit while still calling
 *   tools has not finished its task: the block fails and says so.
 * - With a record owed (a Response Format), as AgentRun's node runner: the agent delivers it by one `submit` call,
 *   held to the schema (submit.ts, record.ts). A rejected record goes back to the agent with what is wrong; a
 *   delivered one, or the last attempt spent, ends the loop. An agent that stops without submitting is told to
 *   (the nudge) while it has an attempt left. With none delivered, the block fails (RecordNotDelivered).
 * - The model's answer streams: each model request is saved before it is sent, and what the model has written of it
 *   is saved as it comes (steps.ts). Each tool call, each step, each nudge and each delivery is saved as it happens.
 *   After a restart the agent goes on from them, on the same model, without doing again what it did (goOn): a request
 *   the restart cut is a failed attempt and is asked again after the wait; a tool call it cut is run again when its
 *   tool only reads, else answered as cut, for the agent to check (pi-durable's rules).
 */
import { InvalidToolInputError, isLoopFinished, isStepCount, type LanguageModel, type ModelMessage, type TextStreamPart, ToolLoopAgent, type ToolSet } from 'ai'
import { RESTART_LIMIT } from '../engine.ts'
import { walkModels } from '../model/fallbacks.ts'
import { addUsage, cut, instructionsApart, isRec, modelResult, noTokens, resultSummary } from '../model/result.ts'
import { MODEL_RETRY, type RetryCarry, retryDelayMs, waitFor, workflowModel } from '../model/retry.ts'
import type { ModelResult, ModelTool, Stage, ToolCallRecord } from '../model/types.ts'
import { DELIVERY_ATTEMPTS, nudgeText, RecordNotDelivered, SUBMIT_TOOL, unparsedSubmission } from './record.ts'
import { INTERRUPTED, PARTIAL_MS, toolOutput } from './steps.ts'
import { submitTool } from './submit.ts'
import type { AgentRequest, DeliveryState, LastStep, OpenCall, SavedAgent } from './types.ts'

/** Sim's MAX_TOOL_ITERATIONS: the env var, else no limit. */
const MAX_TOOL_ITERATIONS = Number(process.env.MAX_TOOL_ITERATIONS) > 0 ? Number(process.env.MAX_TOOL_ITERATIONS) : Number.POSITIVE_INFINITY

/** One Agent run on one model: from the start, or from a saved run a restart cut. */
export class AgentLoop {
  private tokens = noTokens()
  private iterations = 0
  private toolsTime = 0
  private readonly delivery: DeliveryState
  /** The tools it has called (a forced tool is no longer forced once called). */
  private readonly used = new Set<string>()

  constructor(
    private readonly req: AgentRequest,
    private readonly calls: Map<string, ToolCallRecord>,
    private readonly stage: Stage,
    private readonly saved?: SavedAgent,
    /** The model by its id, with the retry around it (workflowModel; a test gives its own). */
    private readonly open: (id: string, label: string | undefined, carry: RetryCarry) => Promise<LanguageModel> = workflowModel,
  ) {
    this.delivery = saved?.delivery ? { ...saved.delivery } : { record: null, attempts: 0, ended: false, problems: [] }
    if (saved) {
      for (const [id, c] of saved.calls) {
        calls.set(id, c)
        this.used.add(c.name)
      }
      this.tokens = { ...saved.tokens }
      this.iterations = saved.iterations
      this.toolsTime = saved.toolsTime
    }
  }

  private get label() {
    return this.req.label ?? 'workflow'
  }

  /**
   * Its tools, each call recorded for the block's output and the log, and saved: before the tool runs (so a restart
   * while it runs is known) and when it ends.
   */
  private tracked(all: Record<string, ModelTool>) {
    const tools: ToolSet = {}
    const forced: string[] = []
    for (const [name, t] of Object.entries(all)) {
      if (t.usageControl === 'none') continue
      if (t.usageControl === 'force') forced.push(name)
      const run = t.tool.execute!
      tools[name] = {
        ...t.tool,
        execute: async (input: unknown, options: Parameters<typeof run>[1]) => {
          const at = Date.now()
          const record: ToolCallRecord = { name, arguments: input, startTime: new Date(at).toISOString(), endTime: '', duration: 0 }
          this.calls.set(options.toolCallId, record)
          this.req.steps?.call({ id: options.toolCallId, name, input, startTime: record.startTime, ...(t.replay ? { replay: t.replay } : {}) })
          try {
            const result = await run(input as never, options)
            record.result = result
            record.summary = resultSummary(result)
            return result
          } catch (err) {
            record.error = (err as Error).message
            throw err
          } finally {
            record.endTime = new Date().toISOString()
            record.duration = Date.now() - at
            this.toolsTime += record.duration
            this.req.steps?.result({ id: options.toolCallId, result: record.result, error: record.error, endTime: record.endTime, duration: record.duration, summary: record.summary })
            // Every tool call, as it ends: which tool (an app's own tool by its slug), its arguments, and what came back.
            const slug = isRec(input) && typeof input.tool === 'string' ? ` ${input.tool}` : ''
            console.log(`[workflows] ${this.label} · tool ${name}${slug} (${(record.duration / 1000).toFixed(1)}s): ${cut(input, 300)} → ${record.error ? `failed: ${record.error}` : record.summary}`)
          }
        },
      } as ToolSet[string]
    }
    return { tools, forced }
  }

  /** A cut tool call that is not run again: its result is `error`, saved so a later restart reads it as it is. */
  private answered(c: OpenCall, error: string) {
    const endTime = new Date().toISOString()
    const record = this.calls.get(c.id)
    if (record) Object.assign(record, { result: undefined, error, endTime })
    this.req.steps?.result({ id: c.id, error, endTime, duration: 0 })
    return { error }
  }

  /**
   * After a restart, before the model's next turn (pi-durable's recovery): the tool calls of the turn the restart cut
   * are answered, each with its result if it had ended, else run again if its tool is replay-safe (and it was not cut
   * RESTART_LIMIT times), else as cut (INTERRUPTED); then they join the conversation as that turn. A model request the
   * restart cut is a failed attempt: past the retries the agent fails, else it waits as after a provider failure and
   * its next request has only the retries left (`carry`).
   */
  private async goOn(saved: SavedAgent, all: Record<string, ModelTool>, tools: ToolSet, conversation: ModelMessage[], carry: RetryCarry): Promise<{ conversation: ModelMessage[]; last: LastStep | undefined }> {
    const { req } = this
    const k = saved.cutRequests
    console.log(`[workflows] ${this.label} · the agent goes on after a restart, on ${req.model}: ${saved.iterations} steps and ${saved.calls.length} tool calls kept${saved.open.length ? `; tool calls the restart cut: ${saved.open.map((c) => c.name).join(', ')}` : ''}${k ? `; model requests it cut: ${k}` : ''}`)
    if (k > MODEL_RETRY.maxRetries) throw new Error(`Artifacts restarted while the model was answering, ${k} times in a row: its ${MODEL_RETRY.maxRetries} retries are spent.`)
    if (k) {
      const ms = retryDelayMs(MODEL_RETRY, k)
      console.log(`[workflows] ${this.label} · the model request a restart cut is attempt ${k}: retry ${k}/${MODEL_RETRY.maxRetries} in ${(ms / 1000).toFixed(1)}s`)
      carry.spent = k
      await waitFor(ms, req.signal)
    }
    if (!saved.open.length) return { conversation, last: saved.last }
    const results: Array<{ result?: unknown; error?: string }> = []
    for (const c of saved.open) {
      if (c.done) results.push(c.done)
      else if (c.cuts >= RESTART_LIMIT) results.push(this.answered(c, `Tool ${c.name} was interrupted ${c.cuts} times in a row; it is not run again.`))
      else if (c.replay === 'safe' && all[c.name]?.replay === 'safe' && tools[c.name]?.execute) {
        console.log(`[workflows] ${this.label} · ${c.name} was cut by the restart and only reads: it runs again`)
        try {
          results.push({ result: await tools[c.name].execute!(c.input as never, { toolCallId: c.id, messages: conversation, abortSignal: req.signal } as never) })
        } catch (err) {
          if (req.signal.aborted) throw err
          results.push({ error: (err as Error).message })
        }
      } else results.push(this.answered(c, INTERRUPTED))
    }
    const turn: ModelMessage[] = [
      { role: 'assistant', content: [...(saved.said ? [{ type: 'text' as const, text: saved.said }] : []), ...saved.open.map((c) => ({ type: 'tool-call' as const, toolCallId: c.id, toolName: c.name, input: c.input }))] },
      { role: 'tool', content: saved.open.map((c, i) => ({ type: 'tool-result' as const, toolCallId: c.id, toolName: c.name, output: toolOutput(results[i]) })) },
    ]
    // Saved as that turn's step (its usage was lost with it), so a later restart goes on after it.
    this.iterations += 1
    req.steps?.step({ messages: turn, text: saved.said, toolCalls: saved.open.length, usage: undefined, rebuilt: true })
    return { conversation: [...conversation, ...turn], last: { text: '', toolCalls: saved.open.length } }
  }

  /**
   * Reads the agent's stream to its end: what the model writes is saved as it comes (at most every PARTIAL_MS, and at
   * once when it calls a tool), under the request its step was sent as; an error or a stop ends it.
   */
  private async consume(stream: AsyncIterable<TextStreamPart<ToolSet>>, requests: Array<number | undefined>) {
    const steps = this.req.steps
    let seq: number | undefined
    let partial = { text: '', reasoning: '' }
    let timer: ReturnType<typeof setTimeout> | undefined
    const save = () => {
      clearTimeout(timer)
      timer = undefined
      if (seq !== undefined) steps?.partial(seq, partial)
    }
    try {
      for await (const part of stream) {
        switch (part.type) {
          case 'start-step':
            clearTimeout(timer)
            timer = undefined
            seq = requests.shift()
            partial = { text: '', reasoning: '' }
            break
          case 'text-delta':
            partial.text += part.text
            timer ??= setTimeout(save, PARTIAL_MS)
            break
          case 'reasoning-delta':
            partial.reasoning += part.text
            timer ??= setTimeout(save, PARTIAL_MS)
            break
          case 'tool-call':
            save()
            break
          case 'finish-step':
            clearTimeout(timer)
            timer = undefined
            break
          case 'error':
            throw part.error
          case 'abort':
            throw this.req.signal.reason ?? new Error('The run was stopped.')
        }
      }
    } finally {
      clearTimeout(timer)
    }
  }

  async run(): Promise<ModelResult> {
    const { req, saved, delivery } = this
    const started = saved?.startedAt ?? Date.now()
    const owed = req.record
    const steps = req.steps
    const all: Record<string, ModelTool> = { ...req.tools }
    if (owed) all[SUBMIT_TOOL] = submitTool(owed, delivery, () => steps?.delivery(delivery))
    const { tools, forced } = this.tracked(all)

    const start = instructionsApart(req.messages)
    const instructions = saved ? saved.instructions : start.instructions
    let conversation: ModelMessage[] = saved ? saved.messages : start.messages
    // The attempts its next model request has spent (cut by restarts), for the retry (model/retry.ts).
    const carry: RetryCarry = { spent: 0 }
    let last: LastStep | undefined
    if (saved) ({ conversation, last } = await this.goOn(saved, all, tools, conversation, carry))
    else steps?.begin({ model: req.model, startedAt: started, instructions, messages: conversation })
    // The requests saved and not yet streaming, in order (each step's own: its partial answer is saved under it).
    const requests: Array<number | undefined> = []

    const agent = new ToolLoopAgent({
      model: await this.open(req.model, req.label, carry),
      instructions,
      tools,
      temperature: req.temperature,
      maxOutputTokens: req.maxTokens,
      // The model's retries are model/retry.ts's.
      maxRetries: 0,
      toolChoice: 'auto',
      // Sim: the first forced tool not yet used is required; when none is left, auto.
      prepareStep: ({ steps: done }) => {
        for (const s of done) for (const c of s.toolCalls) this.used.add(c.toolName)
        // The request is saved before it is sent: a restart while the model answers finds it cut.
        requests.push(steps?.request())
        if (!forced.length) return undefined
        const left = forced.filter((n) => !this.used.has(n))
        return { toolChoice: left.length ? { type: 'tool' as const, toolName: left[0] } : ('auto' as const) }
      },
      stopWhen: [Number.isFinite(MAX_TOOL_ITERATIONS) ? isStepCount(MAX_TOOL_ITERATIONS + 1) : isLoopFinished(), () => delivery.ended],
      // A submit whose arguments are not JSON reaches the tool as their text, and is decided (and counted) there.
      repairToolCall: async ({ toolCall, error }) => (owed && toolCall.toolName === SUBMIT_TOOL && InvalidToolInputError.isInstance(error) ? { ...toolCall, input: JSON.stringify(unparsedSubmission(toolCall.input)) } : null),
      onStepEnd: (step) => {
        this.iterations += 1
        addUsage(this.tokens, step.usage)
        try {
          steps?.step({ messages: step.response.messages, text: step.text, toolCalls: step.toolCalls.length, usage: step.usage })
        } catch (err) {
          console.error(`[workflows] ${this.label} · the agent's step was not saved:`, (err as Error).message)
        }
      },
    })

    this.stage.now = 'agent loop'
    for (;;) {
      // The model's turn: at the start, after a nudge, and after a restart that left it tool results to read.
      if (!last || (last.toolCalls > 0 && !delivery.ended)) {
        requests.length = 0
        const r = await agent.stream({ messages: conversation, abortSignal: req.signal })
        await this.consume(r.fullStream, requests)
        const [messages, done, text] = await Promise.all([r.responseMessages, r.steps, r.text])
        conversation = [...conversation, ...messages]
        last = { text, toolCalls: done.at(-1)?.toolCalls.length ?? 0 }
      }
      // It stopped with the record still owed and an attempt left: it is told to submit, and goes on (each nudge one attempt).
      if (!owed || delivery.ended || last.toolCalls || delivery.attempts >= DELIVERY_ATTEMPTS) break
      delivery.attempts += 1
      console.log(`[workflows] ${this.label} · the agent stopped without submitting: told to (${delivery.attempts}/${DELIVERY_ATTEMPTS})`)
      const nudge = nudgeText(owed.label)
      steps?.delivery(delivery)
      steps?.nudge(nudge)
      conversation = [...conversation, { role: 'user', content: nudge }]
      last = undefined
    }
    if (!delivery.ended && last.toolCalls) throw new Error(`The agent reached its limit of ${MAX_TOOL_ITERATIONS} tool steps before it finished its task.`)
    if (owed && delivery.record == null) {
      const spent = delivery.attempts >= DELIVERY_ATTEMPTS
      throw new RecordNotDelivered(`The agent did not submit ${owed.label} (${spent ? 'its delivery attempts are spent' : 'it ended its run without a record'})${delivery.problems.length ? `; its last submission: ${delivery.problems.join('; ')}` : ''}.`)
    }
    console.log(`[workflows] ${this.label} · the agent's final answer: ${owed ? cut(delivery.record, 800) : last.text ? cut(last.text, 800) : '(empty)'}`)
    const result = modelResult(req, started, { content: last.text, tokens: this.tokens, calls: [...this.calls.values()], modelTime: Date.now() - started - this.toolsTime, toolsTime: this.toolsTime, iterations: this.iterations })
    return owed ? { ...result, record: delivery.record } : result
  }
}

/**
 * The Agent block's agent across its models (walkModels). A run a restart cut goes on with the model it was on
 * (the block's model or one of its fallback models), then the models after that one; a model after it starts the
 * task again, as a fallback model always does.
 */
export function runAgent(req: AgentRequest) {
  const order = [req.model, ...(req.fallbackModels ?? [])]
  const at = req.resume ? order.indexOf(req.resume.model) : -1
  let resume = at < 0 ? undefined : req.resume
  const first = at > 0 ? { ...req, model: order[at], fallbackModels: order.slice(at + 1) } : req
  return walkModels(first, (q, calls, stage) => {
    const goOn = resume?.model === q.model ? resume : undefined
    resume = undefined
    return new AgentLoop(q, calls, stage, goOn).run()
  })
}
