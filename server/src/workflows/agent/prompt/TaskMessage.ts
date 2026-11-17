/**
 * The Agent's user message, built for each run from the block: its Task, what it is given from the run (RunInput.ts),
 * its Artifacts, its apps, its files, and the heading of its answer. AgentRun's node runner ends it with the answer's
 * delivery contract and its schema (runtime/record.ts submitFooter), and the answer's words (AnswerFormat.ts) beside them.
 */
export class TaskMessage {
  constructor(
    private readonly o: {
      task: string
      /** What it is given from the run, as the Agent reads it (RunInput.text). */
      input: string
      /** The space's title. */
      space: string
      artifacts: string[]
      apps: string[]
      files?: string[]
      /** The workflow run's computer, when it has one: its folder, and what is in it now. */
      computer?: { root: string; listing: string[] }
    },
  ) {}

  text(): string {
    const o = this.o
    return [
      `# Task\n${o.task}`,
      `# This run so far\n${o.input}`,
      `# Your artifacts (in the space "${o.space}")\n${o.artifacts.length ? o.artifacts.map((a) => `- ${a}`).join('\n') : 'None: this step writes nothing in the space; it reads and answers.'}`,
      `# Your apps\n${o.apps.length ? o.apps.map((a) => `- ${a}`).join('\n') : 'None: no App block is connected to this step.'}`,
      ...(o.computer ? [`# Your computer\nThe run's folder, ${o.computer.root}, holds:\n${o.computer.listing.length ? o.computer.listing.map((l) => `- ${l}`).join('\n') : 'Nothing yet: no step has left a file here.'}`] : []),
      ...(o.files?.length ? [`# Your files\n${o.files.join('\n\n')}`] : []),
      '# Your answer',
    ].join('\n\n')
  }
}
