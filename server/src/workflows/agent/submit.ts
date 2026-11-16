/**
 * The `submit` tool of an Agent with a Response Format (AgentRun's node runner): its parameters are the record's
 * schema, and each call is decided against it (record.ts deliver). A rejected record is the tool's error, so the
 * agent reads it as one, with what is wrong; a delivered record, or the last attempt spent, ends the agent's run.
 */
import { dynamicTool, type JSONSchema7, jsonSchema } from 'ai'
import type { ModelTool } from '../model/types.ts'
import { deliver, deliveryTerminates, deliveryText, submitDefinition } from './record.ts'
import type { AgentRecord, DeliveryState } from './types.ts'

/** The submit tool, deciding each call on `state`; `onDelivery` hears each decision once `state` holds it. */
export function submitTool(owed: AgentRecord, state: DeliveryState, onDelivery: () => void): ModelTool {
  const shown = submitDefinition(owed)
  return {
    usageControl: 'auto',
    // AgentRun's record tool is replay-safe: a submission is decided on the delivery state, not done in the world.
    replay: 'safe',
    tool: dynamicTool({
      description: shown.description,
      inputSchema: jsonSchema(shown.parameters as JSONSchema7),
      execute: async (input) => {
        const delivery = deliver(owed.schema, state, input)
        if (delivery.status === 'rejected') state.problems = delivery.problems
        if (deliveryTerminates(delivery)) state.ended = true
        onDelivery()
        const text = deliveryText(delivery)
        if (delivery.status === 'rejected') throw new Error(text)
        return text
      },
    }),
  }
}
