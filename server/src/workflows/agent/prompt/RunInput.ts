/**
 * What an Agent is given from its run, as AgentRun gives an agent node its state (its node `state`, or the whole state when
 * it names none): the inputs its Inputs field names, each under its name; or, with none named, the event and every
 * earlier block's answer, each under its block's name, in the order they finished. The Agent reads it as JSON
 * (AgentRun's JSON.stringify(promptState)), under "This run so far" in its task message.
 */

/** One earlier block's answer as the Agent reads it. */
export type InputPart = { id?: string; name: string; type: string; output: Record<string, unknown> }

/** Past this many characters the input is cut (the rest is read with tools). */
const MAX_INPUT = 120_000
/** What the run adds to every answer that is not its content: left out of the next agent's input. */
const NOISE = ['model', 'tokens', 'toolCalls', 'providerTiming', 'cost', '_pauseMetadata']

export class RunInput {
  /** The run as a step with no Inputs reads it: each earlier block's answer under its name, the event first. */
  static fromRun(parts: InputPart[]): RunInput {
    return new RunInput(
      Object.fromEntries(
        parts.map((p) => [
          p.name,
          // A condition hands on the answer before it (already given) and the branch it took.
          p.type === 'condition' ? { branch: p.output.selectedTitle ?? null } : Object.fromEntries(Object.entries(p.output).filter(([k]) => !NOISE.includes(k))),
        ]),
      ),
    )
  }

  constructor(readonly given: Record<string, unknown>) {}

  /** As the Agent reads it: JSON, cut past MAX_INPUT characters. */
  text(): string {
    if (!Object.keys(this.given).length) return 'Nothing reached this step: the run started here.'
    const text = JSON.stringify(this.given, null, 2)
    return text.length <= MAX_INPUT ? text : `${text.slice(0, MAX_INPUT)}\n\n[The input is cut here: it is ${text.length} characters in all. Read the rest with your tools if the task needs it.]`
  }
}
