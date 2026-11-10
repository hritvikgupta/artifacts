import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import * as echarts from 'echarts/core'
import { BarChart, CandlestickChart, LineChart } from 'echarts/charts'
import { GridComponent, MarkLineComponent, TooltipComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import { ArrowDownRight, ArrowUpRight, ChartCandlestick, MessageSquare, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { BrandFonts } from '@/components/brand/PublicFrame'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { api, atLeast, type Item, type Role, type Thread } from '@/lib/api'
import { cn } from '@/lib/utils'
import { barTime, type Chart, type FoundTicker, money, pct, plain, type Quote, type Range, RANGE_LABEL, RANGE_WORDS, RANGES, type Series, signed, type StockData, type StockTicker, TICKER_COLORS, volume } from './stock/stock'

echarts.use([BarChart, CandlestickChart, LineChart, GridComponent, MarkLineComponent, TooltipComponent, SVGRenderer])

const UP = '#16a34a'
const DOWN = '#dc2626'

/** A theme colour (an oklch() CSS variable) as rgb() the chart can blend, read through a canvas. */
function cssColor(name: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  if (!v) return fallback
  const ctx = document.createElement('canvas').getContext('2d')
  if (!ctx) return fallback
  ctx.fillStyle = fallback
  ctx.fillStyle = v
  ctx.fillRect(0, 0, 1, 1)
  const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
  return `rgba(${r}, ${g}, ${b}, ${(a / 255).toFixed(3)})`
}

type QuoteResult = { symbol: string; quote?: Quote; error?: string }

/**
 * A stock chart: the picked ticker's price and change at the top; the range and the chart (area, line or
 * candles with volume; several tickers compared in % change); and a table of every ticker (click to pick
 * one) with a History tab of the picked ticker's bars. Prices come from the server (Yahoo Finance), a day's
 * every minute. Editors add, note and remove tickers; anyone comments on one.
 */
export function StockView({ item, role, threads, activeThreadId, onFocusThread, onSelection, render, onReady, initial }: {
  item: Item
  role: Role
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (ticker: StockTicker | null) => void
  /** Drawn for a screenshot: nothing moves, and the page reports what it shows. */
  render?: boolean
  onReady?: () => void
  /** For a screenshot: the range, the picked ticker (id or symbol) and the table's tab. */
  initial?: { range?: string; ticker?: string; table?: string }
}) {
  const data = item.data as unknown as StockData
  const tickers = useMemo(() => data.tickers ?? [], [data.tickers])
  const canEdit = atLeast(role, 'edit')
  const queryClient = useQueryClient()

  const [range, setRange] = useState<Range>(() => (RANGES.includes(initial?.range as Range) ? (initial!.range as Range) : (data.range ?? '1d')))
  const [chart, setChart] = useState<Chart>(data.chart ?? 'area')
  const [pickedId, setPickedId] = useState<string | null>(() => tickers.find((t) => t.id === initial?.ticker || t.symbol === initial?.ticker?.toUpperCase())?.id ?? tickers[0]?.id ?? null)
  const [tab, setTab] = useState<'tickers' | 'history'>(initial?.table === 'history' ? 'history' : 'tickers')
  const [compare, setCompare] = useState(true)
  const picked = tickers.find((t) => t.id === pickedId) ?? tickers[0] ?? null
  const comparing = compare && tickers.length > 1

  useEffect(() => {
    if (picked && picked.id !== pickedId) setPickedId(picked.id)
  }, [picked, pickedId])

  const live = range === '1d' || range === '5d'
  const symbols = tickers.map((t) => t.symbol)
  const quotes = useQuery({
    queryKey: ['stock-quotes', symbols.join(',')],
    queryFn: () => api.get<QuoteResult[]>(`/stocks/quotes?symbols=${encodeURIComponent(symbols.join(','))}`),
    enabled: symbols.length > 0,
    refetchInterval: render ? false : 60_000,
  })
  const quoteOf = (s: string) => quotes.data?.find((q) => q.symbol === s)
  // The chart's series: the picked ticker's, or every ticker's when they are compared.
  const shown = comparing ? tickers : picked ? [picked] : []
  const series = useQueries({
    queries: shown.map((t) => ({
      queryKey: ['stock-series', t.symbol, range],
      queryFn: () => api.get<Series>(`/stocks/series?symbol=${encodeURIComponent(t.symbol)}&range=${range}`),
      refetchInterval: render ? (false as const) : live ? 60_000 : 15 * 60_000,
      staleTime: 30_000,
    })),
  })
  const pickedSeries = series[shown.findIndex((t) => t.id === picked?.id)]?.data ?? null
  const q = picked ? quoteOf(picked.symbol)?.quote : undefined
  const tz = q?.time_zone ?? 'America/New_York'

  // The header's change: on the previous close for a day, over the range otherwise.
  const change = range === '1d' ? q?.change ?? null : pickedSeries?.change ?? null
  const changePct = range === '1d' ? q?.change_percent ?? null : pickedSeries?.change_percent ?? null
  const up = (change ?? 0) >= 0

  const threadsOf = (id: string) => threads.filter((t) => !t.resolved && t.anchor.kind === 'ticker' && t.anchor.id === id)

  const pick = (t: StockTicker) => {
    setPickedId(t.id)
    onSelection(t)
  }

  // A comment opened in the panel, or a chat message's ticker gone to from the chat: that ticker is picked.
  useEffect(() => {
    const a = threads.find((x) => x.id === activeThreadId)?.anchor
    const t = a?.kind === 'ticker' ? tickers.find((x) => x.id === a.id) : undefined
    if (t) pick(t)
  }, [activeThreadId]) // eslint-disable-line react-hooks/exhaustive-deps

  const patch = async (body: Record<string, unknown>) => {
    try {
      await api.patch(`/items/${item.id}/stock`, body)
      await queryClient.invalidateQueries({ queryKey: ['space', item.space_id] })
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  // ---- the chart ----
  const el = useRef<HTMLDivElement>(null)
  const chartRef = useRef<echarts.ECharts | null>(null)
  const brandBody = useContext(BrandFonts).body
  const [drawn, setDrawn] = useState(false)
  // The chart's box: it is drawn only once it has its width, and again when that changes.
  const [width, setWidth] = useState(0)
  // For a screenshot the chart keeps the size it was drawn at: taking the picture resizes the page for a moment.
  const frozen = useRef(false)
  const seriesReady = series.length > 0 && series.every((s) => s.data || s.isError)
  useEffect(() => {
    if (!el.current) return
    // SVG, as the dashboards draw: it stays drawn through a screenshot's resizing.
    const c = echarts.init(el.current, undefined, { renderer: 'svg' })
    chartRef.current = c
    const ro = new ResizeObserver(() => {
      if (frozen.current) return
      c.resize()
      setWidth(el.current?.clientWidth ?? 0)
    })
    ro.observe(el.current)
    return () => {
      ro.disconnect()
      c.dispose()
      chartRef.current = null
    }
  }, [])
  useEffect(() => {
    const c = chartRef.current
    if (!c || !seriesReady || width < 200) return
    // Drawn at the box's size now, and reported drawn once ECharts has painted it.
    c.resize()
    if (render) {
      c.off('finished')
      c.on('finished', () => {
        frozen.current = true
        setDrawn(true)
      })
    }
    const ink = cssColor('--foreground', '#111')
    const muted = cssColor('--muted-foreground', '#71717a')
    const line = cssColor('--border', '#e4e4e7')
    // The axes in the brand's body font on its published page (ECharts' own sans-serif otherwise).
    const font = { color: muted, fontSize: 11, ...(brandBody && { fontFamily: `'${brandBody}', 'Inter Variable', ui-sans-serif, system-ui, sans-serif` }) }
    if (comparing) {
      // Each ticker in % change from the start of the range, on the picked ticker's times.
      const base = series.map((s) => s.data).find((s, i) => s && shown[i]?.id === picked?.id) ?? series.find((s) => s.data)?.data
      const times = base?.bars.map((b) => b.t) ?? []
      c.setOption(
        {
          animation: !render,
          grid: { left: 8, right: 56, top: 16, bottom: 28, containLabel: false },
          tooltip: { trigger: 'axis', axisPointer: { type: 'line' }, valueFormatter: (v: number) => pct(v) },
          xAxis: { type: 'category', data: times.map((t) => barTime(t, range, tz)), boundaryGap: false, axisLine: { lineStyle: { color: line } }, axisTick: { show: false }, axisLabel: { ...font, hideOverlap: true } },
          yAxis: { type: 'value', position: 'right', scale: true, splitLine: { lineStyle: { color: line } }, axisLabel: { ...font, formatter: (v: number) => `${v > 0 ? '+' : ''}${v.toFixed(1)}%` } },
          series: shown.map((t, i) => {
            const s = series[i]?.data
            const start = s?.start_close ?? s?.bars[0]?.c ?? null
            // Each time takes this ticker's latest bar at or before it: markets keep different hours (crypto trades every day).
            const bars = s?.bars ?? []
            let j = 0
            return {
              name: t.symbol,
              type: 'line',
              showSymbol: false,
              smooth: false,
              lineStyle: { width: t.id === picked?.id ? 2.5 : 1.5, color: TICKER_COLORS[tickers.indexOf(t) % TICKER_COLORS.length] },
              itemStyle: { color: TICKER_COLORS[tickers.indexOf(t) % TICKER_COLORS.length] },
              z: t.id === picked?.id ? 3 : 2,
              connectNulls: true,
              data: times.map((time) => {
                while (j + 1 < bars.length && bars[j + 1].t <= time) j++
                const v = bars[j] && bars[j].t <= time ? bars[j].c : null
                return v != null && start ? ((v - start) / start) * 100 : null
              }),
              markLine: i === 0 ? { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: muted, type: 'dashed', width: 1 }, data: [{ yAxis: 0 }] } : undefined,
            }
          }),
        },
        true,
      )
    } else {
      const s = pickedSeries
      const bars = s?.bars ?? []
      const color = up ? UP : DOWN
      const start = range === '1d' ? q?.previous_close ?? s?.start_close ?? null : s?.start_close ?? null
      const priceSeries =
        chart === 'candles'
          ? { type: 'candlestick', data: bars.map((b) => [b.o, b.c, b.l, b.h]), itemStyle: { color: UP, color0: DOWN, borderColor: UP, borderColor0: DOWN } }
          : {
              type: 'line',
              data: bars.map((b) => b.c),
              showSymbol: false,
              lineStyle: { width: 2, color },
              itemStyle: { color },
              areaStyle: chart === 'area' ? { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: `${color}33` }, { offset: 1, color: `${color}00` }]) } : undefined,
            }
      c.setOption(
        {
          animation: !render,
          grid: [
            { left: 8, right: 64, top: 16, height: '68%' },
            { left: 8, right: 64, top: '80%', bottom: 28 },
          ],
          tooltip: {
            trigger: 'axis',
            axisPointer: { type: 'cross', link: [{ xAxisIndex: 'all' }], label: { backgroundColor: ink } },
            formatter: (params: Array<{ dataIndex: number }>) => {
              const b = bars[params[0]?.dataIndex ?? 0]
              if (!b) return ''
              const cur = q?.currency
              return `<div style="font-size:12px"><b>${barTime(b.t, range, tz, true)}</b><br/>Open ${money(b.o, cur)} · High ${money(b.h, cur)}<br/>Low ${money(b.l, cur)} · Close ${money(b.c, cur)}<br/>Volume ${volume(b.v)}</div>`
            },
          },
          xAxis: [
            { type: 'category', data: bars.map((b) => barTime(b.t, range, tz)), boundaryGap: chart === 'candles', axisLine: { lineStyle: { color: line } }, axisTick: { show: false }, axisLabel: { show: false }, gridIndex: 0 },
            { type: 'category', data: bars.map((b) => barTime(b.t, range, tz)), boundaryGap: true, axisLine: { lineStyle: { color: line } }, axisTick: { show: false }, axisLabel: { ...font, hideOverlap: true }, gridIndex: 1 },
          ],
          yAxis: [
            // The axis reaches the previous close (or the range's start) too, so its dashed line always shows.
            { type: 'value', position: 'right', scale: true, min: (v: { min: number }) => (start !== null ? Math.min(v.min, start) : v.min), max: (v: { max: number }) => (start !== null ? Math.max(v.max, start) : v.max), splitLine: { lineStyle: { color: line } }, axisLabel: { ...font, formatter: (v: number) => plain(v, v >= 1000 ? 0 : 2) }, gridIndex: 0 },
            { type: 'value', position: 'right', splitNumber: 2, splitLine: { show: false }, axisLabel: { ...font, formatter: (v: number) => volume(v) }, gridIndex: 1 },
          ],
          series: [
            {
              ...priceSeries,
              name: picked?.symbol,
              xAxisIndex: 0,
              yAxisIndex: 0,
              markLine: start !== null ? { silent: true, symbol: 'none', label: { show: true, position: 'insideEndTop', color: muted, fontSize: 10, formatter: range === '1d' ? 'Previous close' : 'Start' }, lineStyle: { color: muted, type: 'dashed', width: 1 }, data: [{ yAxis: start }] } : undefined,
            },
            { name: 'Volume', type: 'bar', xAxisIndex: 1, yAxisIndex: 1, data: bars.map((b) => ({ value: b.v, itemStyle: { color: (b.c ?? 0) >= (b.o ?? 0) ? `${UP}66` : `${DOWN}66` } })), barMaxWidth: 6 },
          ],
        },
        true,
      )
    }
    if (!render) setDrawn(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seriesReady, series.map((s) => s.dataUpdatedAt).join(','), comparing, chart, range, picked?.id, q?.previous_close, up, render, width, brandBody])

  // ---- what a screenshot reports ----
  const reported = useRef(false)
  useEffect(() => {
    if (!render || reported.current) return
    if (!tickers.length) {
      reported.current = true
      ;(window as unknown as { __folioRender: unknown }).__folioRender = { tickers: 0 }
      onReady?.()
      return
    }
    if (!quotes.data || !seriesReady || !drawn) return
    reported.current = true
    ;(window as unknown as { __folioRender: unknown }).__folioRender = {
      tickers: tickers.length,
      without_prices: (quotes.data ?? []).filter((r) => r.error).map((r) => `${r.symbol}: ${r.error}`),
      picked: picked?.symbol ?? null,
      range,
      chart: comparing ? `${tickers.length} tickers compared in % change` : chart,
      bars: comparing ? Object.fromEntries(shown.map((t, i) => [t.symbol, series[i]?.data?.bars.length ?? `error: ${(series[i]?.error as Error | undefined)?.message}`])) : pickedSeries?.bars.length ?? 0,
      table: tab,
    }
    onReady?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [render, quotes.data, seriesReady, drawn])

  if (!tickers.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
        <ChartCandlestick className="size-8 text-muted-foreground" />
        <div>
          <p className="font-medium">No tickers yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Add a stock, ETF, index or crypto to see its price and chart.</p>
        </div>
        {canEdit && <AddTicker onAdd={(t) => patch({ add: [{ symbol: t.symbol }] })} />}
      </div>
    )
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
        {data.subtitle && <p className="mb-4 text-sm text-muted-foreground">{data.subtitle}</p>}

        {/* The picked ticker: its name, price and change. */}
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <p className="truncate text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{picked?.name}</span> · {picked?.symbol}
              {(q?.exchange ?? picked?.exchange) && <> · {q?.exchange ?? picked?.exchange}</>}
            </p>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-4xl font-semibold tracking-tight tabular-nums">{q ? money(q.price, q.currency) : quoteOf(picked?.symbol ?? '')?.error ? '—' : ' '}</span>
              {change !== null && (
                <span className={cn('inline-flex items-center gap-1 text-base font-medium tabular-nums', up ? 'text-green-600' : 'text-red-600')}>
                  {up ? <ArrowUpRight className="size-4" /> : <ArrowDownRight className="size-4" />}
                  {signed(change)} ({pct(changePct)})
                  <span className="font-normal text-muted-foreground">{RANGE_WORDS[range]}</span>
                </span>
              )}
            </div>
            {q && (
              <p className="mt-1 text-xs text-muted-foreground">
                <span className={cn('mr-1.5 inline-block size-1.5 rounded-full align-middle', q.market === 'open' ? 'bg-green-500' : 'bg-zinc-400')} />
                {q.market === 'open' ? 'Market open' : q.market === 'pre' ? 'Pre-market' : q.market === 'post' ? 'After hours' : 'Market closed'} · as of {new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: tz, timeZoneName: 'short' }).format(new Date(q.as_of))} · {q.currency}
              </p>
            )}
            {quoteOf(picked?.symbol ?? '')?.error && <p className="mt-1 text-sm text-red-600">{quoteOf(picked!.symbol)!.error}</p>}
          </div>
        </header>

        {/* Range, chart and comparing. */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <ToggleGroup value={[range]} onValueChange={(v) => v[0] && setRange(v[0] as Range)} variant="outline" size="sm" aria-label="Range">
            {RANGES.map((r) => (
              <ToggleGroupItem key={r} value={r} className="px-2.5 text-xs">
                {RANGE_LABEL[r]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="flex items-center gap-2">
            {tickers.length > 1 && (
              <ToggleGroup value={[comparing ? 'compare' : 'one']} onValueChange={(v) => v[0] && setCompare(v[0] === 'compare')} variant="outline" size="sm" aria-label="Show">
                <ToggleGroupItem value="compare" className="px-2.5 text-xs">Compare all</ToggleGroupItem>
                <ToggleGroupItem value="one" className="px-2.5 text-xs">{picked?.symbol}</ToggleGroupItem>
              </ToggleGroup>
            )}
            {/* While comparing, a chart type draws the picked ticker alone that way. */}
            <ToggleGroup
              value={comparing ? [] : [chart]}
              onValueChange={(v) => {
                if (!v[0]) return
                setChart(v[0] as Chart)
                setCompare(false)
              }}
              variant="outline"
              size="sm"
              aria-label="Chart"
            >
              <ToggleGroupItem value="area" className="px-2.5 text-xs">Area</ToggleGroupItem>
              <ToggleGroupItem value="line" className="px-2.5 text-xs">Line</ToggleGroupItem>
              <ToggleGroupItem value="candles" className="px-2.5 text-xs">Candles</ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>

        {comparing && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {tickers.map((t, i) => {
              const s = series[i]?.data
              return (
                <button key={t.id} type="button" onClick={() => pick(t)} className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors', t.id === picked?.id ? 'border-foreground/40 bg-muted' : 'hover:bg-muted/60')}>
                  <span className="size-2 rounded-full" style={{ background: TICKER_COLORS[i % TICKER_COLORS.length] }} />
                  <span className="font-medium">{t.symbol}</span>
                  <span className={cn('tabular-nums', (s?.change_percent ?? 0) >= 0 ? 'text-green-600' : 'text-red-600')}>{pct(s?.change_percent)}</span>
                </button>
              )
            })}
          </div>
        )}

        <div className="relative mt-3 h-[380px] w-full">
          <div ref={el} className="absolute inset-0" />
          {!seriesReady && <div className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Loading prices…</div>}
          {seriesReady && !comparing && series[0]?.isError && <div className="absolute inset-0 grid place-items-center text-sm text-red-600">{(series[0].error as Error).message}</div>}
        </div>

        {/* The table: every ticker, or the picked ticker's bars. */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-b">
          <div className="flex gap-4" role="tablist">
            {(['tickers', 'history'] as const).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} type="button" onClick={() => setTab(t)} className={cn('-mb-px border-b-2 px-0.5 pb-2 text-sm font-medium transition-colors', tab === t ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
                {t === 'tickers' ? `Tickers (${tickers.length})` : `History · ${picked?.symbol}`}
              </button>
            ))}
          </div>
          {canEdit && tab === 'tickers' && <div className="pb-2"><AddTicker onAdd={(t) => patch({ add: [{ symbol: t.symbol }] })} /></div>}
        </div>

        {tab === 'tickers' ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2 pr-3 font-medium">Name</th>
                  <th className="py-2 pr-3 text-right font-medium">Price</th>
                  <th className="py-2 pr-3 text-right font-medium">Change</th>
                  <th className="py-2 pr-3 text-right font-medium">Day range</th>
                  <th className="py-2 pr-3 text-right font-medium">52-week range</th>
                  <th className="py-2 pr-3 text-right font-medium">Volume</th>
                  <th className="w-16 py-2" />
                </tr>
              </thead>
              <tbody>
                {tickers.map((t, i) => {
                  const r = quoteOf(t.symbol)
                  const tq = r?.quote
                  const open = threadsOf(t.id)
                  const active = open.some((th) => th.id === activeThreadId)
                  return (
                    <tr key={t.id} data-ticker={t.id} onClick={() => pick(t)} className={cn('cursor-pointer border-b last:border-0 hover:bg-muted/40', t.id === picked?.id && 'bg-muted/60', active && 'ring-2 ring-amber-400 ring-inset')}>
                      <td className="max-w-72 py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          {comparing && <span className="size-2 shrink-0 rounded-full" style={{ background: TICKER_COLORS[i % TICKER_COLORS.length] }} />}
                          <span className="font-semibold">{t.symbol}</span>
                          <span className="truncate text-muted-foreground">{t.name}</span>
                        </div>
                        {t.note && <p className="mt-0.5 truncate text-xs text-muted-foreground">{t.note}</p>}
                        {r?.error && <p className="mt-0.5 text-xs text-red-600">{r.error}</p>}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-medium tabular-nums">{money(tq?.price, tq?.currency)}</td>
                      <td className={cn('py-2.5 pr-3 text-right tabular-nums', (tq?.change ?? 0) >= 0 ? 'text-green-600' : 'text-red-600')}>
                        {signed(tq?.change)} <span className="text-xs">({pct(tq?.change_percent)})</span>
                      </td>
                      <td className="py-2.5 pr-3 text-right text-muted-foreground tabular-nums">{plain(tq?.day_low)} – {plain(tq?.day_high)}</td>
                      <td className="py-2.5 pr-3 text-right text-muted-foreground tabular-nums">{plain(tq?.year_low)} – {plain(tq?.year_high)}</td>
                      <td className="py-2.5 pr-3 text-right text-muted-foreground tabular-nums">{volume(tq?.volume)}</td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        {open.length > 0 && (
                          <button type="button" onClick={(e) => { e.stopPropagation(); onFocusThread(open[0].id) }} className="mr-1 inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900" aria-label={`${open.length} comment${open.length > 1 ? 's' : ''}`}>
                            <MessageSquare className="size-3" /> {open.length}
                          </button>
                        )}
                        {canEdit && (
                          <button type="button" onClick={(e) => { e.stopPropagation(); void patch({ remove: [t.id] }) }} className="inline-grid size-6 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={`Remove ${t.symbol}`}>
                            <X className="size-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <History series={pickedSeries} range={range} tz={tz} currency={q?.currency} loading={!pickedSeries && !comparing ? !seriesReady : !pickedSeries} />
        )}

        <p className="mt-6 text-xs text-muted-foreground">Prices from Yahoo Finance, delayed as Yahoo Finance shows them. Not investment advice.</p>
      </div>
    </div>
  )
}

/** The picked ticker's bars over the range, newest first. */
function History({ series, range, tz, currency, loading }: { series: Series | null; range: Range; tz: string; currency?: string; loading: boolean }) {
  const [all, setAll] = useState(false)
  if (!series) return <p className="py-6 text-sm text-muted-foreground">{loading ? 'Loading prices…' : 'Pick a ticker to see its bars.'}</p>
  const rows = [...series.bars].reverse()
  const shown = all ? rows : rows.slice(0, 50)
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm tabular-nums">
        <thead className="text-left text-xs text-muted-foreground">
          <tr className="border-b">
            <th className="py-2 pr-3 font-medium">{range === '1d' || range === '5d' || range === '1mo' ? 'Time' : 'Date'}</th>
            <th className="py-2 pr-3 text-right font-medium">Open</th>
            <th className="py-2 pr-3 text-right font-medium">High</th>
            <th className="py-2 pr-3 text-right font-medium">Low</th>
            <th className="py-2 pr-3 text-right font-medium">Close</th>
            <th className="py-2 text-right font-medium">Volume</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((b) => (
            <tr key={b.t} className="border-b last:border-0">
              <td className="py-2 pr-3">{barTime(b.t, range, tz, true)}</td>
              <td className="py-2 pr-3 text-right">{money(b.o, currency)}</td>
              <td className="py-2 pr-3 text-right">{money(b.h, currency)}</td>
              <td className="py-2 pr-3 text-right">{money(b.l, currency)}</td>
              <td className={cn('py-2 pr-3 text-right font-medium', (b.c ?? 0) >= (b.o ?? 0) ? 'text-green-600' : 'text-red-600')}>{money(b.c, currency)}</td>
              <td className="py-2 text-right text-muted-foreground">{volume(b.v)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > 50 && !all && (
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAll(true)}>
          Show all {rows.length} bars
        </Button>
      )}
    </div>
  )
}

/** Finding a stock, ETF, index or crypto by name or symbol and putting it on the chart. */
function AddTicker({ onAdd }: { onAdd: (t: FoundTicker) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const id = setTimeout(() => setDebounced(q.trim()), 200)
    return () => clearTimeout(id)
  }, [q])
  const found = useQuery({ queryKey: ['stock-search', debounced], queryFn: () => api.get<FoundTicker[]>(`/stocks/search?q=${encodeURIComponent(debounced)}`), enabled: debounced.length > 0, staleTime: 3600_000 })
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button size="sm" />}>
        <Plus className="size-3.5" /> Add ticker
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="end">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Company, fund, index or symbol…" value={q} onValueChange={setQ} />
          <CommandList>
            <CommandEmpty>{!debounced ? 'Type a name or symbol: "Apple", "S&P 500", "BTC".' : found.isFetching ? 'Searching…' : 'Nothing by that name.'}</CommandEmpty>
            {!!found.data?.length && (
              <CommandGroup>
                {found.data.map((t) => (
                  <CommandItem
                    key={t.symbol}
                    value={t.symbol}
                    onSelect={() => {
                      setOpen(false)
                      setQ('')
                      void onAdd(t)
                    }}
                  >
                    <span className="shrink-0 font-medium">{t.symbol}</span>
                    <span className="min-w-0 flex-1 truncate text-muted-foreground">{t.name}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{t.exchange}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
