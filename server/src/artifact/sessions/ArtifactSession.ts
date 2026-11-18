/**
 * One session's pi conversation, working on one request: the request goes in as the conversation's input, with the
 * request's message (TurnDoc) in the same commit; pi runs it to its answer, compacting the conversation when it grows.
 * The message id is the input's request id, so the same request handed in again (after a restart) finds the input pi
 * already has, finished or still running, instead of asking twice.
 */
import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context'
import type { TextContent } from '@earendil-works/pi-ai'
import { AssistantEntry, type Conversation, type Submission } from '@earendil-works/pi-durable'
import type { ArtifactHarness } from '../runtime/ArtifactHarness.ts'
import { TurnDoc } from '../runtime/TurnDoc.ts'

/** Why a request ended without an answer, as the chat says it ("artifact couldn't finish: …"). */
const UNANSWERED: Record<string, string> = {
  turn_limit: 'it took 60 tool rounds without finishing',
  aborted: 'it was stopped',
  nothing_to_answer: 'it finished without saying anything',
  interrupted: 'Artifacts stopped while it was working, too many times',
  restart_limit: 'Artifacts stopped while it was working, too many times',
}

export class ArtifactSession {
  constructor(
    private readonly harness: ArtifactHarness,
    readonly conversation: Conversation,
  ) {}

  /** Hands the request in. */
  async send(input: string, messageId: string): Promise<Submission> {
    const id = await this.conversation.commit(async (tx) => {
      const submission = await this.conversation.submit(tx, { type: 'input', content: input, requestId: messageId })
      ;(await tx.doc(TurnDoc, this.conversation.id)).message_id = messageId
      return submission
    }, BACKGROUND_CONTEXT)
    const submission = await this.harness.submission(id)
    if (!submission) throw new Error(`pi has no submission ${id}`)
    return submission
  }

  /** Its answer once pi has one; throws why when the request ended without one. */
  async answer(submission: Submission): Promise<string> {
    const settled = await submission.wait(BACKGROUND_CONTEXT)
    if (settled.status !== 'done' || settled.type !== 'input') {
      const reason = settled.status === 'unanswered' ? settled.reason : settled.status
      const detail = settled.status === 'unanswered' && settled.detail !== undefined ? `: ${typeof settled.detail === 'string' ? settled.detail : JSON.stringify(settled.detail)}` : ''
      throw new Error(UNANSWERED[reason] ?? `${reason.replace(/_/g, ' ')}${detail}`)
    }
    const entry = await this.conversation.commit((tx) => tx.entry(AssistantEntry, settled.answer), BACKGROUND_CONTEXT)
    const message = entry?.model?.[0]
    const text = message && message.role === 'assistant' ? message.content.filter((p): p is TextContent => p.type === 'text').map((p) => p.text).join('').trim() : ''
    if (!text) throw new Error('it finished without saying anything')
    return text
  }
}
