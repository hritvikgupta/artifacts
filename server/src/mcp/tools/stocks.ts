/** Stock charts: find tickers, make a chart of their prices, read the prices on it, change it, see it. */
import { z } from 'zod'
import { createStockItem, itemUrl } from '../../items.ts'
import { renderView } from '../../render/view.ts'
import { type Item, requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { changeStock, CHARTS, findTickers, MAX_TICKERS, quote, RANGES, series, type StockData, stockData } from '../../stocks/stocks.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const SOURCE = 'Prices: Yahoo Finance, delayed as Yahoo Finance shows them; not investment advice.'

const ticker = z.object({
  symbol: z.string().describe('As the market lists it: "AAPL", "MSFT", "^GSPC" (S&P 500), "BTC-USD", "SHEL.L". find_tickers finds it by name.'),
  name: z.string().optional().describe('What the table calls it, when not its listed name.'),
  note: z.string().optional().describe('A line beside it in the table: why it is on the chart.'),
})
const range = z.enum(RANGES).describe('The range it opens on: 1d (today, 5-minute bars), 5d, 1mo, 6mo, ytd, 1y, 5y or max. People switch it.')
const chart = z.enum(CHARTS).describe('area (default), line, or candles (open, high, low, close). With two tickers or more, the chart compares them in % change.')

const tickerView = (data: StockData) => data.tickers.map((t, i) => ({ number: i + 1, id: t.id, symbol: t.symbol, name: t.name, exchange: t.exchange ?? null, currency: t.currency ?? null, note: t.note ?? null }))

export function registerStockTools({ server, actor }: ToolContext) {
  server.registerTool(
    'find_tickers',
    {
      description: 'Find stocks, ETFs, indexes, funds and crypto by name or symbol for a stock chart ("nvidia", "S&P 500", "vanguard total market", "bitcoin"): their symbol, name, exchange and type.',
      inputSchema: { query: z.string(), limit: z.number().int().min(1).max(20).optional() },
      annotations: { readOnlyHint: true },
    },
    run(({ query, limit }: { query: string; limit?: number }) => findTickers(query, limit ?? 8)),
  )

  server.registerTool(
    'create_stock_chart',
    {
      description:
        'Make a stock chart in a space: tickers with their live price and change, a chart over a range (a day to their whole history: area, line or candles, with volume; two tickers or more compared in % change), and a table under it of every ticker (price, day change, day and 52-week range, volume) and of the chart\'s bars. ' +
        'People switch the range and chart, pick a ticker, and comment on one. The prices are real and fetched when people look; you give only the tickers and how it opens. Read guide topic "stocks" first.',
      inputSchema: { space_id: z.string(), title: z.string(), subtitle: z.string().optional().describe('One line under the title: what these are and why.'), tickers: z.array(ticker).min(1).max(MAX_TICKERS), range: range.optional(), chart: chart.optional() },
    },
    run(async (a: { space_id: string; title: string; subtitle?: string; tickers: Array<{ symbol: string; name?: string; note?: string }>; range?: (typeof RANGES)[number]; chart?: (typeof CHARTS)[number] }) => {
      requireSpace(a.space_id, actor, 'edit')
      const item = await createStockItem(a.space_id, actor, a.title, { subtitle: a.subtitle, tickers: a.tickers, range: a.range, chart: a.chart })
      const data = stockData(item)
      return { item_id: item.id, url: itemUrl(PUBLIC_URL, item), range: data.range, chart: data.chart, tickers: tickerView(data), next: 'render_stock_chart to see it' }
    }),
  )

  server.registerTool(
    'read_stock_chart',
    {
      description: 'A stock chart\'s settings and tickers (with the ids update_stock_chart and comment take), each ticker\'s price now (change on the previous close, day and 52-week range, volume, whether its market is open) and its change over the chart\'s range (with that range\'s high and low). Use it to write about the prices; quote it, never guess it.',
      inputSchema: { item_id: z.string(), prices: z.boolean().optional().describe('false: only the settings and tickers.') },
      annotations: { readOnlyHint: true },
    },
    run(async ({ item_id, prices }: { item_id: string; prices?: boolean }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'stock')
      const data = stockData(item)
      const tickers = await Promise.all(
        tickerView(data).map(async (t) => {
          if (prices === false) return t
          try {
            const [q, s] = await Promise.all([quote(t.symbol), series(t.symbol, data.range)])
            const closes = s.bars.map((b) => b.c!).filter((c) => c !== null)
            return {
              ...t,
              now: { price: q.price, currency: q.currency, change: q.change, change_percent: q.change_percent, previous_close: q.previous_close, day_low: q.day_low, day_high: q.day_high, volume: q.volume, year_low: q.year_low, year_high: q.year_high, market: q.market, as_of: q.as_of },
              over_range: { range: data.range, change: s.change, change_percent: s.change_percent, from: s.start_close, low: closes.length ? Math.min(...closes) : null, high: closes.length ? Math.max(...closes) : null, bars: s.bars.length, first: s.bars[0] ? new Date(s.bars[0].t).toISOString() : null },
            }
          } catch (err) {
            return { ...t, price_error: (err as Error).message }
          }
        }),
      )
      return { item_id: item.id, title: item.title, subtitle: data.subtitle ?? null, url: itemUrl(PUBLIC_URL, item), range: data.range, chart: data.chart, tickers, source: SOURCE }
    }),
  )

  server.registerTool(
    'update_stock_chart',
    {
      description:
        'Change a stock chart. Any of: title, subtitle, range, chart; add (new tickers, after the others); change (by id: name, note; "" clears a note); remove (ids or symbols); order (every id, in the new order). Applied in that order; read_stock_chart first for the ids.',
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        subtitle: z.string().optional(),
        range: range.optional(),
        chart: chart.optional(),
        add: z.array(ticker).optional(),
        change: z.array(z.object({ id: z.string(), name: z.string().optional(), note: z.string().optional() })).optional(),
        remove: z.array(z.string()).optional(),
        order: z.array(z.string()).optional(),
      },
    },
    run(async (a: { item_id: string; title?: string } & Parameters<typeof changeStock>[1]) => {
      const { item } = requireItem(a.item_id, actor, 'edit')
      expectKind(item, 'stock')
      const { item_id: _, title, ...change } = a
      const data = await changeStock(item, change)
      if (title?.trim()) updateItem(item.id, { title })
      return { ok: true, url: itemUrl(PUBLIC_URL, item), range: data.range, chart: data.chart, tickers: tickerView(data) }
    }),
  )

  server.registerTool(
    'render_stock_chart',
    {
      description: 'See a stock chart as people do: a screenshot of its header, chart and table at a range, with one ticker picked. Plus what the page reports (tickers shown, tickers without prices, the range and bars drawn) and errors it hit.',
      inputSchema: {
        item_id: z.string(),
        range: range.optional().describe('Show this range instead of the one it opens on.'),
        ticker: z.string().optional().describe('Pick this ticker (its id or symbol) in the header and the table.'),
        table: z.enum(['tickers', 'history']).optional().describe('Show this tab of the table: tickers (default) or history (the chart\'s bars).'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, range: r, ticker: t, table }: { item_id: string; range?: string; ticker?: string; table?: string }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'stock')
        const params: Record<string, string> = {}
        if (r) params.range = r
        if (t) params.ticker = t
        if (table) params.table = table
        const v = await renderView(item as Item, actor.user.id, { params, width: 1280, height: 900, max: 2, readyTimeout: 45_000 })
        return withImages({ ...(v.facts ?? {}), page_errors: v.page_errors }, v.images.map((img) => ({ caption: `${item.title}:`, jpeg: img.jpeg })))
      } catch (err) {
        return failure(err)
      }
    },
  )
}
