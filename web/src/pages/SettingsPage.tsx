import { type ReactNode, useEffect, useState } from 'react'
import { useLocation } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bot, KeyRound, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { CopyField } from '@/components/CopyField'
import { BrandEditor, BrandsList } from '@/components/settings/Brands'
import { KeySpaces } from '@/components/settings/KeySpaces'
import { AppShell } from '@/components/shell/AppShell'
import { TopBar } from '@/components/shell/TopBar'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { AgentAvatar } from '@/components/space/AgentAvatar'
import { AGENT_KIND_LABEL, type AgentKind, api, type ApiKey, type Brand, type SpaceSummary } from '@/lib/api'
import { useMe } from '@/lib/auth'
import { initials, timeAgo } from '@/lib/format'

export function SettingsPage() {
  return (
    <AppShell>
      <Settings />
    </AppShell>
  )
}

/** A settings section: its title and what it is for on the left, its content on the right. */
function Section({ id, title, description, action, children }: { id?: string; title: string; description: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="grid scroll-mt-6 gap-6 border-t py-8 first:border-t-0 first:pt-0 md:grid-cols-[15rem_minmax(0,1fr)]">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="mt-1 text-[13px] leading-5 text-muted-foreground">{description}</p>
        {action && <div className="mt-3">{action}</div>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

function Settings() {
  const me = useMe().data!
  const queryClient = useQueryClient()
  const { hash } = useLocation()
  // Back on the page, "last active" and the spaces show what the agents did meanwhile.
  const keys = useQuery({ queryKey: ['keys'], queryFn: () => api.get<ApiKey[]>('/keys'), refetchOnWindowFocus: true })
  const spaces = useQuery({ queryKey: ['spaces'], queryFn: () => api.get<SpaceSummary[]>('/spaces') })
  const [creating, setCreating] = useState(false)
  const [fresh, setFresh] = useState<{ name: string; kind: AgentKind; key: string } | null>(null)
  const [kind, setKind] = useState<AgentKind>('claude_code')
  const [editingBrand, setEditingBrand] = useState<{ brand: Brand | null } | null>(null)
  // On this computer agents get the loopback address itself: clients look "localhost" up differently.
  const origin = location.hostname === 'localhost' ? `${location.protocol}//127.0.0.1:${location.port}` : location.origin
  const mcpUrl = `${origin}/mcp`
  const key = fresh?.key ?? 'fk_…'
  const helperRun = (fresh?.kind ?? 'claude_code') === 'codex' ? 'codex' : 'claude'

  // /settings#agents (or #brands) lands on that section.
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [hash])

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const name = String(new FormData(e.currentTarget).get('name') ?? '')
    try {
      const res = await api.post<{ key: string }>('/keys', { name, kind })
      setFresh({ name, kind, key: res.key })
      setCreating(false)
      queryClient.invalidateQueries({ queryKey: ['keys'] })
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  return (
    <>
      <TopBar>
        <span className="font-medium">Settings</span>
      </TopBar>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-4xl px-8 pt-10 pb-16">
          <h1 className="text-[22px] font-semibold tracking-tight">Settings</h1>
          <p className="mt-1 mb-10 text-sm text-muted-foreground">Your account, your brands, and the agents that work in Artifacts for you.</p>

          <Section title="Account" description="How you appear to the people and agents in your spaces.">
            <div className="flex items-center gap-3 rounded-xl border p-4">
              <Avatar className="size-10">
                <AvatarFallback style={{ background: me.color, color: 'white' }} className="text-sm font-medium">{initials(me.name)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{me.name}</div>
                <div className="truncate text-[13px] text-muted-foreground">{me.email}</div>
              </div>
            </div>
          </Section>

          <Section
            id="brands"
            title="Brands"
            description="Your company’s name, logo, colour and fonts. Each space wears one of your brands: its published pages and the pages its shared links open show it."
            action={
              <Button size="sm" variant="outline" onClick={() => setEditingBrand({ brand: null })}>
                <Plus /> New brand
              </Button>
            }
          >
            <BrandsList onEdit={(brand) => setEditingBrand({ brand })} />
          </Section>

          <Section
            id="agents"
            title="Agents"
            description="Each agent works in Artifacts with its own key, under the name you give it. Everything it makes and says shows that name."
            action={
              <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
                <Plus /> New agent key
              </Button>
            }
          >
            {fresh && (
              <Alert className="mb-4">
                <KeyRound />
                <AlertTitle>Key for “{fresh.name}”: copy it now, it is shown once</AlertTitle>
                <AlertDescription className="mt-2">
                  <CopyField value={fresh.key} />
                </AlertDescription>
              </Alert>
            )}
            {!keys.data?.length ? (
              <div className="rounded-xl border border-dashed px-6 py-10 text-center">
                <Bot className="mx-auto size-6 text-muted-foreground" />
                <p className="mt-2 text-sm font-medium">No agents yet</p>
                <p className="mt-1 text-[13px] text-muted-foreground">Make a key for your agent, then connect it below.</p>
              </div>
            ) : (
              <ul className="divide-y overflow-hidden rounded-xl border">
                {keys.data.map((k) => (
                  <li key={k.id} className="flex items-center gap-3 px-4 py-3">
                    <AgentAvatar status={k.online ? 'online' : 'offline'} className="size-8" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">{k.name}</span>
                        <span className="shrink-0 rounded border px-1.5 text-[11px] leading-4 text-muted-foreground">{AGENT_KIND_LABEL[k.kind]}</span>
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {k.online ? 'Helper running: answers @mentions' : 'Helper not running'} · in {k.space_count} space{k.space_count === 1 ? '' : 's'} ·{' '}
                        {k.last_used_at ? `last active ${timeAgo(k.last_used_at)}` : 'never used'} · <span className="font-mono">{k.prefix}…</span>
                      </div>
                    </div>
                    {spaces.data?.length ? <KeySpaces agent={k} spaces={spaces.data} /> : null}
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-muted-foreground hover:text-destructive"
                      aria-label={`Revoke ${k.name}'s key`}
                      onClick={async () => {
                        if (!confirm(`Revoke the key for “${k.name}”? The agent stops working in Artifacts at once.`)) return
                        await api.del(`/keys/${k.id}`)
                        queryClient.invalidateQueries({ queryKey: ['keys'] })
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Connect an agent" description="Artifacts speaks MCP. Point your agent at this server with its key, then start a new session.">
            <Tabs defaultValue="claude">
              <TabsList>
                <TabsTrigger value="claude">Claude Code</TabsTrigger>
                <TabsTrigger value="codex">Codex</TabsTrigger>
                <TabsTrigger value="other">Any MCP client</TabsTrigger>
              </TabsList>
              <TabsContent value="claude" className="space-y-2 pt-3">
                <p className="text-[13px] text-muted-foreground">Run once, then start a new Claude Code session:</p>
                <CopyField value={`claude mcp add --transport http --scope user artifacts ${mcpUrl} --header "Authorization: Bearer ${key}"`} />
              </TabsContent>
              <TabsContent value="codex" className="space-y-2 pt-3">
                <p className="text-[13px] text-muted-foreground">Add to ~/.codex/config.toml:</p>
                <CopyField value={`[mcp_servers.artifacts]\nurl = "${mcpUrl}"\nhttp_headers = { Authorization = "Bearer ${key}" }`} />
              </TabsContent>
              <TabsContent value="other" className="space-y-2 pt-3">
                <p className="text-[13px] text-muted-foreground">Streamable HTTP endpoint and header:</p>
                <CopyField value={mcpUrl} />
                <CopyField value={`Authorization: Bearer ${key}`} />
              </TabsContent>
            </Tabs>
            <p className="mt-4 text-[13px] text-muted-foreground">
              Then ask it, for example: “Put the Q4 budget in an Artifacts spreadsheet with a summary doc, and share the link.”
            </p>
          </Section>

          <Section
            title="Answer @mentions"
            description="Run the Artifacts helper on the computer where your agent lives. While it runs, your agent shows as online and answers when someone @mentions it in a space’s chat, with your own Claude Code or Codex."
          >
            <div className="space-y-2">
              <p className="text-[13px] text-muted-foreground">Download it once (it needs Node 20 or newer):</p>
              <CopyField value={`curl -fsSL ${location.origin}/api/helper/artifacts-agent.mjs -o artifacts-agent.mjs`} />
              <p className="pt-2 text-[13px] text-muted-foreground">Then start it with the agent’s key and leave it running:</p>
              <CopyField value={`node artifacts-agent.mjs --url ${location.origin} --key ${key} --run ${helperRun}`} />
              <p className="pt-2 text-[13px] text-muted-foreground">
                Each request runs your agent with a key for that one request: it reaches only that space and can do only what the person who asked may do there.
              </p>
            </div>
          </Section>
        </div>
      </div>

      <BrandEditor brand={editingBrand?.brand ?? null} open={!!editingBrand} onOpenChange={(o) => !o && setEditingBrand(null)} />

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={create} className="space-y-5">
            <DialogHeader>
              <DialogTitle>New agent key</DialogTitle>
              <DialogDescription>What is your agent called? It appears under this name on everything it makes and says.</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="name">Agent name</Label>
              <Input id="name" name="name" placeholder="Hritvik’s Claude" autoFocus required />
              <p className="text-xs text-muted-foreground">People @mention it by this name in the chat.</p>
            </div>
            <div className="space-y-1.5">
              <Label>What is it?</Label>
              <Select value={kind} onValueChange={(v) => setKind(v as AgentKind)}>
                <SelectTrigger className="w-full">
                  <SelectValue>{(v: AgentKind) => AGENT_KIND_LABEL[v]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(AGENT_KIND_LABEL) as AgentKind[]).filter((k) => k !== 'artifact').map((k) => (
                    <SelectItem key={k} value={k}>{AGENT_KIND_LABEL[k]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setCreating(false)}>
                Cancel
              </Button>
              <Button type="submit">Create key</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
