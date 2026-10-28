/** Maps: places on a map with a card for each — make one, read it, change its places. */
import { z } from 'zod'
import { createMapItem, itemUrl } from '../../items.ts'
import { cleanPlace, cleanPlaces, findPlace, mapData, saveMap } from '../../maps/maps.ts'
import { requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { expectKind, PUBLIC_URL, run, type ToolContext } from '../util.ts'

const COORDS =
  'lat and lng only as a search result or a geocoder gave them (a maps search, a hotel or restaurant result, OpenStreetMap) — never typed from memory or guessed; a place without them has no pin, and a map with none shows its cards only.'

const placeFields = {
  title: z.string().describe('Its name.'),
  area: z.string().optional().describe('Neighbourhood or town: "Mission District".'),
  price: z.string().optional().describe('What it costs, shown on its pin: "$150".'),
  price_note: z.string().optional().describe('What the price is for: "per night", "for two".'),
  rating: z.number().min(0).max(5).optional(),
  reviews: z.number().int().min(0).optional().describe('How many reviews the rating is from.'),
  meta: z.string().optional().describe('A short line: "Bakery · 740 South St".'),
  description: z.string().optional(),
  image: z.string().optional().describe('A picture of it: an http(s) address from its result.'),
  url: z.string().optional().describe('Its page: website, booking or maps link.'),
  link_label: z.string().optional().describe('The button for url: "Book", "Their website".'),
  lat: z.number().min(-90).max(90).optional().describe('Only from its result.'),
  lng: z.number().min(-180).max(180).optional().describe('Only from its result.'),
  pick: z.boolean().optional().describe('The one you recommend; give why.'),
  why: z.string().optional().describe('Why it is the pick, from its results.'),
}
const place = z.object(placeFields)
const change = z.object({ id: z.string().describe('The place, by the id read_map gives.'), ...placeFields, title: z.string().optional() })

export function registerMapTools({ server, actor }: ToolContext) {

  server.registerTool(
    'create_map',
    {
      description:
        'Make a map in a space: places — stays, restaurants, venues, shops, things to do — when where they are matters. People see a pin for each (its price, or its number), cards to swipe under the map, and a list; they comment on a place. ' +
        `Give each place what its result gave: title, area, price and price_note, rating and reviews, meta, description, image, url and link_label, and ${COORDS} Put them in the order to show them; mark at most one pick, with why. Read guide topic "maps" first.`,
      inputSchema: { space_id: z.string(), title: z.string(), subtitle: z.string().optional().describe('One line under the title: what these are and why.'), places: z.array(place).max(60) },
    },
    run(({ space_id, title, subtitle, places }: { space_id: string; title: string; subtitle?: string; places: Array<Record<string, unknown>> }) => {
      requireSpace(space_id, actor, 'edit')
      const item = createMapItem(space_id, actor, title, { subtitle, places })
      const data = mapData(item)
      return { item_id: item.id, url: itemUrl(PUBLIC_URL, item), places: data.places.length, pinned: data.places.filter((p) => p.lat !== undefined).length }
    }),
  )

  server.registerTool(
    'read_map',
    {
      description: 'A map\'s title, subtitle and places in their order, each with its id (what update_map and comment take) and every field it has.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'map')
      const data = mapData(item)
      return { item_id: item.id, title: item.title, subtitle: data.subtitle ?? null, url: itemUrl(PUBLIC_URL, item), places: data.places }
    }),
  )

  server.registerTool(
    'update_map',
    {
      description:
        'Change a map. Any of: title, subtitle; add (new places, after the others); change (by id: the fields you give replace those fields, "" clears one); remove (ids); order (every id, in the new order); replace (all places at once). ' +
        `The same rules as create_map: ${COORDS} Applied in that order; read_map first to get the ids.`,
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        subtitle: z.string().optional(),
        add: z.array(place).optional(),
        change: z.array(change).optional(),
        remove: z.array(z.string()).optional(),
        order: z.array(z.string()).optional(),
        replace: z.array(place).optional(),
      },
    },
    run((a: { item_id: string; title?: string; subtitle?: string; add?: Array<Record<string, unknown>>; change?: Array<Record<string, unknown> & { id: string }>; remove?: string[]; order?: string[]; replace?: Array<Record<string, unknown>> }) => {
      const { item } = requireItem(a.item_id, actor, 'edit')
      expectKind(item, 'map')
      const data = mapData(item)
      let places = a.replace ? cleanPlaces(a.replace) : [...data.places]
      if (a.add) places = [...places, ...cleanPlaces(a.add)]
      for (const c of a.change ?? []) {
        const old = findPlace({ places }, c.id)
        const merged: Record<string, unknown> = { ...old }
        for (const [k, v] of Object.entries(c)) if (k !== 'id') merged[k] = v === '' ? undefined : v
        places = places.map((p) => (p.id === old.id ? cleanPlace(merged, old.id) : p))
      }
      if (a.remove?.length) {
        for (const id of a.remove) findPlace({ places }, id)
        places = places.filter((p) => !a.remove!.includes(p.id))
      }
      if (a.order) {
        const byId = new Map(places.map((p) => [p.id, p]))
        if (a.order.length !== places.length || a.order.some((id) => !byId.has(id))) throw new Error('order lists every place id once, in the new order (read_map gives them).')
        places = a.order.map((id) => byId.get(id)!)
      }
      saveMap(item, { subtitle: a.subtitle !== undefined ? a.subtitle : data.subtitle, places })
      if (a.title?.trim()) updateItem(item.id, { title: a.title })
      return { ok: true, url: itemUrl(PUBLIC_URL, item), places: places.map((p) => ({ id: p.id, title: p.title, pinned: p.lat !== undefined })) }
    }),
  )

}
