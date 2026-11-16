/** The Agent block's request and what an Agent saved of its run (agent/steps.ts), to go on after a restart. */
import type { ModelMessage, SystemModelMessage } from 'ai'
import type { BaseRequest, ModelTool, ToolCallRecord, Tokens } from '../model/types.ts'
import type { RecordState } from './record.ts'
import type { AgentSteps, Result } from './steps.ts'
import type { ToolkitWrites } from './tools.ts'

/** The record an Agent with a Response Format owes: the format's schema, delivered by one `submit` call (record.ts), and how the model is told what it delivers. */
export type AgentRecord = { schema: Record<string, unknown>; label: string }

/** Where an Agent's delivery stands: the record and the attempts (RecordState), whether its run is over, the last rejection's problems. */
export type DeliveryState = RecordState & { ended: boolean; problems: string[] }

/** The model's last step: its text, and how many tool calls it made (none: the model answered and its turn is over). */
export type LastStep = { text: string; toolCalls: number }

/** A tool call of the turn a restart cut: how often it was cut (each run of it is saved once), and its result if it ended. */
export type OpenCall = { id: string; name: string; input: unknown; replay?: 'safe'; cuts: number; done?: Result }

/**
 * An Agent's run as it was saved, rebuilt (AgentSteps.load): enough to go on from where a restart cut it, on the
 * same model, without doing again what it did.
 */
export type SavedAgent = {
  model: string
  startedAt: number
  instructions: SystemModelMessage[] | undefined
  /** The conversation to go on from: its start, every step and nudge (the turn a restart cut is `open`). */
  messages: ModelMessage[]
  /** Every tool call so far, for the block's output; one the restart cut has its error say so. */
  calls: Array<[string, ToolCallRecord]>
  tokens: Tokens
  iterations: number
  toolsTime: number
  delivery: DeliveryState | undefined
  /** The model's last step, when the conversation ends with it; undefined when it ends with the task or a nudge. */
  last: LastStep | undefined
  /** The tool calls of the turn a restart cut, in order, and what the model said in that turn before them. */
  open: OpenCall[]
  said: string
  /** Model requests a restart cut since the last one that was answered: each one a failed attempt (model/retry.ts). */
  cutRequests: number
  writes: ToolkitWrites
}

/** The Agent's request: its tools, the record it owes (with a Response Format), where its steps are saved, and the saved run it goes on from. */
export type AgentRequest = BaseRequest & {
  tools: Record<string, ModelTool>
  record?: AgentRecord
  /** Where each step is saved as it ends (agent/steps.ts). */
  steps?: AgentSteps
  /** A run a restart cut: the Agent goes on from it, on its model. */
  resume?: SavedAgent
}
