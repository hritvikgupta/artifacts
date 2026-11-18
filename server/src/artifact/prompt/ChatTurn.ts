/**
 * The input of one request, as artifact reads it: where it is (the space, and the item: the chat's in a team chat, the
 * one the person has open in a private session), what was said since it last read, who asks with what access, and what
 * they had selected. Its earlier turns in the session come before it in the conversation.
 */
import type { Mention } from '../../agents.ts'
import type { ChatMessage } from '../../chat.ts'
import { PUBLIC_URL } from '../../mcp/util.ts'
import { selectionForPrompt } from '../../selection.ts'

const stamp = (t: number) => `${new Date(t).toISOString().slice(0, 16).replace('T', ' ')} UTC`

const space = (m: Mention) => `the Artifacts space "${m.space.title}" (space_id ${m.space.id}, ${PUBLIC_URL}/s/${m.space.id})`
const item = (m: Mention) => (m.item ? `"${m.item.title}" (${m.item.type}, item_id ${m.item.id}, ${PUBLIC_URL}/s/${m.space.id}/${m.item.id})` : '')
const access = (m: Mention) => `You can do only what ${m.from.name} may do here (${m.from.role === 'owner' ? 'edit' : m.from.role}).`

function lines(said: ChatMessage[], m: Mention) {
  const out: string[] = []
  for (const x of said) {
    out.push(`[${stamp(x.created_at)}] ${x.author.agent ? `${x.author.agent} (${x.author.name}'s agent)` : x.author.name}: ${x.body}`)
    if (x.selection && x.id !== m.message.id) out.push(`  (sent with this selected: ${x.selection.summary})`)
  }
  return out
}

export class ChatTurn {
  /** An @mention in a team chat (a document's, or the space's own). */
  static team(m: Mention, said: ChatMessage[]): string {
    const where = m.item ? `the chat of ${item(m)}` : `the space's own chat (not about one document)`
    const out = [`In ${where}, in ${space(m)}, since you last read it, oldest first:`, '', ...lines(said, m)]
    out.push('', `${m.from.name} (${m.from.role} access) @mentioned you in the last message: work on it now. ${access(m)}`)
    if (m.item) {
      out.push(
        '',
        `This was asked in the chat of "${m.item.title}" (item_id ${m.item.id}): that item is what the request is about. Change, restyle, reformat or convert it in place with its item_id, so ${m.from.name} watches it change. Do not make another item for it: create a new one only when the request asks for a new, separate or second item or a copy by name.`,
      )
    }
    if (m.selection && m.item) out.push('', `${m.from.name} sent it with this selected in "${m.item.title}"; that is what "this" or "it" in the request means: ${selectionForPrompt(m.selection)}`)
    return out.join('\n')
  }

  /** A message in a person's private session (the Agent tab): for artifact, asked or not. */
  static session(m: Mention, said: ChatMessage[]): string {
    const out = [`${m.from.name} (${m.from.role} access), in their private session with you in ${space(m)}, wrote, oldest first:`, '', ...lines(said, m)]
    out.push('', `Work on the last message now. ${access(m)}`)
    out.push(
      '',
      m.item
        ? `${m.from.name} has ${item(m)} open as they write: when the request says this, it or here, or names no other item, it means that item; change it in place with its item_id, so they watch it change. Create a new item only when the request asks for a new, separate or second item or a copy by name.`
        : `${m.from.name} has no item open as they write: they are on the space itself.`,
    )
    if (m.selection && m.item) out.push('', `They sent it with this selected in "${m.item.title}"; that is what "this" or "it" in the request means: ${selectionForPrompt(m.selection)}`)
    return out.join('\n')
  }
}
