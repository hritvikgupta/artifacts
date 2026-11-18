import { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Globe, MessageSquare, MessagesSquare, Pencil, Plus, Share2, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { AgentBadge } from '@/components/AgentBadge'
import { AppShell } from '@/components/shell/AppShell'
import { SpaceMark } from '@/components/shell/SpaceTree'
import { SidebarOpener, TopBar } from '@/components/shell/TopBar'
import { Button } from '@/components/ui/button'
import { DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { type AskAbout, AskBox } from '@/components/space/chat/AskBox'
import { findAskRect } from '@/components/space/chat/askTarget'
import { AgentPanel } from '@/components/space/chat/AgentPanel'
import { ChatPanel } from '@/components/space/chat/ChatPanel'
import { CommentsPanel, type CommentDraft } from '@/components/space/CommentsPanel'
import { type CompareSelection, CompareView } from '@/components/space/CompareView'
import { type DashboardSelection, DashboardView } from '@/components/space/DashboardView'
import { ReportView } from '@/components/space/ReportView'
import { type DatabaseSelection, DatabaseView } from '@/components/space/DatabaseView'
import { type ProductSelection, ProductsView } from '@/components/space/ProductsView'
import { type CalendarSelection, CalendarView } from '@/components/space/CalendarView'
import { type InvoiceSelection, InvoiceView } from '@/components/space/InvoiceView'
import { type KanbanSelection, KanbanView } from '@/components/space/KanbanView'
import type { WikiSelection } from '@/components/space/WikiView'
import type { WhiteboardSelection } from '@/components/space/WhiteboardView'
import { type MediaSelection, MediaView, timeLabel } from '@/components/space/MediaView'
import { type SceneSelection, SceneView } from '@/components/space/SceneView'
import { WeatherView } from '@/components/space/WeatherView'
import type { WeatherPlace } from '@/components/space/weather/weather'
import { StockView } from '@/components/space/StockView'
import type { StockTicker } from '@/components/space/stock/stock'
import { type PollSelection, PollView } from '@/components/space/PollView'
import { type FormSelection, FormView } from '@/components/space/FormView'
import { type DiagramSelection, DiagramView } from '@/components/space/DiagramView'
import { WorkflowView } from '@/components/space/WorkflowView'
import { type TimelineSelection, TimelineView } from '@/components/space/TimelineView'
import { type PanelTab, SidePanel } from '@/components/space/SidePanel'
import { type ItemDownload, ItemControls, ItemFrame, useItemZoom } from '@/components/space/ItemFrame'
import { ArtifactBar } from '@/components/space/ArtifactBar'
import { ItemRowProvider } from '@/components/space/ItemBar'
import { RenameSpaceDialog } from '@/components/space/RenameSpaceDialog'
import { type DesignSelection, DesignView } from '@/components/space/DesignView'
import { CodeView, type PagePart } from '@/components/space/CodeView'
import { PageView } from '@/components/space/PageView'
import { type CodeSelection, linesLabel } from '@/components/space/code/CodeWorkspace'
import { type DocTarget, WordView } from '@/components/space/WordView'
import { EditableTitle } from '@/components/space/EditableTitle'
import { MapView } from '@/components/space/MapView'
import { NewItemMenu } from '@/components/space/NewItemMenu'
import { type PdfSelection, PdfView } from '@/components/space/PdfView'
import { PeopleStack } from '@/components/space/PeopleStack'
import { PublishDialog, usePublishInfo } from '@/components/space/PublishDialog'
import { ShareDialog } from '@/components/space/ShareDialog'
import { SheetView } from '@/components/space/SheetView'
import { slideAnchor, type SlideSelection, SlidesView, slideTarget } from '@/components/space/SlidesView'
import { useSpaceChannel } from '@/hooks/useSpaceChannel'
import { api, ApiError, atLeast, type ChatAnchor, type Place, type Role, ROLE_LABEL, type SpaceDetail, type Thread } from '@/lib/api'
import { useMe } from '@/lib/auth'
import { timeAgo } from '@/lib/format'
import { selectionAnchor, type SheetSelection } from '@/lib/sheet'
import { cn } from '@/lib/utils'

// The block editor is large, so only a wiki page loads it.
const WikiView = lazy(() => import('@/components/space/WikiView').then((m) => ({ default: m.WikiView })))
// Excalidraw is large, so only a whiteboard loads it.
const WhiteboardView = lazy(() => import('@/components/space/WhiteboardView').then((m) => ({ default: m.WhiteboardView })))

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
  // The open item's ⋯ menu (its File tab, in a doc or a deck, opens it too).
  const [moreOpen, setMoreOpen] = useState(false)
  // Where the open item's own controls go: its one row (ItemBar).
  const [itemBarSlot, setItemBarSlot] = useState<HTMLDivElement | null>(null)
  const [renamingSpace, setRenamingSpace] = useState(false)
  // What the open item says about itself (its description), for its row's ⋯ menu.
  const [itemAbout, setItemAbout] = useState<string | null>(null)
  const itemRow = useMemo(() => ({ itemId: itemId ?? '', slot: itemBarSlot, setAbout: setItemAbout }), [itemId, itemBarSlot])
  // The panel on the left of the item: the person's sessions with artifact (what it opens on), the team chat, or its comments.
  const [panel, setPanel] = useState<PanelTab | null>('agent')
  const [draft, setDraft] = useState<CommentDraft | null>(null)
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null)
  const [sheetSelection, setSheetSelection] = useState<SheetSelection | null>(null)
  const [slideSelection, setSlideSelection] = useState<SlideSelection | null>(null)
  // A chat message's selection, its label clicked: given to the item's view as a closed comment
  // there (no view lists or marks a closed one), which the view opens as it opens a comment: it
  // selects, opens or goes to what the message was about.
  const [askJump, setAskJump] = useState<Thread | null>(null)
  const [designSelection, setDesignSelection] = useState<DesignSelection | null>(null)
  const [mapPlace, setMapPlace] = useState<Place | null>(null)
  const [compareSelection, setCompareSelection] = useState<CompareSelection | null>(null)
  const [dashboardTile, setDashboardTile] = useState<DashboardSelection | null>(null)
  const [formQuestion, setFormQuestion] = useState<FormSelection | null>(null)
  const [diagramNode, setDiagramNode] = useState<DiagramSelection | null>(null)
  const [timelineEntry, setTimelineEntry] = useState<TimelineSelection | null>(null)
  const [databaseRecord, setDatabaseRecord] = useState<DatabaseSelection | null>(null)
  const [product, setProduct] = useState<ProductSelection | null>(null)
  const [kanbanCard, setKanbanCard] = useState<KanbanSelection | null>(null)
  // The wiki's block the caret is in, and the words selected in it when the selection was made.
  const [wikiBlock, setWikiBlock] = useState<(WikiSelection & { quote?: string }) | null>(null)
  const [boardPick, setBoardPick] = useState<WhiteboardSelection | null>(null)
  const onWikiSelection = useCallback((b: WikiSelection | null) => {
    const quote = window.getSelection()?.toString().trim().slice(0, 2000)
    setWikiBlock(b && { ...b, ...(quote ? { quote } : {}) })
  }, [])
  const [calendarEvent, setCalendarEvent] = useState<CalendarSelection | null>(null)
  const [invoiceLine, setInvoiceLine] = useState<InvoiceSelection | null>(null)
  const [mediaSpot, setMediaSpot] = useState<MediaSelection | null>(null)
  const [scenePoint, setScenePoint] = useState<SceneSelection | null>(null)
  const [weatherPlace, setWeatherPlace] = useState<WeatherPlace | null>(null)
  const [stockTicker, setStockTicker] = useState<StockTicker | null>(null)
  const [pollOption, setPollOption] = useState<PollSelection | null>(null)
  const [codeSelection, setCodeSelection] = useState<CodeSelection | null>(null)
  const [docTarget, setDocTarget] = useState<DocTarget | null>(null)
  const [pdfSelection, setPdfSelection] = useState<PdfSelection | null>(null)
  // A working page's part picked on the page.
  const [pagePart, setPagePart] = useState<PagePart | null>(null)
  // Records ticked in the database's grid (the ask box asks about them together).
  const [databaseRows, setDatabaseRows] = useState<{ table: string; tableName: string; ids: string[]; fields?: string[] } | null>(null)
  // The ask box over a selection: the item's area it stays in, where a canvas view says its
  // selection is, and the selection it was closed on (Escape, or sent).
  const [itemArea, setItemArea] = useState<HTMLDivElement | null>(null)
  // The item in full screen (its frame's button); another item opens as usual.
  const [full, setFull] = useState(false)
  useEffect(() => setFull(false), [itemId])
  const askRect = useRef<(() => DOMRect | null) | null>(null)
  const onAskRect = useCallback((fn: (() => DOMRect | null) | null) => {
    askRect.current = fn
  }, [])
  const [askDismissed, setAskDismissed] = useState<string | null>(null)

  const items = detail.data?.items
  const item = items?.find((i) => i.id === itemId) ?? null
  // The open item's zoom (its controls in the top bar, beside Share).
  const itemZoom = useItemZoom(item?.type)

  // What the ask box is about: the selection in the open item, as its view reports it (what "Comment
  // on …" is on), in a few words and what it is. A caret in text being typed is not a selection.
  const askAbout = ((): AskAbout | null => {
    if (!item) return null
    const on = (anchor: ChatAnchor, label: string, what: string, placement?: AskAbout['placement']): AskAbout => ({ anchor, label, what, placement })
    const quoted = (t: string) => `“${t.replace(/\s+/g, ' ').trim().slice(0, 40)}${t.trim().length > 40 ? '…' : ''}”`
    switch (item.type) {
      case 'slides': {
        const s = slideSelection
        if (!s || s.shape === null || (s.text && !s.text.quote.trim() && !s.cells)) return null
        const what = s.cells ? (s.cells.from.join() === s.cells.to.join() ? 'this cell' : 'these cells') : s.text?.quote.trim() ? 'these words' : 'this shape'
        return on(slideAnchor(s), slideTarget(s), what)
      }
      case 'sheet':
        return sheetSelection
          ? on(selectionAnchor(sheetSelection), sheetSelection.object ? sheetSelection.object.label : `${sheetSelection.tab} · ${sheetSelection.cell}`, sheetSelection.object ? `this ${sheetSelection.object.kind}` : sheetSelection.cell.includes(':') ? 'these cells' : 'this cell')
          : null
      case 'doc':
        // WordCraft's own formatting bar sits over selected words, so the box goes under them.
        if (!docTarget) return null
        return docTarget.kind === 'figure'
          ? on(docTarget, docTarget.label, 'this figure', 'bottom-start')
          : on({ kind: 'text', quote: docTarget.quote.trim().slice(0, 2000) }, quoted(docTarget.quote), 'these words', 'bottom-start')
      case 'design':
        return designSelection ? on({ kind: 'element', board: designSelection.board, path: designSelection.path, label: designSelection.label }, designSelection.label, 'this element') : null
      case 'map':
        return mapPlace ? on({ kind: 'place', id: mapPlace.id, label: mapPlace.title }, mapPlace.title, 'this place') : null
      case 'weather':
        return weatherPlace ? on({ kind: 'place', id: weatherPlace.id, label: weatherPlace.name }, weatherPlace.name, 'this place') : null
      case 'compare':
        return compareSelection ? on({ kind: 'option', id: compareSelection.option, criterion: compareSelection.criterion, label: compareSelection.label }, compareSelection.label, compareSelection.criterion ? 'this value' : 'this option') : null
      case 'dashboard':
        return dashboardTile ? on({ kind: 'tile', id: dashboardTile.id, label: dashboardTile.title }, dashboardTile.title, 'this tile') : null
      case 'form':
        return formQuestion ? on({ kind: 'question', name: formQuestion.name, label: formQuestion.title }, formQuestion.title, 'this question') : null
      case 'diagram':
        return diagramNode ? on({ kind: 'node', id: diagramNode.id, label: diagramNode.label }, diagramNode.label, 'this node') : null
      case 'timeline':
        return timelineEntry ? on({ kind: 'entry', id: timelineEntry.id, label: timelineEntry.title }, timelineEntry.title, 'this entry') : null
      case 'database':
        // Ticked rows first: the record open beside the grid is one of them, or the one clicked.
        if (databaseRows?.ids.length) {
          const n = databaseRows.ids.length
          const f = databaseRows.fields?.length ?? 0
          // A block of cells dragged over: its records, and only its fields.
          if (f) {
            const label = `${n} ${n === 1 ? 'record' : 'records'} × ${f} ${f === 1 ? 'field' : 'fields'} of ${databaseRows.tableName}`
            return on({ kind: 'records', table: databaseRows.table, ids: databaseRows.ids, fields: databaseRows.fields, label }, label, `these ${n * f} cells`)
          }
          const label = `${n} ${n === 1 ? 'record' : 'records'} of ${databaseRows.tableName}`
          return on({ kind: 'records', table: databaseRows.table, ids: databaseRows.ids, label }, label, n === 1 ? 'this record' : `these ${n} records`)
        }
        return databaseRecord ? on({ kind: 'record', id: databaseRecord.id, label: databaseRecord.title }, databaseRecord.title, 'this record') : null
      case 'catalog':
        return product ? on({ kind: 'product', id: product.id, label: product.title }, product.title, 'this product') : null
      case 'poll':
        return pollOption ? on({ kind: 'option', id: pollOption.id, label: pollOption.title }, pollOption.title, 'this option') : null
      case 'kanban':
        return kanbanCard ? on({ kind: 'card', id: kanbanCard.id, label: kanbanCard.title }, kanbanCard.title, 'this card') : null
      case 'calendar':
        return calendarEvent ? on({ kind: 'event', id: calendarEvent.id, label: calendarEvent.title }, calendarEvent.title, 'this event') : null
      case 'invoice':
        return invoiceLine ? on({ kind: 'clause', id: invoiceLine.id, label: invoiceLine.label }, invoiceLine.label, 'this line') : null
      case 'wiki':
        // BlockNote's formatting toolbar sits over selected words, so the box goes under them.
        if (!wikiBlock) return null
        {
          // The words selected go with it (the block alone doesn't say which).
          const quote = wikiBlock.quote
          return on({ kind: 'block', id: wikiBlock.id, label: wikiBlock.label, ...(quote ? { quote } : {}) }, quote ? quoted(quote) : wikiBlock.label, 'these words', 'bottom-start')
        }
      case 'whiteboard':
        if (!boardPick) return null
        return on({ kind: 'node', id: boardPick.ids[0], ...(boardPick.ids.length > 1 ? { ids: boardPick.ids } : {}), label: boardPick.label }, boardPick.label, boardPick.ids.length > 1 ? `these ${boardPick.ids.length} elements` : 'this element', 'top')
      case 'stock':
        return stockTicker ? on({ kind: 'ticker', id: stockTicker.id, label: `${stockTicker.symbol} · ${stockTicker.name}` }, stockTicker.symbol, 'this ticker') : null
      case 'scene':
        return scenePoint ? on({ kind: 'part', id: scenePoint.id, at: scenePoint.at, label: scenePoint.name }, scenePoint.name, 'this object') : null
      case 'media':
        if (!mediaSpot) return null
        return mediaSpot.kind === 'moment'
          ? on({ kind: 'moment', at: mediaSpot.at, label: timeLabel(mediaSpot.at) }, timeLabel(mediaSpot.at), 'this moment')
          : on({ kind: 'spot', x: mediaSpot.x, y: mediaSpot.y, label: 'On the picture' }, 'this spot', 'this spot')
      case 'pdf':
        return pdfSelection ? on({ kind: 'pdf', page: pdfSelection.page, quote: pdfSelection.quote, rects: pdfSelection.rects }, quoted(pdfSelection.quote), 'these words') : null
      case 'page':
      case 'report':
        // A part picked on the running page, else lines selected in its code.
        if (pagePart) return on({ kind: 'element', board: 'index.html', path: pagePart.path, label: pagePart.label, ...(pagePart.html ? { html: pagePart.html } : {}) }, pagePart.label, 'this part')
        return codeSelection ? on({ kind: 'lines', path: codeSelection.path, from: codeSelection.from, to: codeSelection.to, quote: '' }, `${linesLabel(codeSelection)} of ${codeSelection.path}`, 'these lines') : null
      case 'code':
        return codeSelection ? on({ kind: 'lines', path: codeSelection.path, from: codeSelection.from, to: codeSelection.to, quote: '' }, `${linesLabel(codeSelection)} of ${codeSelection.path}`, 'these lines') : null
      default:
        return null
    }
  })()
  const askKey = askAbout ? `${item?.id}:${JSON.stringify(askAbout.anchor)}` : null
  // Closed on a selection (Escape), the box comes back as soon as the selection changes: another one, or none and
  // then the same one again.
  const [lastAskKey, setLastAskKey] = useState(askKey)
  if (askKey !== lastAskKey) {
    setLastAskKey(askKey)
    setAskDismissed(null)
  }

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
    setBoardPick(null)
    setPdfSelection(null)
    setPagePart(null)
  }, [itemId])

  // The open item's publishing, for the top bar: Publish, Published, or Publish changes.
  const publishInfo = usePublishInfo(item, detail.data?.role === 'owner' && !!item?.published)

  const itemThreads = useMemo(() => (threadsQuery.data ?? []).filter((t) => t.item_id === itemId), [threadsQuery.data, itemId])
  // What the item's view is given: its comments, and the chat message's selection being gone to.
  const viewThreads = useMemo(() => (askJump && askJump.item_id === itemId ? [...itemThreads, askJump] : itemThreads), [askJump, itemThreads, itemId])
  const activeThread = viewThreads.find((t) => t.id === activeThreadId) ?? null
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

  /** Goes to what a chat message was about (its label clicked): the view selects it, as for a comment. */
  const goToAsked = useCallback(
    (a: ChatAnchor) => {
      if (!item) return
      const anchor: Thread['anchor'] = a.kind === 'records' ? { kind: 'record', id: a.ids[0], label: a.label } : a
      const id = `ask:${Date.now()}`
      setAskJump({ id, item_id: item.id, item_title: item.title, item_type: item.type, anchor, resolved: true, comments: [] })
      setActiveThreadId(id)
      // Once the view has gone there it is let go, so a later refresh of the comments doesn't go there again.
      setTimeout(() => setActiveThreadId((cur) => (cur === id ? null : cur)), 1200)
    },
    [item],
  )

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

  // The box over a selection: wherever the person may comment; asking an agent too where the space's chat is theirs.
  const canAsk = !!askAbout && atLeast(role, 'comment') && askDismissed !== askKey
  const canChat = !guest && (detail.data?.agents.length ?? 0) > 0
  const canEditItem = atLeast(role, 'edit')
  const openComments = itemThreads.filter((t) => !t.resolved).length

  // What the open item downloads as (in its ⋯ menu).
  const downloads: ItemDownload[] = !item
    ? []
    : item.type === 'pdf'
      ? [{ label: 'Open original', href: `/api/items/${item.id}/file` }]
      : item.type === 'sheet'
        ? [
            { label: 'Download Excel (.xlsx)', href: `/api/items/${item.id}/sheet/export?format=xlsx` },
            { label: `Download CSV${sheetSelection ? ` (${sheetSelection.tab})` : ''}`, href: `/api/items/${item.id}/sheet/export?format=csv${sheetSelection ? `&tab=${encodeURIComponent(sheetSelection.tab)}` : ''}` },
          ]
        : item.type === 'slides'
          ? [
              { label: 'Download PowerPoint (.pptx)', href: `/api/items/${item.id}/slides/export?format=pptx` },
              { label: 'Download PDF', href: `/api/items/${item.id}/slides/export?format=pdf` },
            ]
          : item.type === 'doc'
            ? [
                { label: 'Download Word (.docx)', href: `/api/items/${item.id}/doc/export?format=docx` },
                { label: 'Download PDF', href: `/api/items/${item.id}/doc/export?format=pdf` },
              ]
            : item.type === 'page' || item.type === 'report'
              ? [{ label: `Download ${item.type} (.html)`, href: `/api/items/${item.id}/page/export` }]
              : []

  // Share, Publish, and the comments and chat toggles: an empty space's bar has them as buttons (actions); an open
  // item's ⋯ menu as its first items (actionItems), the same on every item.
  const panelTabs = guest ? (['comments'] as const) : (['agent', 'chat', 'comments'] as const)
  const PANEL_NAME: Record<PanelTab, string> = { agent: 'agent', chat: 'team chat', comments: 'comments' }
  const panelIcon = (tab: PanelTab) => (tab === 'comments' ? <MessageSquare /> : tab === 'agent' ? <Sparkles /> : <MessagesSquare />)
  const publishLabel = item?.published && publishInfo.data?.changed ? 'Publish changes' : item?.published ? 'Published' : 'Publish'
  const actions = (
    <>
      <Button size="sm" variant="outline" className="h-7" onClick={() => setShareOpen(true)}>
        <Share2 /> Share
      </Button>
      {item && spaceRole === 'owner' && (
        <Button size="sm" variant="outline" className="h-7" onClick={() => setPublishOpen(true)}>
          {item.published && publishInfo.data?.changed ? <span className="size-1.5 rounded-full bg-amber-500" /> : <Globe className={item.published ? 'text-emerald-600' : undefined} />} {publishLabel}
        </Button>
      )}
      {panelTabs.map((tab) => (
        <Tooltip key={tab}>
          <TooltipTrigger
            render={
              <Button
                size="sm"
                variant="ghost"
                aria-pressed={panel === tab}
                aria-label={`${panel === tab ? 'Hide' : 'Show'} ${PANEL_NAME[tab]}`}
                className={cn('h-7 gap-1.5 px-2 text-muted-foreground', panel === tab && 'bg-muted text-foreground')}
                onClick={() => setPanel((p) => (p === tab ? null : tab))}
              />
            }
          >
            {panelIcon(tab)}
            {tab === 'comments' && openComments > 0 && <span className="tabular-nums">{openComments}</span>}
          </TooltipTrigger>
          <TooltipContent>{panel === tab ? 'Hide' : 'Show'} {PANEL_NAME[tab]}</TooltipContent>
        </Tooltip>
      ))}
    </>
  )
  const actionItems = (
    <>
      <DropdownMenuItem onClick={() => setShareOpen(true)}>
        <Share2 /> Share
      </DropdownMenuItem>
      {item && spaceRole === 'owner' && (
        <DropdownMenuItem onClick={() => setPublishOpen(true)}>
          <Globe /> {publishLabel}
        </DropdownMenuItem>
      )}
      {panelTabs.map((tab) => (
        <DropdownMenuItem key={tab} onClick={() => setPanel((p) => (p === tab ? null : tab))}>
          {panelIcon(tab)} {panel === tab ? 'Hide' : 'Show'} {PANEL_NAME[tab]}
          {tab === 'comments' && openComments > 0 ? ` (${openComments})` : ''}
        </DropdownMenuItem>
      ))}
    </>
  )
  const peopleStack = <PeopleStack people={people} agents={detail.data.agents} itemTitles={itemTitles} />

  return (
    <AppShell space={openSpace}>
      {/* An empty space: its own bar (its name, Share, comments and chat). An item open: its one row, below. */}
      {!item && (
        <TopBar
          actions={
            <>
              {peopleStack}
              {actions}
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
          {role !== 'owner' && <span className="ml-1 shrink-0 rounded border px-1.5 text-[11px] leading-4 text-muted-foreground">{ROLE_LABEL[role]}</span>}
        </TopBar>
      )}

      <div className="grid min-h-0 flex-1" style={{ gridTemplateColumns: `${panel ? '22rem ' : ''}minmax(0,1fr)` }}>
        {panel && (
          <SidePanel tab={guest && panel !== 'comments' ? 'comments' : panel} onTab={setPanel} onClose={() => setPanel(null)} comments={openComments} chat={!guest} lead={item ? <SidebarOpener /> : null}>
            {panel === 'agent' && !guest ? (
              <AgentPanel key={space.id} detail={detail.data} item={item} onAnchor={goToAsked} />
            ) : panel === 'chat' && !guest ? (
              <ChatPanel detail={detail.data} item={item} meId={me.id} onAnchor={goToAsked} />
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
                                    : item.type === 'whiteboard' && boardPick
                                      ? { label: `Comment on ${boardPick.label}`, start: () => startComment({ anchor: { kind: 'node', id: boardPick.ids[0], ...(boardPick.ids.length > 1 ? { ids: boardPick.ids } : {}), label: boardPick.label } }) }
                                    : item.type === 'calendar' && calendarEvent
                                      ? { label: `Comment on ${calendarEvent.title}`, start: () => startComment({ anchor: { kind: 'event', id: calendarEvent.id, label: calendarEvent.title } }) }
                                    : (item.type === 'page' || item.type === 'report') && pagePart
                                      ? { label: `Comment on ${pagePart.label}`, start: () => startComment({ anchor: { kind: 'element', board: 'index.html', path: pagePart.path, label: pagePart.label } }) }
                                    : (item.type === 'code' || item.type === 'page' || item.type === 'report') && codeSelection
                                      ? {
                                          label: `Comment on ${linesLabel(codeSelection)} of ${codeSelection.path}`,
                                          start: () => startComment({ anchor: { kind: 'lines', path: codeSelection.path, from: codeSelection.from, to: codeSelection.to, quote: '' } }),
                                        }
                                      : item.type === 'page' || item.type === 'report'
                                        ? { label: `Comment on the whole ${item.type}`, start: () => startComment({ anchor: { kind: 'element', board: 'index.html', path: 'body', label: item.type === 'report' ? 'The report' : 'The page' } }) }
                                        : null
                }
              />
            )}
          </SidePanel>
        )}
        <div className={cn('flex min-h-0 min-w-0 flex-col', full && 'fixed inset-0 z-40 bg-background')}>
          {item ? (
            <>
            <ArtifactBar
              item={item}
              onRename={
                canEditItem
                  ? async (title) => {
                      await api.patch(`/items/${item.id}`, { title })
                      queryClient.invalidateQueries({ queryKey: ['space', space.id] })
                    }
                  : null
              }
              lead={!panel && !full ? <SidebarOpener /> : null}
              slot={setItemBarSlot}
              controls={<ItemControls zoom={itemZoom} full={full} onFull={setFull} />}
              people={peopleStack}
              menuOpen={moreOpen}
              onMenuOpen={setMoreOpen}
              menu={
                <>
                  {actionItems}
                  {downloads.length > 0 && (
                    <>
                      <DropdownMenuSeparator />
                      {downloads.map((d) => (
                        <DropdownMenuItem key={d.href} onClick={() => window.open(d.href, '_blank')}>
                          <Download /> {d.label}
                        </DropdownMenuItem>
                      ))}
                    </>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
                      In <SpaceMark space={space} className="size-3.5 text-[8px]" /> <span className="truncate">{space.title}</span>
                    </DropdownMenuLabel>
                    {item.created_by_agent && (
                      <DropdownMenuLabel className="flex items-center gap-1.5 text-xs font-normal text-muted-foreground">
                        Made by <AgentBadge name={item.created_by_agent} />
                      </DropdownMenuLabel>
                    )}
                    <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Edited {timeAgo(item.updated_at)}</DropdownMenuLabel>
                    {role !== 'owner' && <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">You: {ROLE_LABEL[role]}</DropdownMenuLabel>}
                    {itemAbout && <DropdownMenuLabel className="line-clamp-4 text-xs font-normal whitespace-normal text-muted-foreground">{itemAbout}</DropdownMenuLabel>}
                  </DropdownMenuGroup>
                  {canEdit && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => setRenamingSpace(true)}>
                        <Pencil /> Rename space…
                      </DropdownMenuItem>
                    </>
                  )}
                </>
              }
            />
            <ItemRowProvider value={itemRow}>
            <ItemFrame zoom={itemZoom} areaRef={setItemArea}>
              {item.type === 'sheet' && (
                <SheetView
                  key={item.id}
                  item={item}
                  role={role}
                  me={me}
                  threads={viewThreads}
                  activeThreadId={activeThreadId}
                  onSelection={setSheetSelection}
                  onFocusThread={(id) => (id ? focusThread(id) : setActiveThreadId(null))}
                  onStartComment={startComment}
                  onAskRect={onAskRect}
                />
              )}
              {item.type === 'doc' && (
                <WordView
                  key={item.id}
                  item={item}
                  role={role}
                  me={me}
                  threads={viewThreads}
                  activeThreadId={activeThreadId}
                  onSelection={setDocTarget}
                  onFocusThread={(id) => (id ? focusThread(id) : setActiveThreadId(null))}
                  onStartComment={startComment}
                  onFileMenu={() => setMoreOpen(true)}
                  onAskRect={onAskRect}
                />
              )}
              {item.type === 'slides' && (
                <SlidesView
                  key={item.id}
                  item={item}
                  role={role}
                  me={me}
                  threads={viewThreads}
                  activeThreadId={activeThreadId}
                  onSelection={setSlideSelection}
                  onFocusThread={(id) => (id ? focusThread(id) : setActiveThreadId(null))}
                  onStartComment={startComment}
                  onOpenComments={() => setPanel('comments')}
                  onFileMenu={() => setMoreOpen(true)}
                  onAskRect={onAskRect}
                />
              )}
              {item.type === 'design' && (
                <DesignView key={item.id} item={item} role={role} activeThread={activeThread} onSelection={setDesignSelection} />
              )}
              {item.type === 'map' && (
                <MapView key={item.id} item={item} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setMapPlace} />
              )}
              {item.type === 'compare' && (
                <CompareView key={item.id} item={item} role={role} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setCompareSelection} />
              )}
              {item.type === 'dashboard' && (
                <DashboardView key={item.id} item={item} role={role} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setDashboardTile} />
              )}
              {item.type === 'report' && (
                <ReportView
                  key={item.id}
                  item={item}
                  role={role}
                  me={me}
                  threads={viewThreads}
                  activeThreadId={activeThreadId}
                  onFocusThread={(id) => (id ? focusThread(id) : setActiveThreadId(null))}
                  onStartComment={startComment}
                  onSelection={setCodeSelection}
                  onPart={setPagePart}
                  onAskRect={onAskRect}
                />
              )}
              {item.type === 'form' && (
                <FormView key={item.id} item={item} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setFormQuestion} />
              )}
              {item.type === 'diagram' && (
                <DiagramView key={item.id} item={item} role={role} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setDiagramNode} />
              )}
              {item.type === 'workflow' && <WorkflowView key={item.id} item={item} role={role} />}
              {item.type === 'timeline' && (
                <TimelineView key={item.id} item={item} role={role} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setTimelineEntry} />
              )}
              {item.type === 'database' && (
                <DatabaseView key={item.id} item={item} role={role} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setDatabaseRecord} onRows={setDatabaseRows} />
              )}
              {item.type === 'catalog' && (
                <ProductsView key={item.id} item={item} role={role} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setProduct} />
              )}
              {item.type === 'kanban' && (
                <KanbanView key={item.id} item={item} role={role} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setKanbanCard} />
              )}
              {item.type === 'media' && <MediaView key={item.id} item={item} role={role} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setMediaSpot} />}
              {item.type === 'weather' && <WeatherView key={item.id} item={item} role={role} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setWeatherPlace} />}
              {item.type === 'stock' && <StockView key={item.id} item={item} role={role} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setStockTicker} />}
              {item.type === 'scene' && <SceneView key={item.id} item={item} role={role} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setScenePoint} />}
              {item.type === 'invoice' && <InvoiceView key={item.id} item={item} role={role} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setInvoiceLine} />}
              {item.type === 'wiki' && (
                <Suspense fallback={<div className="h-full bg-background" />}>
                  <WikiView key={item.id} item={item} role={role} me={me} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={onWikiSelection} />
                </Suspense>
              )}
              {item.type === 'whiteboard' && (
                <Suspense fallback={<div className="h-full bg-background" />}>
                  <WhiteboardView key={item.id} item={item} role={role} me={me} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setBoardPick} onAskRect={onAskRect} />
                </Suspense>
              )}
              {item.type === 'calendar' && (
                <CalendarView key={item.id} item={item} role={role} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setCalendarEvent} />
              )}
              {item.type === 'poll' && (
                <PollView key={item.id} item={item} role={role} threads={viewThreads} activeThreadId={activeThreadId} onFocusThread={focusThread} onSelection={setPollOption} canAsk={!guest && atLeast(role, 'comment') && (detail.data?.agents.length ?? 0) > 0} />
              )}
              {item.type === 'code' && (
                <CodeView
                  key={item.id}
                  item={item}
                  role={role}
                  me={me}
                  threads={viewThreads}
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
                  threads={viewThreads}
                  activeThreadId={activeThreadId}
                  onFocusThread={(id) => (id ? focusThread(id) : setActiveThreadId(null))}
                  onStartComment={startComment}
                  onSelection={setCodeSelection}
                  onPart={setPagePart}
                  onAskRect={onAskRect}
                />
              )}
              {item.type === 'pdf' && (
                <PdfView
                  key={item.id}
                  item={item}
                  role={role}
                  threads={viewThreads}
                  activeThreadId={activeThreadId}
                  onFocusThread={focusThread}
                  onStartComment={startComment}
                  onSelection={setPdfSelection}
                />
              )}
            </ItemFrame>
            </ItemRowProvider>
            </>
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

        {/* The box over a selection: ask one of the space's agents about it, in the item's chat. */}
        {item && askAbout && canAsk && detail.data && itemArea && (
          <AskBox
            key={item.id}
            detail={detail.data}
            item={item}
            meId={me.id}
            about={askAbout}
            boundary={itemArea}
            getRect={() => findAskRect(askAbout.anchor, itemArea, askRect.current)}
            chat={canChat}
            // Sent or commented, the box stays on the selection, empty, for the next one (Escape closes it).
            onCommented={(threadId) => {
              setPanel('comments')
              setActiveThreadId(threadId)
            }}
            onSent={() => setPanel('chat')}
            onDismiss={() => setAskDismissed(askKey)}
          />
        )}
      </div>

      <RenameSpaceDialog space={space} open={renamingSpace} onOpenChange={setRenamingSpace} />
      <ShareDialog key={item?.id ?? 'space'} detail={detail.data} item={item} open={shareOpen} onOpenChange={setShareOpen} />
      {item && spaceRole === 'owner' && <PublishDialog key={`publish-${item.id}`} detail={detail.data} item={item} open={publishOpen} onOpenChange={setPublishOpen} />}
    </AppShell>
  )
}
