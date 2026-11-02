/**
 * Stock charts: stocks, ETFs, indexes, funds and crypto with their live price, a chart over a range
 * (a day to their whole history) and a table under it, as on a finance site. Its tickers and settings
 * live in the item's data; the prices are fetched when people look, from Yahoo Finance's chart data,
 * and kept a minute (a day's chart) or a quarter of an hour (longer ranges) so many viewers make one
 * request.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { type Item, setItemData } from '../spaces.ts'

export const RANGES = ['1d', '5d', '1mo', '6mo', 'ytd', '1y', '5y', 'max'] as const
export type Range = (typeof RANGES)[number]
export const CHARTS = ['area', 'line', 'candles'] as const
export type Chart = (typeof CHARTS)[number]
export const MAX_TICKERS = 12

export type StockTicker = {
  id: string
  /** As the market lists it: "AAPL", "^GSPC", "BTC-USD", "SHEL.L". */
  symbol: string
  /** "Apple Inc." */
  name: string
  /** "NasdaqGS" */
  exchange?: string
  currency?: string
  /** A line people read beside it in the table. */
  note?: string
}
export type StockData = { subtitle?: string; range: Range; chart: Chart; tickers: StockTicker[] }
export type TickerInput = { symbol: string; name?: string; note?: string }

/** A price bar: its time (ms) and open, high, low, close and volume. */
export type Bar = { t: number; o: number | null; h: number | null; l: number | null; c: number | null; v: number | null }
export type Market = 'pre' | 'open' | 'post' | 'closed'
/** A ticker's price now: the day's change on the previous close, its day and 52-week range. */
export type Quote = {
  symbol: string
  name: string
  exchange: string
  currency: string
  type: string
  price: number
  previous_close: number | null
  change: number | null
  change_percent: number | null
  day_high: number | null
  day_low: number | null
  volume: number | null
  year_high: number | null
  year_low: number | null
  market: Market
  /** When the price is from. */
  as_of: string
  time_zone: string
}
/** A ticker over a range: the change over it (on the close before it began) and its bars. */
export type Series = { symbol: string; range: Range; interval: string; start_close: number | null; change: number | null; change_percent: number | null; bars: Bar[] }

const bad = (message: string) => new HTTPException(400, { message })
const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
export const SYMBOL = /^[A-Za-z0-9^=.\-]{1,20}$/

/** The bar size for a range, as finance sites draw it. */
const INTERVAL: Record<Range, string> = { '1d': '5m', '5d': '15m', '1mo': '60m', '6mo': '1d', ytd: '1d', '1y': '1d', '5y': '1wk', max: '1mo' }

type YahooChart = {
  meta: Record<string, unknown> & {
    symbol: string
    regularMarketPrice: number
    currentTradingPeriod?: Record<'pre' | 'regular' | 'post', { start: number; end: number }>
  }
  timestamp?: number[]
  indicators: { quote: Array<{ open: Array<number | null>; high: Array<number | null>; low: Array<number | null>; close: Array<number | null>; volume: Array<number | null> }> }
}

const cache = new Map<string, { at: number; value: Promise<YahooChart> }>()

/** Yahoo Finance's chart for a symbol over a range, shared by everyone asking within its lifetime. */
function yahooChart(symbol: string, range: Range): Promise<YahooChart> {
  if (!SYMBOL.test(symbol)) return Promise.reject(bad(`"${symbol}" is not a ticker symbol.`))
  const key = `${symbol.toUpperCase()}|${range}`
  const ttl = range === '1d' || range === '5d' ? 60_000 : 15 * 60_000
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < ttl) return hit.value
  const value = (async () => {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${INTERVAL[range]}&includePrePost=false`
    const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Artifacts stock charts)' }, signal: AbortSignal.timeout(15_000) })
    const body = (await res.json().catch(() => null)) as { chart?: { result?: YahooChart[] | null; error?: { description?: string } | null } } | null
    const result = body?.chart?.result?.[0]
    if (!result) throw new HTTPException(404, { message: `No prices for ${symbol}: ${body?.chart?.error?.description ?? `Yahoo Finance answered ${res.status}`}.` })
    return result
  })()
  cache.set(key, { at: Date.now(), value })
  value.catch(() => cache.delete(key))
  if (cache.size > 2000) for (const [k, v] of cache) if (Date.now() - v.at > 15 * 60_000) cache.delete(k)
  return value
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

function marketNow(meta: YahooChart['meta']): Market {
  const p = meta.currentTradingPeriod
  if (!p) return 'closed'
  const s = Date.now() / 1000
  if (s >= p.regular.start && s < p.regular.end) return 'open'
  if (s >= p.pre.start && s < p.pre.end) return 'pre'
  if (s >= p.post.start && s < p.post.end) return 'post'
  return 'closed'
}

/** A ticker's price now (from its day's chart). */
export async function quote(symbol: string): Promise<Quote> {
  const { meta } = await yahooChart(symbol, '1d')
  const price = meta.regularMarketPrice
  const prev = num(meta.previousClose) ?? num(meta.chartPreviousClose)
  return {
    symbol: meta.symbol,
    name: String(meta.longName ?? meta.shortName ?? meta.symbol),
    exchange: String(meta.fullExchangeName ?? meta.exchangeName ?? ''),
    currency: String(meta.currency ?? ''),
    type: String(meta.instrumentType ?? ''),
    price,
    previous_close: prev,
    change: prev !== null ? price - prev : null,
    change_percent: prev ? ((price - prev) / prev) * 100 : null,
    day_high: num(meta.regularMarketDayHigh),
    day_low: num(meta.regularMarketDayLow),
    volume: num(meta.regularMarketVolume),
    year_high: num(meta.fiftyTwoWeekHigh),
    year_low: num(meta.fiftyTwoWeekLow),
    market: marketNow(meta),
    as_of: new Date((num(meta.regularMarketTime) ?? Date.now() / 1000) * 1000).toISOString(),
    time_zone: String(meta.exchangeTimezoneName ?? 'UTC'),
  }
}

/** A ticker's bars over a range, and its change over it. */
export async function series(symbol: string, range: Range): Promise<Series> {
  const r = await yahooChart(symbol, range)
  const q = r.indicators.quote[0]
  const bars: Bar[] = (r.timestamp ?? []).map((t, i) => ({ t: t * 1000, o: num(q?.open[i]), h: num(q?.high[i]), l: num(q?.low[i]), c: num(q?.close[i]), v: num(q?.volume[i]) })).filter((b) => b.c !== null)
  // The change over a day is on the previous close; over a longer range, on the close before it began
  // (or its first bar, for a ticker's whole history).
  const start = range === 'max' ? (bars[0]?.o ?? bars[0]?.c ?? null) : num(r.meta.chartPreviousClose) ?? num(r.meta.previousClose) ?? bars[0]?.c ?? null
  const last = r.meta.regularMarketPrice
  return { symbol: r.meta.symbol, range, interval: INTERVAL[range], start_close: start, change: start !== null ? last - start : null, change_percent: start ? ((last - start) / start) * 100 : null, bars }
}

/** Tickers by name or symbol ("nvidia", "S&P 500", "bitcoin"), from Yahoo Finance's search. */
export async function findTickers(query: string, limit = 8) {
  const q = query.trim().slice(0, 80)
  if (!q) return []
  const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=${Math.min(limit, 20)}&newsCount=0&listsCount=0`
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Artifacts stock charts)' }, signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new HTTPException(502, { message: `Ticker search failed: Yahoo Finance answered ${res.status}.` })
  const body = (await res.json()) as { quotes?: Array<Record<string, unknown>> }
  return (body.quotes ?? [])
    .filter((x) => typeof x.symbol === 'string' && SYMBOL.test(x.symbol as string))
    .map((x) => ({ symbol: x.symbol as string, name: String(x.longname ?? x.shortname ?? x.symbol), exchange: String(x.exchDisp ?? x.exchange ?? ''), type: String(x.quoteType ?? '') }))
}

/** A ticker for the chart, checked against the market: an unknown symbol is refused with what to do. */
export async function resolveTicker(input: TickerInput, id = `st_${nanoid(8)}`): Promise<StockTicker> {
  const symbol = input.symbol.trim().toUpperCase()
  if (!SYMBOL.test(symbol)) throw bad(`"${input.symbol}" is not a ticker symbol: give it as the market lists it ("AAPL", "^GSPC", "BTC-USD"); find_tickers finds it by name.`)
  let q: Quote
  try {
    q = await quote(symbol)
  } catch (err) {
    if (err instanceof HTTPException && err.status === 404) throw bad(`No ticker ${symbol}. find_tickers finds a company, fund or index by name.`)
    throw err
  }
  const note = text(input.note, 300)
  return { id, symbol: q.symbol, name: text(input.name, 80) ?? q.name, ...(q.exchange ? { exchange: q.exchange } : {}), ...(q.currency ? { currency: q.currency } : {}), ...(note ? { note } : {}) }
}

export function stockData(item: Item): StockData {
  const d = (item.data ?? {}) as Partial<StockData>
  return {
    ...(d.subtitle ? { subtitle: d.subtitle } : {}),
    range: RANGES.includes(d.range as Range) ? (d.range as Range) : '1d',
    chart: CHARTS.includes(d.chart as Chart) ? (d.chart as Chart) : 'area',
    tickers: Array.isArray(d.tickers) ? d.tickers : [],
  }
}

function checkTickers(tickers: StockTicker[]) {
  if (tickers.length > MAX_TICKERS) throw bad(`Up to ${MAX_TICKERS} tickers on one chart.`)
  const seen = new Set<string>()
  for (const t of tickers) {
    if (seen.has(t.symbol)) throw bad(`${t.symbol} is on the chart twice.`)
    seen.add(t.symbol)
  }
}

export function saveStock(item: Item, data: StockData) {
  checkTickers(data.tickers)
  setItemData(item.id, { ...(data.subtitle ? { subtitle: data.subtitle.slice(0, 300) } : {}), range: data.range, chart: data.chart, tickers: data.tickers })
}

/** A ticker on the chart by its id, its symbol, or its number (1 = first). */
export function findTicker(data: StockData, ref: string | number): StockTicker {
  const t = typeof ref === 'number' ? data.tickers[ref - 1] : data.tickers.find((x) => x.id === ref || x.symbol === ref.toUpperCase())
  if (!t) throw bad(`No ticker ${ref} on this chart. read_stock_chart lists them.`)
  return t
}

export type StockChange = {
  subtitle?: string
  range?: Range
  chart?: Chart
  add?: TickerInput[]
  change?: Array<{ id: string; name?: string; note?: string }>
  remove?: string[]
  order?: string[]
}

/** A change to a chart: settings, tickers added (checked against the market), renamed, noted, removed or reordered. */
export async function changeStock(item: Item, c: StockChange): Promise<StockData> {
  const d = stockData(item)
  if (c.subtitle !== undefined) d.subtitle = c.subtitle.trim() || undefined
  if (c.range) d.range = c.range
  if (c.chart) d.chart = c.chart
  for (const ch of c.change ?? []) {
    const t = findTicker(d, ch.id)
    if (ch.name !== undefined) t.name = text(ch.name, 80) ?? t.name
    if (ch.note !== undefined) {
      const note = text(ch.note, 300)
      if (note) t.note = note
      else delete t.note
    }
  }
  if (c.remove?.length) {
    const gone = new Set(c.remove.map((r) => findTicker(d, r).id))
    d.tickers = d.tickers.filter((t) => !gone.has(t.id))
  }
  for (const a of c.add ?? []) d.tickers.push(await resolveTicker(a))
  if (c.order?.length) {
    const ids = c.order.map((r) => findTicker(d, r).id)
    d.tickers = [...ids.map((id) => d.tickers.find((t) => t.id === id)!), ...d.tickers.filter((t) => !ids.includes(t.id))]
  }
  saveStock(item, d)
  return d
}

/** A new chart's data: its tickers checked against the market. */
export async function newStockData(input: { subtitle?: string; range?: Range; chart?: Chart; tickers?: TickerInput[] }): Promise<StockData> {
  const tickers: StockTicker[] = []
  for (const t of input.tickers ?? []) tickers.push(await resolveTicker(t))
  checkTickers(tickers)
  const subtitle = text(input.subtitle, 300)
  return { ...(subtitle ? { subtitle } : {}), range: input.range ?? '1d', chart: input.chart ?? 'area', tickers }
}
