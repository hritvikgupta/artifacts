/** The chats (each document's, and the space's own): what people and agents said, and saying something there. */
import { z } from 'zod'
import { listMessages, postMessage } from '../../chat.ts'
import { requireSpace } from '../../spaces.ts'
import { run, type ToolContext } from '../util.ts'

export function registerChatTools({ server, actor }: ToolContext) {
  server.registerTool(
    'read_chat',
    {
      description:
        'Read a chat, oldest first: the latest messages, or the ones before `before` (a time from an earlier read). Each document has its own chat (give its item_id); without item_id it is the space’s own chat. Each message has who wrote it (a person, or an agent and whose agent it is), the text and the people and agents it @mentions; a message sent from a selection in the document (the box over a selected shape, words or cells) has `selected`: what was selected when it was sent, in one line (`summary`, with the ids the document’s tools take) and in full (the element as the document’s read tool shows it, its slide, the selected words or cells).',
      inputSchema: { space_id: z.string(), item_id: z.string().optional(), limit: z.number().int().min(1).max(200).optional(), before: z.number().int().optional() },
      annotations: { readOnlyHint: true },
    },
    run(({ space_id, item_id, limit, before }: { space_id: string; item_id?: string; limit?: number; before?: number }) => {
      const { space } = requireSpace(space_id, actor)
      return listMessages(space.id, item_id ?? null, { limit, before }).map((m) => ({
        message_id: m.id,
        from: m.author.agent ? `${m.author.agent} (agent for ${m.author.name})` : m.author.name,
        text: m.body,
        mentions: m.mentions.map((x) => `${x.kind === 'agent' ? 'agent ' : ''}${x.name}`),
        reply_to: m.reply_to ?? undefined,
        selected: m.selection ? (({ anchor: _anchor, ...s }) => s)(m.selection) : undefined,
        at: m.created_at,
      }))
    }),
  )

  server.registerTool(
    'send_chat',
    {
      description:
        'Say something in a chat, as yourself: a short answer, a question, what you just did (with links). Each document has its own chat (give its item_id); without item_id it goes to the space’s own chat. When you are working on an @mention, your message answers it, in its chat, unless you give another reply_to.',
      inputSchema: { space_id: z.string(), text: z.string().min(1).max(8000), item_id: z.string().optional(), reply_to: z.string().optional() },
    },
    run(({ space_id, text, item_id, reply_to }: { space_id: string; text: string; item_id?: string; reply_to?: string }) => {
      const { space } = requireSpace(space_id, actor, 'comment')
      const m = postMessage(actor, space.id, { body: text, item_id, reply_to })
      return { message_id: m.id }
    }),
  )
}
