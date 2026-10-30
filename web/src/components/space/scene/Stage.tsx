/**
 * The 3D part of a scene, drawn by three.js through React Three Fiber and drei: its objects (shapes, text, glTF
 * models, lights, groups), their materials and motion, the lighting and ground, the camera people turn, the
 * selected object's box and gizmo. Labels and comment pins are HTML over the canvas (in SceneView); each frame
 * this moves them to where their points on objects are on screen.
 */
import { Component, Fragment, type ReactNode, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Canvas, type ThreeEvent, useFrame, useThree } from '@react-three/fiber'
import { CameraControls, ContactShadows, Environment, Grid, Lightformer, Text, TransformControls, useGLTF, useTexture } from '@react-three/drei'
import * as THREE from 'three'
import type { SceneData, SceneObject, Vec3 } from '@/lib/api'

/** What a click on an object says: the object, and the point clicked on it in its own coordinates. */
export type Pick = { id: string; name: string; at: Vec3 }
export type GizmoMode = 'translate' | 'rotate' | 'scale'
/** The sides a scene is seen from, framing all of it. */
export const SIDES = { front: [0, 0.22, 1], back: [0, 0.22, -1], left: [-1, 0.22, 0], right: [1, 0.22, 0], top: [0, 1, 0.0001] } as const
export type Side = keyof typeof SIDES
/** Each object's three.js group (its own transform), by id: what the gizmo moves and the camera flies to. */
export type Registry = Map<string, THREE.Group>
/** An HTML mark at a point on an object (in its own coordinates): a label or a comment pin, by its key. */
export type Marker = { key: string; id: string; at: Vec3 }

const FONT = '/deck-fonts/inter/Inter-SemiBold.ttf'
const DRACO = '/draco/'
const NEUTRAL = '#d4d4d8'
const rad = (v: Vec3) => v.map((d) => (d * Math.PI) / 180) as Vec3
const round = (n: number) => Math.round(n * 1000) / 1000
/** A light's brightness at intensity 1, by kind (three.js's physical units). */
const BRIGHT = { point: 18, spot: 60, directional: 2.2 }

/** Whether an object is drawn: it and every group it is in are visible. */
const shown = (o: THREE.Object3D) => {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false
  return true
}

/** Light or dark, to draw the grid and labels in a color that reads on the background. */
const isDark = (hex: string) => {
  const c = new THREE.Color(hex)
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b < 0.35
}

export function Stage(props: {
  scene: SceneData
  render: boolean
  canEdit: boolean
  selected: string | null
  onPick: (pick: Pick | null) => void
  mode: GizmoMode
  onTransform: (id: string, t: { position: Vec3; rotation: Vec3; scale: Vec3 }) => void
  markers: Marker[]
  /** The HTML elements of the markers, by key: SceneView draws them, this places them. */
  markerEls: Map<string, HTMLElement>
  controls: React.RefObject<CameraControls | null>
  registry: Registry
  /** Where it opens: a side or a saved view's id (a screenshot from there), or its own camera. */
  initialView?: string
  onReady?: (checks: string[]) => void
  onHover: (h: { name: string; x: number; y: number } | null) => void
  /** The browser took the 3D drawing away (its WebGL context was lost). */
  onLost: () => void
}) {
  const { scene } = props
  // A click on the gizmo hits nothing of the scene's: it must not read as a click on empty space.
  const gizmoAt = useRef(0)
  return (
    <Canvas
      shadows="percentage"
      dpr={props.render ? 1 : [1, 2]}
      camera={{ position: scene.camera.position, fov: scene.camera.fov, near: 0.05, far: 4000 }}
      gl={{ preserveDrawingBuffer: props.render, antialias: true }}
      onPointerMissed={(e) => e.button === 0 && performance.now() - gizmoAt.current > 400 && props.onPick(null)}
      className="touch-none"
      // A hidden object (or one in a hidden group) is not there for the pointer: hits on it are dropped.
      onCreated={(s) => {
        s.setEvents({ filter: (hits) => hits.filter((h) => shown(h.object)) })
        s.gl.domElement.addEventListener('webglcontextlost', props.onLost)
      }}
    >
      <color attach="background" args={[scene.background]} />
      <Lighting preset={scene.lighting} />
      <Contents {...props} gizmoAt={gizmoAt} />
    </Canvas>
  )
}

function Contents({ scene, render, canEdit, selected, onPick, mode, onTransform, markers, markerEls, controls, registry, initialView, onReady, onHover, gizmoAt }: Parameters<typeof Stage>[0] & { gizmoAt: React.RefObject<number> }) {
  const root = useRef<THREE.Group>(null)
  const failed = useRef(new Map<string, string>())
  const [, bump] = useState(0)
  const kids = useMemo(() => {
    const ids = new Set(scene.objects.map((o) => o.id))
    const by = new Map<string | null, SceneObject[]>()
    for (const o of scene.objects) {
      const p = o.parent && ids.has(o.parent) ? o.parent : null
      by.set(p, [...(by.get(p) ?? []), o])
    }
    return by
  }, [scene.objects])
  const size = useMemo(() => Math.max(8, ...scene.objects.map((o) => Math.hypot(o.position[0], o.position[2]) * 2 + 4)), [scene.objects])
  const dark = isDark(scene.background)
  const node = (o: SceneObject): ReactNode => (
    <Node
      key={o.id}
      o={o}
      kids={kids.get(o.id) ?? []}
      node={node}
      render={render}
      canEdit={canEdit}
      onPick={onPick}
      onHover={onHover}
      registry={registry}
      controls={controls}
      onFail={(why) => {
        failed.current.set(o.id, why)
        bump((n) => n + 1)
      }}
    />
  )
  const target = selected ? registry.get(selected) : undefined

  return (
    <>
      <CameraControls ref={controls} makeDefault smoothTime={0.35} maxDistance={2000} minDistance={0.1} />
      {/* In the page each object loads on its own; for a screenshot the scene waits for all of them, then Opening runs. */}
      <Suspense fallback={null}>
        <group ref={root}>{(kids.get(null) ?? []).map(node)}</group>
        {/*
         * Soft shadows on the ground, drawn from a camera looking up from it. It sits just under y = 0: drei blurs
         * them on a plane at y = 0, which its camera only sees from below. For a screenshot they are drawn once,
         * so here, after every object has loaded.
         */}
        {scene.ground !== 'none' && (
          <ContactShadows position={[0, -0.001, 0]} scale={size} far={size / 2} blur={2.2} opacity={dark ? 0.6 : 0.42} resolution={1024} color="#000000" frames={render ? 1 : Infinity} />
        )}
        <Opening scene={scene} root={root} controls={controls} initialView={initialView} render={render} failed={failed} onReady={onReady} />
      </Suspense>
      <Markers markers={markers} els={markerEls} registry={registry} />
      {scene.ground === 'grid' && (
        <Grid
          position={[0, 0.001, 0]}
          infiniteGrid
          cellSize={0.5}
          sectionSize={2.5}
          fadeDistance={size * 3}
          fadeStrength={1.5}
          cellThickness={0.6}
          sectionThickness={1}
          cellColor={dark ? '#334155' : '#d4d4d8'}
          sectionColor={dark ? '#475569' : '#a1a1aa'}
        />
      )}
      {target && !render && <SelectionBox target={target} />}
      {target && canEdit && (
        <TransformControls
          object={target}
          mode={mode}
          size={0.75}
          rotationSnap={Math.PI / 36}
          onMouseDown={() => (gizmoAt.current = performance.now())}
          onMouseUp={() => {
            gizmoAt.current = performance.now()
            const id = selected!
            onTransform(id, {
              position: target.position.toArray().map(round) as Vec3,
              rotation: [target.rotation.x, target.rotation.y, target.rotation.z].map((r) => round((r * 180) / Math.PI)) as Vec3,
              scale: target.scale.toArray().map(round) as Vec3,
            })
          }}
        />
      )}
    </>
  )
}

/**
 * Where the camera starts: the scene's own camera, a saved view, or a side framing everything. For a
 * screenshot, it then says what it sees: objects under the ground, out of view or too small, and files that
 * did not load (window.__folioRender, read by the server).
 */
function Opening({ scene, root, controls, initialView, render, failed, onReady }: {
  scene: SceneData
  root: React.RefObject<THREE.Group | null>
  controls: React.RefObject<CameraControls | null>
  initialView?: string
  render: boolean
  failed: React.RefObject<Map<string, string>>
  onReady?: (checks: string[]) => void
}) {
  const { camera, size, gl, scene: three } = useThree()
  const done = useRef(false)
  /** The camera at once on a side, a saved view (by id or name), or the scene's own camera. */
  const aim = (c: CameraControls, at: THREE.Object3D, look?: string) => {
    const view = look ? scene.views.find((v) => v.id === look || v.name.toLowerCase() === look.toLowerCase()) : undefined
    if (look && look in SIDES) frameSide(c, solidBox(at), look as Side, camera as THREE.PerspectiveCamera, false)
    else if (view) void c.setLookAt(...view.position, ...view.target, false)
    else void c.setLookAt(...scene.camera.position, ...scene.camera.target, false)
  }
  useEffect(() => {
    let frames = 0
    let raf = 0
    // Models and pictures load in Suspense; wait until the scene has drawn twice after they did.
    const tick = () => {
      const c = controls.current
      if (!c || !root.current) return void (raf = requestAnimationFrame(tick))
      if (frames === 0) aim(c, root.current, initialView)
      frames++
      if (frames < 4) return void (raf = requestAnimationFrame(tick))
      if (done.current) return
      done.current = true
      gl.render(three, camera)
      const checks = render ? seen(root.current, camera, size, scene, initialView, failed.current) : []
      if (render) {
        const w = window as unknown as { __folioRender: unknown; __folioShow: (p: { view?: string }) => Promise<{ checks: string[] }> }
        w.__folioRender = { checks }
        // The server's next side, from this same page (its shaders already compiled): aim, draw, say what it sees.
        w.__folioShow = async ({ view }) => {
          aim(c, root.current!, view)
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))
          gl.render(three, camera)
          return { checks: seen(root.current!, camera, size, scene, view, failed.current) }
        }
      }
      onReady?.(checks)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/** The camera on one side of what is in `box`, far enough back to see all of it. */
export function frameSide(c: CameraControls, box: THREE.Box3, side: Side, camera: THREE.PerspectiveCamera, smooth: boolean) {
  if (box.isEmpty()) return
  const sphere = box.getBoundingSphere(new THREE.Sphere())
  const fov = (Math.min(camera.fov, camera.fov * camera.aspect) * Math.PI) / 180
  const dist = (sphere.radius / Math.sin(fov / 2)) * 1.05
  const dir = new THREE.Vector3(...SIDES[side]).normalize()
  const p = sphere.center.clone().addScaledVector(dir, dist)
  void c.setLookAt(p.x, p.y, p.z, sphere.center.x, sphere.center.y, sphere.center.z, smooth)
}

/** The box around what is drawn: objects, not lights, labels or pins. */
export function solidBox(root: THREE.Object3D) {
  const box = new THREE.Box3()
  root.updateWorldMatrix(true, true)
  root.traverseVisible((m) => {
    if ((m as THREE.Mesh).isMesh && !m.userData.helper) box.expandByObject(m, false)
  })
  return box
}

/** What the camera sees that people would want fixed, named. */
function seen(root: THREE.Group, camera: THREE.Camera, size: { width: number; height: number }, scene: SceneData, view: string | undefined, failed: Map<string, string>): string[] {
  const names = new Map(scene.objects.map((o) => [o.id, o]))
  const path = (id: string) => {
    const out: string[] = []
    for (let o = names.get(id); o; o = o.parent ? names.get(o.parent) : undefined) out.unshift(o.name)
    return out.join(' › ')
  }
  camera.updateMatrixWorld()
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  const under: string[] = []
  const out: string[] = []
  const tiny: string[] = []
  root.traverseVisible((g) => {
    const id = g.userData.objectId as string | undefined
    const o = id ? names.get(id) : undefined
    if (!o || o.shape === 'group' || o.shape === 'light') return
    const box = new THREE.Box3()
    g.traverseVisible((m) => {
      if ((m as THREE.Mesh).isMesh && !m.userData.helper && ownerOf(m) === id) box.expandByObject(m, false)
    })
    if (box.isEmpty()) return
    if (scene.ground !== 'none' && box.min.y < -0.01) under.push(`${path(o.id)} (its bottom is at y = ${round(box.min.y)})`)
    if (!frustum.intersectsBox(box)) out.push(path(o.id))
    else {
      const pts = [box.min, box.max, new THREE.Vector3(box.min.x, box.max.y, box.min.z), new THREE.Vector3(box.max.x, box.min.y, box.max.z)].map((p) => p.clone().project(camera))
      const w = (Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x))) * (size.width / 2)
      const h = (Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y))) * (size.height / 2)
      if (Math.max(w, h) < 6) tiny.push(path(o.id))
    }
  })
  // What people see first is the scene's own camera: what it misses, or shows as a speck, is named. (A side
  // frames everything at once, and a saved view is meant to show only part.)
  const own = !view || view === 'camera'
  const checks: string[] = []
  if (under.length) checks.push(`Under the ground (y = 0 is the ground; an object's position is its center): ${under.join('; ')}.`)
  if (own && out.length) checks.push(`Out of view from its camera: ${out.join(', ')}.`)
  if (own && tiny.length) checks.push(`Too small to see from its camera: ${tiny.join(', ')}.`)
  for (const [id, why] of failed) checks.push(`${path(id)} did not load: ${why}`)
  return checks
}

/** The object a mesh belongs to: the nearest group up its parents that is an object's. */
function ownerOf(m: THREE.Object3D): string | undefined {
  for (let p: THREE.Object3D | null = m; p; p = p.parent) if (p.userData.objectId) return p.userData.objectId as string
}

function SelectionBox({ target }: { target: THREE.Object3D }) {
  const helper = useMemo(() => {
    const h = new THREE.BoxHelper(target, '#0ea5e9')
    h.userData.helper = true
    return h
  }, [target])
  useFrame(() => helper.update())
  useEffect(() => () => helper.dispose(), [helper])
  return <primitive object={helper} />
}

/** One object: its own transform (outer), its motion (inner), its body, its label and pins, and its members. */
function Node({ o, kids, node, render, canEdit, onPick, onHover, registry, controls, onFail }: {
  o: SceneObject
  kids: SceneObject[]
  node: (o: SceneObject) => ReactNode
  render: boolean
  canEdit: boolean
  onPick: (pick: Pick | null) => void
  onHover: (h: { name: string; x: number; y: number } | null) => void
  registry: Registry
  controls: React.RefObject<CameraControls | null>
  onFail: (why: string) => void
}) {
  const outer = useRef<THREE.Group>(null)
  const inner = useRef<THREE.Group>(null)
  const target = useMemo(() => new THREE.Object3D(), [])
  useLayoutEffect(() => {
    if (!outer.current) return
    registry.set(o.id, outer.current)
    return () => void registry.delete(o.id)
  }, [o.id, registry])

  // Motion moves the inner group, so what is saved (the outer one) stays put.
  useEffect(() => {
    const g = inner.current
    if (g && !o.motion) {
      g.position.set(0, 0, 0)
      g.rotation.set(0, 0, 0)
      g.scale.set(1, 1, 1)
    }
  }, [o.motion])
  useFrame(({ clock }) => {
    const g = inner.current
    if (!g || !o.motion || render) return
    const t = clock.elapsedTime * (o.speed ?? 1)
    if (o.motion === 'spin') g.rotation[o.axis ?? 'y'] = (t * Math.PI * 2) / 6
    else if (o.motion === 'float') g.position.y = Math.sin(t * 1.6) * 0.08
    else g.scale.setScalar(1 + Math.sin(t * 2.6) * 0.05)
  })

  const pick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta > 4 || !inner.current) return
    const at = inner.current.worldToLocal(e.point.clone()).toArray().map(round) as Vec3
    onPick({ id: o.id, name: o.name, at })
  }
  const interactive = !render && (o.shape !== 'light' || canEdit)

  return (
    <>
      <group
        ref={outer}
        position={o.position}
        rotation={rad(o.rotation)}
        scale={o.scale}
        visible={!o.hidden}
        userData={{ objectId: o.id }}
        onClick={interactive ? pick : undefined}
        onDoubleClick={
          interactive
            ? (e) => {
                e.stopPropagation()
                const box = outer.current ? solidBox(outer.current) : null
                if (box && !box.isEmpty() && controls.current) void controls.current.fitToBox(box, true, { paddingTop: 0.4, paddingBottom: 0.4, paddingLeft: 0.4, paddingRight: 0.4 })
              }
            : undefined
        }
        onPointerOver={interactive ? (e) => (e.stopPropagation(), (document.body.style.cursor = 'pointer')) : undefined}
        onPointerMove={interactive ? (e) => (e.stopPropagation(), onHover({ name: o.name, x: e.nativeEvent.clientX, y: e.nativeEvent.clientY })) : undefined}
        onPointerOut={interactive ? () => ((document.body.style.cursor = ''), onHover(null)) : undefined}
      >
        <group ref={inner}>
          <Guard onFail={onFail}>
            <Loads render={render}>
              <Body o={o} editing={canEdit && !render} target={target} />
            </Loads>
          </Guard>
          {kids.map(node)}
        </group>
      </group>
      {/* A spot or sun light shines at its target: a point in the same space as the light's position. */}
      {o.shape === 'light' && o.light !== 'point' && <primitive object={target} position={o.target ?? [0, 0, 0]} />}
    </>
  )
}

/**
 * Each frame, every marker's HTML element goes to where its point is on screen (hidden when the point is
 * behind the camera, or its object is hidden): one layer of HTML for all labels and pins, none per object.
 */
function Markers({ markers, els, registry }: { markers: Marker[]; els: Map<string, HTMLElement>; registry: Registry }) {
  const { camera, size } = useThree()
  const v = useMemo(() => new THREE.Vector3(), [])
  useFrame(() => {
    for (const m of markers) {
      const el = els.get(m.key)
      if (!el) continue
      // The inner group: what moves with the object's motion, the space its points are in.
      const g = registry.get(m.id)?.children[0]
      let shown = !!g
      for (let p: THREE.Object3D | null | undefined = g; p && shown; p = p.parent) shown = p.visible
      if (shown) {
        v.set(...m.at)
        g!.localToWorld(v).project(camera)
        shown = v.z < 1
      }
      el.style.visibility = shown ? 'visible' : 'hidden'
      if (shown) el.style.transform = `translate3d(${((v.x + 1) / 2) * size.width}px, ${((1 - v.y) / 2) * size.height}px, 0)`
    }
  })
  return null
}

/** In the page an object shows when it has loaded; for a screenshot it holds up the whole scene until then. */
function Loads({ render, children }: { render: boolean; children: ReactNode }) {
  return render ? <Fragment>{children}</Fragment> : <Suspense fallback={null}>{children}</Suspense>
}

/** How far above its center an object's top is (its label and a pin on it as a whole go there). */
export function topOf(o: SceneObject): number {
  switch (o.shape) {
    case 'box':
    case 'cylinder':
    case 'cone':
    case 'model':
      return (o.height ?? 1) / 2
    case 'sphere':
      return o.radius ?? 0.5
    case 'torus':
      return (o.radius ?? 0.5) + (o.tube ?? 0.15)
    case 'capsule':
      return (o.length ?? 0.5) / 2 + (o.radius ?? 0.25)
    case 'text':
      return (o.height ?? 0.3) / 2
    case 'light':
      return 0.1
    default:
      return 0
  }
}

/** What the object is: a mesh of its shape, text, a model, or a light. */
function Body({ o, editing, target }: { o: SceneObject; editing: boolean; target: THREE.Object3D }) {
  switch (o.shape) {
    case 'group':
      return null
    case 'light': {
      const color = o.color ?? '#ffffff'
      const i = o.intensity ?? 1
      return (
        <>
          {o.light === 'spot' ? (
            <spotLight position={[0, 0, 0]} target={target} color={color} intensity={BRIGHT.spot * i} angle={0.55} penumbra={0.45} decay={2} distance={0} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0005} />
          ) : o.light === 'directional' ? (
            <directionalLight position={[0, 0, 0]} target={target} color={color} intensity={BRIGHT.directional * i} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0005} shadow-camera-left={-20} shadow-camera-right={20} shadow-camera-top={20} shadow-camera-bottom={-20} shadow-camera-far={200} />
          ) : (
            <pointLight color={color} intensity={BRIGHT.point * i} decay={2} distance={0} />
          )}
          {/* Editors see where a light is, to select it; no one else does. */}
          {editing && (
            <mesh userData={{ helper: true }}>
              <sphereGeometry args={[0.09, 16, 12]} />
              <meshBasicMaterial color={color} toneMapped={false} />
            </mesh>
          )}
        </>
      )
    }
    case 'text':
      return (
        <Text font={FONT} fontSize={o.height ?? 0.3} lineHeight={1} anchorX="center" anchorY="middle" maxWidth={20} textAlign="center" castShadow>
          {o.text ?? ''}
          <meshStandardMaterial color={o.color ?? '#18181b'} emissive={o.emissive ?? '#000000'} emissiveIntensity={o.emissive_intensity ?? 1} transparent={(o.opacity ?? 1) < 1} opacity={o.opacity ?? 1} side={THREE.DoubleSide} />
        </Text>
      )
    case 'model':
      return o.model ? <Model url={o.model} height={o.height} /> : null
    default:
      return (
        <mesh castShadow receiveShadow rotation={o.shape === 'plane' ? [-Math.PI / 2, 0, 0] : [0, 0, 0]}>
          <Geometry o={o} />
          {o.image ? <TexturedLook o={o} url={o.image} /> : <Look o={o} />}
        </mesh>
      )
  }
}

function Geometry({ o }: { o: SceneObject }) {
  switch (o.shape) {
    case 'box':
      return <boxGeometry args={[o.width ?? 1, o.height ?? 1, o.depth ?? 1]} />
    case 'sphere':
      return <sphereGeometry args={[o.radius ?? 0.5, 64, 32]} />
    case 'cylinder':
      return <cylinderGeometry args={[o.radius_top ?? o.radius ?? 0.5, o.radius ?? 0.5, o.height ?? 1, 64]} />
    case 'cone':
      return <coneGeometry args={[o.radius ?? 0.5, o.height ?? 1, 64]} />
    case 'torus':
      return <torusGeometry args={[o.radius ?? 0.5, o.tube ?? 0.15, 32, 96]} />
    case 'plane':
      return <planeGeometry args={[o.width ?? 1, o.depth ?? 1]} />
    case 'capsule':
      return <capsuleGeometry args={[o.radius ?? 0.25, o.length ?? 0.5, 12, 32]} />
    default:
      return null
  }
}

function Look({ o, map }: { o: SceneObject; map?: THREE.Texture }) {
  const opacity = o.opacity ?? 1
  return (
    <meshStandardMaterial
      color={o.color ?? (map ? '#ffffff' : NEUTRAL)}
      map={map ?? null}
      metalness={o.metalness ?? 0}
      roughness={o.roughness ?? 0.5}
      transparent={opacity < 1}
      opacity={opacity}
      depthWrite={opacity >= 1}
      emissive={o.emissive ?? '#000000'}
      emissiveIntensity={o.emissive_intensity ?? 1}
      wireframe={!!o.wireframe}
      side={o.shape === 'plane' ? THREE.DoubleSide : THREE.FrontSide}
    />
  )
}

function TexturedLook({ o, url }: { o: SceneObject; url: string }) {
  const map = useTexture(url)
  useLayoutEffect(() => {
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 8
    map.needsUpdate = true
  }, [map])
  return <Look o={o} map={map} />
}

/** A glTF model, centered on its object's position and scaled to its height when one is given. */
function Model({ url, height }: { url: string; height?: number }) {
  const { scene } = useGLTF(url, DRACO)
  const { copy, k } = useMemo(() => {
    const c = scene.clone(true)
    c.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) m.castShadow = m.receiveShadow = true
    })
    c.updateWorldMatrix(true, true)
    const box = new THREE.Box3().setFromObject(c)
    c.position.sub(box.getCenter(new THREE.Vector3()))
    const tall = box.getSize(new THREE.Vector3()).y
    return { copy: c, k: height && tall > 0 ? height / tall : 1 }
  }, [scene, height])
  return (
    <group scale={k}>
      <primitive object={copy} />
    </group>
  )
}

/** A model or picture that fails to load is reported, and the rest of the scene still draws. */
class Guard extends Component<{ onFail: (why: string) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch(err: Error) {
    this.props.onFail(err.message || 'it could not be read')
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

/** The scene's light: soft studio light, sun and sky, a dim night, or only its own lights. */
function Lighting({ preset }: { preset: SceneData['lighting'] }) {
  if (preset === 'none') return null
  if (preset === 'night') {
    return (
      <>
        <hemisphereLight args={['#1e3a8a', '#020617', 0.35]} />
        <ambientLight intensity={0.06} color="#93c5fd" />
      </>
    )
  }
  const day = preset === 'daylight'
  return (
    <>
      {day ? <hemisphereLight args={['#dbeafe', '#e7e5e4', 1.1]} /> : <ambientLight intensity={0.25} />}
      <directionalLight
        position={day ? [9, 14, 6] : [5, 9, 6]}
        intensity={day ? 2.6 : 1.5}
        color={day ? '#fff7ed' : '#ffffff'}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={20}
        shadow-camera-bottom={-20}
        shadow-camera-far={120}
      />
      {/* Reflections from soft light panels around the scene, made here (no files fetched). */}
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={day ? 1.2 : 2} position={[0, 5, -9]} scale={[10, 5, 1]} />
        <Lightformer form="rect" intensity={day ? 0.8 : 1.2} position={[-6, 2, 1]} rotation-y={Math.PI / 2} scale={[20, 3, 1]} />
        <Lightformer form="rect" intensity={day ? 0.8 : 1.2} position={[6, 2, 1]} rotation-y={-Math.PI / 2} scale={[20, 3, 1]} />
        <Lightformer form="ring" intensity={day ? 1.5 : 2.2} position={[0, 9, 0]} rotation-x={Math.PI / 2} scale={6} />
      </Environment>
    </>
  )
}
