import { useEffect, useRef, useState } from 'react'
import { type QueryClient, useQueryClient } from '@tanstack/react-query'
import type { HocuspocusProvider } from '@hocuspocus/provider'
import { type AgentStep, type ChatMessage, type ChatPage, chatKey, sessionKey, sessionsKey, type User } from '@/lib/api'
import { announceAgentWrote } from '@/lib/agentSwarm'
import { openChannel } from '@/lib/collab'

export type Presence = { user: Pick<User, 'id' | 'name' | 'color'>; itemId: string | null; clientId: number }

/** Refetches whatever another person or an agent just changed, from a channel's change notice. */
function onChange(queryClient: QueryClient, spaceId: string, payload: string) {
  const event = JSON.parse(payload) as { type: string; itemId?: string; message?: ChatMessage; messageId?: string; agentId?: string; steps?: AgentStep[]; agent?: string; records?: string[]; sessionId?: string }
  // Something changed in a private session with artifact: its owner's open Agent tab reads it again (nobody else has it).
  if (event.type === 'session' && event.sessionId) {
    queryClient.invalidateQueries({ queryKey: sessionKey(event.sessionId) })
    return void queryClient.invalidateQueries({ queryKey: sessionsKey(spaceId) })
  }
  if (event.type === 'chat' && event.message) {
    // The message itself comes along: its chat, if open, adds it without asking the server.
    const message = event.message
    queryClient.setQueryData<ChatPage>(chatKey(spaceId, message.item_id), (page) =>
      page && !page.messages.some((m) => m.id === message.id) ? { ...page, messages: [...page.messages, message] } : page,
    )
    return
  }
  // The built-in agent's steps on a request, as it takes them.
  if (event.type === 'activity' && event.messageId && event.steps) {
    const { messageId, agentId, steps } = event
    queryClient.setQueriesData<ChatPage>({ queryKey: ['chat', spaceId] }, (page) =>
      page && { ...page, inbox: page.inbox.map((e) => (e.message_id === messageId && e.agent_id === agentId ? { ...e, status: 'working', steps } : e)) },
    )
    return
  }
  if (event.type === 'inbox') return void queryClient.invalidateQueries({ queryKey: ['chat', spaceId] })
  if (event.type === 'agents') return void queryClient.invalidateQueries({ queryKey: ['space', spaceId] })
  // Any item may be one an open report reads (a sheet, a table, a dashboard, a board, a poll…): it reads its data again.
  if (event.type !== 'comments') void queryClient.invalidateQueries({ queryKey: ['report'], refetchType: 'active' })
  // A sheet's changes were saved: dashboards read their numbers again (they may read that sheet).
  if (event.type === 'sheet') {
    // Kanban boards read their cards from sheets and databases too, and polls their votes.
    queryClient.invalidateQueries({ queryKey: ['kanban'] })
    queryClient.invalidateQueries({ queryKey: ['poll'] })
    queryClient.invalidateQueries({ queryKey: ['report'] })
    return void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
  }
  // Someone sent or changed a response: the form's counts and its responses.
  if (event.type === 'form' && event.itemId) {
    queryClient.invalidateQueries({ queryKey: ['form', event.itemId] })
    return void queryClient.invalidateQueries({ queryKey: ['responses', event.itemId] })
  }
  if (event.type === 'database' && event.itemId) {
    if (event.agent && event.records?.length) announceAgentWrote({ itemId: event.itemId, records: event.records })
    queryClient.invalidateQueries({ queryKey: ['database', event.itemId] })
    queryClient.invalidateQueries({ queryKey: ['report'] })
    queryClient.invalidateQueries({ queryKey: ['kanban'] })
    queryClient.invalidateQueries({ queryKey: ['poll'] })
  }
  // Someone voted, or a poll's options changed: its counts.
  if (event.type === 'poll' && event.itemId) return void queryClient.invalidateQueries({ queryKey: ['poll', event.itemId] })
  // A workflow's run moved on.
  if (event.type === 'workflow' && event.itemId) return void queryClient.invalidateQueries({ queryKey: ['workflow', event.itemId] })
  // A calendar's events changed.
  if (event.type === 'calendar' && event.itemId) return void queryClient.invalidateQueries({ queryKey: ['calendar', event.itemId] })
  if (event.type === 'invoice' && event.itemId) return void queryClient.invalidateQueries({ queryKey: ['invoice', event.itemId] })
  // A 3D scene's objects changed.
  if (event.type === 'scene' && event.itemId) return void queryClient.invalidateQueries({ queryKey: ['scene', event.itemId] })
  if (event.type === 'design' && event.itemId) queryClient.invalidateQueries({ queryKey: ['design', event.itemId] })
  else if (event.type === 'comments') queryClient.invalidateQueries({ queryKey: ['threads', spaceId] })
  else queryClient.invalidateQueries({ queryKey: ['space', spaceId] })
  if (event.type === 'items') queryClient.invalidateQueries({ queryKey: ['threads', spaceId] })
}

/** Opens a channel and keeps the list of the others on it. */
function useChannel(name: string | null, onStateless: ((payload: string) => void) | undefined, onPeople: (people: Presence[]) => void) {
  const [provider, setProvider] = useState<HocuspocusProvider | null>(null)
  // The handlers change with every render; the channel stays open.
  const handlers = useRef({ onStateless, onPeople })
  handlers.current = { onStateless, onPeople }
  useEffect(() => {
    if (!name) return
    const p = openChannel(name, { onStateless: (payload) => handlers.current.onStateless?.(payload) })
    const awareness = p.awareness!
    const update = () => {
      const list: Presence[] = []
      awareness.getStates().forEach((state, clientId) => {
        if (clientId !== awareness.clientID && state.user) list.push({ user: state.user, itemId: state.itemId ?? null, clientId })
      })
      handlers.current.onPeople(list)
    }
    awareness.on('change', update)
    setProvider(p)
    return () => {
      awareness.off('change', update)
      p.destroy()
      setProvider(null)
      handlers.current.onPeople([])
    }
  }, [name])
  return provider
}

/**
 * Joins the space's live channel: tells others who is here and which item they have open,
 * and refetches whatever another person or an agent just changed. The open item has a channel of
 * its own too, where everyone who has it meets, including people given only that item (`guest`):
 * they are not on the space's channel, and hear only the item's changes, on its.
 */
export function useSpaceChannel(spaceId: string, me: User | null | undefined, itemId: string | null, guest = false) {
  const queryClient = useQueryClient()
  const [inSpace, setInSpace] = useState<Presence[]>([])
  const [onItem, setOnItem] = useState<Presence[]>([])
  const notice = (payload: string) => onChange(queryClient, spaceId, payload)
  const space = useChannel(me && !guest ? `space.${spaceId}` : null, notice, setInSpace)
  const item = useChannel(me && itemId ? `item.${itemId}` : null, guest ? notice : undefined, setOnItem)

  useEffect(() => {
    if (!me) return
    const state = { user: { id: me.id, name: me.name, color: me.color }, itemId }
    space?.awareness?.setLocalState(state)
    item?.awareness?.setLocalState(state)
  }, [space, item, me, itemId])

  // One entry per person, even with several tabs open or on both channels.
  const unique = [...new Map([...onItem, ...inSpace].map((p) => [p.user.id, p])).values()].filter((p) => p.user.id !== me?.id)
  return { people: unique }
}
