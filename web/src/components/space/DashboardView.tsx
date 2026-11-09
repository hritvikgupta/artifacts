import { type ReactNode, useContext, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { type Layout, Responsive, useContainerWidth } from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import Markdown from 'react-markdown'
import { AlertTriangle, LayoutDashboard, MessageSquare, Search, WandSparkles } from 'lucide-react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { useBrandFonts } from '@/components/brand/brand'
import { BrandFonts } from '@/components/brand/PublicFrame'
import { TileChart } from '@/components/space/DashboardCharts'
import { DashboardCustomize } from '@/components/space/DashboardLook'
import { ItemIcon } from '@/components/space/ItemIcon'
import { Button } from '@/components/ui/button'
import { api, atLeast, type DashboardInfo, type DashboardLook, type Item, type ResolvedTile, type Role, type Thread, type TileData } from '@/lib/api'
import { cn } from '@/lib/utils'

/** What a new comment would be on: a tile. */
export type DashboardSelection = { id: string; title: string }

/** A grid row and the gap between tiles, in px: a tile h rows tall is h × ROW + (h − 1) × GAP (the server's 44 px a row). */
const ROW = 36
const GAP = 8
/** The grid by the width it has: 12 columns, then 6 (headline numbers two to a row), then one. */
const BREAKPOINTS = { lg: 760, md: 480, sm: 0 }
const COLUMNS = { lg: 12, md: 6, sm: 1 }

/** What every tile takes from the dashboard's look. */
export type Look = { look: DashboardLook; fontReady: number; animate: boolean }

export function NumberTile({ tile, data, look, figureClassName }: { tile: ResolvedTile; data: Extract<TileData, { kind: 'number' }>; look: Look; figureClassName?: string }) {
  const c = data.compare
  const delta = c && data.value !== null && c.value !== null && c.value !== 0 ? (data.value - c.value) / Math.abs(c.value) : null
  const good = delta === null || delta === 0 || !tile.better ? null : delta > 0 === (tile.better === 'higher')
  return (
    <div className="flex h-full min-h-0 flex-col">
      <p className={cn('truncate text-[28px] leading-[34px] font-semibold tracking-[-0.02em] tabular-nums', figureClassName)}>{data.text || '—'}</p>
      {c && (
        <p className="mt-1 flex min-w-0 items-center gap-2 text-[12px] leading-5">
          {delta !== null && (
            <span
              className={cn(
                'shrink-0 px-1.5 font-medium tabular-nums',
                good === true ? 'bg-emerald-50 text-emerald-700' : good === false ? 'bg-rose-50 text-rose-700' : 'bg-muted text-muted-foreground',
              )}
            >
              {delta > 0 ? '▲' : delta < 0 ? '▼' : ''} {`${delta > 0 ? '+' : ''}${(delta * 100).toFixed(Math.abs(delta) < 0.1 ? 1 : 0)}%`}
            </span>
          )}
          <span className="truncate text-muted-foreground" title={`${tile.compare_label ?? 'Compared with'}: ${c.text}`}>
            {tile.compare_label ?? `vs ${c.text}`}
          </span>
        </p>
      )}
      {/* The trend line takes whatever height the tile has under the figure. */}
      {data.trend && look.look.trends !== false && (
        <div className="-mx-1 mt-1.5 min-h-9 flex-1">
          <TileChart tile={tile} data={data} {...look} />
        </div>
      )}
    </div>
  )
}

/**
 * A table fills its tile: spare height is shared by the rows, more rows than fit scroll under a fixed
 * header. With the look's search bar, only the rows with the words typed in any cell show, at their own
 * height.
 */
function TableTile({ data, query }: { data: Extract<TileData, { kind: 'table' }>; query: string }) {
  const words = query.trim().toLowerCase()
  const rows = words ? data.rows.filter((r) => r.some((v) => v.toLowerCase().includes(words))) : data.rows
  return (
    <div className="-mx-3 h-full overflow-auto">
      <table className={cn('w-full border-collapse text-[12.5px]', !words && 'h-full')}>
        <thead className="sticky top-0 z-10 bg-background">
          <tr className="h-[30px] border-y">
            {data.header.map((h, c) => (
              <th key={c} className={cn('px-3 text-left align-middle text-[11px] font-medium tracking-wide whitespace-nowrap text-muted-foreground uppercase', data.numeric[c] && 'text-right')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {!rows.length && (
            <tr className="h-[29px]">
              <td colSpan={data.header.length} className="px-3 align-middle text-muted-foreground">
                No rows with “{query.trim()}”
              </td>
            </tr>
          )}
          {rows.map((r, i) => (
            <tr key={i} className="h-[29px] border-b last:border-b-0 hover:bg-muted/50">
              {r.map((v, c) => (
                <td key={c} className={cn('px-3 align-middle whitespace-nowrap', data.numeric[c] && 'text-right tabular-nums')}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function TextTile({ text }: { text: string }) {
  return (
    <div className="h-full overflow-auto text-[13.5px] leading-relaxed">
      <Markdown
        components={{
          h1: ({ children }) => <h3 className="mb-2 text-base font-semibold">{children}</h3>,
          h2: ({ children }) => <h3 className="mt-3 mb-1.5 text-[14px] font-semibold first:mt-0">{children}</h3>,
          h3: ({ children }) => <h4 className="mt-3 mb-1 text-[13px] font-semibold first:mt-0">{children}</h4>,
          p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
          ul: ({ children }) => <ul className="mb-2 list-disc space-y-1 pl-5 last:mb-0">{children}</ul>,
          ol: ({ children }) => <ol className="mb-2 list-decimal space-y-1 pl-5 last:mb-0">{children}</ol>,
          a: ({ children, href }) => (
            <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2">
              {children}
            </a>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  )
}

/**
 * A dashboard or report: tiles on a 12-column grid — headline numbers, charts, tables and text — whose
 * numbers are read from the space's spreadsheets, and read again whenever one of them is saved. People with
 * edit access drag a tile by its header and resize it from its corner; the new layout is saved for everyone.
 * Selecting a tile is what a new comment is on; tiles with open comments are ringed.
 */
export function DashboardView({ item, role, threads, activeThreadId, onFocusThread, onSelection, render, onReady, source }: {
  item: Item
  role: Role
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (selection: DashboardSelection | null) => void
  /** Drawn for a screenshot: no animation, nothing to drag. */
  render?: boolean
  onReady?: () => void
  /** On a public page: where its data comes from (no sheet to open, nothing to change). */
  source?: string
}) {
  const query = useQuery({
    queryKey: ['dashboard', item.id, item.updated_at, source],
    queryFn: () => api.get<DashboardInfo>(source ? `${source}/dashboard` : `/items/${item.id}/dashboard`),
    placeholderData: (prev) => prev,
  })
  const tiles = useMemo(() => query.data?.tiles ?? [], [query.data])
  const [selected, setSelected] = useState<string | null>(null)
  /** What is typed in each table's search bar, by tile. */
  const [searches, setSearches] = useState<Record<string, string>>({})
  const canEdit = atLeast(role, 'edit') && !render
  const animate = !render
  const navigate = useNavigate()
  // On a page published in a brand with its own body font, that font, over the dashboard's.
  const brandBody = useContext(BrandFonts).body
  const lookData = useMemo(() => (query.data?.look && brandBody ? { ...query.data.look, font: brandBody } : query.data?.look), [query.data?.look, brandBody])
  const font = lookData?.font
  useBrandFonts(query.data?.font_href)
  const [fontReady, setFontReady] = useState(0)
  useEffect(() => {
    if (!font) return
    let live = true
    document.fonts.load(`12px '${font}'`).then(() => live && setFontReady((n) => n + 1), () => {})
    return () => {
      live = false
    }
  }, [font])
  const look = useMemo<Look>(() => ({ look: lookData ?? {}, fontReady, animate }), [lookData, fontReady, animate])

  useEffect(() => {
    if (query.data) onReady?.()
  }, [query.data, onReady])

  const open = useMemo(() => {
    const by = new Map<string, Thread[]>()
    for (const t of threads) if (!t.resolved && t.anchor.kind === 'tile') by.set(t.anchor.id, [...(by.get(t.anchor.id) ?? []), t])
    return by
  }, [threads])

  useEffect(() => {
    const t = tiles.find((x) => x.id === selected)
    onSelection(t ? { id: t.id, title: t.title } : null)
  }, [selected, tiles, onSelection])

  // Opening a tile's comment in the panel selects the tile and brings it into view.
  useEffect(() => {
    const t = threads.find((x) => x.id === activeThreadId)
    if (t?.anchor.kind !== 'tile') return
    const id = t.anchor.id
    setSelected(id)
    requestAnimationFrame(() => document.querySelector(`[data-tile="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))
  }, [activeThreadId, threads])

  if (query.isPending) return <div className="h-full" />
  if (query.isError) return <p className="p-8 text-sm text-destructive">{(query.error as Error).message}</p>

  if (!tiles.length) {
    return (
      <div className="grid h-full place-items-center px-6 text-center">
        <div className="max-w-sm">
          <LayoutDashboard className="mx-auto size-8 text-teal-600" />
          <h2 className="mt-3 font-semibold">No tiles on this dashboard yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">@mention an agent in the chat to build it from this space’s spreadsheets: headline numbers, charts and tables that stay live as the sheets change.</p>
        </div>
      </div>
    )
  }

  const tile = (t: ResolvedTile) => {
    const comments = open.get(t.id)
    const body = t.error ? (
      <p className="flex items-start gap-2 text-[13px] text-rose-700">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        {t.error}
      </p>
    ) : t.data?.kind === 'number' ? (
      <NumberTile tile={t} data={t.data} look={look} />
    ) : t.data?.kind === 'table' ? (
      <TableTile data={t.data} query={look.look.search ? (searches[t.id] ?? '') : ''} />
    ) : t.kind === 'text' && t.text ? (
      <TextTile text={t.text} />
    ) : t.data ? (
      <TileChart tile={t} data={t.data} {...look} />
    ) : null
    return (
      <div
        key={t.id}
        data-tile={t.id}
        onClick={() => setSelected(t.id)}
        className={cn(
          'flex h-full min-h-0 flex-col overflow-hidden border bg-background',
          selected === t.id && 'outline-2 -outline-offset-1 outline-foreground/40',
          comments && 'outline-2 -outline-offset-1 outline-amber-400',
        )}
      >
        {t.kind !== 'text' && (
          <div className={cn('dash-handle flex shrink-0 items-start gap-2 px-3 pt-2.5', canEdit && 'cursor-grab active:cursor-grabbing')}>
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-[13px] leading-[18px] font-medium">
                {t.title}
                {/* A headline number's note shares the title's line, so the tile stays as short as its figure. */}
                {t.kind === 'number' && t.note && <span className="font-normal text-muted-foreground"> · {t.note}</span>}
              </h3>
              {t.note && t.kind !== 'number' && <p className="truncate text-[11.5px] leading-4 text-muted-foreground">{t.note}</p>}
            </div>
            {t.kind === 'table' && look.look.search && t.data?.kind === 'table' && (
              // Takes the title's 18 px line, so the tile is as tall with the search bar as without.
              <label className="-my-0.5 flex h-[22px] w-44 shrink-0 items-center gap-1.5 border bg-background px-1.5 focus-within:border-foreground/40">
                <Search className="size-3 shrink-0 text-muted-foreground" />
                <input
                  type="search"
                  value={searches[t.id] ?? ''}
                  onChange={(e) => setSearches((q) => ({ ...q, [t.id]: e.target.value }))}
                  placeholder={`Search ${t.data.rows.length} rows`}
                  aria-label={`Search ${t.title}`}
                  className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-muted-foreground"
                />
              </label>
            )}
            {comments && (
              <button
                type="button"
                aria-label="Open the comments on this tile"
                className="inline-flex shrink-0 items-center gap-1 bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900"
                onClick={(e) => {
                  e.stopPropagation()
                  onFocusThread(comments[0].id)
                }}
              >
                <MessageSquare className="size-3" /> {comments.length}
              </button>
            )}
          </div>
        )}
        <div className={cn('min-h-0 flex-1 px-3', t.kind === 'text' ? 'dash-handle py-2.5' : t.kind === 'table' ? 'pt-2' : 'pt-2 pb-2.5', t.kind === 'text' && canEdit && 'cursor-grab')}>{body}</div>
        {!!t.problems?.length && !t.error && (
          <p className="flex shrink-0 items-center gap-1.5 truncate border-t bg-amber-50/60 px-3 py-1 text-[11px] text-amber-900" title={t.problems.join('\n')}>
            <AlertTriangle className="size-3 shrink-0" />
            <span className="truncate">{t.problems[0]}</span>
          </p>
        )}
      </div>
    )
  }

  return (
    <div className={cn('flex flex-col bg-muted/60', render ? 'min-h-svh' : 'h-full min-h-0')} style={font ? { fontFamily: `'${font}', ui-sans-serif, system-ui, sans-serif` } : undefined}>
      <div className="flex shrink-0 items-center gap-4 border-b bg-background px-4 py-2.5">
        <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{query.data?.subtitle}</p>
        {/* Where the numbers come from is the space's business: a public page doesn't say. */}
        {!!query.data?.sources.length && !source && (
          <p className="flex min-w-0 shrink items-center gap-1.5 text-xs text-muted-foreground">
            <span className="shrink-0">Data from</span>
            {query.data.sources.map((src, i) => (
              <button
                key={src.id}
                type="button"
                disabled={render || !!source}
                title={source ? src.title : `Open ${src.title}`}
                onClick={() => navigate(`/s/${item.space_id}/${src.id}`)}
                className="inline-flex min-w-0 items-center gap-1 px-1 py-0.5 font-medium text-foreground hover:bg-muted"
              >
                <ItemIcon type="sheet" className="size-3.5" />
                <span className="truncate">{src.title}</span>
                {i < query.data!.sources.length - 1 && <span className="text-muted-foreground">,</span>}
              </button>
            ))}
          </p>
        )}
        {canEdit && <DashboardCustomize item={item} look={lookData ?? {}} />}
        {canEdit && (
          <Button size="sm" variant="outline" className="rounded-none" onClick={() => api.post(`/items/${item.id}/tidy`, {}).catch((err) => toast.error((err as Error).message))}>
            <WandSparkles /> Tidy up
          </Button>
        )}
      </div>
      <div className={cn(!render && 'min-h-0 flex-1 overflow-y-auto')}>
        <TileGrid itemId={item.id} tiles={tiles} canEdit={canEdit} fixed={!!render}>
          {tile}
        </TileGrid>
      </div>
    </div>
  )
}

/**
 * The layout at fewer columns, in reading order: headline numbers two to a row (one alone takes the row),
 * everything else a full row; the tiles of a row share its tallest height.
 */
function narrow(tiles: ResolvedTile[], cols: number): Layout {
  const order = [...tiles].sort((a, b) => a.y - b.y || a.x - b.x)
  const rows: Array<Array<{ t: ResolvedTile; w: number }>> = []
  order.forEach((t, i) => {
    const half = cols > 1 && t.kind === 'number'
    const row = rows.at(-1)
    if (half && row?.length === 1 && row[0].w < cols && row[0].t.kind === 'number') row.push({ t, w: cols / 2 })
    else rows.push([{ t, w: half && order[i + 1]?.kind === 'number' ? cols / 2 : cols }])
  })
  let y = 0
  return rows.flatMap((row) => {
    const h = Math.max(...row.map((r) => r.t.h))
    const out = row.map((r, i) => ({ i: r.t.id, x: i * (cols / 2), y, w: r.w, h, static: true }))
    y += h
    return out
  })
}

/**
 * The tiles on the grid at the container's width: 12 columns where there is room, 6 or one where there
 * is not. On 12 columns people with edit access drag and resize; that layout is saved for everyone.
 */
function TileGrid({ itemId, tiles, canEdit, fixed, children }: { itemId: string; tiles: ResolvedTile[]; canEdit: boolean; fixed: boolean; children: (t: ResolvedTile) => ReactNode }) {
  // Laid out once the real width is known, never first at a default width.
  const measured = useContainerWidth({ measureBeforeMount: true })
  const { containerRef, mounted } = measured
  // A screenshot keeps the width it was laid out at, whatever the capture does to the window while it shoots.
  const [first, setFirst] = useState(0)
  useEffect(() => {
    if (fixed && mounted && !first && measured.width) setFirst(measured.width)
  }, [fixed, mounted, first, measured.width])
  const width = fixed && first ? first : measured.width
  const layouts = useMemo(
    () => ({
      lg: tiles.map((t) => ({ i: t.id, x: t.x, y: t.y, w: t.w, h: t.h, minW: 2, minH: t.kind === 'number' ? 3 : t.kind === 'text' ? 2 : 4 })),
      md: narrow(tiles, COLUMNS.md),
      sm: narrow(tiles, COLUMNS.sm),
    }),
    [tiles],
  )
  const wide = width >= BREAKPOINTS.lg

  function saveLayout(next: Layout) {
    const moved = next.some((l) => {
      const t = tiles.find((x) => x.id === l.i)
      return t && (t.x !== l.x || t.y !== l.y || t.w !== l.w || t.h !== l.h)
    })
    if (!moved) return
    api.put(`/items/${itemId}/layout`, { tiles: next.map((l) => ({ id: l.i, x: l.x, y: l.y, w: l.w, h: l.h })) }).catch((err) => toast.error((err as Error).message))
  }

  return (
    <div
      ref={containerRef}
      className="mx-auto max-w-[1400px] [&_.react-grid-item:hover>.react-resizable-handle]:opacity-60 [&_.react-resizable-handle]:opacity-0 [&_.react-resizable-handle]:transition-opacity"
    >
      {mounted && (
        <Responsive
          width={width}
          breakpoints={BREAKPOINTS}
          cols={COLUMNS}
          layouts={layouts}
          rowHeight={ROW}
          margin={[GAP, GAP]}
          containerPadding={[12, 12]}
          dragConfig={{ enabled: canEdit && wide, handle: '.dash-handle', cancel: 'button,a,input,label' }}
          resizeConfig={{ enabled: canEdit && wide }}
          onDragStop={(next) => wide && saveLayout(next)}
          onResizeStop={(next) => wide && saveLayout(next)}
        >
          {tiles.map(children)}
        </Responsive>
      )}
    </div>
  )
}
