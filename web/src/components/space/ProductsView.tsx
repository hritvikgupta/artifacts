import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion, type Transition } from 'motion/react'
import { ArrowLeft, ArrowUpRight, CalendarDays, Check, ChevronLeft, ChevronRight, ExternalLink, FileText, Hash, ImageOff, Link2, ListFilter, MessageSquare, MoreHorizontal, Package, Pencil, Plus, Search, ShoppingBag, Tag, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button, buttonVariants } from '@/components/ui/button'
import { CommandInput, CommandItem, CommandSeparator } from '@/components/ui/command'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Faceted, FacetedContent, FacetedEmpty, FacetedGroup, FacetedItem, FacetedList, FacetedTrigger } from '@/components/ui/faceted'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { api, atLeast, type Item, type Product, type RelatedProduct, type Role, type Thread } from '@/lib/api'
import { cn } from '@/lib/utils'
import { type Op, ProductDialog, type ProductForm } from './products/ProductDialog'
import { ItemBar, useInItemRow } from '@/components/space/ItemBar'

/** What a new comment would be on: the product open on its page. */
export type ProductSelection = { id: string; title: string }

type Sort = 'order' | 'newest' | 'oldest' | 'price_low' | 'price_high' | 'name'
const SORTS: Record<Sort, string> = { order: 'Catalog order', newest: 'Newest first', oldest: 'Oldest first', price_low: 'Price: low to high', price_high: 'Price: high to low', name: 'Name' }
/** What people filter by: a product's status, store and category; a choice is "<kind>:<value>". */
const KINDS = [
  { kind: 'status', label: 'Status', of: (p: Product) => p.status },
  { kind: 'store', label: 'Store', of: (p: Product) => storeOf(p) },
  { kind: 'category', label: 'Category', of: (p: Product) => p.category },
] as const
type Kind = (typeof KINDS)[number]['kind']
const choice = (kind: Kind, value: string) => `${kind}:${value}`
const parseChoice = (c: string) => ({ kind: c.slice(0, c.indexOf(':')) as Kind, value: c.slice(c.indexOf(':') + 1) })

/** The card growing into the product's page, and back: one spring, a little settle, no bounce. */
const MORPH: Transition = { type: 'spring', bounce: 0.1, duration: 0.55 }
/** Moving between products on the page: no flight, the page changes in place. */
const NO_MORPH: Transition = { duration: 0 }
/** Going back: the details fade on the page first, then the card shrinks back with its picture. */
const FADE_OUT = 0.09

const host = (url?: string) => {
  if (!url) return undefined
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return undefined
  }
}
const storeOf = (p: { store?: string; url?: string }) => p.store ?? host(p.url)

/** A price as the store shows it: the currency sign and the cents small and raised, the whole amount large. */
function Price({ value, currency = 'USD', className }: { value: number; currency?: string; className?: string }) {
  let parts: Intl.NumberFormatPart[]
  try {
    parts = new Intl.NumberFormat('en-US', { style: 'currency', currency }).formatToParts(value)
  } catch {
    parts = [{ type: 'currency', value: `${currency} ` }, { type: 'integer', value: value.toLocaleString('en-US') }]
  }
  const sign = parts.filter((x) => x.type === 'currency' || x.type === 'literal').map((x) => x.value).join('')
  const whole = parts.filter((x) => x.type === 'integer' || x.type === 'group' || x.type === 'minusSign').map((x) => x.value).join('')
  const cents = parts.find((x) => x.type === 'fraction')?.value
  return (
    <span className={cn('inline-flex items-start leading-none font-semibold tracking-tight tabular-nums', className)} aria-label={money(value, currency)}>
      <span className="mt-[0.12em] text-[0.5em]">{sign}</span>
      <span>{whole}</span>
      {cents && cents !== '00' && <span className="mt-[0.12em] text-[0.5em]">{cents}</span>}
    </span>
  )
}

function money(n: number, currency = 'USD') {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(n)
  } catch {
    return `${currency} ${n.toLocaleString('en-US')}`
  }
}

const day = (d: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`))

/** Stars filled to the rating (out of 5), with how many ratings it is from. */
function Rating({ rating, count, size = 'sm' }: { rating: number; count?: number; size?: 'xs' | 'sm' | 'md' }) {
  const star = size === 'md' ? 'size-4' : size === 'sm' ? 'size-3.5' : 'size-3'
  const row = (className: string) => (
    <span className={cn('flex', className)}>
      {[0, 1, 2, 3, 4].map((i) => (
        <svg key={i} viewBox="0 0 24 24" className={cn(star, 'shrink-0')} aria-hidden="true">
          <path fill="currentColor" d="M12 2.5l2.94 6.1 6.56.86-4.8 4.6 1.2 6.54L12 17.4l-5.9 3.2 1.2-6.54-4.8-4.6 6.56-.86z" />
        </svg>
      ))}
    </span>
  )
  return (
    <span className={cn('inline-flex items-center gap-1.5', size === 'md' ? 'text-sm' : size === 'sm' ? 'text-xs' : 'text-[11px]')}>
      <span className="font-medium tabular-nums">{rating.toFixed(1)}</span>
      <span className="relative" aria-label={`${rating} out of 5 stars`}>
        {row('text-muted-foreground/25')}
        <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${(Math.min(5, Math.max(0, rating)) / 5) * 100}%` }}>
          {row('text-amber-400')}
        </span>
      </span>
      {count !== undefined && <span className="text-muted-foreground tabular-nums">({count.toLocaleString('en-US')})</span>}
    </span>
  )
}

const SERIES = 8
const hashOf = (s: string) => {
  let h = 0
  for (const ch of s.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h
}

/**
 * Each status's colour (a chart series): chosen by the word, so it stays the same as products come and go,
 * and when two words land on one colour, the later in alphabetical order takes the next free one.
 */
function statusColors(statuses: string[]) {
  const out = new Map<string, string>()
  const taken = new Set<number>()
  for (const s of [...new Set(statuses)].sort((a, b) => a.localeCompare(b))) {
    let i = hashOf(s) % SERIES
    for (let tries = 0; taken.has(i) && tries < SERIES; tries++) i = (i + 1) % SERIES
    taken.add(i)
    out.set(s, `var(--chart-${i + 1})`)
  }
  return out
}

const Dot = ({ color }: { color?: string }) => <span className="size-1.5 shrink-0 rounded-full bg-muted-foreground" style={color ? { background: color } : undefined} />

function Status({ text, color, className }: { text: string; color?: string; className?: string }) {
  return (
    <span className={cn('inline-flex max-w-full items-center gap-1.5 rounded-[3px] border bg-background px-1.5 py-px text-[11px] leading-4 font-medium', className)}>
      <Dot color={color} />
      <span className="truncate">{text}</span>
    </span>
  )
}

/** A picture; one that does not load, or none, shows a plain tile. On the product's page it magnifies under the pointer. */
function Picture({ src, title, eager, className, zoom }: { src?: string; title: string; eager?: boolean; className?: string; zoom?: boolean }) {
  const [failed, setFailed] = useState(false)
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  useEffect(() => setFailed(false), [src])
  if (!src || failed) {
    return (
      <span className="absolute inset-0 grid place-items-center bg-muted/40 text-muted-foreground/45" role="img" aria-label={`${title}: no picture`}>
        <ImageOff className="size-7" strokeWidth={1.25} />
      </span>
    )
  }
  return (
    <img
      src={src}
      alt={title}
      loading={eager ? 'eager' : 'lazy'}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      onMouseMove={zoom ? (e) => {
        const r = e.currentTarget.getBoundingClientRect()
        setAt({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 })
      } : undefined}
      onMouseLeave={zoom ? () => setAt(null) : undefined}
      style={zoom && at ? { transform: 'scale(2)', transformOrigin: `${at.x}% ${at.y}%` } : undefined}
      className={cn('size-full object-contain transition-transform duration-200 ease-out', zoom && 'cursor-zoom-in', className)}
    />
  )
}

function CommentCount({ n, onClick, className }: { n: number; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-label={`${n} open comment${n === 1 ? '' : 's'}`}
      className={cn('inline-flex shrink-0 items-center gap-1 rounded-[3px] bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 hover:bg-amber-200', className)}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
    >
      <MessageSquare className="size-3" /> {n}
    </button>
  )
}

/** The spend in each currency: price × quantity, over the products given. */
function totalsOf(products: Product[]) {
  const out = new Map<string, number>()
  for (const p of products) if (p.price !== undefined) out.set(p.currency ?? 'USD', (out.get(p.currency ?? 'USD') ?? 0) + p.price * (p.quantity ?? 1))
  return [...out].map(([c, n]) => money(Math.round(n * 100) / 100, c))
}

/**
 * A product catalog: a store's grid of sharp cards — picture, store, title, rating, price, status — under one
 * bar of status tabs, search, store filter and sort, with the totals above the grid. A card opens into the
 * product's page: it grows from where it sits to fill the view, its picture flying to the left, the details
 * coming in on the right; back (or Esc) shrinks it into its card again. People with edit access add products
 * (by their page), edit and delete them; each is an operation the server applies. The product open on its
 * page is what a new comment is on.
 */
export function ProductsView({ item, role, threads, activeThreadId, onFocusThread, onSelection, render, initialProduct }: {
  item: Item
  role: Role
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (selection: ProductSelection | null) => void
  /** Drawn for a screenshot: laid out at full height, nothing scrolls inside, nothing moves. */
  render?: boolean
  initialProduct?: string
}) {
  const products = useMemo(() => item.data.products ?? [], [item.data.products])
  const canEdit = atLeast(role, 'edit') && !render
  const [openId, setOpenId] = useState<string | null>(initialProduct ?? null)
  // True while moving between products on the open page: the page changes in place instead of flying.
  const [stepping, setStepping] = useState(false)
  // True while going back to the grid: the details fade before the card shrinks.
  const [leaving, setLeaving] = useState(false)
  const [query, setQuery] = useState('')
  // The filters chosen: any of the chosen values within a kind, and every kind chosen.
  const [filters, setFilters] = useState<string[]>([])
  const [sort, setSort] = useState<Sort>(() => (products.some((p) => p.date) ? 'newest' : 'order'))
  const [form, setForm] = useState<ProductForm | null>(null)
  const open = products.find((p) => p.id === openId) ?? null

  const openThreads = useMemo(() => {
    const out = new Map<string, Thread[]>()
    for (const t of threads) if (!t.resolved && t.anchor.kind === 'product') out.set(t.anchor.id, [...(out.get(t.anchor.id) ?? []), t])
    return out
  }, [threads])

  useEffect(() => {
    onSelection(open ? { id: open.id, title: open.title } : null)
  }, [open, onSelection])

  // Opening a comment in the panel opens the product it is on.
  useEffect(() => {
    const anchor = threads.find((x) => x.id === activeThreadId)?.anchor
    if (anchor?.kind === 'product' && products.some((p) => p.id === anchor.id)) {
      setStepping(!!openId)
      setOpenId(anchor.id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThreadId])

  // Each kind's values with how many products have them: the filter's choices, in the order they first appear.
  const facets = useMemo(
    () =>
      KINDS.map(({ kind, label, of }) => {
        const counts = new Map<string, number>()
        for (const p of products) {
          const v = of(p)
          if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
        }
        return { kind, label, values: [...counts] }
      }).filter((f) => f.values.length > 0),
    [products],
  )
  const colors = useMemo(() => statusColors(products.map((p) => p.status).filter((s): s is string => !!s)), [products])
  // A filter whose value no product has any more is dropped.
  const chosen = useMemo(() => filters.filter((c) => facets.some((f) => f.kind === parseChoice(c).kind && f.values.some(([v]) => v === parseChoice(c).value))), [filters, facets])
  const byUrl = useMemo(() => new Map(products.filter((p) => p.url).map((p) => [p.url!, p.id])), [products])

  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const byKind = new Map<Kind, Set<string>>()
    for (const c of chosen) {
      const { kind, value } = parseChoice(c)
      byKind.set(kind, (byKind.get(kind) ?? new Set()).add(value))
    }
    const list = products.filter((p) => {
      for (const { kind, of } of KINDS) {
        const want = byKind.get(kind)
        if (want && !want.has(of(p) ?? '')) return false
      }
      if (!words.length) return true
      const text = [p.title, p.brand, storeOf(p), p.category, p.status, p.order_id, p.summary].filter(Boolean).join(' ').toLowerCase()
      return words.every((w) => text.includes(w))
    })
    const byDate = (dir: 1 | -1) => (a: Product, b: Product) => (a.date && b.date ? dir * a.date.localeCompare(b.date) : a.date ? -1 : b.date ? 1 : 0)
    const byPrice = (dir: 1 | -1) => (a: Product, b: Product) => (a.price !== undefined && b.price !== undefined ? dir * (a.price - b.price) : a.price !== undefined ? -1 : b.price !== undefined ? 1 : 0)
    if (sort === 'newest') list.sort(byDate(-1))
    else if (sort === 'oldest') list.sort(byDate(1))
    else if (sort === 'price_low') list.sort(byPrice(1))
    else if (sort === 'price_high') list.sort(byPrice(-1))
    else if (sort === 'name') list.sort((a, b) => a.title.localeCompare(b.title))
    return list
  }, [products, query, chosen, sort])

  const post = (ops: Op[]) => api.post(`/items/${item.id}/products/ops`, { ops })
  const send = (ops: Op[]) => post(ops).catch((err) => toast.error((err as Error).message))

  const openProduct = (id: string) => {
    setStepping(false)
    setLeaving(false)
    setOpenId(id)
  }
  // The page takes back its flight (after stepping) and fades its details, then leaves into its card.
  const close = useCallback(() => {
    if (leaving) return
    setStepping(false)
    setLeaving(true)
    setTimeout(() => {
      setOpenId(null)
      setLeaving(false)
    }, FADE_OUT * 1000)
  }, [leaving])
  // Previous and next follow the grid as it is shown; a product filtered out steps through the whole list.
  const order = open && shown.some((p) => p.id === open.id) ? shown : products
  const at = open ? order.findIndex((p) => p.id === open.id) : -1
  const step = useCallback(
    (by: number) => {
      const next = order[at + by]
      if (!next) return
      setStepping(true)
      setOpenId(next.id)
    },
    [order, at],
  )
  /** A related product that is also in this catalog opens here, in place. */
  const showListed = (id: string) => {
    setStepping(true)
    setOpenId(id)
  }

  // Esc goes back to the grid; ← and → step through the products — not while typing, or while a dialog is open.
  useEffect(() => {
    if (!open || render) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (form || e.defaultPrevented || t?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"], [role="menu"], [role="listbox"]')) return
      if (e.key === 'Escape') close()
      else if (e.key === 'ArrowLeft') step(-1)
      else if (e.key === 'ArrowRight') step(1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, render, form, close, step])

  /** Deletes a product; Undo puts it back where it was, as it was. */
  function remove(id: string) {
    const p = products.find((x) => x.id === id)
    if (!p) return
    const index = products.indexOf(p)
    setForm(null)
    if (openId === id) close()
    post([{ op: 'delete_product', id }])
      .then(() => toast(`Deleted “${p.title}”`, { action: { label: 'Undo', onClick: () => void send([{ op: 'add_product', product: { ...p }, index }]) } }))
      .catch((err) => toast.error((err as Error).message))
  }

  const dialog = <ProductDialog form={form} products={products} spaceId={item.space_id} onClose={() => setForm(null)} onSend={post} onDelete={remove} />
  const addButton = canEdit && (
    <Button size="sm" onClick={() => setForm({ mode: 'new' })} title="Add product">
      <Plus /> <span className="@max-[900px]/artifact:sr-only">Add product</span>
    </Button>
  )

  if (!products.length) {
    return (
      <div className="grid h-full place-items-center px-6 text-center">
        <div className="max-w-sm">
          <ShoppingBag className="mx-auto size-8 text-orange-500" />
          <h2 className="mt-3 font-semibold">No products yet</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            @mention an agent in the chat to add what you bought or want — from Amazon or any store — with its pictures, price, reviews and related products{canEdit ? ', or add one yourself from its page' : ''}.
          </p>
          {canEdit && <div className="mt-4 flex justify-center">{addButton}</div>}
        </div>
        {dialog}
      </div>
    )
  }

  const page = open && (
    <ProductPage
      key="product-page"
      product={open}
      color={open.status ? colors.get(open.status) : undefined}
      position={at >= 0 ? { at: at + 1, of: order.length } : null}
      stepping={stepping}
      leaving={leaving}
      render={render}
      canEdit={canEdit}
      threads={openThreads.get(open.id)}
      listed={byUrl}
      onFocusThread={onFocusThread}
      onBack={close}
      onStep={step}
      onShowListed={showListed}
      onEdit={() => setForm({ mode: 'edit', id: open.id })}
      onDelete={() => remove(open.id)}
    />
  )

  // A screenshot of one product's page: the page alone, at full height.
  // Under the space page's row: the bar's controls go there.
  const inRow = useInItemRow(item.id)
  if (render && open) return <MotionConfig reducedMotion="always">{page}</MotionConfig>

  const total = totalsOf(shown)
  const filtered = shown.length !== products.length
  return (
    <MotionConfig reducedMotion={render ? 'always' : 'user'}>
      <div className={cn('@container relative flex flex-col bg-muted/20', render ? 'min-h-svh' : 'h-full min-h-0')}>
        {!render && (
          // One bar: finding, filtering, sorting and adding, at its right end.
          <ItemBar itemId={item.id} className="flex min-h-10 shrink-0 flex-wrap items-center gap-1.5 border-b bg-background px-3 py-1.5">
            <InputGroup className={cn('ml-auto h-7 min-w-0', inRow ? 'w-44 @max-[1000px]/artifact:w-36 @max-[760px]/artifact:w-28' : 'w-full @md:w-56')}>
              <InputGroupAddon>
                <Search />
              </InputGroupAddon>
              <InputGroupInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products" aria-label="Search products" className="text-[13px]" />
            </InputGroup>
            {facets.length > 0 && (
              <Faceted multiple items={facets.flatMap((f) => f.values.map(([v]) => ({ value: choice(f.kind, v), label: v })))} value={chosen} onValueChange={(v) => setFilters((v as string[] | undefined) ?? [])}>
                <FacetedTrigger render={<Button variant="outline" size="sm" title="Filter" className={cn('text-[13px]', chosen.length > 0 && 'border-foreground/30')} />}>
                  <ListFilter /> <span className="@max-[760px]/artifact:sr-only">Filter</span>
                  {chosen.length > 0 && <span className="grid h-4 min-w-4 place-items-center rounded-[3px] bg-foreground px-1 text-[10.5px] font-semibold text-background tabular-nums">{chosen.length}</span>}
                </FacetedTrigger>
                <FacetedContent className="w-64 p-0">
                  <CommandInput placeholder="Filter by…" />
                  <FacetedList className="max-h-80">
                    <FacetedEmpty>Nothing found.</FacetedEmpty>
                    {facets.map((f) => (
                      <FacetedGroup key={f.kind} heading={f.label}>
                        {f.values.map(([v, n]) => (
                          <FacetedItem
                            key={v}
                            value={choice(f.kind, v)}
                            keywords={[v, f.label]}
                            className="flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-[13px] outline-none select-none data-[selected=true]:bg-accent"
                          >
                            <span className="grid size-4 shrink-0 place-items-center rounded-[3px] border group-data-checked/command-item:border-foreground group-data-checked/command-item:bg-foreground">
                              <Check className="size-3 text-background opacity-0 group-data-checked/command-item:opacity-100" />
                            </span>
                            {f.kind === 'status' && <Dot color={colors.get(v)} />}
                            <span className="min-w-0 flex-1 truncate">{v}</span>
                            <span className="text-xs text-muted-foreground tabular-nums">{n}</span>
                          </FacetedItem>
                        ))}
                      </FacetedGroup>
                    ))}
                    {chosen.length > 0 && (
                      <>
                        <CommandSeparator />
                        <CommandItem onSelect={() => setFilters([])} className="justify-center text-[13px]">
                          Clear filters
                        </CommandItem>
                      </>
                    )}
                  </FacetedList>
                </FacetedContent>
              </Faceted>
            )}
            <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
              <SelectTrigger size="sm" aria-label="Sort" className="text-[13px]">
                <SelectValue>{(v: Sort) => SORTS[v]}</SelectValue>
              </SelectTrigger>
              <SelectContent align="start" alignItemWithTrigger={false}>
                {(Object.keys(SORTS) as Sort[]).map((s) => (
                  <SelectItem key={s} value={s}>
                    {SORTS[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {canEdit && addButton}
          </ItemBar>
        )}

        <motion.div layoutScroll className={cn(!render && 'min-h-0 flex-1 overflow-y-auto')}>
          <div className="mx-auto max-w-7xl px-4 pt-4 pb-8">
            <div className="mb-3 flex min-h-6 items-center gap-3">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted-foreground">
                <span className="font-medium text-foreground">{filtered ? `${shown.length} of ${products.length}` : products.length} product{(filtered ? products.length : shown.length) === 1 ? '' : 's'}</span>
                {chosen.length > 0 ? (
                  <>
                    {chosen.map((c) => {
                      const { kind, value } = parseChoice(c)
                      return (
                        <span key={c} className="inline-flex h-6 items-center gap-1.5 rounded-[3px] border bg-background pr-1 pl-2 text-xs text-foreground">
                          {kind === 'status' && <Dot color={colors.get(value)} />}
                          <span className="text-muted-foreground">{KINDS.find((k) => k.kind === kind)!.label}:</span>
                          <span className="max-w-40 truncate font-medium">{value}</span>
                          <button type="button" aria-label={`Remove the filter ${value}`} onClick={() => setFilters(chosen.filter((x) => x !== c))} className="grid size-4 place-items-center rounded-[2px] text-muted-foreground hover:bg-muted hover:text-foreground">
                            <X className="size-3" />
                          </button>
                        </span>
                      )
                    })}
                    <button type="button" onClick={() => setFilters([])} className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
                      Clear
                    </button>
                  </>
                ) : (
                  item.data.subtitle && (
                    // On its own line when the bar is narrow, after a dot when there is room.
                    <span className="min-w-0 basis-full truncate @md:basis-auto" title={item.data.subtitle}>
                      <span className="hidden @md:inline">· </span>
                      {item.data.subtitle}
                    </span>
                  )
                )}
              </div>
              {total.length > 0 && (
                <p className="shrink-0 text-[13px] text-muted-foreground">
                  Total <span className="font-medium text-foreground tabular-nums">{total.join(' · ')}</span>
                </p>
              )}
            </div>
            {shown.length ? (
              <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(12.5rem,1fr))]">
                {shown.map((p) => (
                  <ProductCard key={p.id} product={p} color={p.status ? colors.get(p.status) : undefined} render={render} threads={openThreads.get(p.id)} onFocusThread={onFocusThread} onOpen={() => openProduct(p.id)} />
                ))}
              </div>
            ) : (
              <p className="border bg-background py-16 text-center text-sm text-muted-foreground">No product matches. Clear the search or the filters to see them all.</p>
            )}
          </div>
        </motion.div>

        <AnimatePresence>{page}</AnimatePresence>
        {dialog}
      </div>
    </MotionConfig>
  )
}

function ProductCard({ product: p, color, render, threads, onFocusThread, onOpen }: { product: Product; color?: string; render?: boolean; threads?: Thread[]; onFocusThread: (id: string) => void; onOpen: () => void }) {
  const store = storeOf(p)
  return (
    <motion.article
      layoutId={`product-${p.id}`}
      layoutCrossfade={false}
      transition={MORPH}
      style={{ borderRadius: 0 }}
      data-product={p.id}
      className="group relative flex min-w-0 cursor-pointer flex-col overflow-hidden border bg-background transition-[border-color,box-shadow] hover:border-foreground/20 hover:shadow-[0_4px_16px_-6px_rgb(0_0_0/0.15)] has-focus-visible:outline-2 has-focus-visible:outline-ring"
    >
      <motion.div layoutId={`product-image-${p.id}`} layoutCrossfade={false} transition={MORPH} className="relative aspect-square overflow-hidden border-b bg-white p-5">
        <Picture src={p.images?.[0]} title={p.title} eager={render} className="transition-transform duration-300 group-hover:scale-[1.03]" />
        {p.status && <Status text={p.status} color={color} className="absolute top-2 left-2 max-w-[70%] bg-background/95" />}
        {threads && <CommentCount n={threads.length} onClick={() => onFocusThread(threads[0].id)} className="absolute top-2 right-2 z-10" />}
      </motion.div>
      <motion.div layout="position" transition={MORPH} className="flex flex-1 flex-col gap-1 p-3">
        {store && <span className="truncate text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{store}</span>}
        <h3 className="text-[13.5px] leading-snug font-medium">
          <button type="button" onClick={onOpen} title={p.title} className="line-clamp-2 text-left outline-none after:absolute after:inset-0">
            {p.title}
          </button>
        </h3>
        {p.rating !== undefined && <Rating rating={p.rating} count={p.rating_count} size="xs" />}
        <div className="mt-auto flex flex-wrap items-end gap-x-2 gap-y-0.5 pt-1.5">
          {p.price !== undefined ? <Price value={p.price} currency={p.currency} className="text-[20px]" /> : <span className="text-[13px] text-muted-foreground">No price</span>}
          {p.list_price !== undefined && p.price !== undefined && p.list_price > p.price && <span className="pb-px text-xs text-muted-foreground line-through tabular-nums">{money(p.list_price, p.currency)}</span>}
        </div>
        {(p.date || (p.quantity !== undefined && p.quantity > 1)) && (
          <p className="truncate text-xs text-muted-foreground tabular-nums">{[p.date && day(p.date), p.quantity !== undefined && p.quantity > 1 && `Qty ${p.quantity}`].filter(Boolean).join(' · ')}</p>
        )}
      </motion.div>
    </motion.article>
  )
}

/** A product related to the one shown: a small sharp card; one also in this catalog opens here. */
function RelatedCard({ r, listedId, onShowListed }: { r: RelatedProduct; listedId?: string; onShowListed: (id: string) => void }) {
  const store = storeOf(r)
  const body = (
    <>
      <span className="relative block aspect-square overflow-hidden border-b bg-white p-3">
        <Picture src={r.image} title={r.title} className="transition-transform duration-300 group-hover:scale-[1.04]" />
        {r.relation && <span className="absolute top-1.5 left-1.5 max-w-[85%] truncate rounded-[3px] bg-foreground px-1.5 py-px text-[10.5px] leading-4 font-medium text-background">{r.relation}</span>}
      </span>
      <span className="flex flex-1 flex-col gap-1 p-2.5">
        {store && <span className="truncate text-[10.5px] font-medium tracking-wide text-muted-foreground uppercase">{store}</span>}
        <span className="line-clamp-2 text-[12.5px] leading-snug font-medium group-hover:underline group-hover:underline-offset-2">{r.title}</span>
        {r.rating !== undefined && <Rating rating={r.rating} count={r.rating_count} size="xs" />}
        <span className="mt-auto flex items-center justify-between gap-2 pt-1">
          {r.price !== undefined ? <Price value={r.price} currency={r.currency} className="text-[16px]" /> : <span />}
          {listedId ? <span className="text-[10.5px] font-medium text-muted-foreground">In this catalog</span> : <ArrowUpRight className="size-3.5 text-muted-foreground" />}
        </span>
      </span>
    </>
  )
  const cls = 'group flex w-44 shrink-0 snap-start flex-col overflow-hidden border bg-background text-left transition-colors hover:border-foreground/25'
  return listedId ? (
    <button type="button" className={cls} onClick={() => onShowListed(listedId)}>
      {body}
    </button>
  ) : (
    <a href={r.url} target="_blank" rel="noopener noreferrer" className={cls}>
      {body}
    </a>
  )
}

/**
 * One product's page, grown out of its card: the pictures on the left (the main one large, the others as
 * thumbnails), and on the right the store, the title, the rating, the price, the button to its page, where
 * it stands, "About this item", the details table, the reviews of it elsewhere and its links; under both,
 * the row of related products.
 */
function ProductPage({ product: p, color, position, stepping, leaving, render, canEdit, threads, listed, onFocusThread, onBack, onStep, onShowListed, onEdit, onDelete }: {
  product: Product
  color?: string
  position: { at: number; of: number } | null
  stepping: boolean
  leaving: boolean
  render?: boolean
  canEdit: boolean
  threads?: Thread[]
  /** The catalog's products by their page, so a related product that is one of them opens here. */
  listed: Map<string, string>
  onFocusThread: (id: string) => void
  onBack: () => void
  onStep: (by: number) => void
  onShowListed: (id: string) => void
  onEdit: () => void
  onDelete: () => void
}) {
  const images = p.images ?? []
  const [shownImage, setShownImage] = useState(0)
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    setShownImage(0)
    scroller.current?.scrollTo({ top: 0 })
  }, [p.id])
  const morph = stepping ? NO_MORPH : MORPH
  const store = storeOf(p)
  const saving = p.list_price !== undefined && p.price !== undefined && p.list_price > p.price ? Math.round((1 - p.price / p.list_price) * 100) : 0
  // The parts beside the picture come in once the card has grown, and leave first when it shrinks back.
  const reveal = (i: number) => render ? {} : ({
    initial: { opacity: 0, y: 10 },
    animate: leaving
      ? { opacity: 0, y: 0, transition: { duration: FADE_OUT } }
      : { opacity: 1, y: 0, transition: { duration: 0.32, ease: [0.22, 1, 0.36, 1] as const, delay: stepping ? 0 : 0.2 + Math.min(i, 8) * 0.04 } },
    exit: { opacity: 0, transition: { duration: 0 } },
  })
  const facts = [
    p.status && { icon: <Tag className="size-3.5" />, label: 'Status', value: <Status text={p.status} color={color} /> },
    p.date && { icon: <CalendarDays className="size-3.5" />, label: 'Date', value: day(p.date) },
    p.order_id && { icon: <Hash className="size-3.5" />, label: 'Order', value: <span className="font-mono text-[12.5px]">{p.order_id}</span> },
    p.quantity !== undefined && { icon: <Package className="size-3.5" />, label: 'Quantity', value: `${p.quantity}${p.price !== undefined && p.quantity > 1 ? ` · ${money(p.price * p.quantity, p.currency)} in all` : ''}` },
    p.category && { icon: <ShoppingBag className="size-3.5" />, label: 'Category', value: p.category },
  ].filter(Boolean) as Array<{ icon: React.ReactNode; label: string; value: React.ReactNode }>
  const heading = (text: string, n?: number) => (
    <h2 className="flex items-baseline gap-2 text-[15px] font-semibold">
      {text}
      {n !== undefined && <span className="text-[13px] font-normal text-muted-foreground tabular-nums">{n}</span>}
    </h2>
  )

  return (
    <div className={cn(render ? 'relative min-h-svh' : 'absolute inset-0 z-20')}>
      {/* The surface that grows out of the card. */}
      <motion.div key={`surface-${p.id}`} layoutId={`product-${p.id}`} layoutCrossfade={false} transition={morph} style={{ borderRadius: 0 }} className="absolute inset-0 bg-background shadow-[0_12px_48px_-12px_rgb(0_0_0/0.22)]" />
      <div ref={scroller} className={cn('@container relative', render ? '' : 'h-full overflow-y-auto')}>
        <motion.div {...reveal(0)} className="sticky top-0 z-10 flex h-10 items-center gap-1.5 border-b bg-background/95 px-2 backdrop-blur">
          <Button variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft /> All products
          </Button>
          <span className="flex-1" />
          {threads && <CommentCount n={threads.length} onClick={() => onFocusThread(threads[0].id)} />}
          {canEdit && (
            <>
              <Button variant="outline" size="sm" onClick={onEdit}>
                <Pencil /> Edit
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`More for ${p.title}`} />}>
                  <MoreHorizontal />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-44">
                  <DropdownMenuItem onClick={onEdit}>
                    <Pencil /> Edit product
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={onDelete}>
                    <Trash2 /> Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}
          {position && position.of > 1 && (
            <div className="flex items-center border-l pl-1.5">
              <span className="hidden px-1.5 text-xs whitespace-nowrap text-muted-foreground tabular-nums @md:inline">
                {position.at} of {position.of}
              </span>
              <Button variant="ghost" size="icon-sm" aria-label="Previous product" disabled={position.at === 1} onClick={() => onStep(-1)}>
                <ChevronLeft />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label="Next product" disabled={position.at === position.of} onClick={() => onStep(1)}>
                <ChevronRight />
              </Button>
            </div>
          )}
        </motion.div>

        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-x-10 gap-y-8 px-5 py-7 @3xl:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] @3xl:px-8 @3xl:py-8">
          {/* The pictures: thumbnails beside the main one, which magnifies under the pointer. */}
          <div className={cn('flex min-w-0 flex-col-reverse gap-2 @3xl:flex-row @3xl:items-start', !render && '@3xl:sticky @3xl:top-16 @3xl:self-start')}>
            {images.length > 1 && (
              <motion.div key={`thumbs-${p.id}`} {...reveal(1)} className="flex shrink-0 gap-1.5 overflow-x-auto p-0.5 @3xl:max-h-[min(70vh,560px)] @3xl:flex-col @3xl:overflow-x-hidden @3xl:overflow-y-auto">
                {images.map((src, i) => (
                  <button
                    key={src}
                    type="button"
                    aria-label={`Picture ${i + 1}`}
                    aria-pressed={shownImage === i}
                    onMouseEnter={() => setShownImage(i)}
                    onClick={() => setShownImage(i)}
                    className={cn('grid size-14 shrink-0 place-items-center overflow-hidden border bg-white p-1', shownImage === i ? 'outline-2 -outline-offset-1 outline-foreground' : 'hover:border-foreground/40')}
                  >
                    <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className="max-h-full max-w-full object-contain" />
                  </button>
                ))}
              </motion.div>
            )}
            <motion.div key={`image-${p.id}`} layoutId={`product-image-${p.id}`} layoutCrossfade={false} transition={morph} className="relative aspect-square w-full min-w-0 overflow-hidden border bg-white p-8">
              <AnimatePresence initial={false} mode="popLayout">
                <motion.div key={images[shownImage] ?? 'none'} className="size-full" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
                  <Picture src={images[shownImage]} title={p.title} eager zoom={!render} />
                </motion.div>
              </AnimatePresence>
            </motion.div>
          </div>

          <div key={p.id} className="@container min-w-0 space-y-7">
            <motion.div {...reveal(2)} className="space-y-2.5">
              {(store || p.brand) && (
                <p className="flex flex-wrap items-center gap-x-2 text-[12px] text-muted-foreground">
                  {store && <span className="font-medium tracking-wide uppercase">{store}</span>}
                  {store && p.brand && <span aria-hidden="true">·</span>}
                  {p.brand && <span>by {p.brand}</span>}
                </p>
              )}
              <h1 data-product-page={p.id} className="text-[22px] leading-tight font-semibold text-balance">{p.title}</h1>
              {p.rating !== undefined && <Rating rating={p.rating} count={p.rating_count} size="md" />}
            </motion.div>

            {(p.price !== undefined || p.url) && (
              <motion.div {...reveal(3)} className="space-y-4 border-y py-5">
                {p.price !== undefined && (
                  <div className="space-y-1">
                    <div className="flex items-start gap-3">
                      {saving > 0 && <span className="mt-1 text-xl font-light text-rose-600 tabular-nums">−{saving}%</span>}
                      <Price value={p.price} currency={p.currency} className="text-[32px]" />
                    </div>
                    {saving > 0 && (
                      <p className="text-[13px] text-muted-foreground">
                        List price: <span className="line-through tabular-nums">{money(p.list_price!, p.currency)}</span>
                      </p>
                    )}
                  </div>
                )}
                {p.url && (
                  <a href={p.url} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ size: 'lg' }), 'w-full @md:w-auto')}>
                    View on {host(p.url)} <ExternalLink className="opacity-70" />
                  </a>
                )}
              </motion.div>
            )}

            {facts.length > 0 && (
              <motion.dl {...reveal(4)} className="grid grid-cols-1 gap-px border bg-border @lg:grid-cols-2">
                {facts.map((f) => (
                  <div key={f.label} className="flex items-center gap-3 bg-background px-3 py-2.5 @lg:[&:last-child:nth-child(odd)]:col-span-2">
                    <dt className="flex w-24 shrink-0 items-center gap-1.5 text-[13px] text-muted-foreground">
                      {f.icon} {f.label}
                    </dt>
                    <dd className="min-w-0 truncate text-[13.5px]">{f.value}</dd>
                  </div>
                ))}
              </motion.dl>
            )}

            {(p.features?.length || p.summary) && (
              <motion.section {...reveal(5)} className="space-y-3">
                {heading('About this item')}
                {p.summary && <p className="text-[14px] leading-relaxed text-muted-foreground">{p.summary}</p>}
                {p.features?.length ? (
                  <ul className="list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed marker:text-muted-foreground">
                    {p.features.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                ) : null}
              </motion.section>
            )}

            {p.specs?.length ? (
              <motion.section {...reveal(6)} className="space-y-3">
                {heading('Product details')}
                <table className="w-full border text-[13.5px]">
                  <tbody>
                    {p.specs.map((s, i) => (
                      <tr key={`${s.label}-${i}`} className="border-b last:border-b-0 odd:bg-muted/40">
                        <th scope="row" className="w-2/5 px-3 py-2 text-left align-top font-medium text-muted-foreground">
                          {s.label}
                        </th>
                        <td className="px-3 py-2 align-top">{s.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </motion.section>
            ) : null}

            {p.reviews?.length ? (
              <motion.section {...reveal(7)} className="space-y-3">
                {heading('Reviews', p.reviews.length)}
                <ul className="divide-y border">
                  {p.reviews.map((r, i) => (
                    <li key={`${r.url}-${i}`}>
                      <a href={r.url} target="_blank" rel="noopener noreferrer" className="group block space-y-1.5 px-3.5 py-3 transition-colors hover:bg-muted/40">
                        <span className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
                          <span className="min-w-0 truncate font-medium tracking-wide uppercase">{r.source ?? host(r.url)}</span>
                          {(r.author || r.date) && <span className="min-w-0 truncate">{[r.author, r.date && day(r.date)].filter(Boolean).join(' · ')}</span>}
                          <span className="flex-1" />
                          {r.score && <span className="shrink-0 rounded-[3px] border px-1.5 py-px text-[11px] font-semibold text-foreground tabular-nums">{r.score}</span>}
                        </span>
                        <span className="flex items-start gap-1.5 text-[14px] leading-snug font-medium">
                          <span className="group-hover:underline group-hover:underline-offset-2">{r.title}</span>
                          <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                        </span>
                        {r.excerpt && <span className="line-clamp-3 block border-l-2 pl-2.5 text-[13px] leading-relaxed text-muted-foreground">{r.excerpt}</span>}
                      </a>
                    </li>
                  ))}
                </ul>
              </motion.section>
            ) : null}

            {p.links?.length ? (
              <motion.section {...reveal(8)} className="space-y-3">
                {heading('Links')}
                <ul className="divide-y border">
                  {p.links.map((l, i) => (
                    <li key={`${l.url}-${i}`}>
                      <a href={l.url} target="_blank" rel="noopener noreferrer" className="group flex items-center gap-2.5 px-3.5 py-2.5 text-[13.5px] transition-colors hover:bg-muted/40">
                        {/\.pdf($|[?#])/i.test(l.url) ? <FileText className="size-4 shrink-0 text-muted-foreground" /> : <Link2 className="size-4 shrink-0 text-muted-foreground" />}
                        <span className="min-w-0 truncate font-medium group-hover:underline group-hover:underline-offset-2">{l.label}</span>
                        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{host(l.url)}</span>
                        <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" />
                      </a>
                    </li>
                  ))}
                </ul>
              </motion.section>
            ) : null}
          </div>
        </div>

        {p.related?.length ? (
          <motion.section key={`related-${p.id}`} {...reveal(9)} className="mx-auto max-w-6xl space-y-3 px-5 pb-10 @3xl:px-8">
            <div className="border-t pt-7">{heading('Related products', p.related.length)}</div>
            <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-2">
              {p.related.map((r, i) => (
                <RelatedCard key={`${r.url}-${i}`} r={r} listedId={listed.get(r.url) !== p.id ? listed.get(r.url) : undefined} onShowListed={onShowListed} />
              ))}
            </div>
          </motion.section>
        ) : null}
      </div>
    </div>
  )
}
