/**
 * 3D scenes, as in Spline or the three.js editor: objects in space that people turn around, zoom into, click
 * and comment on, built by agents and changed by people in the page. A scene's objects are its own, a row each
 * in scene_objects: a shape (box, sphere, cylinder, cone, torus, plane, capsule, text, a 3D model, a light, or
 * a group that holds others), where it sits and how it is turned and sized, its look (color, metal,
 * roughness, glow, a picture on it), a motion, and the name and notes people read when they click it. The item
 * keeps the scene's settings: its background, ground, lighting, the camera it opens on and its saved views.
 * Every change is told to the space, so open scenes show it at once.
 */
import fs from 'node:fs'
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import type { Actor } from '../auth.ts'
import { downloadPublic } from '../assets/download.ts'
import { IMAGE_TYPES, storedFile, uploadPath } from '../assets/images.ts'
import { db, now } from '../db.ts'
import { emitSpace } from '../events.ts'
import { type Item, setItemData } from '../spaces.ts'

export const SHAPES = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'plane', 'capsule', 'text', 'model', 'light', 'group'] as const
export type Shape = (typeof SHAPES)[number]
export const LIGHTS = ['point', 'spot', 'directional'] as const
export const MOTIONS = ['spin', 'float', 'pulse'] as const
export const AXES = ['x', 'y', 'z'] as const
export const GROUNDS = ['shadow', 'grid', 'none'] as const
export const LIGHTINGS = ['studio', 'daylight', 'night', 'none'] as const
/** 3D models: a GLB, or a glTF with its buffers and pictures inside it. */
export const MODEL_TYPES = ['model/gltf-binary', 'model/gltf+json']
export const MAX_MODEL = 50 * 1024 * 1024
const MAX_OBJECTS = 2000
const MAX_VIEWS = 30
const FAR = 10_000

export type Vec = [number, number, number]

/** Each shape's size, in meters: the fields it takes. */
export const SIZES: Record<Shape, readonly string[]> = {
  box: ['width', 'height', 'depth'],
  sphere: ['radius'],
  cylinder: ['radius', 'radius_top', 'height'],
  cone: ['radius', 'height'],
  torus: ['radius', 'tube'],
  plane: ['width', 'depth'],
  capsule: ['radius', 'length'],
  text: ['height'],
  model: ['height'],
  light: [],
  group: [],
}
const SIZE_FIELDS = ['width', 'height', 'depth', 'radius', 'radius_top', 'tube', 'length'] as const
type SizeField = (typeof SIZE_FIELDS)[number]
/** The look of a solid: its surface. */
const LOOK_FIELDS = ['color', 'metalness', 'roughness', 'opacity', 'emissive', 'emissive_intensity', 'image', 'wireframe'] as const
const SOLIDS: readonly Shape[] = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'plane', 'capsule']
/** The look fields each shape takes: a solid all of them, a text its color and glow, a light its color; a model keeps its own materials. */
const lookOf = (shape: Shape): readonly string[] => (SOLIDS.includes(shape) ? LOOK_FIELDS : shape === 'text' ? ['color', 'opacity', 'emissive', 'emissive_intensity'] : shape === 'light' ? ['color'] : [])

/** Everything an object is besides its shape, name and group. Positions and sizes are in meters; turns in degrees. */
export type ObjectSpec = {
  position: Vec
  rotation: Vec
  scale: Vec
  width?: number
  height?: number
  depth?: number
  radius?: number
  radius_top?: number
  tube?: number
  length?: number
  /** text: what it says. */
  text?: string
  /** model: the GLB or glTF, as /api/uploads/<id> (add_model). */
  model?: string
  /** light: what kind; how bright (1 is a normal light of its kind); where it points (spot, directional). */
  light?: (typeof LIGHTS)[number]
  intensity?: number
  target?: Vec
  color?: string
  metalness?: number
  roughness?: number
  opacity?: number
  emissive?: string
  emissive_intensity?: number
  /** A picture on its surface, as /api/uploads/<id> (add_asset). */
  image?: string
  wireframe?: boolean
  motion?: (typeof MOTIONS)[number]
  /** 1 is the motion's normal pace. */
  speed?: number
  axis?: (typeof AXES)[number]
  /** Its name shown beside it in the scene. */
  label?: boolean
  /** What people read when they click it. */
  notes?: string
  hidden?: boolean
}
export type SceneObject = { id: string; parent?: string; name: string; shape: Shape } & ObjectSpec
export type SceneView = { id: string; name: string; position: Vec; target: Vec }
export type SceneSettings = {
  description?: string
  background: string
  ground: (typeof GROUNDS)[number]
  lighting: (typeof LIGHTINGS)[number]
  camera: { position: Vec; target: Vec; fov: number }
  views: SceneView[]
}
export type Scene = SceneSettings & { objects: SceneObject[] }

/** An object as given, by an agent or the page: any field may be left out, and in a change null clears it. */
export type ObjectInput = { key?: string; parent?: string | null; name?: string | null; shape?: string } & { [field: string]: unknown }

type Row = { id: string; item_id: string; parent_id: string | null; position: number; name: string; shape: Shape; spec: string }

const DEFAULTS: SceneSettings = { background: '#f4f4f5', ground: 'shadow', lighting: 'studio', camera: { position: [4, 3, 6], target: [0, 0.5, 0], fov: 45 }, views: [] }
const SHAPE_NAMES: Record<Shape, string> = { box: 'Box', sphere: 'Sphere', cylinder: 'Cylinder', cone: 'Cone', torus: 'Ring', plane: 'Plane', capsule: 'Capsule', text: 'Text', model: 'Model', light: 'Light', group: 'Group' }

const bad = (message: string) => new HTTPException(400, { message })
const round = (n: number) => Math.round(n * 10_000) / 10_000
const text = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const oneOf = <T extends string>(list: readonly T[], v: unknown, what: string): T => {
  const s = String(v).trim().toLowerCase()
  if (!list.includes(s as T)) throw bad(`${what} is one of ${list.join(', ')}; "${String(v)}" is not.`)
  return s as T
}

// ---- values ----

/** Three numbers: [x, y, z]. `one` also takes a single number for all three (a scale). */
function readVec(v: unknown, what: string, opts: { one?: boolean; min?: number; max?: number } = {}): Vec {
  const list = typeof v === 'number' && opts.one ? [v, v, v] : v
  if (!Array.isArray(list) || list.length !== 3 || !list.every((n) => typeof n === 'number' && Number.isFinite(n))) {
    throw bad(`${what} is three numbers, [x, y, z]${opts.one ? ', or one number for all three' : ''}.`)
  }
  const [min, max] = [opts.min ?? -FAR, opts.max ?? FAR]
  if (!list.every((n: number) => n >= min && n <= max)) throw bad(`${what}: each number is from ${min} to ${max}.`)
  return list.map(round) as Vec
}

function readNumber(v: unknown, what: string, min: number, max: number, above = false): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v > max || (above ? v <= min : v < min)) throw bad(`${what} is a number ${above ? 'above' : 'from'} ${min}${above ? ' and up to' : ' to'} ${max}.`)
  return round(v)
}

/** A color as #rrggbb. */
function readColor(v: unknown, what: string): string {
  const s = String(v).trim().toLowerCase()
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s)
  if (!m) throw bad(`${what} is a hex color, like "#3b82f6"; "${String(v)}" is not.`)
  return `#${m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]}`
}

/** A file of this space, by its /api/uploads/<id> address, of one of the types given. */
function readFile(v: unknown, spaceId: string, types: string[], what: string, hint: string): string {
  const id = /\/api\/uploads\/(f_[A-Za-z0-9_-]{12})/.exec(String(v))?.[1]
  const file = id ? storedFile(id) : undefined
  if (!file || file.space_id !== spaceId) throw bad(`${what} is a file stored in this space, as "/api/uploads/f_…" (${hint}); "${String(v)}" is not one.`)
  if (!types.includes(file.mime)) throw bad(`${what}: ${file.name} is ${file.mime}, not ${what === 'model' ? 'a 3D model (GLB or glTF)' : 'a picture'}.`)
  return `/api/uploads/${id}`
}

/**
 * An object's spec from what was given, on top of what it was (`base`, for a change). Fields its shape does
 * not take are refused, by name, so a mistake is never silently dropped.
 */
function readSpec(shape: Shape, input: ObjectInput, spaceId: string, base: Partial<ObjectSpec> = {}): ObjectSpec {
  const out: Partial<ObjectSpec> & Record<string, unknown> = { ...base }
  const given = (k: string) => input[k] !== undefined
  const clear = (k: string) => input[k] === null
  const name = SHAPE_NAMES[shape].toLowerCase()
  const set = (k: string, read: () => unknown) => {
    if (clear(k)) delete out[k]
    else if (given(k)) out[k] = read()
  }

  set('position', () => readVec(input.position, 'position'))
  set('rotation', () => readVec(input.rotation, 'rotation (degrees)', { min: -3600, max: 3600 }))
  set('scale', () => readVec(input.scale, 'scale', { one: true, min: -1000, max: 1000 }))
  if (out.scale?.some((n) => Math.abs(n) < 0.001)) throw bad('scale: no number may be 0 (an object scaled to nothing is gone).')

  for (const k of SIZE_FIELDS) {
    if (!given(k)) continue
    if (!SIZES[shape].includes(k)) throw bad(`A ${name}'s size is ${SIZES[shape].length ? SIZES[shape].join(', ') : 'set by scale alone'}; ${k} is not one of them.`)
    set(k, () => readNumber(input[k], k, 0, FAR, true))
  }
  // What it was as another shape goes: a box made a sphere keeps no width.
  for (const k of SIZE_FIELDS) if (!SIZES[shape].includes(k)) delete out[k as SizeField]

  const look = lookOf(shape)
  for (const k of LOOK_FIELDS) {
    if ((given(k) || clear(k)) && !look.includes(k)) throw bad(`A ${name} has no ${k}${shape === 'model' ? ': a model keeps its own materials' : ''}.`)
    if (!look.includes(k)) delete out[k]
  }
  set('color', () => readColor(input.color, 'color'))
  set('metalness', () => readNumber(input.metalness, 'metalness', 0, 1))
  set('roughness', () => readNumber(input.roughness, 'roughness', 0, 1))
  set('opacity', () => readNumber(input.opacity, 'opacity', 0, 1))
  set('emissive', () => readColor(input.emissive, 'emissive'))
  set('emissive_intensity', () => readNumber(input.emissive_intensity, 'emissive_intensity', 0, 100))
  set('image', () => readFile(input.image, spaceId, IMAGE_TYPES, 'image', 'store a picture with add_asset'))
  set('wireframe', () => input.wireframe === true)

  if (shape === 'text') {
    set('text', () => text(input.text, 500))
    if (!out.text) throw bad('A text needs text: what it says.')
  } else if (given('text')) throw bad(`A ${name} has no text; a text object does (shape "text").`)
  else delete out.text

  if (shape === 'model') {
    set('model', () => readFile(input.model, spaceId, MODEL_TYPES, 'model', 'store it with add_model'))
    if (!out.model) throw bad('A model needs model: its file, "/api/uploads/f_…" from add_model.')
  } else if (given('model')) throw bad(`A ${name} has no model file; a model does (shape "model").`)
  else delete out.model

  if (shape === 'light') {
    set('light', () => oneOf(LIGHTS, input.light, 'light'))
    out.light ??= 'point'
    set('intensity', () => readNumber(input.intensity, 'intensity', 0, 100))
    set('target', () => readVec(input.target, 'target'))
    if (out.light === 'point') delete out.target
  } else {
    for (const k of ['light', 'intensity', 'target']) {
      if (given(k)) throw bad(`A ${name} has no ${k}; a light does (shape "light").`)
      delete out[k]
    }
  }

  set('motion', () => oneOf(MOTIONS, input.motion, 'motion'))
  set('speed', () => readNumber(input.speed, 'speed', 0, 20, true))
  set('axis', () => oneOf(AXES, input.axis, 'axis'))
  if (!out.motion) {
    if ((given('speed') && !clear('speed')) || (given('axis') && !clear('axis'))) throw bad(`speed and axis go with a motion (${MOTIONS.join(', ')}); give motion too.`)
    for (const k of ['speed', 'axis'] as const) delete out[k]
  }
  set('label', () => input.label === true)
  set('notes', () => text(input.notes, 5000))
  set('hidden', () => input.hidden === true)
  for (const k of ['label', 'hidden', 'wireframe'] as const) if (out[k] === false) delete out[k]
  if (out.notes === null) delete out.notes

  return { position: out.position ?? [0, 0, 0], rotation: out.rotation ?? [0, 0, 0], scale: out.scale ?? [1, 1, 1], ...out } as ObjectSpec
}

// ---- settings ----

export function sceneSettings(item: Item): SceneSettings {
  const d = item.data as Partial<SceneSettings>
  return {
    ...(d.description ? { description: d.description } : {}),
    background: d.background ?? DEFAULTS.background,
    ground: d.ground ?? DEFAULTS.ground,
    lighting: d.lighting ?? DEFAULTS.lighting,
    camera: d.camera ?? DEFAULTS.camera,
    views: d.views ?? [],
  }
}

/** A view: where the camera is and what it looks at. */
const readView = (v: { name?: unknown; position?: unknown; target?: unknown }, id?: string): SceneView => {
  const name = text(v.name, 100)
  if (!name) throw bad('A view needs a name: "Front", "The engine", "From the door".')
  return { id: id ?? `vw_${nanoid(8)}`, name, position: readVec(v.position, 'view position'), target: readVec(v.target, 'view target') }
}

export type SettingsInput = {
  description?: string | null
  background?: string
  ground?: string
  lighting?: string
  camera?: { position?: unknown; target?: unknown; fov?: unknown }
  views?: Array<{ id?: string; name?: unknown; position?: unknown; target?: unknown }>
}

/** The scene's settings, checked; only what is given changes. `views` replaces the list. */
export function cleanSettings(input: SettingsInput, base: SceneSettings = DEFAULTS): SceneSettings {
  const out: SceneSettings = { ...base, camera: { ...base.camera } }
  if (input.description !== undefined) {
    const d = text(input.description, 2000)
    if (d) out.description = d
    else delete out.description
  }
  if (input.background !== undefined) out.background = readColor(input.background, 'background')
  if (input.ground !== undefined) out.ground = oneOf(GROUNDS, input.ground, 'ground')
  if (input.lighting !== undefined) out.lighting = oneOf(LIGHTINGS, input.lighting, 'lighting')
  if (input.camera) {
    if (input.camera.position !== undefined) out.camera.position = readVec(input.camera.position, 'camera position')
    if (input.camera.target !== undefined) out.camera.target = readVec(input.camera.target, 'camera target')
    if (input.camera.fov !== undefined) out.camera.fov = readNumber(input.camera.fov, 'camera fov (degrees)', 10, 120)
  }
  if (input.views) {
    if (input.views.length > MAX_VIEWS) throw bad(`A scene keeps up to ${MAX_VIEWS} views.`)
    out.views = input.views.map((v) => readView(v, typeof v.id === 'string' && /^vw_[\w-]{1,20}$/.test(v.id) ? v.id : undefined))
  }
  return out
}

export function saveSettings(item: Item, settings: SceneSettings) {
  setItemData(item.id, settings as unknown as Record<string, unknown>)
  told(item)
}

/** A saved view, by its id or name. */
export function findView(settings: SceneSettings, key: string): SceneView | undefined {
  const k = key.trim().toLowerCase()
  return settings.views.find((v) => v.id === key || v.name.toLowerCase() === k)
}

// ---- objects ----

const toObject = (r: Row): SceneObject => ({ id: r.id, ...(r.parent_id ? { parent: r.parent_id } : {}), name: r.name, shape: r.shape, ...(JSON.parse(r.spec) as ObjectSpec) })

/** The scene's objects in their order (a group's members after it). */
export function listObjects(itemId: string): SceneObject[] {
  return (db.prepare('SELECT * FROM scene_objects WHERE item_id = ? ORDER BY position, created_at').all(itemId) as Row[]).map(toObject)
}

export function resolveScene(item: Item): Scene {
  return { ...sceneSettings(item), objects: listObjects(item.id) }
}

export function findObject(item: Item, id: string): SceneObject {
  const r = db.prepare('SELECT * FROM scene_objects WHERE id = ? AND item_id = ?').get(id, item.id) as Row | undefined
  if (!r) throw bad(`No object ${id} in this scene. read_scene lists the objects with their ids.`)
  return toObject(r)
}

const told = (item: Item) => emitSpace(item.space_id, { type: 'scene', itemId: item.id })
const touch = (item: Item, t: number) => db.prepare('UPDATE items SET updated_at = ? WHERE id = ?').run(t, item.id)

/** The group an object goes in: a group of this scene (by id, or by the key of an object made earlier in the same call). */
function readParent(item: Item, v: unknown, keys: Map<string, { id: string; shape: Shape }>): string | null {
  if (v === null || v === undefined || v === '') return null
  const s = String(v)
  const made = keys.get(s)
  const shape = made ? made.shape : (db.prepare('SELECT shape FROM scene_objects WHERE id = ? AND item_id = ?').get(s, item.id) as { shape: Shape } | undefined)?.shape
  if (!shape) throw bad(`parent "${s}" is not an object of this scene (give a group's id, or the key of a group made earlier in this call).`)
  if (shape !== 'group') throw bad(`parent "${s}" is a ${SHAPE_NAMES[shape].toLowerCase()}; objects go in a group (shape "group").`)
  return made ? made.id : s
}

/** New objects, checked, in one go; their ids in order. A `key` names an object for later ones' `parent`. */
export function addObjects(item: Item, actor: Actor | null, inputs: ObjectInput[]): string[] {
  const count = (db.prepare('SELECT COUNT(*) AS n FROM scene_objects WHERE item_id = ?').get(item.id) as { n: number }).n
  if (count + inputs.length > MAX_OBJECTS) throw bad(`A scene holds up to ${MAX_OBJECTS.toLocaleString('en-US')} objects.`)
  const keys = new Map<string, { id: string; shape: Shape }>()
  const last = (db.prepare('SELECT MAX(position) AS p FROM scene_objects WHERE item_id = ?').get(item.id) as { p: number | null }).p ?? 0
  const rows = inputs.map((input, i) => {
    const what = `Object ${i + 1}${input.name ? ` (${String(input.name)})` : ''}`
    if (!input.shape) throw bad(`${what} needs shape: one of ${SHAPES.join(', ')}.`)
    let shape: Shape
    let spec: ObjectSpec
    try {
      shape = oneOf(SHAPES, input.shape, 'shape')
      spec = readSpec(shape, input, item.space_id)
    } catch (err) {
      throw bad(`${what}: ${(err as Error).message}`)
    }
    const id = `so_${nanoid(10)}`
    const parent = readParent(item, input.parent, keys)
    if (input.key) keys.set(String(input.key), { id, shape })
    return { id, parent, name: text(input.name, 200) ?? SHAPE_NAMES[shape], shape, spec, position: last + i + 1 }
  })
  const t = now()
  const insert = db.prepare('INSERT INTO scene_objects (id, item_id, parent_id, position, name, shape, spec, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
  db.transaction(() => {
    for (const r of rows) insert.run(r.id, item.id, r.parent, r.position, r.name, r.shape, JSON.stringify(r.spec), actor?.user.id ?? null, t, t)
    touch(item, t)
  })()
  if (rows.length) told(item)
  return rows.map((r) => r.id)
}

/** An object and everything in it (a group's members, theirs, …). */
function withMembers(objects: SceneObject[], id: string): string[] {
  const out = [id]
  for (let i = 0; i < out.length; i++) for (const o of objects) if (o.parent === out[i]) out.push(o.id)
  return out
}

/** Changes an object: only what is given; null clears a field (parent null takes it out of its group). */
export function changeObject(item: Item, id: string, change: ObjectInput) {
  const was = findObject(item, id)
  const shape = change.shape !== undefined ? oneOf(SHAPES, change.shape, 'shape') : was.shape
  const objects = listObjects(item.id)
  if (was.shape === 'group' && shape !== 'group' && objects.some((o) => o.parent === id)) throw bad(`${was.name} holds other objects: move them out (or delete them) before it becomes a ${SHAPE_NAMES[shape].toLowerCase()}.`)
  const { id: _id, parent: _p, name: _n, shape: _s, ...base } = was
  const spec = readSpec(shape, change, item.space_id, base)
  let parent = was.parent ?? null
  if (change.parent !== undefined) {
    parent = readParent(item, change.parent, new Map())
    if (parent && withMembers(objects, id).includes(parent)) throw bad(`${was.name} can't go inside itself or one of its own members.`)
  }
  const name = change.name !== undefined ? (text(change.name, 200) ?? SHAPE_NAMES[shape]) : was.name
  const t = now()
  db.transaction(() => {
    db.prepare('UPDATE scene_objects SET parent_id = ?, name = ?, shape = ?, spec = ?, updated_at = ? WHERE id = ?').run(parent, name, shape, JSON.stringify(spec), t, id)
    touch(item, t)
  })()
  told(item)
  return findObject(item, id)
}

/** Deletes objects and what they hold; every id deleted. */
export function deleteObjects(item: Item, ids: string[]) {
  const objects = listObjects(item.id)
  const gone = [...new Set([...new Set(ids)].flatMap((id) => withMembers(objects, findObject(item, id).id)))]
  const t = now()
  db.transaction(() => {
    for (const id of gone) db.prepare('DELETE FROM scene_objects WHERE id = ?').run(id)
    touch(item, t)
  })()
  if (gone.length) told(item)
  return gone
}

/**
 * A copy of an object and everything in it (a group's members, theirs, …), in the same group as the original,
 * at `position` (from that group's center) and named `name` (by default the original's name). Returns the
 * copy's id.
 */
export function copyObject(item: Item, actor: Actor | null, id: string, to: { position: unknown; name?: string | null }) {
  const objects = listObjects(item.id)
  const original = findObject(item, id)
  const family = withMembers(objects, original.id).map((x) => objects.find((o) => o.id === x)!)
  const [made] = addObjects(
    item,
    actor,
    family.map(({ id: key, parent, ...o }) => ({
      ...o,
      key,
      ...(key === original.id ? { position: to.position, name: text(to.name, 200) ?? o.name, ...(parent ? { parent } : {}) } : { parent }),
    })),
  )
  return made
}

/** A copy's objects: the same objects (and groups) in another scene. Their files are the copy's own already. */
export function copyObjects(from: SceneObject[], to: Item, actor: Actor) {
  addObjects(to, actor, from.map(({ id, parent, ...o }) => ({ ...o, key: id, ...(parent ? { parent } : {}) })))
}

// ---- 3D model files ----

/** A 3D model stored in the space: a GLB, or a glTF with everything inside it (its buffers and pictures as data: URIs). */
export function storeModel(spaceId: string, name: string, bytes: Buffer) {
  if (bytes.length > MAX_MODEL) throw new HTTPException(413, { message: `3D models up to ${MAX_MODEL / 1024 / 1024} MB.` })
  let mime: string
  if (bytes.subarray(0, 4).toString('latin1') === 'glTF') mime = 'model/gltf-binary'
  else {
    let gltf: { asset?: unknown; buffers?: Array<{ uri?: string }>; images?: Array<{ uri?: string }> }
    try {
      gltf = JSON.parse(bytes.toString('utf8'))
    } catch {
      throw bad(`${name} is not a 3D model: give a GLB (.glb), or a glTF (.gltf) with its buffers and pictures inside it.`)
    }
    if (!gltf || typeof gltf !== 'object' || !gltf.asset) throw bad(`${name} is not a glTF model (it has no "asset").`)
    const outside = [...(gltf.buffers ?? []), ...(gltf.images ?? [])].filter((b) => b.uri && !b.uri.startsWith('data:'))
    if (outside.length) throw bad(`${name} points at files beside it (${outside.map((b) => b.uri).slice(0, 3).join(', ')}); give a GLB, or a glTF with everything inside it.`)
    mime = 'model/gltf+json'
  }
  const id = `f_${nanoid(12)}`
  fs.writeFileSync(uploadPath(id), bytes)
  const file = /\.(glb|gltf)$/i.test(name) ? name : `${name}.${mime === 'model/gltf-binary' ? 'glb' : 'gltf'}`
  db.prepare('INSERT INTO files (id, space_id, name, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, spaceId, file, mime, bytes.length, now())
  return { url: `/api/uploads/${id}`, name: file, mime, size: bytes.length }
}

/** Downloads a 3D model from the web into the space (public addresses only). */
export async function addModelFromUrl(spaceId: string, url: string, name?: string) {
  let file: Awaited<ReturnType<typeof downloadPublic>>
  try {
    file = await downloadPublic(url, MAX_MODEL)
  } catch (e) {
    throw bad((e as Error).message)
  }
  return storeModel(spaceId, name || file.name || 'model', Buffer.from(file.bytes))
}

// ---- checks ----

/** What to fix that the scene itself shows, before people use it. (render_scene adds what the page sees.) */
export function sceneChecks(scene: Scene): string[] {
  const out: string[] = []
  if (!scene.objects.length) out.push('No objects yet: add_objects.')
  const lit = scene.objects.some((o) => o.shape === 'light' && !o.hidden) || scene.objects.some((o) => o.emissive && (o.emissive_intensity ?? 1) > 0)
  if ((scene.lighting === 'none' || scene.lighting === 'night') && !lit) out.push(`The lighting is ${scene.lighting} and nothing gives light: the scene is dark. Set lighting to studio or daylight, or add lights or glowing (emissive) objects.`)
  for (const g of scene.objects.filter((o) => o.shape === 'group')) if (!scene.objects.some((o) => o.parent === g.id)) out.push(`The group ${g.name} holds nothing.`)
  return out
}
