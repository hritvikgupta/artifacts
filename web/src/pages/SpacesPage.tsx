import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bot, FolderOpen, Plus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { AgentBadge } from '@/components/AgentBadge'
import { AppShell } from '@/components/shell/AppShell'
import { SpaceMark } from '@/components/shell/SpaceTree'
import { TopBar } from '@/components/shell/TopBar'
import { Button } from '@/components/ui/button'
import PromptComposer, { type Kind } from '@/components/pinui/PromptComposer'
import { Skeleton } from '@/components/ui/skeleton'
import { type AgentSession, api, atLeast, type ChatMessage, type ChatPage, ROLE_LABEL, type Space, type SpaceSummary, sessionKey, sessionsKey } from '@/lib/api'
import { useMe } from '@/lib/auth'
import { timeAgo } from '@/lib/format'
import { useShell } from '@/lib/shell'

export function SpacesPage() {
  return (
    <AppShell>
      <Home />
    </AppShell>
  )
}

/** How many spaces the Home page shows as boxes before "All spaces". */
const RECENT = 6

function Home() {
  const me = useMe().data!
  const shell = useShell()
  const navigate = useNavigate()
  const spaces = useQuery({ queryKey: ['spaces'], queryFn: () => api.get<SpaceSummary[]>('/spaces') })
  const [all, setAll] = useState(false)
  const list = [...(spaces.data ?? [])].sort((a, b) => b.updated_at - a.updated_at)
  const shown = all ? list : list.slice(0, RECENT)

  return (
    <>
      <TopBar
        actions={
          <Button size="sm" onClick={shell.newSpace}>
            <Plus /> New space
          </Button>
        }
      >
        <span className="font-medium">Home</span>
      </TopBar>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-4xl px-8 pt-16 pb-16">
          <h1 className="text-center text-[28px] font-semibold tracking-tight">What’s next, {me.name.split(' ')[0]}?</h1>
          <HomePrompt spaces={spaces.data} />

          <div className="mt-12 flex items-center justify-between">
            <h2 className="text-[12px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
              {all ? 'All spaces' : 'Recent spaces'} {spaces.data ? <span className="tabular-nums">· {spaces.data.length}</span> : null}
            </h2>
            {list.length > RECENT && (
              <button type="button" onClick={() => setAll((v) => !v)} className="text-[13px] text-muted-foreground transition-colors hover:text-foreground">
                {all ? 'Recent spaces' : 'All spaces'}
              </button>
            )}
          </div>

          {spaces.isPending ? (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 w-full rounded-xl" />)}</div>
          ) : !spaces.data?.length ? (
            <div className="mt-3 rounded-xl border border-dashed px-6 py-14 text-center">
              <FolderOpen className="mx-auto size-7 text-muted-foreground" />
              <h3 className="mt-3 font-medium">No spaces yet</h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Ask above and a space is made for it, connect an agent, or start a space yourself.</p>
              <div className="mt-5 flex justify-center gap-2">
                <Button variant="outline" onClick={() => navigate('/settings#agents')}>
                  <Bot /> Connect an agent
                </Button>
                <Button onClick={shell.newSpace}>
                  <Plus /> New space
                </Button>
              </div>
            </div>
          ) : (
            <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => navigate(`/s/${s.id}`)}
                    className="flex h-full w-full flex-col gap-3 rounded-xl border bg-background p-4 text-left transition-[border-color,box-shadow] hover:border-foreground/20 hover:shadow-sm focus-visible:border-foreground/30 focus-visible:outline-none"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <SpaceMark space={s} className="size-9 shrink-0 rounded-lg text-[13px]" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{s.title}</span>
                        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                          {s.created_by_agent ? (
                            <>
                              <AgentBadge name={s.created_by_agent} className="min-w-0 shrink truncate whitespace-nowrap" />
                              <span className="shrink-0">for {s.owner_name}</span>
                            </>
                          ) : (
                            <span className="truncate">{s.owner_name}</span>
                          )}
                        </span>
                      </span>
                    </span>
                    {s.description ? <span className="line-clamp-2 text-[13px] text-muted-foreground">{s.description}</span> : null}
                    <span className="mt-auto flex items-center gap-3 text-xs text-muted-foreground tabular-nums">
                      <span>{s.item_count} {s.item_count === 1 ? 'item' : 'items'}</span>
                      <span className="flex items-center gap-1">
                        <Users className="size-3.5" /> {s.member_count}
                      </span>
                      {s.role !== 'owner' && <span className="rounded border px-1.5 text-[11px] leading-4">{s.role ? ROLE_LABEL[s.role] : s.item_count === 1 ? 'Shared item' : 'Shared items'}</span>}
                      <span className="ml-auto">{timeAgo(s.updated_at)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  )
}

/** The space the Home box last sent to ('new' for a new one), kept in this browser. */
const HOME_SPACE = 'artifacts.home-space'
const readHomeSpace = () => {
  try {
    return localStorage.getItem(HOME_SPACE)
  } catch {
    return null
  }
}
const keep = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* private window: nothing kept */
  }
}

/** A new space's name: the request, on one line, cut at a word near 60 characters. */
function titleOf(text: string) {
  const line = text.replace(/\s+/g, ' ').trim()
  if (line.length <= 60) return line
  const cut = line.slice(0, 60)
  return `${cut.slice(0, cut.lastIndexOf(' ') > 30 ? cut.lastIndexOf(' ') : 60)}…`
}

/**
 * The Home box: Pin UI's Prompt Composer. A request for artifact, sent to the space its pill picks (the one the person
 * last sent to, else the latest), or to a new space made for it, named from the request. A kind of item picked from the
 * cards behind the field leads the request ("Write a report: …"). It starts a new session of theirs with artifact there
 * and opens that space on its Agent tab, so they watch the work.
 */
function HomePrompt({ spaces }: { spaces: SpaceSummary[] | undefined }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [sending, setSending] = useState(false)
  // Spaces the person can work in with artifact (comment access or more), the latest first.
  const usable = [...(spaces ?? [])].filter((s) => s.role && atLeast(s.role, 'comment')).sort((a, b) => b.updated_at - a.updated_at)
  const [picked, setPicked] = useState<string | null>(() => readHomeSpace())
  const target = picked === 'new' ? null : (usable.find((s) => s.id === picked) ?? usable[0] ?? null)

  const pick = (id: string | null) => {
    setPicked(id ?? 'new')
    keep(HOME_SPACE, id ?? 'new')
  }

  async function send({ text, kind }: { text: string; kind: Kind | null }) {
    if (sending || !spaces) return
    const body = kind ? `${kind.label}: ${text}` : text
    setSending(true)
    try {
      const space = target ?? (await api.post<Space>('/spaces', { title: titleOf(text) }))
      const { session, message } = await api.post<{ session: AgentSession; message: ChatMessage }>(`/spaces/${space.id}/sessions`, { body })
      queryClient.setQueryData<ChatPage>(sessionKey(session.id), { messages: [message], inbox: [] })
      queryClient.setQueryData<AgentSession[]>(sessionsKey(space.id), (old) => [session, ...(old ?? [])])
      queryClient.invalidateQueries({ queryKey: ['spaces'] })
      // The space opens on its Agent tab, on this session.
      keep(`artifacts.agent-session.${space.id}`, session.id)
      if (!target) pick(space.id)
      navigate(`/s/${space.id}`)
    } catch (err) {
      toast.error((err as Error).message)
      setSending(false)
    }
  }

  return (
    <div className="mt-6">
      <PromptComposer
        spaces={usable.map((s) => ({ id: s.id, title: s.title, note: `${s.item_count} ${s.item_count === 1 ? 'item' : 'items'} · ${timeAgo(s.updated_at)}`, mark: <SpaceMark space={s} className="size-3.5 rounded-[4px] text-[8px]" /> }))}
        space={target?.id ?? null}
        onSpace={pick}
        onSend={(p) => void send(p)}
        busy={sending}
      />
    </div>
  )
}
