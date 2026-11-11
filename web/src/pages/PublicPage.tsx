import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Copy, Download, ExternalLink, MessageSquare, Pencil, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { PublicFrame } from '@/components/brand/PublicFrame'
import { PublicCode, PublicDesign, PublicSheet, PublicWorkingPage } from '@/components/public/PublicFrames'
import { PublicPages, PublicSlides } from '@/components/public/PublicPdf'
import { CompareView } from '@/components/space/CompareView'
import { ProductsView } from '@/components/space/ProductsView'
import { CalendarView } from '@/components/space/CalendarView'
import { InvoiceView } from '@/components/space/InvoiceView'
import { SceneView } from '@/components/space/SceneView'
import { MediaView } from '@/components/space/MediaView'
import { KanbanView } from '@/components/space/KanbanView'
import { PollView } from '@/components/space/PollView'
import { DashboardView } from '@/components/space/DashboardView'
import { ReportView } from '@/components/space/ReportView'
import { DatabaseView } from '@/components/space/DatabaseView'
import { DiagramView } from '@/components/space/DiagramView'
import { FormView } from '@/components/space/FormView'
import { MapView } from '@/components/space/MapView'
import { WeatherView } from '@/components/space/WeatherView'
import { StockView } from '@/components/space/StockView'
import { TimelineView } from '@/components/space/TimelineView'
import { Button, buttonVariants } from '@/components/ui/button'
import { SpaceMark } from '@/components/shell/SpaceTree'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'
import { api, ApiError, atLeast, type Item, type PublicMeta, ROLE_LABEL, type SpaceSummary } from '@/lib/api'

const noop = () => {}

// The block editor is large, so only a wiki page loads it.
const WikiPublic = lazy(() => import('@/components/space/WikiView').then((m) => ({ default: m.WikiPublic })))
const WhiteboardPublic = lazy(() => import('@/components/space/WhiteboardView').then((m) => ({ default: m.WhiteboardPublic })))

/** /p/<slug>: a published item, for anyone. */
export function PublishedPage() {
  const { slug = '' } = useParams()
  return <PublicItemPage source={`/public/p/${slug}`} />
}

/** An item's invite link opened signed out: the same page, view only, with Edit or Comment to sign in. */
export function SharedLinkPage({ itemId, token }: { itemId: string; token: string }) {
  return <PublicItemPage source={`/public/l/${itemId}/${token}`} />
}

/** The page's title and icon: the item's, in the brand's name. */
function useHead(meta: PublicMeta | undefined) {
  useEffect(() => {
    if (!meta) return
    const before = document.title
    document.title = `${meta.item.title} · ${meta.brand?.name ?? meta.space.title}`
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    const oldIcon = icon?.href
    if (icon && meta.brand?.icon) icon.href = meta.brand.icon
    return () => {
      document.title = before
      if (icon && oldIcon) icon.href = oldIcon
    }
  }, [meta])
}

function PublicItemPage({ source }: { source: string }) {
  const base = `/api${source}`
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const meta = useQuery({ queryKey: ['public', source], queryFn: () => api.get<PublicMeta>(source), retry: false, refetchOnWindowFocus: true })
  const [copying, setCopying] = useState(false)
  useHead(meta.data)
  const here = location.pathname + location.search

  // Back from signing in to make a copy: the copy dialog opens.
  useEffect(() => {
    if (params.get('copy') && meta.data?.viewer.signed_in && meta.data.copy) {
      setCopying(true)
      setParams({}, { replace: true })
    }
  }, [params, meta.data, setParams])

  // The item as the views take it (a public page has no comments and changes nothing).
  const item = useMemo<Item | null>(
    () => (meta.data ? { ...meta.data.item, space_id: meta.data.space.id, position: 0, created_by: '', created_at: meta.data.item.updated_at } : null),
    [meta.data],
  )

  if (meta.isPending) return <div className="h-svh bg-background" />
  if (meta.isError) {
    // A link that is not an item's own (the space's), or no longer works: signing in sorts it out.
    if (source.startsWith('/public/l/')) return <Navigate to={`/login?next=${encodeURIComponent(here)}`} replace />
    const gone = meta.error instanceof ApiError && meta.error.status === 404
    return (
      <div className="grid h-svh place-items-center bg-background px-6 text-center">
        <div className="max-w-sm">
          <h1 className="text-lg font-semibold">{gone ? 'This page is not available' : 'Could not open this page'}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{gone ? 'It may have been unpublished. Ask the person who sent it for a new link.' : (meta.error as Error).message}</p>
        </div>
      </div>
    )
  }

  const m = meta.data
  const it = item!
  const signIn = (to: 'login' | 'signup', next = here) => `/${to}?next=${encodeURIComponent(next)}`
  const downloadHref = m.download ? (it.type === 'sheet' ? `${base}/xlsx` : ['doc', 'slides', 'pdf'].includes(it.type) ? `${base}/pdf?download` : null) : null

  const actions = (
    <>
      {m.viewer.open && (
        <a href={m.viewer.open} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
          <ExternalLink /> Open in Artifacts
        </a>
      )}
      {downloadHref && (
        <a href={downloadHref} download className={buttonVariants({ size: 'sm', variant: 'outline' })}>
          <Download /> Download
        </a>
      )}
      {m.via === 'publish' && m.copy && (
        <Button size="sm" onClick={() => (m.viewer.signed_in ? setCopying(true) : window.location.assign(signIn('login', `${location.pathname}?copy=1`)))}>
          <Copy /> Make a copy
        </Button>
      )}
      {m.via === 'link' && (
        <>
          <a href={signIn('login')} className={buttonVariants({ size: 'sm', variant: 'ghost' })}>Sign in</a>
          {atLeast(m.link_role, 'comment') && (
            <a href={signIn('signup')} className={buttonVariants({ size: 'sm' })}>
              {atLeast(m.link_role, 'edit') ? <Pencil /> : <MessageSquare />}
              {atLeast(m.link_role, 'edit') ? 'Edit' : 'Comment'}
            </a>
          )}
        </>
      )}
    </>
  )

  return (
    <>
      <PublicFrame brand={m.brand} fallbackName={m.space.title} actions={actions} title={it.title} plain={m.plain} className="h-svh">
        <PublicBody item={it} source={source} base={base} />
      </PublicFrame>
      {copying && <CopyDialog source={source} title={it.title} onClose={() => setCopying(false)} />}
    </>
  )
}

/** The item itself, by kind: what its own page shows, read-only. */
export function PublicBody({ item, source, base }: { item: Item; source?: string; base: string }) {
  const view = { item, threads: [], activeThreadId: null, onFocusThread: noop, onSelection: noop }
  switch (item.type) {
    case 'doc':
    case 'pdf':
      return <PublicPages file={`${base}/pdf`} />
    case 'slides':
      return <PublicSlides file={`${base}/pdf`} />
    case 'sheet':
      return <PublicSheet source={source!} />
    case 'compare':
      return <CompareView {...view} role="view" />
    case 'dashboard':
      return <DashboardView {...view} role="view" source={source} />
    case 'report':
      return <ReportView {...view} source={source} />
    case 'form':
      return <FormView {...view} source={source} />
    case 'diagram':
      return <DiagramView {...view} role="view" />
    case 'timeline':
      return <TimelineView {...view} role="view" />
    case 'database':
      return <DatabaseView {...view} role="view" source={source} />
    case 'catalog':
      return <ProductsView {...view} role="view" />
    case 'poll':
      return <PollView {...view} role="view" source={source} />
    case 'kanban':
      return <KanbanView {...view} role="view" source={source} />
    case 'calendar':
      return <CalendarView {...view} role="view" source={source} />
    case 'invoice':
      return <InvoiceView {...view} role="view" source={source} />
    case 'media':
      return <MediaView {...view} role="view" source={source} />
    case 'scene':
      return <SceneView {...view} role="view" source={source} />
    case 'map':
      return <MapView {...view} />
    case 'weather':
      return <WeatherView {...view} role="view" />
    case 'stock':
      return <StockView {...view} role="view" />
    case 'design':
      return <PublicDesign source={source!} base={base} />
    case 'code':
      return <PublicCode source={source!} />
    case 'page':
      return <PublicWorkingPage base={base} title={item.title} />
    case 'wiki':
      return (
        <Suspense fallback={<div className="h-full bg-background" />}>
          <WikiPublic source={source!} title={item.title} />
        </Suspense>
      )
    case 'whiteboard':
      return (
        <Suspense fallback={<div className="h-full bg-background" />}>
          <WhiteboardPublic source={source!} title={item.title} />
        </Suspense>
      )
  }
}

/** Why a space cannot take the copy, as its access says. */
const cannotAdd = (s: SpaceSummary) => (s.guest ? 'Only some items are shared with you' : `You ${ROLE_LABEL[s.role ?? 'view'].toLowerCase()}`)

/**
 * Make a copy: into one of the spaces this person can add to, or into a new space made for it
 * (chosen already when they have none). Spaces shared with them that they cannot add to are
 * listed, unavailable, with their access.
 */
function CopyDialog({ source, title, onClose }: { source: string; title: string; onClose: () => void }) {
  const navigate = useNavigate()
  const spaces = useQuery({ queryKey: ['spaces'], queryFn: () => api.get<SpaceSummary[]>('/spaces') })
  const editable = (spaces.data ?? []).filter((s) => atLeast(s.role, 'edit'))
  const readOnly = (spaces.data ?? []).filter((s) => !atLeast(s.role, 'edit'))
  const [picked, setPicked] = useState<string | null>(null)
  const [name, setName] = useState('Untitled space')
  const [busy, setBusy] = useState(false)
  const chosen = picked ?? (spaces.isSuccess ? (editable[0]?.id ?? 'new') : null)
  async function copy() {
    if (!chosen) return
    setBusy(true)
    try {
      const out = await api.post<{ url: string }>(`${source}/copy`, chosen === 'new' ? { new_space: name.trim() || 'Untitled space' } : { space_id: chosen })
      toast.success(`“${title}” copied`)
      navigate(out.url)
    } catch (err) {
      toast.error((err as Error).message)
      setBusy(false)
    }
  }
  const option = 'flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-muted/60 has-[[data-checked]]:bg-muted'
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[88vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
        <div className="shrink-0 border-b px-5 pt-4 pr-12 pb-3">
          <DialogTitle className="text-[15px] font-semibold">Make a copy</DialogTitle>
          <DialogDescription className="mt-1 text-[13px]">Your own copy of “{title}”, to change as you like. The original does not change.</DialogDescription>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <div className="pb-1.5 text-xs font-medium text-muted-foreground">Copy into</div>
          {spaces.isPending ? (
            <div className="h-24" />
          ) : (
            <RadioGroup value={chosen} onValueChange={(v) => setPicked(String(v))} className="gap-0.5" aria-label="Space to copy into">
              {/* New space: chosen, its name field sits inside it, under its name. */}
              <div className={cn('rounded-md', chosen === 'new' ? 'bg-muted' : 'hover:bg-muted/60')}>
                <label className="flex cursor-pointer items-center gap-3 px-2 py-2">
                  <RadioGroupItem value="new" />
                  <span className="grid size-6 shrink-0 place-items-center rounded-md border border-dashed bg-background text-muted-foreground"><Plus className="size-3.5" /></span>
                  <span className="min-w-0 flex-1 text-[13px] font-medium">New space</span>
                </label>
                {chosen === 'new' && (
                  <div className="pr-2 pb-2.5 pl-[4.5rem]">
                    <Input aria-label="Name of the new space" value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.currentTarget.select()} maxLength={200} className="h-8 bg-background" />
                  </div>
                )}
              </div>
              {editable.map((s) => (
                <label key={s.id} className={option}>
                  <RadioGroupItem value={s.id} />
                  <SpaceMark space={s} className="size-6 rounded-md text-[11px]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{s.title}</span>
                    <span className="block text-xs text-muted-foreground">{s.role === 'owner' ? 'Your space' : `${s.owner_name}’s space · you ${ROLE_LABEL.edit.toLowerCase()}`}</span>
                  </span>
                </label>
              ))}
            </RadioGroup>
          )}
          {readOnly.length > 0 && (
            <div className="pt-4">
              <div className="pb-1.5 text-xs font-medium text-muted-foreground">Shared with you, can’t be added to</div>
              {readOnly.map((s) => (
                <div key={s.id} className="flex items-center gap-3 px-2 py-2 opacity-60">
                  <span className="size-4 shrink-0" />
                  <SpaceMark space={s} className="size-6 rounded-md text-[11px]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{s.title}</span>
                    <span className="block text-xs text-muted-foreground">{s.owner_name}’s space · {cannotAdd(s)}</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center justify-end gap-2 border-t bg-muted/40 px-5 py-3">
          <Button size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button size="sm" onClick={copy} disabled={!chosen || busy || (chosen === 'new' && !name.trim())}>
            {busy ? 'Copying…' : chosen === 'new' ? 'Copy into a new space' : 'Copy into this space'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
