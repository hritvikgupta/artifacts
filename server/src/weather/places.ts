/**
 * The places a weather map can show, found by name: every city of more than 5,000 people (GeoNames, CC BY 4.0)
 * and every state, province and country (Natural Earth, public domain), from vendor/places (built by
 * scripts/build-places.ts). Loaded the first time someone searches.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

export type PlaceKind = 'city' | 'state' | 'country'
export type KnownPlace = {
  id: string
  kind: PlaceKind
  name: string
  /** A city's state or province. */
  region: string
  /** ISO 3166 two-letter code. */
  country: string
  lat: number
  lng: number
  population: number
  /** IANA time zone: a city's own, a state's or country's at its middle. */
  tz: string
  elevation: number | null
  /** What frames a state or country: [west, south, east, north]; east is past 180 when it crosses that line. */
  bounds?: [number, number, number, number]
  also: string[]
}

const FILE = path.resolve(import.meta.dirname, '../../vendor/places/places.tsv.gz')

let loaded: { list: KnownPlace[]; byId: Map<string, KnownPlace>; countryNames: Map<string, string> } | null = null
function data() {
  if (loaded) return loaded
  const list: KnownPlace[] = []
  for (const line of zlib.gunzipSync(fs.readFileSync(FILE)).toString('utf8').split('\n')) {
    const c = line.split('\t')
    if (c.length < 12) continue
    const bounds = c[10] ? (c[10].split(',').map(Number) as KnownPlace['bounds']) : undefined
    list.push({ kind: c[0] as PlaceKind, id: c[1], name: c[2], region: c[3], country: c[4], lat: Number(c[5]), lng: Number(c[6]), population: Number(c[7]) || 0, tz: c[8], elevation: c[9] ? Number(c[9]) : null, bounds, also: c[11] ? c[11].split('|') : [] })
  }
  const countryNames = new Map(list.filter((p) => p.kind === 'country').map((p) => [p.country, p.name]))
  loaded = { list, byId: new Map(list.map((p) => [p.id, p])), countryNames }
  return loaded
}

export const countryName = (code: string) => data().countryNames.get(code) ?? code

/** Lowercase, without accents, so "Zürich" is found by "zurich". */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

/** "Paris, Texas", "Kerala", "Portland OR"? Searches by name; anything after a comma narrows it to a state or country. */
export function searchPlaces(query: string, limit = 8): KnownPlace[] {
  const [head, ...rest] = query.split(',').map(fold).filter(Boolean)
  if (!head) return []
  const within = rest.join(' ')
  const { list, countryNames } = data()
  const scored: Array<{ p: KnownPlace; score: number }> = []
  for (const p of list) {
    const names = [p.name, ...p.also].map(fold)
    const exact = names.includes(head)
    if (!exact && !names.some((n) => n.startsWith(head))) continue
    if (within) {
      const where = [p.region, p.country, countryNames.get(p.country) ?? ''].map(fold)
      if (!where.some((w) => w && (w === within || w.startsWith(within)))) continue
    }
    // Exact names first; then countries, then cities of more than 100,000 people before states of the same
    // name ("Paris" the city, not the département), then smaller cities.
    const weight = p.kind === 'country' ? 1e10 : p.kind === 'state' ? 1e5 : p.population
    scored.push({ p, score: (exact ? 1e12 : 0) + weight })
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.p)
}

export const knownPlace = (id: string) => data().byId.get(id) ?? null

/** The nearest city to a point, for the time zone and country of a spot someone picked on the map. */
export function nearestCity(lat: number, lng: number): KnownPlace | null {
  let best: KnownPlace | null = null
  let d = Infinity
  const k = Math.cos((lat * Math.PI) / 180)
  for (const p of data().list) {
    if (p.kind !== 'city') continue
    const dy = p.lat - lat
    let dx = Math.abs(p.lng - lng)
    if (dx > 180) dx = 360 - dx
    const e = dy * dy + dx * k * (dx * k)
    if (e < d) {
      d = e
      best = p
    }
  }
  return best
}

/** A place as people read it: "Paris, Île-de-France, France", "Texas, United States", "Japan". */
export function placeLabel(p: Pick<KnownPlace, 'kind' | 'name' | 'region' | 'country'>): string {
  if (p.kind === 'country') return p.name
  return [p.name, p.region, countryName(p.country)].filter(Boolean).join(', ')
}
