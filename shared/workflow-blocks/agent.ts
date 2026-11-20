/**
 * The Agent block: Sim's Agent (apps/sim/blocks/blocks/agent.ts) as Artifacts' workflow agent. Kept from Sim:
 * Model, Files, Skills, Temperature, Max Output Tokens, Response Format, fallback models, and Sim's
 * outputs. Changed for Artifacts:
 *
 * - Task, not messages: the block holds only the instruction. The agent's base prompt is fixed (the server's
 *   workflows/agent/prompt/base-prompt.ts): an autonomous workflow agent, connected to Artifacts' MCP server and its guide.
 *   What reached the block (the event, earlier blocks' answers) is put into its prompt by itself.
 * - Artifacts, not tools: what this step creates or updates in the space (a new report, sheet, database…, or
 *   an item that exists). The agent reads any item of the space and writes only these. Its answer lists the
 *   items it made or changed (`artifacts`), for the blocks after it to check.
 * - Apps come from App blocks connected to it; web search and Artifacts' guide are always on.
 * - Memory is always on and its own: it reads the final results of its own last 5 runs (the server's
 *   workflows/memory.ts). No two Agents share one; what it gets from the other steps of a run is their answers.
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
    'The Agent does one step of the workflow on its own: it gets the task, what reached it (the event that started the run, the answers of the blocks before it), the tools of the App blocks connected to it, web search, Artifacts, and the run\'s VM when the server has a VM service (read, write, edit and bash in a Linux machine shared by every Agent of the run, with the workflow\'s Data files in files/). It creates or updates the artifacts picked here (a report, a sheet, a database…), and answers with what it made, in the Response Format\'s fields if one is set.',
  bestPractices: `
  - Task: only the instruction, in plain words, with no tags in it: it names what it works on (a value of its Inputs by name, or an earlier block by its name).
  - Inputs, chosen from what the task works on: certain values (a lead's number, a draft's subject and body) are one row each, a name and the value (e.g. lead_number = <start.lead_number>), and the agent then gets only these rows, so list every value the task needs; whole earlier answers (all the rows a step read, what every step before it found) need no rows: with none the agent gets the event and every earlier answer.
  - Artifacts: pick what this step creates or updates. The agent reads any item of the space and writes only these.
  - Apps: connect an App block to the Agent; the Agent gets that app's tools. Without one it has no apps.
  - Files to work on (a CSV, a spreadsheet): the person's Data files, set on the workflow's VM (computer.files), are in files/ of the run's folder; name them in the task by that path (files/orders.csv).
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
      description: 'Only the instruction, with no tags in it: it names what it works on, a value of its Inputs by name or an earlier block by its name. What the blocks before it give reaches the agent by itself: what its Inputs name, or, with none, the event and every earlier answer.',
    },
    {
      id: 'inputs',
      title: 'Inputs',
      type: 'response-format',
      description:
        "What this step is given from the run, as AgentRun gives an agent node its state: each input a name and its value, usually one earlier answer's field (e.g. <readtheleads.leads>). The agent gets only these, as JSON. With none, it gets the event and every earlier step's answer. Name the values the task works on here when it works on certain ones (a lead's number, a draft's subject and body), every one it needs; leave it empty when it works on whole earlier answers.",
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
