import { Fragment, type ReactNode, useEffect, useMemo, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, CornerDownRight, MessagesSquare, MousePointer2 } from 'lucide-react'
import { toast } from 'sonner'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import LoadingState from '@/components/beautiful/LoadingState'
import ThinkingState from '@/components/beautiful/ThinkingState'
import { AgentAvatar } from '@/components/space/AgentAvatar'
import { ChatComposer, type Outgoing } from './ChatComposer'
import { MessageBody, MessageLine } from './MessageBody'
import type { Candidate } from './MentionList'
import { AGENT_KIND_LABEL, type ChatAnchor, api, atLeast, type ChatMessage, type AgentStep, type ChatPage, chatKey, type InboxEntry, type Item, type Role, type SpaceDetail } from '@/lib/api'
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

/** What a message sent from the ask box was about, in a few words: "Slide 2 · Title 1". */
const anchorLabel = (a: ChatAnchor) => {
  if (a.kind === 'slide') return a.label ? `Slide ${a.slide} · ${a.label}` : `Slide ${a.slide}`
  if (a.kind === 'cell') return `${a.tab} · ${a.cell}`
  if (a.kind === 'text') return `“${a.quote.replace(/\s+/g, ' ').slice(0, 60)}${a.quote.length > 60 ? '…' : ''}”`
  if (a.kind === 'lines') return `${a.path} · line${a.to > a.from ? `s ${a.from}–${a.to}` : ` ${a.from}`}`
  if (a.kind === 'block' && a.quote) return `“${a.quote.replace(/\s+/g, ' ').slice(0, 60)}${a.quote.length > 60 ? '…' : ''}”`
  if (a.kind === 'pdf') return `Page ${a.page} · “${a.quote.replace(/\s+/g, ' ').slice(0, 50)}${a.quote.length > 50 ? '…' : ''}”`
  if (a.kind === 'spot') return 'A spot on the picture'
  return 'label' in a && a.label ? a.label : a.kind
}

/** A tool's name as a step reads: "create_sheet" is "Create sheet". */
const stepLabel = (tool: string) => tool.charAt(0).toUpperCase() + tool.slice(1).replace(/_/g, ' ')

/** The steps glyph of Beautiful UI's trace (a prompt), as its Steps variant shows for an agent's work. */
const STEPS_ICON = (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 17l6-5-6-5M12 19h8" />
  </svg>
)

/** "Used Read doc, Doc batch and 3 more": the tools of one round, each named once. */
function usedLine(tools: AgentStep[]) {
  const names = [...new Set(tools.map((t) => stepLabel(t.tool)))]
  const shown = names.slice(0, 2).join(', ')
  return names.length > 2 ? `Used ${shown} and ${names.length - 2} more` : `Used ${names.join(' and ')}`
}

/**
 * An agent's work as it happens, the way a person follows it: each thing it says it is doing, and
 * under it one line for the tools of that round, which opens to the full trace (Beautiful UI's Steps).
 */
function WorkTrace({ name, steps }: { name: string; steps: AgentStep[] }) {
  const rounds: Array<{ say?: string; tools: AgentStep[] }> = []
  for (const s of steps) {
    if (s.say) rounds.push({ say: s.say, tools: [] })
    else if (rounds.length) rounds[rounds.length - 1].tools.push(s)
    else rounds.push({ tools: [s] })
  }
  return (
    <div className="space-y-2">
      {rounds.map((r, i) => {
        const running = i === rounds.length - 1
        return (
          <div key={i} className="space-y-1">
            {r.say && <p className="text-[13.5px] leading-relaxed text-ink">{r.say}</p>}
            {r.tools.length > 0 && (
              <ThinkingState
                variant="Steps"
                working={running}
                active={running ? `${name} is working` : usedLine(r.tools)}
                done={usedLine(r.tools)}
                icon={STEPS_ICON}
                rows={r.tools.map((s, j) => ({ id: String(j), primary: stepLabel(s.tool), state: s.ok === null ? 'running' : s.ok ? 'done' : 'error' }))}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

/**
 * Under a person's @mention: where each agent they asked stands, in Beautiful UI's pieces. Its loader (with the time since
 * the request) until the agent's first step, then its Steps trace: a spinner on the step it is on, a muted check on each
 * finished one, a cross on one that failed. The answer itself is posted as a reply.
 */
function MentionStatus({ message, inbox, agents }: { message: ChatMessage; inbox: InboxEntry[]; agents: SpaceDetail['agents'] }) {
  const asked = message.mentions.filter((m) => m.kind === 'agent')
  if (message.author.agent || !asked.length) return null
  const since = new Date(message.created_at).toISOString()
  return (
    <div className="mt-2 space-y-1.5">
      {asked.map((m) => {
        const entry = inbox.find((e) => e.message_id === message.id && e.agent_id === m.id)
        const agent = agents.find((a) => a.id === m.id)
        if (!entry || entry.status === 'done') return null
        if (entry.status === 'working') {
          if (!entry.steps.length) return <LoadingState key={m.id} label={`${m.name} is working`} since={since} />
          return <WorkTrace key={m.id} name={m.name} steps={entry.steps} />
        }
        if (entry.status === 'failed') {
          return (
            <div key={m.id} className="flex items-start gap-1.5 rounded-control bg-red-tint px-2.5 py-1.5 text-[12.5px] text-red">
              <AlertCircle className="mt-px size-3.5 shrink-0" /> {m.name} couldn’t finish{entry.note ? `: ${entry.note}` : '.'}
            </div>
          )
        }
        return agent && agent.status !== 'offline' ? (
          <LoadingState key={m.id} label={`${m.name} will start shortly`} since={since} />
        ) : (
          <div key={m.id} className="text-[12.5px] text-ink-3">
            {m.name} is offline: it will pick this up when {agent?.owner.name ?? 'its owner'}’s Artifacts helper is running.
          </div>
        )
      })}
    </div>
  )
}

/**
 * A chat's messages, as Slack shows them (one name over a run of messages from the same author), with where an agent
 * stands under each request, then `footer` (the box to write in). The Team chat and a private session with artifact (the
 * Agent tab) both show their messages with it.
 */
export function ChatThread({ spaceId, item, items, agents, messages, inbox, loaded, empty, footer, quotes = true, onAnchor }: {
  spaceId: string
  item: Item | null
  items: Item[]
  agents: SpaceDetail['agents']
  messages: ChatMessage[]
  inbox: InboxEntry[]
  /** The messages are in (an empty chat shows `empty`). */
  loaded: boolean
  empty: ReactNode
  footer: ReactNode
  /** A reply shows the message it answers above it (a group chat's); a one-to-one session's follows its request. */
  quotes?: boolean
  /** A message's selection was clicked: show it in the item. */
  onAnchor?: (anchor: ChatAnchor) => void
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages])
  const itemsById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])

  // New messages, and an agent's new steps, scroll into view.
  const steps = inbox.reduce((n, e) => n + e.steps.length, 0)
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length, steps])

  return (
    <div className="bui flex min-h-0 flex-1 flex-col bg-surface text-ink">
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {loaded && !messages.length && empty}
        {messages.map((m, i) => {
          const prev = messages[i - 1]
          const newDay = !prev || day(prev.created_at) !== day(m.created_at)
          const sameAuthor = prev && !newDay && prev.author.id === m.author.id && prev.author.agent_id === m.author.agent_id && m.created_at - prev.created_at < GROUP_MS && !m.reply_to
          const replyTo = quotes && m.reply_to ? byId.get(m.reply_to) : null
          return (
            <Fragment key={m.id}>
              {newDay && (
                <div className="my-3 flex items-center gap-3 text-[11px] font-medium text-ink-3">
                  <span className="h-px flex-1 bg-line" />
                  {day(m.created_at)}
                  <span className="h-px flex-1 bg-line" />
                </div>
              )}
              <div className={cn('group flex gap-2.5 rounded-control px-1.5 transition-colors duration-100 hover:bg-hover', sameAuthor ? 'py-0.5' : 'mt-2 py-1')} style={{ animation: 'fade-up 320ms cubic-bezier(0.23,1,0.32,1) both' }}>
                <div className="w-8 shrink-0">{!sameAuthor && <Face message={m} />}</div>
                <div className="min-w-0 flex-1">
                  {replyTo && (
                    <div className="mb-0.5 flex min-w-0 items-center gap-1 text-[12px] text-ink-3">
                      <CornerDownRight className="size-3 shrink-0" />
                      <span className="shrink-0 font-medium">{replyTo.author.agent ?? replyTo.author.name}</span>
                      <span className="truncate">
                        <MessageLine body={replyTo.body} />
                      </span>
                    </div>
                  )}
                  {!sameAuthor && (
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-[13px] font-medium text-ink">{m.author.agent ?? m.author.name}</span>
                      {m.author.agent && <span className="text-[11.5px] text-ink-3">{m.author.name}’s agent</span>}
                      <span className="text-[11px] text-ink-3 tabular-nums">{time(m.created_at)}</span>
                    </div>
                  )}
                  {/* What it was sent about (from the box over a selection): a click goes back to it. */}
                  {m.anchor && m.item_id === item?.id && (
                    <button
                      type="button"
                      onClick={() => onAnchor?.(m.anchor!)}
                      title={`Show it in ${item.title}`}
                      className="mt-0.5 mb-1 inline-flex max-w-full items-center gap-1 rounded-[6px] bg-inset px-1.5 py-0.5 text-[11.5px] text-ink-2 shadow-[0_0_0_1px_var(--line)] transition-colors hover:text-ink"
                    >
                      <MousePointer2 className="size-3 shrink-0" />
                      <span className="truncate">{anchorLabel(m.anchor)}</span>
                    </button>
                  )}
                  <MessageBody message={m} spaceId={spaceId} items={itemsById} />
                  {/* Where an agent stands on a request (the server sends only the agents this person is shown). */}
                  <MentionStatus message={m} inbox={inbox} agents={agents} />
                </div>
              </div>
            </Fragment>
          )
        })}
      </div>
      <div className="shrink-0 px-3 pt-1 pb-3">{footer}</div>
    </div>
  )
}

/** A chat's empty state: its icon, what it is, and how to start. */
export function ChatEmpty({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center" style={{ animation: 'fade-up 320ms cubic-bezier(0.23,1,0.32,1) both' }}>
      <span className="flex size-9 items-center justify-center rounded-card bg-inset text-ink-2 shadow-[0_0_0_1px_var(--line)] [&>svg]:size-4">{icon}</span>
      <p className="mt-3 text-[13px] font-medium text-ink">{title}</p>
      <p className="mt-1 max-w-64 text-[12.5px] leading-relaxed text-ink-3">{children}</p>
    </div>
  )
}

/**
 * A document's chat (or the space's own, with no document open): everyone in the space and their
 * agents, like a group chat about it. An @mention hands an
 * agent the request; its status shows under the message until it answers.
 */
export function ChatPanel({ detail, item, meId, onAnchor }: {
  detail: SpaceDetail
  item: Item | null
  meId: string
  /** A message's selection was clicked: show it in the item. */
  onAnchor?: (anchor: ChatAnchor) => void
}) {
  const { space, role, members, agents, items } = detail
  const queryClient = useQueryClient()
  const key = chatKey(space.id, item?.id ?? null)
  const chat = useQuery({ queryKey: key, queryFn: () => api.get<ChatPage>(`/spaces/${space.id}/messages?limit=100${item ? `&item=${item.id}` : ''}`) })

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
    <ChatThread
      spaceId={space.id}
      item={item}
      items={items}
      agents={agents}
      messages={chat.data?.messages ?? []}
      inbox={chat.data?.inbox ?? []}
      loaded={chat.isSuccess}
      onAnchor={onAnchor}
      empty={
        <ChatEmpty icon={<MessagesSquare />} title={item ? `Team chat about ${item.title}` : `Team chat about ${space.title}`}>
          {agents.length ? `Everyone in the space can read it. Type @ to mention someone, or ask @${agents[0].name} to do something.` : 'Everyone in the space can read it. Type @ to mention someone.'}
        </ChatEmpty>
      }
      footer={
        canPost ? (
          <ChatComposer candidates={candidates} placeholder={`Message the team about ${item?.title ?? space.title}`} onSend={send} />
        ) : (
          <p className="rounded-control border border-line bg-field px-3 py-2 text-center text-[12.5px] text-ink-3">You can read this chat; ask the owner for comment access to write in it.</p>
        )
      }
    />
  )
}
