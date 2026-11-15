/** Sim's Note block (apps/sim/blocks/blocks/note.ts): text on the canvas for the people reading it; it never runs. */
import type { BlockConfig } from './types.ts'

export const NoteBlock: BlockConfig = {
  type: 'note',
  name: 'Note',
  description: 'Add contextual annotations directly onto the workflow canvas.',
  longDescription: 'Use Note blocks to document decisions, share instructions, or leave context for collaborators directly on the workflow canvas. Notes support Markdown rendering.',
  category: 'blocks',
  bgColor: '#F59E0B',
  icon: 'NoteIcon',
  subBlocks: [
    { id: 'content', type: 'long-input', rows: 8, placeholder: 'Add context or instructions for collaborators...', description: 'Write your note using Markdown.' },
    { id: 'color', type: 'short-input', defaultValue: 'carbon', hidden: true },
  ],
  outputs: {},
}
