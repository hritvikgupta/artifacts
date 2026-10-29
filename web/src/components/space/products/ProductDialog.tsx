import { useEffect, useState } from 'react'
import { ImagePlus, Plus, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { api, type Product } from '@/lib/api'
import { cn } from '@/lib/utils'

/** What the forms send: the server's product catalog operations. */
export type Op =
  | { op: 'add_product'; product: Record<string, unknown>; index?: number }
  | { op: 'change_product'; id: string; fields: Record<string, unknown> }
  | { op: 'delete_product'; id: string }
  | { op: 'move_product'; id: string; before: string | null }
  | { op: 'text'; field: 'subtitle'; text: string }

export type ProductForm = { mode: 'new' } | { mode: 'edit'; id: string }

const isWeb = (s: string) => /^https?:\/\//i.test(s)
const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)
/** "Label: value" lines of a details table. */
const specLines = (s: string) =>
  lines(s).flatMap((l) => {
    const i = l.indexOf(':')
    return i > 0 && l.slice(i + 1).trim() ? [{ label: l.slice(0, i).trim(), value: l.slice(i + 1).trim() }] : []
  })
const num = (s: string) => (s.trim() === '' ? '' : Number(s))

/** One entry of a list (a review, a related product, a link) as the form edits it: every value a string. */
type Row = Record<string, string>
type Column = { key: string; label: string; placeholder?: string; span: string; numeric?: boolean }

const REVIEW_COLUMNS: Column[] = [
  { key: 'title', label: 'Headline', span: 'sm:col-span-12' },
  { key: 'url', label: 'Link', placeholder: 'https://…', span: 'sm:col-span-7' },
  { key: 'source', label: 'Source', span: 'sm:col-span-3' },
  { key: 'score', label: 'Score', span: 'sm:col-span-2' },
  { key: 'excerpt', label: 'Quote', placeholder: 'A sentence quoted from it', span: 'sm:col-span-12' },
]
const RELATED_COLUMNS: Column[] = [
  { key: 'title', label: 'Title', span: 'sm:col-span-8' },
  { key: 'relation', label: 'Relation', placeholder: 'Accessory, alternative…', span: 'sm:col-span-4' },
  { key: 'url', label: 'Link', placeholder: 'https://…', span: 'sm:col-span-6' },
  { key: 'image', label: 'Picture', placeholder: 'https://…', span: 'sm:col-span-6' },
  { key: 'store', label: 'Store', span: 'sm:col-span-4' },
  { key: 'price', label: 'Price', span: 'sm:col-span-3', numeric: true },
  { key: 'rating', label: 'Rating', placeholder: 'Out of 5', span: 'sm:col-span-2', numeric: true },
  { key: 'rating_count', label: 'Ratings', span: 'sm:col-span-3', numeric: true },
]
const LINK_COLUMNS: Column[] = [
  { key: 'label', label: 'Label', placeholder: 'User manual', span: 'sm:col-span-4' },
  { key: 'url', label: 'Link', placeholder: 'https://…', span: 'sm:col-span-8' },
]

const rowsOf = (list?: Array<Record<string, unknown>>): Row[] => (list ?? []).map((e) => Object.fromEntries(Object.entries(e).map(([k, v]) => [k, v === undefined || v === null ? '' : String(v)])))
/** Rows back to entries: blank rows dropped, blank values left out, numbers as numbers. */
const entriesOf = (rows: Row[], columns: Column[]) =>
  rows
    .filter((r) => Object.values(r).some((v) => v.trim()))
    .map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v.trim()).map(([k, v]) => [k, columns.find((c) => c.key === k)?.numeric ? Number(v) : v.trim()])))

/** A list of entries edited as rows of fields, each with its remove button, and a button to add one. */
function Rows({ label, hint, add, rows, columns, onChange }: { label: string; hint?: string; add: string; rows: Row[]; columns: Column[]; onChange: (rows: Row[]) => void }) {
  return (
    <div className="grid gap-2">
      <div>
        <Label>{label}</Label>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </div>
      {rows.map((row, i) => (
        <div key={i} className="flex items-start gap-1.5 border bg-muted/20 p-2">
          <div className="grid min-w-0 flex-1 gap-1.5 sm:grid-cols-12">
            {columns.map((c) => (
              <label key={c.key} className={cn('grid min-w-0 gap-0.5', c.span)}>
                <span className="text-[11px] text-muted-foreground">{c.label}</span>
                <Input
                  aria-label={`${label} ${i + 1}: ${c.label}`}
                  placeholder={c.placeholder}
                  inputMode={c.numeric ? 'decimal' : undefined}
                  value={row[c.key] ?? ''}
                  onChange={(e) => onChange(rows.map((r, j) => (j === i ? { ...r, [c.key]: e.target.value } : r)))}
                  className="h-8 bg-background"
                />
              </label>
            ))}
          </div>
          <Button type="button" variant="ghost" size="icon-sm" className="mt-4" aria-label={`Remove ${label.toLowerCase()} ${i + 1}`} onClick={() => onChange(rows.filter((_, j) => j !== i))}>
            <X />
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => onChange([...rows, {}])}>
        <Plus /> {add}
      </Button>
    </div>
  )
}

/** What a row needs before it is saved; the first missing one is named. */
function rowsProblem(rows: Row[], columns: Column[], what: string, needs: [string, string][]) {
  for (const [i, r] of rows.entries()) {
    if (!Object.values(r).some((v) => v.trim())) continue
    for (const [key, name] of needs) if (!r[key]?.trim()) return `${what} ${i + 1} needs ${name}.`
    for (const key of ['url', 'image']) if (r[key]?.trim() && !isWeb(r[key].trim())) return `${what} ${i + 1}: the ${key === 'url' ? 'link' : 'picture'} is a web address starting with http:// or https://.`
    for (const c of columns.filter((x) => x.numeric)) if (r[c.key]?.trim() && !(Number(r[c.key]) >= 0)) return `${what} ${i + 1}: ${c.label.toLowerCase()} is a number.`
  }
  return null
}

function Field({ label, htmlFor, hint, className, children }: { label: string; htmlFor?: string; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('grid content-start gap-1.5', className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

const blank = {
  url: '', title: '', brand: '', store: '', price: '', list_price: '', currency: 'USD', quantity: '', status: '', category: '', date: '', order_id: '', rating: '', rating_count: '',
  images: [] as string[], summary: '', features: '', specs: '', reviews: [] as Row[], related: [] as Row[], links: [] as Row[],
}
type Draft = typeof blank

function draftOf(p: Product): Draft {
  const s = (v: unknown) => (v === undefined || v === null ? '' : String(v))
  return {
    url: s(p.url), title: p.title, brand: s(p.brand), store: s(p.store), price: s(p.price), list_price: s(p.list_price), currency: p.currency ?? 'USD', quantity: s(p.quantity), status: s(p.status),
    category: s(p.category), date: s(p.date), order_id: s(p.order_id), rating: s(p.rating), rating_count: s(p.rating_count), images: p.images ?? [], summary: s(p.summary),
    features: (p.features ?? []).join('\n'), specs: (p.specs ?? []).map((x) => `${x.label}: ${x.value}`).join('\n'),
    reviews: rowsOf(p.reviews), related: rowsOf(p.related), links: rowsOf(p.links),
  }
}

/** The fields as the server takes them; "" clears one. */
function fieldsOf(f: Draft): Record<string, unknown> {
  return {
    url: f.url.trim(), title: f.title.trim(), brand: f.brand.trim(), store: f.store.trim(), price: num(f.price), list_price: num(f.list_price), currency: f.currency.trim().toUpperCase(), quantity: num(f.quantity),
    status: f.status.trim(), category: f.category.trim(), date: f.date, order_id: f.order_id.trim(), rating: num(f.rating), rating_count: num(f.rating_count), images: f.images, summary: f.summary.trim(),
    features: lines(f.features), specs: specLines(f.specs),
    reviews: entriesOf(f.reviews, REVIEW_COLUMNS), related: entriesOf(f.related, RELATED_COLUMNS), links: entriesOf(f.links, LINK_COLUMNS),
  }
}

/**
 * Adding or editing a product. A new one needs only its page: the server fills the title, the pictures,
 * the store, the price and the rating from what the page offers, where it offers them. Pictures are
 * addresses or files uploaded into the space; reviews, related products and links are rows of fields.
 */
export function ProductDialog({ form, products, spaceId, onClose, onSend, onDelete }: {
  form: ProductForm | null
  products: Product[]
  spaceId: string
  onClose: () => void
  onSend: (ops: Op[]) => Promise<unknown>
  onDelete: (id: string) => void
}) {
  const product = form?.mode === 'edit' ? products.find((p) => p.id === form.id) : undefined
  const [f, setF] = useState<Draft>(blank)
  const [picture, setPicture] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  useEffect(() => {
    if (!form) return
    setError(null)
    setPicture('')
    setF(product ? draftOf(product) : blank)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form])
  if (!form || (form.mode === 'edit' && !product)) return null
  const set = (patch: Partial<Draft>) => setF({ ...f, ...patch })
  const statuses = [...new Set(products.map((p) => p.status).filter(Boolean))] as string[]
  const categories = [...new Set(products.map((p) => p.category).filter(Boolean))] as string[]

  function addPicture() {
    const s = picture.trim()
    if (!s) return
    if (!isWeb(s)) return setError('A picture is a web address starting with http:// or https://, or a file you upload.')
    setError(null)
    set({ images: [...new Set([...f.images, s])] })
    setPicture('')
  }

  async function upload(list: FileList | null) {
    if (!list?.length) return
    setUploading(true)
    try {
      const added: string[] = []
      for (const file of Array.from(list)) {
        const data = new FormData()
        data.append('file', file)
        added.push((await api.post<{ url: string }>(`/spaces/${spaceId}/uploads`, data)).url)
      }
      setF((now) => ({ ...now, images: [...new Set([...now.images, ...added])] }))
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setUploading(false)
    }
  }

  async function save() {
    if (!form) return
    if (!f.title.trim() && !f.url.trim()) return setError('Give its page, or a title.')
    if (f.url.trim() && !isWeb(f.url.trim())) return setError('Its page is a web address starting with http:// or https://.')
    for (const [k, name] of [['price', 'The price'], ['list_price', 'The list price'], ['quantity', 'The quantity'], ['rating', 'The rating'], ['rating_count', 'The number of ratings']] as const) {
      if (f[k].trim() && !(Number(f[k]) >= 0)) return setError(`${name} is a number.`)
    }
    if (f.rating.trim() && Number(f.rating) > 5) return setError('The rating is out of 5.')
    if (!/^[A-Za-z]{3}$/.test(f.currency.trim())) return setError('The currency is an ISO code: USD, EUR, GBP, INR.')
    const problem =
      rowsProblem(f.reviews, REVIEW_COLUMNS, 'Review', [['title', 'its headline'], ['url', 'its link']]) ??
      rowsProblem(f.related, RELATED_COLUMNS, 'Related product', [['title', 'a title'], ['url', 'its link']]) ??
      rowsProblem(f.links, LINK_COLUMNS, 'Link', [['label', 'a label'], ['url', 'its address']])
    if (problem) return setError(problem)
    const relatedRating = f.related.find((r) => r.rating?.trim() && Number(r.rating) > 5)
    if (relatedRating) return setError(`Related product ${f.related.indexOf(relatedRating) + 1}: the rating is out of 5.`)
    const now = fieldsOf({ ...f, images: picture.trim() && isWeb(picture.trim()) ? [...new Set([...f.images, picture.trim()])] : f.images })
    let ops: Op[]
    if (form.mode === 'new') {
      ops = [{ op: 'add_product', product: Object.fromEntries(Object.entries(now).filter(([, v]) => v !== '' && !(Array.isArray(v) && !v.length))) }]
    } else {
      const before = fieldsOf(draftOf(product!))
      const fields = Object.fromEntries(Object.entries(now).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(before[k])))
      ops = Object.keys(fields).length ? [{ op: 'change_product', id: product!.id, fields }] : []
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
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] gap-5 overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{form.mode === 'new' ? 'Add a product' : `Edit “${product!.title}”`}</DialogTitle>
        </DialogHeader>
        <form noValidate className="grid gap-4" onSubmit={(e) => (e.preventDefault(), void save())}>
          <Field label="Its page" htmlFor="pr-url" hint={form.mode === 'new' ? 'From any store. What you leave empty — the title, the picture, the store, the price — is filled from the page when it offers them.' : undefined}>
            <Input id="pr-url" autoFocus={form.mode === 'new'} value={f.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://…" />
          </Field>
          <Field label="Title" htmlFor="pr-title">
            <Input id="pr-title" autoFocus={form.mode === 'edit'} value={f.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} placeholder={form.mode === 'new' ? 'From its page' : ''} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Brand" htmlFor="pr-brand">
              <Input id="pr-brand" value={f.brand} maxLength={80} onChange={(e) => set({ brand: e.target.value })} />
            </Field>
            <Field label="Store" htmlFor="pr-store">
              <Input id="pr-store" value={f.store} maxLength={60} onChange={(e) => set({ store: e.target.value })} placeholder={form.mode === 'new' ? 'From its page' : ''} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Price" htmlFor="pr-price">
              <Input id="pr-price" inputMode="decimal" value={f.price} onChange={(e) => set({ price: e.target.value })} />
            </Field>
            <Field label="List price" htmlFor="pr-list">
              <Input id="pr-list" inputMode="decimal" value={f.list_price} onChange={(e) => set({ list_price: e.target.value })} placeholder="Before a discount" />
            </Field>
            <Field label="Currency" htmlFor="pr-currency">
              <Input id="pr-currency" value={f.currency} maxLength={3} onChange={(e) => set({ currency: e.target.value.toUpperCase() })} />
            </Field>
            <Field label="Quantity" htmlFor="pr-qty">
              <Input id="pr-qty" inputMode="numeric" value={f.quantity} onChange={(e) => set({ quantity: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Status" htmlFor="pr-status">
              <Input id="pr-status" list="pr-statuses" value={f.status} maxLength={30} onChange={(e) => set({ status: e.target.value })} placeholder="Delivered" />
              <datalist id="pr-statuses">{statuses.map((s) => <option key={s} value={s} />)}</datalist>
            </Field>
            <Field label="Category" htmlFor="pr-category">
              <Input id="pr-category" list="pr-categories" value={f.category} maxLength={60} onChange={(e) => set({ category: e.target.value })} />
              <datalist id="pr-categories">{categories.map((s) => <option key={s} value={s} />)}</datalist>
            </Field>
            <Field label="Date" htmlFor="pr-date">
              <Input id="pr-date" type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} />
            </Field>
            <Field label="Order number" htmlFor="pr-order">
              <Input id="pr-order" value={f.order_id} maxLength={80} onChange={(e) => set({ order_id: e.target.value })} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Rating" htmlFor="pr-rating">
              <Input id="pr-rating" inputMode="decimal" value={f.rating} onChange={(e) => set({ rating: e.target.value })} placeholder="Out of 5" />
            </Field>
            <Field label="Ratings" htmlFor="pr-rating-count">
              <Input id="pr-rating-count" inputMode="numeric" value={f.rating_count} onChange={(e) => set({ rating_count: e.target.value })} placeholder="How many" />
            </Field>
          </div>
          <Field label="Pictures" hint="The first is the main one, on its card.">
            {f.images.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {f.images.map((src, i) => (
                  <div key={src} className={cn('group relative grid size-16 place-items-center overflow-hidden rounded-lg border bg-white p-1', i === 0 && 'ring-2 ring-foreground/70')}>
                    <img src={src} alt="" referrerPolicy="no-referrer" className="max-h-full max-w-full object-contain" />
                    <button
                      type="button"
                      aria-label="Remove this picture"
                      onClick={() => set({ images: f.images.filter((x) => x !== src) })}
                      className="absolute top-0.5 right-0.5 grid size-5 place-items-center rounded-full bg-background/90 text-muted-foreground opacity-0 shadow-sm group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100"
                    >
                      <X className="size-3" />
                    </button>
                    {i > 0 && (
                      <button type="button" onClick={() => set({ images: [src, ...f.images.filter((x) => x !== src)] })} className="absolute inset-x-0 bottom-0 bg-background/90 text-[10px] font-medium opacity-0 group-hover:opacity-100 focus-visible:opacity-100">
                        Make main
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-2">
              <Input value={picture} onChange={(e) => setPicture(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addPicture())} placeholder="https://… an image from its page" />
              <Button type="button" variant="outline" onClick={addPicture} disabled={!picture.trim()}>
                Add picture
              </Button>
              <label className={cn('inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-sm hover:bg-muted', uploading && 'pointer-events-none opacity-60')}>
                <ImagePlus className="size-4" /> {uploading ? 'Uploading…' : 'Upload'}
                <input type="file" accept="image/*" multiple hidden onChange={(e) => (void upload(e.target.files), (e.target.value = ''))} />
              </label>
            </div>
          </Field>
          <Field label="Summary" htmlFor="pr-summary">
            <Textarea id="pr-summary" rows={2} value={f.summary} maxLength={2000} onChange={(e) => set({ summary: e.target.value })} placeholder="What it is" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="About this item" htmlFor="pr-features" hint="One point per line">
              <Textarea id="pr-features" rows={4} value={f.features} onChange={(e) => set({ features: e.target.value })} />
            </Field>
            <Field label="Details" htmlFor="pr-specs" hint="One per line: Label: value">
              <Textarea id="pr-specs" rows={4} value={f.specs} onChange={(e) => set({ specs: e.target.value })} placeholder={'Colour: Graphite\nWeight: 410 g'} />
            </Field>
          </div>
          <Rows label="Reviews" hint="Reviews of it elsewhere: magazines, testers, videos." add="Add a review" rows={f.reviews} columns={REVIEW_COLUMNS} onChange={(reviews) => set({ reviews })} />
          <Rows label="Related products" hint="Accessories, alternatives, the model up or down." add="Add a related product" rows={f.related} columns={RELATED_COLUMNS} onChange={(related) => set({ related })} />
          <Rows label="Links" hint="The manual, the warranty, the return policy, support." add="Add a link" rows={f.links} columns={LINK_COLUMNS} onChange={(links) => set({ links })} />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter className="items-center sm:justify-between">
            {product ? (
              <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => onDelete(product.id)}>
                <Trash2 /> Delete
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving || uploading}>
                {saving ? (form.mode === 'new' && !f.title.trim() ? 'Reading its page…' : 'Saving…') : form.mode === 'new' ? 'Add' : 'Save'}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
