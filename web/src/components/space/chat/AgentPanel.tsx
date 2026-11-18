import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ChevronDown, Plus, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { type AgentSession, api, atLeast, type ChatAnchor, type ChatMessage, type ChatPage, type Item, type Role, type SpaceDetail, sessionKey, sessionsKey } from '@/lib/api'
import { timeAgo } from '@/lib/format'
import { cn } from '@/lib/utils'
import { ChatComposer, type Outgoing } from './ChatComposer'
import { ChatEmpty, ChatThread } from './ChatPanel'

/** The session a person last had open in a space's Agent tab ('new' for a new one), kept in this browser. */
const lastKey = (spaceId: string) => `artifacts.agent-session.${spaceId}`
const readLast = (spaceId: string) => {
  try {
    return localStorage.getItem(lastKey(spaceId))
  } catch {
    return null
  }
}
const keepLast = (spaceId: string, id: string) => {
  try {
    localStorage.setItem(lastKey(spaceId), id)
  } catch {
    /* private window: it opens on the latest session next time */
  }
}

/**
 * The Agent tab: the person's own sessions with artifact in this space, one at a time, picked from the dropdown at its
 * top or started with New. Only they see them. Every message is for artifact (no @ needed), and goes with the item open
 * as it is written, so "this" is that item. A new session is made with its first message.
 */
export function AgentPanel({ detail, item, onAnchor }: {
  detail: SpaceDetail
  item: Item | null
  onAnchor?: (anchor: ChatAnchor) => void
}) {
  const { space, role, agents, items } = detail
  const queryClient = useQueryClient()
  const sessions = useQuery({ queryKey: sessionsKey(space.id), queryFn: () => api.get<AgentSession[]>(`/spaces/${space.id}/sessions`) })
  // The session open: the one picked, else the last one open here, else the latest; 'new' before a new one's first message.
  const [picked, setPicked] = useState<string | null>(() => readLast(space.id))
  const list = sessions.data ?? []
  const current = picked === 'new' ? null : (list.find((s) => s.id === picked) ?? (sessions.isSuccess ? (list[0] ?? null) : null))
  const chat = useQuery({
    queryKey: sessionKey(current?.id ?? ''),
    queryFn: () => api.get<ChatPage>(`/spaces/${space.id}/sessions/${current!.id}/messages`),
    enabled: !!current,
  })

  const pick = (id: string) => {
    setPicked(id)
    keepLast(space.id, id)
  }

  async function send(out: Outgoing) {
    try {
      const sent = { body: out.body, item_id: item?.id }
      if (!current) {
        const { session, message } = await api.post<{ session: AgentSession; message: ChatMessage }>(`/spaces/${space.id}/sessions`, sent)
        queryClient.setQueryData<ChatPage>(sessionKey(session.id), { messages: [message], inbox: [] })
        queryClient.setQueryData<AgentSession[]>(sessionsKey(space.id), (old) => [session, ...(old ?? [])])
        pick(session.id)
        return
      }
      const message = await api.post<ChatMessage>(`/spaces/${space.id}/sessions/${current.id}/messages`, sent)
      queryClient.setQueryData<ChatPage>(sessionKey(current.id), (page) =>
        page && !page.messages.some((m) => m.id === message.id) ? { ...page, messages: [...page.messages, message] } : page,
      )
    } catch (err) {
      toast.error((err as Error).message)
      throw err
    }
  }

  const canPost = atLeast(role as Role, 'comment')

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-10 shrink-0 items-center gap-1 border-b px-2">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button size="sm" variant="ghost" className="h-7 min-w-0 flex-1 justify-start gap-1 px-2 text-[13px] font-medium" aria-label="Sessions" />}
          >
            <span className="truncate">{current?.title || 'New session'}</span>
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-72">
            <DropdownMenuItem onClick={() => pick('new')}>
              <Plus /> New session
            </DropdownMenuItem>
            {list.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Your sessions in {space.title}</DropdownMenuLabel>
                  {list.map((s) => (
                    <DropdownMenuItem key={s.id} onClick={() => pick(s.id)} className="gap-2">
                      <Check className={cn('shrink-0', s.id === current?.id ? 'opacity-100' : 'opacity-0')} />
                      <span className="min-w-0 flex-1 truncate">{s.title || 'Untitled session'}</span>
                      <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{timeAgo(s.updated_at)}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button size="icon-sm" variant="ghost" className="shrink-0 text-muted-foreground" aria-label="New session" title="New session" disabled={!current} onClick={() => pick('new')}>
          <Plus />
        </Button>
      </div>
      <ChatThread
        spaceId={space.id}
        item={item}
        items={items}
        agents={agents}
        messages={current ? (chat.data?.messages ?? []) : []}
        inbox={current ? (chat.data?.inbox ?? []) : []}
        loaded={!current || chat.isSuccess}
        quotes={false}
        onAnchor={onAnchor}
        empty={
          <ChatEmpty icon={<Sparkles />} title="Ask artifact">
            It makes and changes the items of {space.title}, workflows included{item ? `, starting from ${item.title}` : ''}. Only you see this session.
          </ChatEmpty>
        }
        footer={
          canPost ? (
            // A new composer for each session: a draft does not move to another session.
            <ChatComposer
              key={current?.id ?? 'new'}
              candidates={[]}
              placeholder={item ? `Ask artifact about ${item.title}` : `Ask artifact about ${space.title}`}
              hint="Enter to send · Shift+Enter for a new line"
              onSend={send}
            />
          ) : (
            <p className="rounded-control border border-line bg-field px-3 py-2 text-center text-[12.5px] text-ink-3">Working with artifact needs comment access to the space.</p>
          )
        }
      />
    </div>
  )
}
