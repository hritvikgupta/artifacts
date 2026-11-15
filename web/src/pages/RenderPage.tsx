import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { CompareView } from '@/components/space/CompareView'
import { DashboardView } from '@/components/space/DashboardView'
import { DatabaseView } from '@/components/space/DatabaseView'
import { ProductsView } from '@/components/space/ProductsView'
import { CalendarView } from '@/components/space/CalendarView'
import { InvoiceView } from '@/components/space/InvoiceView'
import { SceneView } from '@/components/space/SceneView'
import { WeatherView } from '@/components/space/WeatherView'
import { StockView } from '@/components/space/StockView'
import { MediaView } from '@/components/space/MediaView'
import { KanbanView } from '@/components/space/KanbanView'
import { PollView } from '@/components/space/PollView'
import { FormView } from '@/components/space/FormView'
import { DiagramView } from '@/components/space/DiagramView'
import { TimelineView } from '@/components/space/TimelineView'
import { WorkflowView } from '@/components/space/WorkflowView'
import { api, type SpaceDetail, type Thread } from '@/lib/api'

const noop = () => {}
// The block editor is large, so only a wiki page loads it.
const WikiView = lazy(() => import('@/components/space/WikiView').then((m) => ({ default: m.WikiView })))
const WhiteboardView = lazy(() => import('@/components/space/WhiteboardView').then((m) => ({ default: m.WhiteboardView })))
/** A moment from the address: seconds ("83") or minutes and seconds ("1:23"). */
const parseAt = (v: string) => v.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)

/**
 * One item drawn alone, at full height, for the server's screenshots of it (an agent's render tool):
 * the same view people see, without the app around it. `[data-render-ready]` appears once it is drawn.
 */
export function RenderPage() {
  const { spaceId = '', itemId = '' } = useParams()
  const [params] = useSearchParams()
  const detail = useQuery({ queryKey: ['space', spaceId], queryFn: () => api.get<SpaceDetail>(`/spaces/${spaceId}`) })
  const threads = useQuery({ queryKey: ['threads', spaceId], queryFn: () => api.get<Thread[]>(`/spaces/${spaceId}/threads`) })
  const item = detail.data?.items.find((i) => i.id === itemId)
  const itemThreads = (threads.data ?? []).filter((t) => t.item_id === itemId)
  const [ready, setReady] = useState(false)
  // Views that load their own data (a dashboard's numbers) say when they have it.
  const [viewReady, setViewReady] = useState(false)
  const ownData = item?.type === 'wiki' || item?.type === 'whiteboard' || item?.type === 'dashboard' || item?.type === 'form' || item?.type === 'diagram' || item?.type === 'timeline' || item?.type === 'database' || item?.type === 'kanban' || item?.type === 'calendar' || item?.type === 'poll' || item?.type === 'media' || item?.type === 'scene' || item?.type === 'weather' || item?.type === 'stock' || item?.type === 'invoice' || item?.type === 'workflow'
  const onReady = useCallback(() => setViewReady(true), [])

  useEffect(() => {
    if (!item || !threads.isSuccess || (ownData && !viewReady)) return
    // Two frames: React has committed and the browser has laid it out.
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setReady(true)))
    return () => cancelAnimationFrame(id)
  }, [item, threads.isSuccess, ownData, viewReady])

  if (detail.isError) return <p data-render-ready className="p-8 text-sm">{(detail.error as Error).message}</p>
  if (!item) return null
  return (
    <div data-render-ready={ready || undefined} className="min-h-svh bg-background">
      {item.type === 'compare' ? (
        <CompareView item={item} role="view" threads={itemThreads} activeThreadId={null} onFocusThread={noop} onSelection={noop} render initialView={params.get('view') === 'table' ? 'table' : 'cards'} />
      ) : item.type === 'dashboard' ? (
        <DashboardView item={item} role="view" threads={itemThreads} activeThreadId={null} onFocusThread={noop} onSelection={noop} render onReady={onReady} />
      ) : item.type === 'form' ? (
        <FormView item={item} threads={itemThreads} activeThreadId={null} onFocusThread={noop} onSelection={noop} render initialView={params.get('view') === 'responses' ? 'responses' : 'form'} onReady={onReady} />
      ) : item.type === 'diagram' ? (
        <DiagramView item={item} role="view" threads={itemThreads} activeThreadId={null} onFocusThread={noop} onSelection={noop} render onReady={onReady} />
      ) : item.type === 'timeline' ? (
        <TimelineView item={item} role="view" threads={itemThreads} activeThreadId={null} onFocusThread={noop} onSelection={noop} render initialView={params.get('view') === 'list' ? 'list' : 'chart'} onReady={onReady} />
      ) : item.type === 'database' ? (
        <DatabaseView item={item} role="view" threads={itemThreads} activeThreadId={null} onFocusThread={noop} onSelection={noop} render onReady={onReady} initialTable={params.get('table') ?? undefined} initialRecord={params.get('record') ?? undefined} />
      ) : item.type === 'poll' ? (
        <PollView item={item} role="view" threads={itemThreads} activeThreadId={null} onFocusThread={noop} onSelection={noop} render onReady={onReady} />
      ) : item.type === 'kanban' ? (
        <KanbanView item={item} role="view" threads={itemThreads} activeThreadId={null} onFocusThread={noop} onSelection={noop} render onReady={onReady} />
      ) : item.type === 'media' ? (
        <MediaView item={item} role="view" threads={itemThreads} activeThreadId={null} onFocusThread={noop} onSelection={noop} render onReady={onReady} initialAt={params.get('at') ? parseAt(params.get('at')!) : undefined} />
      ) : item.type === 'scene' ? (
        <SceneView item={item} role="view" threads={itemThreads} activeThreadId={null} onFocusThread={noop} onSelection={noop} render onReady={onReady} initialView={params.get('view') ?? undefined} />
      ) : item.type === 'weather' ? (
        <div className="h-svh">
          <WeatherView item={item} role="view" threads={itemThreads} activeThreadId={null} onFocusThread={noop} onSelection={noop} render onReady={onReady} initial={{ layer: params.get('layer') ?? undefined, hours: params.get('hours') ? Number(params.get('hours')) : undefined, place: params.get('place') ?? undefined }} />
        </div>
      ) : item.type === 'stock' ? (
        <StockView item={item} role="view" threads={itemThreads} activeThreadId={null} onFocusThread={noop} onSelection={noop} render onReady={onReady} initial={{ range: params.get('range') ?? undefined, ticker: params.get('ticker') ?? undefined, table: params.get('table') ?? undefined }} />
      ) : item.type === 'invoice' ? (
        <InvoiceView item={item} role="view" threads={itemThreads} activeThreadId={null} onFocusThread={noop} onSelection={noop} render onReady={onReady} />
      ) : item.type === 'calendar' ? (
        <CalendarView item={item} role="view" threads={itemThreads} activeThreadId={null} onFocusThread={noop} onSelection={noop} render onReady={onReady} initialDate={params.get('date') ?? undefined} />
      ) : item.type === 'wiki' ? (
        <Suspense fallback={null}>
          <WikiView item={item} role="view" threads={itemThreads} activeThreadId={null} onFocusThread={noop} onSelection={noop} render onReady={onReady} />
        </Suspense>
      ) : item.type === 'whiteboard' ? (
        <Suspense fallback={null}>
          <WhiteboardView item={item} role="view" threads={itemThreads} activeThreadId={null} onFocusThread={noop} onSelection={noop} render area={params.get('area')} onReady={onReady} />
        </Suspense>
      ) : item.type === 'workflow' ? (
        <div className="h-svh">
          <WorkflowView item={item} role="view" render onReady={onReady} initialBlock={params.get('block') ?? undefined} />
        </div>
      ) : item.type === 'catalog' ? (
        <ProductsView item={item} role="view" threads={itemThreads} activeThreadId={null} onFocusThread={noop} onSelection={noop} render initialProduct={params.get('product') ?? undefined} />
      ) : (
        <p className="p-8 text-sm">This kind of item has its own render tool.</p>
      )}
    </div>
  )
}
