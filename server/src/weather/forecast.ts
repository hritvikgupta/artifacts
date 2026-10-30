/**
 * Forecasts for a point from MET Norway's Locationforecast (CC BY 4.0, "Data from MET Norway"): the weather
 * now, the next two days hour by hour and ten days, as the page and agents read them. Their terms ask for an
 * identifying User-Agent, no request again before a response's Expires, and If-Modified-Since after it
 * (api.met.no/doc/TermsOfService), so every point's answer is kept until then.
 */
import { HTTPException } from 'hono/http-exception'
import { PUBLIC_URL } from '../mcp/util.ts'

const ENDPOINT = 'https://api.met.no/weatherapi/locationforecast/2.0/complete'
const USER_AGENT = `Artifacts weather maps ${PUBLIC_URL.replace(/^https?:\/\//, '')} (https://tryartifacts.com)`

type Details = Record<string, number | undefined>
type Entry = {
  time: string
  data: {
    instant: { details: Details }
    next_1_hours?: { summary: { symbol_code: string }; details: Details }
    next_6_hours?: { summary: { symbol_code: string }; details: Details }
    next_12_hours?: { summary: { symbol_code: string }; details: Details }
  }
}
type Raw = { properties: { meta: { updated_at: string }; timeseries: Entry[] } }

/** One moment: temperatures in °C, wind in m/s, rain in mm over `rain_hours` from `time`. */
export type Moment = {
  time: string
  temp: number | null
  feels: number | null
  symbol: string | null
  rain: number | null
  rain_hours: 1 | 6 | null
  wind: number | null
  wind_dir: number | null
  gust: number | null
  humidity: number | null
  pressure: number | null
  clouds: number | null
  uv: number | null
}
export type Day = { date: string; high: number | null; low: number | null; symbol: string | null; rain: number; wind: number | null }
export type Forecast = { updated: string; tz: string; now: Moment; hours: Moment[]; days: Day[]; series: Moment[] }

const kept = new Map<string, { expires: number; modified: string | null; raw: Raw }>()
const MAX_KEPT = 3000
let active = 0
const waiting: Array<() => void> = []
/** At most 8 requests to MET Norway at a time (their limit is 20 a second for the whole app). */
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= 8) await new Promise<void>((r) => waiting.push(r))
  active++
  try {
    return await fn()
  } finally {
    active--
    waiting.shift()?.()
  }
}

async function fetchRaw(lat: number, lng: number, altitude: number | null): Promise<Raw> {
  // Two decimals (about a kilometer) is finer than the forecast, and lets nearby requests share an answer.
  const la = lat.toFixed(2), lo = lng.toFixed(2)
  const alt = altitude === null ? '' : String(Math.round(altitude))
  const key = `${la},${lo},${alt}`
  const have = kept.get(key)
  if (have && have.expires > Date.now()) return have.raw
  const res = await slot(() =>
    fetch(`${ENDPOINT}?lat=${la}&lon=${lo}${alt ? `&altitude=${alt}` : ''}`, {
      headers: { 'User-Agent': USER_AGENT, ...(have?.modified ? { 'If-Modified-Since': have.modified } : {}) },
      signal: AbortSignal.timeout(15_000),
    }),
  ).catch((err: Error) => {
    throw new HTTPException(502, { message: `MET Norway did not answer: ${err.message}` })
  })
  const expires = Date.parse(res.headers.get('expires') ?? '') || Date.now() + 30 * 60_000
  if (res.status === 304 && have) {
    have.expires = expires
    return have.raw
  }
  if (!res.ok) throw new HTTPException(502, { message: `MET Norway answered ${res.status} for ${la}, ${lo}.` })
  const raw = (await res.json()) as Raw
  if (kept.size >= MAX_KEPT) kept.delete(kept.keys().next().value!)
  kept.delete(key)
  kept.set(key, { expires, modified: res.headers.get('last-modified'), raw })
  return raw
}

const n = (v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
function moment(e: Entry): Moment {
  const d = e.data.instant.details
  const next = e.data.next_1_hours ?? e.data.next_6_hours
  return {
    time: e.time,
    temp: n(d.air_temperature),
    feels: n(d.apparent_air_temperature),
    symbol: (e.data.next_1_hours ?? e.data.next_6_hours ?? e.data.next_12_hours)?.summary.symbol_code ?? null,
    rain: n(next?.details.precipitation_amount),
    rain_hours: e.data.next_1_hours ? 1 : e.data.next_6_hours ? 6 : null,
    wind: n(d.wind_speed),
    wind_dir: n(d.wind_from_direction),
    gust: n(d.wind_speed_of_gust),
    humidity: n(d.relative_humidity),
    pressure: n(d.air_pressure_at_sea_level),
    clouds: n(d.cloud_area_fraction),
    uv: n(d.ultraviolet_index_clear_sky),
  }
}

/** The date and hour of a moment where the place is. */
function local(time: string, tz: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(time))
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return { date: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) }
}

/**
 * Days where the place is: the high and low of the hours forecast that day, the rain over them (hourly amounts
 * while there are some, then six-hourly ones, never both for the same hours), and the weather around midday.
 */
function days(entries: Entry[], tz: string): Day[] {
  const out = new Map<string, Day & { noon: number }>()
  let coveredUntil = 0
  for (const e of entries) {
    const at = Date.parse(e.time)
    const { date, hour } = local(e.time, tz)
    const day = out.get(date) ?? { date, high: null, low: null, symbol: null, rain: 0, wind: null, noon: Infinity }
    const t = n(e.data.instant.details.air_temperature)
    const six = e.data.next_6_hours?.details
    for (const v of [t, n(six?.air_temperature_max), n(six?.air_temperature_min)]) {
      if (v === null) continue
      day.high = day.high === null ? v : Math.max(day.high, v)
      day.low = day.low === null ? v : Math.min(day.low, v)
    }
    const wind = n(e.data.instant.details.wind_speed)
    if (wind !== null) day.wind = Math.max(day.wind ?? 0, wind)
    if (at >= coveredUntil) {
      const one = n(e.data.next_1_hours?.details.precipitation_amount)
      const sixRain = n(six?.precipitation_amount)
      if (one !== null) {
        day.rain += one
        coveredUntil = at + 3600_000
      } else if (sixRain !== null) {
        day.rain += sixRain
        coveredUntil = at + 6 * 3600_000
      }
    }
    const symbol = e.data.next_6_hours?.summary.symbol_code ?? e.data.next_12_hours?.summary.symbol_code ?? e.data.next_1_hours?.summary.symbol_code
    if (symbol && Math.abs(hour - 12) < day.noon) {
      day.noon = Math.abs(hour - 12)
      day.symbol = symbol
    }
    out.set(date, day)
  }
  return [...out.values()].map(({ noon: _, ...d }) => ({ ...d, rain: Math.round(d.rain * 10) / 10 }))
}

/** The forecast at a point, its days counted in time zone `tz`. */
export async function forecastAt(lat: number, lng: number, altitude: number | null, tz: string): Promise<Forecast> {
  const raw = await fetchRaw(lat, lng, altitude)
  const now = Date.now()
  // The moment now is the latest one that has started.
  const entries = raw.properties.timeseries
  const current = [...entries].reverse().find((e) => Date.parse(e.time) <= now) ?? entries[0]
  const ahead = entries.filter((e) => Date.parse(e.time) >= Date.parse(current.time))
  return {
    updated: raw.properties.meta.updated_at,
    tz,
    now: moment(current),
    hours: ahead.filter((e) => e.data.next_1_hours).slice(0, 48).map(moment),
    days: days(ahead, tz).slice(0, 10),
    series: ahead.map(moment),
  }
}
