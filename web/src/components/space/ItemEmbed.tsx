/**
 * Another item of the space shown inside a page — a wiki page or a report — with its name and a way to
 * open it: in the app, the item as it is now; on a public page, that item's own published version.
 */
import { lazy, type ReactNode, Suspense } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router'
import { ItemIcon, TYPE_LABEL } from '@/components/space/ItemIcon'
import { Skeleton } from '@/components/ui/skeleton'
import { api, type Item, type ItemType, type PublicMeta } from '@/lib/api'
import { cn } from '@/lib/utils'

export const PublicBody = lazy(() => import('@/pages/PublicPage').then((m) => ({ default: m.PublicBody })))

/** The kinds drawn inside a page; the others (a spreadsheet, a document) are a link to open them. */
export const SHOWN_IN_PAGE: ItemType[] = ['database', 'kanban', 'calendar', 'timeline', 'dashboard', 'diagram', 'poll', 'compare', 'map', 'stock', 'weather', 'catalog']

/** A row that opens an item: a page inside this one, or a kind that isn't drawn in a page. */
export function OpenRow({ type, title, to, where }: { type: ItemType; title: string; to: string; where?: string }) {
  return (
    <Link to={to} data-wiki-link contentEditable={false} className="group flex items-center gap-2 rounded-md px-1.5 py-1 text-[15px] font-medium hover:bg-muted">
      <ItemIcon type={type} />
      <span className="min-w-0 truncate underline decoration-border underline-offset-4 group-hover:decoration-foreground/40">{title}</span>
      {where && <span className="shrink-0 text-xs text-muted-foreground">{where}</span>}
    </Link>
  )
}

/** An item in the page, with its name and a way to open it, at a height that keeps the page readable. */
export function Frame({ type, title, to, height = 440, className, children }: { type: ItemType; title: string; to: string; height?: number; className?: string; children: ReactNode }) {
  return (
    <div data-wiki-frame contentEditable={false} className={cn('my-1 w-full overflow-hidden rounded-lg border bg-background', className)}>
      <div className="flex h-9 items-center gap-2 border-b px-3">
        <ItemIcon type={type} />
        <span className="min-w-0 truncate text-[13px] font-medium">{title}</span>
        <span className="text-xs text-muted-foreground">{TYPE_LABEL[type]}</span>
        <Link to={to} className="ml-auto flex shrink-0 items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground">
          Open <ArrowUpRight className="size-3.5" />
        </Link>
      </div>
      <div style={{ height }}>
        <Suspense fallback={<Skeleton className="m-3 h-[calc(100%-1.5rem)]" />}>{children}</Suspense>
      </div>
    </div>
  )
}

/** An item shown on a public page, from its own published version. */
export function PublishedItem({ slug }: { slug: string }) {
  const source = `/public/p/${slug}`
  const meta = useQuery({ queryKey: ['public', source], queryFn: () => api.get<PublicMeta>(source), retry: false })
  if (!meta.data) return <Skeleton className="m-3 h-[calc(100%-1.5rem)]" />
  const m = meta.data
  const item: Item = { ...m.item, space_id: m.space.id, position: 0, created_by: '', created_at: m.item.updated_at }
  return <PublicBody item={item} source={source} base={`/api${source}`} />
}
