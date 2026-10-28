import { useEffect, useMemo, useState } from 'react'
import { Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import type { TimelineDependency, TimelineEntry } from '@/lib/api'

export type Kind = TimelineEntry['kind']
export type Status = NonNullable<TimelineEntry['status']>
/** What the form sends: the server's timeline operations. */
export type Op =
  | { op: 'dates'; id: string; start: string; end?: string }
  | { op: 'progress'; id: string; progress: number }
  | { op: 'link'; from: string; to: string }
  | { op: 'unlink'; from: string; to: string }
  | { op: 'add'; entry: Record<string, unknown>; index?: number }
  | { op: 'change'; id: string; fields: Record<string, unknown> }
  | { op: 'delete'; id: string }
  | { op: 'move'; id: string; phase?: string | null; before?: string | null }

/** A new entry (of a kind, with its first dates and phase) or one to edit. */
export type EntryForm = { mode: 'new'; kind: Kind; start: string; end: string; phase?: string; index?: number } | { mode: 'edit'; id: string }

const KINDS: Record<Kind, string> = { task: 'Task', milestone: 'Milestone', phase: 'Phase' }
export const STATUS_LABEL: Record<Status, string> = { planned: 'Planned', active: 'Active', done: 'Done', at_risk: 'At risk', blocked: 'Blocked' }
const NONE = '__none'

/** An id from a title, unique on this timeline: what the server makes too ("design", "design-2"). */
export function freeId(entries: TimelineEntry[], title: string) {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'entry'
  if (!entries.some((e) => e.id === base)) return base
  let n = 2
  while (entries.some((e) => e.id === `${base.slice(0, 36)}-${n}`)) n++
  return `${base.slice(0, 36)}-${n}`
}

type Fields = { title: string; kind: Kind; phase: string; start: string; end: string; owner: string; status: string; progress: string; note: string; url: string; waitsOn: string[] }

/**
 * Adding or editing one entry of a timeline: what it is, its dates, who owns it, how far along, and what
 * it waits on. Saving sends only what changed; a phase whose dates are left as they were keeps spanning
 * its entries.
 */
export function EntryDialog({ form, entries, dependencies, onClose, onSend, onDelete }: {
  form: EntryForm | null
  entries: TimelineEntry[]
  dependencies: TimelineDependency[]
  onClose: () => void
  onSend: (ops: Op[]) => Promise<unknown>
  onDelete: (id: string) => void
}) {
  const entry = form?.mode === 'edit' ? entries.find((e) => e.id === form.id) : undefined
  const initial = useMemo<Fields | null>(() => {
    if (!form) return null
    if (form.mode === 'new') return { title: '', kind: form.kind, phase: form.phase ?? '', start: form.start, end: form.end, owner: '', status: '', progress: '', note: '', url: '', waitsOn: [] }
    if (!entry) return null
    return {
      title: entry.title,
      kind: entry.kind,
      phase: entry.phase ?? '',
      start: entry.start,
      end: entry.end ?? '',
      owner: entry.owner ?? '',
      status: entry.status ?? '',
      progress: entry.progress === undefined ? '' : String(entry.progress),
      note: entry.note ?? '',
      url: entry.url ?? '',
      waitsOn: dependencies.filter((d) => d.to === entry.id).map((d) => d.from),
    }
  }, [form, entry, dependencies])
  const [f, setF] = useState<Fields | null>(initial)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    setF(initial)
    setError(null)
  }, [initial])

  if (!form || !f) return null
  const set = <K extends keyof Fields>(k: K, v: Fields[K]) => setF({ ...f, [k]: v })
  const phases = entries.filter((e) => e.kind === 'phase' && e.id !== entry?.id)
  const others = entries.filter((e) => e.id !== entry?.id && !f.waitsOn.includes(e.id))
  const titleOf = (id: string) => entries.find((e) => e.id === id)?.title ?? id

  async function save() {
    if (!f || !form) return
    const title = f.title.trim()
    if (!title) return setError('Give it a title.')
    if (f.kind !== 'phase' && !f.start) return setError(f.kind === 'milestone' ? 'Give it a date.' : 'Give it a start date.')
    if (f.kind === 'phase' && form.mode === 'new' && (!f.start || !f.end)) return setError('A new phase needs a start and an end; it widens to cover the entries you put in it.')
    if (f.kind !== 'milestone' && f.start && f.end && f.end < f.start) return setError('The end is before the start.')
    const progress = f.progress.trim() === '' ? '' : Math.min(100, Math.max(0, Math.round(Number(f.progress))))
    if (Number.isNaN(progress)) return setError('Progress is a number from 0 to 100.')
    if (f.url.trim() && !/^https?:\/\//i.test(f.url.trim())) return setError('The link starts with http:// or https://.')
    const values: Record<string, unknown> = {
      title,
      kind: f.kind,
      phase: f.kind === 'phase' ? '' : f.phase,
      start: f.start,
      end: f.kind === 'milestone' ? '' : f.end || (f.kind === 'task' ? f.start : ''),
      owner: f.owner.trim(),
      status: f.status,
      progress: f.kind === 'milestone' ? '' : progress,
      note: f.note.trim(),
      url: f.url.trim(),
    }
    const ops: Op[] = []
    let id: string
    if (form.mode === 'new') {
      id = freeId(entries, title)
      ops.push({ op: 'add', entry: { id, ...Object.fromEntries(Object.entries(values).filter(([, v]) => v !== '')) }, index: form.index })
    } else {
      id = form.id
      const before: Record<string, unknown> = { ...initial, phase: initial!.phase, progress: initial!.progress === '' ? '' : Number(initial!.progress) }
      const fields: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(values)) if (v !== (k === 'title' ? initial!.title : before[k])) fields[k] = v
      // A phase's dates as they were (worked out from its entries) are not sent, so it keeps following them.
      if (f.kind === 'phase' && f.start === initial!.start && f.end === initial!.end) {
        delete fields.start
        delete fields.end
      }
      if (Object.keys(fields).length) ops.push({ op: 'change', id, fields })
    }
    const was = form.mode === 'edit' ? initial!.waitsOn : []
    for (const from of f.waitsOn) if (!was.includes(from)) ops.push({ op: 'link', from, to: id })
    for (const from of was) if (!f.waitsOn.includes(from)) ops.push({ op: 'unlink', from, to: id })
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
      <DialogContent className="max-h-[88vh] gap-5 overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{form.mode === 'new' ? `New ${KINDS[f.kind].toLowerCase()}` : `Edit ${KINDS[f.kind].toLowerCase()}`}</DialogTitle>
        </DialogHeader>
        <form
          noValidate
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="entry-title">Title</Label>
            <Input id="entry-title" autoFocus value={f.title} onChange={(e) => set('title', e.target.value)} placeholder={f.kind === 'phase' ? 'Design' : f.kind === 'milestone' ? 'Launch day' : 'Write the launch post'} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label>Kind</Label>
              <Select value={f.kind} onValueChange={(v) => set('kind', v as Kind)}>
                <SelectTrigger className="w-full">
                  <SelectValue>{(v: Kind) => KINDS[v]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(KINDS) as Kind[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {KINDS[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {f.kind !== 'phase' && (
              <div className="grid gap-1.5">
                <Label>Phase</Label>
                <Select value={f.phase || NONE} onValueChange={(v) => set('phase', v === NONE ? '' : String(v))}>
                  <SelectTrigger className="w-full">
                    <SelectValue>{(v: string) => (v === NONE ? 'None' : titleOf(v))}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>None</SelectItem>
                    {phases.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="entry-start">{f.kind === 'milestone' ? 'Date' : 'Start'}</Label>
              <Input id="entry-start" type="date" value={f.start} onChange={(e) => set('start', e.target.value)} />
            </div>
            {f.kind !== 'milestone' && (
              <div className="grid gap-1.5">
                <Label htmlFor="entry-end">End (last day)</Label>
                <Input id="entry-end" type="date" value={f.end} min={f.start || undefined} onChange={(e) => set('end', e.target.value)} />
              </div>
            )}
          </div>
          {f.kind === 'phase' && entry && <p className="-mt-2 text-xs text-muted-foreground">A phase spans its entries; dates you set here are kept and widen to cover them.</p>}
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="entry-owner">Owner</Label>
              <Input id="entry-owner" value={f.owner} onChange={(e) => set('owner', e.target.value)} placeholder="Who does it" />
            </div>
            <div className="grid gap-1.5">
              <Label>Status</Label>
              <Select value={f.status || NONE} onValueChange={(v) => set('status', v === NONE ? '' : String(v))}>
                <SelectTrigger className="w-full">
                  <SelectValue>{(v: string) => (v === NONE ? 'Not set' : STATUS_LABEL[v as Status])}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Not set</SelectItem>
                  {(Object.keys(STATUS_LABEL) as Status[]).map((s) => (
                    <SelectItem key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {f.kind !== 'milestone' && (
            <div className="grid gap-1.5">
              <Label htmlFor="entry-progress">Progress</Label>
              <div className="flex items-center gap-3">
                <input
                  id="entry-progress"
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={f.progress === '' ? 0 : Number(f.progress)}
                  onChange={(e) => set('progress', e.target.value)}
                  className="h-1.5 flex-1 accent-primary"
                />
                <span className="w-10 text-right text-sm tabular-nums">{f.progress === '' ? '—' : `${f.progress}%`}</span>
              </div>
            </div>
          )}
          <div className="grid gap-1.5">
            <Label>Waits on</Label>
            {f.waitsOn.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {f.waitsOn.map((id) => (
                  <span key={id} className="inline-flex items-center gap-1 rounded-md border bg-muted/50 py-0.5 pr-1 pl-2 text-[13px]">
                    {titleOf(id)}
                    <button type="button" aria-label={`Stop waiting on ${titleOf(id)}`} className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground" onClick={() => set('waitsOn', f.waitsOn.filter((x) => x !== id))}>
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            {others.length > 0 && (
              <Select value={null} onValueChange={(v) => v && set('waitsOn', [...f.waitsOn, String(v)])}>
                <SelectTrigger className="w-full text-muted-foreground">
                  <SelectValue placeholder="Add what has to finish first…" />
                </SelectTrigger>
                <SelectContent>
                  {others.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="entry-note">Note</Label>
            <Textarea id="entry-note" rows={2} value={f.note} onChange={(e) => set('note', e.target.value)} placeholder="One line of context" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="entry-url">Link</Label>
            <Input id="entry-url" value={f.url} onChange={(e) => set('url', e.target.value)} placeholder="https://… its ticket or doc" />
          </div>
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
