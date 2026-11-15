/**
 * Sim's Wait block (apps/sim/blocks/blocks/wait.ts). Kept: the in-process wait (up to 5 minutes).
 * Left out for now: Async (waits up to 30 days kept on disk), which needs a run to be stored and
 * resumed later.
 */
import type { BlockConfig } from './types.ts'

export const WaitBlock: BlockConfig = {
  type: 'wait',
  name: 'Wait',
  description: 'Pause workflow execution for a time interval',
  longDescription: 'Pauses workflow execution for a specified time interval. The wait runs in-process for up to 5 minutes.',
  bestPractices: `
  - Configure the wait amount and unit
  - Default mode runs in-process and caps at 5 minutes
  - Enter a positive number for the wait amount
  `,
  category: 'blocks',
  bgColor: '#F59E0B',
  icon: 'CirclePause',
  canvasPresentation: { defaultTitle: 'Wait' },
  docsLink: 'https://docs.sim.ai/workflows/blocks/wait',
  subBlocks: [
    { id: 'timeValue', title: 'Wait Amount', type: 'short-input', description: 'Max 5 minutes (300 seconds).', placeholder: '10', value: () => '10', required: true },
    {
      id: 'timeUnit',
      title: 'Unit',
      type: 'dropdown',
      options: [
        { label: 'Seconds', id: 'seconds' },
        { label: 'Minutes', id: 'minutes' },
      ],
      value: () => 'seconds',
      required: true,
    },
  ],
  outputs: {
    waitDuration: { type: 'number', description: 'Wait duration in milliseconds' },
    status: { type: 'string', description: 'Status of the wait block (waiting, completed, cancelled)' },
  },
}
