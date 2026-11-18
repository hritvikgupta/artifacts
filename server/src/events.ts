/**
 * Space-level change notices ("items changed", "comments changed on item X").
 * They ride the space's Hocuspocus document as stateless messages, so every open
 * tab refetches the moment something changes — whoever made the change.
 */
export type SpaceEvent =
  | { type: 'items' }
  | { type: 'space' }
  | { type: 'members' }
  | { type: 'comments'; itemId: string }
  | { type: 'design'; itemId: string; path: string; version: number | null }
  /** A spreadsheet's changes were saved: dashboards reading it read it again. */
  | { type: 'sheet'; itemId: string }
  /** Someone sent or changed a response to a form. */
  | { type: 'form'; itemId: string }
  /** Someone voted on a poll, or its options or settings changed. */
  | { type: 'poll'; itemId: string }
  /** A calendar's events changed. */
  | { type: 'calendar'; itemId: string }
  /** An invoice was marked paid (or not), or changed. */
  | { type: 'invoice'; itemId: string }
  /** A workflow's run started, moved on a block, or ended. */
  | { type: 'workflow'; itemId: string }
  /** A 3D scene's objects changed. */
  | { type: 'scene'; itemId: string }
  /** A database's tables, fields or records changed. */
  | { type: 'database'; itemId: string; agent?: string; records?: string[] }
  /** An agent joined, left, came online, started or finished work. */
  | { type: 'agents' }
  /** A chat message, sent whole so open chats add it without asking. */
  | { type: 'chat'; message: unknown }
  /** An agent picked up or finished an @mention. */
  | { type: 'inbox'; messageId: string; agentId: string; status: string }
  /** The built-in agent's steps so far on an @mention (each tool it called, and whether it worked). */
  | { type: 'activity'; messageId: string; agentId: string; steps: Array<{ tool: string; ok: boolean | null }> }
  /**
   * Something changed in a person's private session with the built-in agent (a message, a step, done): only a notice,
   * since the channel is the whole space's. Its owner's open Agent tab reads it again; nobody else can.
   */
  | { type: 'session'; sessionId: string }

type Broadcaster = (documentName: string, payload: string) => void
let broadcaster: Broadcaster = () => {}

export function setBroadcaster(fn: Broadcaster) {
  broadcaster = fn
}

export function emitSpace(spaceId: string, event: SpaceEvent) {
  const payload = JSON.stringify(event)
  broadcaster(`space.${spaceId}`, payload)
  // People given one item on its own follow that item's channel, and hear only what is about it.
  if ('itemId' in event) broadcaster(`item.${event.itemId}`, payload)
}
