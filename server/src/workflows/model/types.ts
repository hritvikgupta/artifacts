/** The workflow's model requests: what a request takes and what it gives back (model/*, agent/*). */
import type { ModelMessage, ToolSet } from 'ai'

export type ResponseFormat = { name?: string; schema?: Record<string, unknown>; strict?: boolean }
export type ToolUse = 'auto' | 'force' | 'none'
/**
 * A tool the model is offered. `replay: 'safe'` (AgentRun's ToolDefinition.replay): a call a restart cut while it ran is
 * run again (it reads, or its effect is the same twice); any other is not, and the model is told it was cut.
 */
export type ModelTool = { tool: ToolSet[string]; usageControl: ToolUse; replay?: 'safe' }
export type ToolCallRecord = { name: string; arguments: unknown; result?: unknown; error?: string; startTime: string; endTime: string; duration: number; /** The result's size and the lists in it with their lengths (e.g. "data.messages: 3"). */ summary?: string }
export type Tokens = { input: number; output: number; total: number }
export type Usage = { inputTokens?: number; outputTokens?: number; totalTokens?: number } | undefined
export type ModelResult = {
  content: string
  model: string
  tokens: Tokens
  toolCalls: ToolCallRecord[]
  timing: { startTime: string; endTime: string; duration: number; modelTime: number; toolsTime: number; iterations: number }
  /** An Agent with a record to deliver: the record its `submit` call delivered, valid against the record's schema. */
  record?: unknown
}

export type BaseRequest = {
  model: string
  messages: ModelMessage[]
  temperature?: number
  maxTokens?: number
  signal: AbortSignal
  /** Sim's fallback models: tried once each, in order, when the request to `model` fails. */
  fallbackModels?: string[]
  /** Who asks, for the server log: the run and the block (e.g. "run_x · Read transaction"). */
  label?: string
}
/** The Router's and the Evaluator's request: one call, no tools, their response format. */
export type ModelRequest = BaseRequest & { responseFormat?: ResponseFormat }
/** Where a request is while it runs, for the log when it fails (e.g. "agent loop"). */
export type Stage = { now: string }
/** One model's attempt at a request (walkModels tries each model with it). */
export type Attempt<R extends BaseRequest> = (req: R, calls: Map<string, ToolCallRecord>, stage: Stage) => Promise<ModelResult>
