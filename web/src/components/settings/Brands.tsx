import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ChevronsUpDown, ImagePlus, Palette, Pencil, Plus, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { BrandLogo, brandStyle, SOCIAL, useBrandFonts } from '@/components/brand/brand'
import { BrandPagePreview, ShareCardPreview } from '@/components/brand/BrandPreview'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  api,
  BRAND_IMAGES,
  type Brand,
  type BrandImageKind,
  type BrandLink,
  type BrandView,
  type GoogleFont,
  type PaletteSet,
  SOCIAL_NETWORKS,
  type SocialNetwork,
} from '@/lib/api'
import { cn } from '@/lib/utils'

const THEME_LABEL: Record<BrandView['theme'], string> = { light: 'Light page', dark: 'Dark page', auto: 'Light or dark, as the visitor’s device' }

/** The brands a person keeps, each with its look; a new one or a change opens the editor. */
export function BrandsList({ onEdit }: { onEdit: (b: Brand | null) => void }) {
  const queryClient = useQueryClient()
  const brands = useQuery({ queryKey: ['brands'], queryFn: () => api.get<Brand[]>('/brands') })
  if (brands.isPending) return <div className="h-24 rounded-xl border" />
  if (!brands.data?.length) {
    return (
      <div className="rounded-xl border border-dashed px-6 py-10 text-center">
        <Palette className="mx-auto size-6 text-muted-foreground" />
        <p className="mt-2 text-sm font-medium">No brand yet</p>
        <p className="mx-auto mt-1 max-w-sm text-[13px] text-muted-foreground">Add your company’s logo, colours, fonts, header and footer. Published pages and shared links show them.</p>
        <Button size="sm" className="mt-4" onClick={() => onEdit(null)}>
          <Plus /> New brand
        </Button>
      </div>
    )
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {brands.data.map((b) => (
        <li key={b.id} className="overflow-hidden rounded-xl border">
          <BrandSwatch view={b.view} />
          <div className="flex items-center gap-2 border-t px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-medium">{b.name}</span>
                {b.is_default && <span className="shrink-0 rounded border px-1.5 text-[11px] leading-4 text-muted-foreground">Default</span>}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {[b.heading_font || 'Inter', b.body_font && b.body_font !== b.heading_font ? b.body_font : null].filter(Boolean).join(' · ')} · {THEME_LABEL[b.theme]}
              </div>
            </div>
            <Button size="icon-sm" variant="ghost" className="text-muted-foreground" aria-label={`Edit ${b.name}`} onClick={() => onEdit(b)}>
              <Pencil />
            </Button>
            <Button
              size="icon-sm"
              variant="ghost"
              className="text-muted-foreground hover:text-destructive"
              aria-label={`Delete ${b.name}`}
              onClick={async () => {
                if (!confirm(`Delete the brand “${b.name}”? Spaces that wear it show no brand until you pick another.`)) return
                await api.del(`/brands/${b.id}`).catch((err) => toast.error((err as Error).message))
                queryClient.invalidateQueries({ queryKey: ['brands'] })
              }}
            >
              <Trash2 />
            </Button>
          </div>
        </li>
      ))}
    </ul>
  )
}

/** A small picture of a brand: its logo on its page colour, and its colours. */
export function BrandSwatch({ view, className }: { view: BrandView; className?: string }) {
  useBrandFonts(view.font_href)
  const dark = view.theme === 'dark'
  const set = dark ? view.palette.dark : view.palette.light
  const colors = [...new Set([view.color, view.accent, set.surface, set.page].filter(Boolean))]
  return (
    <div className={cn(dark && 'dark', 'flex h-20 items-center gap-3 bg-(--page) px-4 text-foreground', className)} style={brandStyle(view, dark)}>
      <BrandLogo brand={view} dark={dark} size="sm" />
      <div className="ml-auto flex shrink-0 -space-x-1.5">
        {colors.map((c) => <span key={c} className="size-6 rounded-full ring-2 ring-(--page)" style={{ background: c }} />)}
      </div>
    </div>
  )
}

type Draft = Pick<Brand, 'name' | 'website' | 'tagline' | 'color' | 'accent' | 'theme' | 'palette' | 'heading_font' | 'body_font' | 'header' | 'cover' | 'footer' | 'links' | 'email' | 'social' | 'is_default'>
const NO_COLORS: PaletteSet = { page: '', surface: '', text: '', muted: '', border: '' }
const blank: Draft = {
  name: '', website: '', tagline: '', color: '#4f46e5', accent: '', theme: 'light', palette: { light: NO_COLORS, dark: NO_COLORS }, heading_font: '', body_font: '',
  header: { style: 'plain', logo_size: 'md', show_title: true, nav: [], cta: null }, cover: { show: false, style: 'color' }, footer: '', links: [], email: '', social: [], is_default: false,
}
const fromBrand = (b: Brand): Draft => ({
  name: b.name, website: b.website, tagline: b.tagline, color: b.color, accent: b.accent, theme: b.theme, palette: b.palette, heading_font: b.heading_font, body_font: b.body_font,
  header: b.header, cover: b.cover, footer: b.footer, links: b.links, email: b.email, social: b.social, is_default: b.is_default,
})

const IMAGE_LABEL: Record<BrandImageKind, { title: string; hint: string }> = {
  logo: { title: 'Logo', hint: 'On light backgrounds. A wide PNG or SVG.' },
  logo_dark: { title: 'Logo for dark backgrounds', hint: 'On a dark page or a coloured header. Optional.' },
  icon: { title: 'Icon', hint: 'Square, for the browser tab. Optional.' },
  cover_image: { title: 'Cover picture', hint: 'Wide, at least 1600 × 500. Darkened behind the title.' },
  share_image: { title: 'Link preview picture', hint: '1200 × 630. Shown when the link is pasted into Slack, LinkedIn or X.' },
}
const isHex = (c: string) => /^#[0-9a-f]{6}$/i.test(c)

function Field({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

/** A colour: the swatch to pick it and its #rrggbb; an optional one can be left to Folio's. */
function ColorField({ label, value, onChange, optional, fallback }: { label: string; value: string; onChange: (v: string) => void; optional?: boolean; fallback?: string }) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        aria-label={`Pick ${label.toLowerCase()}`}
        value={isHex(value) ? value : (fallback ?? '#ffffff')}
        onChange={(e) => onChange(e.target.value)}
        className={cn('size-8 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5', !value && 'opacity-40')}
      />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-medium">{label}</div>
        <div className="font-mono text-xs text-muted-foreground">{value || 'Default'}</div>
      </div>
      {optional && value && (
        <Button type="button" size="icon-sm" variant="ghost" className="text-muted-foreground" aria-label={`Use the default ${label.toLowerCase()}`} onClick={() => onChange('')}>
          <X />
        </Button>
      )}
    </div>
  )
}

/** Picks a Google Fonts family, searched as you type. */
function FontPicker({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const fonts = useQuery({ queryKey: ['fonts', q], queryFn: () => api.get<GoogleFont[]>(`/fonts?q=${encodeURIComponent(q)}`), enabled: open, placeholderData: (p) => p })
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button type="button" variant="outline" className="w-full justify-between font-normal" />}>
        <span className={cn('truncate', !value && 'text-muted-foreground')}>{value || placeholder}</span>
        <ChevronsUpDown className="opacity-50" />
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Search Google Fonts…" value={q} onValueChange={setQ} />
          <CommandList>
            <CommandEmpty>{fonts.isFetching ? 'Searching…' : 'No family by that name.'}</CommandEmpty>
            <CommandGroup>
              {value && (
                <CommandItem value="__none" onSelect={() => { onChange(''); setOpen(false) }}>
                  <X className="opacity-60" /> Use the default font (Inter)
                </CommandItem>
              )}
              {(fonts.data ?? []).map((f) => (
                <CommandItem key={f.family} value={f.family} onSelect={() => { onChange(f.family); setOpen(false) }}>
                  <span className="min-w-0 flex-1 truncate">{f.family}</span>
                  <span className="text-xs text-muted-foreground">{f.category}</span>
                  {value === f.family && <Check />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/** One of the brand's pictures: shown, replaced or removed (saved with the brand). */
function ImageField({ kind, shown, onPick, onRemove }: { kind: BrandImageKind; shown: string | null; onPick: (f: File) => void; onRemove: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  // A wide picture (cover, link preview) shows under its name, at its own shape.
  const wide = kind === 'cover_image' || kind === 'share_image'
  return (
    <div className={cn('flex gap-3', wide ? 'flex-wrap items-start' : 'items-center')}>
      {!wide && (
        <div className={cn('grid h-12 w-24 shrink-0 place-items-center overflow-hidden rounded-md border', kind === 'logo_dark' ? 'bg-neutral-900' : 'bg-muted/40')}>
          {shown ? <img src={shown} alt="" className="max-h-9 max-w-20 object-contain" /> : <ImagePlus className={cn('size-4', kind === 'logo_dark' ? 'text-neutral-500' : 'text-muted-foreground')} />}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium">{IMAGE_LABEL[kind].title}</div>
        <div className="text-xs text-muted-foreground">{IMAGE_LABEL[kind].hint}</div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp,image/avif,image/svg+xml"
        className="hidden"
        aria-label={`Upload ${IMAGE_LABEL[kind].title.toLowerCase()}`}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onPick(f)
          e.target.value = ''
        }}
      />
      <Button type="button" size="sm" variant="outline" onClick={() => input.current?.click()}>{shown ? 'Replace' : 'Upload'}</Button>
      {shown && (
        <Button type="button" size="icon-sm" variant="ghost" className="text-muted-foreground" aria-label={`Remove ${IMAGE_LABEL[kind].title.toLowerCase()}`} onClick={onRemove}>
          <X />
        </Button>
      )}
      {wide && shown && <img src={shown} alt="" className={cn('w-full rounded-md border object-cover', kind === 'share_image' ? 'aspect-[1200/630]' : 'aspect-[16/5]')} />}
    </div>
  )
}

/** A list of links (label and address), up to `max`. */
function LinkRows({ links, onChange, max, add, labelHint, urlHint }: { links: BrandLink[]; onChange: (l: BrandLink[]) => void; max: number; add: string; labelHint: string; urlHint: string }) {
  return (
    <div className="space-y-2">
      {links.map((l, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input aria-label="Link label" value={l.label} placeholder={labelHint} className="w-36 shrink-0" maxLength={40} onChange={(e) => onChange(links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
          <Input aria-label="Link address" value={l.url} placeholder={urlHint} onChange={(e) => onChange(links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
          <Button type="button" size="icon-sm" variant="ghost" className="text-muted-foreground" aria-label="Remove link" onClick={() => onChange(links.filter((_, j) => j !== i))}>
            <X />
          </Button>
        </div>
      ))}
      {links.length < max && (
        <Button type="button" size="sm" variant="ghost" className="text-muted-foreground" onClick={() => onChange([...links, { label: '', url: '' }])}>
          <Plus /> {add}
        </Button>
      )}
    </div>
  )
}

const SECTIONS = ['Identity', 'Colours', 'Fonts', 'Header', 'Cover', 'Footer', 'Sharing'] as const
const COLOR_PARTS: Array<{ key: keyof PaletteSet; label: string }> = [
  { key: 'page', label: 'Page background' },
  { key: 'surface', label: 'Surfaces (header, cards)' },
  { key: 'text', label: 'Text' },
  { key: 'muted', label: 'Secondary text' },
  { key: 'border', label: 'Lines' },
]
const FOLIO_COLORS: Record<'light' | 'dark', PaletteSet> = {
  light: { page: '#f7f7f7', surface: '#ffffff', text: '#0a0a0a', muted: '#737373', border: '#e5e5e5' },
  dark: { page: '#1c1c1c', surface: '#0a0a0a', text: '#fafafa', muted: '#a1a1a1', border: '#2e2e2e' },
}

/** A brand's editor: its sections on the left, the published page as it will look on the right. */
export function BrandEditor({ brand, open, onOpenChange }: { brand: Brand | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<Draft>(blank)
  const [section, setSection] = useState<(typeof SECTIONS)[number]>('Identity')
  const [previewDark, setPreviewDark] = useState(false)
  // A picture picked (File), removed (null) or untouched (undefined) since the editor opened.
  const [pending, setPending] = useState<Partial<Record<BrandImageKind, File | null>>>({})
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (!open) return
    setPending({})
    setSection('Identity')
    setDraft(brand ? fromBrand(brand) : blank)
    setPreviewDark(brand?.theme === 'dark')
  }, [open, brand])
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }))
  const setColor = (mode: 'light' | 'dark', key: keyof PaletteSet, v: string) => setDraft((d) => ({ ...d, palette: { ...d.palette, [mode]: { ...d.palette[mode], [key]: v } } }))
  const [urls, setUrls] = useState<Record<BrandImageKind, string | null>>({ logo: null, logo_dark: null, icon: null, cover_image: null, share_image: null })
  useEffect(() => {
    const made: string[] = []
    const out = {} as Record<BrandImageKind, string | null>
    for (const k of BRAND_IMAGES) {
      const p = pending[k]
      if (p) {
        out[k] = URL.createObjectURL(p)
        made.push(out[k]!)
      } else out[k] = p === null ? null : (brand?.view[k] ?? null)
    }
    setUrls(out)
    return () => made.forEach((u) => URL.revokeObjectURL(u))
  }, [pending, brand])

  const families = [draft.heading_font, draft.body_font].filter(Boolean).join(',')
  const fontHref = useQuery({ queryKey: ['font-href', families], queryFn: () => api.get<{ href: string | null }>(`/fonts/href?families=${encodeURIComponent(families)}`), enabled: !!families }).data?.href ?? null
  const view: BrandView = { ...draft, ...urls, id: brand?.id ?? 'new', name: draft.name || 'Your company', color: isHex(draft.color) ? draft.color : '#111827', font_href: families ? fontHref : null, updated_at: 0 }
  const shownDark = draft.theme === 'auto' ? previewDark : draft.theme === 'dark'

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const clean = (l: BrandLink[]) => l.filter((x) => x.label.trim() || x.url.trim())
      const cta = draft.header.cta && (draft.header.cta.label.trim() || draft.header.cta.url.trim()) ? draft.header.cta : null
      const fields = { ...draft, links: clean(draft.links), header: { ...draft.header, nav: clean(draft.header.nav), cta }, social: draft.social.filter((s) => s.url.trim()) }
      const saved = brand ? await api.patch<Brand>(`/brands/${brand.id}`, fields) : await api.post<Brand>('/brands', fields)
      for (const k of BRAND_IMAGES) {
        const p = pending[k]
        if (p === undefined) continue
        if (p === null) await api.del(`/brands/${saved.id}/images/${k}`)
        else {
          const form = new FormData()
          form.append('file', p)
          await api.put(`/brands/${saved.id}/images/${k}`, form)
        }
      }
      await queryClient.invalidateQueries({ queryKey: ['brands'] })
      onOpenChange(false)
      toast.success(brand ? 'Brand saved' : 'Brand created')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const image = (k: BrandImageKind) => (
    <ImageField key={k} kind={k} shown={urls[k]} onPick={(f) => setPending((p) => ({ ...p, [k]: f }))} onRemove={() => setPending((p) => ({ ...p, [k]: brand?.view[k] ? null : undefined }))} />
  )
  const unused = SOCIAL_NETWORKS.filter((n) => !draft.social.some((s) => s.network === n))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-7xl">
        <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
          <div className="shrink-0 border-b px-6 pt-5 pr-12 pb-4">
            <DialogTitle>{brand ? `Edit “${brand.name}”` : 'New brand'}</DialogTitle>
            <DialogDescription className="mt-1">How your published pages and shared links look to the people who open them.</DialogDescription>
          </div>
          <div className="grid min-h-0 flex-1 md:grid-cols-[minmax(0,36rem)_minmax(0,1fr)]">
            <Tabs value={section} onValueChange={(v) => setSection(v as (typeof SECTIONS)[number])} orientation="vertical" className="min-h-0 flex-row gap-0 border-r">
              <TabsList variant="line" className="w-28 shrink-0 items-stretch gap-0.5 border-r px-2 py-3">
                {SECTIONS.map((s) => (
                  <TabsTrigger key={s} value={s} className="h-8 px-2.5 text-[13px]">{s}</TabsTrigger>
                ))}
              </TabsList>
              <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-5 py-4">
                <TabsContent value="Identity" className="space-y-4">
                  <Field label="Company name" htmlFor="brand-name">
                    <Input id="brand-name" value={draft.name} onChange={(e) => set('name', e.target.value)} placeholder="Northwind" required autoFocus={!brand} />
                  </Field>
                  <Field label="Website" htmlFor="brand-website" hint="The logo links here.">
                    <Input id="brand-website" value={draft.website} onChange={(e) => set('website', e.target.value)} placeholder="northwind.com" />
                  </Field>
                  <Field label="Tagline" htmlFor="brand-tagline" hint="Under the title on the cover, and in link previews.">
                    <Input id="brand-tagline" value={draft.tagline} onChange={(e) => set('tagline', e.target.value)} placeholder="Reports your team can act on" maxLength={160} />
                  </Field>
                  <div className="space-y-3 rounded-lg border p-3">{(['logo', 'logo_dark', 'icon'] as const).map(image)}</div>
                  <label className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
                    <span>
                      <span className="block text-[13px] font-medium">Default for new spaces</span>
                      <span className="block text-xs text-muted-foreground">Spaces you make from now on wear this brand.</span>
                    </span>
                    <Switch checked={draft.is_default} onCheckedChange={(v) => set('is_default', v)} disabled={brand?.is_default} />
                  </label>
                </TabsContent>

                <TabsContent value="Colours" className="space-y-5">
                  <div className="space-y-3">
                    <ColorField label="Main colour" value={draft.color} onChange={(v) => set('color', v)} fallback="#4f46e5" />
                    <p className="-mt-1 pl-10 text-xs text-muted-foreground">Buttons, links, the cover, a comparison’s pick, map pins, timeline bars, the first chart colour.</p>
                    <ColorField label="Accent colour" value={draft.accent} onChange={(v) => set('accent', v)} optional fallback={draft.color} />
                    <p className="-mt-1 pl-10 text-xs text-muted-foreground">The second chart colour, milestones and the line under link previews. Optional.</p>
                  </div>
                  <Field label="Page" hint={draft.theme === 'auto' ? 'Light or dark, as each visitor’s device is set.' : undefined}>
                    <ToggleGroup value={[draft.theme]} onValueChange={(v) => v[0] && set('theme', v[0] as Draft['theme'])} variant="outline" className="w-full">
                      <ToggleGroupItem value="light" className="flex-1">Light</ToggleGroupItem>
                      <ToggleGroupItem value="dark" className="flex-1">Dark</ToggleGroupItem>
                      <ToggleGroupItem value="auto" className="flex-1">Auto</ToggleGroupItem>
                    </ToggleGroup>
                  </Field>
                  {(['light', 'dark'] as const).map((mode) => (
                    <div key={mode} className={cn('space-y-2.5 rounded-lg border p-3', draft.theme !== 'auto' && draft.theme !== mode && 'opacity-60')}>
                      <div className="text-[13px] font-medium">{mode === 'light' ? 'Light page colours' : 'Dark page colours'}</div>
                      {COLOR_PARTS.map((p) => (
                        <ColorField key={p.key} label={p.label} value={draft.palette[mode][p.key]} onChange={(v) => setColor(mode, p.key, v)} optional fallback={FOLIO_COLORS[mode][p.key]} />
                      ))}
                    </div>
                  ))}
                </TabsContent>

                <TabsContent value="Fonts" className="space-y-4">
                  <Field label="Heading font" hint="Titles, the cover and headings.">
                    <FontPicker value={draft.heading_font} onChange={(v) => set('heading_font', v)} placeholder="Inter (default)" />
                  </Field>
                  <Field label="Body font" hint="Everything else on the page.">
                    <FontPicker value={draft.body_font} onChange={(v) => set('body_font', v)} placeholder="Inter (default)" />
                  </Field>
                </TabsContent>

                <TabsContent value="Header" className="space-y-4">
                  <Field label="Header colour">
                    <ToggleGroup value={[draft.header.style]} onValueChange={(v) => v[0] && set('header', { ...draft.header, style: v[0] as Draft['header']['style'] })} variant="outline" className="w-full">
                      <ToggleGroupItem value="plain" className="flex-1">Page</ToggleGroupItem>
                      <ToggleGroupItem value="brand" className="flex-1">Main colour</ToggleGroupItem>
                      <ToggleGroupItem value="dark" className="flex-1">Dark</ToggleGroupItem>
                    </ToggleGroup>
                  </Field>
                  <Field label="Logo size">
                    <ToggleGroup value={[draft.header.logo_size]} onValueChange={(v) => v[0] && set('header', { ...draft.header, logo_size: v[0] as Draft['header']['logo_size'] })} variant="outline" className="w-full">
                      <ToggleGroupItem value="sm" className="flex-1">Small</ToggleGroupItem>
                      <ToggleGroupItem value="md" className="flex-1">Medium</ToggleGroupItem>
                      <ToggleGroupItem value="lg" className="flex-1">Large</ToggleGroupItem>
                    </ToggleGroup>
                  </Field>
                  <label className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
                    <span>
                      <span className="block text-[13px] font-medium">Show the item’s title</span>
                      <span className="block text-xs text-muted-foreground">Beside the logo. With a cover, the title is on the cover instead.</span>
                    </span>
                    <Switch checked={draft.header.show_title} onCheckedChange={(v) => set('header', { ...draft.header, show_title: v })} />
                  </label>
                  <Field label="Links" hint="Up to four, beside the logo on wide screens.">
                    <LinkRows links={draft.header.nav} onChange={(nav) => set('header', { ...draft.header, nav })} max={4} add="Add a link" labelHint="Pricing" urlHint="northwind.com/pricing" />
                  </Field>
                  <Field label="Call to action" hint="A button at the right of the header. Leave empty for none.">
                    <div className="flex items-center gap-2">
                      <Input aria-label="Button label" value={draft.header.cta?.label ?? ''} placeholder="Book a demo" className="w-36 shrink-0" maxLength={40} onChange={(e) => set('header', { ...draft.header, cta: { label: e.target.value, url: draft.header.cta?.url ?? '' } })} />
                      <Input aria-label="Button link" value={draft.header.cta?.url ?? ''} placeholder="northwind.com/demo" onChange={(e) => set('header', { ...draft.header, cta: { label: draft.header.cta?.label ?? '', url: e.target.value } })} />
                    </div>
                  </Field>
                </TabsContent>

                <TabsContent value="Cover" className="space-y-4">
                  <label className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2.5">
                    <span>
                      <span className="block text-[13px] font-medium">Show a cover</span>
                      <span className="block text-xs text-muted-foreground">A band over the item with its title and your tagline.</span>
                    </span>
                    <Switch checked={draft.cover.show} onCheckedChange={(v) => set('cover', { ...draft.cover, show: v })} />
                  </label>
                  {draft.cover.show && (
                    <>
                      <Field label="Background">
                        <ToggleGroup value={[draft.cover.style]} onValueChange={(v) => v[0] && set('cover', { ...draft.cover, style: v[0] as Draft['cover']['style'] })} variant="outline" className="w-full">
                          <ToggleGroupItem value="color" className="flex-1">Main colour</ToggleGroupItem>
                          <ToggleGroupItem value="image" className="flex-1">Picture</ToggleGroupItem>
                        </ToggleGroup>
                      </Field>
                      {draft.cover.style === 'image' && <div className="rounded-lg border p-3">{image('cover_image')}</div>}
                    </>
                  )}
                </TabsContent>

                <TabsContent value="Footer" className="space-y-4">
                  <Field label="Footer line" htmlFor="brand-footer">
                    <Input id="brand-footer" value={draft.footer} onChange={(e) => set('footer', e.target.value)} placeholder="© 2026 Northwind Inc. · San Francisco" maxLength={300} />
                  </Field>
                  <Field label="Links">
                    <LinkRows links={draft.links} onChange={(links) => set('links', links)} max={6} add="Add a link" labelHint="Privacy" urlHint="northwind.com/privacy" />
                  </Field>
                  <Field label="Contact address" htmlFor="brand-email">
                    <Input id="brand-email" type="email" value={draft.email} onChange={(e) => set('email', e.target.value)} placeholder="hello@northwind.com" />
                  </Field>
                  <Field label="Social links">
                    <div className="space-y-2">
                      {draft.social.map((s, i) => {
                        const { icon: Icon } = SOCIAL[s.network]
                        return (
                          <div key={s.network} className="flex items-center gap-2">
                            <Select value={s.network} onValueChange={(v) => set('social', draft.social.map((x, j) => (j === i ? { ...x, network: v as SocialNetwork } : x)))}>
                              <SelectTrigger size="sm" aria-label="Network" className="w-36 shrink-0">
                                <SelectValue>{(v: SocialNetwork) => (<span className="flex items-center gap-2"><Icon className="size-3.5" /> {SOCIAL[v].label}</span>)}</SelectValue>
                              </SelectTrigger>
                              <SelectContent alignItemWithTrigger={false}>
                                {[s.network, ...unused].map((n) => {
                                  const { icon: I, label } = SOCIAL[n]
                                  return <SelectItem key={n} value={n}><I className="size-3.5" /> {label}</SelectItem>
                                })}
                              </SelectContent>
                            </Select>
                            <Input aria-label={`${SOCIAL[s.network].label} address`} value={s.url} placeholder={`${SOCIAL[s.network].label} page`} onChange={(e) => set('social', draft.social.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
                            <Button type="button" size="icon-sm" variant="ghost" className="text-muted-foreground" aria-label="Remove social link" onClick={() => set('social', draft.social.filter((_, j) => j !== i))}>
                              <X />
                            </Button>
                          </div>
                        )
                      })}
                      {unused.length > 0 && (
                        <Button type="button" size="sm" variant="ghost" className="text-muted-foreground" onClick={() => set('social', [...draft.social, { network: unused[0], url: '' }])}>
                          <Plus /> Add a social link
                        </Button>
                      )}
                    </div>
                  </Field>
                </TabsContent>

                <TabsContent value="Sharing" className="space-y-4">
                  <p className="text-[13px] text-muted-foreground">
                    When someone pastes a published page’s link into Slack, LinkedIn, X or a message, the preview shows its title, your tagline and this picture. The browser tab shows the item’s title, your name and your icon.
                  </p>
                  <div className="rounded-lg border p-3">{image('share_image')}</div>
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-muted-foreground">{urls.share_image ? 'Your picture' : 'Without a picture, Artifacts makes one like this for each page'}</div>
                    <ShareCardPreview view={view} />
                  </div>
                </TabsContent>
              </div>
            </Tabs>
            <div className="hidden min-h-0 min-w-0 flex-col overflow-y-auto bg-muted/40 p-5 md:flex">
              <div className="mb-2.5 flex items-center gap-2">
                <span className="text-xs font-medium text-muted-foreground">Preview of a published page</span>
                {draft.theme === 'auto' && (
                  <ToggleGroup value={[previewDark ? 'dark' : 'light']} onValueChange={(v) => v[0] && setPreviewDark(v[0] === 'dark')} variant="outline" size="sm" className="ml-auto">
                    <ToggleGroupItem value="light">Light</ToggleGroupItem>
                    <ToggleGroupItem value="dark">Dark</ToggleGroupItem>
                  </ToggleGroup>
                )}
              </div>
              <BrandPagePreview view={view} dark={shownDark} className="rounded-lg border shadow-sm" />
            </div>
          </div>
          <div className="flex shrink-0 items-center justify-end gap-2 border-t bg-muted/40 px-6 py-3">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving || !draft.name.trim()}>{saving ? 'Saving…' : brand ? 'Save brand' : 'Create brand'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
