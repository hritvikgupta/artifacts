/**
 * The whole world's weather for the maps' heat maps, from ECMWF's open forecasts (CC BY 4.0): temperature,
 * rain, wind, pressure and cloud every 6 hours for 10 days on a 0.25° grid, from the latest 00 or 12 UTC run.
 *
 * ECMWF packs its fields with CCSDS compression, which only its own ecCodes reads: its grib_set tool repacks
 * each field as plain floats, which are read here. Each field is kept as whole numbers of a small unit, each
 * row as its difference from the row above, gzipped (data/weather/<run>/<field>-<step>.bin.gz); the page
 * gets them as they are and draws the maps itself.
 */
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import zlib from 'node:zlib'
import { DATA_DIR } from '../db.ts'

const run$ = promisify(execFile)
const gzip = promisify(zlib.gzip)
const BASE = 'https://data.ecmwf.int/forecasts'
const DIR = path.join(DATA_DIR, 'weather')

export const STEPS = Array.from({ length: 41 }, (_, i) => i * 6)
export const WIDTH = 1440
export const HEIGHT = 721

/** What the page draws, each from one ECMWF field, kept in units of `scale`. */
export const FIELDS = {
  temperature: { param: '2t', unit: '°C', scale: 0.1, convert: (k: number) => k - 273.15 },
  /** The rain in the 6 hours up to the time (ECMWF gives it added up from the run's start). */
  rain: { param: 'tp', unit: 'mm', scale: 0.1, convert: (m: number) => m * 1000 },
  wind_u: { param: '10u', unit: 'm/s', scale: 0.1, convert: (v: number) => v },
  wind_v: { param: '10v', unit: 'm/s', scale: 0.1, convert: (v: number) => v },
  pressure: { param: 'msl', unit: 'hPa', scale: 0.1, convert: (pa: number) => pa / 100 },
  clouds: { param: 'tcc', unit: '%', scale: 1, convert: (f: number) => f * 100 },
} as const
export type Field = keyof typeof FIELDS
export const FIELD_NAMES = Object.keys(FIELDS) as Field[]

export type GridsMeta = {
  /** The run, as YYYYMMDDHH (UTC). */
  run: string
  /** When the run started, and the hours after it that have grids. */
  start: string
  steps: number[]
  width: number
  height: number
  /** Row 0 is 90° north, column 0 is 180° west; one cell is 0.25°. */
  north: number
  west: number
  cell: number
  fields: Record<Field, { unit: string; scale: number }>
}

let current: GridsMeta | null = null
const progress: { run: string | null; done: number; error: string | null; tools: boolean | null } = { run: null, done: 0, error: null, tools: null }

const runId = (d: Date) => d.toISOString().slice(0, 13).replace(/[-T]/g, '')
const runUrl = (run: string, step: number, ext: 'index' | 'grib2') => {
  const ymd = run.slice(0, 8), hh = run.slice(8)
  return `${BASE}/${ymd}/${hh}z/ifs/0p25/oper/${ymd}${hh}0000-${step}h-oper-fc.${ext}`
}
export const framePath = (run: string, field: Field, step: number) => path.join(DIR, run, `${field}-${step}.bin.gz`)

/** The grids people's maps use now, or null while the first are being fetched. */
export function gridsNow(): { meta: GridsMeta | null; fetching: { run: string; done: number; of: number } | null; error: string | null } {
  return { meta: current, fetching: progress.run ? { run: progress.run, done: progress.done, of: STEPS.length } : null, error: progress.error }
}

// ---- ecCodes ----

/** An ecCodes tool, wherever it is installed (apt puts it in /usr/bin, Homebrew in /opt/homebrew/bin). */
function tool(name: string): string | null {
  for (const dir of [...(process.env.PATH ?? '').split(':'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']) {
    const file = path.join(dir, name)
    if (dir && fs.existsSync(file)) return file
  }
  return null
}

type Message = { param: string; values: Float32Array }
/** Every field in a GRIB2 file, as floats in ECMWF's order: rows from the north, columns east from 180°. */
async function decode(file: string): Promise<Message[]> {
  const set = tool('grib_set'), get = tool('grib_get')
  if (!set || !get) throw new Error('ecCodes is not installed (grib_set, grib_get).')
  const keys = ['shortName', 'Ni', 'Nj', 'latitudeOfFirstGridPointInDegrees', 'longitudeOfFirstGridPointInDegrees', 'iScansNegatively', 'jScansPositively', 'bitmapPresent']
  const { stdout } = await run$(get, ['-p', keys.join(','), file])
  const heads = stdout.trim().split('\n').map((l) => l.trim().split(/\s+/))
  for (const h of heads) {
    const [, ni, nj, lat, lng, iNeg, jPos, bitmap] = h
    if (Number(ni) !== WIDTH || Number(nj) !== HEIGHT || Number(lat) !== 90 || (Number(lng) !== 180 && Number(lng) !== -180) || iNeg !== '0' || jPos !== '0' || bitmap !== '0')
      throw new Error(`ECMWF's ${h[0]} grid is not the 0.25° world grid it used to be: ${h.join(' ')}`)
  }
  const plain = `${file}.ieee`
  await run$(set, ['-r', '-s', 'packingType=grid_ieee,precision=1', file, plain])
  const b = fs.readFileSync(plain)
  fs.rmSync(plain, { force: true })
  const out: Message[] = []
  for (let at = 0; at < b.length; ) {
    if (b.toString('latin1', at, at + 4) !== 'GRIB' || b[at + 7] !== 2) throw new Error('Not a GRIB2 message.')
    const end = at + Number(b.readBigUInt64BE(at + 8))
    let values: Float32Array | null = null
    for (let s = at + 16; s < end - 4; ) {
      const len = b.readUInt32BE(s)
      if (b[s + 4] === 7) {
        values = new Float32Array((len - 5) / 4)
        for (let i = 0; i < values.length; i++) values[i] = b.readFloatBE(s + 5 + i * 4)
      }
      s += len
    }
    if (!values || values.length !== WIDTH * HEIGHT) throw new Error('A field without its values.')
    out.push({ param: heads[out.length]![0], values })
    at = end
  }
  return out
}

// ---- storing ----

/** Whole numbers of `scale`, each row less the row above (so the gzip finds the smooth fields' repeats). */
function encode(values: ArrayLike<number>, scale: number): Promise<Buffer> {
  const whole = new Int16Array(values.length)
  for (let i = 0; i < values.length; i++) whole[i] = Math.max(-32767, Math.min(32767, Math.round(values[i] / scale)))
  const rows = new Int16Array(whole.length)
  for (let i = 0; i < whole.length; i++) rows[i] = i < WIDTH ? whole[i] : whole[i] - whole[i - WIDTH]
  return gzip(Buffer.from(rows.buffer), { level: 9 })
}

async function fetchOk(url: string, init?: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(60_000) })
      if (res.ok) return res
      if (res.status === 404 || attempt === 3) throw new Error(`${url}: ${res.status}`)
    } catch (err) {
      if (attempt === 3 || String(err).includes(': 404')) throw err
    }
    await new Promise((r) => setTimeout(r, 2000 * attempt))
  }
}

/** One time's six fields from ECMWF, by the byte ranges its index gives (a step's whole file is ~150 MB). */
async function download(run: string, step: number, params: string[]): Promise<Buffer> {
  const index = (await (await fetchOk(runUrl(run, step, 'index'))).text()).trim().split('\n').map((l) => JSON.parse(l) as { param: string; levtype: string; _offset: number; _length: number })
  const parts = await Promise.all(
    params.map(async (param) => {
      const at = index.find((e) => e.param === param && e.levtype === 'sfc')
      if (!at) throw new Error(`ECMWF's ${run} +${step}h has no ${param}.`)
      const res = await fetchOk(runUrl(run, step, 'grib2'), { headers: { Range: `bytes=${at._offset}-${at._offset + at._length - 1}` } })
      const bytes = Buffer.from(await res.arrayBuffer())
      if (bytes.length !== at._length) throw new Error(`ECMWF sent ${bytes.length} bytes of ${param}, not ${at._length}.`)
      return bytes
    }),
  )
  return Buffer.concat(parts)
}

/** Fetches and stores a whole run, time by time; a run half done goes on where it stopped. */
async function store(run: string) {
  const dir = path.join(DIR, run)
  fs.mkdirSync(dir, { recursive: true })
  // A server stopped mid-run leaves its time's file behind.
  for (const f of fs.readdirSync(dir)) if (/^step-\d+\.grib2(\.ieee)?$/.test(f)) fs.rmSync(path.join(dir, f), { force: true })
  const tmp = path.join(dir, `step-${process.pid}.grib2`)
  const params = FIELD_NAMES.map((f) => FIELDS[f].param)
  let rainBefore: Float32Array | null = null
  progress.run = run
  progress.done = 0
  const totalRain = async (step: number) => {
    fs.writeFileSync(tmp, await download(run, step, ['tp']))
    return Float32Array.from((await decode(tmp))[0].values, (m) => FIELDS.rain.convert(m))
  }
  const has = (step: number) => FIELD_NAMES.every((f) => fs.existsSync(framePath(run, f, step)))
  for (const step of STEPS) {
    const next = STEPS[STEPS.indexOf(step) + 1]
    if (has(step)) {
      // The rain up to the next time is the total then less the total now: a stored time gives its total
      // only when the next time still has to be fetched.
      rainBefore = next !== undefined && !has(next) ? await totalRain(step) : null
      progress.done++
      continue
    }
    if (!rainBefore && step > 0) rainBefore = await totalRain(step - 6)
    fs.writeFileSync(tmp, await download(run, step, params))
    const messages = await decode(tmp)
    for (const field of FIELD_NAMES) {
      const { param, scale, convert } = FIELDS[field]
      const m = messages.find((x) => x.param === param)
      if (!m) throw new Error(`ECMWF's ${run} +${step}h has no ${param}.`)
      let values = Float32Array.from(m.values, convert)
      if (field === 'rain') {
        const total = values
        values = rainBefore ? total.map((v, i) => Math.max(0, v - rainBefore![i])) : new Float32Array(total.length)
        rainBefore = total
      }
      fs.writeFileSync(framePath(run, field, step), await encode(values, scale))
    }
    progress.done++
  }
  fs.rmSync(tmp, { force: true })
  const meta: GridsMeta = {
    run,
    start: `${run.slice(0, 4)}-${run.slice(4, 6)}-${run.slice(6, 8)}T${run.slice(8)}:00:00Z`,
    steps: STEPS,
    width: WIDTH,
    height: HEIGHT,
    north: 90,
    west: -180,
    cell: 0.25,
    fields: Object.fromEntries(FIELD_NAMES.map((f) => [f, { unit: FIELDS[f].unit, scale: FIELDS[f].scale }])) as GridsMeta['fields'],
  }
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta))
  return meta
}

/** The newest run whose 10 days are all published: 00 and 12 UTC runs reach 240 hours, 06 and 18 only 90. */
async function latestRun(): Promise<string | null> {
  const now = Date.now()
  for (let back = 0; back < 6; back++) {
    const d = new Date(now - back * 12 * 3600_000)
    d.setUTCHours(d.getUTCHours() < 12 ? 0 : 12, 0, 0, 0)
    const run = runId(d)
    const res = await fetch(runUrl(run, STEPS.at(-1)!, 'index'), { signal: AbortSignal.timeout(30_000) }).catch(() => null)
    if (res?.ok) return run
  }
  return null
}

function stored(): GridsMeta | null {
  if (!fs.existsSync(DIR)) return null
  const runs = fs.readdirSync(DIR).filter((d) => /^\d{10}$/.test(d) && fs.existsSync(path.join(DIR, d, 'meta.json'))).sort()
  return runs.length ? (JSON.parse(fs.readFileSync(path.join(DIR, runs.at(-1)!, 'meta.json'), 'utf8')) as GridsMeta) : null
}

let busy = false
/** Fetches ECMWF's newest run when there is one newer than the maps', then deletes the older ones. */
export async function refreshGrids() {
  if (busy) return
  busy = true
  try {
    current ??= stored()
    if (progress.tools === null) progress.tools = !!tool('grib_set')
    if (!progress.tools) throw new Error('ecCodes is not installed (grib_set): the heat maps are off.')
    const run = await latestRun()
    if (!run || run === current?.run) return
    current = await store(run)
    for (const d of fs.readdirSync(DIR)) if (d !== run) fs.rmSync(path.join(DIR, d), { recursive: true, force: true })
    progress.error = null
    console.log(`weather: ECMWF ${run} stored`)
  } catch (err) {
    progress.error = (err as Error).message
    console.error(`weather: ${progress.error}`)
  } finally {
    progress.run = null
    busy = false
  }
}

/** Checks for a new run now and every half hour. */
export function startGrids() {
  current = stored()
  setTimeout(() => void refreshGrids(), 5_000)
  setInterval(() => void refreshGrids(), 30 * 60_000).unref()
}
