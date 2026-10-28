import { useNavigate } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Bot, FolderOpen, Plus, Users } from 'lucide-react'
import { AgentBadge } from '@/components/AgentBadge'
import { AppShell } from '@/components/shell/AppShell'
import { SpaceMark } from '@/components/shell/SpaceTree'
import { TopBar } from '@/components/shell/TopBar'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { api, ROLE_LABEL, type SpaceSummary } from '@/lib/api'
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

function Home() {
  const me = useMe().data!
  const shell = useShell()
  const navigate = useNavigate()
  const spaces = useQuery({ queryKey: ['spaces'], queryFn: () => api.get<SpaceSummary[]>('/spaces') })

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
        <div className="mx-auto w-full max-w-5xl px-8 pt-10 pb-16">
          <h1 className="text-[22px] font-semibold tracking-tight">Welcome back, {me.name.split(' ')[0]}</h1>
          <p className="mt-1 text-sm text-muted-foreground">The spaces you and your agents work in. Each one is a single link for the whole team.</p>

          <div className="mt-8 flex items-center justify-between">
            <h2 className="text-[13px] font-medium text-muted-foreground">
              Spaces {spaces.data ? <span className="tabular-nums">· {spaces.data.length}</span> : null}
            </h2>
          </div>

          {spaces.isPending ? (
            <div className="mt-3 space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
          ) : !spaces.data?.length ? (
            <div className="mt-3 rounded-xl border border-dashed px-6 py-16 text-center">
              <FolderOpen className="mx-auto size-7 text-muted-foreground" />
              <h3 className="mt-3 font-medium">No spaces yet</h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Connect an agent and ask it to publish its work here, or start a space yourself.</p>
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
            <div className="mt-3 overflow-hidden rounded-xl border">
              <div className="grid grid-cols-[minmax(0,1fr)_14rem_6rem_6rem_7rem] items-center gap-4 border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground">
                <span>Name</span>
                <span>Made by</span>
                <span className="text-right">Items</span>
                <span className="text-right">Members</span>
                <span className="text-right">Updated</span>
              </div>
              <ul className="divide-y">
                {spaces.data.map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/s/${s.id}`)}
                      className="grid w-full grid-cols-[minmax(0,1fr)_14rem_6rem_6rem_7rem] items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <SpaceMark space={s} className="size-8 rounded-lg text-[13px]" />
                        <span className="min-w-0">
                          <span className="flex items-center gap-2">
                            <span className="truncate text-sm font-medium">{s.title}</span>
                            {s.role !== 'owner' && <span className="shrink-0 rounded border px-1.5 text-[11px] leading-4 text-muted-foreground">{s.role ? ROLE_LABEL[s.role] : s.item_count === 1 ? 'Shared item' : 'Shared items'}</span>}
                          </span>
                          {s.description && <span className="block truncate text-xs text-muted-foreground">{s.description}</span>}
                        </span>
                      </span>
                      <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-muted-foreground">
                        {s.created_by_agent ? (
                          <>
                            <AgentBadge name={s.created_by_agent} />
                            <span className="truncate">for {s.owner_name}</span>
                          </>
                        ) : (
                          <span className="truncate">{s.owner_name}</span>
                        )}
                      </span>
                      <span className="text-right text-[13px] text-muted-foreground tabular-nums">{s.item_count}</span>
                      <span className="flex items-center justify-end gap-1 text-[13px] text-muted-foreground tabular-nums">
                        <Users className="size-3.5" /> {s.member_count}
                      </span>
                      <span className="text-right text-[13px] text-muted-foreground">{timeAgo(s.updated_at)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
