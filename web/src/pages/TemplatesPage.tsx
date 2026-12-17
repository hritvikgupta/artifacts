/**
 * Templates: ready workflows by area of work (the roles pages' areas). A card opens the template: its workflow in full, what it does and who
 * it is for, and "Use this template", which clones it into a new space of one's own (signing
 * in or up first, then straight back to the clone).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { TOOLKIT_NAMES } from '@shared/toolkits'
import { INTEGRATION_BY_ID } from '@shared/integrations'
import { display, GITHUB_QUICKSTART_URL, Serif, SiteFooter, SiteHeader } from '@/components/landing/SiteChrome'
import { WorkflowPreview } from '@/components/space/WorkflowView'
import { Button } from '@/components/ui/button'
import { api, type WorkflowView as WorkflowData } from '@/lib/api'
import { useMe } from '@/lib/auth'
import { STATIC_SITE } from '@/lib/static-site'
import { staticTemplateCards, staticTemplatePreview } from '@/lib/static-templates'
import { CATEGORIES, ROLES } from '@/lib/roles'
import { APPS } from '@/lib/roles/apps'
import { cn } from '@/lib/utils'

type Card = { slug: string; title: string; description: string; area: string; roles: string[]; apps: string[]; steps: number; items: Array<{ type: string; title: string }> }

const appName = (id: string) => APPS[id]?.name ?? TOOLKIT_NAMES[id] ?? INTEGRATION_BY_ID[id]?.name ?? id
const areaName = (id: string) => CATEGORIES.find((c) => c.id === id)?.name ?? id

const Logos = ({ apps, size = 'size-7' }: { apps: string[]; size?: string }) => (
  <span className="flex flex-wrap gap-1.5">
    {apps.map((a) => (
      <span key={a} title={appName(a)} className={cn('grid place-items-center rounded-md border bg-background', size)}>
        <img src={`/apps/${a}.svg`} alt={appName(a)} className="size-[62%] object-contain" loading="lazy" />
      </span>
    ))}
  </span>
)

export function TemplatesPage() {
  const [area, setArea] = useState('all')
  const list = useQuery({
    queryKey: ['templates'],
    queryFn: async () => STATIC_SITE ? { templates: staticTemplateCards() } : api.get<{ templates: Card[] }>('/templates'),
  })
  const all = list.data?.templates ?? []
  const areas = CATEGORIES.filter((c) => all.some((t) => t.area === c.id))
  const shown = all.filter((t) => area === 'all' || t.area === area)
  useEffect(() => {
    document.title = 'Workflow templates for every team | Artifacts'
  }, [])
  return (
    <div className="min-h-svh bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 pb-20 sm:px-6">
        <section className="mx-auto max-w-3xl pt-16 pb-8 text-center lg:pt-20">
          <h1 className={cn('text-balance text-4xl font-medium tracking-tight sm:text-5xl', display)}>
            Workflows, <Serif><em className="pr-[0.04em] italic">ready to run</em></Serif>
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-pretty text-muted-foreground">
            Pick one for your team's work, clone it into your own space, connect the apps it uses, and run it.
          </p>
        </section>
        <div className="mb-8 flex flex-wrap justify-center gap-1.5">
          {[{ id: 'all', name: 'All' }, ...areas].map((a) => (
            <button key={a.id} type="button" aria-pressed={a.id === area} onClick={() => setArea(a.id)} className={cn('rounded-full px-4 py-1.5 text-sm font-medium transition-colors', a.id === area ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}>
              {a.name}
            </button>
          ))}
        </div>
        {list.isPending ? <p className="text-center text-sm text-muted-foreground">Loading…</p> : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((t) => (
              <Link key={t.slug} to={`/templates/${t.slug}`} className="group flex flex-col gap-4 border bg-background p-5 transition-shadow hover:shadow-lg">
                <Logos apps={t.apps} />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase">{areaName(t.area)}</span>
                  <span className="mt-1 block text-lg leading-snug font-semibold tracking-tight">{t.title}</span>
                  <span className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted-foreground">{t.description}</span>
                </span>
                <span className="mt-auto text-xs text-muted-foreground">{t.steps} steps{t.items.length ? ` · makes ${t.items.map((i) => i.title).join(', ')}` : ''}</span>
              </Link>
            ))}
          </div>
        )}
      </main>
      <SiteFooter />
    </div>
  )
}

type Detail = Card & WorkflowData

type StepBlock = WorkflowData['blocks'][string]
const valueOf = (b: StepBlock, id: string) => (b.subBlocks as Record<string, { value?: unknown }> | undefined)?.[id]?.value

/** What a step is, in words, for the Overview: how the run starts, what an agent uses, where it branches, how it ends. */
function stepLine(b: StepBlock, d: Detail): string | null {
  if (b.type === 'start_trigger') {
    if (valueOf(b, 'schedule') !== true) return null
    const at = valueOf(b, 'dailyTime') ?? valueOf(b, 'weeklyDayTime') ?? valueOf(b, 'monthlyTime')
    return `Runs on a schedule (${String(valueOf(b, 'scheduleType') ?? '')}${at ? ` at ${String(at)}` : ''}${valueOf(b, 'timezone') ? `, ${String(valueOf(b, 'timezone'))}` : ''}), paused until you switch it on`
  }
  if (b.type === 'app') return valueOf(b, 'event') ? `Starts when a new ${appName(String(valueOf(b, 'app')))} event arrives` : null
  if (b.type === 'agent') {
    const uses = d.edges.filter((e) => e.target === b.id).map((e) => d.blocks[e.source]).filter((x) => x?.type === 'app').map((x) => appName(String(valueOf(x!, 'app'))))
    return `An AI agent step${uses.length ? `, with ${uses.join(', ')}` : ''}`
  }
  if (b.type === 'condition' || b.type === 'router_v2') return 'Decides which way the run goes'
  if (b.type === 'response') return 'How the run ends'
  return null
}

export function TemplatePage() {
  const { slug = '' } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const me = useMe()
  const [cloning, setCloning] = useState(false)
  const t = useQuery({
    queryKey: ['template', slug],
    queryFn: async () => {
      if (STATIC_SITE) {
        const preview = staticTemplatePreview(slug)
        if (!preview) throw new Error('No such template.')
        return preview as unknown as Detail
      }
      return api.get<Detail>(`/templates/${slug}`)
    },
  })
  const roles = useMemo(() => ROLES.filter((r) => t.data?.roles.includes(r.slug)), [t.data])
  const steps = useMemo(() => Object.values(t.data?.blocks ?? {}).filter((b) => b.type !== 'note'), [t.data])

  const clone = async () => {
    if (STATIC_SITE) {
      window.open(GITHUB_QUICKSTART_URL, '_blank', 'noopener')
      return
    }
    if (!me.data) {
      // Signing in or up comes back here, and the clone goes on.
      navigate(`/signup?next=${encodeURIComponent(`/templates/${slug}?clone=1`)}`)
      return
    }
    setCloning(true)
    try {
      const r = await api.post<{ url: string }>(`/templates/${slug}/clone`)
      navigate(r.url)
    } catch (err) {
      toast.error((err as Error).message)
      setCloning(false)
    }
  }
  // Back from signing in with ?clone=1: clone once, at once.
  const asked = useRef(false)
  useEffect(() => {
    if (params.get('clone') === '1' && me.data && t.data && !asked.current) {
      asked.current = true
      void clone()
    }
  })
  useEffect(() => {
    if (t.data) document.title = `${t.data.title}: a workflow template | Artifacts`
  }, [t.data])

  if (t.isError) return <div className="min-h-svh bg-background"><SiteHeader /><p className="py-24 text-center text-sm text-muted-foreground">No such template. <Link className="underline" to="/templates">All templates</Link></p></div>
  const d = t.data
  return (
    <div className="min-h-svh bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <Link to="/templates" className="mt-8 inline-block text-sm text-muted-foreground hover:text-foreground">← All templates</Link>
        {!d ? <p className="py-24 text-center text-sm text-muted-foreground">Loading…</p> : (
          <>
            <section className="mt-6 flex flex-col gap-6 border-b pb-8 md:flex-row md:items-end md:justify-between">
              <div className="max-w-2xl">
                <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{areaName(d.area)} · workflow template</span>
                <h1 className={cn('mt-2 text-balance text-3xl font-medium tracking-tight sm:text-4xl', display)}>{d.title}</h1>
                <p className="mt-3 text-[15px] leading-relaxed text-pretty text-muted-foreground">{d.description}</p>
                <div className="mt-4"><Logos apps={d.apps} size="size-8" /></div>
              </div>
              <Button size="lg" disabled={cloning} onClick={() => void clone()}>{STATIC_SITE ? 'Self-host to use this template' : cloning ? 'Cloning…' : 'Use this template'}</Button>
            </section>
            {/* The workflow itself, first and in full: what the person gets when they clone it. */}
            <section className="mt-8">
              <h2 className="text-sm font-semibold">The workflow</h2>
              <div className="mt-3 h-[520px] overflow-hidden rounded-lg border md:h-[600px]"><WorkflowPreview data={d} /></div>
            </section>
            <div className="mt-10 grid gap-10 md:grid-cols-[1fr_18rem]">
              <section>
                <h2 className="text-sm font-semibold">How it works</h2>
                <ol className="mt-3 space-y-3">
                  {steps.map((b) => ({ b, line: stepLine(b, d) })).filter((x) => x.line).map(({ b, line }, i) => (
                    <li key={b.id} className="flex gap-3 text-sm">
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium">{i + 1}</span>
                      <span><span className="font-medium">{b.type === 'start_trigger' || (b.type === 'app' && valueOf(b, 'event')) ? 'Start' : b.name}</span><span className="text-muted-foreground"> — {line}</span></span>
                    </li>
                  ))}
                </ol>
              </section>
              <aside className="space-y-6 text-sm">
                <div>
                  <h2 className="font-semibold">Apps you connect</h2>
                  <ul className="mt-2 space-y-1.5 text-muted-foreground">{d.apps.map((a) => <li key={a} className="flex items-center gap-2"><img src={`/apps/${a}.svg`} alt="" className="size-4" />{appName(a)}</li>)}</ul>
                  <p className="mt-2 text-xs text-muted-foreground">In Tool kit, after you clone it. Its schedule starts paused.</p>
                </div>
                {d.items.length > 0 && <div><h2 className="font-semibold">It makes in your space</h2><ul className="mt-2 space-y-1 text-muted-foreground">{d.items.map((i) => <li key={i.title}>{i.title} ({i.type})</li>)}</ul></div>}
              </aside>
            </div>
            {roles.length > 0 && (
              <section className="mt-10 border-t pt-8">
                <h2 className="text-sm font-semibold">Who it's for</h2>
                <p className="mt-1 text-sm text-muted-foreground">{areaName(d.area)} teams, and in particular:</p>
                <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{roles.map((r) => <li key={r.slug}><Link to={`/roles/${r.slug}`} className="block rounded-md border px-4 py-3 text-sm font-medium hover:bg-muted">{r.name}</Link></li>)}</ul>
              </section>
            )}
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  )
}
