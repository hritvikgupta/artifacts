/**
 * One of the Agent's tools, as its run on pi (runtime/BlockRun.ts) installs it: its name, what the model is told of it,
 * its parameters (JSON Schema), whether a call a restart cut may run again, and what it does.
 */
export interface AgentTool {
  readonly name: string
  readonly description: string
  readonly parameters: Record<string, unknown>
  /** `safe`: it only reads, so a call a restart cut runs again; any other is answered as cut (pi's replay rule). */
  readonly replay?: 'safe'
  /** Its answer: a value (given to the model as JSON, a string as is), or a ToolAnswer with pictures. */
  run(args: Record<string, unknown>): Promise<unknown>
}
