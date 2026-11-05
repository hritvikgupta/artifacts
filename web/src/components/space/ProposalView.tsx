/**
 * A proposal as one page: who it is for, the day it stands until and the total; the note and the sections
 * (written in the same editor as a record's page, kept as Markdown); the price table with its totals; and its
 * acceptance — the form on the published page, the accepted name, or in the app what the client will see.
 * In the app a bar above it says where it stands (a draft, waiting, changed since published, expired or
 * accepted) and which deal accepting moves. Editors change it in place until it is accepted.
 */
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, CalendarDays, CheckCircle2, CircleHelp, CopyPlus, ExternalLink, Link2, MessageSquare, MoreHorizontal, Plus, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import '@fontsource/instrument-serif/400-italic.css'
import { RecordPage } from '@/components/space/RecordPage'
import { Button } from '@/components/ui/button'
import { Calendar } from '@/components/ui/calendar'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { api, atLeast, type Item, type ProposalAcceptance, type ProposalData, type ProposalDeal, type ProposalInfo, type Role, type Thread } from '@/lib/api'
import { formatDateToString, parseLocalDate } from '@/lib/data-grid-utils'
import { cn } from '@/lib/utils'

export type ProposalSelection = { id: string; label: string }
type Changes = Record<string, unknown>
type Deals = Array<{ id: string; title: string; tables: Array<{ id: string; name: string; fields: Array<{ id: string; name: string; choices: string[] }>; records: Array<{ id: string; label: string }> }> }>

/** The sections' and the note's type: the record page's editor, at reading size. */
const PROSE = 'text-[13.5px] leading-6 text-foreground/90'
/** Whether this viewer hid the how-to (kept in this browser only). */
const GUIDE_KEY = 'artifacts.proposal-guide'
const guideHidden = () => {
  try {
    return localStorage.getItem(GUIDE_KEY) === 'hidden'
  } catch {
    return false
  }
}
const keepGuide = (shown: boolean) => {
  try {
    localStorage.setItem(GUIDE_KEY, shown ? 'shown' : 'hidden')
  } catch {
    // Not kept: it shows again next time.
  }
}

/** The small grey label over a value. */
const LABEL = 'text-[11px] text-muted-foreground'
/** A typed name, as a signature. */
const SIGNATURE = { fontFamily: '"Instrument Serif", ui-serif, Georgia, serif', fontStyle: 'italic' } as const

const money = (n: number, currency: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: n % 1 ? 2 : 0 }).format(n)
const longDay = (d: string | number) => new Date(typeof d === 'number' ? d : `${d}T12:00:00Z`).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
/** How long it still stands, read against today in UTC as the server reads it. */
function daysLeft(d: string) {
  const [y, m, day] = d.split('-').map(Number)
  const n = new Date()
  const diff = Math.round((Date.UTC(y, m - 1, day) - Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate())) / 864e5)
  return diff < 0 ? 'The last day has passed' : diff === 0 ? 'Last day today' : diff === 1 ? '1 day left' : `${diff} days left`
}
function totalsOf(d: ProposalData) {
  const r = (n: number) => Math.round(n * 100) / 100
  const subtotal = r(d.lines.reduce((s, l) => s + l.quantity * l.unit_price, 0))
  const discount = r((subtotal * (d.discount_percent ?? 0)) / 100)
  const tax = r(((subtotal - discount) * (d.tax_percent ?? 0)) / 100)
  return { subtotal, discount, tax, total: r(subtotal - discount + tax) }
}
/** The ids in their new order with one moved a place up (-1) or down (1); null at either end. */
function moved(list: Array<{ id: string }>, id: string, by: -1 | 1) {
  const ids = list.map((x) => x.id)
  const i = ids.indexOf(id)
  const j = i + by
  if (i < 0 || j < 0 || j >= ids.length) return null
  ;[ids[i], ids[j]] = [ids[j], ids[i]]
  return ids
}

/** Text that reads as text until it is pointed at; saves when it loses focus (or on Enter), only when changed. */
function Edit({ value, onSave, className, placeholder, label, type = 'text' }: { value: string; onSave: (v: string) => void; className?: string; placeholder?: string; label: string; type?: 'text' | 'number' | 'email' }) {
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

export function ProposalView({ item, role, threads, activeThreadId, onFocusThread, onSelection, render, onReady, source }: {
  item: Item
  role: Role
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (s: ProposalSelection | null) => void
  render?: boolean
  onReady?: () => void
  source?: string
}) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const own = useQuery({ queryKey: ['proposal', item.id], queryFn: () => api.get<ProposalInfo>(`/items/${item.id}/proposal`), enabled: !source })
  const pub = useQuery({ queryKey: ['proposal-public', source], queryFn: () => api.get<{ acceptance: ProposalAcceptance | null; expired: boolean; can_accept: boolean }>(`${source}/proposal`), enabled: !!source })
  const data = source ? (item.data as unknown as ProposalData) : own.data?.data
  const acceptance = (source ? pub.data?.acceptance : own.data?.acceptance) ?? null
  const expired = !!(source ? pub.data?.expired : own.data?.expired)
  const ready = !!data && (source ? !!pub.data : !!own.data)
  useEffect(() => {
    if (ready) onReady?.()
  }, [ready, onReady])
  const [selected, setSelected] = useState<string | null>(null)
  const [linking, setLinking] = useState(false)
  const formRef = useRef<HTMLElement>(null)
  const inApp = !source && !render
  const canEdit = inApp && atLeast(role, 'edit') && !acceptance
  const [guide, setGuide] = useState(() => !guideHidden())
  const showGuide = (on: boolean) => {
    setGuide(on)
    keepGuide(on)
  }

  const byClause = useMemo(() => {
    const m = new Map<string, Thread[]>()
    for (const t of threads) if (t.anchor.kind === 'clause' && !t.resolved) m.set(t.anchor.id, [...(m.get(t.anchor.id) ?? []), t])
    return m
  }, [threads])
  const activeClause = threads.find((t) => t.id === activeThreadId && t.anchor.kind === 'clause')?.anchor as { id: string } | undefined

  if (!data) return <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Loading…</div>
  const sum = totalsOf(data)
  const cur = data.currency
  const save = (changes: Changes) =>
    api
      .patch<ProposalInfo>(`/items/${item.id}/proposal`, changes)
      .then((info) => queryClient.setQueryData(['proposal', item.id], info))
      .catch((err) => toast.error((err as Error).message))
  const newVersion = () =>
    api
      .post<{ item_id: string; space_id: string }>(`/items/${item.id}/proposal/copy`, {})
      .then((r) => {
        toast.success('A new version, as a draft: change it, then publish it.')
        navigate(`/s/${r.space_id}/${r.item_id}`)
      })
      .catch((err) => toast.error((err as Error).message))
  const pick = (id: string, label: string) => {
    if (!inApp) return
    setSelected(id)
    onSelection({ id, label })
  }
  const isPicked = (id: string) => selected === id || activeClause?.id === id
  const badge = (id: string, className?: string) => {
    const list = byClause.get(id)
    if (!list?.length) return null
    return (
      <button type="button" aria-label={`${list.length} comment${list.length > 1 ? 's' : ''}`} onClick={(e) => (e.stopPropagation(), onFocusThread(list[0].id))} className={cn('inline-flex items-center gap-1 rounded-[3px] bg-amber-100 px-1 py-px text-[10.5px] font-medium text-amber-900 ring-1 ring-amber-300 dark:bg-amber-400/15 dark:text-amber-200 dark:ring-amber-400/40', className)}>
        <MessageSquare className="size-3" />
        {list.length}
      </button>
    )
  }
  const showAccept = !!source && !!pub.data?.can_accept && !acceptance && !expired

  return (
    <div className="flex h-full flex-col bg-muted/40">
      {!source && own.data && <StatusBar info={own.data} expired={expired} canEdit={canEdit} inApp={inApp} onLink={() => setLinking(true)} onNewVersion={newVersion} guideOpen={guide} onGuide={inApp && atLeast(role, 'edit') ? () => showGuide(!guide) : null} />}
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto max-w-[46rem] px-3 py-4 sm:px-6 sm:py-6">
          {inApp && atLeast(role, 'edit') && guide && own.data && <Guide data={data} total={sum.total} info={own.data} onLink={canEdit ? () => setLinking(true) : null} onHide={() => showGuide(false)} />}
          <article className="border bg-background shadow-[0_1px_2px_rgb(0_0_0/0.04)]">
            <header className="px-5 pt-6 sm:px-9 sm:pt-8">
              <p className="text-[10px] font-semibold tracking-[0.18em] text-muted-foreground uppercase">Proposal</p>
              <h1 className="mt-1.5 text-[21px] leading-tight font-semibold tracking-tight text-balance sm:text-[23px]">{item.title}</h1>
              <div className="mt-5 grid grid-cols-2 gap-px border bg-border text-[13px] sm:grid-cols-[1.5fr_1fr_1fr]">
                <div className="col-span-2 bg-background px-3 py-2.5 sm:col-span-1">
                  <p className={LABEL}>Prepared for</p>
                  {canEdit ? (
                    <div className="mt-1 -ml-1.5">
                      <Edit label="Client company" value={data.client.company ?? ''} placeholder="Client company" className="font-semibold" onSave={(v) => save({ client: { company: v } })} />
                      <Edit label="Client contact" value={data.client.contact ?? ''} placeholder="Name, title" onSave={(v) => save({ client: { contact: v } })} />
                      <Edit label="Client email" type="email" value={data.client.email ?? ''} placeholder="Email" className="text-muted-foreground" onSave={(v) => save({ client: { email: v } })} />
                    </div>
                  ) : (
                    <div className="mt-1 space-y-0.5">
                      <p className="font-semibold">{data.client.company || '—'}</p>
                      {data.client.contact && <p>{data.client.contact}</p>}
                      {data.client.email && <p className="text-muted-foreground">{data.client.email}</p>}
                    </div>
                  )}
                </div>
                <div className="bg-background px-3 py-2.5">
                  <p className={LABEL}>Valid until</p>
                  <div className="mt-1">
                    {canEdit ? <DayPicker value={data.valid_until} onPick={(d) => save({ valid_until: d })} /> : <p className="font-semibold">{data.valid_until ? longDay(data.valid_until) : '—'}</p>}
                    {data.valid_until && !acceptance && <p className={cn('mt-0.5 text-[11.5px]', expired ? 'text-destructive' : 'text-muted-foreground')}>{daysLeft(data.valid_until)}</p>}
                  </div>
                </div>
                <div className="bg-background px-3 py-2.5">
                  <p className={LABEL}>Total</p>
                  <p className="mt-1 text-lg leading-tight font-semibold tracking-tight tabular-nums">{money(sum.total, cur)}</p>
                  <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                    {cur}
                    {data.tax_percent ? `, including ${data.tax_percent}% tax` : ''}
                  </p>
                </div>
              </div>
            </header>

            <div className="px-5 pb-7 sm:px-9 sm:pb-9">
              {(data.intro || canEdit) && (
                <div className="mt-5">
                  <RecordPage value={data.intro ?? ''} editable={canEdit} label="Note to the client" placeholder="A note to the client: their problem, and what this proposal does about it." className={PROSE} onSave={(md) => save({ intro: md })} />
                </div>
              )}

              {data.sections.map((s, i) => (
                <section key={s.id} data-clause={s.id} onClick={() => pick(s.id, s.title)} className={cn('group/clause relative -mx-2 mt-4 border-l-2 border-transparent px-2 py-1.5 transition-colors', inApp && 'cursor-pointer', isPicked(s.id) && 'border-amber-400 bg-amber-50 dark:bg-amber-400/10')}>
                  {badge(s.id, 'absolute top-1.5 right-1')}
                  <div className="flex items-center gap-1.5">
                    <span className="w-6 shrink-0 text-[11px] font-medium text-muted-foreground/70 tabular-nums">{String(i + 1).padStart(2, '0')}</span>
                    {canEdit ? (
                      <Edit label="Section title" value={s.title} className="-ml-1.5 text-[15px] font-semibold" onSave={(v) => v.trim() && save({ change_sections: [{ section: s.id, title: v }] })} />
                    ) : (
                      <h2 className="text-[15px] font-semibold">{s.title}</h2>
                    )}
                    {canEdit && (
                      <RowMenu
                        label={`More for ${s.title}`}
                        onUp={moved(data.sections, s.id, -1) && (() => save({ order_sections: moved(data.sections, s.id, -1) }))}
                        onDown={moved(data.sections, s.id, 1) && (() => save({ order_sections: moved(data.sections, s.id, 1) }))}
                        onRemove={() => save({ remove_sections: [s.id] })}
                      />
                    )}
                  </div>
                  <div className="mt-1 pl-[1.875rem]">
                    <RecordPage value={s.body} editable={canEdit} label={s.title} placeholder="Write this section: - for a list, ** for bold." className={PROSE} onSave={(md) => save({ change_sections: [{ section: s.id, body: md }] })} />
                  </div>
                </section>
              ))}
              {canEdit && <AddButton onClick={() => save({ add_sections: [{ title: 'New section', body: '' }] })}>Add section</AddButton>}

              <section className="mt-7">
                <div className="flex items-baseline justify-between">
                  <h2 className="text-[15px] font-semibold">Pricing</h2>
                  <span className="text-[11px] text-muted-foreground">Prices in {cur}</span>
                </div>
                <div className="mt-2.5 overflow-x-auto border">
                  <table className="w-full min-w-[32rem] text-[13px]">
                    <thead className="border-b bg-muted/50 text-[10.5px] tracking-wide text-muted-foreground uppercase">
                      <tr>
                        <th className="px-3 py-1.5 text-left font-medium">Item</th>
                        <th className="w-16 px-2 py-1.5 text-right font-medium">Qty</th>
                        <th className="w-36 px-2 py-1.5 text-right font-medium">Unit price</th>
                        <th className="w-28 px-3 py-1.5 text-right font-medium">Amount</th>
                        {canEdit && <th className="w-8" aria-label="Actions" />}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {data.lines.map((l) => (
                        <tr key={l.id} data-clause={l.id} onClick={() => pick(l.id, l.item)} className={cn('group/clause align-top transition-colors', inApp && 'cursor-pointer hover:bg-muted/30', isPicked(l.id) && 'bg-amber-50 hover:bg-amber-50 dark:bg-amber-400/10')}>
                          <td className="px-3 py-2">
                            {canEdit ? (
                              <div className="-ml-1.5">
                                <Edit label="Item" value={l.item} className="font-medium" onSave={(v) => v.trim() && save({ change_lines: [{ line: l.id, item: v }] })} />
                                <Edit label="What is included" value={l.description ?? ''} placeholder="What is included" className="text-[11.5px] text-muted-foreground" onSave={(v) => save({ change_lines: [{ line: l.id, description: v }] })} />
                              </div>
                            ) : (
                              <>
                                <p className="font-medium">{l.item}</p>
                                {l.description && <p className="text-[11.5px] text-muted-foreground">{l.description}</p>}
                              </>
                            )}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {canEdit ? <Edit label="Quantity" type="number" value={String(l.quantity)} className="-mr-1.5 text-right" onSave={(v) => save({ change_lines: [{ line: l.id, quantity: Number(v) }] })} /> : l.quantity.toLocaleString('en-US')}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {canEdit ? (
                              <>
                                <Edit label="Unit price" type="number" value={String(l.unit_price)} className="-mr-1.5 text-right" onSave={(v) => save({ change_lines: [{ line: l.id, unit_price: Number(v) }] })} />
                                <div className="-mr-1.5 flex items-center justify-end text-[11.5px] text-muted-foreground">
                                  per
                                  <Edit label="Unit" value={l.unit ?? ''} placeholder="unit" className="ml-0.5 w-auto min-w-10 text-[11.5px] [field-sizing:content]" onSave={(v) => save({ change_lines: [{ line: l.id, unit: v }] })} />
                                </div>
                              </>
                            ) : (
                              <>
                                {money(l.unit_price, cur)}
                                {l.unit && <span className="block text-[11.5px] text-muted-foreground">per {l.unit}</span>}
                              </>
                            )}
                          </td>
                          <td className={cn('px-3 py-2 text-right font-medium tabular-nums', canEdit && 'pt-[10px]')}>
                            {badge(l.id, 'mr-2 align-middle')}
                            {money(l.quantity * l.unit_price, cur)}
                          </td>
                          {canEdit && (
                            <td className="py-1.5 pr-1">
                              <RowMenu
                                label={`More for ${l.item}`}
                                onUp={moved(data.lines, l.id, -1) && (() => save({ order_lines: moved(data.lines, l.id, -1) }))}
                                onDown={moved(data.lines, l.id, 1) && (() => save({ order_lines: moved(data.lines, l.id, 1) }))}
                                onRemove={() => save({ remove_lines: [l.id] })}
                              />
                            </td>
                          )}
                        </tr>
                      ))}
                      {!data.lines.length && (
                        <tr>
                          <td colSpan={canEdit ? 5 : 4} className="px-3 py-5 text-center text-muted-foreground">
                            No price lines yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                {canEdit && <AddButton onClick={() => save({ add_lines: [{ item: 'New item', quantity: 1, unit_price: 0 }] })}>Add price line</AddButton>}

                <div className="mt-3 flex justify-end">
                  <dl className="w-full max-w-[17rem] space-y-1 text-[13px]">
                    <div className="flex items-center justify-between gap-4">
                      <dt className="text-muted-foreground">Subtotal</dt>
                      <dd className="tabular-nums">{money(sum.subtotal, cur)}</dd>
                    </div>
                    {(canEdit || !!data.discount_percent) && (
                      <div className="flex items-center justify-between gap-4">
                        <dt className="flex items-center text-muted-foreground">
                          Discount
                          {canEdit ? <Percent label="Discount percent" value={data.discount_percent} onSave={(n) => save({ discount_percent: n })} /> : ` (${data.discount_percent}%)`}
                        </dt>
                        <dd className="tabular-nums">−{money(sum.discount, cur)}</dd>
                      </div>
                    )}
                    {(canEdit || !!data.tax_percent) && (
                      <div className="flex items-center justify-between gap-4">
                        <dt className="flex items-center text-muted-foreground">
                          Tax
                          {canEdit ? <Percent label="Tax percent" value={data.tax_percent} onSave={(n) => save({ tax_percent: n })} /> : ` (${data.tax_percent}%)`}
                        </dt>
                        <dd className="tabular-nums">{money(sum.tax, cur)}</dd>
                      </div>
                    )}
                    <div className="!mt-2 flex items-baseline justify-between gap-4 border-t-2 border-foreground/80 pt-1.5">
                      <dt className="font-semibold">Total</dt>
                      <dd className="text-[15px] font-semibold tabular-nums">{money(sum.total, cur)}</dd>
                    </div>
                  </dl>
                </div>
              </section>

              <div className="mt-8 border-t pt-6">
                {acceptance ? (
                  <Accepted a={acceptance} showEmail={!source} />
                ) : showAccept ? (
                  <AcceptForm source={source!} formRef={formRef} onDone={() => pub.refetch()} total={money(sum.total, cur)} />
                ) : source ? (
                  <p className="bg-destructive/10 px-4 py-3 text-[13px] text-destructive">
                    {expired && data.valid_until ? `This proposal was good until ${longDay(data.valid_until)}. Ask the sender for a new one.` : 'This proposal is not taking acceptances here.'}
                  </p>
                ) : (
                  <AcceptPreview deal={own.data?.deal ?? null} total={money(sum.total, cur)} />
                )}
              </div>
            </div>
          </article>
        </div>
      </div>
      {showAccept && <AcceptBar total={money(sum.total, cur)} validUntil={data.valid_until} target={formRef} />}
      {linking && <LinkDeal item={item} current={own.data?.deal ?? null} onClose={() => setLinking(false)} onSave={(deal) => save({ deal }).then(() => setLinking(false))} />}
    </div>
  )
}

/** In the app, above the page: where it stands and what to do next, the deal accepting moves, and its page. */
function StatusBar({ info, expired, canEdit, inApp, onLink, onNewVersion, guideOpen, onGuide }: { info: ProposalInfo; expired: boolean; canEdit: boolean; inApp: boolean; onLink: () => void; onNewVersion: () => void; guideOpen: boolean; onGuide: (() => void) | null }) {
  const a = info.acceptance
  const p = info.published
  const deal = info.deal
  const [label, tone, text] = a
    ? ['Accepted', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300', `By ${a.name}${a.title ? `, ${a.title}` : ''} on ${longDay(a.accepted_at)}, for ${money(a.total, a.currency)}.`]
    : expired
      ? ['Expired', 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300', 'The last day has passed, so the client can no longer accept it. Set a new day, then publish again.']
      : !p.published
        ? ['Draft', 'bg-muted text-foreground/80', 'Not published yet. Publish it to get the link you send the client.']
        : p.changed
          ? ['Changes not published', 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200', 'The client still sees and accepts the version published last. Publish changes to send this one.']
          : ['Waiting for the client', 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300', 'Published. The client accepts it on its page with their name and email.']
  const dealTitle = deal && !deal.problem ? `When the client accepts, ${deal.record_label} in ${deal.database_title} goes to ${deal.value} (${deal.field_name} is ${deal.current ?? 'empty'} now).` : undefined
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b bg-background px-3 py-1.5 text-[12px]">
      <span className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-[3px] px-1.5 py-px text-[11px] font-medium', tone)}>
        <span className="size-1.5 rounded-full bg-current" />
        {label}
      </span>
      <span className="min-w-0 flex-1 text-muted-foreground">{text}</span>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {onGuide && (
          <Button size="xs" variant="ghost" aria-pressed={guideOpen} onClick={onGuide} className={cn(guideOpen && 'bg-muted')}>
            <CircleHelp />
            How to use
          </Button>
        )}
        {!a && (deal || canEdit) && (
          <Button size="xs" variant="outline" title={dealTitle} disabled={!canEdit} onClick={onLink} className={cn(deal?.problem && 'border-destructive/40 text-destructive')}>
            <Link2 />
            {!deal ? 'Link a deal' : deal.problem ? 'The deal needs fixing' : `${deal.record_label} → ${deal.value}`}
          </Button>
        )}
        {p.published && p.slug && inApp && (
          <Button size="xs" variant="ghost" nativeButton={false} render={<a href={`/p/${p.slug}`} target="_blank" rel="noreferrer" />}>
            <ExternalLink />
            Open its page
          </Button>
        )}
        {a && inApp && (
          <Button size="xs" variant="outline" onClick={onNewVersion}>
            <CopyPlus />
            New version
          </Button>
        )}
      </div>
    </div>
  )
}

/**
 * In the app, above the page: how to make and send a proposal by hand, step by step, each ticked off as it is
 * done — and how to make the CRM a deal lives in, for the deal step.
 */
function Guide({ data, total, info, onLink, onHide }: { data: ProposalData; total: number; info: ProposalInfo; onLink: (() => void) | null; onHide: () => void }) {
  const steps: Array<{ title: string; done: boolean; optional?: boolean; body: React.ReactNode }> = [
    { title: 'Say who it is for', done: !!data.client.company, body: 'Under Prepared for, type the client company, the person it is for, and their email.' },
    { title: 'Set the last day', done: !!data.valid_until, body: 'Under Valid until, pick the last day the client can accept it. After that day, accepting stops working.' },
    {
      title: 'Write what you offer',
      done: !!data.intro?.trim() && data.sections.some((x) => x.body.trim()),
      body: 'Type a short note to the client at the top. Then fill the sections, usually What you get, Timeline and Terms. Add section adds one; the ⋯ beside a section moves or removes it. Type - for a list and ** for bold.',
    },
    { title: 'Add the prices', done: data.lines.length > 0 && total > 0, body: 'Click Add price line for each thing they buy: the item, how many, and the price of one. A discount or tax goes under the table. The total adds up by itself.' },
    {
      title: 'Link the deal in your CRM',
      optional: true,
      done: !!info.deal,
      body: (
        <>
          <p>When the client accepts, a row in your CRM changes to Won by itself, and any board showing it moves too. Skip this if you do not keep a CRM.</p>
          <p className="mt-1.5 font-medium text-foreground">No CRM in this space yet? Make one:</p>
          <ol className="mt-0.5 list-decimal space-y-0.5 pl-4">
            <li>In the sidebar, point at the space's name, click +, then Daily use, then Database. It opens with a table, Table 1, that has Name, Notes and Status columns.</li>
            <li>Click the arrow on the Status column, then Edit field. Name it Stage, and under Choices type Lead, Proposal, Won and Lost, one a line. Save.</li>
            <li>Write one row per client: the deal in Name (“Saffron — Group rollout”), and its Stage (Proposal once you send this).</li>
          </ol>
          <p className="mt-1.5">Then come back here, click Link a deal, and pick the client's row. Stage and Won are filled in for you.</p>
          {onLink && (
            <Button size="xs" variant="outline" className="mt-2 rounded-[3px]" onClick={onLink}>
              <Link2 /> {info.deal ? 'Change the deal' : 'Link a deal'}
            </Button>
          )}
        </>
      ),
    },
    {
      title: 'Publish and send the link',
      done: info.published.published,
      body: 'Click Publish at the top right, then copy the link and send it to the client by email or chat. If you change the proposal later, click Publish changes so they see the new version.',
    },
    {
      title: 'The client accepts',
      done: !!info.acceptance,
      body: 'They open the link with no account, type their name, title and email, tick I accept, and click Accept proposal. Their acceptance shows here, the linked deal goes to Won, and the terms lock. For new terms, click New version.',
    },
  ]
  const needed = steps.filter((x) => !x.optional)
  const next = steps.findIndex((x) => !x.done && !x.optional)
  return (
    <section aria-label="How to use this proposal" className="mb-3 border bg-background">
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <CircleHelp className="size-3.5 text-muted-foreground" />
        <h2 className="text-[13px] font-semibold">How to use this proposal</h2>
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
      <p className="border-t bg-muted/30 px-3 py-2 text-[12px] text-muted-foreground">
        Or let the agent write it: open Chat and ask, for example, “Write a proposal for Saffron Hotels from the Sales CRM.”
      </p>
    </section>
  )
}

/** Move a section or line up or down, or remove it; shown when its row is pointed at (always on touch). */
function RowMenu({ label, onUp, onDown, onRemove }: { label: string; onUp: (() => void) | null; onDown: (() => void) | null; onRemove: () => void }) {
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

function AddButton({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button type="button" onClick={onClick} className="mt-2 flex w-full items-center justify-center gap-1 border border-dashed py-1 text-[12px] text-muted-foreground transition-colors hover:border-foreground/30 hover:bg-muted/40 hover:text-foreground">
      <Plus className="size-3.5" />
      {children}
    </button>
  )
}

/** A percent in the totals: 0 (or empty) removes the discount or tax. */
function Percent({ label, value, onSave }: { label: string; value?: number; onSave: (n: number | null) => void }) {
  return (
    <span className="ml-1 inline-flex items-center">
      <Edit label={label} type="number" value={String(value ?? 0)} className="w-auto min-w-6 text-right [field-sizing:content]" onSave={(v) => onSave(v.trim() === '' ? null : Number(v))} />%
    </span>
  )
}

/** The last day it stands: the date written out, a calendar to change it. */
function DayPicker({ value, onPick }: { value?: string; onPick: (day: string | null) => void }) {
  const [open, setOpen] = useState(false)
  const date = value ? parseLocalDate(value) : null
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<button type="button" aria-label="Valid until" className="-ml-1.5 inline-flex items-center gap-1.5 rounded-[3px] border whitespace-nowrap border-transparent px-1.5 py-px font-semibold transition-colors hover:border-border hover:bg-background" />}>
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

/** In the app, before it is accepted: what the client sees here on its page, and what accepting does. */
function AcceptPreview({ deal, total }: { deal: ProposalDeal | null; total: string }) {
  const then = !deal ? 'No deal is linked: link one above and accepting sets it to Won in your CRM.' : deal.problem ? `The linked deal needs fixing: ${deal.problem}` : `Then ${deal.record_label} in ${deal.database_title} goes to ${deal.value}.`
  const field = (label: string, wide?: boolean) => (
    <div className={cn('grid gap-1.5', wide && 'sm:col-span-2')}>
      <span className="text-[12px] font-medium">{label}</span>
      <span className="h-7 border bg-background" />
    </div>
  )
  return (
    <div className="border border-dashed p-4">
      <p className="text-[13px] font-semibold">Client acceptance</p>
      <p className="mt-0.5 max-w-prose text-[12.5px] text-muted-foreground">
        On the published page, the client types their name, title and email here, ticks that they accept, and clicks Accept proposal for {total}. {then}
      </p>
      <div aria-hidden className="pointer-events-none mt-3 grid gap-2.5 opacity-50 select-none sm:grid-cols-2">
        {field('Full name')}
        {field('Title')}
        {field('Email', true)}
        <span className="inline-flex h-7 w-fit items-center rounded-[3px] bg-primary px-3 text-[12px] font-medium text-primary-foreground">Accept proposal</span>
      </div>
    </div>
  )
}

function Accepted({ a, showEmail }: { a: ProposalAcceptance; showEmail: boolean }) {
  return (
    <div className="border border-emerald-200 border-l-2 border-l-emerald-600 bg-emerald-50/50 p-4 dark:border-emerald-500/30 dark:border-l-emerald-400 dark:bg-emerald-500/5">
      <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-emerald-800 dark:text-emerald-300">
        <CheckCircle2 className="size-3.5" /> Accepted
      </p>
      <div className="mt-3 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <p className="text-[28px] leading-none text-foreground" style={SIGNATURE}>
            {a.name}
          </p>
          <p className="mt-2 border-t border-foreground/20 pt-1.5 text-[11.5px] text-muted-foreground">
            {a.name}
            {a.title ? `, ${a.title}` : ''}
            {showEmail && a.email ? ` · ${a.email}` : ''}
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-[13px] sm:text-right">
          <div>
            <dt className={LABEL}>Accepted on</dt>
            <dd className="font-medium">{longDay(a.accepted_at)}</dd>
          </div>
          <div>
            <dt className={LABEL}>For</dt>
            <dd className="font-semibold tabular-nums">{money(a.total, a.currency)}</dd>
          </div>
        </dl>
      </div>
      {a.deal_note && (
        <p className="mt-3 flex items-center gap-1.5 border-t border-emerald-200 pt-2 text-[12px] text-muted-foreground dark:border-emerald-500/30">
          <Link2 className="size-3.5 shrink-0" /> {a.deal_note}
        </p>
      )}
    </div>
  )
}

/** On the published page: the client's name, title and email, and Accept. */
function AcceptForm({ source, formRef, onDone, total }: { source: string; formRef: RefObject<HTMLElement | null>; onDone: () => void; total: string }) {
  const [name, setName] = useState('')
  const [title, setTitle] = useState('')
  const [email, setEmail] = useState('')
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const send = () => {
    setBusy(true)
    api
      .post(`${source}/proposal/accept`, { name, title: title || undefined, email, agree: true })
      .then(onDone)
      .catch((err) => toast.error((err as Error).message))
      .finally(() => setBusy(false))
  }
  return (
    <section ref={formRef} id="accept" className="scroll-mt-4 border bg-muted/30 p-4 sm:p-5">
      <h2 className="text-[15px] font-semibold">Accept this proposal</h2>
      <p className="mt-0.5 text-[12.5px] text-muted-foreground">Type your name and email to accept the scope, price and terms above. No account needed.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="accept-name">Full name</Label>
          <Input id="accept-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="h-8 rounded-[3px] bg-background" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="accept-title">
            Title <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input id="accept-title" autoComplete="organization-title" value={title} onChange={(e) => setTitle(e.target.value)} className="h-8 rounded-[3px] bg-background" />
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="accept-email">Email</Label>
          <Input id="accept-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-8 rounded-[3px] bg-background" />
        </div>
      </div>
      {name.trim() && (
        <div className="mt-3 border bg-background px-3 py-2">
          <p className={LABEL}>Accepting as</p>
          <p className="text-2xl leading-tight" style={SIGNATURE}>
            {name.trim()}
          </p>
        </div>
      )}
      <label className="mt-3 flex items-start gap-2 text-[13px]">
        <Checkbox checked={agree} onCheckedChange={(v) => setAgree(!!v)} aria-label="I accept" className="mt-0.5" />
        <span>
          I accept this proposal and its terms, for <strong className="font-semibold">{total}</strong>.
        </span>
      </label>
      <Button className="mt-4 w-full rounded-[3px] sm:w-auto" disabled={!agree || !name.trim() || !email.trim() || busy} onClick={send}>
        {busy ? 'Accepting…' : 'Accept proposal'}
      </Button>
    </section>
  )
}

/** On the published page, at the bottom while the form is out of view: the total and a way down to it. */
function AcceptBar({ total, validUntil, target }: { total: string; validUntil?: string; target: RefObject<HTMLElement | null> }) {
  const [hidden, setHidden] = useState(false)
  useEffect(() => {
    const el = target.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setHidden(e.isIntersecting), { threshold: 0.1 })
    io.observe(el)
    return () => io.disconnect()
  }, [target])
  if (hidden) return null
  return (
    <div className="shrink-0 border-t bg-background/95 backdrop-blur">
      <div className="mx-auto flex max-w-[46rem] items-center justify-between gap-4 px-4 py-2 sm:px-6">
        <div className="min-w-0">
          <p className="truncate text-[11px] text-muted-foreground">Total{validUntil ? ` · good until ${longDay(validUntil)}` : ''}</p>
          <p className="text-[15px] leading-tight font-semibold tabular-nums">{total}</p>
        </div>
        <Button size="sm" className="rounded-[3px]" onClick={() => target.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Review and accept</Button>
      </div>
    </div>
  )
}

/** Pick the deal: a database of the space, its table, the record, its choice field and the value accepting sets. */
function LinkDeal({ item, current, onClose, onSave }: { item: Item; current: ProposalDeal | null; onClose: () => void; onSave: (deal: Record<string, string> | null) => void }) {
  const deals = useQuery({ queryKey: ['proposal-deals', item.id], queryFn: () => api.get<Deals>(`/items/${item.id}/proposal/deals`) })
  const [dbId, setDb] = useState(current?.database ?? '')
  const [tableId, setTable] = useState(current?.table ?? '')
  const [record, setRecord] = useState(current?.record ?? '')
  const [field, setField] = useState(current?.field ?? '')
  const [value, setValue] = useState(current?.value ?? '')
  const dbs = deals.data ?? []
  const db = dbs.find((d) => d.id === dbId) ?? dbs[0]
  const table = db?.tables.find((t) => t.id === tableId) ?? db?.tables[0]
  const f = table?.fields.find((x) => x.id === field) ?? table?.fields.find((x) => /stage|status/i.test(x.name)) ?? table?.fields[0]
  const v = (value && f?.choices.includes(value) ? value : '') || f?.choices.find((c) => /^won$/i.test(c)) || ''
  const rec = table?.records.find((r) => r.id === record)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Link the deal</DialogTitle>
          <DialogDescription>When the client accepts, this deal's stage changes, so your CRM and its board move with it.</DialogDescription>
        </DialogHeader>
        {!dbs.length ? (
          <p className="text-sm text-muted-foreground">{deals.isLoading ? 'Loading…' : 'This space has no database with a choice field (a CRM with a Stage) that you can edit.'}</p>
        ) : (
          <div className="grid gap-4">
            <Pick label="Database" value={db?.id} options={dbs.map((d) => ({ value: d.id, label: d.title }))} onChange={(x) => (setDb(x), setTable(''), setRecord(''), setField(''), setValue(''))} />
            {db && db.tables.length > 1 && <Pick label="Table" value={table?.id} options={db.tables.map((t) => ({ value: t.id, label: t.name }))} onChange={(x) => (setTable(x), setRecord(''), setField(''), setValue(''))} />}
            <Pick label="Deal" value={rec?.id} placeholder="Pick the deal" options={(table?.records ?? []).map((r) => ({ value: r.id, label: r.label }))} onChange={setRecord} />
            <div className="grid grid-cols-2 gap-3">
              <Pick label="Field" value={f?.id} options={(table?.fields ?? []).map((x) => ({ value: x.id, label: x.name }))} onChange={(x) => (setField(x), setValue(''))} />
              <Pick label="Becomes" value={v || undefined} options={(f?.choices ?? []).map((c) => ({ value: c, label: c }))} onChange={setValue} />
            </div>
          </div>
        )}
        <DialogFooter>
          {current && (
            <Button variant="ghost" className="mr-auto text-muted-foreground" onClick={() => onSave(null)}>
              Unlink
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!db || !table || !rec || !f || !v} onClick={() => onSave({ database: db!.id, table: table!.id, record: rec!.id, field: f!.id, value: v })}>
            Link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Pick({ label, value, options, onChange, placeholder }: { label: string; value?: string; options: Array<{ value: string; label: string }>; onChange: (v: string) => void; placeholder?: string }) {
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
