/**
 * Prices for the stock charts: finding tickers, their quotes now, a ticker's bars over a range, and an
 * editor's changes to a chart. Prices are the same for everyone, so a published chart's page reads them
 * here too.
 */
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { requireActor } from '../auth.ts'
import { requireItem } from '../spaces.ts'
import { changeStock, CHARTS, findTickers, MAX_TICKERS, quote, type Range, RANGES, series, SYMBOL } from '../stocks/stocks.ts'
import { body } from './util.ts'

export const stockRoutes = new Hono()

stockRoutes.get('/stocks/search', async (c) => c.json(await findTickers(c.req.query('q') ?? '', 8)))

/** Quotes for up to a chart's tickers at once (`symbols=AAPL,MSFT`); a ticker without one says why. */
stockRoutes.get('/stocks/quotes', async (c) => {
  const symbols = (c.req.query('symbols') ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, MAX_TICKERS)
  if (!symbols.length || symbols.some((s) => !SYMBOL.test(s))) throw new HTTPException(400, { message: 'Give symbols, comma-separated.' })
  const out = await Promise.all(symbols.map((s) => quote(s).then((q) => ({ symbol: s, quote: q }), (err: Error) => ({ symbol: s, error: err.message }))))
  c.header('Cache-Control', 'public, max-age=30')
  return c.json(out)
})

stockRoutes.get('/stocks/series', async (c) => {
  const symbol = c.req.query('symbol') ?? ''
  const range = (c.req.query('range') ?? '1d') as Range
  if (!SYMBOL.test(symbol) || !RANGES.includes(range)) throw new HTTPException(400, { message: 'Give symbol and range.' })
  c.header('Cache-Control', `public, max-age=${range === '1d' || range === '5d' ? 30 : 300}`)
  return c.json(await series(symbol, range))
})

/** An editor's change in the page: tickers added, renamed, noted, removed or reordered; the range or chart it opens on. */
stockRoutes.patch('/items/:id/stock', async (c) => {
  const b = await body(
    c,
    z.object({
      subtitle: z.string().max(300).optional(),
      range: z.enum(RANGES).optional(),
      chart: z.enum(CHARTS).optional(),
      add: z.array(z.object({ symbol: z.string().max(20), name: z.string().max(80).optional(), note: z.string().max(300).optional() })).max(MAX_TICKERS).optional(),
      change: z.array(z.object({ id: z.string(), name: z.string().max(80).optional(), note: z.string().max(300).optional() })).optional(),
      remove: z.array(z.string()).optional(),
      order: z.array(z.string()).optional(),
    }),
  )
  const { item } = requireItem(c.req.param('id'), requireActor(c), 'edit')
  if (item.type !== 'stock') throw new HTTPException(400, { message: 'Not a stock chart.' })
  return c.json(await changeStock(item, b))
})
