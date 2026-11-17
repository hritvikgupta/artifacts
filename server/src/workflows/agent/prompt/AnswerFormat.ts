/**
 * The answer an Agent owes, delivered by one `submit` call, as AgentRun's agent node delivers its record
 * (runtime/node-runner.ts): with a Response Format, its fields; without one, the answer's text (`content`, TEXT).
 */
import { responseFormatOf } from '../../../../../shared/workflow-blocks/index.ts'
import { NonRetryableError } from '../../engine.ts'
import { lintRecordRoot } from '../runtime/record.ts'

export class AnswerFormat {
  /** The answer of an Agent with no Response Format: its text, as one field. */
  static readonly TEXT: Record<string, unknown> = {
    type: 'object',
    properties: { content: { type: 'string', description: 'Your answer in plain text: what you did, what you created or changed (with links), and the result.' } },
    required: ['content'],
    additionalProperties: false,
  }

  /** What the Agent is told of its answer, beside the delivery contract (AgentRun's NodeRecord.instructions). */
  static words(format: boolean): string {
    return format
      ? 'Give it only when the whole task is done: every artifact created or updated, every sheet, document and report filled, every app action taken, and each one checked. Fill each field with what you actually did and found.'
      : 'Give it only when the whole task is done: in content, in plain text, what you did, what you created or changed (with links), and the result.'
  }

  /** The answer a block's Response Format asks for. A format that cannot be a record (AgentRun's lintRecordRoot) fails the block for good. */
  static of(responseFormat: unknown): AnswerFormat {
    const format = responseFormatOf(responseFormat)?.schema
    const unfit = format ? lintRecordRoot(format) : []
    if (unfit.length) throw new NonRetryableError(`The Response Format cannot be an answer: ${unfit.join('; ')}.`)
    return new AnswerFormat(format)
  }

  private constructor(
    /** The Response Format's JSON Schema; none: the answer is text. */
    readonly format: Record<string, unknown> | undefined,
  ) {}

  /** The JSON Schema `submit` holds the answer to. */
  get schema(): Record<string, unknown> {
    return this.format ?? AnswerFormat.TEXT
  }

  /** The words beside the delivery contract. */
  get instructions(): string {
    return AnswerFormat.words(!!this.format)
  }
}
