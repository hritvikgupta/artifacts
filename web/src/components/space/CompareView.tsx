import { type CSSProperties, useEffect, useMemo, useState } from 'react'
import { type Column, columnPinningFeature, columnSizingFeature, createColumnHelper, tableFeatures, useTable } from '@tanstack/react-table'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Award, Check, CircleCheck, Columns3, ExternalLink, MessageSquare, Minus, MoreHorizontal, Pencil, Plus, Scale, Star, Target, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button, buttonVariants } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { api, atLeast, type CompareCell, type CompareOption, type Criterion, type Item, type Role, type Thread } from '@/lib/api'
import { cn } from '@/lib/utils'
import { CriterionDialog, type CriterionForm, type Op, OptionDialog, type OptionForm, ValueDialog, type ValueForm, VerdictDialog } from './compare/CompareDialogs'
import { ItemBar, useInItemRow, useItemAbout } from '@/components/space/ItemBar'

/** What a new comment would be on: an option, or one of its values. */
export type CompareSelection = { option: string; criterion?: string; label: string }
type View = 'cards' | 'table'

const features = tableFeatures({ columnSizingFeature, columnPinningFeature })
const helper = createColumnHelper<typeof features, Criterion>()
/** The criterion column, and the narrowest and widest an option column gets (the table fills the width between). */
const LABEL_W = 232
const OPTION_MIN = 184
const OPTION_MAX = 320

function money(n: number, currency = 'USD') {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n)
  } catch {
    return `${currency} ${n.toLocaleString('en-US')}`
  }
}

/** A value as people read it: money in its currency, a number with its unit, a rating out of its max. */
function formatValue(c: Criterion, v: CompareCell['value']) {
  if (v === null) return 'Not found'
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (typeof v === 'string') return v
  if (c.type === 'money') return money(v, c.currency)
  if (c.type === 'percent') return `${v.toLocaleString('en-US')}%`
  if (c.type === 'rating') return `${v.toLocaleString('en-US')} / ${c.max ?? 5}`
  return `${v.toLocaleString('en-US')}${c.unit ? ` ${c.unit}` : ''}`
}

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** The best option(s) per criterion that has a better direction; ties all count, all-equal rows mark none. */
function bestOf(criteria: Criterion[], options: CompareOption[]) {
  const out = new Map<string, Set<string>>()
  for (const c of criteria) {
    if (!c.better) continue
    const scored = options.flatMap((o) => {
      const v = o.values[c.key]?.value
      return typeof v === 'number' ? [{ id: o.id, n: v }] : typeof v === 'boolean' ? [{ id: o.id, n: Number(v) }] : []
    })
    if (scored.length < 2) continue
    const top = c.better === 'higher' ? Math.max(...scored.map((x) => x.n)) : Math.min(...scored.map((x) => x.n))
    const best = scored.filter((x) => x.n === top).map((x) => x.id)
    if (best.length < scored.length) out.set(c.key, new Set(best))
  }
  return out
}

/** One value: the best in its row in green with a check; "Not found" in italics; nothing yet as a dash. */
function Value({ c, cell, best, compact }: { c: Criterion; cell: CompareCell | undefined; best: boolean; compact?: boolean }) {
  if (!cell) return <span className="text-muted-foreground/60">—</span>
  const v = cell.value
  if (v === null) return <span className="text-[13px] text-muted-foreground italic">Not found</span>
  return (
    <span className={cn('inline-flex min-w-0 gap-0.5', compact ? 'items-center gap-2' : 'flex-col')}>
      {cell.image && (
        // A picture of this value (the case, the colour): a thumbnail in the table, a small one in a card's list.
        <span className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded-md border bg-white', compact ? 'size-6 p-0.5' : 'mb-1.5 h-20 w-full max-w-36 p-1.5')}>
          <img src={cell.image} alt="" loading="lazy" referrerPolicy="no-referrer" className="max-h-full max-w-full min-h-0 object-contain" />
        </span>
      )}
      <span className={cn('inline-flex items-center gap-1.5', best && 'font-semibold text-emerald-700')}>
        {c.type === 'yes_no' ? (
          v ? <Check className="size-4 shrink-0 text-emerald-600" /> : <X className="size-4 shrink-0 text-muted-foreground/70" />
        ) : c.type === 'rating' ? (
          <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" />
        ) : null}
        <span className="min-w-0">{formatValue(c, v)}</span>
        {best && <CircleCheck aria-label="Best in this row" className="size-3.5 shrink-0 text-emerald-600" />}
      </span>
      {cell.note && !compact && <span className="text-xs leading-snug text-muted-foreground">{cell.note}</span>}
    </span>
  )
}

function Source({ url }: { url: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      title={url}
      onClick={(e) => e.stopPropagation()}
      className="mt-1 flex w-fit max-w-full items-center gap-1 truncate text-[11px] text-muted-foreground hover:text-foreground hover:underline"
    >
      <ExternalLink className="size-3 shrink-0" />
      <span className="truncate">{host(url)}</span>
    </a>
  )
}

function CommentCount({ n, onClick }: { n: number; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Open the comments here"
      className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 hover:bg-amber-200"
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
    >
      <MessageSquare className="size-3" /> {n}
    </button>
  )
}

function PickBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-(--pick) px-2 py-0.5 text-[11px] leading-4 font-semibold text-(--pick-on)">
      <Award className="size-3" /> Our pick
    </span>
  )
}

/** An option's own label beside the pick's: "Budget pick", "Runner-up". */
function OptionBadge({ text }: { text: string }) {
  return <span className="inline-flex items-center rounded-full border border-(--pick-line) bg-(--pick-soft) px-2 py-0.5 text-[11px] leading-4 font-semibold text-(--pick-ink)">{text}</span>
}

/** Who it suits. */
function BestFor({ text, className }: { text: string; className?: string }) {
  return (
    <p className={cn('flex items-start gap-1.5 text-[13px] leading-snug', className)}>
      <Target className="mt-0.5 size-3.5 shrink-0 text-(--pick)" />
      <span>
        <span className="text-muted-foreground">Best for </span>
        {text}
      </span>
    </p>
  )
}

/** An option's picture; where others have one and it has none, a plain tile with its initial keeps the cards in line. */
function Picture({ option, className, eager }: { option: CompareOption; className: string; eager?: boolean }) {
  return (
    // Flex, not grid: a box of fixed height gives its picture a height to fit in.
    <div className={cn('flex items-center justify-center overflow-hidden bg-white', className)}>
      {option.image ? (
        <img src={option.image} alt={option.title} loading={eager ? 'eager' : 'lazy'} referrerPolicy="no-referrer" className="max-h-full max-w-full min-h-0 object-contain" />
      ) : (
        <span className="grid size-14 place-items-center rounded-xl bg-muted text-xl font-semibold text-muted-foreground">{option.title.slice(0, 1).toUpperCase()}</span>
      )}
    </div>
  )
}

function ProsCons({ option, max, twoColumns }: { option: CompareOption; max?: number; twoColumns?: boolean }) {
  const pros = option.pros?.slice(0, max) ?? []
  const cons = option.cons?.slice(0, max) ?? []
  if (!pros.length && !cons.length) return null
  const list = (items: string[], good: boolean) =>
    items.length > 0 && (
      <ul className="space-y-1.5 text-[13px] leading-snug">
        {items.map((p) => (
          <li key={p} className={cn('flex gap-2', !good && 'text-muted-foreground')}>
            {good ? <Plus className="mt-0.5 size-3.5 shrink-0 text-emerald-600" /> : <Minus className="mt-0.5 size-3.5 shrink-0 text-rose-500" />}
            <span>{p}</span>
          </li>
        ))}
      </ul>
    )
  return (
    <div className={cn('grid gap-3', twoColumns && 'sm:grid-cols-2')}>
      {list(pros, true)}
      {list(cons, false)}
    </div>
  )
}

/** A "more" menu for editors: shown on hover or focus of what it belongs to. */
function MoreMenu({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            aria-label={label}
            onClick={(e) => e.stopPropagation()}
            className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover/more:opacity-100 hover:bg-muted hover:text-foreground focus-visible:opacity-100 data-popup-open:opacity-100"
          />
        }
      >
        <MoreHorizontal className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48" onClick={(e) => e.stopPropagation()}>
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * A comparison: a card for each option (the pick first and large, with why) and a table with the criteria
 * in rows and the options in columns, the criterion names fixed on the left and the best value in each row
 * marked. People with edit access add and edit options and criteria (Add, the ⋯ menus, or double-click),
 * set a value (double-click it), mark the pick, reorder, and delete with Undo; each is an operation the server
 * applies. Selecting an option or a value is what a new comment is on.
 */
export function CompareView({ item, role, threads, activeThreadId, onFocusThread, onSelection, render, initialView }: {
  item: Item
  role: Role
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (selection: CompareSelection | null) => void
  /** Drawn for a screenshot: laid out at full height, nothing scrolls inside. */
  render?: boolean
  initialView?: View
}) {
  const criteria = useMemo(() => item.data.criteria ?? [], [item.data.criteria])
  const options = useMemo(() => item.data.options ?? [], [item.data.options])
  const canEdit = atLeast(role, 'edit') && !render
  const [view, setView] = useState<View>(initialView ?? 'cards')
  const [diffOnly, setDiffOnly] = useState(false)
  const [selected, setSelected] = useState<{ option: string; criterion?: string } | null>(null)
  const [optionForm, setOptionForm] = useState<OptionForm | null>(null)
  const [criterionForm, setCriterionForm] = useState<CriterionForm | null>(null)
  const [valueForm, setValueForm] = useState<ValueForm | null>(null)
  const [verdictOpen, setVerdictOpen] = useState(false)
  const best = useMemo(() => bestOf(criteria, options), [criteria, options])
  const highlighted = criteria.filter((c) => c.highlight)
  const pick = options.find((o) => o.pick)
  const pictures = options.some((o) => o.image)

  // Open threads by option, and by option and criterion.
  const open = useMemo(() => {
    const byOption = new Map<string, Thread[]>()
    const byCell = new Map<string, Thread[]>()
    for (const t of threads) {
      if (t.resolved || t.anchor.kind !== 'option') continue
      byOption.set(t.anchor.id, [...(byOption.get(t.anchor.id) ?? []), t])
      const k = `${t.anchor.id}|${t.anchor.criterion ?? ''}`
      byCell.set(k, [...(byCell.get(k) ?? []), t])
    }
    return { byOption, byCell }
  }, [threads])

  useEffect(() => {
    const o = selected && options.find((x) => x.id === selected.option)
    const c = selected?.criterion ? criteria.find((x) => x.key === selected.criterion) : undefined
    onSelection(o ? { option: o.id, criterion: c?.key, label: c ? `${o.title} · ${c.label}` : o.title } : null)
  }, [selected, options, criteria, onSelection])

  // Opening a comment in the panel shows what it is on.
  useEffect(() => {
    const t = threads.find((x) => x.id === activeThreadId)
    if (t?.anchor.kind !== 'option') return
    const { id, criterion } = t.anchor
    setSelected({ option: id, criterion })
    if (criterion) setView('table')
    requestAnimationFrame(() => {
      const sel = criterion ? `[data-option="${id}"][data-criterion="${criterion}"]` : `[data-option="${id}"]`
      document.querySelector(sel)?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThreadId])

  // Differences only: rows where the options do not all have the same value.
  const rows = useMemo(
    () => (diffOnly ? criteria.filter((c) => new Set(options.map((o) => JSON.stringify(o.values[c.key]?.value ?? null))).size > 1) : criteria),
    [criteria, options, diffOnly],
  )

  const columns = useMemo(
    () =>
      helper.columns([
        helper.display({ id: 'criterion', size: LABEL_W }),
        ...options.map((o) => helper.display({ id: o.id, size: OPTION_MIN })),
      ]),
    [options],
  )
  const table = useTable({ features, columns, data: rows, getRowId: (c) => c.key, initialState: { columnPinning: { start: ['criterion'], end: [] } } })

  // The criterion column is pinned at its own width; the option columns share the rest of the table.
  const pinned = (column: Column<typeof features, Criterion, unknown>): CSSProperties =>
    column.getIsPinned() === 'start' ? { position: 'sticky', insetInlineStart: column.getStart('start'), zIndex: 2, width: column.getSize() } : {}

  const post = (ops: Op[]) => api.post(`/items/${item.id}/compare/ops`, { ops })
  const send = (ops: Op[]) => post(ops).catch((err) => toast.error((err as Error).message))
  const select = (option: string, criterion?: string) => setSelected({ option, criterion })
  const isSelected = (option: string, criterion?: string) => selected?.option === option && selected.criterion === criterion

  /** Deletes an option; Undo puts it back where it was, with its values (and the pick, if it was). */
  function removeOption(id: string) {
    const o = options.find((x) => x.id === id)
    if (!o) return
    const index = options.indexOf(o)
    setOptionForm(null)
    setSelected(null)
    post([{ op: 'delete_option', id }])
      .then(() => toast(`Deleted “${o.title}”`, { action: { label: 'Undo', onClick: () => void send([{ op: 'add_option', option: { ...o }, index }]) } }))
      .catch((err) => toast.error((err as Error).message))
  }
  /** Deletes a criterion with its values; Undo puts both back. */
  function removeCriterion(key: string) {
    const c = criteria.find((x) => x.key === key)
    if (!c) return
    const index = criteria.indexOf(c)
    const cells = options.flatMap((o) => (o.values[key] ? [{ option: o.id, cell: o.values[key] }] : []))
    setCriterionForm(null)
    post([{ op: 'delete_criterion', key }])
      .then(() =>
        toast(`Deleted “${c.label}”`, {
          action: { label: 'Undo', onClick: () => void send([{ op: 'add_criterion', criterion: { ...c }, index }, ...cells.map(({ option, cell }): Op => ({ op: 'set_value', option, criterion: key, value: cell.value, ...(cell.note ? { note: cell.note } : {}), ...(cell.source ? { source: cell.source } : {}) }))]) },
        }),
      )
      .catch((err) => toast.error((err as Error).message))
  }

  const optionMenu = (o: CompareOption) => {
    if (!canEdit) return null
    const i = options.indexOf(o)
    return (
      <MoreMenu label={`More for ${o.title}`}>
        <DropdownMenuItem onClick={() => setOptionForm({ mode: 'edit', id: o.id })}>
          <Pencil /> Edit option
        </DropdownMenuItem>
        {o.pick ? (
          <>
            <DropdownMenuItem onClick={() => setVerdictOpen(true)}>
              <Scale /> Edit the verdict
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => send([{ op: 'change_option', id: o.id, fields: { pick: false } }])}>
              <Award /> No longer the pick
            </DropdownMenuItem>
          </>
        ) : (
          <DropdownMenuItem onClick={() => setOptionForm({ mode: 'edit', id: o.id })}>
            <Award /> Make it the pick…
          </DropdownMenuItem>
        )}
        <DropdownMenuItem disabled={i === 0} onClick={() => send([{ op: 'move_option', id: o.id, before: options[i - 1].id }])}>
          <ArrowLeft /> Move left
        </DropdownMenuItem>
        <DropdownMenuItem disabled={i === options.length - 1} onClick={() => send([{ op: 'move_option', id: o.id, before: options[i + 2]?.id ?? null }])}>
          <ArrowRight /> Move right
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => removeOption(o.id)}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </MoreMenu>
    )
  }
  const criterionMenu = (c: Criterion) => {
    if (!canEdit) return null
    const i = criteria.indexOf(c)
    return (
      <MoreMenu label={`More for ${c.label}`}>
        <DropdownMenuItem onClick={() => setCriterionForm({ mode: 'edit', key: c.key })}>
          <Pencil /> Edit criterion
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setCriterionForm({ mode: 'new', index: i + 1, group: c.group })}>
          <Plus /> Add one below
        </DropdownMenuItem>
        <DropdownMenuItem disabled={i === 0} onClick={() => send([{ op: 'move_criterion', key: c.key, before: criteria[i - 1].key }])}>
          <ArrowUp /> Move up
        </DropdownMenuItem>
        <DropdownMenuItem disabled={i === criteria.length - 1} onClick={() => send([{ op: 'move_criterion', key: c.key, before: criteria[i + 2]?.key ?? null }])}>
          <ArrowDown /> Move down
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => removeCriterion(c.key)}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </MoreMenu>
    )
  }

  const dialogs = (
    <>
      <OptionDialog form={optionForm} options={options} onClose={() => setOptionForm(null)} onSend={post} onDelete={removeOption} />
      <CriterionDialog form={criterionForm} criteria={criteria} onClose={() => setCriterionForm(null)} onSend={post} onDelete={removeCriterion} />
      <ValueDialog form={valueForm} options={options} criteria={criteria} onClose={() => setValueForm(null)} onSend={post} />
      <VerdictDialog open={verdictOpen} verdict={item.data.verdict ?? ''} onClose={() => setVerdictOpen(false)} onSend={post} />
    </>
  )
  const addMenu = canEdit && (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="sm" />}>
        <Plus /> Add
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem onClick={() => setOptionForm({ mode: 'new' })}>Option</DropdownMenuItem>
        <DropdownMenuItem onClick={() => setCriterionForm({ mode: 'new' })}>Criterion</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => setVerdictOpen(true)}>{item.data.verdict ? 'Edit the verdict' : 'Verdict'}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )

  if (!options.length) {
    return (
      <div className="grid h-full place-items-center px-6 text-center">
        <div className="max-w-sm">
          <Columns3 className="mx-auto size-8 text-(--pick)" />
          <h2 className="mt-3 font-semibold">Nothing compared yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">@mention an agent in the chat to research the options and compare them here, with a card for each and a table of their values{canEdit ? ', or add the first option yourself' : ''}.</p>
          {canEdit && <div className="mt-4 flex justify-center">{addMenu}</div>}
        </div>
        {dialogs}
      </div>
    )
  }

  const link = (o: CompareOption, variant: 'default' | 'outline' = 'outline', size: 'xs' | 'sm' | 'default' = 'sm') =>
    o.url && (
      <a href={o.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className={cn(buttonVariants({ variant, size }), 'max-w-full')}>
        <span className="truncate">{o.link_label ?? 'Open'}</span>
        <ExternalLink className="opacity-60" />
      </a>
    )

  /** The highlighted criteria as a list of label and value, the best marked. */
  const stats = (o: CompareOption) =>
    highlighted.length > 0 && (
      <dl className="divide-y rounded-lg border text-[13px]">
        {highlighted.map((c) => (
          <div key={c.key} className="flex items-center justify-between gap-3 px-3 py-2">
            <dt className="min-w-0 truncate text-muted-foreground" title={c.label}>
              {c.label}
            </dt>
            {/* The value is never cut; the label gives way. */}
            <dd className="shrink-0 text-right font-medium whitespace-nowrap">
              <Value c={c} cell={o.values[c.key]} best={!!best.get(c.key)?.has(o.id)} compact />
            </dd>
          </div>
        ))}
      </dl>
    )

  const optionThreads = (o: CompareOption) => open.byOption.get(o.id)
  const card = (o: CompareOption) => {
    const t = optionThreads(o)
    return (
      <article
        key={o.id}
        data-option={o.id}
        onClick={() => select(o.id)}
        onDoubleClick={() => canEdit && setOptionForm({ mode: 'edit', id: o.id })}
        className={cn('group/more flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-xl border bg-background shadow-xs transition-shadow hover:shadow-sm', isSelected(o.id) && 'ring-2 ring-(--pick)/40')}
      >
        {pictures && <Picture option={o} eager={render} className="h-40 border-b p-4" />}
        <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
          <div className="flex items-start gap-2">
            <span className="mt-px grid size-5 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-semibold tabular-nums">{options.indexOf(o) + 1}</span>
            <div className="min-w-0 flex-1">
              {o.badge && (
                <div className="mb-1.5">
                  <OptionBadge text={o.badge} />
                </div>
              )}
              <h3 className="text-[15px] leading-snug font-semibold">{o.title}</h3>
              {o.subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{o.subtitle}</p>}
            </div>
            {t && <CommentCount n={t.length} onClick={() => onFocusThread(t[0].id)} />}
            {optionMenu(o)}
          </div>
          {o.best_for && <BestFor text={o.best_for} />}
          {stats(o)}
          {o.summary && <p className="line-clamp-3 text-[13px] leading-relaxed text-muted-foreground">{o.summary}</p>}
          <ProsCons option={o} max={3} />
        </div>
        {o.url && <div className="border-t px-4 py-3">{link(o)}</div>}
      </article>
    )
  }

  const tabs = (
    <div className="flex shrink-0 rounded-lg bg-muted p-0.5" role="tablist">
      {(['cards', 'table'] as const).map((v) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={view === v}
          onClick={() => setView(v)}
          className={cn('rounded-md px-3 py-1 text-[13px] font-medium transition-colors', view === v ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}
        >
          {v === 'cards' ? 'Cards' : 'Table'}
        </button>
      ))}
    </div>
  )

  // Under the space page's row: its controls go there, its description into the row's ⋯ menu.
  const inRow = useInItemRow(item.id)
  useItemAbout(item.id, item.data.subtitle)
  let lastGroup: string | undefined
  return (
    <div className={cn('flex flex-col bg-muted/20', render ? 'min-h-svh' : 'h-full min-h-0')}>
      <ItemBar itemId={item.id} className="flex shrink-0 items-center gap-3 border-b bg-background px-5 py-3">
        {!inRow && (
          <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground" title={item.data.subtitle}>
            {item.data.subtitle ?? `${options.length} options on ${criteria.length} criteria`}
          </p>
        )}
        {view === 'table' && (
          <label className="flex shrink-0 cursor-pointer items-center gap-2 text-[13px] text-muted-foreground select-none">
            <input type="checkbox" checked={diffOnly} onChange={(e) => setDiffOnly(e.target.checked)} className="size-3.5 accent-foreground" />
            Differences only
          </label>
        )}
        {addMenu}
        {tabs}
      </ItemBar>

      {view === 'cards' ? (
        <div className={cn(!render && 'min-h-0 flex-1 overflow-y-auto')}>
          <div className="mx-auto max-w-6xl space-y-6 px-6 py-6">
            {/* With a pick, the verdict is said once: on the pick's card. */}
            {item.data.verdict && !pick && (
              <section className="flex gap-3 rounded-xl border bg-background px-5 py-4 shadow-xs">
                <Scale className="mt-0.5 size-5 shrink-0 text-(--pick)" />
                <div className="min-w-0">
                  <h2 className="text-[13px] font-medium text-muted-foreground">Verdict</h2>
                  <p className="mt-1 text-[15px] leading-relaxed">{item.data.verdict}</p>
                </div>
              </section>
            )}
            {pick && (
              <article
                data-option={pick.id}
                onClick={() => select(pick.id)}
                onDoubleClick={() => canEdit && setOptionForm({ mode: 'edit', id: pick.id })}
                className={cn('group/more cursor-pointer overflow-hidden rounded-xl border border-(--pick-line) bg-background shadow-xs', isSelected(pick.id) && 'ring-2 ring-(--pick)/40')}
              >
                <div className={cn('grid', pictures && 'md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]')}>
                  {pictures && <Picture option={pick} eager className="h-64 border-b p-6 md:h-auto md:min-h-64 md:border-r md:border-b-0" />}
                  <div className="flex min-w-0 flex-col gap-4 p-6">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <PickBadge />
                          {pick.badge && <OptionBadge text={pick.badge} />}
                        </div>
                        <h3 className="mt-2.5 text-xl leading-tight font-semibold">{pick.title}</h3>
                        {pick.subtitle && <p className="mt-1 text-sm text-muted-foreground">{pick.subtitle}</p>}
                      </div>
                      {optionThreads(pick) && <CommentCount n={optionThreads(pick)!.length} onClick={() => onFocusThread(optionThreads(pick)![0].id)} />}
                      {optionMenu(pick)}
                    </div>
                    {(item.data.verdict ?? pick.why) && (
                      <div className="flex gap-2.5">
                        <Scale className="mt-1 size-4 shrink-0 text-(--pick)" />
                        <p className="text-[15px] leading-relaxed">{item.data.verdict ?? pick.why}</p>
                      </div>
                    )}
                    {pick.best_for && <BestFor text={pick.best_for} />}
                    {stats(pick)}
                    <ProsCons option={pick} max={4} twoColumns />
                    <div className="flex flex-wrap gap-2 pt-1">
                      {link(pick, 'default', 'default')}
                      <button type="button" className={cn(buttonVariants({ variant: 'outline' }))} onClick={(e) => (e.stopPropagation(), setView('table'))}>
                        Compare all {options.length} side by side
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            )}
            {options.length > (pick ? 1 : 0) && (
              <section>
                {pick && <h2 className="mb-3 text-[13px] font-medium text-muted-foreground">The other {options.length - 1 === 1 ? 'option' : `${options.length - 1} options`}</h2>}
                <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(17rem,1fr))]">{options.filter((o) => o !== pick).map(card)}</div>
              </section>
            )}
          </div>
        </div>
      ) : (
        <div className={cn('bg-background', !render && 'min-h-0 flex-1 overflow-auto')}>
          <table className="border-separate border-spacing-0 text-sm" style={{ width: '100%', minWidth: LABEL_W + options.length * OPTION_MIN, maxWidth: LABEL_W + options.length * OPTION_MAX, tableLayout: 'fixed' }}>
            <thead className={cn(!render && 'sticky top-0 z-10')}>
              {table.getHeaderGroups().map((group) => (
                <tr key={group.id}>
                  {group.headers.map((header) => {
                    const col = header.column
                    if (col.id === 'criterion') {
                      return (
                        <th key={header.id} style={pinned(col)} className="border-r border-b bg-background px-4 py-3 text-left align-bottom text-xs font-medium text-muted-foreground">
                          {rows.length === criteria.length ? `${criteria.length} criteria` : `${rows.length} of ${criteria.length} criteria differ`}
                        </th>
                      )
                    }
                    const o = options.find((x) => x.id === col.id)!
                    const t = open.byCell.get(`${o.id}|`)
                    return (
                      <th
                        key={header.id}
                        style={pinned(col)}
                        data-option={o.id}
                        onClick={() => select(o.id)}
                        onDoubleClick={() => canEdit && setOptionForm({ mode: 'edit', id: o.id })}
                        className={cn(
                          'group/more cursor-pointer border-r border-b bg-background px-4 pt-3 pb-3 text-left align-top font-normal',
                          // Solid, not tinted: the header stays put while the rows scroll under it.
                          o.pick && 'bg-(--pick-soft) shadow-[inset_0_3px_0_var(--pick)]',
                          isSelected(o.id) && 'bg-muted',
                        )}
                      >
                        {pictures && <Picture option={o} eager={render} className="mb-3 h-24 rounded-lg border p-2 [&>span]:size-10 [&>span]:text-base" />}
                        {(o.pick || o.badge) && (
                          <div className="mb-1.5 flex flex-wrap gap-1">
                            {o.pick && <PickBadge />}
                            {o.badge && <OptionBadge text={o.badge} />}
                          </div>
                        )}
                        <div className="flex items-start gap-1.5">
                          <span className="min-w-0 flex-1 text-[14px] leading-snug font-semibold">{o.title}</span>
                          {t && <CommentCount n={t.length} onClick={() => onFocusThread(t[0].id)} />}
                          {optionMenu(o)}
                        </div>
                        {o.subtitle && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{o.subtitle}</p>}
                        {o.best_for && <BestFor text={o.best_for} className="mt-2 text-xs" />}
                        {o.url && <div className="mt-2.5">{link(o, 'outline', 'xs')}</div>}
                      </th>
                    )
                  })}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.flatMap((row) => {
                const c = row.original
                const out = []
                if (c.group && c.group !== lastGroup) {
                  out.push(
                    <tr key={`g-${c.group}`}>
                      <td colSpan={options.length + 1} className="border-b bg-muted/50 p-0">
                        <span className="sticky left-0 inline-block px-4 pt-3 pb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{c.group}</span>
                      </td>
                    </tr>,
                  )
                }
                lastGroup = c.group
                out.push(
                  <tr key={row.id} className="group/row">
                    {row.getAllCells().map((cell) => {
                      const col = cell.column
                      if (col.id === 'criterion') {
                        return (
                          <th
                            key={cell.id}
                            scope="row"
                            style={pinned(col)}
                            onDoubleClick={() => canEdit && setCriterionForm({ mode: 'edit', key: c.key })}
                            className="group/more border-r border-b bg-background px-4 py-3 text-left align-top font-normal group-hover/row:bg-muted/30"
                          >
                            <div className="flex items-start gap-1.5">
                              <div className="min-w-0 flex-1">
                                <span className="block text-[13px] font-medium">{c.label}</span>
                                {(c.note || c.better) && (
                                  <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                                    {[c.better && (c.better === 'higher' ? 'Higher is better' : 'Lower is better'), c.note].filter(Boolean).join(' · ')}
                                  </span>
                                )}
                              </div>
                              {criterionMenu(c)}
                            </div>
                          </th>
                        )
                      }
                      const o = options.find((x) => x.id === col.id)!
                      const v = o.values[c.key]
                      const isBest = !!best.get(c.key)?.has(o.id)
                      const t = open.byCell.get(`${o.id}|${c.key}`)
                      return (
                        <td
                          key={cell.id}
                          style={pinned(col)}
                          data-option={o.id}
                          data-criterion={c.key}
                          title={canEdit ? 'Double-click to edit' : undefined}
                          onClick={() => select(o.id, c.key)}
                          onDoubleClick={() => canEdit && setValueForm({ option: o.id, criterion: c.key })}
                          className={cn(
                            'cursor-pointer border-r border-b px-4 py-3 align-top group-hover/row:bg-muted/30',
                            o.pick && 'bg-(--pick-soft)/30',
                            isSelected(o.id, c.key) && 'bg-muted! shadow-[inset_0_0_0_1.5px_var(--pick)]',
                          )}
                        >
                          <div className="flex items-start gap-2">
                            <div className="min-w-0 flex-1">
                              <Value c={c} cell={v} best={isBest} />
                              {v?.source && <Source url={v.source} />}
                            </div>
                            {t && <CommentCount n={t.length} onClick={() => onFocusThread(t[0].id)} />}
                          </div>
                        </td>
                      )
                    })}
                  </tr>,
                )
                return out
              })}
            </tbody>
          </table>
        </div>
      )}
      {dialogs}
    </div>
  )
}
