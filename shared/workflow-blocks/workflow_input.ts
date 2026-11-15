/**
 * Sim's Workflow block (apps/sim/blocks/blocks/workflow_input.ts): runs another workflow of this space
 * from its Start block, given values for the child's Start inputs, and waits for it. Changed: the child
 * is a workflow item of the same space, picked by its item_id (Artifacts has no drafts and deployments:
 * the child runs as it is now).
 */
import type { BlockConfig } from './types.ts'

export const WorkflowInputBlock: BlockConfig = {
  type: 'workflow_input',
  name: 'Workflow',
  description: 'Execute another workflow and map variables to its Start trigger schema.',
  longDescription: 'Execute another child workflow and map variables to its Start trigger schema. Helps with modularizing workflows.',
  bestPractices: `
  - Understand the child workflow to determine the logical position of this block in the workflow.
  - Remember, that the start point of the child workflow is the Start block.
  - The child runs as it is now; a child that fails fails this block (connect its error port to recover).
  `,
  category: 'blocks',
  docsLink: 'https://docs.sim.ai/workflows/blocks/workflow',
  bgColor: '#6366F1',
  icon: 'WorkflowIcon',
  canvasPresentation: { defaultTitle: 'Workflow' },
  subBlocks: [
    { id: 'workflowId', title: 'Select Workflow', type: 'workflow-selector', placeholder: 'Search workflows...', required: true },
    { id: 'inputMapping', title: 'Inputs', type: 'input-mapping', description: "Map fields defined in the child workflow's Start block to variables/values in this workflow.", dependsOn: ['workflowId'] },
  ],
  outputs: {
    success: { type: 'boolean', description: 'Execution success status' },
    childWorkflowName: { type: 'string', description: 'Child workflow name' },
    childWorkflowId: { type: 'string', description: 'Child workflow ID' },
    result: { type: 'json', description: 'Workflow execution result' },
    error: { type: 'string', description: 'Error message' },
  },
}
