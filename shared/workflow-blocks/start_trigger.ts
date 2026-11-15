/**
 * Sim's Start block (apps/sim/blocks/blocks/start_trigger.ts). Changed: no chat or API run modes and no
 * run metadata (Artifacts runs a workflow by hand, from another workflow or an agent, or on a schedule), its
 * fixed outputs are listed here (Sim adds them in its executor), and it holds the schedule: Sim's Schedule
 * block's fields (schedule.ts), shown when "Run on a schedule" is on. A scheduled run begins here, as a run
 * by hand does, with the inputs' default values.
 */
import { SCHEDULE_FIELDS } from './schedule.ts'
import type { BlockConfig } from './types.ts'

export const StartTriggerBlock: BlockConfig = {
  type: 'start_trigger',
  triggerAllowed: true,
  name: 'Start',
  description: 'Where a run begins: by hand, from another workflow or agent, or on a schedule',
  longDescription: 'Collect structured inputs and power manual runs, runs by other workflows and agents, and scheduled runs from a single start block.',
  bestPractices: `
  - The Start block always exposes the "input" field.
  - Add custom input format fields to collect additional structured data.
  - Test manual runs by pre-filling default values inside the input format fields.
  - To run it on a timer, switch on "Run on a schedule" (schedule: true) and set its frequency and timezone; a scheduled run uses the inputs' default values.
  `,
  category: 'triggers',
  bgColor: '#34B5FF',
  docsLink: 'https://docs.sim.ai/workflows/triggers/start',
  icon: 'StartIcon',
  hideFromToolbar: false,
  subBlocks: [
    {
      id: 'inputFormat',
      title: 'Inputs',
      type: 'input-format',
      description: 'Add custom fields beyond the built-in input field.',
    },
    {
      id: 'schedule',
      title: 'Run on a schedule',
      type: 'switch',
      defaultValue: false,
      description: 'Also start this workflow by itself, on a timer, from here. Run still starts it by hand.',
    },
    ...SCHEDULE_FIELDS,
  ],
  outputs: {
    input: { type: 'string', description: 'The text the run was started with' },
  },
}
