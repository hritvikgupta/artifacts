/**
 * Tool kit: the apps the role pages name (Gmail, Slack, Salesforce, … shared/toolkits.ts), which
 * people connect through Composio so their agents work with them. The apps down the page, by area
 * of work, each with its own Connect, which goes straight to Composio's sign-in for it.
 */
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Loader2, Search } from 'lucide-react'
import { toast } from 'sonner'
import { LATER, TOOLKIT_NAMES, type ToolkitApp } from '@shared/toolkits'
import { AppShell } from '@/components/shell/AppShell'
import { Integrations } from '@/components/toolkit/Integrations'
import { TopBar } from '@/components/shell/TopBar'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { CATEGORIES } from '@/lib/roles'
import { APPS, EVERYONE } from '@/lib/roles/apps'
import ONET from '@/lib/roles/onet.json'
import { cn } from '@/lib/utils'

export function ToolkitPage() {
  return (
    <AppShell>
      <Toolkit />
    </AppShell>
  )
}

const onet = ONET as { roles: Record<string, { apps: string[] }> }

/** An app's name: the role pages' (apps.ts), else the Tool kit's own (shared/toolkits.ts MORE). */
const nameOf = (id: string) => APPS[id]?.name ?? TOOLKIT_NAMES[id] ?? id

/** Each area of work's apps: the ones its roles use (O*NET), then the ones everyone uses. */
const AREAS = CATEGORIES.map((c) => ({
  id: c.id,
  name: c.name,
  apps: new Set([...c.roles.flatMap((r) => onet.roles[r.slug]?.apps ?? []), ...EVERYONE]),
}))

const ALL = 'all'
const CONNECTED = 'connected'

const Logo = ({ id, className }: { id: string; className?: string }) => (
  <span className={cn('grid shrink-0 place-items-center rounded-lg border bg-background', className)}>
    <img src={`/apps/${id}.svg`} alt="" className="size-[60%] object-contain" loading="lazy" />
  </span>
)

function Toolkit() {
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  // The app Composio's sign-in came back from.
  const back = params.get('app')
  const [query, setQuery] = useState('')
  const [area, setArea] = useState(ALL)
  const kit = useQuery({ queryKey: ['toolkit'], queryFn: () => api.get<{ ready: boolean; apps: ToolkitApp[] }>('/toolkit'), refetchOnWindowFocus: true })

  // Back from Composio's sign-in page: say how it went, and show it.
  useEffect(() => {
    const status = params.get('status')
    if (!status) return
    const name = back && (APPS[back] || TOOLKIT_NAMES[back]) ? nameOf(back) : 'The app'
    if (status === 'success') toast.success(`${name} is connected`)
    else toast.error(`${name} was not connected`)
    queryClient.invalidateQueries({ queryKey: ['toolkit'] })
    const next = new URLSearchParams(params)
    next.delete('status')
    next.delete('connected_account_id')
    next.delete('app')
    setParams(next, { replace: true })
  }, [params, back, queryClient, setParams])

  const apps = kit.data?.apps ?? []
  const connected = apps.filter((a) => a.connection).length
  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const inArea = AREAS.find((a) => a.id === area)
    return apps.filter((a) => {
      if (area === CONNECTED && !a.connection) return false
      if (inArea && !inArea.apps.has(a.id)) return false
      const text = `${nameOf(a.id)} ${a.description}`.toLowerCase()
      return words.every((w) => text.includes(w))
    })
  }, [apps, query, area])

  return (
    <>
      <TopBar>
        <span className="font-medium">Tool kit</span>
      </TopBar>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl px-8 pt-10 pb-16">
            <h1 className="text-[22px] font-semibold tracking-tight">Tool kit</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Connect the apps you already use. Your agents then work with them for you: they read your mail, files and records to make your spaces' items, and act in your apps when you ask.
            </p>

            {kit.data && !kit.data.ready ? (
              <Alert className="mt-8">
                <AlertTitle>Connected apps are not set up yet</AlertTitle>
                <AlertDescription>This Artifacts server has no connection to Composio, which keeps the sign-ins to your apps.</AlertDescription>
              </Alert>
            ) : (
              <>
                <div className="mt-8 flex flex-wrap items-center gap-2">
                  <div className="relative min-w-56 flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search apps" className="pl-8" aria-label="Search apps" />
                  </div>
                  <Select value={area} onValueChange={(v) => setArea(String(v))}>
                    <SelectTrigger className="w-64">
                      <SelectValue>{(v: string) => (v === ALL ? 'All apps' : v === CONNECTED ? `Connected (${connected})` : AREAS.find((a) => a.id === v)?.name)}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={ALL}>All apps</SelectItem>
                      <SelectItem value={CONNECTED}>Connected ({connected})</SelectItem>
                      {AREAS.map((a) => (
                        <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {area === ALL && (
                  <>
                    <h2 className="mt-6 text-[13px] font-medium text-muted-foreground">Integrations</h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">Your own databases and services, with the details you give once. Artifacts runs them itself.</p>
                    <Integrations query={query} />
                  </>
                )}

                <h2 className="mt-8 text-[13px] font-medium text-muted-foreground">
                  Apps {kit.data ? <span className="tabular-nums">· {shown.length}</span> : null}
                  {connected > 0 && <span className="tabular-nums"> · {connected} connected</span>}
                </h2>
                {kit.isPending ? (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{Array.from({ length: 9 }, (_, i) => <Skeleton key={i} className="h-[4.5rem]" />)}</div>
                ) : kit.isError ? (
                  <p className="mt-3 text-sm text-destructive">{(kit.error as Error).message}</p>
                ) : !shown.length ? (
                  <p className="mt-3 rounded-xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">No app matches.</p>
                ) : (
                  <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {shown.map((a) => (
                      <li key={a.id}>
                        <AppCard app={a} />
                      </li>
                    ))}
                  </ul>
                )}

                {area === ALL && !query && (
                  <div className="mt-10">
                    <h2 className="text-[13px] font-medium text-muted-foreground">Coming later</h2>
                    <p className="mt-1 text-xs text-muted-foreground">These apps need Artifacts' own sign-in with each of them first.</p>
                    <ul className="mt-3 flex flex-wrap gap-2">
                      {Object.keys(LATER).map((id) => (
                        <li key={id} className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[13px] text-muted-foreground">
                          <img src={`/apps/${id}.svg`} alt="" className="size-4 object-contain opacity-60 grayscale" loading="lazy" />
                          {nameOf(id)}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
        </div>
      </div>
    </>
  )
}

/** One app: what it is, and Connect (straight to Composio's sign-in) or its connection. */
function AppCard({ app }: { app: ToolkitApp }) {
  const queryClient = useQueryClient()
  const name = nameOf(app.id)
  const [busy, setBusy] = useState(false)

  async function connect() {
    setBusy(true)
    try {
      const { url } = await api.post<{ url: string }>(`/toolkit/${app.id}/connect`)
      window.location.assign(url)
    } catch (err) {
      toast.error((err as Error).message)
      setBusy(false)
    }
  }

  async function disconnect() {
    setBusy(true)
    try {
      await api.del(`/toolkit/${app.id}`)
      toast.success(`${name} is disconnected`)
      await queryClient.invalidateQueries({ queryKey: ['toolkit'] })
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full flex-col gap-3 rounded-xl border p-3">
      <div className="flex items-start gap-3">
        <Logo id={app.id} className="size-10" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{name}</div>
          <p className="mt-0.5 line-clamp-2 text-xs leading-[1.125rem] text-muted-foreground">{app.description}</p>
        </div>
      </div>
      <div className="mt-auto flex items-center gap-2">
        {app.connection ? (
          <>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <Check className="size-3.5" /> Connected
            </span>
            <Button size="xs" variant="ghost" className="ml-auto text-muted-foreground" onClick={disconnect} disabled={busy}>
              {busy && <Loader2 className="animate-spin" />} Disconnect
            </Button>
          </>
        ) : (
          <>
            <span className="text-xs text-muted-foreground tabular-nums">{app.tools} tools{app.auth === 'key' ? ' · your API key' : ''}</span>
            <Button size="xs" variant="outline" className="ml-auto" onClick={connect} disabled={busy}>
              {busy && <Loader2 className="animate-spin" />} Connect
            </Button>
          </>
        )}
      </div>
    </div>
  )
}
