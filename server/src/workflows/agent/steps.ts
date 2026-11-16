/**
 * An Agent's run, saved as it goes, so that a restart of Artifacts does not lose it (AgentRun keeps its agent's
 * conversation in a durable journal, pi-durable's; this is that for the AI SDK Agent). Per run and block, in order:
 *
 * - try: the block starts a try (its first, or Retry on fail's next after a failure);
 * - start: the model, the instructions and the conversation it started with (its files as base64);
 * - request: a model request, saved before it is sent; while the model answers, what it has written so far (its
 *   text and reasoning, saved at most every PARTIAL_MS), dropped once the step is saved;
 * - call: a tool call, saved before the tool runs, with its replay policy; result: what it gave back, or its error;
 * - step: each model step as it ends: its messages (the model's turn and its tool results), its text, its tokens;
 * - nudge: "You stopped without submitting", when the Agent was told to submit;
 * - delivery: where its `submit` stands (record.ts), after each submission and nudge;
 * - write: an item it created or changed;
 * - resume: Artifacts restarted while the block ran, and it went on from its saved steps.
 *
 * After a restart the Agent goes on from them (load, then loop.ts), as pi-durable does:
 * - a model request the restart cut is a failed attempt of its retries (model/retry.ts): what the model had written of
 *   it stays in the log and is not given back to it (pi-durable's aborted entry), and it is asked again after the wait;
 * - a tool call the restart cut runs again when its tool is replay-safe (it reads); any other is not sent again, and the
 *   Agent reads, as its result, that it may or may not have happened (INTERRUPTED);
 * - a call cut RESTART_LIMIT times, or a block restarted RESTART_LIMIT times in a row with nothing saved between, is
 *   not run again.
 *
 * Nothing is deleted (pi-durable's entries are never changed): when the run ends, its rows are the Agent's log, which
 * it reads in later runs with past_runs (history.ts), as transcript() renders it. They go with the run.
 */
import type { ModelMessage, ToolResultPart } from 'ai'
import { db, now } from '../../db.ts'
import { addUsage, noTokens } from '../model/result.ts'
import type { ToolCallRecord, Usage } from '../model/types.ts'
import type { DeliveryState, LastStep, OpenCall, SavedAgent } from './types.ts'

db.exec(`
CREATE TABLE IF NOT EXISTS workflow_agent_steps (
  run_id TEXT NOT NULL REFERENCES workflow_runs(id) ON DELETE CASCADE,
  block_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  kind TEXT NOT NULL,
  data TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (run_id, block_id, seq)
);
`)

/** What a tool call cut by a restart answers when it is not run again, in the Agent's conversation and in the block's record of its tool calls. */
export const INTERRUPTED =
  'Artifacts restarted while this tool call was running, so it may or may not have taken effect. Check whether it did (read what it would have changed) before you call it again.'

/** pi-durable's progress.partialIntervalMs: how often a streaming answer is saved. */
export const PARTIAL_MS = 100

type Start = { model: string; startedAt: number; instructions: SavedAgent['instructions']; messages: ModelMessage[] }
/** A model step; `rebuilt`: the turn a restart cut, as the agent was given it when it went on. */
type Step = { messages: ModelMessage[]; text: string; toolCalls: number; usage: Usage; rebuilt?: true }
type Partial = { text: string; reasoning: string }
type Call = { id: string; name: string; input: unknown; startTime: string; replay?: 'safe' }
export type Result = { id: string; result?: unknown; error?: string; endTime: string; duration: number; summary?: string }
type Row =
  | { kind: 'try'; data: Record<string, never> }
  | { kind: 'start'; data: Start }
  | { kind: 'request'; data: { partial?: Partial } }
  | { kind: 'step'; data: Step }
  | { kind: 'call'; data: Call }
  | { kind: 'result'; data: Result }
  | { kind: 'nudge'; data: { text: string } }
  | { kind: 'delivery'; data: DeliveryState }
  | { kind: 'write'; data: { id: string; made: boolean } }
  | { kind: 'resume'; data: Record<string, never> }

/** Bytes as base64 (the AI SDK reads a file part's data either way), so a message keeps as JSON. */
const asBase64 = (v: unknown) => (v instanceof Uint8Array || v instanceof ArrayBuffer ? Buffer.from(v as Uint8Array).toString('base64') : v)
function storable(messages: ModelMessage[]): ModelMessage[] {
  return messages.map((m) =>
    typeof m.content === 'string'
      ? m
      : ({ ...m, content: (m.content as Array<Record<string, unknown>>).map((p) => (p.type === 'file' ? { ...p, data: asBase64(p.data) } : p.type === 'image' ? { ...p, image: asBase64(p.image) } : p)) } as ModelMessage),
  )
}

/** The ids of the tool calls in a step's messages. */
const toolCallIds = (messages: ModelMessage[]) =>
  messages.flatMap((m) => (m.role === 'assistant' && Array.isArray(m.content) ? m.content.flatMap((p) => (p.type === 'tool-call' ? [p.toolCallId] : [])) : []))

/** A tool's result as the AI SDK gives it to the model (its createToolModelOutput, for a tool with no toModelOutput). */
export const toolOutput = (call: { result?: unknown; error?: string }): ToolResultPart['output'] =>
  call.error !== undefined ? { type: 'error-text', value: call.error } : typeof call.result === 'string' ? { type: 'text', value: call.result } : { type: 'json', value: (JSON.parse(JSON.stringify(call.result ?? null)) ?? null) as never }

/** One Agent block's saved run, in one workflow run. */
export class AgentSteps {
  private seq: number
  /** The model request going on: its partial answer is saved until its step is. */
  private request_: number | undefined

  constructor(
    readonly runId: string,
    readonly blockId: string,
  ) {
    const max = db.prepare('SELECT MAX(seq) AS seq FROM workflow_agent_steps WHERE run_id = ? AND block_id = ?').get(runId, blockId) as { seq: number | null }
    this.seq = (max.seq ?? -1) + 1
  }

  private add(row: Row): number {
    const seq = this.seq++
    db.prepare('INSERT INTO workflow_agent_steps (run_id, block_id, seq, kind, data, at) VALUES (?, ?, ?, ?, ?, ?)').run(this.runId, this.blockId, seq, row.kind, JSON.stringify(row.data), now())
    return seq
  }
  private setData(seq: number, data: unknown) {
    db.prepare('UPDATE workflow_agent_steps SET data = ? WHERE run_id = ? AND block_id = ? AND seq = ?').run(JSON.stringify(data), this.runId, this.blockId, seq)
  }

  /** The block starts a try: a restart goes on from this try alone (its first, or Retry on fail's next). */
  newTry() {
    this.add({ kind: 'try', data: {} })
  }
  /** The Agent starts its task on a model: a restart goes on from the last start (the model a fallback reached). */
  begin(start: Start) {
    this.add({ kind: 'start', data: { ...start, messages: storable(start.messages) } })
  }
  /** Artifacts restarted while the block ran: it goes on from its saved steps. */
  resumed() {
    this.add({ kind: 'resume', data: {} })
  }
  /** A model request is about to be sent; returns it, for its partial answer. */
  request(): number {
    this.request_ = this.add({ kind: 'request', data: {} })
    return this.request_
  }
  /** What the model has written so far of request `seq`, while it is the request going on. */
  partial(seq: number, partial: Partial) {
    if (seq === this.request_) this.setData(seq, { partial })
  }
  /** A step ended: it is saved, and its request's partial answer is dropped (the step holds it whole). */
  step(step: Step) {
    db.transaction(() => {
      this.add({ kind: 'step', data: { ...step, messages: storable(step.messages) } })
      if (this.request_ !== undefined) this.setData(this.request_, {})
      this.request_ = undefined
    })()
  }
  call(call: Call) {
    this.add({ kind: 'call', data: call })
  }
  result(result: Result) {
    this.add({ kind: 'result', data: result })
  }
  nudge(text: string) {
    this.add({ kind: 'nudge', data: { text } })
  }
  delivery(state: DeliveryState) {
    this.add({ kind: 'delivery', data: state })
  }
  write(id: string, made: boolean) {
    this.add({ kind: 'write', data: { id, made } })
  }

  private rows(): Array<Row & { at: number }> {
    return (db.prepare('SELECT kind, data, at FROM workflow_agent_steps WHERE run_id = ? AND block_id = ? ORDER BY seq').all(this.runId, this.blockId) as Array<{ kind: Row['kind']; data: string; at: number }>).map(
      (r) => ({ kind: r.kind, data: JSON.parse(r.data), at: r.at }) as Row & { at: number },
    )
  }

  /** Restarts in a row that found this block running with nothing saved since the one before (pi-durable's TaskRecord.restarts). */
  restartsInARow(): number {
    const rows = db.prepare('SELECT kind FROM workflow_agent_steps WHERE run_id = ? AND block_id = ? ORDER BY seq DESC').all(this.runId, this.blockId) as Array<{ kind: string }>
    const i = rows.findIndex((r) => r.kind !== 'resume')
    return i < 0 ? rows.length : i
  }

  /**
   * The saved run, rebuilt to go on from: the block's last try, from its last start (an earlier model's work in the
   * try is not gone on from, though the items it wrote count); undefined when that try had not started its model.
   */
  load(): SavedAgent | undefined {
    const all = this.rows()
    const tried = all.slice(all.findLastIndex((r) => r.kind === 'try') + 1)
    const rows = tried.slice(Math.max(0, tried.findLastIndex((r) => r.kind === 'start')))
    let start: Start | undefined
    const messages: ModelMessage[] = []
    const calls = new Map<string, ToolCallRecord>()
    // The tool calls no saved step holds yet: those of the turn a restart cut.
    const open = new Map<string, OpenCall>()
    const tokens = noTokens()
    let iterations = 0
    let toolsTime = 0
    let delivery: DeliveryState | undefined
    let last: LastStep | undefined
    // Model requests cut since the last one answered, and what the model said in the turn whose tool calls were cut.
    let cutRequests = 0
    let partial: Partial | undefined
    let said = ''
    for (const row of rows) {
      switch (row.kind) {
        case 'start':
          start = row.data
          messages.push(...row.data.messages)
          break
        case 'request':
          cutRequests += 1
          partial = row.data.partial
          break
        case 'step':
          messages.push(...row.data.messages)
          for (const id of toolCallIds(row.data.messages)) open.delete(id)
          iterations += 1
          addUsage(tokens, row.data.usage)
          last = { text: row.data.text, toolCalls: row.data.toolCalls }
          cutRequests = 0
          said = ''
          break
        case 'call': {
          // Its request was answered: these are its tool calls (a call run again after a restart is saved again).
          cutRequests = 0
          if (!open.size) said = partial?.text ?? ''
          const o = open.get(row.data.id)
          open.set(row.data.id, { id: row.data.id, name: row.data.name, input: row.data.input, replay: row.data.replay, cuts: (o?.cuts ?? 0) + 1 })
          calls.set(row.data.id, { name: row.data.name, arguments: row.data.input, startTime: row.data.startTime, endTime: '', duration: 0 })
          break
        }
        case 'result': {
          const c = calls.get(row.data.id)
          if (c) Object.assign(c, { result: row.data.result, error: row.data.error, endTime: row.data.endTime, duration: row.data.duration, summary: row.data.summary })
          const o = open.get(row.data.id)
          if (o) o.done = row.data
          toolsTime += row.data.duration
          break
        }
        case 'nudge':
          messages.push({ role: 'user', content: row.data.text })
          last = undefined
          cutRequests = 0
          break
        case 'delivery':
          delivery = row.data
          break
      }
    }
    if (!start) return undefined
    const touched = new Set<string>()
    const made = new Set<string>()
    for (const row of tried)
      if (row.kind === 'write') {
        touched.add(row.data.id)
        if (row.data.made) made.add(row.data.id)
      }
    return {
      model: start.model,
      startedAt: start.startedAt,
      instructions: start.instructions,
      messages,
      calls: [...calls],
      tokens,
      iterations,
      toolsTime,
      delivery,
      last,
      open: [...open.values()],
      said,
      cutRequests,
      writes: { startedAt: (tried.find((r) => r.kind === 'start')?.data as Start | undefined)?.startedAt ?? start.startedAt, touched: [...touched], made: [...made] },
    }
  }

  /**
   * The Agent's whole log in this run, as text, in order: each try and each model it started on, its task message,
   * every step (its reasoning, what it said, each tool call and what came back), each nudge, each restart, and what a
   * restart cut: the model's answer as far as it had written it, the tool calls running. Files are named, not given.
   */
  transcript(): string {
    const out: string[] = []
    const time = (at: number) => new Date(at).toISOString()
    let tries = 0
    let steps = 0
    let model = ''
    // The request going on and its tool calls, until a step holds them; what a restart cut of them is shown as cut.
    let request: { at: number; partial?: Partial } | undefined
    const pending = new Map<string, { call: Call; result?: Result }>()
    const names = new Map<string, string>()
    const resultLine = (id: string, r: Result) => `[tool ${r.error !== undefined ? 'error' : 'result'}] ${names.get(id) ?? 'tool'} (${id}): ${r.error ?? json(r.result)}`
    const cut = () => {
      if (request?.partial?.reasoning || request?.partial?.text || pending.size) {
        out.push(`\n## Cut by a restart (asked at ${time(request?.at ?? 0)})${pending.size ? '' : ': the model was answering, and this is as far as it had written'}`)
        if (request?.partial?.reasoning) out.push(`[reasoning]\n${request.partial.reasoning}`)
        if (request?.partial?.text) out.push(`[assistant]\n${request.partial.text}`)
        for (const [id, { call, result }] of pending) {
          out.push(`[tool call] ${call.name} (${id}) ${json(call.input)}`)
          out.push(result ? resultLine(id, result) : `[no result] ${call.name} (${id}): it was running when Artifacts restarted.`)
        }
      }
      request = undefined
      pending.clear()
    }
    for (const row of this.rows()) {
      switch (row.kind) {
        case 'try':
          cut()
          tries += 1
          if (tries > 1) out.push(`\n# Try ${tries} (${time(row.at)}): the block failed and ran again (Retry on fail); it started its task again.`)
          model = ''
          break
        case 'start':
          cut()
          out.push(`\n## ${model ? (model === row.data.model ? 'Started its task again' : 'A fallback model started its task again') : 'Started'} on ${row.data.model} (${time(row.at)})`)
          model = row.data.model
          for (const m of row.data.messages) out.push(...messageLines(m))
          break
        case 'request':
          if (request && !pending.size) cut()
          request = { at: row.at, partial: row.data.partial }
          break
        case 'step':
          for (const id of toolCallIds(row.data.messages)) pending.delete(id)
          request = undefined
          cut()
          steps += 1
          out.push(`\n## Step ${steps} (${time(row.at)})${row.data.rebuilt ? ': the turn the restart cut, as the agent read it when it went on' : ''}`)
          for (const m of row.data.messages) out.push(...messageLines(m))
          break
        case 'call':
          names.set(row.data.id, row.data.name)
          // A call of the request going on; with none going on, a cut call run again after a restart.
          if (request) pending.set(row.data.id, { call: row.data })
          else out.push(`[tool call, run again after the restart] ${row.data.name} (${row.data.id}) ${json(row.data.input)}`)
          break
        case 'result': {
          const p = pending.get(row.data.id)
          if (p) p.result = row.data
          else out.push(resultLine(row.data.id, row.data))
          break
        }
        case 'nudge':
          cut()
          out.push(`\n## Artifacts (${time(row.at)})\n${row.data.text}`)
          break
        case 'resume':
          cut()
          out.push(`\n## Artifacts restarted (${time(row.at)}); the agent went on from its saved steps`)
          break
      }
    }
    cut()
    return out.join('\n').trim()
  }
}

const json = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v ?? null))

/** A tool result's output as text (ToolResultPart's output, every kind). */
function outputText(o: ToolResultPart['output']): string {
  switch (o.type) {
    case 'text':
    case 'error-text':
      return o.value
    case 'json':
    case 'error-json':
      return json(o.value)
    case 'content':
      return o.value.map((p) => (p.type === 'text' ? p.text : `[${p.type}]`)).join('\n')
    default:
      return `[${o.type}]${'reason' in o && o.reason ? ` ${o.reason}` : ''}`
  }
}

/** One message of the conversation as log lines: who said what, each tool call and each result. */
function messageLines(m: ModelMessage): string[] {
  if (typeof m.content === 'string') return [`[${m.role}]\n${m.content}`]
  return (m.content as Array<Record<string, unknown> & { type: string }>).map((p) => {
    switch (p.type) {
      case 'text':
        return `[${m.role}]\n${p.text}`
      case 'reasoning':
        return `[reasoning]\n${p.text}`
      case 'tool-call':
        return `[tool call] ${p.toolName} (${p.toolCallId}) ${json(p.input)}`
      case 'tool-result': {
        const o = p.output as ToolResultPart['output']
        return `[tool ${o.type.startsWith('error') ? 'error' : 'result'}] ${p.toolName} (${p.toolCallId}): ${outputText(o)}`
      }
      case 'file':
        return `[file] ${p.filename ?? ''} (${p.mediaType ?? 'file'})`
      case 'image':
        return '[image]'
      default:
        return `[${p.type}]`
    }
  })
}
