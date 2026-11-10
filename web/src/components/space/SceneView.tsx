/**
 * A 3D scene, as in Spline or the three.js editor: objects in space people turn around (drag), zoom into
 * (scroll), move across (right-drag), click to read (its name and notes) and double-click to fly to, with saved
 * views to jump between. A comment is pinned to the point clicked on an object, and rides with it. Editors add
 * shapes, text, lights and 3D models, move, turn and size them with the gizmo (W, E, R), and change everything
 * else in the object's panel; the scene's background, ground and light are in its settings. Its objects are
 * its own (scene_objects on the server). The 3D drawing is in scene/Stage.
 */
import { Component, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CameraControls } from '@react-three/drei'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Box3, type PerspectiveCamera, Vector3 } from 'three'
import { Box, Camera, ChevronDown, Circle, Cone, Cylinder, Eye, EyeOff, Info, Lightbulb, ListTree, Move3d, Pill, Plus, Rotate3d, Scale3d, Settings2, Square, Torus, Type, Upload, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { api, atLeast, type Item, type Role, type SceneData, type SceneObject, type SceneShape, type Thread, type Vec3 } from '@/lib/api'
import { cn } from '@/lib/utils'
import { ObjectPanel, SHAPE_NAMES } from './scene/ObjectPanel'
import { frameSide, type GizmoMode, type Marker, type Pick, type Registry, type Side, SIDES, solidBox, Stage, topOf } from './scene/Stage'

/** What a new comment would be on: an object, at the point clicked on it (in its own coordinates). */
export type SceneSelection = { id: string; name: string; at: Vec3 }

const ICONS: Record<SceneShape, typeof Box> = { box: Box, sphere: Circle, cylinder: Cylinder, cone: Cone, torus: Torus, plane: Square, capsule: Pill, text: Type, model: Box, light: Lightbulb, group: ListTree }
/** What Add makes: each shape at its default size, standing on the ground where the camera looks. */
const NEW: Array<{ shape: SceneShape; y: number; extra?: Partial<SceneObject> }> = [
  { shape: 'box', y: 0.5 },
  { shape: 'sphere', y: 0.5 },
  { shape: 'cylinder', y: 0.5 },
  { shape: 'cone', y: 0.5 },
  { shape: 'torus', y: 0.65 },
  { shape: 'plane', y: 0.005 },
  { shape: 'capsule', y: 0.5 },
  { shape: 'text', y: 0.5, extra: { text: 'Text' } },
  { shape: 'light', y: 3 },
  { shape: 'group', y: 0 },
]
const BACKGROUNDS = ['#f4f4f5', '#ffffff', '#e7e5e4', '#dbeafe', '#27272a', '#0b1020', '#000000']
const round = (n: number) => Math.round(n * 1000) / 1000

export function SceneView({ item, role, threads, activeThreadId, onFocusThread, onSelection, render, onReady, source, initialView }: {
  item: Item
  role: Role
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (selection: SceneSelection | null) => void
  /** Drawn for a screenshot: nothing to click, nothing moving, and the checks of what the camera sees. */
  render?: boolean
  onReady?: () => void
  /** On a public page: where the scene comes from (objects open, nothing changes). */
  source?: string
  /** For a screenshot: a side (front, back, left, right, top) or a saved view to see it from. */
  initialView?: string
}) {
  const queryClient = useQueryClient()
  const key = ['scene', item.id, item.updated_at, source]
  const query = useQuery({
    queryKey: key,
    queryFn: () => api.get<SceneData>(source ? `${source}/scene` : `/items/${item.id}/scene`),
    placeholderData: (prev) => prev,
  })
  const scene = query.data
  const canEdit = atLeast(role, 'edit') && !render && !source
  const canComment = !render && !source
  const controls = useRef<CameraControls | null>(null)
  const registry = useMemo<Registry>(() => new Map(), [])
  const markerEls = useMemo(() => new Map<string, HTMLElement>(), [])
  const [selected, setSelected] = useState<string | null>(null)
  const [pick, setPick] = useState<Pick | null>(null)
  const [mode, setMode] = useState<GizmoMode>('translate')
  const [listOpen, setListOpen] = useState(false)
  const [hover, setHover] = useState<{ name: string; x: number; y: number } | null>(null)
  const [deleting, setDeleting] = useState<SceneObject | null>(null)
  const [naming, setNaming] = useState(false)
  const modelInput = useRef<HTMLInputElement>(null)

  const reload = useCallback(() => queryClient.invalidateQueries({ queryKey: ['scene', item.id] }), [queryClient, item.id])
  const failed = (err: unknown) => {
    toast.error((err as Error).message)
    void reload()
  }
  const objects = scene?.objects ?? []
  const open = objects.find((o) => o.id === selected) ?? null

  const choose = useCallback(
    (p: Pick | null) => {
      setSelected(p?.id ?? null)
      setPick(p)
      if (canComment) onSelection(p)
    },
    [canComment, onSelection],
  )
  // The selected object deleted elsewhere (by someone else, or an agent): nothing is selected.
  useEffect(() => {
    if (scene && selected && !scene.objects.some((o) => o.id === selected)) choose(null)
  }, [scene, selected, choose])
  // A comment opened in the panel: its object is selected, and the camera turns to its pin.
  useEffect(() => {
    const t = threads.find((x) => x.id === activeThreadId)
    const a = t?.anchor
    const o = a?.kind === 'part' ? objects.find((x) => x.id === a.id) : undefined
    if (!t || !a || a.kind !== 'part' || !o) return
    // A chat message's object (gone to from the chat, given as a closed comment) is picked again
    // where it was, as a click does; an open comment has its own pin there.
    if (t.resolved) choose({ id: o.id, name: o.name, at: a.at ?? [0, topOf(o), 0] })
    else setSelected(o.id)
    const inner = registry.get(o.id)?.children[0]
    if (!inner || !controls.current) return
    const at = inner.localToWorld(new Vector3(...(a.at ?? [0, topOf(o), 0])))
    void controls.current.moveTo(at.x, at.y, at.z, true)
  }, [activeThreadId]) // eslint-disable-line react-hooks/exhaustive-deps

  /** A change to an object, shown at once and saved; the saved scene comes back from the server. */
  const save = useCallback(
    (id: string, change: Record<string, unknown>) => {
      queryClient.setQueryData<SceneData>(key, (d) =>
        d && { ...d, objects: d.objects.map((o) => (o.id === id ? (Object.fromEntries(Object.entries({ ...o, ...change }).filter(([, v]) => v !== null)) as SceneObject) : o)) },
      )
      api.patch(`/items/${item.id}/scene/objects/${id}`, change).then(reload, failed)
    },
    [item.id, item.updated_at, source], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const saveScene = (change: Record<string, unknown>) => api.patch(`/items/${item.id}/scene`, change).then(reload, failed)
  async function add(list: Array<Record<string, unknown>>) {
    try {
      const made = await api.post<SceneObject[]>(`/items/${item.id}/scene/objects`, { objects: list })
      await reload()
      if (made[0]) choose({ id: made[0].id, name: made[0].name, at: [0, 0, 0] })
    } catch (err) {
      failed(err)
    }
  }
  /** Where new things go: on the ground under where the camera looks. */
  const spot = (y: number): Vec3 => {
    const t = controls.current?.getTarget(new Vector3())
    return [round(t?.x ?? 0), y, round(t?.z ?? 0)]
  }
  function addShape(n: (typeof NEW)[number]) {
    void add([{ shape: n.shape, name: SHAPE_NAMES[n.shape], position: spot(n.y), ...(n.shape === 'light' ? { light: 'point' } : {}), ...n.extra }])
  }
  async function addModel(file: File) {
    const form = new FormData()
    form.append('file', file)
    const id = toast.loading(`Uploading ${file.name}…`)
    try {
      const stored = await api.post<{ url: string }>(`/items/${item.id}/scene/models`, form)
      toast.success('Uploaded', { id })
      await add([{ shape: 'model', model: stored.url, name: file.name.replace(/\.(glb|gltf)$/i, ''), height: 1, position: spot(0.5) }])
    } catch (err) {
      toast.error((err as Error).message, { id })
    }
  }
  /** A copy of an object and everything in it, beside it (copied by the server, as agents' copy_objects). */
  async function duplicate(o: SceneObject) {
    try {
      const made = await api.post<SceneObject>(`/items/${item.id}/scene/objects/${o.id}/copy`, { position: [round(o.position[0] + 0.6), o.position[1], round(o.position[2] + 0.6)], name: `${o.name} copy` })
      await reload()
      choose({ id: made.id, name: made.name, at: [0, 0, 0] })
    } catch (err) {
      failed(err)
    }
  }

  // Keys, as in 3D editors: W move, E turn, R size, F fly to it, Delete, Escape.
  useEffect(() => {
    if (render) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, [contenteditable="true"], [role="dialog"], [role="menu"]') || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'Escape' && selected) choose(null)
      if (!selected) return
      if (e.key === 'f' || e.key === 'F') flyTo(selected)
      if (!canEdit) return
      if (e.key === 'w' || e.key === 'W') setMode('translate')
      if (e.key === 'e' || e.key === 'E') setMode('rotate')
      if (e.key === 'r' || e.key === 'R') setMode('scale')
      if ((e.key === 'Delete' || e.key === 'Backspace') && open) setDeleting(open)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }) // eslint-disable-line react-hooks/exhaustive-deps

  function flyTo(id: string) {
    const g = registry.get(id)
    const box = g ? solidBox(g) : null
    if (box && !box.isEmpty()) void controls.current?.fitToBox(box, true, { paddingTop: 0.4, paddingBottom: 0.4, paddingLeft: 0.4, paddingRight: 0.4 })
  }
  function goTo(view: 'camera' | Side | string) {
    const c = controls.current
    if (!c || !scene) return
    if (view === 'camera') return void c.setLookAt(...scene.camera.position, ...scene.camera.target, true)
    if (view in SIDES) {
      // Everything: the box around the objects not in a group (theirs holds their members).
      const box = new Box3()
      for (const o of objects) if (!o.parent) box.union(registry.get(o.id) ? solidBox(registry.get(o.id)!) : new Box3())
      return frameSide(c, box, view as Side, c.camera as PerspectiveCamera, true)
    }
    const v = scene.views.find((x) => x.id === view)
    if (v) void c.setLookAt(...v.position, ...v.target, true)
  }
  /** Where the camera is now and what it looks at. */
  function here() {
    const c = controls.current!
    const p = c.getPosition(new Vector3())
    const t = c.getTarget(new Vector3())
    return { position: [p.x, p.y, p.z].map(round) as Vec3, target: [t.x, t.y, t.z].map(round) as Vec3 }
  }

  const onReadyStage = useCallback(() => onReady?.(), [onReady])
  // The 3D view could not be drawn (no WebGL, or the browser took it away): said at once, never waited out.
  const [broken, setBroken] = useState<string | null>(null)
  useEffect(() => {
    if (!broken || !render) return
    ;(window as unknown as { __folioRender: unknown }).__folioRender = { checks: [`The 3D view could not be drawn: ${broken}`] }
    onReady?.()
  }, [broken, render, onReady])
  if (!scene) return <div className={cn('bg-background', render ? 'h-svh' : 'h-full')} />
  const members = (id: string) => objects.filter((o) => o.parent === id).length
  const threadsOn = (id: string) => threads.filter((t) => t.anchor.kind === 'part' && t.anchor.id === id && !t.resolved)
  const tool = 'flex items-center gap-0.5 rounded-lg border bg-background/90 p-0.5 shadow-sm backdrop-blur'
  // Labels and comment pins: HTML at points on objects, placed each frame by Stage.
  const pins = canComment ? threads.filter((t) => t.anchor.kind === 'part' && !t.resolved && objects.some((o) => o.id === (t.anchor as { id: string }).id)) : []
  const markers: Marker[] = [
    ...objects.filter((o) => o.label && !o.hidden).map((o) => ({ key: `label:${o.id}`, id: o.id, at: [0, topOf(o) + 0.12, 0] as Vec3 })),
    ...pins.map((t) => {
      const a = t.anchor as { id: string; at?: Vec3 }
      const o = objects.find((x) => x.id === a.id)!
      return { key: `pin:${t.id}`, id: a.id, at: a.at ?? ([0, topOf(o), 0] as Vec3) }
    }),
    ...(canComment && pick ? [{ key: 'pending', id: pick.id, at: pick.at }] : []),
  ]
  const place = (key: string) => (el: HTMLElement | null) => void (el ? markerEls.set(key, el) : markerEls.delete(key))
  const onDark = dark(scene.background)

  return (
    <div className={cn('relative min-h-0 overflow-hidden', render ? 'h-svh' : 'h-full')} style={{ background: scene.background }}>
      {broken ? (
        <div className="absolute inset-0 grid place-items-center p-6 text-center text-[13px] text-muted-foreground">
          <p className="max-w-sm">This 3D scene can't be drawn in this browser ({broken}). Reload the page, or open it in another browser.</p>
        </div>
      ) : (
      <DrawGuard onError={setBroken}>
      <Stage
        scene={scene}
        render={!!render}
        canEdit={canEdit}
        selected={open?.id ?? null}
        onPick={choose}
        mode={mode}
        onTransform={(id, t) => save(id, t)}
        markers={markers}
        markerEls={markerEls}
        controls={controls}
        registry={registry}
        initialView={initialView}
        onReady={onReadyStage}
        onHover={setHover}
        onLost={() => setBroken('the browser lost its WebGL drawing')}
      />
      </DrawGuard>
      )}

      <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden">
        {objects
          .filter((o) => o.label && !o.hidden)
          .map((o) => (
            <div key={o.id} ref={place(`label:${o.id}`)} className="invisible absolute top-0 left-0">
              <span className={cn('block -translate-x-1/2 -translate-y-full rounded-md px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap shadow-sm', onDark ? 'bg-zinc-900/85 text-zinc-100' : 'bg-white/90 text-zinc-900 ring-1 ring-black/5')}>{o.name}</span>
            </div>
          ))}
        {pins.map((t, i) => {
          const a = t.anchor as { id: string }
          const name = objects.find((o) => o.id === a.id)?.name ?? ''
          // On the object being moved, its pins let the gizmo under them take the drag (its comments are in its panel).
          const underGizmo = canEdit && selected === a.id
          return (
            <div key={t.id} ref={place(`pin:${t.id}`)} className="invisible absolute top-0 left-0">
              <button
                type="button"
                onClick={() => onFocusThread(t.id)}
                aria-label={`Open comment ${i + 1} on ${name}`}
                title={`${t.comments[0]?.author.name ?? ''}: ${t.comments[0]?.body ?? ''}`}
                tabIndex={underGizmo ? -1 : undefined}
                className={cn('grid size-6 -translate-y-full place-items-center rounded-full rounded-bl-none text-[10px] font-semibold text-white shadow-md ring-2 ring-white transition-transform hover:scale-110', underGizmo ? 'pointer-events-none opacity-60' : 'pointer-events-auto', t.id === activeThreadId && 'scale-110 ring-amber-300')}
                style={{ background: t.comments[0]?.author.color ?? '#71717a' }}
              >
                {(t.comments[0]?.author.name ?? '?').slice(0, 1).toUpperCase()}
              </button>
            </div>
          )
        })}
        {canComment && pick && (
          <div ref={place('pending')} data-scene-pick className="invisible absolute top-0 left-0">
            <span className="block size-6 -translate-y-full animate-pulse rounded-full rounded-bl-none border-2 border-dashed border-sky-500 bg-sky-500/20" />
          </div>
        )}
      </div>

      {!render && (
        <div className={cn('pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-start gap-2', open ? 'right-3 sm:right-[352px]' : 'right-3')}>
          <div className={cn(tool, 'pointer-events-auto')}>
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="ghost" size="sm" />}>
                <Camera /> Views <ChevronDown className="opacity-60" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-52">
                <DropdownMenuItem onClick={() => goTo('camera')}>Starting view</DropdownMenuItem>
                {scene.views.map((v) => (
                  <DropdownMenuItem key={v.id} onClick={() => goTo(v.id)}>
                    {v.name}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                {(Object.keys(SIDES) as Side[]).map((s) => (
                  <DropdownMenuItem key={s} onClick={() => goTo(s)} className="capitalize">
                    {s}
                  </DropdownMenuItem>
                ))}
                {canEdit && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => setNaming(true)}>Save this view…</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => void saveScene({ camera: { ...here(), fov: scene.camera.fov } }).then(() => toast.success('The scene now opens on this view'))}>Open on this view</DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="ghost" size="sm" aria-pressed={listOpen} className={cn(listOpen && 'bg-muted')} onClick={() => setListOpen((v) => !v)}>
              <ListTree /> Objects <span className="text-muted-foreground tabular-nums">{objects.length}</span>
            </Button>
            {scene.description && <About text={scene.description} />}
          </div>

          {canEdit && (
            <div className={cn(tool, 'pointer-events-auto')}>
              <AddMenu onShape={addShape} onModel={() => modelInput.current?.click()} />
              <input ref={modelInput} type="file" accept=".glb,.gltf,model/gltf-binary,model/gltf+json" hidden onChange={(e) => e.target.files?.[0] && void addModel(e.target.files[0])} />
              <SceneSettings scene={scene} onSave={saveScene} />
            </div>
          )}

          {canEdit && open && (
            <div className={cn(tool, 'pointer-events-auto')}>
              <ToggleGroup aria-label="What dragging the gizmo does" value={[mode]} onValueChange={(v) => v[0] && setMode(v[0] as GizmoMode)} size="sm">
                <ToggleGroupItem value="translate" aria-label="Move (W)" title="Move (W)">
                  <Move3d />
                </ToggleGroupItem>
                <ToggleGroupItem value="rotate" aria-label="Turn (E)" title="Turn (E)">
                  <Rotate3d />
                </ToggleGroupItem>
                <ToggleGroupItem value="scale" aria-label="Size (R)" title="Size (R)">
                  <Scale3d />
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          )}
        </div>
      )}

      {!render && listOpen && (
        <ObjectList objects={objects} selected={selected} onPick={(o) => choose({ id: o.id, name: o.name, at: [0, 0, 0] })} onFly={flyTo} onClose={() => setListOpen(false)} />
      )}

      {!render && objects.length === 0 && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
          <div className="pointer-events-auto flex max-w-sm flex-col items-center rounded-xl border bg-background/95 px-6 py-8 text-center shadow-sm">
            <Box className="size-7 text-sky-500" />
            <h3 className="mt-3 text-sm font-semibold">{canEdit ? 'An empty scene' : 'Nothing here yet'}</h3>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {canEdit ? 'Add shapes, text and lights, or a 3D model (GLB or glTF). Or ask an agent to build the scene.' : 'Someone who can edit adds objects to it.'}
            </p>
            {canEdit && (
              <div className="mt-4 flex gap-2">
                <AddMenu onShape={addShape} onModel={() => modelInput.current?.click()} outline />
                <Button size="sm" variant="outline" onClick={() => modelInput.current?.click()}>
                  <Upload /> 3D model
                </Button>
              </div>
            )}
          </div>
        </div>
      )}

      {!render && objects.length > 0 && (
        <p className="pointer-events-none absolute bottom-2.5 left-3 z-10 hidden text-[11px] text-muted-foreground/80 sm:block" style={{ color: dark(scene.background) ? '#a1a1aa' : undefined }}>
          Drag to turn · Scroll to zoom · Right-drag to move · Double-click an object to fly to it
        </p>
      )}

      {hover && !render && (
        <div className="pointer-events-none fixed z-50 rounded-md bg-zinc-900/90 px-2 py-1 text-[11px] font-medium text-white shadow" style={{ left: hover.x + 12, top: hover.y + 14 }}>
          {hover.name}
        </div>
      )}

      {open && !render && (
        <ObjectPanel
          key={open.id}
          object={open}
          spaceId={item.space_id}
          members={members(open.id)}
          canEdit={canEdit}
          threads={canComment ? threadsOn(open.id) : []}
          onFocusThread={onFocusThread}
          onSave={(change) => save(open.id, change)}
          onClose={() => choose(null)}
          onDuplicate={() => void duplicate(open)}
          onDelete={() => setDeleting(open)}
        />
      )}

      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete “{deleting?.name}”?</DialogTitle>
            <DialogDescription>{deleting && members(deleting.id) ? 'It is taken out of the scene for good, with everything in it.' : 'It is taken out of the scene for good.'}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const id = deleting!.id
                setDeleting(null)
                choose(null)
                api.del(`/items/${item.id}/scene/objects/${id}`).then(reload, failed)
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {naming && <NameView onClose={() => setNaming(false)} onSave={(name) => saveScene({ views: [...scene.views, { name, ...here() }] }).then(() => setNaming(false))} />}
    </div>
  )
}

/** The 3D view failed to start (no WebGL in this browser): it says why instead of leaving the page blank. */
class DrawGuard extends Component<{ onError: (why: string) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(err: Error) {
    this.props.onError(err.message || 'WebGL could not start')
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

const dark = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16)
  return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255) < 90
}

function AddMenu({ onShape, onModel, outline }: { onShape: (n: (typeof NEW)[number]) => void; onModel: () => void; outline?: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant={outline ? 'default' : 'ghost'} size="sm" />}>
        <Plus /> Add
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-48">
        {NEW.map((n) => {
          const Icon = ICONS[n.shape]
          return (
            <DropdownMenuItem key={n.shape} onClick={() => onShape(n)}>
              <Icon /> {SHAPE_NAMES[n.shape]}
            </DropdownMenuItem>
          )
        })}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onModel}>
          <Upload /> 3D model file…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The scene's background, ground, light and description. */
function SceneSettings({ scene, onSave }: { scene: SceneData; onSave: (change: Record<string, unknown>) => Promise<unknown> }) {
  const [description, setDescription] = useState(scene.description ?? '')
  useEffect(() => setDescription(scene.description ?? ''), [scene.description])
  const section = 'mb-1.5 text-[11px] font-medium text-muted-foreground'
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="sm" />}>
        <Settings2 /> Scene
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 gap-0 p-0">
        <div className="border-b px-4 py-3">
          <div className={section}>Background</div>
          <div className="flex flex-wrap items-center gap-1.5">
            {BACKGROUNDS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Background ${c}`}
                aria-pressed={scene.background === c}
                onClick={() => void onSave({ background: c })}
                className={cn('size-6 rounded-md ring-1 ring-black/10 ring-inset', scene.background === c && 'ring-2 ring-sky-500 ring-offset-1 ring-offset-background')}
                style={{ background: c }}
              />
            ))}
            <input type="color" aria-label="Another background" value={scene.background} onChange={(e) => void onSave({ background: e.target.value })} className="size-7 cursor-pointer rounded border bg-transparent p-0.5" />
          </div>
        </div>
        <div className="border-b px-4 py-3">
          <div className={section}>Ground</div>
          <ToggleGroup aria-label="Ground" value={[scene.ground]} onValueChange={(v) => v[0] && void onSave({ ground: v[0] })} variant="outline" size="sm">
            {(['shadow', 'grid', 'none'] as const).map((g) => (
              <ToggleGroupItem key={g} value={g} className="px-2.5 text-[12px] capitalize">
                {g}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className="border-b px-4 py-3">
          <div className={section}>Light</div>
          <ToggleGroup aria-label="Light" value={[scene.lighting]} onValueChange={(v) => v[0] && void onSave({ lighting: v[0] })} variant="outline" size="sm">
            {(['studio', 'daylight', 'night', 'none'] as const).map((g) => (
              <ToggleGroupItem key={g} value={g} className="px-2.5 text-[12px] capitalize">
                {g}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
        <div className="px-4 py-3">
          <div className={section}>Description</div>
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={() => description.trim() !== (scene.description ?? '') && void onSave({ description: description.trim() || null })}
            placeholder="What the scene shows and what to look at"
            className="min-h-16 resize-y text-[13px]"
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}

function About({ text }: { text: string }) {
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label="About this scene" />}>
        <Info />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 text-[13px] leading-relaxed whitespace-pre-wrap">
        {text}
      </PopoverContent>
    </Popover>
  )
}

/** The scene's objects, groups with their members under them: a click selects one, a double-click flies to it. */
function ObjectList({ objects, selected, onPick, onFly, onClose }: { objects: SceneObject[]; selected: string | null; onPick: (o: SceneObject) => void; onFly: (id: string) => void; onClose: () => void }) {
  const ids = new Set(objects.map((o) => o.id))
  const rows: Array<{ o: SceneObject; depth: number }> = []
  const walk = (parent: string | null, depth: number) => {
    for (const o of objects.filter((x) => (x.parent && ids.has(x.parent) ? x.parent : null) === parent)) {
      rows.push({ o, depth })
      walk(o.id, depth + 1)
    }
  }
  walk(null, 0)
  return (
    <div className="absolute top-14 left-3 z-10 flex max-h-[min(28rem,calc(100%-5rem))] w-60 flex-col rounded-lg border bg-background/95 shadow-sm backdrop-blur">
      <div className="flex h-9 shrink-0 items-center border-b px-3 text-[12px] font-medium">
        Objects
        <Button variant="ghost" size="icon-xs" className="ml-auto" aria-label="Close objects" onClick={onClose}>
          <X />
        </Button>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto p-1" aria-label="Objects">
        {rows.map(({ o, depth }) => {
          const Icon = ICONS[o.shape]
          return (
            <li key={o.id}>
              <button
                type="button"
                onClick={() => onPick(o)}
                onDoubleClick={() => onFly(o.id)}
                className={cn('flex w-full items-center gap-2 rounded-md py-1 pr-2 text-left text-[12.5px] hover:bg-muted', selected === o.id && 'bg-sky-50 text-sky-900 dark:bg-sky-950/40 dark:text-sky-100', o.hidden && 'text-muted-foreground')}
                style={{ paddingLeft: 8 + depth * 14 }}
              >
                <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{o.name}</span>
                {o.hidden ? <EyeOff className="size-3 shrink-0" /> : o.label ? <Eye className="size-3 shrink-0 text-muted-foreground/60" /> : null}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function NameView({ onClose, onSave }: { onClose: () => void; onSave: (name: string) => Promise<unknown> }) {
  const [name, setName] = useState('')
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Save this view</DialogTitle>
          <DialogDescription>People jump to it from Views.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) void onSave(name.trim())
          }}
          className="grid gap-3"
        >
          <Input autoFocus aria-label="Name" placeholder="The engine, From the door, Top down" value={name} onChange={(e) => setName(e.target.value)} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim()}>
              Save view
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
