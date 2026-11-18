import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// MapLibre finds its worker next to its own file, which Vite's pre-bundling moves; Vite bundles it here instead.
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { ChevronDown, CloudSun, Crosshair, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { api, atLeast, type Item, type Role, type Thread } from '@/lib/api'
import { cn } from '@/lib/utils'
import { ForecastPanel } from './weather/ForecastPanel'
import { type Frame, type GridsState, isobars, loadFrame, paint, PICTURE_CORNERS, sample, windArrows, windFrom } from './weather/grids'
import { compass, type Forecast, forecastUrl, type FoundPlace, gradient, iconUrl, type Layer, LAYERS, type Moment, pressureText, rainText, SCALES, symbolName, tempText, type Units, type WeatherData, type WeatherPlace, windText } from './weather/weather'
import { ItemBar, useInItemRow, useItemAbout } from '@/components/space/ItemBar'

maplibregl.setWorkerUrl(mapWorkerUrl)

/** OpenFreeMap's light style: free, no key (the Map kind's too). */
const STYLE = 'https://tiles.openfreemap.org/styles/positron'
const FONT = ['Noto Sans Regular']
const BOLD = ['Noto Sans Bold']
/** How strongly each heat map covers the map under it (rain, wind and cloud fade in by value themselves). */
const OPACITY: Record<Layer, number> = { temperature: 0.72, rain: 0.9, wind: 0.75, clouds: 1, pressure: 0, none: 0 }

type Selected = { kind: 'place'; id: string } | { kind: 'spot'; lat: number; lng: number } | null
const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

/**
 * The forecast at the chosen time: the weather now at the first time (the heat map's "now" can be hours
 * behind the clock, MET Norway's forecast starts at this hour), later its moment nearest the time, within 6 hours.
 */
function momentAt(f: Forecast | undefined, time: number, now: boolean): Moment | null {
  if (!f) return null
  if (now) return f.now
  let best: Moment | null = null
  let off = Infinity
  for (const m of f.series) {
    const d = Math.abs(Date.parse(m.time) - time)
    if (d < off) {
      off = d
      best = m
    }
  }
  return off <= 6 * 3600_000 ? best : null
}

/** A day as YYYY-MM-DD where the viewer is. */
const dayKey = (t: number) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const hourLabel = (t: number) => new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).format(new Date(t))
const timeLabel = (t: number) => new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(t))

/** An arrow pointing up (north), drawn once as a mask the map colours and turns: the wind arrows. */
function arrowImage() {
  const s = 32
  const c = document.createElement('canvas')
  c.width = c.height = s
  const g = c.getContext('2d')!
  g.fillStyle = '#000'
  g.beginPath()
  g.moveTo(16, 2)
  g.lineTo(24, 14)
  g.lineTo(18.5, 14)
  g.lineTo(18.5, 30)
  g.lineTo(13.5, 30)
  g.lineTo(13.5, 14)
  g.lineTo(8, 14)
  g.closePath()
  g.fill()
  return g.getImageData(0, 0, s, s)
}

/**
 * A weather map, as on a news channel's weather: each place's pin shows the weather and temperature at the
 * chosen time, over a heat map of the world (temperature, rain, wind, clouds, or pressure as isobars with the
 * highs and lows) at that time. Under the map, a card for each of the next ten days, with its times to pick.
 * Clicking a pin opens its forecast; clicking anywhere else opens the forecast there; pointing at the map reads
 * the heat map's value. Editors add places by name or from the map, remove them, and set the heat map, units
 * and view the map opens on.
 */
export function WeatherView({ item, role, threads, activeThreadId, onFocusThread, onSelection, render, onReady, initial }: {
  item: Item
  role: Role
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (place: WeatherPlace | null) => void
  /** Drawn for a screenshot: nothing moves, and the page reports what it shows. */
  render?: boolean
  onReady?: () => void
  /** For a screenshot: the heat map, hours from now, and a place whose forecast is open. */
  initial?: { layer?: string; hours?: number; place?: string }
}) {
  const data = item.data as unknown as WeatherData
  const places = useMemo(() => data.places ?? [], [data.places])
  const canEdit = atLeast(role, 'edit') && !render
  const [layer, setLayer] = useState<Layer>(LAYERS.some((l) => l.id === initial?.layer) ? (initial!.layer as Layer) : (data.layer ?? 'temperature'))
  const [units, setUnits] = useState<Units>(data.units ?? 'metric')
  const [selected, setSelected] = useState<Selected>(initial?.place ? { kind: 'place', id: initial.place } : null)
  const [index, setIndex] = useState<number | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [drawn, setDrawn] = useState<{ layer: Layer; step: number } | null>(null)
  const [frameError, setFrameError] = useState<string | null>(null)
  const [hover, setHover] = useState<{ x: number; y: number; text: string } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const canvas = useMemo(() => document.createElement('canvas'), [])
  const frame = useRef<{ frame: Frame; layer: Layer } | null>(null)
  const markers = useRef(new Map<string, { marker: maplibregl.Marker; pin: HTMLButtonElement; icon: HTMLImageElement; temp: HTMLSpanElement }>())

  // ---- data ----

  const grids = useQuery({
    queryKey: ['weather-grids'],
    queryFn: () => api.get<GridsState>('/weather/grids'),
    refetchInterval: (q) => (q.state.data?.meta ? 30 * 60_000 : 15_000),
  })
  const meta = grids.data?.meta ?? null
  const start = meta ? Date.parse(meta.start) : 0
  const times = useMemo(() => (meta ? meta.steps.map((s) => start + s * 3600_000) : []), [meta, start])
  // The times run from now (the last one that has begun) to the run's last.
  const first = useMemo(() => {
    const now = Date.now()
    let i = 0
    while (i + 1 < times.length && times[i + 1] <= now) i++
    return i
  }, [times])
  useEffect(() => {
    if (!times.length) return
    setIndex((i) => (i === null || i < first || i >= times.length ? Math.min(times.length - 1, first + Math.round((initial?.hours ?? 0) / 6)) : i))
  }, [times, first, initial?.hours])
  const step = meta && index !== null ? meta.steps[index] : null
  const time = index !== null ? times[index] : Date.now()

  const forecasts = useQueries({
    queries: places.map((p) => ({
      queryKey: ['weather-forecast', p.lat, p.lng, p.altitude ?? null, p.tz],
      queryFn: () => api.get<Forecast>(forecastUrl(p)),
      staleTime: 10 * 60_000,
      retry: 1,
    })),
  })
  const forecastOf = (id: string) => forecasts[places.findIndex((p) => p.id === id)]
  const spot = selected?.kind === 'spot' ? selected : null
  const spotForecast = useQuery({
    queryKey: ['weather-forecast', spot?.lat, spot?.lng, null, ''],
    queryFn: () => api.get<Forecast>(forecastUrl(spot!)),
    enabled: !!spot,
    staleTime: 10 * 60_000,
  })

  const openThreads = useMemo(() => {
    const by = new Map<string, Thread[]>()
    for (const t of threads) if (!t.resolved && t.anchor.kind === 'place') by.set(t.anchor.id, [...(by.get(t.anchor.id) ?? []), t])
    return by
  }, [threads])

  const selectedPlace = selected?.kind === 'place' ? (places.find((p) => p.id === selected.id) ?? null) : null
  useEffect(() => {
    if (!render) onSelection(selectedPlace)
  }, [selectedPlace, onSelection, render])

  // ---- the map ----

  useEffect(() => {
    if (!box.current) return
    const m = new maplibregl.Map({
      container: box.current,
      style: STYLE,
      attributionControl: { compact: true, customAttribution: 'ECMWF · MET Norway · GeoNames' },
      dragRotate: false,
      touchPitch: false,
      renderWorldCopies: false,
      minZoom: 0.6,
      maxZoom: 11,
      fadeDuration: render ? 0 : 300,
      center: [10, 25],
      zoom: 1.2,
      canvasContextAttributes: { preserveDrawingBuffer: !!render },
    })
    m.touchZoomRotate.disableRotation()
    if (!render) m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    m.on('load', () => {
      // The heat map goes under the borders and names, so they stay readable on it.
      const before = m.getStyle().layers.find((l) => l.type === 'symbol' || l.id.startsWith('boundary'))?.id
      m.addSource('wx-heat', { type: 'image', coordinates: PICTURE_CORNERS } as maplibregl.ImageSourceSpecification)
      m.addLayer({ id: 'wx-heat', type: 'raster', source: 'wx-heat', paint: { 'raster-opacity': 0, 'raster-resampling': 'linear', 'raster-fade-duration': 0 } }, before)
      m.addSource('wx-isobars', { type: 'geojson', data: empty })
      m.addLayer({ id: 'wx-isobars', type: 'line', source: 'wx-isobars', paint: { 'line-color': '#1d4ed8', 'line-opacity': 0.8, 'line-width': ['case', ['get', 'major'], 2.2, 1.3] } }, before)
      m.addLayer({ id: 'wx-isobar-labels', type: 'symbol', source: 'wx-isobars', layout: { 'symbol-placement': 'line', 'symbol-spacing': 320, 'text-field': ['to-string', ['get', 'hpa']], 'text-font': FONT, 'text-size': 10 }, paint: { 'text-color': '#1e3a8a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 } })
      m.addSource('wx-centers', { type: 'geojson', data: empty })
      m.addLayer({
        id: 'wx-centers',
        type: 'symbol',
        source: 'wx-centers',
        layout: { 'text-field': ['format', ['get', 'kind'], { 'font-scale': 1.6, 'text-font': ['literal', BOLD] }, '\n', {}, ['to-string', ['get', 'hpa']], { 'font-scale': 0.75 }], 'text-font': BOLD, 'text-size': 14, 'text-allow-overlap': true, 'text-line-height': 1 },
        paint: { 'text-color': ['case', ['==', ['get', 'kind'], 'H'], '#1d4ed8', '#dc2626'], 'text-halo-color': '#ffffff', 'text-halo-width': 2 },
      })
      m.addImage('wx-arrow', arrowImage(), { sdf: true })
      m.addSource('wx-arrows', { type: 'geojson', data: empty })
      m.addLayer({
        id: 'wx-arrows',
        type: 'symbol',
        source: 'wx-arrows',
        layout: { 'icon-image': 'wx-arrow', 'icon-rotate': ['get', 'to'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': ['interpolate', ['linear'], ['get', 'speed'], 0, 0.35, 10, 0.6, 25, 0.9] },
        paint: { 'icon-color': '#0f172a', 'icon-opacity': 0.55 },
      })
      // What it frames: its area, else its places, else the world.
      const a = data.area?.bounds
      if (a) m.fitBounds([[a[0], a[1]], [a[2], a[3]]], { padding: 32, duration: 0 })
      else if (places.length) {
        const b = new maplibregl.LngLatBounds()
        for (const p of places) b.extend([p.lng, p.lat])
        m.fitBounds(b, { padding: 90, maxZoom: places.length === 1 ? 6 : 7, duration: 0 })
      }
      setMapReady(true)
    })
    map.current = m
    const pins = markers.current
    return () => {
      pins.clear()
      map.current = null
      m.remove()
    }
    // The map is made once; what it shows follows below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The heat map at the chosen time: painted from the grids, or isobars and the highs and lows.
  useEffect(() => {
    const m = map.current
    if (!m || !mapReady) return
    const show = (id: string, on: boolean) => m.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none')
    show('wx-heat', layer !== 'pressure' && layer !== 'none')
    for (const id of ['wx-isobars', 'wx-isobar-labels', 'wx-centers']) show(id, layer === 'pressure')
    show('wx-arrows', layer === 'wind')
    if (layer === 'none') {
      frame.current = null
      setDrawn({ layer, step: step ?? 0 })
      return
    }
    if (!meta || step === null) return
    let cancelled = false
    loadFrame(meta, layer, step)
      .then(async (f) => {
        if (cancelled) return
        frame.current = { frame: f, layer }
        if (layer === 'pressure') {
          const { lines, centers } = isobars(meta, f.pressure!)
          ;(m.getSource('wx-isobars') as maplibregl.GeoJSONSource).setData(lines)
          ;(m.getSource('wx-centers') as maplibregl.GeoJSONSource).setData(centers)
        } else {
          paint(meta, layer, f, canvas)
          const image = await createImageBitmap(canvas)
          if (cancelled) return
          ;(m.getSource('wx-heat') as maplibregl.ImageSource).updateImage({ image })
          m.setPaintProperty('wx-heat', 'raster-opacity', OPACITY[layer])
        }
        if (layer === 'wind') drawArrows()
        setFrameError(null)
        setDrawn({ layer, step })
        // The next time is fetched now, so it shows without a wait when picked.
        const next = meta.steps[meta.steps.indexOf(step) + 1]
        if (next !== undefined) void loadFrame(meta, layer, next).catch(() => {})
      })
      .catch((err: Error) => !cancelled && setFrameError(err.message))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, meta, layer, step])

  const drawArrows = useCallback(() => {
    const m = map.current
    const f = frame.current
    if (!m || !meta || !f || f.layer !== 'wind') return
    const c = m.getCanvas()
    ;(m.getSource('wx-arrows') as maplibregl.GeoJSONSource | undefined)?.setData(windArrows(meta, f.frame, (x, y) => m.unproject([x, y]), { width: c.clientWidth, height: c.clientHeight }))
  }, [meta])
  useEffect(() => {
    const m = map.current
    if (!m || !mapReady) return
    m.on('moveend', drawArrows)
    return () => {
      m.off('moveend', drawArrows)
    }
  }, [mapReady, drawArrows])

  // A pin for each place: its weather and temperature at the chosen time, its name under it.
  useEffect(() => {
    const m = map.current
    if (!m) return
    for (const { marker } of markers.current.values()) marker.remove()
    markers.current.clear()
    for (const p of places) {
      const el = document.createElement('div')
      el.dataset.place = p.id
      const pin = document.createElement('button')
      pin.type = 'button'
      pin.setAttribute('aria-label', `Forecast for ${p.name}`)
      const card = document.createElement('span')
      card.className = 'wx-card flex items-center gap-0.5 rounded-full py-0.5 pr-2.5 pl-1 shadow-[0_2px_8px_rgb(0_0_0/0.22)]'
      const icon = document.createElement('img')
      icon.className = 'size-7'
      icon.alt = ''
      icon.draggable = false
      const temp = document.createElement('span')
      temp.className = 'text-[15px] leading-none font-semibold tabular-nums'
      card.append(icon, temp)
      const name = document.createElement('span')
      name.className = 'mt-0.5 max-w-32 truncate rounded px-1 text-[11px] leading-tight font-semibold text-slate-900 [text-shadow:0_0_3px_#fff,0_0_3px_#fff,0_0_2px_#fff]'
      name.textContent = p.name
      pin.className = 'flex cursor-pointer flex-col items-center'
      pin.append(card, name)
      pin.addEventListener('click', (e) => {
        e.stopPropagation()
        setSelected({ kind: 'place', id: p.id })
      })
      el.append(pin)
      markers.current.set(p.id, { marker: new maplibregl.Marker({ element: el, anchor: 'top', offset: [0, -18] }).setLngLat([p.lng, p.lat]).addTo(m), pin, icon, temp })
    }
  }, [places, mapReady])

  useEffect(() => {
    places.forEach((p, i) => {
      const pin = markers.current.get(p.id)
      if (!pin) return
      const now = momentAt(forecasts[i]?.data, time, index === first)
      if (now?.symbol) {
        pin.icon.src = iconUrl(now.symbol)
        pin.icon.title = symbolName(now.symbol)
        pin.icon.hidden = false
      } else pin.icon.hidden = true
      pin.temp.textContent = forecasts[i]?.isError ? '?' : tempText(now?.temp ?? null, units)
      const on = selected?.kind === 'place' && selected.id === p.id
      const card = pin.pin.firstElementChild as HTMLElement
      card.className = cn(
        'wx-card flex items-center gap-0.5 rounded-full py-0.5 pr-2.5 pl-1 shadow-[0_2px_8px_rgb(0_0_0/0.22)] transition-colors',
        on ? 'bg-slate-900 text-white' : 'bg-white text-slate-900',
        !now?.symbol && 'pl-2.5',
        openThreads.has(p.id) && 'ring-2 ring-amber-400',
      )
      pin.marker.getElement().style.zIndex = on ? '3' : '1'
    })
    declutter()
  }, [places, forecasts, time, index, first, units, selected, openThreads]) // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Pins that would cover one shown before them hide, as a map's names do; the open place's pin always shows.
   * Boxes are taken 4 px in from each side: their corners are empty, and touching there covers nothing.
   */
  const declutter = useCallback(() => {
    const open = selected?.kind === 'place' ? selected.id : null
    const shown: DOMRect[] = []
    for (const p of [...places].sort((a, b) => Number(b.id === open) - Number(a.id === open))) {
      const pin = markers.current.get(p.id)
      if (!pin) continue
      const b = pin.pin.getBoundingClientRect()
      const r = new DOMRect(b.x + 4, b.y + 4, b.width - 8, b.height - 8)
      const covers = shown.some((o) => r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top)
      pin.marker.getElement().style.visibility = covers && p.id !== open ? 'hidden' : ''
      if (!covers || p.id === open) shown.push(r)
    }
  }, [places, selected])
  useEffect(() => {
    const m = map.current
    if (!m || !mapReady) return
    let frameId = 0
    const later = () => {
      cancelAnimationFrame(frameId)
      frameId = requestAnimationFrame(declutter)
    }
    m.on('move', later)
    later()
    return () => {
      cancelAnimationFrame(frameId)
      m.off('move', later)
    }
  }, [mapReady, declutter])

  // Clicking the map opens the forecast there; pointing at it reads the heat map's value.
  useEffect(() => {
    const m = map.current
    if (!m || !mapReady || render) return
    const click = (e: maplibregl.MapMouseEvent) => setSelected({ kind: 'spot', lat: Math.round(e.lngLat.lat * 1e4) / 1e4, lng: Math.round(e.lngLat.lng * 1e4) / 1e4 })
    const move = (e: maplibregl.MapMouseEvent) => {
      const f = frame.current
      if (!f || !meta || f.layer === 'none') return setHover(null)
      const { lat, lng } = e.lngLat
      if (Math.abs(lat) > 85) return setHover(null)
      const at = (k: keyof Frame) => sample(meta, f.frame[k]!, lat, lng)
      const text =
        f.layer === 'temperature' ? tempText(at('temperature'), units)
        : f.layer === 'rain' ? `${rainText(at('rain'), units)} in 6 h`
        : f.layer === 'wind' ? `${windText(Math.hypot(at('wind_u'), at('wind_v')), units)} from ${compass(windFrom(at('wind_u'), at('wind_v')))}`
        : f.layer === 'clouds' ? `${Math.round(at('clouds'))}% cloud`
        : pressureText(at('pressure'), units)
      setHover({ x: e.point.x, y: e.point.y, text })
    }
    const leave = () => setHover(null)
    m.on('click', click)
    m.on('mousemove', move)
    m.on('mouseout', leave)
    return () => {
      m.off('click', click)
      m.off('mousemove', move)
      m.off('mouseout', leave)
    }
  }, [mapReady, meta, units, render])

  // A place's comment opened in the panel: its forecast opens and the map goes to it.
  useEffect(() => {
    const a = threads.find((t) => t.id === activeThreadId)?.anchor
    if (a?.kind !== 'place') return
    const p = places.find((x) => x.id === a.id)
    if (!p) return
    setSelected({ kind: 'place', id: p.id })
    map.current?.easeTo({ center: [p.lng, p.lat], duration: 500 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThreadId])

  // A place removed (here or by someone else) closes its forecast.
  useEffect(() => {
    if (selected?.kind === 'place' && !places.some((p) => p.id === selected.id)) setSelected(null)
  }, [places, selected])

  // ---- editing ----

  const change = useCallback(
    async (body: Record<string, unknown>) => {
      try {
        await api.patch(`/items/${item.id}/weather`, body)
      } catch (err) {
        toast.error((err as Error).message)
      }
    },
    [item.id],
  )
  const chooseLayer = (l: Layer) => {
    setLayer(l)
    if (canEdit && l !== data.layer) void change({ layer: l })
  }
  const chooseUnits = (u: Units) => {
    setUnits(u)
    if (canEdit && u !== data.units) void change({ units: u })
  }
  const addFound = async (p: FoundPlace) => {
    await change({ add: [{ place: p.id }] })
    if (p.bounds) map.current?.fitBounds([[p.bounds[0], p.bounds[1]], [p.bounds[2], p.bounds[3]]], { padding: 40, duration: 600 })
    else map.current?.easeTo({ center: [p.lng, p.lat], zoom: Math.max(map.current.getZoom(), 5), duration: 600 })
  }
  const saveView = () => {
    const b = map.current?.getBounds()
    if (!b) return
    void change({ area: { bounds: [b.getWest(), Math.max(-85, b.getSouth()), b.getEast(), Math.min(85, b.getNorth())], name: 'This view' } }).then(() => toast.success('The map opens on this view now.'))
  }

  // ---- for screenshots ----

  const settled = forecasts.every((q) => !q.isLoading)
  const heatReady = layer === 'none' || drawn?.layer === layer || !!frameError || (grids.isSuccess && !meta)
  const readyOnce = useRef(false)
  useEffect(() => {
    if (!render || readyOnce.current || !mapReady || !settled || !heatReady || (initial?.place && selectedPlace && forecastOf(selectedPlace.id)?.isLoading)) return
    const m = map.current!
    const done = () => {
      if (readyOnce.current) return
      readyOnce.current = true
      ;(window as unknown as { __folioRender: unknown }).__folioRender = {
        places: places.length,
        without_forecast: places.filter((_, i) => forecasts[i]?.isError).map((p) => p.name),
        heat_map: layer === 'none' ? 'none' : meta ? (frameError ? `not drawn: ${frameError}` : { layer, time: new Date(time).toISOString(), ecmwf_run: meta.start }) : `not ready: ${grids.data?.fetching ? `ECMWF's run is being fetched (${grids.data.fetching.done} of ${grids.data.fetching.of})` : (grids.data?.error ?? 'no grids')}`,
        frames: data.area?.name ?? (places.length ? 'its places' : 'the world'),
        open: selectedPlace?.name ?? null,
      }
      onReady?.()
    }
    m.once('idle', done)
    m.triggerRepaint()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [render, mapReady, settled, heatReady, selectedPlace])

  // ---- the page ----

  const scale = layer === 'temperature' || layer === 'rain' || layer === 'wind' || layer === 'clouds' ? SCALES[layer] : null
  const ticks = scale?.ticks(units) ?? []
  const panelOpen = !!(selectedPlace || spot)
  // A card for each day the heat maps cover (where the viewer is), with its times, and the high and low
  // there of the open place, else the map's first.
  const focus = selectedPlace ?? places[0] ?? null
  const focusDays = focus ? forecastOf(focus.id)?.data?.days : undefined
  const dayCards = useMemo(() => {
    const out: Array<{ key: string; steps: number[] }> = []
    for (let i = first; i < times.length; i++) {
      const key = dayKey(times[i])
      const last = out.at(-1)
      if (last?.key === key) last.steps.push(i)
      else out.push({ key, steps: [i] })
    }
    return out
  }, [times, first])
  const today = dayKey(Date.now())
  const tomorrow = dayKey(Date.now() + 24 * 3600_000)

  // Under the space page's row: its controls go there, its description into the row's ⋯ menu.
  const inRow = useInItemRow(item.id)
  useItemAbout(item.id, data.subtitle)
  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <ItemBar itemId={item.id} className="flex shrink-0 flex-wrap items-center gap-2 border-b px-4 py-2.5">
        {!inRow && <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
          {data.subtitle ?? (places.length ? `${places.length} place${places.length === 1 ? '' : 's'}${data.area ? ` · ${data.area.name}` : ''}` : 'Click the map for the weather anywhere')}
        </p>}
        <div className="flex max-w-full overflow-x-auto rounded-lg bg-muted p-0.5 [scrollbar-width:none] @max-[900px]/artifact:hidden" role="radiogroup" aria-label="Heat map">
          {LAYERS.map((l) => (
            <button key={l.id} type="button" role="radio" aria-checked={layer === l.id} onClick={() => chooseLayer(l.id)} className={cn('shrink-0 rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors', layer === l.id ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
              {l.label}
            </button>
          ))}
        </div>
        {/* A narrow row: the heat map as one menu. */}
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button size="sm" variant="outline" className="hidden gap-1 @max-[900px]/artifact:inline-flex" aria-label="Heat map" />}>
            {LAYERS.find((l) => l.id === layer)?.label} <ChevronDown className="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-36">
            {LAYERS.map((l) => (
              <DropdownMenuItem key={l.id} onClick={() => chooseLayer(l.id)}>
                {l.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="flex rounded-lg bg-muted p-0.5" role="radiogroup" aria-label="Units">
          {(['metric', 'imperial'] as const).map((u) => (
            <button key={u} type="button" role="radio" aria-checked={units === u} onClick={() => chooseUnits(u)} className={cn('rounded-md px-2 py-1 text-[13px] font-medium transition-colors', units === u ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
              {u === 'metric' ? '°C' : '°F'}
            </button>
          ))}
        </div>
        {canEdit && <AddPlace onAdd={addFound} />}
        {canEdit && (
          <Button variant="ghost" size="sm" onClick={saveView} title="Open the map on what is in view now">
            <Crosshair className="size-3.5" /> <span className="@max-[1100px]/artifact:sr-only">Use this view</span>
          </Button>
        )}
      </ItemBar>

      <div className="relative min-h-[16rem] flex-1">
        {/* MapLibre makes its container position: relative, so the container fills a positioned box. */}
        <div className="absolute inset-0">
          <div ref={box} className="size-full" role="application" aria-label="Weather map" />
        </div>
        {hover && !panelOpen && (
          <div role="tooltip" className="pointer-events-none absolute z-10 rounded-md bg-slate-900/90 px-2 py-1 text-xs font-medium whitespace-nowrap text-white tabular-nums" style={{ left: hover.x + 14, top: hover.y + 14 }}>
            {hover.text}
          </div>
        )}
        {(scale || layer === 'pressure') && (
          <div className="pointer-events-none absolute bottom-3 left-3 z-10 w-60 max-w-[calc(100%-1.5rem)] rounded-lg bg-background/95 px-3 py-2 shadow">
            {scale ? (
              <>
                <p className="text-[11px] font-medium">
                  {LAYERS.find((l) => l.id === layer)?.label} <span className="font-normal text-muted-foreground">{scale.unit(units)}</span>
                </p>
                <div className="mt-1 h-2 rounded-full" style={{ background: gradient(scale.stops, ticks.map((t) => scale.show(t, units))) }} />
                <div className="mt-0.5 flex justify-between text-[10px] text-muted-foreground tabular-nums">
                  {ticks.map((t) => (
                    <span key={t}>{t}</span>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-[11px] leading-relaxed">
                <span className="mr-1.5 inline-block h-0.5 w-4 bg-blue-700 align-middle" />
                Isobars every 4 hPa
                <br />
                <b className="text-blue-700">H</b> high pressure · <b className="text-red-600">L</b> low pressure
              </p>
            )}
          </div>
        )}
        {!places.length && !panelOpen && !render && (
          <div className="pointer-events-none absolute inset-x-0 top-4 flex justify-center">
            <p className="flex items-center gap-2 rounded-full bg-background/95 px-3 py-1.5 text-[13px] shadow">
              <CloudSun className="size-4 text-sky-600" />
              {canEdit ? 'Add cities, states or countries, or click anywhere for its weather.' : 'Click anywhere for its weather.'}
            </p>
          </div>
        )}
        {panelOpen && (
          <aside aria-label="Forecast" data-ask-avoid className="absolute inset-x-0 bottom-0 z-20 h-[60%] overflow-hidden rounded-t-xl border bg-background shadow-xl sm:inset-x-auto sm:top-3 sm:right-3 sm:bottom-3 sm:h-auto sm:w-[22rem] sm:rounded-xl">
            {selectedPlace ? (
              <ForecastPanel
                title={selectedPlace.name}
                where={selectedPlace.region}
                note={selectedPlace.note}
                forecast={forecastOf(selectedPlace.id)?.data}
                error={forecastOf(selectedPlace.id)?.error?.message}
                units={units}
                onClose={() => setSelected(null)}
                onRemove={canEdit ? () => void change({ remove: [selectedPlace.id] }) : undefined}
                comments={openThreads.get(selectedPlace.id)?.length}
                onComments={() => onFocusThread(openThreads.get(selectedPlace.id)![0].id)}
              />
            ) : spot ? (
              <ForecastPanel
                title={spotForecast.data?.near ? `Near ${spotForecast.data.near.name}` : `${spot.lat.toFixed(2)}, ${spot.lng.toFixed(2)}`}
                where={spotForecast.data?.near ? `${spotForecast.data.near.label} · ${spot.lat.toFixed(2)}, ${spot.lng.toFixed(2)}` : undefined}
                forecast={spotForecast.data}
                error={spotForecast.error?.message}
                units={units}
                onClose={() => setSelected(null)}
                onAdd={canEdit ? () => void change({ add: [{ lat: spot.lat, lng: spot.lng }] }).then(() => setSelected(null)) : undefined}
              />
            ) : null}
          </aside>
        )}
      </div>

      <div className="shrink-0 border-t">
        {meta && index !== null ? (
          <>
            <div className="flex items-baseline justify-between gap-3 px-4 pt-2.5">
              <p className="text-[13px] font-semibold">
                {index === first ? 'Now' : timeLabel(time)}
                <span className="ml-2 font-normal text-muted-foreground">{index === first ? `heat map for ${hourLabel(time)}` : `in ${Math.round((time - Date.now()) / 3600_000)} h`}</span>
              </p>
              {frameError ? <p className="truncate text-xs text-destructive">{frameError}</p> : focus && focusDays ? <p className="truncate text-xs text-muted-foreground">Highs and lows: {focus.name}</p> : null}
            </div>
            <ol className="flex gap-2 overflow-x-auto px-4 pt-2 pb-2.5 [scrollbar-width:thin]" aria-label="Days">
              {dayCards.map((d) => {
                const on = index !== null && d.steps.includes(index)
                const day = focusDays?.find((x) => x.date === d.key)
                // A day picked by its card shows its time nearest 2 PM.
                const pick = d.steps.reduce((best, i) => (Math.abs(new Date(times[i]).getHours() - 14) < Math.abs(new Date(times[best]).getHours() - 14) ? i : best), d.steps[0])
                const date = new Date(`${d.key}T12:00:00`)
                return (
                  <li key={d.key} className={cn('w-36 shrink-0 rounded-xl border p-2.5 transition-colors', on ? 'border-foreground/25 bg-muted/70' : 'hover:bg-muted/40')}>
                    <button type="button" onClick={() => !on && setIndex(pick)} aria-current={on || undefined} className="block w-full text-left">
                      <span className="block text-[13px] font-semibold">{d.key === today ? 'Today' : d.key === tomorrow ? 'Tomorrow' : new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(date)}</span>
                      <span className="block text-[11px] text-muted-foreground">{new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date)}</span>
                      {day && (
                        <span className="mt-1 flex items-center gap-1.5">
                          {day.symbol && <img src={iconUrl(day.symbol)} alt={symbolName(day.symbol)} title={symbolName(day.symbol)} className="size-7" draggable={false} />}
                          <span className="text-[13px] font-semibold tabular-nums">{tempText(day.high, units)}</span>
                          <span className="text-xs text-muted-foreground tabular-nums">{tempText(day.low, units)}</span>
                        </span>
                      )}
                    </button>
                    <div className="mt-2 flex flex-wrap gap-1" role="group" aria-label="Times">
                      {d.steps.map((i) => (
                        <button key={i} type="button" aria-pressed={i === index} onClick={() => setIndex(i)} className={cn('rounded-md px-1.5 py-0.5 text-[11px] font-medium tabular-nums transition-colors', i === index ? 'bg-foreground text-background' : 'bg-background text-muted-foreground ring-1 ring-border hover:text-foreground')}>
                          {i === first ? 'Now' : hourLabel(times[i])}
                        </button>
                      ))}
                    </div>
                  </li>
                )
              })}
            </ol>
          </>
        ) : (
          <p className="px-4 pt-2.5 text-[13px] text-muted-foreground">
            {grids.data?.fetching
              ? `The heat maps are loading: ECMWF's latest forecast, ${grids.data.fetching.done} of ${grids.data.fetching.of} times so far.`
              : grids.data?.error
                ? `No heat maps: ${grids.data.error}`
                : grids.isError
                  ? 'The heat maps could not be loaded.'
                  : 'Loading the heat maps…'}
          </p>
        )}
        <p className="px-4 pb-2 text-[10px] text-muted-foreground">
          {meta && `Heat maps: ECMWF forecast made ${new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' }).format(new Date(start))} UTC. `}Forecasts: Data from MET Norway.
        </p>
      </div>
    </div>
  )
}

/** Finding a city, state or country by name and putting it on the map. */
function AddPlace({ onAdd }: { onAdd: (p: FoundPlace) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const id = setTimeout(() => setDebounced(q.trim()), 150)
    return () => clearTimeout(id)
  }, [q])
  const found = useQuery({ queryKey: ['weather-places', debounced], queryFn: () => api.get<FoundPlace[]>(`/weather/places?q=${encodeURIComponent(debounced)}`), enabled: debounced.length > 1, staleTime: 3600_000 })
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button size="sm" title="Add place" />}>
        <Plus className="size-3.5" /> <span className="@max-[1100px]/artifact:sr-only">Add place</span>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="end">
        <Command shouldFilter={false}>
          <CommandInput placeholder="City, state or country…" value={q} onValueChange={setQ} />
          <CommandList>
            <CommandEmpty>{debounced.length < 2 ? 'Type a name: "Paris", "Texas", "Japan".' : found.isFetching ? 'Searching…' : 'No place by that name.'}</CommandEmpty>
            {!!found.data?.length && (
              <CommandGroup>
                {found.data.map((p) => (
                  <CommandItem
                    key={p.id}
                    value={p.id}
                    onSelect={() => {
                      setOpen(false)
                      setQ('')
                      void onAdd(p)
                    }}
                  >
                    <span className="min-w-0 flex-1 truncate">{p.label}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground capitalize">{p.kind}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
