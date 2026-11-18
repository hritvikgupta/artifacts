/**
 * The request a session's conversation is working on: the chat message it answers. Written in the same commit as the
 * request's input, kept with the conversation in pi's storage, so its tools know whose request it is, also when pi picks
 * a turn up again after a restart: each tool call runs with that asker's access (agents.ts builtInActor).
 */
import { defineDoc } from '@earendil-works/pi-durable'

/** `message_id`: '' before the first request. */
export const TurnDoc = defineDoc<{ message_id: string }>({
  kind: 'artifact.turn',
  version: 1,
  scope: 'conversation',
  history: 'latest',
  fork: 'initial',
  initial: () => ({ message_id: '' }),
  checkpointWhen: () => false,
})
