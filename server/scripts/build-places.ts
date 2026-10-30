/**
 * Builds vendor/places/places.tsv.gz, the places weather maps find by name: every city of more than 5,000
 * people from GeoNames (CC BY 4.0), and every state, province and country from Natural Earth (public domain).
 * Districts of cities (GeoNames' PPLX) are left out. Run again to refresh it: `npx tsx scripts/build-places.ts`.
 *
 * One place a line, tab-separated: kind (city, state, country), id, name, region, country code, lat, lng,
 * population, time zone, elevation in meters, the bounds that frame it (w,s,e,n; states and countries) and
 * other names it is searched by (|-separated).
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

const GEONAMES = 'https://download.geonames.org/export/dump'
const NATURAL_EARTH = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson'
const OUT = path.join(import.meta.dirname, '..', 'vendor', 'places', 'places.tsv.gz')

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'places-'))
async function download(url: string): Promise<string> {
  const file = path.join(tmp, path.basename(url))
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()))
  return file
}

type Row = { kind: 'city' | 'state' | 'country'; id: string; name: string; region: string; country: string; lat: number; lng: number; population: number; tz: string; elevation: number | null; bounds?: number[]; also: string[] }

// GeoNames: cities, the English names of their states, and countries' names.
const cityFile = await download(`${GEONAMES}/cities5000.zip`)
const cityText = execFileSync('unzip', ['-p', cityFile, 'cities5000.txt'], { maxBuffer: 1 << 30 }).toString('utf8')
const admin1 = new Map<string, string>()
for (const line of fs.readFileSync(await download(`${GEONAMES}/admin1CodesASCII.txt`), 'utf8').split('\n')) {
  const [code, name] = line.split('\t')
  if (code && name) admin1.set(code, name)
}
const countries = new Map<string, { name: string; iso3: string; population: number }>()
for (const line of fs.readFileSync(await download(`${GEONAMES}/countryInfo.txt`), 'utf8').split('\n')) {
  if (!line || line.startsWith('#')) continue
  const c = line.split('\t')
  countries.set(c[0], { name: c[4], iso3: c[1], population: Number(c[7]) || 0 })
}

const rows: Row[] = []
for (const line of cityText.split('\n')) {
  if (!line) continue
  const c = line.split('\t')
  // Sections of a city (PPLX: "Zürich (Kreis 11)") are parts of a city, not cities.
  if (c[7] === 'PPLX') continue
  const elevation = c[15] ? Number(c[15]) : Number(c[16]) > -1000 ? Number(c[16]) : null
  rows.push({
    kind: 'city',
    id: `gn${c[0]}`,
    name: c[1],
    region: admin1.get(`${c[8]}.${c[10]}`) ?? '',
    country: c[8],
    lat: Number(c[4]),
    lng: Number(c[5]),
    population: Number(c[14]) || 0,
    tz: c[17],
    elevation,
    also: c[2] && c[2] !== c[1] ? [c[2]] : [],
  })
}
const cities = rows.slice()

/** The time zone at a point: the nearest city's. */
function zoneAt(lat: number, lng: number): string {
  let best = '', d = Infinity
  for (const c of cities) {
    const dy = c.lat - lat, dx = (c.lng - lng) * Math.cos((lat * Math.PI) / 180)
    const e = dx * dx + dy * dy
    if (e < d) {
      d = e
      best = c.tz
    }
  }
  return best
}

type Ring = number[][]
const polygonsOf = (g: { type: string; coordinates: unknown }): Ring[][] => (g.type === 'Polygon' ? [g.coordinates as Ring[]] : g.type === 'MultiPolygon' ? (g.coordinates as Ring[][]) : [])
/** An outer ring's area on the ground, in square degrees at the equator (enough to compare parts of a shape). */
function area(ring: Ring): number {
  let a = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] - ring[i][0]) * (ring[j][1] + ring[i][1])
  const lat = ring.reduce((s, p) => s + p[1], 0) / ring.length
  return Math.abs(a / 2) * Math.cos((lat * Math.PI) / 180)
}
/** What frames a shape: the parts at least a quarter the size of its largest (so far islands and overseas
 *  regions do not stretch it), across the 180th meridian when it crosses it (east is then past 180). */
function boundsOf(geometry: { type: string; coordinates: unknown }): number[] | undefined {
  const parts = polygonsOf(geometry).map((p) => ({ ring: p[0], area: area(p[0]) }))
  if (!parts.length) return undefined
  const largest = Math.max(...parts.map((p) => p.area))
  const points = parts.filter((p) => p.area >= largest / 4).flatMap((p) => p.ring)
  const box = (shift: boolean) => {
    let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity
    for (const [x0, y] of points) {
      const x = shift && x0 < 0 ? x0 + 360 : x0
      w = Math.min(w, x), e = Math.max(e, x), s = Math.min(s, y), n = Math.max(n, y)
    }
    return [w, s, e, n]
  }
  const plain = box(false), shifted = box(true)
  const crosses = points.some((p) => p[0] < -150) && points.some((p) => p[0] > 150)
  const pick = crosses && shifted[2] - shifted[0] < plain[2] - plain[0] ? shifted : plain
  return pick.map((v) => Math.round(v * 100) / 100)
}

// Natural Earth: states and provinces, and countries.
const states = JSON.parse(fs.readFileSync(await download(`${NATURAL_EARTH}/ne_10m_admin_1_states_provinces.geojson`), 'utf8')) as { features: Array<{ properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } }> }
for (const f of states.features) {
  const p = f.properties
  const country = String(p.iso_a2 ?? '')
  const name = String(p.name_en || p.name || '')
  if (!name || !/^[A-Z]{2}$/.test(country) || typeof p.latitude !== 'number' || typeof p.longitude !== 'number') continue
  const also = [p.name_en, p.name, p.gn_name, ...String(p.name_alt ?? '').split('|')].map((v) => (typeof v === 'string' ? v.trim() : '')).filter((v) => v && v !== name)
  rows.push({
    kind: 'state',
    id: `ne${p.adm1_code}`,
    name,
    region: '',
    country,
    lat: p.latitude,
    lng: p.longitude,
    population: 0,
    tz: zoneAt(p.latitude, p.longitude),
    elevation: null,
    bounds: boundsOf(f.geometry),
    also: [...new Set(also)],
    type: String(p.type_en ?? ''),
    local: String(p.name ?? ''),
  } as Row)
}
// Two of one country's states with one name (Galway the county and the city; Washington the state and D.C.,
// which Natural Earth calls "Washington" in English) say which is which.
const stateNames = new Map<string, number>()
for (const r of rows) if (r.kind === 'state') stateNames.set(`${r.country}:${r.name}`, (stateNames.get(`${r.country}:${r.name}`) ?? 0) + 1)
for (const r of rows as Array<Row & { type?: string }>) {
  if (r.kind === 'state' && r.type && (stateNames.get(`${r.country}:${r.name}`) ?? 0) > 1) r.name = `${r.name} (${r.type})`
}
// Still shared (Natural Earth gives twenty of Latvia's municipalities the English name "Valmiera"): their own names.
const typed = new Map<string, number>()
for (const r of rows) if (r.kind === 'state') typed.set(`${r.country}:${r.name}`, (typed.get(`${r.country}:${r.name}`) ?? 0) + 1)
for (const r of rows as Array<Row & { local?: string }>) {
  if (r.kind === 'state' && r.local && (typed.get(`${r.country}:${r.name}`) ?? 0) > 1) r.name = r.local
}
const nations = JSON.parse(fs.readFileSync(await download(`${NATURAL_EARTH}/ne_50m_admin_0_countries.geojson`), 'utf8')) as typeof states
// Some codes have more than one shape (a country and an island territory of it): the largest is the country.
const sizeOf = (g: { type: string; coordinates: unknown }) => polygonsOf(g).reduce((sum, p) => sum + area(p[0]), 0)
const largestOf = new Map<string, (typeof nations.features)[number]>()
for (const f of nations.features) {
  const code = String(f.properties.ISO_A2_EH ?? '')
  const had = largestOf.get(code)
  if (!had || sizeOf(f.geometry) > sizeOf(had.geometry)) largestOf.set(code, f)
}
for (const f of largestOf.values()) {
  const p = f.properties
  const code = String(p.ISO_A2_EH ?? '')
  const info = countries.get(code)
  if (!/^[A-Z]{2}$/.test(code) || typeof p.LABEL_Y !== 'number' || typeof p.LABEL_X !== 'number') continue
  const name = info?.name ?? String(p.NAME)
  const also = [p.NAME, p.NAME_LONG, p.NAME_EN, info?.iso3, code].map((v) => (typeof v === 'string' ? v.trim() : '')).filter((v) => v && v !== name)
  rows.push({
    kind: 'country',
    id: `cc${code}`,
    name,
    region: '',
    country: code,
    lat: p.LABEL_Y,
    lng: p.LABEL_X,
    population: info?.population ?? 0,
    tz: zoneAt(p.LABEL_Y, p.LABEL_X),
    elevation: null,
    bounds: boundsOf(f.geometry),
    also: [...new Set(also)],
  })
}

const clean = (s: string) => s.replace(/[\t\n|]/g, ' ')
const tsv = rows
  .map((r) => [r.kind, r.id, clean(r.name), clean(r.region), r.country, r.lat.toFixed(4), r.lng.toFixed(4), r.population, r.tz, r.elevation ?? '', r.bounds?.join(',') ?? '', r.also.map(clean).join('|')].join('\t'))
  .join('\n')
fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, zlib.gzipSync(tsv, { level: 9 }))
fs.rmSync(tmp, { recursive: true, force: true })
const count = (k: Row['kind']) => rows.filter((r) => r.kind === k).length
console.log(`${OUT}: ${count('city')} cities, ${count('state')} states, ${count('country')} countries, ${(fs.statSync(OUT).size / 1e6).toFixed(1)} MB`)
