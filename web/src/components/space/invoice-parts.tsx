/**
 * The parts of an invoice page that edit it in place: text, a day picker, the row menu, the add button, a percent,
 * a labelled choice, and the how-to above the page.
 */
import { useState } from 'react'
import { ArrowDown, ArrowUp, CalendarDays, CheckCircle2, CircleHelp, MoreHorizontal, Plus, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { formatDateToString, parseLocalDate } from '@/lib/data-grid-utils'
import { cn } from '@/lib/utils'
import { longDay } from './invoice-format'


/** Text that reads as text until it is pointed at; saves when it loses focus (or on Enter), only when changed. */
export function Edit({ value, onSave, className, placeholder, label, type = 'text' }: { value: string; onSave: (v: string) => void; className?: string; placeholder?: string; label: string; type?: 'text' | 'number' | 'email' }) {
  const [v, setV] = useState(value)
  // A new value from the server (another person's edit, or this save) replaces what is typed.
  const [was, setWas] = useState(value)
  if (was !== value) {
    setWas(value)
    setV(value)
  }
  return (
    <input
      type={type}
      value={v}
      aria-label={label}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onSave(v)}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      className={cn(
        'w-full min-w-0 rounded-[3px] border border-transparent bg-transparent px-1.5 py-px outline-none transition-colors placeholder:text-muted-foreground/60',
        'hover:border-border hover:bg-background focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/20',
        '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none',
        className,
      )}
    />
  )
}

export type HowToStep = { title: string; done: boolean; optional?: boolean; body: React.ReactNode }

/** A how-to above a page: its steps, each ticked off as it is done, the next one marked; a finished step folds. */
export function HowTo({ title, steps, footer, onHide }: { title: string; steps: HowToStep[]; footer?: React.ReactNode; onHide: () => void }) {
  const needed = steps.filter((x) => !x.optional)
  const next = steps.findIndex((x) => !x.done && !x.optional)
  return (
    <section aria-label={title} className="mb-3 border bg-background">
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <CircleHelp className="size-3.5 text-muted-foreground" />
        <h2 className="text-[13px] font-semibold">{title}</h2>
        <span className="text-[11.5px] text-muted-foreground">
          {needed.filter((x) => x.done).length} of {needed.length} done
        </span>
        <Button size="icon-xs" variant="ghost" aria-label="Hide how to use" className="ml-auto" onClick={onHide}>
          <X />
        </Button>
      </div>
      <ol className="divide-y">
        {steps.map((x, i) => (
          <li key={x.title} className={cn('flex gap-2.5 px-3 py-2', i === next && 'bg-sky-50/60 dark:bg-sky-500/5')}>
            {x.done ? (
              <CheckCircle2 className="mt-px size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <span className={cn('mt-px flex size-4 shrink-0 items-center justify-center rounded-full border text-[9.5px] font-semibold tabular-nums', i === next ? 'border-sky-600 text-sky-700 dark:border-sky-400 dark:text-sky-300' : 'text-muted-foreground')}>{i + 1}</span>
            )}
            <div className="min-w-0 flex-1">
              <p className={cn('text-[12.5px] font-medium', x.done && 'text-muted-foreground')}>
                {x.title}
                {x.optional && <span className="ml-1.5 font-normal text-muted-foreground">(optional)</span>}
              </p>
              {/* A finished step folds to its title; the rest say how. */}
              {!x.done && <div className="mt-0.5 text-[12px] leading-[1.55] text-muted-foreground">{x.body}</div>}
            </div>
          </li>
        ))}
      </ol>
      {footer && <p className="border-t bg-muted/30 px-3 py-2 text-[12px] text-muted-foreground">{footer}</p>}
    </section>
  )
}


/** Move a section or line up or down, or remove it; shown when its row is pointed at (always on touch). */
export function RowMenu({ label, onUp, onDown, onRemove }: { label: string; onUp: (() => void) | null; onDown: (() => void) | null; onRemove: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-xs" aria-label={label} onClick={(e) => e.stopPropagation()} className="shrink-0 text-muted-foreground data-[popup-open]:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/clause:opacity-100 [@media(hover:hover)]:focus-visible:opacity-100" />}
      >
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuItem disabled={!onUp} onClick={() => onUp?.()}>
          <ArrowUp /> Move up
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!onDown} onClick={() => onDown?.()}>
          <ArrowDown /> Move down
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={onRemove}>
          <Trash2 /> Remove
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AddButton({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button type="button" onClick={onClick} className="mt-2 flex w-full items-center justify-center gap-1 border border-dashed py-1 text-[12px] text-muted-foreground transition-colors hover:border-foreground/30 hover:bg-muted/40 hover:text-foreground">
      <Plus className="size-3.5" />
      {children}
    </button>
  )
}

/** A percent in the totals: 0 (or empty) removes the discount or tax. */
export function Percent({ label, value, onSave }: { label: string; value?: number; onSave: (n: number | null) => void }) {
  return (
    <span className="ml-1 inline-flex items-center">
      <Edit label={label} type="number" value={String(value ?? 0)} className="w-auto min-w-6 text-right [field-sizing:content]" onSave={(v) => onSave(v.trim() === '' ? null : Number(v))} />%
    </span>
  )
}

/** The last day it stands: the date written out, a calendar to change it. */
export function DayPicker({ value, onPick, label = 'Valid until' }: { value?: string; onPick: (day: string | null) => void; label?: string }) {
  const [open, setOpen] = useState(false)
  const date = value ? parseLocalDate(value) : null
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<button type="button" aria-label={label} className="-ml-1.5 inline-flex items-center gap-1.5 rounded-[3px] border whitespace-nowrap border-transparent px-1.5 py-px font-semibold transition-colors hover:border-border hover:bg-background" />}>
        <CalendarDays className="size-3.5 text-muted-foreground" />
        {value ? longDay(value) : <span className="font-normal text-muted-foreground">Set the last day</span>}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar
          autoFocus
          captionLayout="dropdown"
          mode="single"
          defaultMonth={date ?? undefined}
          selected={date ?? undefined}
          onSelect={(d) => {
            onPick(d ? formatDateToString(d) : null)
            setOpen(false)
          }}
        />
      </PopoverContent>
    </Popover>
  )
}

/** A labelled choice from a list, in the app's select. */
export function Pick({ label, value, options, onChange, placeholder }: { label: string; value?: string; options: Array<{ value: string; label: string }>; onChange: (v: string) => void; placeholder?: string }) {
  const shown = options.find((o) => o.value === value)?.label
  return (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <Select value={value ?? null} onValueChange={(x) => x && onChange(String(x))}>
        <SelectTrigger aria-label={label} className="w-full">
          <SelectValue>{() => (shown ? <span className="truncate">{shown}</span> : <span className="text-muted-foreground">{placeholder ?? 'Pick one'}</span>)}</SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
