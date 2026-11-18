/**
 * What artifact is doing on a request, step by step, shown under the request as it happens (agents.ts setActivity): what
 * it says before a round of tool calls ("The outline is in; now the introduction."), each tool call, and whether it
 * worked. Read from pi's own hooks on its generation and tool tasks, in the conversation that runs the request.
 */
import type { AssistantMessage } from '@earendil-works/pi-ai'
import { type ConversationId, GenerationTask, type HookRegistration, hook, ToolTask } from '@earendil-works/pi-durable'
import { setActivity, type Step } from '../../agents.ts'
import { ARTIFACT_AGENT_ID } from '../../db.ts'

/** A request being worked on: where its steps show (its chat, or its private session). */
export type LiveTurn = { spaceId: string; messageId: string; sessionId: string | null }

export class Steps {
  /** The request each conversation is working on, by conversation id. */
  private readonly live = new Map<ConversationId, LiveTurn & { steps: Step[]; rounds: number }>()

  start(conversationId: ConversationId, turn: LiveTurn): void {
    this.live.set(conversationId, { ...turn, steps: [], rounds: 0 })
  }

  end(conversationId: ConversationId): void {
    this.live.delete(conversationId)
  }

  /** pi's hooks that report them. */
  hooks(): HookRegistration[] {
    return [
      hook(GenerationTask, {
        afterResponse: (message: AssistantMessage, api) => {
          const turn = this.live.get(api.conversationId)
          if (!turn) return
          turn.rounds++
          const calls = message.content.filter((p) => p.type === 'toolCall').map((p) => p.name)
          console.log(`[artifact] ${turn.messageId} step ${turn.rounds}: ${calls.join(', ') || 'answer'} (${message.usage.input} in, ${message.usage.output} out)`)
          // Its words before a round of tool calls; the words of its last response are its answer, posted as the reply.
          const said = message.content.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join('').trim()
          if (calls.length && said) this.show(turn, { tool: '', ok: true, say: said.slice(0, 600) })
        },
      }),
      hook(ToolTask, {
        beforeTool: (call, api) => {
          const turn = this.live.get(api.conversationId)
          if (turn && !call.parent) this.show(turn, { tool: call.name, ok: null })
          return undefined
        },
        afterTool: (call, result, api) => {
          const turn = this.live.get(api.conversationId)
          const step = turn && !call.parent ? turn.steps.findLast((s) => s.tool === call.name && s.ok === null) : undefined
          if (turn && step) {
            step.ok = !result.isError
            this.publish(turn)
          }
          return undefined
        },
      }),
    ]
  }

  private show(turn: LiveTurn & { steps: Step[] }, step: Step) {
    turn.steps.push(step)
    this.publish(turn)
  }

  private publish(turn: LiveTurn & { steps: Step[] }) {
    setActivity(turn.spaceId, turn.messageId, ARTIFACT_AGENT_ID, [...turn.steps], turn.sessionId)
  }
}
