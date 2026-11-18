import { useEffect, useMemo, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// MapLibre finds its worker next to its own file, which Vite's pre-bundling moves; Vite bundles it here instead.
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { ArrowLeft, ArrowRight, MapPinned, MessageSquare, Star } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import type { Item, Place, Thread } from '@/lib/api'
import { cn } from '@/lib/utils'
import { ItemBar, useInItemRow, useItemAbout } from '@/components/space/ItemBar'

maplibregl.setWorkerUrl(mapWorkerUrl)

/** OpenFreeMap's light style: free, no key (what Tend's places pages use). */
const STYLE = 'https://tiles.openfreemap.org/styles/positron'

const pinned = (p: Place): p is Place & { lat: number; lng: number } => p.lat !== undefined && p.lng !== undefined

function Rating({ place }: { place: Place }) {
  if (place.rating === undefined) return null
  return (
    <span className="inline-flex items-center gap-0.5 whitespace-nowrap">
      <Star className="size-3 fill-amber-500 text-amber-500" />
      {Math.round(place.rating * 10) / 10}
      {place.reviews !== undefined && <span className="text-muted-foreground"> ({place.reviews.toLocaleString('en-US')})</span>}
    </span>
  )
}

/**
 * A map: a pin for each place that has coordinates (its price, or its number), a card for each place
 * to swipe under it, and a list. The card in the middle has the dark pin, and the map pans to it when it is out of view;
 * clicking a pin brings its card. Places with open comments are ringed; the middle one is what a new
 * comment is on. Agents change the places; every open tab shows the change.
 */
export function MapView({ item, threads, activeThreadId, onFocusThread, onSelection }: {
  item: Item
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (place: Place | null) => void
}) {
  const places = useMemo(() => item.data.places ?? [], [item.data.places])
  const withPins = places.filter(pinned)
  const hasMap = withPins.length > 0
  const [view, setView] = useState<'map' | 'list'>('map')
  const [active, setActive] = useState(0)
  // A place picked by the person (a pin, the cards moved, a comment opened), not the first card the
  // map opens on: the page's ask box waits for one.
  const [picked, setPicked] = useState(false)
  const mapBox = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const markers = useRef(new Map<string, { marker: maplibregl.Marker; pin: HTMLButtonElement }>())
  const fitted = useRef('')
  const row = useRef<HTMLDivElement>(null)

  const openThreads = useMemo(() => {
    const by = new Map<string, Thread[]>()
    for (const t of threads) if (!t.resolved && t.anchor.kind === 'place') by.set(t.anchor.id, [...(by.get(t.anchor.id) ?? []), t])
    return by
  }, [threads])

  const current = places[Math.min(active, places.length - 1)] ?? null
  useEffect(() => onSelection(current), [current, onSelection])

  // The map itself, while any place has coordinates.
  useEffect(() => {
    if (!hasMap || !mapBox.current) return
    const m = new maplibregl.Map({ container: mapBox.current, style: STYLE, attributionControl: { compact: true }, dragRotate: false, touchPitch: false })
    m.touchZoomRotate.disableRotation()
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    map.current = m
    const pins = markers.current
    return () => {
      pins.clear()
      fitted.current = ''
      map.current = null
      m.remove()
    }
  }, [hasMap])

  // A pin for each place with coordinates; the map frames them whenever the set of pins changes.
  useEffect(() => {
    const m = map.current
    if (!m) return
    for (const { marker } of markers.current.values()) marker.remove()
    markers.current.clear()
    places.forEach((p, i) => {
      if (!pinned(p)) return
      // MapLibre owns the marker element's classes (they place it); the pin is the button inside.
      const el = document.createElement('div')
      el.dataset.place = p.id
      const pin = document.createElement('button')
      pin.type = 'button'
      pin.textContent = p.price ?? String(i + 1)
      pin.setAttribute('aria-label', `Show ${p.title}`)
      pin.addEventListener('click', () => bringCard(i))
      el.append(pin)
      markers.current.set(p.id, { marker: new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(m), pin })
    })
    const key = withPins.map((p) => `${p.id}:${p.lat},${p.lng}`).join('|')
    if (key !== fitted.current) {
      fitted.current = key
      const bounds = new maplibregl.LngLatBounds()
      for (const p of withPins) bounds.extend([p.lng, p.lat])
      m.fitBounds(bounds, { padding: 64, maxZoom: 15, duration: 0 })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places, hasMap])

  // The middle card's pin is dark (the brand's colour on a published page), a commented place's pin is ringed, and the map moves to the middle card.
  useEffect(() => {
    places.forEach((p, i) => {
      const pin = markers.current.get(p.id)
      if (!pin) return
      pin.pin.className = cn(
        'cursor-pointer rounded-full px-2 py-1 text-xs leading-none font-semibold whitespace-nowrap shadow-[0_2px_6px_rgb(0_0_0/0.18)] transition-colors',
        i === active ? 'z-10 bg-(--pin) text-(--pin-on)' : 'bg-background text-foreground hover:bg-muted',
        openThreads.has(p.id) && 'ring-2 ring-amber-400',
      )
      pin.marker.getElement().style.zIndex = i === active ? '2' : '1'
    })
    // The map pans to the middle card's pin only when it is out of view, so the framing of all the pins stays.
    const p = places[active]
    const m = map.current
    if (p && pinned(p) && m && !m.getBounds().contains([p.lng, p.lat])) m.easeTo({ center: [p.lng, p.lat], duration: 400 })
  }, [active, places, openThreads])

  // Opening a place's comment in the panel brings its card.
  useEffect(() => {
    const t = threads.find((x) => x.id === activeThreadId)
    if (t?.anchor.kind !== 'place') return
    const i = places.findIndex((p) => p.id === (t.anchor as { id: string }).id)
    if (i >= 0) {
      setView('map')
      bringCard(i)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThreadId])

  useEffect(() => {
    if (view === 'map') requestAnimationFrame(() => map.current?.resize())
  }, [view])

  function bringCard(i: number) {
    setActive(i)
    setPicked(true)
    const card = row.current?.children[i] as HTMLElement | undefined
    card?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
  }

  // The card nearest the middle of the row is the active one.
  function onScroll() {
    const r = row.current
    if (!r) return
    const mid = r.scrollLeft + r.clientWidth / 2
    let best = 0
    let dist = Infinity
    for (let k = 0; k < r.children.length; k++) {
      const c = r.children[k] as HTMLElement
      const d = Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid)
      if (d < dist) [best, dist] = [k, d]
    }
    if (best !== active) {
      setActive(best)
      setPicked(true)
    }
  }

  if (!places.length) {
    return (
      <div className="grid h-full place-items-center px-6 text-center">
        <div className="max-w-sm">
          <MapPinned className="mx-auto size-8 text-sky-600" />
          <h2 className="mt-3 font-semibold">No places on this map yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">@mention an agent in the chat to find places and put them here, with a pin and a card for each.</p>
        </div>
      </div>
    )
  }

  const thread = (p: Place) => openThreads.get(p.id)
  const card = (p: Place, i: number) => (
    <article
      key={p.id}
      onClick={() => bringCard(i)}
      className={cn(
        'flex w-[19rem] shrink-0 snap-center flex-col overflow-hidden rounded-xl border bg-background transition-shadow',
        i === active ? 'shadow-[0_8px_24px_-12px_rgb(0_0_0/0.35)] ring-1 ring-foreground/20' : 'hover:shadow-sm',
        thread(p) && 'ring-2 ring-amber-300',
      )}
    >
      {p.image && (
        <div className="relative h-36 bg-muted">
          <img src={p.image} alt={p.title} loading="lazy" referrerPolicy="no-referrer" className="size-full object-cover" />
          {p.pick && <span className="absolute top-2.5 left-2.5 rounded-full bg-foreground px-2 py-1 text-[11px] leading-none font-semibold text-background">My pick</span>}
          {places.length > 1 && <span className="absolute top-2.5 right-2.5 rounded-full bg-black/55 px-2 py-1 text-[11px] leading-none font-semibold text-white">{i + 1}</span>}
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col p-3.5">
        <div className="flex items-start gap-2">
          {!p.image && <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-semibold">{i + 1}</span>}
          <h3 className="min-w-0 flex-1 text-[15px] leading-snug font-medium">
            {p.title}
            {!p.image && p.pick && <span className="ml-1.5 rounded-full bg-foreground px-1.5 py-0.5 align-[2px] text-[10px] leading-none font-semibold text-background">My pick</span>}
          </h3>
          {thread(p) && (
            <button
              type="button"
              aria-label="Open the comments on this place"
              className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900"
              onClick={(e) => {
                e.stopPropagation()
                onFocusThread(thread(p)![0].id)
              }}
            >
              <MessageSquare className="size-3" /> {thread(p)!.length}
            </button>
          )}
        </div>
        {p.area && <p className="mt-0.5 text-xs text-muted-foreground">{p.area}</p>}
        {p.price && (
          <p className="mt-2 text-[15px] font-semibold">
            {p.price} {p.price_note && <small className="text-xs font-normal text-muted-foreground">{p.price_note}</small>}
          </p>
        )}
        {(p.rating !== undefined || p.meta) && (
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
            <Rating place={p} />
            {p.rating !== undefined && p.meta && <span>·</span>}
            {p.meta && <span>{p.meta}</span>}
          </p>
        )}
        {p.description && <p className="mt-2 line-clamp-3 text-[13px] leading-relaxed text-muted-foreground">{p.description}</p>}
        {p.why && <p className="mt-2 text-xs leading-relaxed">{p.why}</p>}
        {!pinned(p) && hasMap && <p className="mt-2 text-[11px] text-muted-foreground">Not on the map: its result had no location.</p>}
        {p.url && (
          <div className="mt-auto pt-3">
            <a href={p.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className={cn(buttonVariants({ size: 'sm' }))}>
              {p.link_label ?? 'Open'}
            </a>
          </div>
        )}
      </div>
    </article>
  )

  // Under the space page's row: its controls go there, its description into the row's ⋯ menu.
  const inRow = useInItemRow(item.id)
  useItemAbout(item.id, item.data.subtitle)
  return (
    <div data-place-picked={picked} className="flex h-full min-h-0 flex-col bg-muted/20">
      <ItemBar itemId={item.id} className="flex shrink-0 items-center gap-4 border-b bg-background px-5 py-3">
        {!inRow && (
          <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
            {item.data.subtitle ?? `${places.length} place${places.length === 1 ? '' : 's'}${hasMap && withPins.length < places.length ? `, ${withPins.length} on the map` : ''}`}
          </p>
        )}
        <div className="flex shrink-0 rounded-lg bg-muted p-0.5" role="tablist">
          {(['map', 'list'] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={cn('rounded-md px-3 py-1 text-[13px] font-medium transition-colors', view === v ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}
            >
              {v === 'map' ? (hasMap ? 'Map' : 'Cards') : 'List'}
            </button>
          ))}
        </div>
      </ItemBar>

      <div className={cn('flex min-h-0 flex-1 flex-col', view !== 'map' && 'hidden')}>
        {hasMap && <div ref={mapBox} className="min-h-[14rem] flex-1" role="img" aria-label="Map of these places" />}
        <div className={cn('shrink-0 border-t bg-background', !hasMap && 'flex-1 border-t-0')}>
          {/* Padded so the first and last cards can come to the middle too. */}
          <div ref={row} onScroll={onScroll} className="flex snap-x snap-mandatory gap-3 overflow-x-auto px-[max(1.25rem,calc(50%-9.5rem))] pt-4 pb-2 [scrollbar-width:none]">
            {places.map(card)}
          </div>
          {places.length > 1 && (
            <div className="flex items-center justify-center gap-3 pb-3 text-xs text-muted-foreground tabular-nums">
              <button type="button" aria-label="Previous place" disabled={active === 0} onClick={() => bringCard(active - 1)} className="grid size-7 place-items-center rounded-full border bg-background hover:bg-muted disabled:opacity-40">
                <ArrowLeft className="size-3.5" />
              </button>
              {active + 1} of {places.length}
              <button type="button" aria-label="Next place" disabled={active === places.length - 1} onClick={() => bringCard(active + 1)} className="grid size-7 place-items-center rounded-full border bg-background hover:bg-muted disabled:opacity-40">
                <ArrowRight className="size-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {view === 'list' && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ul className="mx-auto max-w-3xl divide-y px-5 py-2">
            {places.map((p, i) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-3 py-3 text-left"
                  onClick={() => {
                    setView('map')
                    requestAnimationFrame(() => bringCard(i))
                  }}
                >
                  {p.image ? (
                    <img src={p.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-14 shrink-0 rounded-lg bg-muted object-cover" />
                  ) : (
                    <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-muted text-sm font-semibold">{i + 1}</span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">
                      {p.title}
                      {p.pick && <span className="ml-1.5 rounded-full bg-foreground px-1.5 py-0.5 align-[1px] text-[10px] leading-none font-semibold text-background">My pick</span>}
                    </span>
                    {(p.area || p.price) && (
                      <span className="block truncate text-xs text-muted-foreground">{[p.area, p.price && `${p.price}${p.price_note ? ` ${p.price_note}` : ''}`].filter(Boolean).join(' · ')}</span>
                    )}
                    {p.rating !== undefined && (
                      <span className="block text-xs">
                        <Rating place={p} />
                      </span>
                    )}
                  </span>
                  {thread(p) && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
                      <MessageSquare className="size-3" /> {thread(p)!.length}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
