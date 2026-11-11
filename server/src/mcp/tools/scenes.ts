/** 3D scenes: objects, models, lights and motion in space — make one, read it, change it, see it. */
import { viewerOf } from '../../auth.ts'
import { z } from 'zod'
import { requireSpace, requireItem, type Item, updateItem } from '../../spaces.ts'
import { createSceneItem, itemUrl } from '../../items.ts'
import { renderView } from '../../render/view.ts'
import {
  addModelFromUrl, addObjects, AXES, changeObject, cleanSettings, copyObject, deleteObjects, findView, GROUNDS, LIGHTINGS, LIGHTS, MOTIONS, type ObjectInput, resolveScene, saveSettings,
  type Scene, sceneChecks, sceneSettings, type SettingsInput, SHAPES, storeModel,
} from '../../scenes/scene.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const vec = z.tuple([z.number(), z.number(), z.number()])
const size = (what: string) => z.number().positive().describe(what)
/** An object's fields; in a change each also takes null, which clears it. */
const fields = {
  name: z.string().max(200).describe('What people read when they point at it or click it: "Front door", "Server rack 2", "Pump".'),
  shape: z.enum(SHAPES).describe('box, sphere, cylinder, cone, torus (a ring), plane (flat on the ground), capsule, text (flat words), model (a GLB/glTF from add_model), light, or group (holds other objects that move together).'),
  position: vec.describe('Where its center is, in meters: [x (right), y (up), z (toward the default camera)]. The ground is y = 0, so a box 1 high stands on it at y = 0.5. In a group: from the group\'s center.'),
  rotation: vec.describe('How it is turned, in degrees around x, y and z: [0, 90, 0] turns it a quarter turn round the upright axis, so its front (+z) faces +x.'),
  scale: z.union([z.number(), vec]).describe('Stretch: one number for all sides (2 = twice the size), or [x, y, z].'),
  width: size('box, plane: across (x), in meters (default 1).'),
  height: size('box: tall (y; default 1); cylinder, cone: tall (default 1); text: the height of its line (default 0.3; capital letters are about three quarters of it); model: scaled to this height (default: its own size).'),
  depth: size('box, plane: front to back (z), in meters (default 1).'),
  radius: size('sphere, cylinder, cone, capsule: radius in meters (default 0.5; capsule 0.25); torus: the ring\'s radius (default 0.5).'),
  radius_top: size('cylinder: the top\'s radius, for a tapered one (default: radius).'),
  tube: size('torus: the ring\'s thickness, as a radius (default 0.15).'),
  length: size('capsule: its straight middle, in meters (default 0.5; the whole is length + 2 × radius).'),
  text: z.string().max(500).describe('text: what it says (faces +z: toward the default camera).'),
  model: z.string().describe('model: its file, the url add_model returned ("/api/uploads/f_…").'),
  light: z.enum(LIGHTS).describe('light: point (a bulb, all around), spot (a cone of light toward target) or directional (sunlight from its position toward target). Default point.'),
  intensity: z.number().min(0).max(100).describe('light: how bright; 1 is a normal light of its kind (default), 3 is three times as bright.'),
  target: vec.describe('light (spot, directional): the point it shines at (default [0, 0, 0]).'),
  color: z.string().describe('Its color, hex ("#3b82f6"). On a light, the light\'s color.'),
  metalness: z.number().min(0).max(1).describe('0 (paint, plastic, wood; default) to 1 (bare metal).'),
  roughness: z.number().min(0).max(1).describe('0 (mirror-smooth, glossy) to 1 (matte; default 0.5).'),
  opacity: z.number().min(0).max(1).describe('1 solid (default) to 0 invisible: glass is about 0.3.'),
  emissive: z.string().describe('A glow color, hex: screens, lamps, signs, LEDs. Glows without any light on it.'),
  emissive_intensity: z.number().min(0).max(100).describe('How strong the glow is (default 1).'),
  image: z.string().describe('A picture on its surface (a poster, a screen, a label), the url add_asset returned ("/api/uploads/f_…").'),
  wireframe: z.boolean().describe('Drawn as lines only.'),
  motion: z.enum(MOTIONS).describe('spin (turns round its axis), float (bobs up and down) or pulse (grows and shrinks a little), forever.'),
  speed: z.number().positive().max(20).describe('With motion: 1 is its normal pace (spin: a turn in 6 s), 2 twice as fast.'),
  axis: z.enum(AXES).describe('With motion spin: the axis it turns round (default y, upright).'),
  label: z.boolean().describe('Show its name beside it in the scene, always (for the parts people must find).'),
  notes: z.string().max(5000).describe('What people read when they click it: what it is, its spec, what to look at.'),
  hidden: z.boolean().describe('Not drawn (kept in the scene).'),
}
type Fields = typeof fields
const optional = <K extends keyof Fields>(k: K) => fields[k].optional()
const clearable = <K extends keyof Fields>(k: K) => fields[k].nullable().optional()
type Key = Exclude<keyof Fields, 'shape' | 'name'>
const keys = Object.keys(fields).filter((k) => k !== 'shape' && k !== 'name') as Key[]
const optionalFields = Object.fromEntries(keys.map((k) => [k, optional(k)])) as { [K in Key]: ReturnType<Fields[K]['optional']> }
const clearableFields = Object.fromEntries(keys.map((k) => [k, clearable(k)])) as { [K in Key]: ReturnType<ReturnType<Fields[K]['nullable']>['optional']> }

const newObject = z.object({
  ...optionalFields,
  key: z.string().max(60).optional().describe('Your own name for it in this call, so objects after it can give parent: key.'),
  parent: z.string().optional().describe('The group it goes in: a group\'s id, or the key of a group earlier in this call.'),
  name: fields.name.optional(),
  shape: fields.shape,
})
const objectChange = z.object({
  ...clearableFields,
  object: z.string().describe('Its id from read_scene.'),
  parent: z.string().nullable().optional().describe('Move it into a group (its id), or null to take it out of its group.'),
  name: fields.name.optional(),
  shape: fields.shape.optional(),
})
const camera = z.object({
  position: vec.optional().describe('Where the camera is, in meters.'),
  target: vec.optional().describe('The point it looks at, and turns around.'),
  fov: z.number().min(10).max(120).optional().describe('How wide it sees, in degrees (default 45).'),
})
const settings = {
  description: z.string().max(2000).describe('What the scene shows and what people should look at.'),
  background: z.string().describe('The color behind it, hex (default "#f4f4f5", a light gray).'),
  ground: z.enum(GROUNDS).describe('shadow (soft shadows under the objects, no floor drawn; default), grid (a floor grid and shadows) or none.'),
  lighting: z.enum(LIGHTINGS).describe('studio (soft, even product lighting; default), daylight (sun and sky), night (dim: your lights and glowing objects carry it) or none (only your lights).'),
  camera: camera.describe('Where people\'s view starts.'),
}
const view = z.object({ name: z.string().max(100), position: vec, target: vec })

/** The scene as an agent reads it. */
function readable(item: Item, scene: Scene) {
  const { objects, ...s } = scene
  return { item_id: item.id, title: item.title, url: itemUrl(PUBLIC_URL, item), ...s, count: objects.length, objects }
}

export function registerSceneTools({ server, actor }: ToolContext) {
  server.registerTool(
    'create_scene',
    {
      description:
        'Add an interactive 3D scene to a space: objects (boxes, spheres, cylinders, text, 3D models, lights, groups of them) in space, with their colors, materials, motion and notes. People turn it around, zoom in, click an object to read its notes, and comment on a point of it; editors move, turn and size objects in the page. Its objects are its own. Read guide topic "scenes" first; check it from several sides with render_scene.',
      inputSchema: {
        space_id: z.string(),
        title: z.string().describe('What the scene shows: "Office floor plan", "Pump assembly", "Solar system".'),
        description: settings.description.optional(),
        background: settings.background.optional(),
        ground: settings.ground.optional(),
        lighting: settings.lighting.optional(),
        camera: settings.camera.optional(),
        views: z.array(view).max(30).optional().describe('Saved views people jump to: a name, where the camera is and what it looks at.'),
        objects: z.array(newObject).max(500).optional(),
      },
    },
    run((a: SettingsInput & { space_id: string; title: string; objects?: ObjectInput[] }) => {
      requireSpace(a.space_id, actor, 'edit')
      const { space_id, title, ...input } = a
      const item = createSceneItem(space_id, actor, title, input)
      const scene = resolveScene(item)
      return { ...readable(item, scene), checks: sceneChecks(scene) }
    }),
  )

  server.registerTool(
    'read_scene',
    {
      description: 'A 3D scene as it is now: its settings (background, ground, lighting, camera, saved views) and its objects in order, each with its id (what update_scene and comment take), parent group, shape, position, rotation, scale, size, look, motion and notes.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'scene')
      return readable(item, resolveScene(item))
    }),
  )

  server.registerTool(
    'update_scene',
    {
      description:
        'Change a 3D scene: its settings (description, background, ground, lighting, camera); add objects; copy objects (an object with everything in it, to a new position: a second chair, a row of desks); change objects (any field — null clears one, parent null takes it out of its group); delete objects (and what a group holds; only when the person asked for it); add or delete saved views; its title. Changes apply in that order.',
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        description: settings.description.nullable().optional(),
        background: settings.background.optional(),
        ground: settings.ground.optional(),
        lighting: settings.lighting.optional(),
        camera: settings.camera.optional(),
        add_objects: z.array(newObject).max(500).optional(),
        copy_objects: z
          .array(
            z.object({
              object: z.string().describe('Its id from read_scene: a group copies with everything in it.'),
              position: vec.describe('Where the copy\'s center goes (in the same group as the original: from that group\'s center).'),
              name: z.string().max(200).optional().describe('The copy\'s name (default: the original\'s).'),
            }),
          )
          .max(200)
          .optional(),
        change_objects: z.array(objectChange).max(500).optional(),
        delete_objects: z.array(z.string()).max(500).optional().describe('Objects deleted, by id; a group goes with everything in it. Deleting can\'t be undone.'),
        add_views: z.array(view).max(30).optional(),
        delete_views: z.array(z.string()).max(30).optional().describe('Saved views deleted, by id or name.'),
      },
    },
    run((a: SettingsInput & { item_id: string; title?: string; add_objects?: ObjectInput[]; copy_objects?: Array<{ object: string; position: unknown; name?: string }>; change_objects?: Array<ObjectInput & { object: string }>; delete_objects?: string[]; add_views?: Array<{ name: string; position: unknown; target: unknown }>; delete_views?: string[] }) => {
      const fresh = () => {
        const { item } = requireItem(a.item_id, actor, 'edit')
        expectKind(item, 'scene')
        return item
      }
      const { item_id: _i, title, add_objects, copy_objects, change_objects, delete_objects, add_views, delete_views, ...settingsInput } = a
      let item = fresh()
      if (Object.values(settingsInput).some((v) => v !== undefined)) saveSettings(item, cleanSettings(settingsInput, sceneSettings(item)))
      const added = add_objects?.length ? addObjects(fresh(), actor, add_objects) : []
      const copied = (copy_objects ?? []).map((c) => copyObject(fresh(), actor, c.object, c))
      for (const { object, ...change } of change_objects ?? []) changeObject(fresh(), object, change)
      const deleted = delete_objects?.length ? deleteObjects(fresh(), delete_objects) : []
      if (add_views?.length || delete_views?.length) {
        const s = sceneSettings(fresh())
        for (const v of delete_views ?? []) if (!findView(s, v)) throw new Error(`No saved view "${v}". read_scene lists them.`)
        const kept = s.views.filter((v) => !(delete_views ?? []).some((d) => findView({ ...s, views: [v] }, d)))
        saveSettings(fresh(), cleanSettings({ views: [...kept, ...(add_views ?? [])] }, s))
      }
      if (title?.trim()) updateItem(a.item_id, { title })
      item = fresh()
      const scene = resolveScene(item)
      return { ...readable(item, scene), ...(added.length ? { added } : {}), ...(copied.length ? { copied } : {}), ...(deleted.length ? { deleted } : {}), checks: sceneChecks(scene) }
    }),
  )

  server.registerTool(
    'add_model',
    {
      description: 'Store a 3D model in a space, for a scene\'s model objects: a GLB (.glb), or a glTF (.gltf) with its buffers and pictures inside it, up to 50 MB, from a URL (a public address) or base64. Returns the url to give as model.',
      inputSchema: {
        space_id: z.string(),
        url: z.string().url().optional(),
        base64: z.string().optional(),
        name: z.string().optional().describe('Its file name: "pump.glb".'),
      },
    },
    run(async ({ space_id, url, base64, name }: { space_id: string; url?: string; base64?: string; name?: string }) => {
      requireSpace(space_id, actor, 'edit')
      if (url) return addModelFromUrl(space_id, url, name)
      if (!base64) throw new Error('Give url, or base64 of the file.')
      return storeModel(space_id, name ?? 'model', Buffer.from(base64, 'base64'))
    }),
  )

  server.registerTool(
    'render_scene',
    {
      description:
        'See a 3D scene as people do: a screenshot from its camera, and from other sides when asked — front, back, left, right, top (each framing the whole scene) or a saved view by name or id — all drawn in one go. With them, checks of what the page sees: objects under the ground and models that did not load (from any side), objects out of view or too small to see (from its camera); and errors it hit. A scene looks right from one side and wrong from another: check it from at least two.',
      inputSchema: {
        item_id: z.string(),
        from: z.array(z.string()).max(4).optional().describe('Up to 4 of: camera (the view it opens on; default), front, back, left, right, top, or a saved view\'s name.'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, from }: { item_id: string; from?: string[] }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'scene')
        const scene = resolveScene(item)
        const sides = from?.length ? from : ['camera']
        const SIDES = ['camera', 'front', 'back', 'left', 'right', 'top']
        for (const s of sides) if (!SIDES.includes(s) && !findView(scene, s)) throw new Error(`"${s}" is not a side (${SIDES.join(', ')}) or a saved view (${scene.views.map((v) => v.name).join(', ') || 'none saved'}).`)
        // One page draws every side: its shaders compile once (slow when the CPU draws, as on the server).
        const r = await renderView(item, viewerOf(actor), { width: 1280, height: 800, max: 1, params: { view: sides[0] }, more: sides.slice(1).map((view) => ({ view })), readyTimeout: 90_000 })
        const shots = [{ side: sides[0], images: r.images, facts: r.facts }, ...(r.more ?? []).map((m) => ({ side: m.params.view, images: m.images, facts: m.facts }))]
        const seen = shots.flatMap(({ facts }) => ((facts?.checks as string[] | undefined) ?? []))
        return withImages(
          { ...readable(item, scene), checks: [...new Set([...sceneChecks(scene), ...seen])], page_errors: r.page_errors },
          shots.flatMap(({ side, images }) => images.map((img) => ({ caption: `${item.title}, from ${side === 'camera' ? 'its camera' : findView(scene, side)?.name ?? `the ${side}`}:`, jpeg: img.jpeg }))),
        )
      } catch (err) {
        return failure(err)
      }
    },
  )
}
