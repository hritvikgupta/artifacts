/**
 * Maps: places on a map — stays, restaurants, venues, shops, things to do — with a card for each.
 * A map's places live in its item's data; every change replaces them and tells the open tabs.
 * The fields are Tend's places page's, each as the agent's search result gave it.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { type Item, setItemData } from '../spaces.ts'

export type Place = {
  id: string
  title: string
  area?: string
  /** What it costs, as shown on its pin and card: "$150". */
  price?: string
  /** What the price is for: "per night", "for two". */
  price_note?: string
  rating?: number
  reviews?: number
  /** A short line: "Bakery · 740 South St". */
  meta?: string
  description?: string
  /** A picture of it: an http(s) address. */
  image?: string
  url?: string
  link_label?: string
  /** Where it is, from its result; a place without both has no pin. */
  lat?: number
  lng?: number
  /** The one the agent recommends, with `why`. */
  pick?: boolean
  why?: string
}

export type MapData = { subtitle?: string; places: Place[] }

export const MAX_PLACES = 60

const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
const num = (v: unknown, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined)
const web = (v: unknown) => {
  const s = str(v, 2000)
  return s && /^https?:\/\//i.test(s) ? s : undefined
}

/** One place as given, cleaned: unknown fields dropped, a title required, coordinates only as a pair. */
export function cleanPlace(raw: Record<string, unknown>, id = typeof raw.id === 'string' && raw.id ? raw.id : `pl_${nanoid(8)}`): Place {
  const title = str(raw.title, 200)
  if (!title) throw new HTTPException(400, { message: 'Every place needs a title.' })
  const lat = num(raw.lat, -90, 90)
  const lng = num(raw.lng, -180, 180)
  const pick = raw.pick === true
  const place: Place = {
    id,
    title,
    area: str(raw.area, 120),
    price: str(raw.price, 40),
    price_note: str(raw.price_note, 60),
    rating: num(raw.rating, 0, 5),
    reviews: num(raw.reviews, 0, 1e9),
    meta: str(raw.meta, 200),
    description: str(raw.description, 1000),
    image: web(raw.image),
    url: web(raw.url),
    link_label: str(raw.link_label, 40),
    ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
    pick: pick || undefined,
    why: pick ? str(raw.why, 400) : undefined,
  }
  return Object.fromEntries(Object.entries(place).filter(([, v]) => v !== undefined)) as Place
}

export function cleanPlaces(list: Array<Record<string, unknown>>): Place[] {
  if (list.length > MAX_PLACES) throw new HTTPException(400, { message: `A map holds up to ${MAX_PLACES} places.` })
  const places = list.map((p) => cleanPlace(p))
  const ids = new Set<string>()
  for (const p of places) {
    if (ids.has(p.id)) throw new HTTPException(400, { message: `Two places have the id ${p.id}.` })
    ids.add(p.id)
  }
  return places
}

export function mapData(item: Item): MapData {
  const d = item.data as Partial<MapData>
  return { subtitle: typeof d.subtitle === 'string' ? d.subtitle : undefined, places: Array.isArray(d.places) ? d.places : [] }
}

/** Saves a map's places (and subtitle); the open tabs show the change at once. */
export function saveMap(item: Item, data: MapData) {
  if (data.places.length > MAX_PLACES) throw new HTTPException(400, { message: `A map holds up to ${MAX_PLACES} places.` })
  setItemData(item.id, { ...(data.subtitle ? { subtitle: data.subtitle.slice(0, 300) } : {}), places: data.places })
}

/** The place a comment or an edit points at: its id, or its number in the map's order (1 = first). */
export function findPlace(data: MapData, ref: string | number): Place {
  const place = typeof ref === 'number' ? data.places[ref - 1] : data.places.find((p) => p.id === ref)
  if (!place) throw new HTTPException(400, { message: `No place ${ref} on this map. read_map lists them with their ids.` })
  return place
}
