import { useCallback, useEffect, useMemo, useState, lazy, Suspense } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, Download, Globe, MessageSquare, MessagesSquare, MoreHorizontal, Plus, Share2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { AgentBadge } from '@/components/AgentBadge'
import { AppShell } from '@/components/shell/AppShell'
import { SpaceMark } from '@/components/shell/SpaceTree'
import { TopBar } from '@/components/shell/TopBar'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ChatPanel } from '@/components/space/chat/ChatPanel'
import { CommentsPanel, type CommentDraft } from '@/components/space/CommentsPanel'
import { type CompareSelection, CompareView } from '@/components/space/CompareView'
import { type DashboardSelection, DashboardView } from '@/components/space/DashboardView'
import { type ReportSelection, ReportView } from '@/components/space/ReportView'
import { type DatabaseSelection, DatabaseView } from '@/components/space/DatabaseView'
import { type ProductSelection, ProductsView } from '@/components/space/ProductsView'
import { type CalendarSelection, CalendarView } from '@/components/space/CalendarView'
import { type InvoiceSelection, InvoiceView } from '@/components/space/InvoiceView'
import { type KanbanSelection, KanbanView } from '@/components/space/KanbanView'
import type { WikiSelection } from '@/components/space/WikiView'
import { type MediaSelection, MediaView, timeLabel } from '@/components/space/MediaView'
import { type SceneSelection, SceneView } from '@/components/space/SceneView'
import { WeatherView } from '@/components/space/WeatherView'
import type { WeatherPlace } from '@/components/space/weather/weather'
import { StockView } from '@/components/space/StockView'
import type { StockTicker } from '@/components/space/stock/stock'
import { type PollSelection, PollView } from '@/components/space/PollView'
import { type FormSelection, FormView } from '@/components/space/FormView'
import { type DiagramSelection, DiagramView } from '@/components/space/DiagramView'
import { type TimelineSelection, TimelineView } from '@/components/space/TimelineView'
import { type PanelTab, RightPanel } from '@/components/space/RightPanel'
import { type DesignSelection, DesignView } from '@/components/space/DesignView'
import { CodeView } from '@/components/space/CodeView'
import { PageView } from '@/components/space/PageView'
import { type CodeSelection, linesLabel } from '@/components/space/code/CodeWorkspace'
import { type DocTarget, WordView } from '@/components/space/WordView'
import { EditableTitle } from '@/components/space/EditableTitle'
import { ItemIcon } from '@/components/space/ItemIcon'
import { MapView } from '@/components/space/MapView'
import { NewItemMenu } from '@/components/space/NewItemMenu'
import { PdfView } from '@/components/space/PdfView'
import { PeopleStack } from '@/components/space/PeopleStack'
import { PublishDialog, usePublishInfo } from '@/components/space/PublishDialog'
import { ShareDialog } from '@/components/space/ShareDialog'
import { SheetView } from '@/components/space/SheetView'
import { slideAnchor, type SlideSelection, SlidesView, slideTarget } from '@/components/space/SlidesView'
import { useSpaceChannel } from '@/hooks/useSpaceChannel'
import { api, ApiError, atLeast, type Place, type Role, ROLE_LABEL, type SpaceDetail, type Thread } from '@/lib/api'
import { useMe } from '@/lib/auth'
import { timeAgo } from '@/lib/format'
import { selectionAnchor, type SheetSelection } from '@/lib/sheet'
import { cn } from '@/lib/utils'

// The block editor is large, so only a wiki page loads it.
const WikiView = lazy(() => import('@/components/space/WikiView').then((m) => ({ default: m.WikiView })))

export function SpacePage() {
  const { spaceId = '', itemId } = useParams()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const me = useMe().data!
  const invite = params.get('invite')
  const [joining, setJoining] = useState(!!invite)

  // Arriving through an invite link: join first, then load the space.
  useEffect(() => {
    if (!invite) return
    api
      .post(`/spaces/${spaceId}/join`, { token: invite, item_id: itemId })
      .catch((err) => toast.error((err as Error).message))
      .finally(() => {
        setParams({}, { replace: true })
        setJoining(false)
        queryClient.invalidateQueries({ queryKey: ['spaces'] })
      })
  }, [invite, spaceId, itemId, setParams, queryClient])

  const detail = useQuery({
    queryKey: ['space', spaceId],
    queryFn: () => api.get<SpaceDetail>(`/spaces/${spaceId}`),
    enabled: !joining,
  })
  const threadsQuery = useQuery({
    queryKey: ['threads', spaceId],
    queryFn: () => api.get<Thread[]>(`/spaces/${spaceId}/threads`),
    enabled: detail.isSuccess,
  })
  const { people } = useSpaceChannel(spaceId, detail.isSuccess ? me : null, itemId ?? null, !!detail.data?.guest)

  const [shareOpen, setShareOpen] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [panel, setPanel] = useState<PanelTab | null>('comments')
  const [draft, setDraft] = useState<CommentDraft | null>(null)
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null)
  const [sheetSelection, setSheetSelection] = useState<SheetSelection | null>(null)
  const [slideSelection, setSlideSelection] = useState<SlideSelection | null>(null)
  const [designSelection, setDesignSelection] = useState<DesignSelection | null>(null)
  const [mapPlace, setMapPlace] = useState<Place | null>(null)
  const [compareSelection, setCompareSelection] = useState<CompareSelection | null>(null)
  const [dashboardTile, setDashboardTile] = useState<DashboardSelection | null>(null)
  const [reportBlock, setReportBlock] = useState<ReportSelection | null>(null)
  const [formQuestion, setFormQuestion] = useState<FormSelection | null>(null)
  const [diagramNode, setDiagramNode] = useState<DiagramSelection | null>(null)
  const [timelineEntry, setTimelineEntry] = useState<TimelineSelection | null>(null)
  const [databaseRecord, setDatabaseRecord] = useState<DatabaseSelection | null>(null)
  const [product, setProduct] = useState<ProductSelection | null>(null)
  const [kanbanCard, setKanbanCard] = useState<KanbanSelection | null>(null)
  const [wikiBlock, setWikiBlock] = useState<WikiSelection | null>(null)
  const [calendarEvent, setCalendarEvent] = useState<CalendarSelection | null>(null)
  const [invoiceLine, setInvoiceLine] = useState<InvoiceSelection | null>(null)
  const [mediaSpot, setMediaSpot] = useState<MediaSelection | null>(null)
  const [scenePoint, setScenePoint] = useState<SceneSelection | null>(null)
  const [weatherPlace, setWeatherPlace] = useState<WeatherPlace | null>(null)
  const [stockTicker, setStockTicker] = useState<StockTicker | null>(null)
  const [pollOption, setPollOption] = useState<PollSelection | null>(null)
  const [codeSelection, setCodeSelection] = useState<CodeSelection | null>(null)
  const [docTarget, setDocTarget] = useState<DocTarget | null>(null)

  const items = detail.data?.items
  const item = items?.find((i) => i.id === itemId) ?? null

  useEffect(() => {
    if (items?.length && !item) navigate(`/s/${spaceId}/${items[0].id}`, { replace: true })
  }, [items, item, spaceId, navigate])

  useEffect(() => {
    setDraft(null)
    setActiveThreadId(null)
    setSheetSelection(null)
    setCodeSelection(null)
    setScenePoint(null)
    setWeatherPlace(null)
    setStockTicker(null)
    setInvoiceLine(null)
    setWikiBlock(null)
  }, [itemId])

  // The open item's publishing, for the top bar: Publish, Published, or Publish changes.
  const publishInfo = usePublishInfo(item, detail.data?.role === 'owner' && !!item?.published)

  const itemThreads = useMemo(() => (threadsQuery.data ?? []).filter((t) => t.item_id === itemId), [threadsQuery.data, itemId])
  const activeThread = itemThreads.find((t) => t.id === activeThreadId) ?? null
  const itemTitles = useMemo(() => new Map((items ?? []).map((i) => [i.id, i.title])), [items])

  const startComment = useCallback((d: CommentDraft) => {
    setPanel('comments')
    setActiveThreadId(null)
    setDraft(d)
  }, [])
  const focusThread = useCallback((id: string) => {
    setPanel('comments')
    setActiveThreadId(id)
  }, [])

  const openSpace = { id: spaceId, itemId: itemId ?? null, people, threads: threadsQuery.data ?? [] }

  if (joining || detail.isPending) {
    return (
      <AppShell space={openSpace}>
        <TopBar>
          <Skeleton className="h-4 w-56" />
        </TopBar>
        <div className="flex-1 p-8">
          <Skeleton className="h-full w-full" />
        </div>
      </AppShell>
    )
  }

  if (detail.isError) {
    const notFound = detail.error instanceof ApiError && detail.error.status === 404
    return (
      <AppShell space={null}>
        <TopBar>
          <span className="font-medium">Space</span>
        </TopBar>
        <div className="grid flex-1 place-items-center px-6 text-center">
          <div>
            <h1 className="text-lg font-semibold">{notFound ? 'You don’t have access to this space' : 'Could not open this space'}</h1>
            <p className="mt-1 text-sm text-muted-foreground">{notFound ? 'Ask the person who shared it for an invite link.' : (detail.error as Error).message}</p>
            <Button className="mt-4" variant="outline" render={<Link to="/home" />}>Back to Home</Button>
          </div>
        </div>
      </AppShell>
    )
  }

  const { space, role: spaceRole, guest } = detail.data
  // In the space: what its members may do (rename it, add items). On the open item: the space's
  // role, or the item's own when it was shared with this person on its own.
  const canEdit = atLeast(spaceRole, 'edit')
  const role: Role = item?.role ?? spaceRole ?? 'view'
  const canEditItem = atLeast(role, 'edit')
  const openComments = itemThreads.filter((t) => !t.resolved).length

  return (
    <AppShell space={openSpace}>
      <TopBar
        actions={
          <>
            <PeopleStack people={people} agents={detail.data.agents} itemTitles={itemTitles} />
            <Button size="sm" variant="outline" className="ml-2 h-7" onClick={() => setShareOpen(true)}>
              <Share2 /> Share
            </Button>
            {item && spaceRole === 'owner' && (
              <Button size="sm" variant="outline" className="h-7" onClick={() => setPublishOpen(true)}>
                {item.published && publishInfo.data?.changed ? (
                  <>
                    <span className="size-1.5 rounded-full bg-amber-500" /> Publish changes
                  </>
                ) : (
                  <>
                    <Globe className={item.published ? 'text-emerald-600' : undefined} /> {item.published ? 'Published' : 'Publish'}
                  </>
                )}
              </Button>
            )}
            {(guest ? (['comments'] as const) : (['comments', 'chat'] as const)).map((tab) => (
              <Tooltip key={tab}>
                <TooltipTrigger
                  render={
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-pressed={panel === tab}
                      className={cn('h-7 gap-1.5 px-2 text-muted-foreground', panel === tab && 'bg-muted text-foreground')}
                      onClick={() => setPanel((p) => (p === tab ? null : tab))}
                    />
                  }
                >
                  {tab === 'comments' ? <MessageSquare /> : <MessagesSquare />}
                  {tab === 'comments' && openComments > 0 && <span className="tabular-nums">{openComments}</span>}
                </TooltipTrigger>
                <TooltipContent>{panel === tab ? 'Hide' : 'Show'} {tab === 'comments' ? 'comments' : 'chat'}</TooltipContent>
              </Tooltip>
            ))}
            {item && (canEditItem || item.type === 'pdf' || item.type === 'doc' || item.type === 'sheet' || item.type === 'slides' || item.type === 'page') && (
              <DropdownMenu open={moreOpen} onOpenChange={setMoreOpen}>
                <DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" className="text-muted-foreground" aria-label="More" />}>
                  <MoreHorizontal />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  {item.type === 'pdf' && (
                    <DropdownMenuItem onClick={() => window.open(`/api/items/${item.id}/file`, '_blank')}>
                      <Download /> Open original
                    </DropdownMenuItem>
                  )}
                  {item.type === 'sheet' && (
                    <>
                      <DropdownMenuItem onClick={() => window.open(`/api/items/${item.id}/sheet/export?format=xlsx`, '_blank')}>
                        <Download /> Download Excel (.xlsx)
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => window.open(`/api/items/${item.id}/sheet/export?format=csv${sheetSelection ? `&tab=${encodeURIComponent(sheetSelection.tab)}` : ''}`, '_blank')}>
                        <Download /> Download CSV{sheetSelection ? ` (${sheetSelection.tab})` : ''}
                      </DropdownMenuItem>
                    </>
                  )}
                  {item.type === 'slides' && (
                    <>
                      <DropdownMenuItem onClick={() => window.open(`/api/items/${item.id}/slides/export?format=pptx`, '_blank')}>
                        <Download /> Download PowerPoint (.pptx)
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => window.open(`/api/items/${item.id}/slides/export?format=pdf`, '_blank')}>
                        <Download /> Download PDF
                      </DropdownMenuItem>
                    </>
                  )}
                  {item.type === 'doc' && (
                    <>
                      <DropdownMenuItem onClick={() => window.open(`/api/items/${item.id}/doc/export?format=docx`, '_blank')}>
                        <Download /> Download Word (.docx)
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => window.open(`/api/items/${item.id}/doc/export?format=pdf`, '_blank')}>
                        <Download /> Download PDF
                      </DropdownMenuItem>
                    </>
                  )}
                  {item.type === 'page' && (
                    <DropdownMenuItem onClick={() => window.open(`/api/items/${item.id}/page/export`, '_blank')}>
                      <Download /> Download page (.html)
                    </DropdownMenuItem>
                  )}
                  {canEdit && (
                    <>
                      {item.type !== 'design' && item.type !== 'code' && <DropdownMenuSeparator />}
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={async () => {
                          if (!confirm(`Delete “${item.title}” for everyone?`)) return
                          await api.del(`/items/${item.id}`)
                          await queryClient.invalidateQueries({ queryKey: ['space', space.id] })
                          await queryClient.invalidateQueries({ queryKey: ['spaces'] })
                          navigate(`/s/${space.id}`)
                        }}
                      >
                        <Trash2 /> Delete
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </>
        }
      >
        <SpaceMark space={space} />
        <EditableTitle
          value={space.title}
          editable={canEdit}
          className="font-medium text-muted-foreground"
          onSave={async (title) => {
            await api.patch(`/spaces/${space.id}`, { title })
            queryClient.invalidateQueries({ queryKey: ['space', space.id] })
            queryClient.invalidateQueries({ queryKey: ['spaces'] })
          }}
        />
        {item && (
          <>
            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" />
            <ItemIcon type={item.type} />
            <EditableTitle
              value={item.title}
              editable={canEditItem}
              className="font-medium"
              onSave={async (title) => {
                await api.patch(`/items/${item.id}`, { title })
                queryClient.invalidateQueries({ queryKey: ['space', space.id] })
              }}
            />
            <span className="ml-2 hidden min-w-0 items-center gap-1.5 truncate text-xs text-muted-foreground xl:flex">
              {item.created_by_agent ? <AgentBadge name={item.created_by_agent} /> : null}
              <span className="truncate">Edited {timeAgo(item.updated_at)}</span>
            </span>
          </>
        )}
        {role !== 'owner' && <span className="ml-1 shrink-0 rounded border px-1.5 text-[11px] leading-4 text-muted-foreground">{ROLE_LABEL[role]}</span>}
      </TopBar>

      <div className="grid min-h-0 flex-1" style={{ gridTemplateColumns: `minmax(0,1fr)${panel ? ' 22rem' : ''}` }}>
        <div className="flex min-h-0 min-w-0 flex-col">
          {item ? (
            <div className="min-h-0 flex-1">
              {item.type === 'sheet' && (
                <SheetView
                  key={item.id}
                  item={item}
                  role={role}
                  me={me}
                  threads={itemThreads}
                  activeThreadId={activeThreadId}
                  onSelection={setSheetSelection}
                  onFocusThread={(id) => (id ? focusThread(id) : setActiveThreadId(null))}
                  onStartComment={startComment}
                />
              )}
              {item.type === 'doc' && (
                <WordView
                  key={item.id}
                  item={item}
                  role={role}
                  me={me}
                  threads={itemThreads}
                  activeThreadId={activeThreadId}
                  onSelection={setDocTarget}
                  onFocusThread={(id) => (id ? focusThread(id) : setActiveThreadId(null))}
                  onStartComment={startComment}
                  onFileMenu={() => setMoreOpen(true)}
                />
              )}
              {item.type === 'slides' && (
                <SlidesView
                  key={item.id}
                  item={item}
                  role={role}
                  me={me}
                  threads={itemThreads}
                  activeThreadId={activeThreadId}
                  onSelection={setSlideSelection}
                  onFocusThread={(id) => (id ? focusThread(id) : setActiveThreadId(null))}
                  onStartComment={startComment}
                  onOpenComments={() => setPanel('comments')}
                  onFileMenu={() => setMoreOpen(true)}
                />
              )}
              {item.type === 'design' && (
                <DesignView key={item.id} item={item} role={role} activeThread={activeThread} onSelection={setDesignSelection} />
              )}
              {item.type === 'map' && (
                <MapView key={item.id} item={item} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setMapPlace} />
              )}
              {item.type === 'compare' && (
                <CompareView key={item.id} item={item} role={role} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setCompareSelection} />
              )}
              {item.type === 'dashboard' && (
                <DashboardView key={item.id} item={item} role={role} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setDashboardTile} />
              )}
              {item.type === 'report' && (
                <ReportView key={item.id} item={item} role={role} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setReportBlock} />
              )}
              {item.type === 'form' && (
                <FormView key={item.id} item={item} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setFormQuestion} />
              )}
              {item.type === 'diagram' && (
                <DiagramView key={item.id} item={item} role={role} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setDiagramNode} />
              )}
              {item.type === 'timeline' && (
                <TimelineView key={item.id} item={item} role={role} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setTimelineEntry} />
              )}
              {item.type === 'database' && (
                <DatabaseView key={item.id} item={item} role={role} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setDatabaseRecord} />
              )}
              {item.type === 'catalog' && (
                <ProductsView key={item.id} item={item} role={role} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setProduct} />
              )}
              {item.type === 'kanban' && (
                <KanbanView key={item.id} item={item} role={role} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setKanbanCard} />
              )}
              {item.type === 'media' && <MediaView key={item.id} item={item} role={role} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setMediaSpot} />}
              {item.type === 'weather' && <WeatherView key={item.id} item={item} role={role} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setWeatherPlace} />}
              {item.type === 'stock' && <StockView key={item.id} item={item} role={role} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setStockTicker} />}
              {item.type === 'scene' && <SceneView key={item.id} item={item} role={role} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setScenePoint} />}
              {item.type === 'invoice' && <InvoiceView key={item.id} item={item} role={role} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setInvoiceLine} />}
              {item.type === 'wiki' && (
                <Suspense fallback={<div className="h-full bg-background" />}>
                  <WikiView key={item.id} item={item} role={role} me={me} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setWikiBlock} />
                </Suspense>
              )}
              {item.type === 'calendar' && (
                <CalendarView key={item.id} item={item} role={role} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setCalendarEvent} />
              )}
              {item.type === 'poll' && (
                <PollView key={item.id} item={item} role={role} threads={itemThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setPollOption} />
              )}
              {item.type === 'code' && (
                <CodeView
                  key={item.id}
                  item={item}
                  role={role}
                  me={me}
                  threads={itemThreads}
                  activeThreadId={activeThreadId}
                  onFocusThread={(id) => (id ? focusThread(id) : setActiveThreadId(null))}
                  onStartComment={startComment}
                  onSelection={setCodeSelection}
                />
              )}
              {item.type === 'page' && (
                <PageView
                  key={item.id}
                  item={item}
                  role={role}
                  me={me}
                  threads={itemThreads}
                  activeThreadId={activeThreadId}
                  onFocusThread={(id) => (id ? focusThread(id) : setActiveThreadId(null))}
                  onStartComment={startComment}
                  onSelection={setCodeSelection}
                />
              )}
              {item.type === 'pdf' && (
                <PdfView
                  key={item.id}
                  item={item}
                  role={role}
                  threads={itemThreads}
                  activeThreadId={activeThreadId}
                  onFocusThread={focusThread}
                  onStartComment={startComment}
                />
              )}
            </div>
          ) : (
            <div className="grid flex-1 place-items-center px-6 text-center">
              <div className="max-w-sm">
                <SpaceMark space={space} className="mx-auto size-10 rounded-xl text-base" />
                <h2 className="mt-4 font-semibold">This space is empty</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Ask your agent to add a spreadsheet, document, deck, design, map, comparison, dashboard, form, diagram, timeline, database, PDF, code or working page here{canEdit ? ', or add one yourself' : ''}.
                </p>
                {canEdit && (
                  <NewItemMenu
                    spaceId={space.id}
                    align="start"
                    trigger={
                      <Button className="mt-5">
                        <Plus /> Add to this space
                      </Button>
                    }
                  />
                )}
                <p className="mt-6 flex items-center justify-center gap-1 text-xs text-muted-foreground">
                  Made by {space.created_by_agent ? <><AgentBadge name={space.created_by_agent} /> for {space.owner_name}</> : space.owner_name}
                </p>
              </div>
            </div>
          )}
        </div>

        {panel && (
          <RightPanel tab={guest && panel === 'chat' ? 'comments' : panel} onTab={setPanel} onClose={() => setPanel(null)} comments={openComments} chat={!guest}>
            {panel === 'chat' && !guest ? (
              <ChatPanel detail={detail.data} item={item} meId={me.id} />
            ) : !item ? (
              <p className="px-6 py-12 text-center text-[13px] text-muted-foreground">Open an item to see its comments.</p>
            ) : (
              <CommentsPanel
                item={item}
                threads={itemThreads}
                role={role}
                me={me}
                draft={draft}
                onDraftDone={() => setDraft(null)}
                activeId={activeThreadId}
                onActivate={setActiveThreadId}
                newCommentTarget={
                  item.type === 'doc' && docTarget
                    ? docTarget.kind === 'figure'
                      ? { label: `Comment on ${docTarget.label}`, start: () => startComment({ anchor: docTarget }) }
                      : { label: `Comment on “${docTarget.quote.replace(/\s+/g, ' ').slice(0, 40)}${docTarget.quote.length > 40 ? '…' : ''}”`, start: () => startComment({ anchor: { kind: 'text', quote: docTarget.quote.trim().slice(0, 500) } }) }
                    : item.type === 'sheet' && sheetSelection
                    ? {
                        label: `Comment on ${sheetSelection.object ? sheetSelection.object.kind : sheetSelection.cell}`,
                        start: () => startComment({ anchor: selectionAnchor(sheetSelection) }),
                      }
                    : item.type === 'slides' && slideSelection
                      ? {
                          label: `Comment on ${slideTarget(slideSelection)}`,
                          start: () => startComment({ anchor: slideAnchor(slideSelection) }),
                        }
                      : item.type === 'design' && designSelection
                        ? {
                            label: 'Comment on element',
                            start: () => startComment({ anchor: { kind: 'element', board: designSelection.board, path: designSelection.path, label: designSelection.label } }),
                          }
                        : item.type === 'map' && mapPlace
                          ? { label: `Comment on ${mapPlace.title}`, start: () => startComment({ anchor: { kind: 'place', id: mapPlace.id, label: mapPlace.title } }) }
                          : item.type === 'compare' && compareSelection
                            ? {
                                label: `Comment on ${compareSelection.label}`,
                                start: () =>
                                  startComment({ anchor: { kind: 'option', id: compareSelection.option, criterion: compareSelection.criterion, label: compareSelection.label } }),
                              }
                            : item.type === 'dashboard' && dashboardTile
                              ? { label: `Comment on ${dashboardTile.title}`, start: () => startComment({ anchor: { kind: 'tile', id: dashboardTile.id, label: dashboardTile.title } }) }
                              : item.type === 'report' && reportBlock
                              ? { label: `Comment on ${reportBlock.title}`, start: () => startComment({ anchor: { kind: 'tile', id: reportBlock.id, label: reportBlock.title } }) }
                              : item.type === 'form' && formQuestion
                                ? { label: `Comment on “${formQuestion.title}”`, start: () => startComment({ anchor: { kind: 'question', name: formQuestion.name, label: formQuestion.title } }) }
                                : item.type === 'diagram' && diagramNode
                                  ? { label: `Comment on ${diagramNode.label}`, start: () => startComment({ anchor: { kind: 'node', id: diagramNode.id, label: diagramNode.label } }) }
                                  : item.type === 'timeline' && timelineEntry
                                    ? { label: `Comment on ${timelineEntry.title}`, start: () => startComment({ anchor: { kind: 'entry', id: timelineEntry.id, label: timelineEntry.title } }) }
                                    : item.type === 'database' && databaseRecord
                                      ? { label: `Comment on ${databaseRecord.title}`, start: () => startComment({ anchor: { kind: 'record', id: databaseRecord.id, label: databaseRecord.title } }) }
                                    : item.type === 'catalog' && product
                                      ? { label: `Comment on ${product.title}`, start: () => startComment({ anchor: { kind: 'product', id: product.id, label: product.title } }) }
                                    : item.type === 'poll' && pollOption
                                      ? { label: `Comment on ${pollOption.title}`, start: () => startComment({ anchor: { kind: 'option', id: pollOption.id, label: pollOption.title } }) }
                                    : item.type === 'kanban' && kanbanCard
                                      ? { label: `Comment on ${kanbanCard.title}`, start: () => startComment({ anchor: { kind: 'card', id: kanbanCard.id, label: kanbanCard.title } }) }
                                    : item.type === 'media' && mediaSpot
                                      ? mediaSpot.kind === 'moment'
                                        ? { label: `Comment at ${timeLabel(mediaSpot.at)}`, start: () => startComment({ anchor: { kind: 'moment', at: mediaSpot.at, label: timeLabel(mediaSpot.at) } }) }
                                        : { label: 'Comment on this spot', start: () => startComment({ anchor: { kind: 'spot', x: mediaSpot.x, y: mediaSpot.y, label: 'On the picture' } }) }
                                    : item.type === 'weather' && weatherPlace
                                      ? { label: `Comment on ${weatherPlace.name}`, start: () => startComment({ anchor: { kind: 'place', id: weatherPlace.id, label: weatherPlace.name } }) }
                                    : item.type === 'stock' && stockTicker
                                      ? { label: `Comment on ${stockTicker.symbol}`, start: () => startComment({ anchor: { kind: 'ticker', id: stockTicker.id, label: `${stockTicker.symbol} · ${stockTicker.name}` } }) }
                                    : item.type === 'scene' && scenePoint
                                      ? { label: `Comment on ${scenePoint.name}`, start: () => startComment({ anchor: { kind: 'part', id: scenePoint.id, at: scenePoint.at, label: scenePoint.name } }) }
                                    : item.type === 'invoice' && invoiceLine
                                      ? { label: `Comment on ${invoiceLine.label}`, start: () => startComment({ anchor: { kind: 'clause', id: invoiceLine.id, label: invoiceLine.label } }) }
                                    : item.type === 'wiki' && wikiBlock
                                      ? { label: `Comment on ${wikiBlock.label}`, start: () => startComment({ anchor: { kind: 'block', id: wikiBlock.id, label: wikiBlock.label } }) }
                                    : item.type === 'calendar' && calendarEvent
                                      ? { label: `Comment on ${calendarEvent.title}`, start: () => startComment({ anchor: { kind: 'event', id: calendarEvent.id, label: calendarEvent.title } }) }
                                    : (item.type === 'code' || item.type === 'page') && codeSelection
                                      ? {
                                          label: `Comment on ${linesLabel(codeSelection)} of ${codeSelection.path}`,
                                          start: () => startComment({ anchor: { kind: 'lines', path: codeSelection.path, from: codeSelection.from, to: codeSelection.to, quote: '' } }),
                                        }
                                      : item.type === 'page'
                                        ? { label: 'Comment on the whole page', start: () => startComment({ anchor: { kind: 'element', board: 'index.html', path: 'body', label: 'The page' } }) }
                                        : null
                }
              />
            )}
          </RightPanel>
        )}
      </div>

      <ShareDialog key={item?.id ?? 'space'} detail={detail.data} item={item} open={shareOpen} onOpenChange={setShareOpen} />
      {item && spaceRole === 'owner' && <PublishDialog key={`publish-${item.id}`} detail={detail.data} item={item} open={publishOpen} onOpenChange={setPublishOpen} />}
    </AppShell>
  )
}
