import { type ReactNode, useState } from 'react'
import { Copy, Download } from 'lucide-react'
import { SOCIAL } from '@/components/brand/brand'
import { BrandPagePreview } from '@/components/brand/BrandPreview'
import { buttonVariants } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import type { BrandHeader, BrandView } from '@/lib/api'
import { cn } from '@/lib/utils'

/**
 * Each Google Fonts family's part of a stylesheet address, as Folio's server builds it
 * (design/fonts.ts, fontHref); a page loads its heading and body families in one stylesheet.
 */
const FAMILY: Record<string, string> = {
  Fraunces: 'family=Fraunces:ital,wght@0,100..900;1,100..900',
  'Space Grotesk': 'family=Space+Grotesk:wght@300..700',
  'Playfair Display': 'family=Playfair+Display:ital,wght@0,400..900;1,400..900',
  Inter: 'family=Inter:ital,wght@0,100..900;1,100..900',
  'Source Sans 3': 'family=Source+Sans+3:ital,wght@0,200..900;1,200..900',
}
const HEADINGS = ['Fraunces', 'Space Grotesk', 'Playfair Display', 'Inter']
const fontHref = (heading: string, body: string) => `https://fonts.googleapis.com/css2?${[...new Set([heading, body])].map((f) => FAMILY[f]).join('&')}&display=swap`

const plain = { logo: null, logo_dark: null, icon: null, cover_image: null, share_image: null, links: [{ label: 'Privacy', url: '#' }], updated_at: 0 }

/** Three made-up companies' brands, as Settings › Brands keeps them. */
const BRANDS: BrandView[] = [
  {
    ...plain,
    id: 'northwind',
    name: 'Northwind',
    website: 'https://northwind.example',
    tagline: 'Reports your team can act on',
    color: '#3764e0',
    accent: '#e08a2c',
    theme: 'light',
    palette: {
      light: { page: '#f3f6fd', surface: '#ffffff', text: '#141a2e', muted: '#5d6680', border: '#dfe6fb' },
      dark: { page: '#0b1020', surface: '#121a30', text: '#eef1fa', muted: '#9aa5c4', border: '#243052' },
    },
    heading_font: 'Fraunces',
    body_font: 'Inter',
    font_href: fontHref('Fraunces', 'Inter'),
    header: { style: 'brand', logo_size: 'md', show_title: true, nav: [{ label: 'Product', url: '#' }, { label: 'Pricing', url: '#' }], cta: { label: 'Book a demo', url: '#' } },
    cover: { show: true, style: 'color' },
    footer: '© 2026 Northwind Inc. · San Francisco',
    email: 'hello@northwind.example',
    social: [{ network: 'linkedin', url: '#' }, { network: 'x', url: '#' }, { network: 'github', url: '#' }],
  },
  {
    ...plain,
    id: 'lumen',
    name: 'Lumen',
    website: 'https://lumen.example',
    tagline: 'Product analytics for small teams',
    color: '#7c6cff',
    accent: '#2dd4bf',
    theme: 'dark',
    palette: {
      light: { page: '#f6f6fb', surface: '#ffffff', text: '#16162a', muted: '#6b6b85', border: '#e4e4f0' },
      dark: { page: '#0b0b14', surface: '#13131f', text: '#ececf6', muted: '#9a9ab8', border: '#26263b' },
    },
    heading_font: 'Space Grotesk',
    body_font: 'Inter',
    font_href: fontHref('Space Grotesk', 'Inter'),
    header: { style: 'plain', logo_size: 'md', show_title: true, nav: [{ label: 'Docs', url: '#' }, { label: 'Changelog', url: '#' }], cta: { label: 'Start free', url: '#' } },
    cover: { show: false, style: 'color' },
    footer: '© 2026 Lumen Labs',
    email: 'team@lumen.example',
    social: [{ network: 'x', url: '#' }, { network: 'youtube', url: '#' }, { network: 'github', url: '#' }],
  },
  {
    ...plain,
    id: 'harbor',
    name: 'Harbor',
    website: 'https://harbor.example',
    tagline: 'Booking software for boutique hotels',
    color: '#b4441c',
    accent: '#0e7490',
    theme: 'light',
    palette: {
      light: { page: '#f7f2ec', surface: '#ffffff', text: '#2a211c', muted: '#7a6a60', border: '#eadfd4' },
      dark: { page: '#15100d', surface: '#1e1713', text: '#f3ece6', muted: '#b3a397', border: '#33281f' },
    },
    heading_font: 'Playfair Display',
    body_font: 'Source Sans 3',
    font_href: fontHref('Playfair Display', 'Source Sans 3'),
    header: { style: 'dark', logo_size: 'lg', show_title: false, nav: [{ label: 'Projects', url: '#' }, { label: 'Studio', url: '#' }], cta: { label: 'Contact', url: '#' } },
    cover: { show: true, style: 'color' },
    footer: 'Harbor · Rua das Flores 12, Lisbon',
    email: 'studio@harbor.example',
    social: [{ network: 'instagram', url: '#' }, { network: 'behance', url: '#' }, { network: 'linkedin', url: '#' }],
  },
]
const MAIN = ['#3764e0', '#7c6cff', '#b4441c', '#0f5c4c', '#18181b']
const ACCENT = ['#e08a2c', '#2dd4bf', '#0e7490', '#e11d48', '#eab308']

/** What the panel changes on top of the brand picked. */
type Look = { color: string; accent: string; dark: boolean; heading: string; header: BrandHeader['style']; cover: boolean; download: boolean; copy: boolean }
const lookOf = (b: BrandView): Look => ({ color: b.color, accent: b.accent, dark: b.theme === 'dark', heading: b.heading_font, header: b.header.style, cover: b.cover.show, download: true, copy: true })

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="border-t px-4 py-3">
      <div className="mb-1.5 font-mono text-[10.5px] tracking-widest text-muted-foreground uppercase">{title}</div>
      <div className="space-y-1.5">{children}</div>
    </div>
  )
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex h-8 items-center justify-between gap-3">
      <span className="text-[13px]">{label}</span>
      {children}
    </div>
  )
}

function Swatches({ label, colors, value, onPick }: { label: string; colors: string[]; value: string; onPick: (c: string) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1.5">
      {colors.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={c === value}
          aria-label={c}
          onClick={() => onPick(c)}
          className={cn('size-6 rounded-full ring-offset-2 ring-offset-background transition-shadow', c === value ? 'ring-2 ring-foreground' : 'ring-1 ring-black/10 hover:ring-foreground/40')}
          style={{ background: c }}
        />
      ))}
    </div>
  )
}

function Segments<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: Array<[T, string]>; onPick: (v: T) => void }) {
  return (
    <ToggleGroup aria-label={label} value={[value]} onValueChange={(v) => v[0] && onPick(v[0] as T)} variant="outline" size="sm">
      {options.map(([v, text]) => (
        <ToggleGroupItem key={v} value={v} className="px-2.5 text-[12px]">{text}</ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

/**
 * A brand's settings beside the page they make: pick a brand, change its colours, page, heading
 * font, header, cover and what its shared page offers, and the published page (the same frame Folio
 * draws around a published item) changes with them.
 */
export function BrandShowcase() {
  const [at, setAt] = useState(0)
  const [look, setLook] = useState<Look>(() => lookOf(BRANDS[0]))
  const set = <K extends keyof Look>(k: K, v: Look[K]) => setLook((l) => ({ ...l, [k]: v }))
  const base = BRANDS[at]
  const brand: BrandView = {
    ...base,
    color: look.color,
    accent: look.accent,
    theme: look.dark ? 'dark' : 'light',
    heading_font: look.heading,
    font_href: fontHref(look.heading, base.body_font),
    header: { ...base.header, style: look.header },
    cover: { ...base.cover, show: look.cover },
  }
  const actions = (
    <>
      {look.download && (
        <span className={buttonVariants({ size: 'sm', variant: 'outline' })}>
          <Download /> Download
        </span>
      )}
      {look.copy && (
        <span className={buttonVariants({ size: 'sm' })}>
          <Copy /> Make a copy
        </span>
      )}
    </>
  )
  return (
    <div className="grid items-center gap-6 lg:grid-cols-[19rem_minmax(0,1fr)] lg:gap-8">
      <div className="overflow-hidden rounded-xl border bg-background shadow-[0_1px_2px_rgb(0_0_0/0.05),0_24px_48px_-20px_rgb(0_0_0/0.22)]">
        <div className="px-4 pt-3.5 pb-3">
          <div className="text-[13px] font-medium">Brand</div>
          <div role="tablist" aria-label="Example brands" className="mt-2 flex gap-1.5">
            {BRANDS.map((b, i) => (
              <button
                key={b.id}
                type="button"
                role="tab"
                aria-selected={i === at}
                onClick={() => {
                  setAt(i)
                  setLook(lookOf(b))
                }}
                className={cn(
                  'flex h-8 flex-auto items-center justify-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium whitespace-nowrap transition-colors',
                  i === at ? 'border-foreground bg-foreground text-background' : 'text-foreground/75 hover:bg-muted/60 hover:text-foreground',
                )}
              >
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: b.color }} />
                {b.name}
              </button>
            ))}
          </div>
        </div>
        <Group title="Colours">
          <Row label="Main colour">
            <Swatches label="Main colour" colors={MAIN} value={look.color} onPick={(c) => set('color', c)} />
          </Row>
          <Row label="Accent">
            <Swatches label="Accent colour" colors={ACCENT} value={look.accent} onPick={(c) => set('accent', c)} />
          </Row>
          <Row label="Page">
            <Segments label="Page" value={look.dark ? 'dark' : 'light'} options={[['light', 'Light'], ['dark', 'Dark']]} onPick={(v) => set('dark', v === 'dark')} />
          </Row>
        </Group>
        <Group title="Fonts">
          <Row label="Headings">
            <Select value={look.heading} onValueChange={(v) => set('heading', String(v))}>
              <SelectTrigger size="sm" aria-label="Heading font" className="w-40 justify-between">
                <SelectValue>{(v: string) => <span style={{ fontFamily: `'${v}'` }}>{v}</span>}</SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {HEADINGS.map((f) => (
                  <SelectItem key={f} value={f}>
                    <span style={{ fontFamily: `'${f}'` }}>{f}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
        </Group>
        <Group title="Page">
          <Row label="Header">
            <Segments label="Header" value={look.header} options={[['plain', 'Page'], ['brand', 'Colour'], ['dark', 'Dark']]} onPick={(v) => set('header', v)} />
          </Row>
          <Row label="Cover band">
            <Switch checked={look.cover} onCheckedChange={(v) => set('cover', v)} aria-label="Cover band" />
          </Row>
          <Row label="Footer links">
            <span className="flex items-center gap-2.5 text-muted-foreground">
              {base.social.map((s) => {
                const { icon: Icon, label } = SOCIAL[s.network]
                return <Icon key={s.network} className="size-3.5" aria-label={label} />
              })}
            </span>
          </Row>
        </Group>
        <Group title="Sharing">
          <Row label="Allow download">
            <Switch checked={look.download} onCheckedChange={(v) => set('download', v)} aria-label="Allow download" />
          </Row>
          <Row label="Allow copies">
            <Switch checked={look.copy} onCheckedChange={(v) => set('copy', v)} aria-label="Allow copies" />
          </Row>
        </Group>
      </div>
      <div className="min-w-0">
        <BrandPagePreview
          item="brief"
          view={brand}
          dark={look.dark}
          actions={actions}
          className="rounded-xl border bg-background shadow-[0_1px_2px_rgb(0_0_0/0.05),0_24px_48px_-20px_rgb(0_0_0/0.22)]"
        />
      </div>
    </div>
  )
}
