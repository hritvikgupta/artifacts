/**
 * Sim's Response block (apps/sim/blocks/blocks/response.ts): the workflow's result, and an exit point
 * (when it runs, the run ends with it). Changed: no status code or headers, since an Artifacts run is not
 * an HTTP request; its data is what the run returns and shows.
 */
import type { BlockConfig } from './types.ts'

export const ResponseBlock: BlockConfig = {
  type: 'response',
  name: 'Response',
  description: 'Send structured API response',
  longDescription: 'Integrate Response into the workflow. Can send build or edit structured responses into a final workflow response.',
  docsLink: 'https://docs.sim.ai/workflows/blocks/response',
  bestPractices: `
  - Prefer the builder mode over the editor mode.
  - The Response block is an exit point. When it executes, the workflow stops and the response is returned immediately.
  - Multiple Response blocks can be placed on different branches (e.g. after a Router or Condition). The first one to execute determines the response and ends the workflow.
  `,
  category: 'blocks',
  bgColor: '#2F55FF',
  icon: 'ResponseIcon',
  canvasPresentation: { defaultTitle: 'Response' },
  subBlocks: [
    {
      id: 'dataMode',
      title: 'Response Data Mode',
      type: 'dropdown',
      options: [
        { label: 'Builder', id: 'structured' },
        { label: 'Editor', id: 'json' },
      ],
      value: () => 'structured',
      description: 'Choose how to define your response data structure',
    },
    {
      id: 'builderData',
      title: 'Response Structure',
      type: 'response-format',
      condition: { field: 'dataMode', value: 'structured' },
      description: 'Define the structure of your response data. Use <variable.name> in field names to reference workflow variables.',
    },
    {
      id: 'data',
      title: 'Response Data',
      type: 'code',
      placeholder: '{\n  "message": "Hello world"\n}',
      language: 'json',
      condition: { field: 'dataMode', value: 'json' },
      description: 'Data that will be sent as the response body. Use <variable.name> to reference workflow variables.',
    },
  ],
  outputs: {
    data: { type: 'json', description: 'Response data' },
  },
}
