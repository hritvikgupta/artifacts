/**
 * The heat maps' data: ECMWF's world grids as the server keeps them (whole numbers of a small unit, each row
 * less the row above), read back, sampled at a point, and drawn — the colours as a Web Mercator picture the
 * map stretches over the world, the isobars as lines with their highs and lows, the wind as arrows.
 */
import { contours } from 'd3-contour'
import { api } from '@/lib/api'
import { colorAt, type Layer, SCALES } from './weather'

export type Field = 'temperature' | 'rain' | 'wind_u' | 'wind_v' | 'pressure' | 'clouds'
export type GridsMeta = {
  run: string
  start: string
  steps: number[]
  width: number
  height: number
  north: number
  west: number
  cell: number
  fields: Record<Field, { unit: string; scale: number }>
}
export type GridsState = { meta: GridsMeta | null; fetching: { run: string; done: number; of: number } | null; error: string | null }

/** The fields a heat map is drawn from. */
export const FIELDS_OF: Record<Layer, Field[]> = { temperature: ['temperature'], rain: ['rain'], wind: ['wind_u', 'wind_v'], clouds: ['clouds'], pressure: ['pressure'], none: [] }

const loaded = new Map<string, Promise<Float32Array>>()
/** One field at one time, in its own units (°C, mm, m/s, hPa, %); kept for the page's life. */
export function loadField(meta: GridsMeta, field: Field, step: number): Promise<Float32Array> {
  const key = `${meta.run}/${field}/${step}`
  let got = loaded.get(key)
  if (!got) {
    got = api.getBinary(`/weather/grids/${meta.run}/${field}/${step}`).then((buf) => {
      const rows = new Int16Array(buf)
      const w = meta.width
      const whole = new Int16Array(rows.length)
      for (let i = 0; i < rows.length; i++) whole[i] = i < w ? rows[i] : whole[i - w] + rows[i]
      const scale = meta.fields[field].scale
      return Float32Array.from(whole, (v) => v * scale)
    })
    got.catch(() => loaded.delete(key))
    loaded.set(key, got)
  }
  return got
}

export type Frame = Partial<Record<Field, Float32Array>>
export async function loadFrame(meta: GridsMeta, layer: Layer, step: number): Promise<Frame> {
  const fields = layer === 'none' ? [] : FIELDS_OF[layer]
  const arrays = await Promise.all(fields.map((f) => loadField(meta, f, step)))
  return Object.fromEntries(fields.map((f, i) => [f, arrays[i]]))
}

/** A field's value at a point, between the four grid points around it. */
export function sample(meta: GridsMeta, values: Float32Array, lat: number, lng: number): number {
  const { width: w, height: h, cell } = meta
  const y = Math.min(h - 1, Math.max(0, (meta.north - lat) / cell))
  const x = ((((lng - meta.west) / cell) % w) + w) % w
  const y0 = Math.floor(y), x0 = Math.floor(x)
  const y1 = Math.min(h - 1, y0 + 1), x1 = (x0 + 1) % w
  const fy = y - y0, fx = x - x0
  const a = values[y0 * w + x0], b = values[y0 * w + x1], c = values[y1 * w + x0], d = values[y1 * w + x1]
  return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy
}

export const windSpeed = (u: number, v: number) => Math.hypot(u, v)
/** Where the wind comes from, in degrees clockwise from north. */
export const windFrom = (u: number, v: number) => ((Math.atan2(-u, -v) * 180) / Math.PI + 360) % 360

/** The picture spans Web Mercator's whole world: 85.0511° north to south. */
export const MERCATOR_LAT = 85.0511287798
export const PICTURE_CORNERS: [[number, number], [number, number], [number, number], [number, number]] = [
  [-180, MERCATOR_LAT],
  [180, MERCATOR_LAT],
  [180, -MERCATOR_LAT],
  [-180, -MERCATOR_LAT],
]

/**
 * A heat map as a picture in Web Mercator: each row of pixels is the latitude it is at on the map, each pixel
 * the grid's value there in the layer's colours (a table of 2,048 colours across its range, for speed).
 */
export function paint(meta: GridsMeta, layer: Exclude<Layer, 'none' | 'pressure'>, frame: Frame, canvas: HTMLCanvasElement) {
  const W = meta.width, H = meta.width
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const img = ctx.createImageData(W, H)
  const stops = SCALES[layer].stops
  const lo = stops[0][0], hi = stops.at(-1)![0]
  const N = 2048
  const table = new Uint8ClampedArray(N * 4)
  for (let i = 0; i < N; i++) table.set(colorAt(stops, lo + ((hi - lo) * i) / (N - 1)), i * 4)
  const values = layer === 'wind' ? frame.wind_u!.map((u, k) => Math.hypot(u, frame.wind_v![k])) : frame[layer]!
  const gw = meta.width, gh = meta.height
  for (let y = 0; y < H; y++) {
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / H))) * 180) / Math.PI
    const gy = (meta.north - lat) / meta.cell
    const y0 = Math.max(0, Math.min(gh - 1, Math.floor(gy)))
    const y1 = Math.min(gh - 1, y0 + 1)
    const fy = gy - y0
    for (let x = 0; x < W; x++) {
      // A pixel's middle is half a cell east of its grid column.
      const x1 = (x + 1) % gw
      const v = (values[y0 * gw + x] + values[y0 * gw + x1]) * 0.5 * (1 - fy) + (values[y1 * gw + x] + values[y1 * gw + x1]) * 0.5 * fy
      const t = Math.max(0, Math.min(N - 1, Math.round(((v - lo) / (hi - lo)) * (N - 1)))) * 4
      const o = (y * W + x) * 4
      img.data[o] = table[t]
      img.data[o + 1] = table[t + 1]
      img.data[o + 2] = table[t + 2]
      img.data[o + 3] = table[t + 3]
    }
  }
  ctx.putImageData(img, 0, 0)
}

type Line = GeoJSON.Feature<GeoJSON.LineString, { hpa: number; major: boolean }>
type Center = GeoJSON.Feature<GeoJSON.Point, { kind: 'H' | 'L'; hpa: number }>

/** A grid every `k` cells of the pressure grid, each point the mean of the `k` × `k` cells around it. */
function coarse(meta: GridsMeta, values: Float32Array, k: number) {
  const w = Math.floor(meta.width / k), h = Math.floor((meta.height - 1) / k) + 1
  const out = new Float64Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let sum = 0, n = 0
      for (let dy = 0; dy < k && y * k + dy < meta.height; dy++)
        for (let dx = 0; dx < k; dx++) {
          sum += values[(y * k + dy) * meta.width + ((x * k + dx) % meta.width)]
          n++
        }
      out[y * w + x] = sum / n
    }
  return { w, h, values: out, cell: meta.cell * k }
}

/** Each point the mean of itself and its four neighbours, `times` times: pressure over mountains is noisy. */
function smooth<G extends { w: number; h: number; values: Float64Array }>(g: G, times: number): G {
  let v = g.values
  for (let t = 0; t < times; t++) {
    const next = new Float64Array(v.length)
    for (let y = 0; y < g.h; y++)
      for (let x = 0; x < g.w; x++) {
        const at = (yy: number, xx: number) => v[Math.min(g.h - 1, Math.max(0, yy)) * g.w + ((xx + g.w) % g.w)]
        next[y * g.w + x] = (at(y, x) * 2 + at(y - 1, x) + at(y + 1, x) + at(y, x - 1) + at(y, x + 1)) / 6
      }
    v = next
  }
  return { ...g, values: v }
}

/**
 * Isobars every 4 hPa, from the pressure at 0.5° smoothed (as forecasters' charts are), as lines (a contour's
 * edges along the grid's border are left out); and the highs and lows: on a 1° grid, the points highest or
 * lowest for 7° around and at least 3 hPa above or below that ring's mean, so the flat tropics show none.
 */
export function isobars(meta: GridsMeta, pressure: Float32Array): { lines: GeoJSON.FeatureCollection<GeoJSON.LineString>; centers: GeoJSON.FeatureCollection<GeoJSON.Point> } {
  const half = smooth(coarse(meta, pressure, 2), 3)
  const { w, h, cell } = half
  const thresholds: number[] = []
  for (let p = 920; p <= 1068; p += 4) thresholds.push(p)
  const lines: Line[] = []
  for (const band of contours().size([w, h]).thresholds(thresholds)(Array.from(half.values))) {
    for (const polygon of band.coordinates)
      for (const ring of polygon) {
        let line: number[][] = []
        const flush = () => {
          if (line.length > 3) lines.push({ type: 'Feature', properties: { hpa: band.value, major: band.value % 20 === 0 }, geometry: { type: 'LineString', coordinates: line } })
          line = []
        }
        for (const [x, y] of ring) {
          if (x <= 0.5 || x >= w - 0.5 || y <= 0.5 || y >= h - 0.5) {
            flush()
            continue
          }
          line.push([meta.west + (x - 0.5) * cell, meta.north - (y - 0.5) * cell])
        }
        flush()
      }
  }
  const one = smooth(coarse(meta, pressure, 4), 2)
  const centers: Center[] = []
  const r = Math.round(7 / one.cell)
  for (let y = r; y < one.h - r; y++) {
    const lat = meta.north - y * one.cell
    if (Math.abs(lat) > 75) continue
    for (let x = 0; x < one.w; x++) {
      const v = one.values[y * one.w + x]
      let high = true, low = true, ring = 0, n = 0
      for (let dy = -r; dy <= r && (high || low); dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (!dx && !dy) continue
          const o = one.values[(y + dy) * one.w + ((x + dx + one.w) % one.w)]
          if (o >= v) high = false
          if (o <= v) low = false
          if (Math.abs(dy) === r || Math.abs(dx) === r) {
            ring += o
            n++
          }
        }
      const mean = ring / n
      const at = [meta.west + x * one.cell + one.cell / 2, lat - one.cell / 2]
      if (high && v - mean >= 3) centers.push({ type: 'Feature', properties: { kind: 'H', hpa: Math.round(v) }, geometry: { type: 'Point', coordinates: at } })
      if (low && mean - v >= 3) centers.push({ type: 'Feature', properties: { kind: 'L', hpa: Math.round(v) }, geometry: { type: 'Point', coordinates: at } })
    }
  }
  return { lines: { type: 'FeatureCollection', features: lines }, centers: { type: 'FeatureCollection', features: centers } }
}

/** Arrows where the wind blows, across what is in view: a point each `spacing` pixels, pointing downwind. */
export function windArrows(
  meta: GridsMeta,
  frame: Frame,
  unproject: (x: number, y: number) => { lng: number; lat: number },
  size: { width: number; height: number },
  spacing = 64,
): GeoJSON.FeatureCollection<GeoJSON.Point> {
  const features: Array<GeoJSON.Feature<GeoJSON.Point>> = []
  if (!frame.wind_u || !frame.wind_v) return { type: 'FeatureCollection', features }
  for (let y = spacing / 2; y < size.height; y += spacing)
    for (let x = spacing / 2; x < size.width; x += spacing) {
      const { lng, lat } = unproject(x, y)
      if (Math.abs(lat) > MERCATOR_LAT) continue
      const u = sample(meta, frame.wind_u, lat, lng), v = sample(meta, frame.wind_v, lat, lng)
      const speed = Math.hypot(u, v)
      features.push({ type: 'Feature', properties: { to: (windFrom(u, v) + 180) % 360, speed }, geometry: { type: 'Point', coordinates: [lng, lat] } })
    }
  return { type: 'FeatureCollection', features }
}
