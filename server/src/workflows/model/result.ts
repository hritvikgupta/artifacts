/**
 * What a model request reports: its tokens, its timing (Sim's providerTiming), its tool calls in a few words, and
 * the block output's metadata (Sim's createResponseMetadata).
 */
import type { SystemModelMessage } from 'ai'
import type { BaseRequest, ModelResult, ToolCallRecord, Tokens, Usage } from './types.ts'

export const isRec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** A value as text, cut to `n` characters, for the log. */
export const cut = (v: unknown, n: number) => {
  const s = typeof v === 'string' ? v : (JSON.stringify(v) ?? '')
  return s.length > n ? `${s.slice(0, n)}… (${s.length} characters)` : s
}

/**
 * A tool result in a few words, for the log and the run record: its size, and each list in it (to three levels
 * down) with how many entries it holds, e.g. "48,210 characters; data.messages: 3". The same for any tool.
 */
export function resultSummary(result: unknown): string {
  const text = typeof result === 'string' ? result : (JSON.stringify(result) ?? '')
  let value = result
  if (typeof result === 'string')
    try {
      value = JSON.parse(result)
    } catch {
      value = undefined
    }
  const lists: string[] = []
  const walk = (v: unknown, path: string, depth: number) => {
    if (lists.length >= 6 || depth > 3) return
    if (Array.isArray(v)) lists.push(`${path || 'list'}: ${v.length}`)
    else if (isRec(v)) for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k, depth + 1)
  }
  walk(value, '', 0)
  return `${text.length.toLocaleString('en-US')} characters${lists.length ? `; ${lists.join(', ')}` : ''}`
}

export const noTokens = (): Tokens => ({ input: 0, output: 0, total: 0 })
export function addUsage(t: Tokens, u: Usage) {
  t.input += u?.inputTokens ?? 0
  t.output += u?.outputTokens ?? 0
  t.total += u?.totalTokens ?? (u?.inputTokens ?? 0) + (u?.outputTokens ?? 0)
}

/** The system messages (the AI SDK takes them as instructions) and the conversation, apart. */
export function instructionsApart(messages: BaseRequest['messages']) {
  const system = messages.filter((m): m is SystemModelMessage => m.role === 'system')
  return { instructions: system.length ? system : undefined, messages: messages.filter((m) => m.role !== 'system') }
}

/** A request's result, logged in one line: its content, the model that answered, its tokens, tool calls and timing. */
export function modelResult(req: BaseRequest, started: number, r: { content: string; tokens: Tokens; calls: ToolCallRecord[]; modelTime: number; toolsTime: number; iterations: number }): ModelResult {
  const ended = Date.now()
  console.log(`[workflows] ${req.label ?? 'workflow'} · ${req.model}: ${r.iterations} model step${r.iterations === 1 ? '' : 's'}, ${r.calls.length} tool call${r.calls.length === 1 ? '' : 's'}, ${r.tokens.input.toLocaleString('en-US')} tokens in, ${r.tokens.output.toLocaleString('en-US')} out, ${((ended - started) / 1000).toFixed(1)}s`)
  return {
    content: r.content,
    model: req.model,
    tokens: r.tokens,
    toolCalls: r.calls,
    timing: { startTime: new Date(started).toISOString(), endTime: new Date(ended).toISOString(), duration: ended - started, modelTime: r.modelTime, toolsTime: r.toolsTime, iterations: r.iterations },
  }
}

/** Sim's createResponseMetadata: the model, its tokens, the tool calls, its timing. */
export const responseMetadata = (r: ModelResult) => ({
  model: r.model,
  tokens: r.tokens,
  toolCalls: { list: r.toolCalls.map((c) => ({ ...c, result: c.result })), count: r.toolCalls.length },
  providerTiming: r.timing,
})
