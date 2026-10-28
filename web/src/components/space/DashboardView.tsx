import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { type Layout, Responsive, useContainerWidth } from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import Markdown from 'react-markdown'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, Pie, PieChart, XAxis, YAxis } from 'recharts'
import { AlertTriangle, ArrowDownRight, ArrowUpRight, LayoutDashboard, MessageSquare, WandSparkles } from 'lucide-react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { ItemIcon } from '@/components/space/ItemIcon'
import { Button } from '@/components/ui/button'
import { type ChartConfig, ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api, atLeast, type Item, type ResolvedTile, type Role, type Thread, type TileData } from '@/lib/api'
import { cn } from '@/lib/utils'

/** What a new comment would be on: a tile. */
export type DashboardSelection = { id: string; title: string }

/** A grid row and the gap between rows, in px: a tile h rows tall is h × ROW + (h − 1) × GAP. */
const ROW = 28
const GAP = 16
/** The grid by the width it has: 12 columns, then 6 (headline numbers two to a row), then one. */
const BREAKPOINTS = { lg: 760, md: 480, sm: 0 }
const COLUMNS = { lg: 12, md: 6, sm: 1 }
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 })
const color = (i: number) => `var(--chart-${(i % 8) + 1})`

type ChartData = Extract<TileData, { kind: 'chart' }>
type Source = { id: string; title: string }

/** Axis ticks in the sheet's own format: percents when its cells show percents, its currency sign when they all carry one. */
function tickFormat(data: ChartData) {
  const texts = data.series.flatMap((s) => s.text).filter(Boolean)
  if (texts.length && texts.every((t) => t.trim().endsWith('%'))) return (v: number) => percent.format(v)
  const bare = texts.map((t) => t.trim().replace(/^[-(]/, ''))
  const sign = bare[0]?.match(/^[^\d\s.,]+/)?.[0] ?? ''
  const prefix = sign && bare.every((t) => t.startsWith(sign)) ? sign : ''
  return (v: number) => `${v < 0 ? '-' : ''}${prefix}${compact.format(Math.abs(v))}`
}

/** A tooltip row: the series swatch, its name, and the value as the sheet shows it ("$1,234"). */
function tooltipRow(config: ChartConfig) {
  return (value: unknown, name: unknown, entry: { color?: string; payload?: Record<string, unknown> }) => (
    <div className="flex w-full min-w-36 items-center gap-2">
      <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: entry.color ?? (entry.payload?.fill as string) }} />
      <span className="text-muted-foreground">{config[String(name)]?.label ?? String(name)}</span>
      <span className="ml-auto font-medium text-foreground tabular-nums">{String(entry.payload?.[`t_${String(name)}`] || entry.payload?.text || value)}</span>
    </div>
  )
}

function Sparkline({ values, animate }: { values: Array<number | null>; animate: boolean }) {
  const rows = values.map((v, i) => ({ i, v }))
  const last = rows.findLast((r) => r.v !== null)
  return (
    <ChartContainer config={{ v: { label: 'Trend', color: color(0) } }} className="aspect-auto h-9 w-full" initialDimension={{ width: 200, height: 36 }}>
      <LineChart data={rows} margin={{ top: 5, right: 5, bottom: 5, left: 5 }}>
        {/* From its lowest to its highest value, so the path shows how it moved. */}
        <YAxis hide domain={['dataMin', 'dataMax']} />
        <Line
          dataKey="v"
          type="monotone"
          stroke="var(--color-v)"
          strokeWidth={2}
          isAnimationActive={animate}
          connectNulls
          dot={(p: { cx?: number; cy?: number; index?: number }) =>
            p.index === last?.i ? <circle key="end" cx={p.cx} cy={p.cy} r={4} fill={color(0)} stroke="var(--background)" strokeWidth={2} /> : <g key={p.index} />
          }
        />
      </LineChart>
    </ChartContainer>
  )
}

function NumberTile({ tile, data, animate }: { tile: ResolvedTile; data: Extract<TileData, { kind: 'number' }>; animate: boolean }) {
  const c = data.compare
  const delta = c && data.value !== null && c.value !== null && c.value !== 0 ? (data.value - c.value) / Math.abs(c.value) : null
  const good = delta === null || delta === 0 || !tile.better ? null : delta > 0 === (tile.better === 'higher')
  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      <p className="mt-1 truncate text-[2rem] leading-none font-semibold tracking-tight">{data.text || '—'}</p>
      {c && (
        <p className="flex min-w-0 items-center gap-1.5 text-xs">
          {delta !== null && (
            <span className={cn('inline-flex shrink-0 items-center font-medium', good === true ? 'text-emerald-700' : good === false ? 'text-rose-700' : 'text-muted-foreground')}>
              {delta > 0 ? <ArrowUpRight className="size-3.5" /> : delta < 0 ? <ArrowDownRight className="size-3.5" /> : null}
              {`${delta > 0 ? '+' : ''}${(delta * 100).toFixed(Math.abs(delta) < 0.1 ? 1 : 0)}%`}
            </span>
          )}
          <span className="truncate text-muted-foreground" title={`${tile.compare_label ?? 'Compared with'}: ${c.text}`}>
            {tile.compare_label ?? `vs ${c.text}`}
          </span>
        </p>
      )}
      {data.trend && (
        <div className="mt-auto">
          <Sparkline values={data.trend} animate={animate} />
        </div>
      )}
    </div>
  )
}

function ChartTile({ tile, data, animate }: { tile: ResolvedTile; data: ChartData; animate: boolean }) {
  const series = data.series
  const many = series.length > 1
  if (tile.kind === 'pie') {
    const s = series[0]
    const rows = data.categories.map((_, i) => ({ key: `c${i}`, value: s?.values[i] ?? 0, text: s?.text[i] ?? '', fill: color(i) }))
    const config: ChartConfig = Object.fromEntries(data.categories.map((c, i) => [`c${i}`, { label: c, color: color(i) }]))
    return (
      <ChartContainer config={config} className="aspect-auto h-full w-full">
        <PieChart>
          <ChartTooltip content={<ChartTooltipContent nameKey="key" hideLabel formatter={tooltipRow(config) as never} />} />
          <Pie data={rows} dataKey="value" nameKey="key" innerRadius="52%" outerRadius="82%" stroke="var(--background)" strokeWidth={2} isAnimationActive={animate} />
          <ChartLegend content={<ChartLegendContent nameKey="key" />} className="flex-wrap gap-y-1" />
        </PieChart>
      </ChartContainer>
    )
  }
  const config: ChartConfig = Object.fromEntries(series.map((s, i) => [`s${i}`, { label: s.name, color: color(i) }]))
  const rows = data.categories.map((c, r) => ({ category: c, ...Object.fromEntries(series.flatMap((s, i) => [[`s${i}`, s.values[r]], [`t_s${i}`, s.text[r]]])) }))
  const tooltip = <ChartTooltip content={<ChartTooltipContent formatter={tooltipRow(config) as never} />} />
  const legend = many && <ChartLegend content={<ChartLegendContent />} />
  const grid = <CartesianGrid vertical={false} />
  const valueAxis = { tickLine: false, axisLine: false, tickFormatter: tickFormat(data) }
  const categoryAxis = { tickLine: false, axisLine: false, tickMargin: 8, minTickGap: 12 }
  const margin = { top: 8, right: 12, left: 0, bottom: 0 }
  let chart: ReactNode
  if (tile.kind === 'line') {
    chart = (
      <LineChart data={rows} margin={margin} accessibilityLayer>
        {grid}
        <XAxis dataKey="category" {...categoryAxis} />
        <YAxis width={52} {...valueAxis} />
        {tooltip}
        {series.map((_, i) => (
          <Line key={i} dataKey={`s${i}`} type="monotone" stroke={`var(--color-s${i})`} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: 'var(--background)', strokeWidth: 2 }} connectNulls isAnimationActive={animate} />
        ))}
        {legend}
      </LineChart>
    )
  } else if (tile.kind === 'area') {
    chart = (
      <AreaChart data={rows} margin={margin} accessibilityLayer>
        {grid}
        <XAxis dataKey="category" {...categoryAxis} />
        <YAxis width={52} {...valueAxis} />
        {tooltip}
        {series.map((_, i) => (
          <Area key={i} dataKey={`s${i}`} type="monotone" stackId={tile.stacked ? 'a' : undefined} stroke={`var(--color-s${i})`} strokeWidth={2} fill={`var(--color-s${i})`} fillOpacity={0.1} connectNulls isAnimationActive={animate} />
        ))}
        {legend}
      </AreaChart>
    )
  } else {
    // Bars: at most 24 px thick, rounded at the value end, square at the baseline; stacked segments
    // and neighbouring bars are parted by the surface color.
    const end: [number, number, number, number] = tile.horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]
    chart = (
      <BarChart data={rows} layout={tile.horizontal ? 'vertical' : 'horizontal'} margin={margin} barGap={2} accessibilityLayer>
        <CartesianGrid vertical={!!tile.horizontal} horizontal={!tile.horizontal} />
        {tile.horizontal ? (
          <>
            <XAxis type="number" {...valueAxis} />
            <YAxis type="category" dataKey="category" width={112} tickLine={false} axisLine={false} interval={0} />
          </>
        ) : (
          <>
            <XAxis dataKey="category" {...categoryAxis} />
            <YAxis width={52} {...valueAxis} />
          </>
        )}
        {tooltip}
        {series.map((_, i) => (
          <Bar
            key={i}
            dataKey={`s${i}`}
            fill={`var(--color-s${i})`}
            maxBarSize={24}
            stackId={tile.stacked ? 'a' : undefined}
            radius={!tile.stacked || i === series.length - 1 ? end : 0}
            stroke={tile.stacked ? 'var(--background)' : undefined}
            strokeWidth={tile.stacked ? 2 : 0}
            isAnimationActive={animate}
          />
        ))}
        {legend}
      </BarChart>
    )
  }
  return (
    <ChartContainer config={config} className="aspect-auto h-full w-full">
      {chart as never}
    </ChartContainer>
  )
}

function TableTile({ data }: { data: Extract<TileData, { kind: 'table' }> }) {
  return (
    <div className="-mx-4 h-full overflow-auto">
      <Table className="text-[13px]">
        <TableHeader className="sticky top-0 bg-background">
          <TableRow>
            {data.header.map((h, c) => (
              <TableHead key={c} className={cn('h-8 px-4 text-xs', data.numeric[c] && 'text-right')}>
                {h}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.rows.map((r, i) => (
            <TableRow key={i}>
              {r.map((v, c) => (
                <TableCell key={c} className={cn('px-4 py-1.5', data.numeric[c] && 'text-right tabular-nums')}>
                  {v}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function TextTile({ text }: { text: string }) {
  return (
    <div className="h-full overflow-auto text-[14px] leading-relaxed">
      <Markdown
        components={{
          h1: ({ children }) => <h3 className="mb-2 text-lg font-semibold">{children}</h3>,
          h2: ({ children }) => <h3 className="mt-3 mb-1.5 text-base font-semibold first:mt-0">{children}</h3>,
          h3: ({ children }) => <h4 className="mt-3 mb-1 text-sm font-semibold first:mt-0">{children}</h4>,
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
    queryFn: () => api.get<{ subtitle?: string; sources: Source[]; tiles: ResolvedTile[] }>(source ? `${source}/dashboard` : `/items/${item.id}/dashboard`),
    placeholderData: (prev) => prev,
  })
  const tiles = useMemo(() => query.data?.tiles ?? [], [query.data])
  const [selected, setSelected] = useState<string | null>(null)
  const canEdit = atLeast(role, 'edit') && !render
  const animate = !render
  const navigate = useNavigate()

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
      <NumberTile tile={t} data={t.data} animate={animate} />
    ) : t.data?.kind === 'chart' ? (
      <ChartTile tile={t} data={t.data} animate={animate} />
    ) : t.data?.kind === 'table' ? (
      <TableTile data={t.data} />
    ) : t.kind === 'text' && t.text ? (
      <TextTile text={t.text} />
    ) : null
    return (
      <div
        key={t.id}
        data-tile={t.id}
        onClick={() => setSelected(t.id)}
        className={cn(
          'flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-background shadow-xs',
          selected === t.id && 'ring-2 ring-foreground/25',
          comments && 'ring-2 ring-amber-300',
        )}
      >
        {t.kind !== 'text' && (
          <div className={cn('dash-handle flex shrink-0 items-start gap-2 px-4 pt-3', canEdit && 'cursor-grab active:cursor-grabbing')}>
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-[13px] font-medium">
                {t.title}
                {/* A headline number's note shares the title's line, so the tile stays as short as its figure. */}
                {t.kind === 'number' && t.note && <span className="font-normal text-muted-foreground"> · {t.note}</span>}
              </h3>
              {t.note && t.kind !== 'number' && <p className="truncate text-[11px] text-muted-foreground">{t.note}</p>}
            </div>
            {comments && (
              <button
                type="button"
                aria-label="Open the comments on this tile"
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900"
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
        <div className={cn('min-h-0 flex-1 px-4 pb-3', t.kind === 'text' ? 'dash-handle pt-3' : 'pt-2', t.kind === 'text' && canEdit && 'cursor-grab')}>{body}</div>
        {!!t.problems?.length && !t.error && (
          <p className="flex shrink-0 items-center gap-1.5 truncate border-t bg-amber-50/60 px-4 py-1 text-[11px] text-amber-900" title={t.problems.join('\n')}>
            <AlertTriangle className="size-3 shrink-0" />
            <span className="truncate">{t.problems[0]}</span>
          </p>
        )}
      </div>
    )
  }

  return (
    <div className={cn('flex flex-col bg-muted/20', render ? 'min-h-svh' : 'h-full min-h-0')}>
      <div className="flex shrink-0 items-center gap-4 border-b bg-background px-5 py-3">
        <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{query.data?.subtitle}</p>
        {!!query.data?.sources.length && (
          <p className="flex min-w-0 shrink items-center gap-1.5 text-xs text-muted-foreground">
            <span className="shrink-0">Data from</span>
            {query.data.sources.map((src, i) => (
              <button
                key={src.id}
                type="button"
                disabled={render || !!source}
                title={source ? src.title : `Open ${src.title}`}
                onClick={() => navigate(`/s/${item.space_id}/${src.id}`)}
                className="inline-flex min-w-0 items-center gap-1 rounded-md px-1 py-0.5 font-medium text-foreground hover:bg-muted"
              >
                <ItemIcon type="sheet" className="size-3.5" />
                <span className="truncate">{src.title}</span>
                {i < query.data!.sources.length - 1 && <span className="text-muted-foreground">,</span>}
              </button>
            ))}
          </p>
        )}
        {canEdit && (
          <Button size="sm" variant="outline" onClick={() => api.post(`/items/${item.id}/tidy`, {}).catch((err) => toast.error((err as Error).message))}>
            <WandSparkles /> Tidy up
          </Button>
        )}
      </div>
      <div className={cn(!render && 'min-h-0 flex-1 overflow-y-auto')}>
        <TileGrid itemId={item.id} tiles={tiles} canEdit={canEdit}>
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
function TileGrid({ itemId, tiles, canEdit, children }: { itemId: string; tiles: ResolvedTile[]; canEdit: boolean; children: (t: ResolvedTile) => ReactNode }) {
  const { width, containerRef, mounted } = useContainerWidth()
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
    <div ref={containerRef} className="mx-auto max-w-[1400px]">
      {mounted && (
        <Responsive
          width={width}
          breakpoints={BREAKPOINTS}
          cols={COLUMNS}
          layouts={layouts}
          rowHeight={ROW}
          margin={[GAP, GAP]}
          containerPadding={[20, 20]}
          dragConfig={{ enabled: canEdit && wide, handle: '.dash-handle', cancel: 'button,a' }}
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
