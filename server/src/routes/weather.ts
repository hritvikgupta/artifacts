/**
 * Weather for the weather maps: finding places, a point's forecast, the heat maps' grids, and an editor's
 * changes to a map. The weather is the same for everyone, so a published map's page reads it here too.
 */
import fs from 'node:fs'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { requireActor } from '../auth.ts'
import { requireItem } from '../spaces.ts'
import { forecastAt } from '../weather/forecast.ts'
import { FIELD_NAMES, type Field, framePath, gridsNow, STEPS } from '../weather/grids.ts'
import { nearestCity, placeLabel, searchPlaces } from '../weather/places.ts'
import { changeWeather, LAYERS, UNITS } from '../weather/weather.ts'
import { body } from './util.ts'

export const weatherRoutes = new Hono()

weatherRoutes.get('/weather/places', (c) => {
  const q = (c.req.query('q') ?? '').slice(0, 100)
  return c.json(searchPlaces(q, 8).map((p) => ({ id: p.id, kind: p.kind, name: p.name, label: placeLabel(p), lat: p.lat, lng: p.lng, ...(p.bounds ? { bounds: p.bounds } : {}) })))
})

const validZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** A point's forecast; a spot without a time zone gets the nearest city's, and says which city that is. */
weatherRoutes.get('/weather/forecast', async (c) => {
  const lat = Number(c.req.query('lat')), lng = Number(c.req.query('lng'))
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new HTTPException(400, { message: 'Give lat and lng.' })
  const alt = c.req.query('alt') ? Number(c.req.query('alt')) : null
  let tz = c.req.query('tz') ?? ''
  const near = validZone(tz) ? null : nearestCity(lat, lng)
  if (near) tz = near.tz
  const forecast = await forecastAt(lat, lng, alt !== null && Number.isFinite(alt) ? alt : null, tz || 'UTC')
  c.header('Cache-Control', 'public, max-age=300')
  return c.json({ ...forecast, ...(near ? { near: { name: near.name, label: placeLabel(near) } } : {}) })
})

weatherRoutes.get('/weather/grids', (c) => c.json(gridsNow()))

/** One heat map field at one time, as stored (gzipped); a run's files never change, so browsers keep them. */
weatherRoutes.get('/weather/grids/:run/:field/:step', (c) => {
  const { run, field } = c.req.param()
  const step = Number(c.req.param('step'))
  if (!/^\d{10}$/.test(run) || !FIELD_NAMES.includes(field as Field) || !STEPS.includes(step)) throw new HTTPException(404, { message: 'No such grid.' })
  const file = framePath(run, field as Field, step)
  if (!fs.existsSync(file)) throw new HTTPException(404, { message: 'That run is no longer kept.' })
  return c.body(fs.readFileSync(file), 200, { 'Content-Type': 'application/octet-stream', 'Content-Encoding': 'gzip', 'Cache-Control': 'public, max-age=31536000, immutable' })
})

const placeInput = z.object({ find: z.string().max(200).optional(), place: z.string().max(40).optional(), lat: z.number().optional(), lng: z.number().optional(), name: z.string().max(80).optional(), note: z.string().max(300).optional() })

/** An editor's change in the page: places added (found by name or picked on the map), renamed, removed or reordered; the heat map, units or area. */
weatherRoutes.patch('/items/:id/weather', async (c) => {
  const b = await body(
    c,
    z.object({
      subtitle: z.string().max(300).optional(),
      layer: z.enum(LAYERS).optional(),
      units: z.enum(UNITS).optional(),
      area: z.union([z.literal('world'), z.object({ find: z.string().max(200).optional(), place: z.string().max(40).optional(), bounds: z.array(z.number()).optional(), name: z.string().max(80).optional() })]).nullable().optional(),
      add: z.array(placeInput).max(60).optional(),
      change: z.array(z.object({ id: z.string(), name: z.string().max(80).optional(), note: z.string().max(300).optional() })).optional(),
      remove: z.array(z.string()).optional(),
      order: z.array(z.string()).optional(),
    }),
  )
  const { item } = requireItem(c.req.param('id'), requireActor(c), 'edit')
  if (item.type !== 'weather') throw new HTTPException(400, { message: 'Not a weather map.' })
  return c.json(changeWeather(item, b))
})
