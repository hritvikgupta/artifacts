/**
 * Weather maps: cities, states and countries on a map with their weather now and for ten days (MET Norway),
 * over a heat map of the whole world's temperature, rain, wind, cloud or pressure (ECMWF) at any
 * time of the next ten days, as on a news channel's weather. Its places and settings live in the item's data; the
 * weather itself is fetched when people look.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { type Item, setItemData } from '../spaces.ts'
import { countryName, knownPlace, type KnownPlace, nearestCity, placeLabel, searchPlaces } from './places.ts'

export const LAYERS = ['temperature', 'rain', 'wind', 'clouds', 'pressure', 'none'] as const
export type Layer = (typeof LAYERS)[number]
export const UNITS = ['metric', 'imperial'] as const
export type Units = (typeof UNITS)[number]
export const MAX_WEATHER_PLACES = 60

export type WeatherPlace = {
  id: string
  /** What its pin says: "Paris", "Texas". */
  name: string
  kind: 'city' | 'state' | 'country' | 'spot'
  /** The known place it is (find_places' id), unless it is a spot picked by its coordinates. */
  place?: string
  /** Where it is, under its name: "Île-de-France, France". */
  region?: string
  country?: string
  lat: number
  lng: number
  /** Its time zone, which its days are counted in. */
  tz: string
  altitude?: number
  /** A line people read on its card. */
  note?: string
}
export type Area = { name: string; bounds: [number, number, number, number] }
export type WeatherData = { subtitle?: string; layer: Layer; units: Units; area?: Area; places: WeatherPlace[] }

/** A place as an agent or a person gives it: found by name, by its id from find_places, or by coordinates. */
export type PlaceInput = { find?: string; place?: string; lat?: number; lng?: number; name?: string; note?: string }
export type AreaInput = { find?: string; place?: string; bounds?: number[]; name?: string } | 'world'

const bad = (message: string) => new HTTPException(400, { message })
const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)

function known(input: { find?: string; place?: string }): KnownPlace {
  if (input.place) {
    const p = knownPlace(input.place)
    if (!p) throw bad(`No place with id ${input.place}. find_places gives the ids.`)
    return p
  }
  const p = searchPlaces(input.find ?? '', 1)[0]
  if (!p) throw bad(`No city, state or country called "${input.find}". Try another spelling, add its country after a comma ("Portland, Oregon"), or give lat and lng.`)
  return p
}

/** A place on the map from what was given; the same place twice is refused. */
export function resolvePlace(input: PlaceInput, id = `wp_${nanoid(8)}`): WeatherPlace {
  const note = text(input.note, 300)
  const name = text(input.name, 80)
  if (input.find || input.place) {
    const p = known(input)
    const region = p.kind === 'city' ? [p.region, countryName(p.country)].filter(Boolean).join(', ') : p.kind === 'state' ? countryName(p.country) : undefined
    return {
      id,
      name: name ?? p.name,
      kind: p.kind,
      place: p.id,
      ...(region ? { region } : {}),
      country: p.country,
      lat: p.lat,
      lng: p.lng,
      tz: p.tz,
      ...(p.elevation !== null ? { altitude: p.elevation } : {}),
      ...(note ? { note } : {}),
    }
  }
  const { lat, lng } = input
  if (typeof lat !== 'number' || typeof lng !== 'number' || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw bad('Give a place as find (its name), place (its id from find_places), or lat and lng.')
  const near = nearestCity(lat, lng)
  return {
    id,
    name: name ?? (near ? `Near ${near.name}` : `${lat.toFixed(2)}, ${lng.toFixed(2)}`),
    kind: 'spot',
    ...(near ? { region: placeLabel(near), country: near.country } : {}),
    lat: Math.round(lat * 1e4) / 1e4,
    lng: Math.round(lng * 1e4) / 1e4,
    tz: near?.tz ?? 'UTC',
    ...(note ? { note } : {}),
  }
}

/** The whole world, as the map frames it: every continent but Antarctica, all the way round. */
export const WORLD: Area = { name: 'The world', bounds: [-180, -58, 180, 78] }

export function resolveArea(input: AreaInput): Area {
  if (input === 'world') return WORLD
  if (input.bounds) {
    const [w, s, e, n] = input.bounds
    if (input.bounds.length !== 4 || [w, s, e, n].some((v) => typeof v !== 'number' || !Number.isFinite(v)) || s >= n || Math.abs(s) > 90 || Math.abs(n) > 90 || w >= e)
      throw bad('bounds is [west, south, east, north] in degrees, west less than east, south less than north.')
    return { name: text(input.name, 80) ?? 'This area', bounds: [w, s, e, n] }
  }
  const p = known(input)
  // A city is framed by the country around it, as it would be on the news.
  const frame = p.bounds ? p : knownPlace(`cc${p.country}`)
  if (!frame?.bounds) throw bad(`${p.name} has no area to frame; give bounds.`)
  return { name: text(input.name, 80) ?? frame.name, bounds: frame.bounds }
}

export function weatherData(item: Item): WeatherData {
  const d = item.data as Partial<WeatherData>
  return {
    ...(typeof d.subtitle === 'string' && d.subtitle ? { subtitle: d.subtitle } : {}),
    layer: LAYERS.includes(d.layer as Layer) ? (d.layer as Layer) : 'temperature',
    units: d.units === 'imperial' ? 'imperial' : 'metric',
    ...(d.area ? { area: d.area } : {}),
    places: Array.isArray(d.places) ? d.places : [],
  }
}

/** Refuses too many places, or the same place twice. */
export function checkPlaces(places: WeatherPlace[]) {
  if (places.length > MAX_WEATHER_PLACES) throw bad(`A weather map holds up to ${MAX_WEATHER_PLACES} places.`)
  const seen = new Set<string>()
  for (const p of places) {
    const key = p.place ?? `${p.lat},${p.lng}`
    if (seen.has(key)) throw bad(`${p.name} is on the map twice.`)
    seen.add(key)
  }
}

export function saveWeather(item: Item, data: WeatherData) {
  checkPlaces(data.places)
  setItemData(item.id, { ...(data.subtitle ? { subtitle: data.subtitle.slice(0, 300) } : {}), layer: data.layer, units: data.units, ...(data.area ? { area: data.area } : {}), places: data.places })
}

/** The place a comment or a change points at: its id, or its number on the map (1 = first). */
export function findWeatherPlace(data: WeatherData, ref: string | number): WeatherPlace {
  const place = typeof ref === 'number' ? data.places[ref - 1] : data.places.find((p) => p.id === ref)
  if (!place) throw bad(`No place ${ref} on this weather map. read_weather_map lists them with their ids.`)
  return place
}

export type WeatherChange = {
  subtitle?: string
  layer?: Layer
  units?: Units
  area?: AreaInput | null
  add?: PlaceInput[]
  change?: Array<{ id: string; name?: string; note?: string }>
  remove?: string[]
  order?: string[]
}

/** A change to a weather map, from the page or an agent, applied in the order of its fields. */
export function changeWeather(item: Item, c: WeatherChange): WeatherData {
  const data = weatherData(item)
  let places = [...data.places]
  if (c.add) places = [...places, ...c.add.map((p) => resolvePlace(p))]
  for (const ch of c.change ?? []) {
    const old = findWeatherPlace({ ...data, places }, ch.id)
    const name = ch.name !== undefined ? text(ch.name, 80) : old.name
    const note = ch.note !== undefined ? text(ch.note, 300) : old.note
    places = places.map((p) => (p.id === old.id ? { ...p, name: name ?? old.name, ...(note ? { note } : { note: undefined }) } : p))
  }
  if (c.remove?.length) {
    for (const id of c.remove) findWeatherPlace({ ...data, places }, id)
    places = places.filter((p) => !c.remove!.includes(p.id))
  }
  if (c.order) {
    const byId = new Map(places.map((p) => [p.id, p]))
    if (c.order.length !== places.length || c.order.some((id) => !byId.has(id))) throw bad('order lists every place id once, in the new order (read_weather_map gives them).')
    places = c.order.map((id) => byId.get(id)!)
  }
  const next: WeatherData = {
    subtitle: c.subtitle !== undefined ? text(c.subtitle, 300) : data.subtitle,
    layer: c.layer ?? data.layer,
    units: c.units ?? data.units,
    area: c.area === null ? undefined : c.area !== undefined ? resolveArea(c.area) : data.area,
    places: places.map((p) => JSON.parse(JSON.stringify(p)) as WeatherPlace),
  }
  saveWeather(item, next)
  return next
}

/** A new weather map's data, checked. */
export function newWeatherData(input: { subtitle?: string; layer?: Layer; units?: Units; area?: AreaInput; places?: PlaceInput[] }): WeatherData {
  const area = input.area ? resolveArea(input.area) : undefined
  const places = (input.places ?? []).map((p) => resolvePlace(p))
  checkPlaces(places)
  return {
    ...(text(input.subtitle, 300) ? { subtitle: text(input.subtitle, 300) } : {}),
    layer: input.layer ?? 'temperature',
    units: input.units ?? 'metric',
    ...(area ? { area } : {}),
    places,
  }
}
