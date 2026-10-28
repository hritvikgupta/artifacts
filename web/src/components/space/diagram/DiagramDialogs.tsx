import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { DiagramEdge, DiagramGroup, DiagramNode } from '@/lib/api'
import { cn } from '@/lib/utils'

export type Shape = DiagramNode['shape']
/** What the forms send: the server's diagram operations. */
export type Op =
  | { op: 'move'; id: string; x: number; y: number }
  | { op: 'add_node'; node: Record<string, unknown> }
  | { op: 'change_node'; id: string; fields: Record<string, unknown> }
  | { op: 'delete_node'; id: string }
  | { op: 'add_edge'; edge: Record<string, unknown> }
  | { op: 'change_edge'; id: string; fields: Record<string, unknown> }
  | { op: 'delete_edge'; id: string }
  | { op: 'add_group'; group: Record<string, unknown> }
  | { op: 'direction'; direction: 'TB' | 'LR' | 'BT' | 'RL' }
  | { op: 'tidy' }

/** The shapes by what they mean, in the order people pick them. */
export const SHAPES: Array<{ shape: Shape; name: string; hint: string }> = [
  { shape: 'rounded', name: 'Step', hint: 'a step or a service' },
  { shape: 'diamond', name: 'Decision', hint: 'a question; label its arrows with the answers' },
  { shape: 'pill', name: 'Start or end', hint: 'where the flow begins or ends' },
  { shape: 'box', name: 'System', hint: 'a system or a thing' },
  { shape: 'cylinder', name: 'Database', hint: 'a database or a store' },
  { shape: 'circle', name: 'Person or event', hint: 'someone, or something that happens' },
  { shape: 'note', name: 'Note', hint: 'an aside, not part of the flow' },
]
const shapeName = (s: Shape) => SHAPES.find((x) => x.shape === s)?.name ?? s
const COLOR_NAMES: Record<string, string> = { default: 'Default', blue: 'Blue', green: 'Green', amber: 'Amber', red: 'Red', violet: 'Violet', gray: 'Gray' }
const SWATCH: Record<string, string> = { default: 'bg-background border-border', blue: 'bg-blue-100 border-blue-300', green: 'bg-emerald-100 border-emerald-300', amber: 'bg-amber-100 border-amber-300', red: 'bg-rose-100 border-rose-300', violet: 'bg-violet-100 border-violet-300', gray: 'bg-muted border-border' }
const NONE = '__none'
const NEW_GROUP = '__new'

const idFrom = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'node'
/** An id from a label, unique among `taken`: what the server makes too ("api", "api-2"). */
export function freeId(taken: string[], label: string) {
  const base = idFrom(label)
  if (!taken.includes(base)) return base
  let n = 2
  while (taken.includes(`${base.slice(0, 36)}-${n}`)) n++
  return `${base.slice(0, 36)}-${n}`
}

/** A new node (of a shape, joined from a node when one is chosen) or one to edit. */
export type NodeForm = { mode: 'new'; shape: Shape; from?: string; at?: { x: number; y: number } } | { mode: 'edit'; id: string }

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  )
}

/**
 * Adding or editing a node: its label and the line under it, what it is (shape), a color that means
 * something, and the group it sits in (a new group can be made here). A new node can be joined from
 * another in the same step. Saving sends only what changed.
 */
export function NodeDialog({ form, nodes, groups, onClose, onSend, onDelete }: {
  form: NodeForm | null
  nodes: DiagramNode[]
  groups: DiagramGroup[]
  onClose: () => void
  onSend: (ops: Op[]) => Promise<unknown>
  onDelete: (id: string) => void
}) {
  const node = form?.mode === 'edit' ? nodes.find((n) => n.id === form.id) : undefined
  const blank = { label: '', description: '', shape: 'rounded' as Shape, color: 'default', group: '', newGroup: '', from: '' }
  const [f, setF] = useState(blank)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (!form) return
    setError(null)
    if (form.mode === 'new') setF({ ...blank, shape: form.shape, from: form.from ?? '', group: (form.from && nodes.find((n) => n.id === form.from)?.group) || '' })
    else if (node) setF({ ...blank, label: node.label, description: node.description ?? '', shape: node.shape, color: node.color ?? 'default', group: node.group ?? '' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form])
  if (!form || (form.mode === 'edit' && !node)) return null
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch })
  const labelOf = (id: string) => nodes.find((n) => n.id === id)?.label ?? id

  async function save() {
    if (!form) return
    const label = f.label.trim()
    if (!label) return setError('Give it a label.')
    if (f.group === NEW_GROUP && !f.newGroup.trim()) return setError('Name the new group.')
    const ops: Op[] = []
    let group = f.group
    if (group === NEW_GROUP) {
      group = freeId(groups.map((g) => g.id), f.newGroup.trim())
      ops.push({ op: 'add_group', group: { id: group, label: f.newGroup.trim() } })
    }
    const values: Record<string, unknown> = { label, description: f.description.trim(), shape: f.shape, color: f.color === 'default' ? '' : f.color, group }
    if (form.mode === 'new') {
      const id = freeId(nodes.map((n) => n.id), label)
      ops.push({ op: 'add_node', node: { id, ...Object.fromEntries(Object.entries(values).filter(([, v]) => v !== '')), ...(form.at ?? {}) } })
      if (f.from) ops.push({ op: 'add_edge', edge: { from: f.from, to: id } })
    } else {
      const before: Record<string, unknown> = { label: node!.label, description: node!.description ?? '', shape: node!.shape, color: node!.color ?? '', group: node!.group ?? '' }
      const fields = Object.fromEntries(Object.entries(values).filter(([k, v]) => v !== before[k]))
      if (Object.keys(fields).length) ops.push({ op: 'change_node', id: node!.id, fields })
    }
    if (!ops.length) return onClose()
    setSaving(true)
    try {
      await onSend(ops)
      onClose()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[88vh] gap-5 overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{form.mode === 'new' ? `New ${shapeName(f.shape).toLowerCase()}` : `Edit ${shapeName(f.shape).toLowerCase()}`}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <Field label="Label" htmlFor="node-label">
            <Input id="node-label" autoFocus value={f.label} maxLength={80} onChange={(e) => set({ label: e.target.value })} placeholder={f.shape === 'diamond' ? 'Approve refund?' : 'Payment service'} />
          </Field>
          <Field label="Description" htmlFor="node-description">
            <Input id="node-description" value={f.description} maxLength={160} onChange={(e) => set({ description: e.target.value })} placeholder="A short line under the label" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Shape">
              <Select value={f.shape} onValueChange={(v) => set({ shape: v as Shape })}>
                <SelectTrigger className="w-full">
                  <SelectValue>{(v: Shape) => shapeName(v)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {SHAPES.map((s) => (
                    <SelectItem key={s.shape} value={s.shape}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Color">
              <Select value={f.color} onValueChange={(v) => set({ color: String(v) })}>
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {(v: string) => (
                      <span className="flex items-center gap-2">
                        <span className={cn('size-3 rounded-sm border', SWATCH[v])} />
                        {COLOR_NAMES[v]}
                      </span>
                    )}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {Object.keys(COLOR_NAMES).map((c) => (
                    <SelectItem key={c} value={c}>
                      <span className={cn('size-3 rounded-sm border', SWATCH[c])} />
                      {COLOR_NAMES[c]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          <Field label="Group">
            <Select value={f.group || NONE} onValueChange={(v) => set({ group: v === NONE ? '' : String(v) })}>
              <SelectTrigger className="w-full">
                <SelectValue>{(v: string) => (v === NONE ? 'None' : v === NEW_GROUP ? 'New group…' : (groups.find((g) => g.id === v)?.label ?? v))}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>None</SelectItem>
                {groups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.label}
                  </SelectItem>
                ))}
                <SelectItem value={NEW_GROUP}>New group…</SelectItem>
              </SelectContent>
            </Select>
            {f.group === NEW_GROUP && <Input aria-label="New group name" value={f.newGroup} maxLength={60} onChange={(e) => set({ newGroup: e.target.value })} placeholder="Finance team" />}
          </Field>
          {form.mode === 'new' && nodes.length > 0 && (
            <Field label="Arrow from">
              <Select value={f.from || NONE} onValueChange={(v) => set({ from: v === NONE ? '' : String(v) })}>
                <SelectTrigger className="w-full">
                  <SelectValue>{(v: string) => (v === NONE ? 'No arrow' : labelOf(v))}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>No arrow</SelectItem>
                  {nodes.map((n) => (
                    <SelectItem key={n.id} value={n.id}>
                      {n.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter className="items-center sm:justify-between">
            {form.mode === 'edit' ? (
              <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => onDelete(form.id)}>
                <Trash2 /> Delete
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                {form.mode === 'new' ? 'Add' : 'Save'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const ARROWS: Record<string, string> = { end: 'One way', both: 'Both ways', none: 'No arrowhead' }

/** Editing an arrow: its label, solid or dashed, and which way it points. */
export function EdgeDialog({ id, edges, nodes, onClose, onSend, onDelete }: {
  id: string | null
  edges: DiagramEdge[]
  nodes: DiagramNode[]
  onClose: () => void
  onSend: (ops: Op[]) => Promise<unknown>
  onDelete: (id: string) => void
}) {
  const edge = edges.find((e) => e.id === id)
  const [f, setF] = useState({ label: '', style: 'solid', arrow: 'end' })
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (edge) setF({ label: edge.label ?? '', style: edge.style ?? 'solid', arrow: edge.arrow ?? 'end' })
    setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])
  if (!edge) return null
  const labelOf = (n: string) => nodes.find((x) => x.id === n)?.label ?? n

  async function save() {
    if (!edge) return
    const before: Record<string, string> = { label: edge.label ?? '', style: edge.style ?? 'solid', arrow: edge.arrow ?? 'end' }
    const now: Record<string, string> = { label: f.label.trim(), style: f.style, arrow: f.arrow }
    const fields = Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== before[k]))
    if (!Object.keys(fields).length) return onClose()
    try {
      await onSend([{ op: 'change_edge', id: edge.id, fields }])
      onClose()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="gap-5 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit arrow</DialogTitle>
          <p className="text-sm text-muted-foreground">
            {labelOf(edge.from)} → {labelOf(edge.to)}
          </p>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <Field label="Label" htmlFor="edge-label">
            <Input id="edge-label" autoFocus value={f.label} maxLength={60} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="Yes, on failure, every night…" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Line">
              <Select value={f.style} onValueChange={(v) => setF({ ...f, style: String(v) })}>
                <SelectTrigger className="w-full">
                  <SelectValue>{(v: string) => (v === 'dashed' ? 'Dashed' : 'Solid')}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="solid">Solid</SelectItem>
                  <SelectItem value="dashed">Dashed</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Arrow">
              <Select value={f.arrow} onValueChange={(v) => setF({ ...f, arrow: String(v) })}>
                <SelectTrigger className="w-full">
                  <SelectValue>{(v: string) => ARROWS[v]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(ARROWS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter className="items-center sm:justify-between">
            <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => onDelete(edge.id)}>
              <Trash2 /> Delete
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit">Save</Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
