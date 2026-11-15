/**
 * Sim's Human block, its current version (apps/sim/blocks/blocks/human_in_the_loop.ts,
 * HumanInTheLoopV2Block): the run pauses here, shows the approver the Display Data, and goes on with
 * what they fill in the Resume Form. Changed: the approver resumes it in the workflow's own page in
 * Artifacts (no separate resume page or API endpoint), and notification tools are left out for now.
 */
import type { BlockConfig } from './types.ts'

export const HumanInTheLoopBlock: BlockConfig = {
  type: 'human_in_the_loop',
  name: 'Human',
  description: 'Pause workflow execution and wait for human input',
  longDescription: 'Combines response and start functionality. Sends structured responses and allows workflow to resume from this point.',
  category: 'blocks',
  bgColor: '#10B981',
  docsLink: 'https://docs.sim.ai/workflows/blocks/human-in-the-loop',
  icon: 'HumanInTheLoopIcon',
  canvasPresentation: { typeLabel: 'Human', defaultTitle: 'Wait for Input' },
  subBlocks: [
    { id: 'builderData', title: 'Display Data', type: 'response-format', description: 'Define the structure of your response data. Use <variable.name> in field names to reference workflow variables.' },
    { id: 'inputFormat', title: 'Resume Form', type: 'input-format', description: 'Define the fields the approver can fill in when resuming' },
  ],
  outputs: {
    url: { type: 'string', description: 'Resume UI URL' },
    response: { type: 'json', description: 'Display data shown to the approver', hiddenFromDisplay: true },
    submission: { type: 'json', description: 'Form submission data from the approver', hiddenFromDisplay: true },
    resumeInput: { type: 'json', description: 'Raw input data submitted when resuming', hiddenFromDisplay: true },
    submittedAt: { type: 'string', description: 'ISO timestamp when the workflow was resumed' },
  },
}
