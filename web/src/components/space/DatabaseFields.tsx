/**
 * A database's fields (the server's Field): the icon and name of each type, how a field becomes a grid
 * cell (the Dice UI cell variants), the editors the record panel shows for each, and the dialog that adds
 * or changes a field.
 */
import { type ComponentType, useEffect, useState } from 'react'
import { AlignLeft, ArrowUpRight, AtSign, Calendar as CalendarIcon, CheckSquare, CircleChevronDown, ExternalLink, Hash, Link2, Paperclip, Phone, Tags, Type, Upload, User, X } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Faceted, FacetedContent, FacetedEmpty, FacetedGroup, FacetedInput, FacetedItem, FacetedItemIndicator, FacetedList, FacetedTrigger } from '@/components/ui/faceted'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { api, type DbField, type DbFile, type DbPerson, type DbTable, type DbValue, type FieldType } from '@/lib/api'
import type { CellOpts } from '@/lib/data-grid-types'
import { formatDateToString, parseLocalDate } from '@/lib/data-grid-utils'
import { cn } from '@/lib/utils'

export const FIELD_ICONS: Record<FieldType, ComponentType<{ className?: string }>> = {
  text: Type,
  long_text: AlignLeft,
  number: Hash,
  checkbox: CheckSquare,
  select: CircleChevronDown,
  multi_select: Tags,
  date: CalendarIcon,
  url: Link2,
  email: AtSign,
  phone: Phone,
  file: Paperclip,
  person: User,
  link: ArrowUpRight,
}

export const FIELD_LABEL: Record<FieldType, string> = {
  text: 'Text',
  long_text: 'Long text',
  number: 'Number',
  checkbox: 'Checkbox',
  select: 'Single select',
  multi_select: 'Multiple select',
  date: 'Date',
  url: 'URL',
  email: 'Email',
  phone: 'Phone',
  file: 'Attachment',
  person: 'Person',
  link: 'Link to another table',
}

/** Options the select cells offer: a field's choices, the space's people, or the linked table's records. */
export type Lookups = { people: DbPerson[]; links: Record<string, Array<{ id: string; label: string }>> }

export function optionsOf(field: DbField, lookups: Lookups): Array<{ label: string; value: string }> {
  if (field.type === 'person') return lookups.people.map((p) => ({ label: p.name, value: p.id }))
  if (field.type === 'link') return (lookups.links[field.link ?? ''] ?? []).map((r) => ({ label: r.label || 'Untitled', value: r.id }))
  return (field.choices ?? []).map((c) => ({ label: c, value: c }))
}

/** How a number shows: the field's format and decimals. */
export function numberFormat(field: DbField): Intl.NumberFormatOptions | undefined {
  const d = field.decimals
  if (field.format === 'currency') return { style: 'currency', currency: field.currency ?? 'USD', ...(d !== undefined ? { minimumFractionDigits: d, maximumFractionDigits: d } : {}) }
  if (field.format === 'percent') return { style: 'percent', maximumFractionDigits: d ?? 1 }
  return d !== undefined ? { minimumFractionDigits: d, maximumFractionDigits: d } : undefined
}

/** The grid cell a field is drawn and edited as. */
export function cellOf(field: DbField, lookups: Lookups): CellOpts {
  switch (field.type) {
    case 'long_text':
      return { variant: 'long-text' }
    case 'number':
      return { variant: 'number', format: numberFormat(field) }
    case 'checkbox':
      return { variant: 'checkbox' }
    case 'select':
    case 'person':
      return { variant: 'select', options: optionsOf(field, lookups) }
    case 'multi_select':
    case 'link':
      return { variant: 'multi-select', options: optionsOf(field, lookups) }
    case 'date':
      return { variant: 'date' }
    case 'url':
      return { variant: 'url' }
    case 'file':
      return { variant: 'file', maxFileSize: 25 * 1024 * 1024, maxFiles: 20, multiple: true }
    default:
      return { variant: 'short-text' }
  }
}

/** A value as people read it (a record's name, a link's label). */
export function valueText(field: DbField | undefined, value: DbValue | undefined, lookups: Lookups): string {
  if (!field || value === null || value === undefined) return ''
  if (field.type === 'checkbox') return value ? 'Yes' : 'No'
  if (field.type === 'number' && typeof value === 'number') return new Intl.NumberFormat('en-US', numberFormat(field)).format(value)
  if (field.type === 'person' || field.type === 'link') {
    const options = optionsOf(field, lookups)
    return (Array.isArray(value) ? value : [value]).map((v) => options.find((o) => o.value === v)?.label ?? String(v)).join(', ')
  }
  if (field.type === 'file') return (value as DbFile[]).map((f) => f.name).join(', ')
  return Array.isArray(value) ? value.join(', ') : String(value)
}

// ---- the record panel's editors ----

const quiet = 'h-7 border-transparent bg-transparent px-2 text-[13px] shadow-none hover:bg-muted/60 focus-visible:border-input focus-visible:bg-background dark:bg-transparent'

/** One field of a record, editable in place; `onCommit` saves it (blur, Enter, or a pick). */
export function FieldEditor({ field, value, lookups, readOnly, spaceId, onCommit }: { field: DbField; value: DbValue | undefined; lookups: Lookups; readOnly: boolean; spaceId: string; onCommit: (value: DbValue) => void }) {
  const shown = value ?? null
  const [draft, setDraft] = useState(() => (typeof shown === 'string' || typeof shown === 'number' ? String(shown) : ''))
  // A change from elsewhere (the grid, another person, an agent) replaces what is shown.
  useEffect(() => setDraft(typeof shown === 'string' || typeof shown === 'number' ? String(shown) : ''), [shown])

  const commitText = () => {
    const before = typeof shown === 'string' || typeof shown === 'number' ? String(shown) : ''
    if (draft === before) return
    if (field.type === 'number') {
      if (!draft.trim()) return onCommit(null)
      const n = Number(draft.replace(/[,\s]/g, ''))
      if (!Number.isFinite(n)) {
        toast.error(`${field.name}: "${draft}" is not a number.`)
        return setDraft(before)
      }
      return onCommit(n)
    }
    onCommit(draft.trim() ? draft : null)
  }

  if (readOnly && field.type !== 'file' && field.type !== 'url') {
    const text = valueText(field, shown, lookups)
    return <p className={cn('min-h-7 px-2 py-1 text-[13px] break-words whitespace-pre-wrap', !text && 'text-muted-foreground/70')}>{text || 'Empty'}</p>
  }

  switch (field.type) {
    case 'long_text':
      return <Textarea value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commitText} rows={3} placeholder="Empty" className={cn(quiet, 'h-auto min-h-16 py-1.5')} />
    case 'checkbox':
      return (
        <div className="flex h-7 items-center px-2">
          <Checkbox checked={!!shown} onCheckedChange={(v) => onCommit(!!v)} aria-label={field.name} />
        </div>
      )
    case 'date':
      return <DateEditor value={typeof shown === 'string' ? shown : null} onCommit={onCommit} />
    case 'select':
    case 'person': {
      const options = optionsOf(field, lookups)
      return (
        <Select value={typeof shown === 'string' ? shown : ''} onValueChange={(v) => onCommit(v ? String(v) : null)}>
          <SelectTrigger size="sm" aria-label={field.name} className={cn(quiet, 'w-full justify-between')}>
            <SelectValue>{(v: string) => (v ? (options.find((o) => o.value === v)?.label ?? v) : <span className="text-muted-foreground/70">Empty</span>)}</SelectValue>
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectItem value="">
              <span className="text-muted-foreground/70">Empty</span>
            </SelectItem>
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )
    }
    case 'multi_select':
    case 'link': {
      const options = optionsOf(field, lookups)
      const selected = Array.isArray(shown) ? (shown as string[]) : []
      return (
        <Faceted multiple items={options} value={selected} onValueChange={(v) => onCommit(v?.length ? (v as string[]) : null)}>
          <FacetedTrigger render={<button type="button" className={cn(quiet, 'flex min-h-7 w-full items-center rounded-md text-left')} />}>
            {selected.length ? (
              <span className="flex flex-wrap gap-1 py-0.5">
                {selected.map((v) => (
                  <Badge key={v} variant="secondary" className="rounded-sm px-1.5 font-normal">
                    {options.find((o) => o.value === v)?.label ?? v}
                  </Badge>
                ))}
              </span>
            ) : (
              <span className="text-muted-foreground/70">Empty</span>
            )}
          </FacetedTrigger>
          <FacetedContent className="w-64">
            <FacetedInput placeholder={field.type === 'link' ? 'Search records…' : 'Search choices…'} />
            <FacetedList>
              <FacetedEmpty>Nothing found.</FacetedEmpty>
              <FacetedGroup>
                {options.map((o) => (
                  <FacetedItem key={o.value} value={o.value} keywords={[o.label]}>
                    <span className="truncate">{o.label}</span>
                    <FacetedItemIndicator />
                  </FacetedItem>
                ))}
              </FacetedGroup>
            </FacetedList>
          </FacetedContent>
        </Faceted>
      )
    }
    case 'url':
      return (
        <div className="flex items-center gap-1">
          {readOnly ? (
            <p className="min-h-7 flex-1 truncate px-2 py-1 text-[13px]">{draft || <span className="text-muted-foreground/70">Empty</span>}</p>
          ) : (
            <Input value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commitText} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} placeholder="Empty" className={quiet} />
          )}
          {draft && (
            <a href={/^https?:\/\//.test(draft) ? draft : `https://${draft}`} target="_blank" rel="noopener noreferrer" aria-label="Open the link" className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
              <ExternalLink className="size-3.5" />
            </a>
          )}
        </div>
      )
    case 'file':
      return <FilesEditor files={Array.isArray(shown) ? (shown as DbFile[]) : []} readOnly={readOnly} spaceId={spaceId} onCommit={onCommit} />
    default:
      return (
        <Input
          value={draft}
          inputMode={field.type === 'number' ? 'decimal' : field.type === 'email' ? 'email' : field.type === 'phone' ? 'tel' : undefined}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitText}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          placeholder="Empty"
          className={cn(quiet, field.type === 'number' && 'tabular-nums')}
        />
      )
  }
}

/** A day as the grid's date cells pick it: the date written out, a calendar to change it. */
function DateEditor({ value, onCommit }: { value: string | null; onCommit: (value: DbValue) => void }) {
  const [open, setOpen] = useState(false)
  const date = value ? parseLocalDate(value) : null
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<button type="button" className={cn(quiet, 'flex w-full items-center rounded-md text-left')} />}>
        {date ? date.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }) : <span className="text-muted-foreground/70">Empty</span>}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar
          autoFocus
          captionLayout="dropdown"
          mode="single"
          defaultMonth={date ?? new Date()}
          selected={date ?? undefined}
          onSelect={(d) => {
            onCommit(d ? formatDateToString(d) : null)
            setOpen(false)
          }}
        />
        {date && (
          <div className="border-t p-1">
            <Button
              variant="ghost"
              size="sm"
              className="w-full text-muted-foreground"
              onClick={() => {
                onCommit(null)
                setOpen(false)
              }}
            >
              Clear
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** A record's attachments: open, remove, add (stored in the space, up to 25 MB each). */
function FilesEditor({ files, readOnly, spaceId, onCommit }: { files: DbFile[]; readOnly: boolean; spaceId: string; onCommit: (value: DbValue) => void }) {
  const [busy, setBusy] = useState(false)
  async function add(list: FileList | null) {
    if (!list?.length) return
    setBusy(true)
    try {
      const added: DbFile[] = []
      for (const file of Array.from(list)) {
        const form = new FormData()
        form.append('file', file)
        added.push(await api.post<DbFile>(`/spaces/${spaceId}/files`, form))
      }
      onCommit([...files, ...added])
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-1 px-2 py-1">
      {files.map((f) => (
        <div key={f.id} className="flex items-center gap-2 text-[13px]">
          <Paperclip className="size-3.5 shrink-0 text-muted-foreground" />
          <a href={f.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate underline-offset-2 hover:underline">
            {f.name}
          </a>
          {!readOnly && (
            <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onCommit(files.filter((x) => x.id !== f.id))} className="text-muted-foreground hover:text-foreground">
              <X className="size-3.5" />
            </button>
          )}
        </div>
      ))}
      {!files.length && readOnly && <p className="text-[13px] text-muted-foreground">Empty</p>}
      {!readOnly && (
        <label className={cn('inline-flex cursor-pointer items-center gap-1.5 text-[12.5px] text-muted-foreground hover:text-foreground', busy && 'pointer-events-none opacity-60')}>
          <Upload className="size-3.5" /> {busy ? 'Uploading…' : 'Add a file'}
          <input type="file" multiple hidden onChange={(e) => add(e.target.files)} />
        </label>
      )}
    </div>
  )
}

// ---- adding and changing a field ----

export type FieldDraft = { name: string; type: FieldType; choices?: string[]; format?: 'plain' | 'currency' | 'percent'; currency?: string; decimals?: number; link?: string }

/** The dialog that adds a field to a table (`field` absent) or changes one: its name, type and the type's settings. */
export function FieldDialog({ open, onOpenChange, field, table, tables, onSave }: { open: boolean; onOpenChange: (open: boolean) => void; field: DbField | null; table: DbTable; tables: DbTable[]; onSave: (draft: FieldDraft) => Promise<void> }) {
  const [name, setName] = useState('')
  const [type, setType] = useState<FieldType>('text')
  const [choices, setChoices] = useState('')
  const [format, setFormat] = useState<'plain' | 'currency' | 'percent'>('plain')
  const [currency, setCurrency] = useState('USD')
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    setName(field?.name ?? '')
    setType(field?.type ?? 'text')
    setChoices((field?.choices ?? []).join('\n'))
    setFormat(field?.format ?? 'plain')
    setCurrency(field?.currency ?? 'USD')
    setLink(field?.link ?? tables.find((t) => t.id !== table.id)?.id ?? table.id)
  }, [open, field, table, tables])
  const first = field && table.fields[0]?.id === field.id
  const types = (Object.keys(FIELD_LABEL) as FieldType[]).filter((t) => !first || !['checkbox', 'file', 'link', 'multi_select'].includes(t))

  async function submit() {
    if (!name.trim()) return toast.error('Give the field a name.')
    setBusy(true)
    try {
      await onSave({
        name: name.trim(),
        type,
        ...(type === 'select' || type === 'multi_select' ? { choices: choices.split('\n').map((c) => c.trim()).filter(Boolean) } : {}),
        ...(type === 'number' ? { format, ...(format === 'currency' ? { currency: currency.trim().toUpperCase() || 'USD' } : {}) } : {}),
        ...(type === 'link' ? { link } : {}),
      })
      onOpenChange(false)
    } catch {
      // The error is shown where the change was sent.
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{field ? `Edit ${field.name}` : `New field in ${table.name}`}</DialogTitle>
          {field && field.type !== type && <DialogDescription>Each value is converted to the new type; values that do not fit it are cleared.</DialogDescription>}
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="field-name">Name</Label>
            <Input id="field-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder="Company, Stage, Close date…" />
          </div>
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={type} onValueChange={(v) => setType(v as FieldType)}>
              <SelectTrigger className="w-full justify-between" aria-label="Type">
                <SelectValue>
                  {(v: FieldType) => {
                    const Icon = FIELD_ICONS[v]
                    return (
                      <span className="flex items-center gap-2">
                        <Icon className="size-3.5 text-muted-foreground" /> {FIELD_LABEL[v]}
                      </span>
                    )
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {types.map((t) => {
                  const Icon = FIELD_ICONS[t]
                  return (
                    <SelectItem key={t} value={t}>
                      <Icon className="size-3.5 text-muted-foreground" /> {FIELD_LABEL[t]}
                    </SelectItem>
                  )
                })}
              </SelectContent>
            </Select>
          </div>
          {(type === 'select' || type === 'multi_select') && (
            <div className="space-y-1.5">
              <Label htmlFor="field-choices">Choices, one a line, in order</Label>
              <Textarea id="field-choices" value={choices} onChange={(e) => setChoices(e.target.value)} rows={5} placeholder={'Lead\nQualified\nProposal\nWon\nLost'} />
            </div>
          )}
          {type === 'number' && (
            <div className="flex gap-3">
              <div className="flex-1 space-y-1.5">
                <Label>Format</Label>
                <Select value={format} onValueChange={(v) => setFormat(v as typeof format)}>
                  <SelectTrigger className="w-full justify-between" aria-label="Format">
                    <SelectValue>{(v: string) => ({ plain: 'Number', currency: 'Currency', percent: 'Percent' })[v] ?? v}</SelectValue>
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    <SelectItem value="plain">Number</SelectItem>
                    <SelectItem value="currency">Currency</SelectItem>
                    <SelectItem value="percent">Percent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {format === 'currency' && (
                <div className="w-24 space-y-1.5">
                  <Label htmlFor="field-currency">Currency</Label>
                  <Input id="field-currency" value={currency} maxLength={3} onChange={(e) => setCurrency(e.target.value)} />
                </div>
              )}
            </div>
          )}
          {type === 'link' && (
            <div className="space-y-1.5">
              <Label>Records of</Label>
              <Select value={link} onValueChange={(v) => setLink(String(v))}>
                <SelectTrigger className="w-full justify-between" aria-label="Linked table">
                  <SelectValue>{(v: string) => tables.find((t) => t.id === v)?.name ?? 'Pick a table'}</SelectValue>
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {tables.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {field ? 'Save' : 'Add field'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
