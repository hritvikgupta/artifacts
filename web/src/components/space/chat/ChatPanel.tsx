import { Fragment, useEffect, useMemo, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, Check, CornerDownRight, Loader2, MessagesSquare, X } from 'lucide-react'
import { toast } from 'sonner'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { AgentAvatar } from '@/components/space/AgentAvatar'
import { ChatComposer, type Outgoing } from './ChatComposer'
import { MessageBody, MessageLine } from './MessageBody'
import type { Candidate } from './MentionList'
import { AGENT_KIND_LABEL, type AgentStep, api, atLeast, type ChatMessage, type ChatPage, chatKey, type InboxEntry, type Item, type Role, type SpaceDetail } from '@/lib/api'
import { initials } from '@/lib/format'
import { cn } from '@/lib/utils'

/** Messages from the same author within this long sit under one name, as in Slack. */
const GROUP_MS = 5 * 60_000

const time = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const day = (t: number) => {
  const d = new Date(t)
  const today = new Date()
  const yesterday = new Date(Date.now() - 86400_000)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })
}

function Face({ message }: { message: ChatMessage }) {
  if (message.author.agent) return <AgentAvatar className="size-8" />
  return (
    <Avatar className="size-8">
      <AvatarFallback style={{ background: message.author.color, color: 'white' }} className="text-[11px] font-medium">{initials(message.author.name)}</AvatarFallback>
    </Avatar>
  )
}

/** The tools an agent has called on a request so far (the latest few), each with whether it worked. */
function Steps({ steps }: { steps: AgentStep[] }) {
  const shown = steps.slice(-6)
  const earlier = steps.length - shown.length
  return (
    <ol className="mt-1 ml-1.5 space-y-0.5 border-l border-violet-200 pl-2.5 text-[11px] text-muted-foreground">
      {earlier > 0 && <li>{earlier === 1 ? '1 earlier step' : `${earlier} earlier steps`}</li>}
      {shown.map((s, i) => (
        <li key={earlier + i} className="flex items-center gap-1.5">
          {s.ok === null ? <Loader2 className="size-3 animate-spin" /> : s.ok ? <Check className="size-3 text-emerald-600" /> : <X className="size-3 text-destructive" />}
          {s.tool.charAt(0).toUpperCase() + s.tool.slice(1).replace(/_/g, ' ')}
        </li>
      ))}
    </ol>
  )
}

/** Under a person's @mention: where each agent they asked stands, and the built-in agent's steps as it takes them. */
function MentionStatus({ message, inbox, agents }: { message: ChatMessage; inbox: InboxEntry[]; agents: SpaceDetail['agents'] }) {
  const asked = message.mentions.filter((m) => m.kind === 'agent')
  if (message.author.agent || !asked.length) return null
  return (
    <div className="mt-1 space-y-0.5">
      {asked.map((m) => {
        const entry = inbox.find((e) => e.message_id === message.id && e.agent_id === m.id)
        const agent = agents.find((a) => a.id === m.id)
        if (!entry || entry.status === 'done') return null
        if (entry.status === 'working') {
          return (
            <div key={m.id} className="text-xs text-violet-700">
              <div className="flex items-center gap-1.5">
                <Loader2 className="size-3 animate-spin" /> {m.name} is working on it…
              </div>
              {entry.steps.length > 0 && <Steps steps={entry.steps} />}
            </div>
          )
        }
        if (entry.status === 'failed') {
          return (
            <div key={m.id} className="flex items-center gap-1.5 text-xs text-destructive">
              <AlertCircle className="size-3" /> {m.name} couldn’t finish{entry.note ? `: ${entry.note}` : '.'}
            </div>
          )
        }
        return (
          <div key={m.id} className="text-xs text-muted-foreground">
            {agent && agent.status !== 'offline'
              ? `${m.name} has it and will start shortly.`
              : `${m.name} is offline: it will pick this up when ${agent?.owner.name ?? 'its owner'}’s Artifacts helper is running.`}
          </div>
        )
      })}
    </div>
  )
}

/**
 * A document's chat (or the space's own, with no document open): everyone in the space and their
 * agents, like a group chat about it. An @mention hands an
 * agent the request; its status shows under the message until it answers.
 */
export function ChatPanel({ detail, item, meId }: { detail: SpaceDetail; item: Item | null; meId: string }) {
  const { space, role, members, agents, items } = detail
  const queryClient = useQueryClient()
  const key = chatKey(space.id, item?.id ?? null)
  const chat = useQuery({ queryKey: key, queryFn: () => api.get<ChatPage>(`/spaces/${space.id}/messages?limit=100${item ? `&item=${item.id}` : ''}`) })
  const scroller = useRef<HTMLDivElement>(null)
  const messages = chat.data?.messages ?? []
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages])
  const itemsById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])

  // New messages, and an agent's new steps, scroll into view.
  const steps = chat.data?.inbox.reduce((n, e) => n + e.steps.length, 0) ?? 0
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, steps])

  const candidates: Candidate[] = useMemo(
    () => [
      ...agents.map((a) => ({
        id: a.id,
        kind: 'agent' as const,
        label: a.name,
        detail: a.kind === 'artifact' ? 'Artifacts agent · works with your access' : `${a.owner.id === meId ? 'Your' : `${a.owner.name}’s`} ${AGENT_KIND_LABEL[a.kind]}`,
        status: a.status,
      })),
      ...members.filter((m) => m.id !== meId).map((m) => ({ id: m.id, kind: 'user' as const, label: m.name, detail: m.email, color: m.color })),
    ],
    [agents, members, meId],
  )

  async function send(out: Outgoing) {
    try {
      const message = await api.post<ChatMessage>(`/spaces/${space.id}/messages`, { ...out, item_id: item?.id })
      queryClient.setQueryData<ChatPage>(key, (page) =>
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
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {chat.isSuccess && !messages.length && (
          <div className="px-4 py-12 text-center">
            <MessagesSquare className="mx-auto size-6 text-muted-foreground" />
            <p className="mt-2 text-sm font-medium">{item ? `Chat about ${item.title}` : `Chat about ${space.title}`}</p>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {agents.length ? `Everyone in the space can read it. Type @ to mention someone, or ask @${agents[0].name} to do something.` : 'Everyone in the space can read it. Type @ to mention someone.'}
            </p>
          </div>
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1]
          const newDay = !prev || day(prev.created_at) !== day(m.created_at)
          const sameAuthor = prev && !newDay && prev.author.id === m.author.id && prev.author.agent_id === m.author.agent_id && m.created_at - prev.created_at < GROUP_MS && !m.reply_to
          const replyTo = m.reply_to ? byId.get(m.reply_to) : null
          return (
            <Fragment key={m.id}>
              {newDay && (
                <div className="my-3 flex items-center gap-3 text-[11px] font-medium text-muted-foreground">
                  <span className="h-px flex-1 bg-border" />
                  {day(m.created_at)}
                  <span className="h-px flex-1 bg-border" />
                </div>
              )}
              <div className={cn('group flex gap-2.5 rounded-lg px-1.5', sameAuthor ? 'py-0.5' : 'mt-2 py-1')}>
                <div className="w-8 shrink-0">{!sameAuthor && <Face message={m} />}</div>
                <div className="min-w-0 flex-1">
                  {replyTo && (
                    <div className="mb-0.5 flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                      <CornerDownRight className="size-3 shrink-0" />
                      <span className="shrink-0 font-medium">{replyTo.author.agent ?? replyTo.author.name}</span>
                      <span className="truncate">
                        <MessageLine body={replyTo.body} />
                      </span>
                    </div>
                  )}
                  {!sameAuthor && (
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-[13px] font-semibold">{m.author.agent ?? m.author.name}</span>
                      {m.author.agent && <span className="text-[11px] text-muted-foreground">{m.author.name}’s agent</span>}
                      <span className="text-[11px] text-muted-foreground">{time(m.created_at)}</span>
                    </div>
                  )}
                  <MessageBody message={m} spaceId={space.id} items={itemsById} />
                  {/* Where an agent stands on a request (the server sends only the agents this person is shown). */}
                  <MentionStatus message={m} inbox={chat.data?.inbox ?? []} agents={agents} />
                </div>
              </div>
            </Fragment>
          )
        })}
      </div>
      <div className="shrink-0 px-3 pt-1 pb-3">
        {canPost ? (
          <ChatComposer candidates={candidates} placeholder={`Message about ${item?.title ?? space.title}`} onSend={send} />
        ) : (
          <p className="rounded-lg border bg-muted/40 px-3 py-2 text-center text-[13px] text-muted-foreground">You can read this chat; ask the owner for comment access to write in it.</p>
        )}
      </div>
    </div>
  )
}
