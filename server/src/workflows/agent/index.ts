/**
 * The workflow Agent: one Agent block's run on pi, as AgentRun runs a workflow's agent node.
 *
 * - AgentBlock.ts   the block's run, start to finish
 * - prompt/         what the Agent reads: its system prompt, its task message, what it is given from the run, its answer's format
 * - tools/          its tools: Artifacts' and its apps' (Toolkit), web search, past_runs, load_skill, view_file
 * - files/          the files it reads
 * - runtime/        its run on pi: the Harness and AgentRun's node runner, its journal and that journal's connection, its models
 * - computer/       the workflow run's computer, shared by its Agents: its provider (Docker here, or a vendor's VMs), its record,
 *                   its folder, and pi's read, write, edit and bash working in it
 *
 * Files copied from AgentRun keep their names and say in their headers where they come from.
 */
export { AgentBlock } from './AgentBlock.ts'
export { RunComputer } from './computer/RunComputer.ts'
export { Journal } from './runtime/Journal.ts'
