/**
 * The Agent block: Sim's Agent (apps/sim/blocks/blocks/agent.ts) as Artifacts' workflow agent. Kept from Sim:
 * Model, Files, Skills, Memory (its conversation ID), Temperature, Max Output Tokens, Response Format, fallback models, and Sim's
 * outputs. Changed for Artifacts:
 *
 * - Task, not messages: the block holds only the instruction. The agent's base prompt is fixed (the server's
 *   workflows/agent-prompt.ts): an autonomous workflow agent, connected to Artifacts' MCP server and its guide.
 *   What reached the block (the event, earlier blocks' answers) is put into its prompt by itself.
 * - Artifacts, not tools: what this step creates or updates in the space (a new report, sheet, database…, or
 *   an item that exists). The agent reads any item of the space and writes only these. Its answer lists the
 *   items it made or changed (`artifacts`), for the blocks after it to check.
 * - Apps come from App blocks connected to it; web search and Artifacts' guide are always on.
 * - Memory is always on (its last 20 messages, i.e. its last 10 runs) and not shown to people. Its Conversation ID
 *   is set by agents only: empty, the Agent's own memory; a name shared by several Agents, one memory for them.
 */
import { fallbackModelsSubBlock, getModelOptions, WORKFLOW_MODEL } from './models.ts'
import type { BlockConfig } from './types.ts'

/** The kinds of item an Agent can be set to create (item type, as people name it, and its guide topic). */
export const ARTIFACT_KINDS = [
  { type: 'report', label: 'Report', guide: 'reports' },
  { type: 'sheet', label: 'Sheet', guide: 'sheets' },
  { type: 'database', label: 'Database', guide: 'databases' },
  { type: 'dashboard', label: 'Dashboard', guide: 'dashboards' },
  { type: 'doc', label: 'Document', guide: 'docs' },
  { type: 'slides', label: 'Slide deck', guide: 'slides' },
  { type: 'wiki', label: 'Wiki page', guide: 'wikis' },
  { type: 'kanban', label: 'Kanban board', guide: 'kanban' },
  { type: 'calendar', label: 'Calendar', guide: 'calendar' },
  { type: 'timeline', label: 'Timeline', guide: 'timelines' },
  { type: 'diagram', label: 'Diagram', guide: 'diagrams' },
  { type: 'compare', label: 'Comparison', guide: 'compare' },
  { type: 'map', label: 'Map', guide: 'maps' },
  { type: 'form', label: 'Form', guide: 'forms' },
  { type: 'poll', label: 'Poll', guide: 'polls' },
  { type: 'invoice', label: 'Invoice', guide: 'invoices' },
] as const

export const AgentBlock: BlockConfig = {
  type: 'agent',
  name: 'Agent',
  description: 'An agent that does one task of the workflow and makes its artifacts',
  longDescription:
    'The Agent does one step of the workflow on its own: it gets the task, what reached it (the event that started the run, the answers of the blocks before it), the tools of the App blocks connected to it, web search and Artifacts. It creates or updates the artifacts picked here (a report, a sheet, a database…), and answers with what it made, in the Response Format\'s fields if one is set.',
  bestPractices: `
  - Task: only the instruction, in plain words. What the blocks before it give reaches the agent by itself; a tag such as <gmail.subject> is still allowed to point at one field.
  - Artifacts: pick what this step creates or updates. The agent reads any item of the space and writes only these.
  - Apps: connect an App block to the Agent; the Agent gets that app's tools. Without one it has no apps.
  - Response Format: the fields of the answer as a JSON Schema; later blocks read them at root level, e.g. <agent1.field>. Without it the answer is <agent1.content>. Every answer also has <agent1.artifacts>: the items it created or changed.
  `,
  docsLink: 'https://docs.sim.ai/workflows/blocks/agent',
  category: 'blocks',
  bgColor: 'var(--brand)',
  icon: 'AgentIcon',
  canvasPresentation: { defaultTitle: 'Agent' },
  subBlocks: [
    {
      id: 'task',
      title: 'Task',
      type: 'long-input',
      required: true,
      rows: 6,
      placeholder: 'What this step does, in plain words. E.g. "Go through every row of the deals sheet and write a pipeline report: totals by stage, the five biggest deals, and deals with no activity in 30 days."',
      description: 'Only the instruction. What the blocks before it give (the event, earlier answers) reaches the agent by itself.',
    },
    {
      id: 'artifacts',
      title: 'Artifacts',
      type: 'artifact-input',
      defaultValue: [],
      description: 'What this step creates or updates in this space. The agent reads any item of the space and writes only these; its answer lists what it made.',
    },
    {
      id: 'responseFormat',
      title: 'Response Format',
      type: 'code',
      placeholder: 'Enter JSON schema...',
      language: 'json',
      description: 'The fields of the agent\'s answer, as a JSON Schema: later blocks read them as <agent.field>. Without it, the answer is text (<agent.content>).',
    },
    { id: 'model', title: 'Model', type: 'combobox', placeholder: 'Type or select a model...', required: true, defaultValue: WORKFLOW_MODEL, options: getModelOptions },
    { id: 'files', title: 'Files', type: 'file-upload', placeholder: 'Upload files for the agent, or reference files from previous blocks', multiple: true, description: "Files the agent reads with its task: pictures and PDFs (and text files, inlined). Upload them, or give an earlier block's files, e.g. <start.files>." },
    { id: 'skills', title: 'Skills', type: 'skill-input', defaultValue: [], description: "This space's own skills: instructions the agent loads when its task needs them." },
    // Memory is always on (the server's workflows/memory.ts AGENT_MEMORY). Whose memory is set by agents only.
    {
      id: 'conversationId',
      title: 'Conversation ID',
      type: 'short-input',
      agentOnly: true,
      description: "Whose memory this Agent reads and adds to. Empty (the default): its own, kept for this workflow and this block. A name (e.g. sales-desk) is one memory shared by every Agent of the space given the same name; a tag (e.g. <gmail.sender>) gives one memory per value.",
    },
    { id: 'temperature', title: 'Temperature', type: 'slider', min: 0, max: 2, defaultValue: 0.3, mode: 'advanced' },
    { id: 'maxTokens', title: 'Max Output Tokens', type: 'short-input', placeholder: 'Enter max tokens (e.g., 4096)...', mode: 'advanced' },
    fallbackModelsSubBlock,
  ],
  outputs: {
    content: { type: 'string', description: 'Generated response content' },
    artifacts: { type: 'array', description: 'The items this step created or changed: [{ id, type, title, url, created }]' },
    model: { type: 'string', description: 'Model used for generation' },
    tokens: { type: 'json', description: 'Token usage statistics' },
    toolCalls: { type: 'json', description: 'Tool calls made' },
    providerTiming: { type: 'json', description: 'Provider timing information' },
  },
}
