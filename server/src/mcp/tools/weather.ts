/** Weather maps: find places, make a map of their weather, read the forecasts on it, change it, see it. */
import { z } from 'zod'
import { createWeatherItem, itemUrl } from '../../items.ts'
import { renderView } from '../../render/view.ts'
import { type Item, requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { forecastAt } from '../../weather/forecast.ts'
import { gridsNow } from '../../weather/grids.ts'
import { placeLabel, searchPlaces } from '../../weather/places.ts'
import { changeWeather, LAYERS, UNITS, type WeatherData, weatherData } from '../../weather/weather.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const CREDITS = 'Forecasts: Data from MET Norway. Heat maps: ECMWF open data (CC BY 4.0). Places: GeoNames and Natural Earth.'

const place = z
  .object({
    find: z.string().optional().describe('Its name: "Paris", "Texas", "Japan"; narrow it with a state or country after a comma: "Portland, Oregon", "Paris, France".'),
    place: z.string().optional().describe('Its id from find_places ("gn2988507"), when you looked it up.'),
    lat: z.number().min(-90).max(90).optional().describe('A spot that is not a known place: its latitude, from a search result or geocoder.'),
    lng: z.number().min(-180).max(180).optional().describe('With lat.'),
    name: z.string().optional().describe('What its pin says, when not its own name ("Home", "Venue").'),
    note: z.string().optional().describe('A line on its card: why it is on the map.'),
  })
  .describe('One of find, place, or lat and lng.')
const area = z
  .union([
    z.literal('world'),
    z.object({
      find: z.string().optional().describe('A country or state to frame ("India", "California"); a city frames its country.'),
      place: z.string().optional().describe('Its id from find_places.'),
      bounds: z.array(z.number()).length(4).optional().describe('[west, south, east, north] in degrees, for an area that is no one country or state ("Western Europe").'),
      name: z.string().optional(),
    }),
  ])
  .describe('What the map frames when it opens: "world", a country or state, or bounds. Left out, it frames its places.')
const layer = z.enum(LAYERS).describe('The heat map it opens on: temperature, rain (in the 6 hours up to each time), wind, clouds, pressure (isobars, with highs and lows), or none.')
const units = z.enum(UNITS).describe('metric (°C, km/h, mm) or imperial (°F, mph, in). People can switch.')

const placeView = (data: WeatherData) => data.places.map((p, i) => ({ number: i + 1, id: p.id, name: p.name, kind: p.kind, where: p.region ?? null, lat: p.lat, lng: p.lng, time_zone: p.tz, note: p.note ?? null }))

function heatMaps() {
  const g = gridsNow()
  if (!g.meta) return { ready: false, note: g.fetching ? `ECMWF's ${g.fetching.run} run is being fetched (${g.fetching.done} of ${g.fetching.of} times); the heat maps show once it is.` : `No heat maps yet${g.error ? `: ${g.error}` : '.'}` }
  const start = Date.parse(g.meta.start)
  return { ready: true, run: g.meta.start, from: g.meta.start, to: new Date(start + g.meta.steps.at(-1)! * 3600_000).toISOString(), every_hours: 6 }
}

export function registerWeatherTools({ server, actor }: ToolContext) {
  server.registerTool(
    'find_places',
    {
      description: 'Find cities (every one of more than 5,000 people), states, provinces and countries by name for a weather map: their ids, where they are and their coordinates. Biggest first; narrow with a state or country after a comma ("Springfield, Illinois").',
      inputSchema: { query: z.string(), limit: z.number().int().min(1).max(20).optional() },
      annotations: { readOnlyHint: true },
    },
    run(({ query, limit }: { query: string; limit?: number }) => searchPlaces(query, limit ?? 8).map((p) => ({ id: p.id, kind: p.kind, name: p.name, where: placeLabel(p), lat: p.lat, lng: p.lng, population: p.population || null, time_zone: p.tz }))),
  )

  server.registerTool(
    'create_weather_map',
    {
      description:
        'Make a weather map in a space: cities, states and countries with their weather now and ten days ahead (MET Norway), over a heat map of temperature, rain, wind, cloud or pressure at any time of the next ten days (ECMWF), as on a news channel. ' +
        'People click a place for its forecast, click anywhere for the weather there, switch heat maps and units, and comment on a place. The weather is real and fetched when people look; you give only the places and how it opens. Read guide topic "weather" first.',
      inputSchema: { space_id: z.string(), title: z.string(), subtitle: z.string().optional().describe('One line under the title.'), places: z.array(place).max(60).optional(), area: area.optional(), layer: layer.optional(), units: units.optional() },
    },
    run((a: { space_id: string; title: string; subtitle?: string; places?: Array<Record<string, unknown>>; area?: unknown; layer?: (typeof LAYERS)[number]; units?: (typeof UNITS)[number] }) => {
      requireSpace(a.space_id, actor, 'edit')
      const item = createWeatherItem(a.space_id, actor, a.title, { subtitle: a.subtitle, places: a.places, area: a.area as never, layer: a.layer, units: a.units })
      const data = weatherData(item)
      return { item_id: item.id, url: itemUrl(PUBLIC_URL, item), places: placeView(data), area: data.area?.name ?? (data.places.length ? 'its places' : 'the world'), heat_maps: heatMaps() }
    }),
  )

  server.registerTool(
    'read_weather_map',
    {
      description: 'A weather map\'s settings and places (with the ids update_weather_map and comment take), and each place\'s weather: now, and day by day for ten days (high, low, the weather around midday, rain), in °C, m/s and mm, its days in its own time zone. Use it to write about the weather; quote it, never guess it.',
      inputSchema: { item_id: z.string(), forecasts: z.boolean().optional().describe('false: only the settings and places.') },
      annotations: { readOnlyHint: true },
    },
    run(async ({ item_id, forecasts }: { item_id: string; forecasts?: boolean }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'weather')
      const data = weatherData(item)
      const places = await Promise.all(
        placeView(data).map(async (p, i) => {
          if (forecasts === false) return p
          try {
            const f = await forecastAt(p.lat, p.lng, data.places[i].altitude ?? null, p.time_zone)
            const n = f.now
            return { ...p, updated: f.updated, now: { time: n.time, temp_c: n.temp, feels_like_c: n.feels, weather: n.symbol, wind_ms: n.wind, wind_from_deg: n.wind_dir, humidity_pct: n.humidity, pressure_hpa: n.pressure, clouds_pct: n.clouds, uv: n.uv }, days: f.days.map((d) => ({ date: d.date, high_c: d.high, low_c: d.low, weather: d.symbol, rain_mm: d.rain, wind_max_ms: d.wind })) }
          } catch (err) {
            return { ...p, forecast_error: (err as Error).message }
          }
        }),
      )
      return { item_id: item.id, title: item.title, subtitle: data.subtitle ?? null, url: itemUrl(PUBLIC_URL, item), layer: data.layer, units: data.units, area: data.area ?? null, places, heat_maps: heatMaps(), credits: CREDITS }
    }),
  )

  server.registerTool(
    'update_weather_map',
    {
      description:
        'Change a weather map. Any of: title, subtitle, layer, units, area (null: frame its places again); add (new places, after the others); change (by id: name, note; "" clears a note); remove (ids); order (every id, in the new order). Applied in that order; read_weather_map first for the ids.',
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        subtitle: z.string().optional(),
        layer: layer.optional(),
        units: units.optional(),
        area: area.nullable().optional(),
        add: z.array(place).optional(),
        change: z.array(z.object({ id: z.string(), name: z.string().optional(), note: z.string().optional() })).optional(),
        remove: z.array(z.string()).optional(),
        order: z.array(z.string()).optional(),
      },
    },
    run((a: { item_id: string; title?: string } & Parameters<typeof changeWeather>[1]) => {
      const { item } = requireItem(a.item_id, actor, 'edit')
      expectKind(item, 'weather')
      const { item_id: _, title, ...change } = a
      const data = changeWeather(item, change)
      if (title?.trim()) updateItem(item.id, { title })
      return { ok: true, url: itemUrl(PUBLIC_URL, item), layer: data.layer, units: data.units, area: data.area?.name ?? null, places: placeView(data) }
    }),
  )

  server.registerTool(
    'render_weather_map',
    {
      description: 'See a weather map as people do: a screenshot with its heat map at a time, its places\' pins, and (with place) that place\'s forecast open. Plus what the page reports (places shown, places without a forecast, the heat map\'s time) and errors it hit.',
      inputSchema: {
        item_id: z.string(),
        layer: layer.optional().describe('Show this heat map instead of the one it opens on.'),
        hours: z.number().int().min(0).max(240).optional().describe('The time picked under the map: hours from now (default now; times are 6 hours apart).'),
        place: z.string().optional().describe('A place id: its forecast is open.'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, layer, hours, place }: { item_id: string; layer?: string; hours?: number; place?: string }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'weather')
        const params: Record<string, string> = {}
        if (layer) params.layer = layer
        if (hours !== undefined) params.hours = String(hours)
        if (place) params.place = place
        const r = await renderView(item as Item, actor.user.id, { params, width: 1280, height: 820, max: 1, readyTimeout: 60_000 })
        return withImages({ ...(r.facts ?? {}), page_errors: r.page_errors }, r.images.map((img) => ({ caption: `${item.title}:`, jpeg: img.jpeg })))
      } catch (err) {
        return failure(err)
      }
    },
  )
}
