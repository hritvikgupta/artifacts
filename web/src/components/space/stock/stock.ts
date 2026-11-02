/** A stock chart's data (as the server keeps it) and the prices it reads, with how they are written. */
export const RANGES = ['1d', '5d', '1mo', '6mo', 'ytd', '1y', '5y', 'max'] as const
export type Range = (typeof RANGES)[number]
export const RANGE_LABEL: Record<Range, string> = { '1d': '1D', '5d': '5D', '1mo': '1M', '6mo': '6M', ytd: 'YTD', '1y': '1Y', '5y': '5Y', max: 'Max' }
/** What the change over a range is read as: "+1.2% today". */
export const RANGE_WORDS: Record<Range, string> = { '1d': 'today', '5d': 'past 5 days', '1mo': 'past month', '6mo': 'past 6 months', ytd: 'year to date', '1y': 'past year', '5y': 'past 5 years', max: 'all time' }
export type Chart = 'area' | 'line' | 'candles'

export type StockTicker = { id: string; symbol: string; name: string; exchange?: string; currency?: string; note?: string }
export type StockData = { subtitle?: string; range: Range; chart: Chart; tickers: StockTicker[] }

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
  market: 'pre' | 'open' | 'post' | 'closed'
  as_of: string
  time_zone: string
}
export type Bar = { t: number; o: number | null; h: number | null; l: number | null; c: number | null; v: number | null }
export type Series = { symbol: string; range: Range; interval: string; start_close: number | null; change: number | null; change_percent: number | null; bars: Bar[] }
export type FoundTicker = { symbol: string; name: string; exchange: string; type: string }

/** One colour per ticker when they are compared, in their order on the chart. */
export const TICKER_COLORS = ['#3764e0', '#e8590c', '#0ca678', '#ae3ec9', '#f59f00', '#1098ad', '#e64980', '#5c940d', '#7048e8', '#d9480f', '#2b8a3e', '#c2255c']

export function money(v: number | null | undefined, currency?: string) {
  if (v === null || v === undefined) return '—'
  const digits = Math.abs(v) >= 1 ? 2 : 4
  try {
    return new Intl.NumberFormat('en-US', currency ? { style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits } : { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v)
  } catch {
    return v.toFixed(digits)
  }
}
export const plain = (v: number | null | undefined, digits = 2) => (v === null || v === undefined ? '—' : v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }))
export const signed = (v: number | null | undefined, digits = 2) => (v === null || v === undefined ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`)
export const pct = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${signed(v)}%`)
export const volume = (v: number | null | undefined) => (v === null || v === undefined ? '—' : new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 }).format(v))

/** A bar's time as the range reads it, in the market's own time zone: "10:35 AM", "Mon 10:35", "Nov 3", "Nov 3, 2025". */
export function barTime(t: number, range: Range, tz: string, long = false) {
  const opts: Intl.DateTimeFormatOptions =
    range === '1d'
      ? { hour: 'numeric', minute: '2-digit' }
      : range === '5d'
        ? { weekday: 'short', hour: 'numeric', minute: '2-digit' }
        : range === '1mo'
          ? long ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric' }
          : range === '6mo' || range === 'ytd' || range === '1y'
            ? long ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' }
            : { month: 'short', year: 'numeric' }
  try {
    return new Intl.DateTimeFormat('en-US', { ...opts, timeZone: tz }).format(t)
  } catch {
    return new Intl.DateTimeFormat('en-US', opts).format(t)
  }
}
