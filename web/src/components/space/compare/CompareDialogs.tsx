import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import type { CompareOption, Criterion, CriterionType } from '@/lib/api'

/** What the forms send: the server's comparison operations. */
export type Op =
  | { op: 'add_option'; option: Record<string, unknown>; index?: number }
  | { op: 'change_option'; id: string; fields: Record<string, unknown> }
  | { op: 'delete_option'; id: string }
  | { op: 'move_option'; id: string; before: string | null }
  | { op: 'add_criterion'; criterion: Record<string, unknown>; index?: number }
  | { op: 'change_criterion'; key: string; fields: Record<string, unknown> }
  | { op: 'delete_criterion'; key: string }
  | { op: 'move_criterion'; key: string; before: string | null }
  | { op: 'set_value'; option: string; criterion: string; value: string | number | boolean | null; note?: string; source?: string; image?: string }
  | { op: 'clear_value'; option: string; criterion: string }
  | { op: 'text'; field: 'subtitle' | 'verdict'; text: string }

type Send = (ops: Op[]) => Promise<unknown>
const isWeb = (s: string) => /^https?:\/\//i.test(s)

function Field({ label, htmlFor, hint, children }: { label: string; htmlFor?: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

function Footer({ onDelete, onClose, saving, submit }: { onDelete?: () => void; onClose: () => void; saving: boolean; submit: string }) {
  return (
    <DialogFooter className="items-center sm:justify-between">
      {onDelete ? (
        <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" onClick={onDelete}>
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
          {submit}
        </Button>
      </div>
    </DialogFooter>
  )
}

/** Sends ops, closes on success, shows the server's message on failure. */
function useSave(onSend: Send, onClose: () => void) {
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  async function run(ops: Op[]) {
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
  return { error, setError, saving, run }
}

/** Fields that changed against what was there; "" clears a field on the server. */
const changed = (now: Record<string, unknown>, before: Record<string, unknown>) => Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k])))
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)

export type OptionForm = { mode: 'new'; index?: number } | { mode: 'edit'; id: string }

/** Adding or editing an option: what it is, its page and picture, a summary, pros and cons, and whether it is the pick. */
export function OptionDialog({ form, options, onClose, onSend, onDelete }: { form: OptionForm | null; options: CompareOption[]; onClose: () => void; onSend: Send; onDelete: (id: string) => void }) {
  const option = form?.mode === 'edit' ? options.find((o) => o.id === form.id) : undefined
  const blank = { title: '', subtitle: '', badge: '', best_for: '', url: '', link_label: '', image: '', summary: '', pros: '', cons: '', pick: false, why: '' }
  const [f, setF] = useState(blank)
  const { error, setError, saving, run } = useSave(onSend, onClose)
  useEffect(() => {
    if (!form) return
    setError(null)
    setF(option ? { title: option.title, subtitle: option.subtitle ?? '', badge: option.badge ?? '', best_for: option.best_for ?? '', url: option.url ?? '', link_label: option.link_label ?? '', image: option.image ?? '', summary: option.summary ?? '', pros: (option.pros ?? []).join('\n'), cons: (option.cons ?? []).join('\n'), pick: !!option.pick, why: option.why ?? '' } : blank)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form])
  if (!form || (form.mode === 'edit' && !option)) return null
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch })

  function save() {
    if (!form) return
    if (!f.title.trim()) return setError('Give it a title.')
    for (const [k, name] of [['url', 'Its page'], ['image', 'The picture']] as const) if (f[k].trim() && !isWeb(f[k].trim())) return setError(`${name} is a web address starting with http:// or https://.`)
    const now: Record<string, unknown> = { title: f.title.trim(), subtitle: f.subtitle.trim(), badge: f.badge.trim(), best_for: f.best_for.trim(), url: f.url.trim(), link_label: f.link_label.trim(), image: f.image.trim(), summary: f.summary.trim(), pros: lines(f.pros), cons: lines(f.cons), pick: f.pick, why: f.pick ? f.why.trim() : '' }
    if (form.mode === 'new') return void run([{ op: 'add_option', option: Object.fromEntries(Object.entries(now).filter(([, v]) => v !== '' && v !== false && !(Array.isArray(v) && !v.length))), index: form.index }])
    const o = option!
    const fields = changed(now, { title: o.title, subtitle: o.subtitle ?? '', badge: o.badge ?? '', best_for: o.best_for ?? '', url: o.url ?? '', link_label: o.link_label ?? '', image: o.image ?? '', summary: o.summary ?? '', pros: o.pros ?? [], cons: o.cons ?? [], pick: !!o.pick, why: o.why ?? '' })
    void run(Object.keys(fields).length ? [{ op: 'change_option', id: o.id, fields }] : [])
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[88vh] gap-5 overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{form.mode === 'new' ? 'New option' : `Edit “${option!.title}”`}</DialogTitle>
        </DialogHeader>
        <form noValidate className="grid gap-4" onSubmit={(e) => (e.preventDefault(), save())}>
          <Field label="Title" htmlFor="opt-title">
            <Input id="opt-title" autoFocus value={f.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} placeholder="MacBook Air 13 (M4)" />
          </Field>
          <Field label="Subtitle" htmlFor="opt-subtitle">
            <Input id="opt-subtitle" value={f.subtitle} maxLength={160} onChange={(e) => set({ subtitle: e.target.value })} placeholder="The maker, the plan, the year" />
          </Field>
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-3">
            <Field label="Badge" htmlFor="opt-badge">
              <Input id="opt-badge" value={f.badge} maxLength={24} onChange={(e) => set({ badge: e.target.value })} placeholder="Budget pick" />
            </Field>
            <Field label="Best for" htmlFor="opt-best-for">
              <Input id="opt-best-for" value={f.best_for} maxLength={80} onChange={(e) => set({ best_for: e.target.value })} placeholder="small teams on a budget" />
            </Field>
          </div>
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-3">
            <Field label="Its page" htmlFor="opt-url">
              <Input id="opt-url" value={f.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://…" />
            </Field>
            <Field label="Button" htmlFor="opt-link">
              <Input id="opt-link" value={f.link_label} maxLength={40} onChange={(e) => set({ link_label: e.target.value })} placeholder="Open" />
            </Field>
          </div>
          <Field label="Picture" htmlFor="opt-image" hint="Left empty, the picture its page offers for previews is used.">
            <Input id="opt-image" value={f.image} onChange={(e) => set({ image: e.target.value })} placeholder="https://… an image from its page" />
          </Field>
          <Field label="Summary" htmlFor="opt-summary">
            <Textarea id="opt-summary" rows={2} value={f.summary} maxLength={600} onChange={(e) => set({ summary: e.target.value })} placeholder="What it is and who it suits" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Pros" htmlFor="opt-pros" hint="One per line">
              <Textarea id="opt-pros" rows={3} value={f.pros} onChange={(e) => set({ pros: e.target.value })} />
            </Field>
            <Field label="Cons" htmlFor="opt-cons" hint="One per line">
              <Textarea id="opt-cons" rows={3} value={f.cons} onChange={(e) => set({ cons: e.target.value })} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.pick} onChange={(e) => set({ pick: e.target.checked })} className="size-4 accent-foreground" />
            This is the pick {options.some((o) => o.pick && o.id !== option?.id) && <span className="text-muted-foreground">(instead of {options.find((o) => o.pick)!.title})</span>}
          </label>
          {f.pick && (
            <Field label="Why it is the pick" htmlFor="opt-why">
              <Textarea id="opt-why" rows={2} value={f.why} maxLength={400} onChange={(e) => set({ why: e.target.value })} placeholder="Cheapest of the four, and its battery is within an hour of the best" />
            </Field>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Footer onDelete={option ? () => onDelete(option.id) : undefined} onClose={onClose} saving={saving} submit={form.mode === 'new' ? 'Add' : 'Save'} />
        </form>
      </DialogContent>
    </Dialog>
  )
}

export const TYPE_LABEL: Record<CriterionType, string> = { text: 'Text', number: 'Number', money: 'Money', percent: 'Percent', rating: 'Rating', yes_no: 'Yes / no' }
const BETTER: Record<string, string> = { none: 'Neither', higher: 'Higher is better', lower: 'Lower is better' }

export type CriterionForm = { mode: 'new'; index?: number; group?: string } | { mode: 'edit'; key: string }

/** Adding or editing a criterion: its name and type, its unit, currency or scale, which way is better, and whether the cards show it. */
export function CriterionDialog({ form, criteria, onClose, onSend, onDelete }: { form: CriterionForm | null; criteria: Criterion[]; onClose: () => void; onSend: Send; onDelete: (key: string) => void }) {
  const criterion = form?.mode === 'edit' ? criteria.find((c) => c.key === form.key) : undefined
  const blank = { label: '', type: 'text' as CriterionType, group: '', unit: '', currency: 'USD', max: '5', better: 'none', highlight: false, note: '' }
  const [f, setF] = useState(blank)
  const { error, setError, saving, run } = useSave(onSend, onClose)
  useEffect(() => {
    if (!form) return
    setError(null)
    const c = criterion
    setF(c ? { label: c.label, type: c.type, group: c.group ?? '', unit: c.unit ?? '', currency: c.currency ?? 'USD', max: String(c.max ?? 5), better: c.better ?? 'none', highlight: !!c.highlight, note: c.note ?? '' } : { ...blank, group: form.mode === 'new' ? (form.group ?? '') : '' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form])
  if (!form || (form.mode === 'edit' && !criterion)) return null
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch })
  const groups = [...new Set(criteria.map((c) => c.group).filter(Boolean))] as string[]

  function save() {
    if (!form) return
    if (!f.label.trim()) return setError('Give it a name.')
    const max = Number(f.max)
    if (f.type === 'rating' && !(max > 0 && max <= 100)) return setError('A rating is out of a number from 1 to 100.')
    if (f.type === 'money' && !/^[A-Za-z]{3}$/.test(f.currency.trim())) return setError('The currency is an ISO code: USD, EUR, GBP, INR.')
    const now: Record<string, unknown> = {
      label: f.label.trim(),
      type: f.type,
      group: f.group.trim(),
      unit: f.type === 'number' ? f.unit.trim() : '',
      currency: f.type === 'money' ? f.currency.trim().toUpperCase() : '',
      max: f.type === 'rating' ? max : '',
      better: f.type === 'text' || f.better === 'none' ? '' : f.better,
      highlight: f.highlight,
      note: f.note.trim(),
    }
    if (form.mode === 'new') return void run([{ op: 'add_criterion', criterion: Object.fromEntries(Object.entries(now).filter(([, v]) => v !== '' && v !== false)), index: form.index }])
    const c = criterion!
    const fields = changed(now, { label: c.label, type: c.type, group: c.group ?? '', unit: c.unit ?? '', currency: c.currency ?? '', max: c.max ?? '', better: c.better ?? '', highlight: !!c.highlight, note: c.note ?? '' })
    void run(Object.keys(fields).length ? [{ op: 'change_criterion', key: c.key, fields }] : [])
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[88vh] gap-5 overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{form.mode === 'new' ? 'New criterion' : `Edit “${criterion!.label}”`}</DialogTitle>
        </DialogHeader>
        <form noValidate className="grid gap-4" onSubmit={(e) => (e.preventDefault(), save())}>
          <Field label="Name" htmlFor="crit-label">
            <Input id="crit-label" autoFocus value={f.label} maxLength={80} onChange={(e) => set({ label: e.target.value })} placeholder="Battery life" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <Select value={f.type} onValueChange={(v) => set({ type: v as CriterionType })}>
                <SelectTrigger className="w-full">
                  <SelectValue>{(v: CriterionType) => TYPE_LABEL[v]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(TYPE_LABEL) as CriterionType[]).map((t) => (
                    <SelectItem key={t} value={t}>
                      {TYPE_LABEL[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Group" htmlFor="crit-group">
              <Input id="crit-group" list="crit-groups" value={f.group} maxLength={60} onChange={(e) => set({ group: e.target.value })} placeholder="Pricing" />
              <datalist id="crit-groups">
                {groups.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
            </Field>
          </div>
          {f.type === 'number' && (
            <Field label="Unit" htmlFor="crit-unit">
              <Input id="crit-unit" value={f.unit} maxLength={30} onChange={(e) => set({ unit: e.target.value })} placeholder="GB, hours, per month" />
            </Field>
          )}
          {f.type === 'money' && (
            <Field label="Currency" htmlFor="crit-currency">
              <Input id="crit-currency" value={f.currency} maxLength={3} onChange={(e) => set({ currency: e.target.value.toUpperCase() })} placeholder="USD" />
            </Field>
          )}
          {f.type === 'rating' && (
            <Field label="Out of" htmlFor="crit-max">
              <Input id="crit-max" type="number" min={1} max={100} value={f.max} onChange={(e) => set({ max: e.target.value })} />
            </Field>
          )}
          {f.type !== 'text' && (
            <Field label="Which way is better">
              <Select value={f.better} onValueChange={(v) => set({ better: String(v) })}>
                <SelectTrigger className="w-full">
                  <SelectValue>{(v: string) => BETTER[v]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(BETTER).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.highlight} onChange={(e) => set({ highlight: e.target.checked })} className="size-4 accent-foreground" />
            Show it on the cards
          </label>
          <Field label="Note" htmlFor="crit-note">
            <Input id="crit-note" value={f.note} maxLength={300} onChange={(e) => set({ note: e.target.value })} placeholder="What it means or how it was measured" />
          </Field>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Footer onDelete={criterion ? () => onDelete(criterion.key) : undefined} onClose={onClose} saving={saving} submit={form.mode === 'new' ? 'Add' : 'Save'} />
        </form>
      </DialogContent>
    </Dialog>
  )
}

export type ValueForm = { option: string; criterion: string }

/** One value: typed by its criterion (a number, money, a percent, a rating, yes or no, or text), or "not found", with a note and its source. */
export function ValueDialog({ form, options, criteria, onClose, onSend }: { form: ValueForm | null; options: CompareOption[]; criteria: Criterion[]; onClose: () => void; onSend: Send }) {
  const option = options.find((o) => o.id === form?.option)
  const c = criteria.find((x) => x.key === form?.criterion)
  const cell = option && c ? option.values[c.key] : undefined
  const [f, setF] = useState({ value: '', notFound: false, note: '', source: '', image: '' })
  const { error, setError, saving, run } = useSave(onSend, onClose)
  useEffect(() => {
    if (!form) return
    setError(null)
    setF({ value: cell?.value === null || cell?.value === undefined ? '' : String(cell.value), notFound: cell?.value === null, note: cell?.note ?? '', source: cell?.source ?? '', image: cell?.image ?? '' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form])
  if (!form || !option || !c) return null
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch })
  const numeric = c.type === 'number' || c.type === 'money' || c.type === 'percent' || c.type === 'rating'
  const suffix = c.type === 'money' ? c.currency : c.type === 'percent' ? '%' : c.type === 'rating' ? `out of ${c.max ?? 5}` : c.unit

  function save() {
    if (!option || !c) return
    if (f.source.trim() && !isWeb(f.source.trim())) return setError('The source is a web address starting with http:// or https://.')
    if (f.image.trim() && !isWeb(f.image.trim())) return setError('The picture is a web address starting with http:// or https://.')
    let value: string | number | boolean | null = null
    if (!f.notFound) {
      if (f.value.trim() === '') return setError('Give a value, or tick “Looked, not found”.')
      if (numeric) {
        value = Number(f.value)
        if (!Number.isFinite(value)) return setError('Give a number.')
        if (c.type === 'rating' && (value < 0 || value > (c.max ?? 5))) return setError(`A rating from 0 to ${c.max ?? 5}.`)
      } else value = c.type === 'yes_no' ? f.value === 'true' : f.value.trim()
    }
    void run([{ op: 'set_value', option: option.id, criterion: c.key, value, ...(f.note.trim() ? { note: f.note.trim() } : {}), ...(f.source.trim() ? { source: f.source.trim() } : {}), ...(f.image.trim() ? { image: f.image.trim() } : {}) }])
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="gap-5 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {c.label} · {option.title}
          </DialogTitle>
        </DialogHeader>
        <form noValidate className="grid gap-4" onSubmit={(e) => (e.preventDefault(), save())}>
          <Field label="Value" htmlFor="val-value">
            {c.type === 'yes_no' ? (
              <Select value={f.value || null} onValueChange={(v) => set({ value: String(v) })} disabled={f.notFound}>
                <SelectTrigger id="val-value" className="w-full">
                  <SelectValue placeholder="Yes or no">{(v: string) => (v === 'true' ? 'Yes' : 'No')}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">Yes</SelectItem>
                  <SelectItem value="false">No</SelectItem>
                </SelectContent>
              </Select>
            ) : (
              <div className="flex items-center gap-2">
                <Input id="val-value" autoFocus type={numeric ? 'number' : 'text'} step="any" min={c.type === 'rating' ? 0 : undefined} max={c.type === 'rating' ? (c.max ?? 5) : undefined} value={f.value} disabled={f.notFound} onChange={(e) => set({ value: e.target.value })} />
                {suffix && <span className="shrink-0 text-sm text-muted-foreground">{suffix}</span>}
              </div>
            )}
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={f.notFound} onChange={(e) => set({ notFound: e.target.checked })} className="size-4 accent-foreground" />
            Looked, not found
          </label>
          <Field label="Note" htmlFor="val-note">
            <Input id="val-note" value={f.note} maxLength={200} onChange={(e) => set({ note: e.target.value })} placeholder="with the 2-year plan" />
          </Field>
          <Field label="Source" htmlFor="val-source">
            <Input id="val-source" value={f.source} onChange={(e) => set({ source: e.target.value })} placeholder="https://… the page it came from" />
          </Field>
          <Field label="Picture" htmlFor="val-image" hint="Optional: a picture of this value — the case, the colour, the screen.">
            <Input id="val-image" value={f.image} onChange={(e) => set({ image: e.target.value })} placeholder="https://… an image" />
          </Field>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter className="items-center sm:justify-between">
            {cell ? (
              <Button type="button" variant="ghost" className="text-muted-foreground" onClick={() => void run([{ op: 'clear_value', option: option.id, criterion: c.key }])}>
                Clear value
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving}>
                Save
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** The verdict: the answer, the trade-off, and when another option is the better choice. */
export function VerdictDialog({ open, verdict, onClose, onSend }: { open: boolean; verdict: string; onClose: () => void; onSend: Send }) {
  const [text, setText] = useState(verdict)
  const { error, setError, saving, run } = useSave(onSend, onClose)
  useEffect(() => {
    if (open) {
      setText(verdict)
      setError(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  if (!open) return null
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-5 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Verdict</DialogTitle>
        </DialogHeader>
        <form noValidate className="grid gap-4" onSubmit={(e) => (e.preventDefault(), void run(text.trim() === verdict.trim() ? [] : [{ op: 'text', field: 'verdict', text: text.trim() }]))}>
          <Field label="The answer, the trade-off, and when another option is better" htmlFor="verdict-text" hint="Shown on the pick's card; with no pick, at the top.">
            <Textarea id="verdict-text" autoFocus rows={4} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Footer onClose={onClose} saving={saving} submit="Save" />
        </form>
      </DialogContent>
    </Dialog>
  )
}
