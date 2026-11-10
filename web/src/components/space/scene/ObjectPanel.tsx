/**
 * An open object of a 3D scene, beside the scene: its name and notes for everyone; for editors also its
 * size, place, turn and scale, its look (color, metal, roughness, see-through, glow, a picture on it), its
 * light, its motion and whether it is shown — each saved as it changes.
 */
import { useEffect, useRef, useState } from 'react'
import { Copy, ImagePlus, MessageSquare, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { api, type SceneObject, type SceneShape, type Thread, type Vec3 } from '@/lib/api'
import { cn } from '@/lib/utils'

export const SHAPE_NAMES: Record<SceneShape, string> = { box: 'Box', sphere: 'Sphere', cylinder: 'Cylinder', cone: 'Cone', torus: 'Ring', plane: 'Plane', capsule: 'Capsule', text: 'Text', model: '3D model', light: 'Light', group: 'Group' }
/** Each shape's size fields, with how people read them. */
const SIZES: Record<SceneShape, Array<[keyof SceneObject, string, number]>> = {
  box: [['width', 'Width', 1], ['height', 'Height', 1], ['depth', 'Depth', 1]],
  sphere: [['radius', 'Radius', 0.5]],
  cylinder: [['radius', 'Radius', 0.5], ['radius_top', 'Top radius', 0.5], ['height', 'Height', 1]],
  cone: [['radius', 'Radius', 0.5], ['height', 'Height', 1]],
  torus: [['radius', 'Radius', 0.5], ['tube', 'Thickness', 0.15]],
  plane: [['width', 'Width', 1], ['depth', 'Depth', 1]],
  capsule: [['radius', 'Radius', 0.25], ['length', 'Length', 0.5]],
  text: [['height', 'Letter size', 0.3]],
  model: [['height', 'Height', 0]],
  light: [],
  group: [],
}
/** Colors offered at a click; any other is picked from the color well. */
const SWATCHES = ['#f4f4f5', '#a1a1aa', '#3f3f46', '#18181b', '#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899']
const SOLIDS: SceneShape[] = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'plane', 'capsule']

export function ObjectPanel({ object: o, spaceId, members, canEdit, threads, onFocusThread, onSave, onClose, onDuplicate, onDelete }: {
  object: SceneObject
  spaceId: string
  /** How many objects the group holds. */
  members: number
  canEdit: boolean
  threads: Thread[]
  onFocusThread: (id: string) => void
  onSave: (change: Record<string, unknown>) => void
  onClose: () => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  const solid = SOLIDS.includes(o.shape)
  const picture = useRef<HTMLInputElement>(null)
  async function addPicture(file: File) {
    const form = new FormData()
    form.append('file', file)
    try {
      const { url } = await api.post<{ url: string }>(`/spaces/${spaceId}/uploads`, form)
      onSave({ image: url })
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  return (
    <aside data-ask-avoid className="absolute inset-y-0 right-0 z-20 flex w-[340px] max-w-full flex-col border-l bg-background shadow-[-12px_0_32px_-12px_rgb(0_0_0/0.18)]">
      <div className="flex h-10 shrink-0 items-center gap-1.5 border-b px-3">
        <span className="truncate text-[12px] text-muted-foreground">
          {SHAPE_NAMES[o.shape]}
          {o.shape === 'group' ? ` · ${members} ${members === 1 ? 'object' : 'objects'}` : ''}
        </span>
        <div className="ml-auto flex items-center">
          {canEdit && (
            <>
              <Button variant="ghost" size="icon-xs" aria-label="Duplicate" title="Duplicate" onClick={onDuplicate}>
                <Copy />
              </Button>
              <Button variant="ghost" size="icon-xs" aria-label="Delete" title="Delete" onClick={onDelete}>
                <Trash2 />
              </Button>
            </>
          )}
          <Button variant="ghost" size="icon-xs" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-6">
        <Line value={o.name} label="Name" placeholder={SHAPE_NAMES[o.shape]} readOnly={!canEdit} onCommit={(name) => onSave({ name })} className="h-auto px-2 py-1 text-[19px] leading-snug font-semibold" />
        {threads.length > 0 && (
          <button type="button" onClick={() => onFocusThread(threads[0].id)} className="mt-1.5 ml-2 inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
            <MessageSquare className="size-3" /> {threads.length} {threads.length === 1 ? 'comment' : 'comments'}
          </button>
        )}
        <Notes value={o.notes ?? ''} readOnly={!canEdit} onCommit={(notes) => onSave({ notes: notes || null })} />

        {canEdit && (
          <>
            {o.shape === 'text' && (
              <Section title="Text">
                <Line value={o.text ?? ''} label="Text" placeholder="What it says" readOnly={false} onCommit={(text) => text && onSave({ text })} className="border" />
              </Section>
            )}
            {SIZES[o.shape].length > 0 && (
              <Section title={o.shape === 'model' ? 'Size (meters; height 0 keeps its own)' : 'Size (meters)'}>
                <div className="grid grid-cols-3 gap-1.5">
                  {SIZES[o.shape].map(([key, label, fallback]) => (
                    <Num key={key} label={label} value={(o[key] as number | undefined) ?? fallback} min={0} step={0.05} onCommit={(n) => onSave({ [key]: n > 0 ? n : null })} />
                  ))}
                </div>
              </Section>
            )}
            <Section title="Place (meters)">
              <Vec value={o.position} step={0.1} onCommit={(position) => onSave({ position })} />
            </Section>
            <Section title="Turn (degrees)">
              <Vec value={o.rotation} step={5} onCommit={(rotation) => onSave({ rotation })} />
            </Section>
            <Section title="Scale">
              <Vec value={o.scale} step={0.1} onCommit={(scale) => scale.every((n) => n !== 0) && onSave({ scale })} />
            </Section>

            {(solid || o.shape === 'text' || o.shape === 'light') && (
              <Section title={o.shape === 'light' ? 'Light color' : 'Color'}>
                <ColorPick value={o.color} fallback={o.shape === 'light' ? '#ffffff' : o.shape === 'text' ? '#18181b' : '#d4d4d8'} onPick={(color) => onSave({ color })} />
              </Section>
            )}
            {solid && (
              <Section title="Surface">
                <div className="grid grid-cols-3 gap-1.5">
                  <Num label="Metal" value={o.metalness ?? 0} min={0} max={1} step={0.1} onCommit={(n) => onSave({ metalness: n })} />
                  <Num label="Rough" value={o.roughness ?? 0.5} min={0} max={1} step={0.1} onCommit={(n) => onSave({ roughness: n })} />
                  <Num label="Opacity" value={o.opacity ?? 1} min={0} max={1} step={0.1} onCommit={(n) => onSave({ opacity: n })} />
                </div>
                <div className="mt-2 flex items-center gap-2 text-[12px]">
                  {o.image ? (
                    <>
                      <img src={o.image} alt="" className="size-8 rounded border object-cover" />
                      <span className="text-muted-foreground">Picture on it</span>
                      <Button variant="ghost" size="xs" className="ml-auto" onClick={() => onSave({ image: null })}>
                        Remove
                      </Button>
                    </>
                  ) : (
                    <Button variant="outline" size="xs" onClick={() => picture.current?.click()}>
                      <ImagePlus /> Put a picture on it
                    </Button>
                  )}
                  <input ref={picture} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && void addPicture(e.target.files[0])} />
                </div>
              </Section>
            )}
            {(solid || o.shape === 'text') && (
              <Section title="Glow">
                <div className="flex items-center gap-2">
                  <Switch checked={!!o.emissive} aria-label="Glow" onCheckedChange={(on) => onSave({ emissive: on ? (o.color ?? '#ffffff') : null })} />
                  {o.emissive && (
                    <>
                      <input type="color" aria-label="Glow color" value={o.emissive} onChange={(e) => onSave({ emissive: e.target.value })} className="size-7 cursor-pointer rounded border bg-transparent p-0.5" />
                      <div className="w-24">
                        <Num label="Strength" value={o.emissive_intensity ?? 1} min={0} max={20} step={0.5} onCommit={(n) => onSave({ emissive_intensity: n })} />
                      </div>
                    </>
                  )}
                </div>
              </Section>
            )}
            {o.shape === 'light' && (
              <Section title="Light">
                <div className="grid grid-cols-2 gap-1.5">
                  <Select value={o.light ?? 'point'} onValueChange={(v) => onSave({ light: v })}>
                    <SelectTrigger size="sm" aria-label="Kind of light" className="w-full">
                      <SelectValue>{(v: string) => ({ point: 'Bulb', spot: 'Spotlight', directional: 'Sun' })[v] ?? v}</SelectValue>
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false}>
                      <SelectItem value="point">Bulb</SelectItem>
                      <SelectItem value="spot">Spotlight</SelectItem>
                      <SelectItem value="directional">Sun</SelectItem>
                    </SelectContent>
                  </Select>
                  <Num label="Brightness" value={o.intensity ?? 1} min={0} max={100} step={0.25} onCommit={(n) => onSave({ intensity: n })} />
                </div>
                {o.light && o.light !== 'point' && (
                  <div className="mt-2">
                    <div className="mb-1 text-[11px] text-muted-foreground">Shines at</div>
                    <Vec value={o.target ?? [0, 0, 0]} step={0.25} onCommit={(target) => onSave({ target })} />
                  </div>
                )}
              </Section>
            )}
            <Section title="Motion">
              <div className="grid grid-cols-2 gap-1.5">
                <Select value={o.motion ?? 'none'} onValueChange={(v) => onSave(v === 'none' ? { motion: null } : { motion: v })}>
                  <SelectTrigger size="sm" aria-label="Motion" className="w-full">
                    <SelectValue>{(v: string) => ({ none: 'None', spin: 'Spin', float: 'Float', pulse: 'Pulse' })[v] ?? v}</SelectValue>
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectItem value="none">None</SelectItem>
                    <SelectItem value="spin">Spin</SelectItem>
                    <SelectItem value="float">Float</SelectItem>
                    <SelectItem value="pulse">Pulse</SelectItem>
                  </SelectContent>
                </Select>
                {o.motion && <Num label="Speed" value={o.speed ?? 1} min={0.1} max={20} step={0.25} onCommit={(n) => n > 0 && onSave({ speed: n })} />}
              </div>
            </Section>
            <Section title="Show">
              <label className="flex items-center justify-between py-1 text-[13px]">
                Its name beside it
                <Switch checked={!!o.label} onCheckedChange={(on) => onSave({ label: on })} />
              </label>
              <label className="flex items-center justify-between py-1 text-[13px]">
                Hidden
                <Switch checked={!!o.hidden} onCheckedChange={(on) => onSave({ hidden: on })} />
              </label>
            </Section>
          </>
        )}
      </div>
    </aside>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-4 border-t pt-3">
      <h3 className="mb-2 text-[11px] font-medium text-muted-foreground">{title}</h3>
      {children}
    </section>
  )
}

/** A number typed in: saved when it loses focus or on Enter; Escape leaves it as it was. */
function Num({ label, value, min, max, step, onCommit }: { label: string; value: number; min?: number; max?: number; step: number; onCommit: (n: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => {
    const n = Number(text)
    if (text.trim() === '' || !Number.isFinite(n) || (min !== undefined && n < min) || (max !== undefined && n > max)) return setText(String(value))
    if (n !== value) onCommit(Math.round(n * 1000) / 1000)
  }
  return (
    <label className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[10.5px] text-muted-foreground">{label}</span>
      <input
        type="number"
        inputMode="decimal"
        value={text}
        min={min}
        max={max}
        step={step}
        aria-label={label}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            setText(String(value))
            e.currentTarget.blur()
          }
        }}
        className="h-7 w-full min-w-0 rounded-md border bg-transparent px-1.5 text-[12px] tabular-nums outline-none focus:ring-1 focus:ring-ring"
      />
    </label>
  )
}

function Vec({ value, step, onCommit }: { value: Vec3; step: number; onCommit: (v: Vec3) => void }) {
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {(['X', 'Y', 'Z'] as const).map((axis, i) => (
        <Num key={axis} label={axis} value={value[i]} step={step} onCommit={(n) => onCommit(value.map((v, j) => (j === i ? n : v)) as Vec3)} />
      ))}
    </div>
  )
}

function ColorPick({ value, fallback, onPick }: { value?: string; fallback: string; onPick: (color: string) => void }) {
  const current = value ?? fallback
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {SWATCHES.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={c}
          aria-pressed={current === c}
          onClick={() => onPick(c)}
          className={cn('size-5 rounded-full ring-1 ring-black/10 ring-inset', current === c && 'ring-2 ring-sky-500 ring-offset-1 ring-offset-background')}
          style={{ background: c }}
        />
      ))}
      <input type="color" aria-label="Another color" value={current} onChange={(e) => onPick(e.target.value)} className="size-6 cursor-pointer rounded border bg-transparent p-0.5" />
    </div>
  )
}

/** One line typed into: saved when it loses focus or on Enter; Escape leaves it as it was. */
function Line({ value, label, placeholder, readOnly, onCommit, className }: { value: string; label: string; placeholder: string; readOnly: boolean; onCommit: (value: string) => void; className?: string }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  return (
    <input
      value={text}
      aria-label={label}
      placeholder={placeholder}
      readOnly={readOnly}
      onChange={(x) => setText(x.target.value)}
      onBlur={() => text.trim() !== value && onCommit(text.trim())}
      onKeyDown={(x) => {
        if (x.key === 'Enter') x.currentTarget.blur()
        if (x.key === 'Escape') {
          setText(value)
          x.currentTarget.blur()
        }
      }}
      className={cn('h-8 w-full rounded-md bg-transparent px-2 outline-none placeholder:text-muted-foreground/60 hover:bg-muted/60 focus:bg-muted/60 focus:ring-1 focus:ring-ring read-only:hover:bg-transparent', className)}
    />
  )
}

/** The object's notes: saved when the box loses focus; read as text by those who can't edit. */
function Notes({ value, readOnly, onCommit }: { value: string; readOnly: boolean; onCommit: (value: string) => void }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  if (readOnly) return value ? <p className="mt-3 px-2 text-[13px] leading-relaxed whitespace-pre-wrap text-muted-foreground">{value}</p> : null
  return (
    <Textarea
      value={text}
      aria-label="Notes"
      placeholder="Notes: what it is, its spec, what to look at"
      onChange={(x) => setText(x.target.value)}
      onBlur={() => text.trim() !== value && onCommit(text.trim())}
      className="mt-3 min-h-20 resize-y text-[13px]"
    />
  )
}
