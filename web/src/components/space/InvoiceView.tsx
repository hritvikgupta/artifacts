/**
 * An invoice as one compact page: its number and days, who it is from and who pays, the amount due, the price lines,
 * how to pay and a note beside the totals, and — once paid — the day and the amount. In the app a bar above it says
 * where it stands (a draft, sent, changes not published, overdue or paid), where the space lists its invoices, and
 * holds Mark paid. Editors change it in place until it is paid. On its published page the client reads it and can
 * print it or save it as a PDF.
 */
import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleHelp, ExternalLink, MessageSquare, Printer, Rows3, Undo2, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { AddButton, DayPicker, Edit, HowTo, type HowToStep, Percent, Pick, RowMenu } from '@/components/space/invoice-parts'
import { guideHidden, keepGuide, LABEL, longDay, money, moved, totalsOf } from '@/components/space/invoice-format'
import { RecordPage } from '@/components/space/RecordPage'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, atLeast, type InvoiceData, type InvoiceInfo, type InvoiceParty, type InvoicePayment, type Item, type Role, type Thread } from '@/lib/api'
import { cn } from '@/lib/utils'
import { ItemBar, useInItemRow, useItemAbout } from '@/components/space/ItemBar'

export type InvoiceSelection = { id: string; label: string }
type Changes = Record<string, unknown>

const GUIDE_KEY = 'artifacts.invoice-guide'
/** Payment details and the note: the record page's editor, small. */
const SMALL_PROSE = 'text-[12.5px] leading-[1.6] text-foreground/90'
/** Today in UTC, as the server reads a due day. */
const todayUTC = () => new Date().toISOString().slice(0, 10)

export function InvoiceView({ item, role, threads, activeThreadId, onFocusThread, onSelection, render, onReady, source }: {
  item: Item
  role: Role
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (s: InvoiceSelection | null) => void
  render?: boolean
  onReady?: () => void
  source?: string
}) {
  const queryClient = useQueryClient()
  const own = useQuery({ queryKey: ['invoice', item.id], queryFn: () => api.get<InvoiceInfo>(`/items/${item.id}/invoice`), enabled: !source })
  const pub = useQuery({ queryKey: ['invoice-public', source], queryFn: () => api.get<{ paid: InvoicePayment | null }>(`${source}/invoice`), enabled: !!source })
  const data = source ? (item.data as unknown as InvoiceData) : own.data?.data
  const payment = (source ? pub.data?.paid : own.data?.payment) ?? null
  const ready = !!data && (source ? !!pub.data : !!own.data)
  useEffect(() => {
    if (ready) onReady?.()
  }, [ready, onReady])
  const [selected, setSelected] = useState<string | null>(null)
  const [linking, setLinking] = useState(false)
  const [paying, setPaying] = useState(false)
  const inApp = !source && !render
  const editor = inApp && atLeast(role, 'edit')
  const canEdit = editor && !payment
  // The how-to opens on an empty invoice, unless this viewer hid it; the bar's How to use toggles it.
  const [guide, setGuide] = useState(() => !guideHidden(GUIDE_KEY) && !((item.data as { lines?: unknown[] })?.lines?.length))
  const showGuide = (on: boolean) => {
    setGuide(on)
    keepGuide(GUIDE_KEY, on)
  }

  const byClause = useMemo(() => {
    const m = new Map<string, Thread[]>()
    for (const t of threads) if (t.anchor.kind === 'clause' && !t.resolved) m.set(t.anchor.id, [...(m.get(t.anchor.id) ?? []), t])
    return m
  }, [threads])
  const activeClause = threads.find((t) => t.id === activeThreadId && t.anchor.kind === 'clause')?.anchor as { id: string } | undefined
  // A comment opened in the panel, or a chat message's line gone to from the chat: that line is picked.
  useEffect(() => {
    const t = threads.find((x) => x.id === activeThreadId)
    if (!inApp || t?.anchor.kind !== 'clause') return
    setSelected(t.anchor.id)
    onSelection({ id: t.anchor.id, label: t.anchor.label })
  }, [activeThreadId]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Loading…</div>
  const sum = totalsOf(data)
  const cur = data.currency
  const overdue = !payment && data.due < todayUTC()
  const save = (changes: Changes) =>
    api
      .patch<InvoiceInfo>(`/items/${item.id}/invoice`, changes)
      .then((info) => queryClient.setQueryData(['invoice', item.id], info))
      .catch((err) => toast.error((err as Error).message))
  const markPaid = (body: { paid_on?: string; note?: string }) =>
    api
      .post<InvoiceInfo>(`/items/${item.id}/invoice/paid`, body)
      .then((info) => {
        queryClient.setQueryData(['invoice', item.id], info)
        setPaying(false)
        toast.success('Marked paid.')
      })
      .catch((err) => toast.error((err as Error).message))
  const undoPaid = () =>
    api
      .del<InvoiceInfo>(`/items/${item.id}/invoice/paid`)
      .then((info) => {
        queryClient.setQueryData(['invoice', item.id], info)
        toast.success('Marked unpaid. It can change again.')
      })
      .catch((err) => toast.error((err as Error).message))
  const pick = (id: string, label: string) => {
    if (!inApp) return
    setSelected(id)
    onSelection({ id, label })
  }
  const isPicked = (id: string) => selected === id || activeClause?.id === id
  const badge = (id: string) => {
    const list = byClause.get(id)
    if (!list?.length) return null
    return (
      <button type="button" aria-label={`${list.length} comment${list.length > 1 ? 's' : ''}`} onClick={(e) => (e.stopPropagation(), onFocusThread(list[0].id))} className="mr-2 inline-flex items-center gap-1 rounded-[3px] bg-amber-100 px-1 py-px align-middle text-[10.5px] font-medium text-amber-900 ring-1 ring-amber-300 dark:bg-amber-400/15 dark:text-amber-200 dark:ring-amber-400/40">
        <MessageSquare className="size-3" />
        {list.length}
      </button>
    )
  }
  const partyEdit = (who: 'from' | 'client', p: InvoiceParty, names: [string, string]) =>
    canEdit ? (
      <div className="mt-1 -ml-1.5">
        <Edit label={`${names[0]} company`} value={p.company ?? ''} placeholder={who === 'from' ? 'Your company' : 'Client company'} className="font-semibold" onSave={(v) => save({ [who]: { company: v } })} />
        <Edit label={`${names[0]} contact`} value={p.contact ?? ''} placeholder={who === 'from' ? 'Who to ask' : 'Name, title'} onSave={(v) => save({ [who]: { contact: v } })} />
        <Edit label={`${names[0]} email`} type="email" value={p.email ?? ''} placeholder="Email" className="text-muted-foreground" onSave={(v) => save({ [who]: { email: v } })} />
        <Edit label={`${names[0]} address`} value={p.address ?? ''} placeholder="Address" className="text-muted-foreground" onSave={(v) => save({ [who]: { address: v } })} />
      </div>
    ) : (
      <div className="mt-1 space-y-px">
        <p className="font-semibold">{p.company || '—'}</p>
        {p.contact && <p>{p.contact}</p>}
        {p.email && <p className="text-muted-foreground">{p.email}</p>}
        {p.address && <p className="whitespace-pre-line text-muted-foreground">{p.address}</p>}
      </div>
    )

  return (
    <div className="flex h-full flex-col bg-muted/40">
      {!source && own.data && (
        <StatusBar
          itemId={item.id}
          info={own.data}
          editor={editor}
          inApp={inApp}
          onLink={() => setLinking(true)}
          onPaid={() => setPaying(true)}
          onUndo={undoPaid}
          guideOpen={guide}
          onGuide={editor ? () => showGuide(!guide) : null}
        />
      )}
      <div className="min-h-0 flex-1 overflow-auto">
        <div className="mx-auto max-w-[46rem] px-3 py-4 sm:px-6 sm:py-6">
          {editor && guide && own.data && <Guide info={own.data} total={sum.total} onLink={canEdit ? () => setLinking(true) : null} onHide={() => showGuide(false)} />}
          {source && (
            <div className="mb-2 flex justify-end print:hidden">
              <Button size="xs" variant="outline" className="rounded-[3px] bg-background" onClick={() => window.print()}>
                <Printer /> Print or save as PDF
              </Button>
            </div>
          )}
          <article className="print-sheet border bg-background px-5 py-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] sm:px-8 sm:py-6">
            <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
              <div>
                <p className="text-[10px] font-semibold tracking-[0.18em] text-muted-foreground uppercase">Invoice</p>
                {canEdit ? (
                  <Edit label="Invoice number" value={data.number} className="-ml-1.5 mt-0.5 w-44 text-[21px] font-semibold tabular-nums" onSave={(v) => v.trim() && save({ number: v })} />
                ) : (
                  <h1 className="mt-0.5 text-[21px] leading-tight font-semibold tabular-nums">{data.number}</h1>
                )}
              </div>
              <div className="flex items-start gap-4">
                {(payment || overdue) && (
                  <span className={cn('mt-1 border-2 px-2 py-0.5 text-[12px] font-bold tracking-[0.2em] uppercase', payment ? 'border-emerald-600 text-emerald-700 dark:border-emerald-400 dark:text-emerald-300' : 'border-red-600 text-red-700 dark:border-red-400 dark:text-red-300')}>{payment ? 'Paid' : 'Overdue'}</span>
                )}
                <dl className="grid grid-cols-[auto_auto] items-center gap-x-3 gap-y-0.5 text-[12.5px]">
                  <dt className={LABEL}>Issued</dt>
                  <dd className="text-right">{canEdit ? <DayPicker value={data.issued} label="Issued" onPick={(d) => d && save({ issued: d })} /> : <span className="font-medium">{longDay(data.issued)}</span>}</dd>
                  <dt className={LABEL}>Due</dt>
                  <dd className="text-right">{canEdit ? <DayPicker value={data.due} label="Due" onPick={(d) => d && save({ due: d })} /> : <span className="font-medium">{longDay(data.due)}</span>}</dd>
                </dl>
              </div>
            </header>

            <div className="mt-4 grid grid-cols-1 gap-px border bg-border text-[13px] sm:grid-cols-[1fr_1fr_0.9fr]">
              <div className="bg-background px-3 py-2.5">
                <p className={LABEL}>From</p>
                {partyEdit('from', data.from, ['Sender', ''])}
              </div>
              <div className="bg-background px-3 py-2.5">
                <p className={LABEL}>Bill to</p>
                {partyEdit('client', data.client, ['Client', ''])}
              </div>
              <div className="bg-background px-3 py-2.5">
                <p className={LABEL}>{payment ? 'Amount paid' : 'Amount due'}</p>
                <p className="mt-1 text-lg leading-tight font-semibold tracking-tight tabular-nums">{money(sum.total, cur)}</p>
                <p className={cn('mt-0.5 text-[11.5px]', payment ? 'text-emerald-700 dark:text-emerald-300' : overdue ? 'text-destructive' : 'text-muted-foreground')}>
                  {payment ? `Paid on ${longDay(payment.paid_on)}` : overdue ? `Was due ${longDay(data.due)}` : `Due ${longDay(data.due)}`}
                </p>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto border">
              <table className={cn('w-full text-[13px]', canEdit && 'min-w-[32rem]')}>
                <thead className="border-b bg-muted/50 text-[10.5px] tracking-wide text-muted-foreground uppercase">
                  <tr>
                    <th className="px-3 py-1.5 text-left font-medium">Item</th>
                    <th className={cn('w-16 px-2 py-1.5 text-right font-medium', !canEdit && 'hidden sm:table-cell')}>Qty</th>
                    <th className={cn('w-36 px-2 py-1.5 text-right font-medium', !canEdit && 'hidden sm:table-cell')}>Unit price</th>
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
                            <Edit label="What is included" value={l.description ?? ''} placeholder="The period, what is included" className="text-[11.5px] text-muted-foreground" onSave={(v) => save({ change_lines: [{ line: l.id, description: v }] })} />
                          </div>
                        ) : (
                          <>
                            <p className="font-medium">{l.item}</p>
                            {l.description && <p className="text-[11.5px] text-muted-foreground">{l.description}</p>}
                            {/* On a phone the quantity and unit price fold under the item. */}
                            <p className="text-[11.5px] text-muted-foreground tabular-nums sm:hidden">
                              {l.quantity.toLocaleString('en-US')} × {money(l.unit_price, cur)}
                              {l.unit ? ` per ${l.unit}` : ''}
                            </p>
                          </>
                        )}
                      </td>
                      <td className={cn('px-2 py-2 text-right tabular-nums', !canEdit && 'hidden sm:table-cell')}>
                        {canEdit ? <Edit label="Quantity" type="number" value={String(l.quantity)} className="-mr-1.5 text-right" onSave={(v) => save({ change_lines: [{ line: l.id, quantity: Number(v) }] })} /> : l.quantity.toLocaleString('en-US')}
                      </td>
                      <td className={cn('px-2 py-2 text-right tabular-nums', !canEdit && 'hidden sm:table-cell')}>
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
                        {badge(l.id)}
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

            <div className="mt-4 grid gap-5 sm:grid-cols-[1fr_16rem]">
              <div className="min-w-0 space-y-3">
                {(data.payment || canEdit) && (
                  <div>
                    <p className={cn(LABEL, 'font-medium')}>How to pay</p>
                    <RecordPage value={data.payment ?? ''} editable={canEdit} label="How to pay" placeholder="Bank, account name, account and routing numbers, the reference to quote." className={SMALL_PROSE} onSave={(md) => save({ payment: md })} />
                  </div>
                )}
                {(data.notes || canEdit) && (
                  <div>
                    <p className={cn(LABEL, 'font-medium')}>Notes</p>
                    <RecordPage value={data.notes ?? ''} editable={canEdit} label="Notes" placeholder="Thanks, late-payment terms." className={SMALL_PROSE} onSave={(md) => save({ notes: md })} />
                  </div>
                )}
              </div>
              <dl className="space-y-1 self-start text-[13px]">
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
                <div className="!mt-2 flex items-baseline justify-between gap-4 border-t pt-1.5">
                  <dt className="font-medium">Total</dt>
                  <dd className="font-medium tabular-nums">{money(sum.total, cur)}</dd>
                </div>
                {payment && (
                  <div className="flex items-baseline justify-between gap-4 text-emerald-700 dark:text-emerald-300">
                    <dt>Paid {longDay(payment.paid_on)}</dt>
                    <dd className="tabular-nums">−{money(payment.amount, payment.currency)}</dd>
                  </div>
                )}
                <div className="flex items-baseline justify-between gap-4 border-t-2 border-foreground/80 pt-1.5">
                  <dt className="font-semibold">Amount due</dt>
                  <dd className="text-[15px] font-semibold tabular-nums">{money(payment ? Math.max(0, sum.total - payment.amount) : sum.total, cur)}</dd>
                </div>
              </dl>
            </div>

            {payment && !source && (payment.note || payment.marked_by) && (
              <p className="mt-4 flex flex-wrap items-center gap-x-1.5 border-t pt-2 text-[12px] text-muted-foreground">
                <Wallet className="size-3.5" />
                Paid on {longDay(payment.paid_on)}
                {payment.note ? ` · ${payment.note}` : ''}
                {payment.marked_by ? ` · marked by ${payment.marked_by}` : ''}
              </p>
            )}
          </article>
        </div>
      </div>
      {linking && own.data && <ListDialog spaceId={item.space_id} current={own.data.list} onClose={() => setLinking(false)} onDone={() => (setLinking(false), void queryClient.invalidateQueries({ queryKey: ['invoice'] }))} />}
      {paying && own.data && <MarkPaid info={own.data} onClose={() => setPaying(false)} onSave={markPaid} />}
    </div>
  )
}

/** In the app, above the page: where it stands and what to do next, the space's invoice list, its page, and Mark paid. */
function StatusBar({ itemId, info, editor, inApp, onLink, onPaid, onUndo, guideOpen, onGuide }: {
  itemId: string
  info: InvoiceInfo
  editor: boolean
  inApp: boolean
  onLink: () => void
  onPaid: () => void
  onUndo: () => void
  guideOpen: boolean
  onGuide: (() => void) | null
}) {
  const paid = info.payment
  const p = info.published
  const list = info.list
  const [label, tone, text] = paid
    ? ['Paid', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300', `On ${longDay(paid.paid_on)}, ${money(paid.amount, paid.currency)}${paid.note ? ` (${paid.note})` : ''}. Its terms no longer change.`]
    : info.overdue
      ? ['Overdue', 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-300', `It was due ${longDay(info.data.due)} and is not marked paid.`]
      : !p.published
        ? ['Draft', 'bg-muted text-foreground/80', 'Not published yet. Publish it to get the link you send the client.']
        : p.changed
          ? ['Changes not published', 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200', 'The client still sees the version published last. Publish changes to send this one.']
          : ['Sent', 'bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-300', 'Published. Mark it paid when the money arrives.']
  // Under the space page's row: the status and buttons go there, what the status means into the row's ⋯ menu.
  const inRow = useInItemRow(itemId)
  useItemAbout(itemId, text)
  return (
    <ItemBar itemId={itemId} className="flex shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 border-b bg-background px-3 py-1.5 text-[12px] print:hidden">
      <span className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-[3px] px-1.5 py-px text-[11px] font-medium', tone)}>
        <span className="size-1.5 rounded-full bg-current" />
        {label}
      </span>
      {!inRow && <span className="min-w-0 flex-1 text-muted-foreground">{text}</span>}
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {onGuide && (
          <Button size="xs" variant="ghost" aria-pressed={guideOpen} onClick={onGuide} title="How to use" className={cn(guideOpen && 'bg-muted')}>
            <CircleHelp />
            <span className="@max-[1100px]/artifact:sr-only">How to use</span>
          </Button>
        )}
        {(list || editor) && (
          <Button size="xs" variant="outline" disabled={!editor} onClick={onLink} title={list ? `Every invoice of this space is a row in ${list.item_title}${list.where ? ` (${list.where})` : ''}.` : 'List every invoice of this space in a sheet or database, one row each.'} className={cn(list?.problem && 'border-destructive/40 text-destructive')}>
            <Rows3 />
            <span className="@max-[1100px]/artifact:sr-only">{!list ? 'Keep a list' : list.problem ? 'The list needs fixing' : `Listed in ${list.item_title}`}</span>
          </Button>
        )}
        {p.published && p.slug && inApp && (
          <Button size="xs" variant="ghost" nativeButton={false} title="Open its page" render={<a href={`/p/${p.slug}`} target="_blank" rel="noreferrer" />}>
            <ExternalLink />
            <span className="@max-[1100px]/artifact:sr-only">Open its page</span>
          </Button>
        )}
        {inApp && (
          <Button size="xs" variant="ghost" title="Print" onClick={() => window.print()}>
            <Printer />
            <span className="@max-[1100px]/artifact:sr-only">Print</span>
          </Button>
        )}
        {editor && inApp && !paid && (
          <Button size="xs" className="rounded-[3px]" onClick={onPaid}>
            <Wallet />
            Mark paid
          </Button>
        )}
        {editor && inApp && paid && (
          <Button size="xs" variant="ghost" onClick={onUndo} title="Marked paid by mistake: it becomes unpaid and can change again.">
            <Undo2 />
            Undo paid
          </Button>
        )}
      </div>
    </ItemBar>
  )
}

/** The money arrived: the day (today by default) and a reference. */
function MarkPaid({ info, onClose, onSave }: { info: InvoiceInfo; onClose: () => void; onSave: (body: { paid_on?: string; note?: string }) => Promise<unknown> }) {
  const [day, setDay] = useState(todayUTC())
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Mark paid</DialogTitle>
          <DialogDescription>
            {money(info.totals.total, info.data.currency)} for {info.data.number}. Its terms stop changing.
            {info.list && !info.list.problem ? ` Its row in ${info.list.item_title} says Paid.` : ''}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>The day it arrived</Label>
            <div className="h-8 rounded-[3px] border px-2 py-1 text-[13px]">
              <DayPicker value={day} label="Paid on" onPick={(d) => d && setDay(d)} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="paid-note">
              Reference <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input id="paid-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Wire ref 4471" className="h-8 rounded-[3px]" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={busy}
            onClick={() => {
              setBusy(true)
              void onSave({ paid_on: day, note: note.trim() || undefined }).finally(() => setBusy(false))
            }}
          >
            Mark paid
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** In the app, above the page: how to make, send and close an invoice by hand, each step ticked off as it is done. */
function Guide({ info, total, onLink, onHide }: { info: InvoiceInfo; total: number; onLink: (() => void) | null; onHide: () => void }) {
  const d = info.data
  const steps: HowToStep[] = [
    { title: 'Add your details', done: !!d.from.company, body: 'Under From, type your company, an email for questions and your address. The next invoice in this space starts with them.' },
    { title: 'Say who pays', done: !!d.client.company, body: 'Under Bill to, type the client company, the person who approves it, their email and billing address.' },
    { title: 'Add what you bill', done: d.lines.length > 0 && total > 0, body: 'Click Add price line for each thing billed: the item, how many, and the price of one. The due day is 30 days after it was issued; change either at the top right.' },
    { title: 'Say how to pay', done: !!d.payment?.trim(), body: 'Under How to pay, type your bank, account name, account and routing numbers, and ask them to quote the invoice number. The next invoice starts with it.' },
    { title: 'Publish and send the link', done: info.published.published, body: 'Click Publish at the top right, then copy the link and send it to the client. They can print it or save it as a PDF. After a change, click Publish changes.' },
    { title: 'Mark it paid', done: !!info.payment, body: 'When the money arrives, click Mark paid at the top: pick the day and type the transfer reference. The invoice shows Paid and stops changing.' },
    {
      title: 'Keep a list of your invoices',
      optional: true,
      done: !!info.list,
      body: (
        <>
          Every invoice of this space as a row in a sheet or database: Number, Client, Amount, Due, Status. It updates by itself.
          {onLink && (
            <Button size="xs" variant="outline" className="mt-1.5 flex rounded-[3px]" onClick={onLink}>
              <Rows3 /> Keep a list
            </Button>
          )}
        </>
      ),
    },
  ]
  return <HowTo title="How to use this invoice" steps={steps} onHide={onHide} footer="Or ask the agent in Chat: “Invoice Redfern Logistics for 120 seats at $450.”" />
}

type Target = { id: string; title: string; kind: 'sheet' | 'database'; tables: Array<{ id: string; name: string }> }

/**
 * Where the space lists its invoices: a new database named Invoices, a sheet (its Invoices tab), or a database (a
 * table of it, or a new Invoices table). Every invoice of the space is written there, one row each.
 */
function ListDialog({ spaceId, current, onClose, onDone }: { spaceId: string; current: InvoiceInfo['list']; onClose: () => void; onDone: () => void }) {
  const targets = useQuery({ queryKey: ['invoice-list-targets', spaceId], queryFn: () => api.get<Target[]>(`/spaces/${spaceId}/invoice-list/targets`) })
  const [where, setWhere] = useState(current?.item_id || 'new')
  // The table: the one the list is in now, until another is picked.
  const [chosen, setTable] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const list = targets.data ?? []
  const picked = list.find((t) => t.id === where)
  const table = chosen ?? (picked && current && picked.id === current.item_id ? (picked.tables.find((t) => t.name === current.where)?.id ?? 'new') : 'new')
  const run = (fn: () => Promise<unknown>, done: string) => {
    setBusy(true)
    fn()
      .then(() => {
        toast.success(done)
        onDone()
      })
      .catch((err) => toast.error((err as Error).message))
      .finally(() => setBusy(false))
  }
  const save = () =>
    run(
      () => api.put(`/spaces/${spaceId}/invoice-list`, !picked ? {} : picked.kind === 'sheet' ? { sheet: picked.id } : { database: picked.id, ...(table !== 'new' ? { table } : {}) }),
      !picked ? 'A new database, Invoices, lists every invoice of this space.' : `Every invoice of this space is a row in ${picked.title}.`,
    )
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Keep a list of invoices</DialogTitle>
          <DialogDescription>Every invoice of this space becomes a row: Number, Client, Amount, Due and Status. The row updates by itself when the invoice changes, is published or is paid.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <Pick
            label="List them in"
            value={where}
            onChange={(v) => (setWhere(v), setTable(null))}
            options={[{ value: 'new', label: 'A new database: Invoices' }, ...list.map((t) => ({ value: t.id, label: `${t.kind === 'sheet' ? 'Sheet' : 'Database'}: ${t.title}` }))]}
          />
          {picked?.kind === 'database' && <Pick label="Table" value={table} onChange={setTable} options={[{ value: 'new', label: 'A new table: Invoices' }, ...picked.tables.map((t) => ({ value: t.id, label: t.name }))]} />}
          {picked?.kind === 'sheet' && <p className="text-[12px] text-muted-foreground">They go in its Invoices tab, made if it is missing.</p>}
        </div>
        <DialogFooter>
          {current && (
            <Button variant="ghost" className="mr-auto text-muted-foreground" disabled={busy} onClick={() => run(() => api.del(`/spaces/${spaceId}/invoice-list`), 'Invoices are no longer listed. The rows already written stay.')}>
              Stop listing
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={save}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
