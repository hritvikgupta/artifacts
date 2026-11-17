/**
 * Agents on pi with a scripted model in place of OpenRouter's (pi-ai's faux provider), so a test needs no network and
 * no key: every Agent's Harness reads these models (agent/runtime/AgentModels.ts use). An Agent's run is driven as the
 * Agent block drives it (agent/AgentBlock.ts): its journal opened, its try begun, its toolkit given back what it wrote
 * before a restart, its attempt run on one model, its report read, its Harness let go.
 *
 * Import it after ARTIFACTS_DATA_DIR names the test's own folder: the journals are written in that folder's folio.db.
 */
import { createModels } from '@earendil-works/pi-ai'
import { fauxAssistantMessage, fauxProvider, fauxText, fauxThinking, fauxToolCall } from '@earendil-works/pi-ai/providers/faux'
import { AnswerFormat } from '../../../server/src/workflows/agent/prompt/AnswerFormat.ts'
import { AgentModels } from '../../../server/src/workflows/agent/runtime/AgentModels.ts'
import { BlockRun } from '../../../server/src/workflows/agent/runtime/BlockRun.ts'
import { Journal } from '../../../server/src/workflows/agent/runtime/Journal.ts'
import type { AgentTool } from '../../../server/src/workflows/agent/tools/AgentTool.ts'
import type { ToolkitWrites } from '../../../server/src/workflows/agent/tools/Toolkit.ts'

/** A message of a request's context, as the model is sent it. */
export type Sent = { role: string; content?: any; toolName?: string; toolCallId?: string; isError?: boolean; toolsAdded?: Array<{ name: string; description: string; parameters: any }>; sections?: Record<string, string> }
/** One request the scripted model was sent: the model it went to and its messages. */
export type Asked = { model: string; messages: Sent[] }
type Answer = ReturnType<typeof fauxAssistantMessage>
/** What the scripted model answers a request with: an answer, or one made from the request and its model. */
export type Turn = Answer | ((messages: Sent[], model: string) => Answer | Promise<Answer>)

export const say = (text: string) => fauxAssistantMessage(text)
export const think = (thinking: string, text: string) => fauxAssistantMessage([fauxThinking(thinking), fauxText(text)])
/** A tool call's arguments, as pi-ai types them (JSON). */
type Args = Parameters<typeof fauxToolCall>[1]
export const call = (name: string, args: Args, id?: string) => fauxAssistantMessage([fauxToolCall(name, args, id ? { id } : {})], { stopReason: 'toolUse' })
export const calls = (...list: Array<[string, Args, string?]>) => fauxAssistantMessage(list.map(([name, args, id]) => fauxToolCall(name, args, id ? { id } : {})), { stopReason: 'toolUse' })
export const submit = (record: Args) => call('submit', record)
/** An answer the provider refused to give (a content filter): pi does not retry it. */
export const refused = () => fauxAssistantMessage('', { stopReason: 'error', errorMessage: "The response was blocked by the provider's content filter" })

/** The text of a message's content. */
export const textOf = (content: unknown): string => (typeof content === 'string' ? content : Array.isArray(content) ? content.map((p) => (p?.type === 'text' ? p.text : '')).join('') : '')
/** The results of the tool calls in a request, oldest first: each tool's name and its text. */
export const toolResults = (messages: Sent[]) => messages.filter((m) => m.role === 'toolResult').map((m) => ({ name: m.toolName!, text: textOf(m.content), isError: !!m.isError }))
/** The `submit` tool a request offers the model. */
export const submitOffered = (messages: Sent[]) => messages.flatMap((m) => m.toolsAdded ?? []).find((t) => t.name === 'submit')
/** The task the request carries (its one user message from the block). */
export const taskOf = (messages: Sent[]) => textOf(messages.find((m) => m.role === 'user')?.content)

/** The scripted models (`faux-1`, `faux-2`), set as every Agent's models; each request is kept in `asked`. */
export function scriptedModels() {
  const faux = fauxProvider({ models: [{ id: 'faux-1' }, { id: 'faux-2' }] })
  const models = createModels()
  models.setProvider(faux.provider)
  AgentModels.use(models, async (id) => {
    const model = faux.getModel(id)
    if (!model) throw new Error(`There is no scripted model "${id}"`)
    return model as never
  })
  const asked: Asked[] = []
  return {
    asked,
    /** The answers the next requests get, in order, whichever model they go to. */
    script(turns: Turn[]) {
      faux.setResponses(
        turns.map((turn) => async (context: { messages: unknown }, _options: unknown, _state: unknown, model: { id: string }) => {
          const messages = JSON.parse(JSON.stringify(context.messages)) as Sent[]
          asked.push({ model: model.id, messages })
          return typeof turn === 'function' ? turn(messages, model.id) : turn
        }) as never,
      )
    },
    /** Every model's script stops: put the models back as the server has them. */
    reset: () => AgentModels.use(undefined),
  }
}

/** A toolkit's writes, as the Agent block's toolkit keeps them (agent/tools/Toolkit.ts): what its tools changed and made. */
export function writesOf(startedAt = Date.now()) {
  const w: ToolkitWrites = { startedAt, touched: [], made: [] }
  return {
    now: (): ToolkitWrites => ({ startedAt: w.startedAt, touched: [...w.touched], made: [...w.made] }),
    wrote: (id: string, made = false) => {
      if (!w.touched.includes(id)) w.touched.push(id)
      if (made && !w.made.includes(id)) w.made.push(id)
    },
    restore: (kept: ToolkitWrites) => Object.assign(w, { startedAt: kept.startedAt, touched: [...kept.touched], made: [...kept.made] }),
  }
}

/**
 * One call of an Agent block on pi, as agent/AgentBlock.ts makes it: its try begun (the one a restart cut when `resumed`),
 * what that try wrote given back, then one attempt on `model`. Returns the record, the attempt's session and report, the
 * try, and what was given back. Throws as the block's attempt does (NodeFailure). The Harness is let go either way.
 */
export async function runAgent(o: {
  runId: string
  blockId?: string
  model?: string
  user?: string
  system?: string
  /** A Response Format; none: the answer's text (AnswerFormat.TEXT). */
  schema?: Record<string, unknown>
  tools?: AgentTool[]
  writes?: ReturnType<typeof writesOf>
  resumed?: boolean
  maxTurns?: number
  signal?: AbortSignal
  /** The run's computer, as the Agent block gives it (computer/RunComputer.ts). */
  computer?: { env: import('@earendil-works/pi-durable/env').ExecutionEnv; cwd: string; tools: import('@earendil-works/pi-durable').ToolRegistration[] }
}) {
  const writes = o.writes ?? writesOf()
  const label = `test ${o.runId}`
  const run = await BlockRun.open({ key: Journal.key(o.runId, o.blockId ?? 'agent1'), label, tools: o.tools ?? [], writes: writes.now, ...(o.maxTurns ? { maxTurns: o.maxTurns } : {}), ...(o.computer ? { computer: o.computer } : {}) })
  try {
    const begun = await run.begin(!!o.resumed)
    if (begun.writes) writes.restore(begun.writes)
    run.start()
    const done = await run.run({
      tries: begun.tries,
      model: await AgentModels.model(o.model ?? 'faux-1'),
      label,
      system: o.system ?? 'You are a workflow agent.',
      user: o.user ?? '# Task\nAnswer.',
      schema: o.schema ?? AnswerFormat.TEXT,
      instructions: AnswerFormat.words(!!o.schema),
      signal: o.signal ?? new AbortController().signal,
    })
    return { ...done, tries: begun.tries, restored: begun.writes, report: await run.report(done.sessionId) }
  } finally {
    await run.close().catch(() => {})
  }
}

/** A tool of the Agent's for a test: it answers `answer` (or what `run` gives), counting its calls. */
export function testTool(name: string, o: { safe?: boolean; answer?: unknown; run?: (args: Record<string, unknown>) => Promise<unknown> } = {}) {
  const ran: Array<Record<string, unknown>> = []
  const tool: AgentTool = {
    name,
    description: `The ${name} tool.`,
    parameters: { type: 'object', additionalProperties: true },
    ...(o.safe ? { replay: 'safe' as const } : {}),
    run: async (args) => {
      ran.push(args)
      return o.run ? o.run(args) : (o.answer ?? `${name} done`)
    },
  }
  return { tool, ran }
}
