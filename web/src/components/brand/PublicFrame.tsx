import { createContext, type CSSProperties, type ReactNode, useMemo } from 'react'
import { Mail } from 'lucide-react'
import { FolioMark } from '@/components/FolioMark'
import { buttonVariants } from '@/components/ui/button'
import type { BrandHeader, BrandView } from '@/lib/api'
import { cn } from '@/lib/utils'
import { BrandLogo, brandStyle, inkOn, SOCIAL, useBrandDark, useBrandFonts } from './brand'

/** True inside a page published with no branding: a view leaves out its own bar of counts and controls. */
export const PlainPage = createContext(false)

/**
 * The brand's fonts on its published page (family names; null when it leaves them to Artifacts):
 * they set the whole page, over the font an item picks for itself, so what draws its own text
 * (a chart, a dashboard's or a report's font) takes them from here.
 */
export const BrandFonts = createContext<{ body: string | null; heading: string | null }>({ body: null, heading: null })

const APP_FONT = "'Inter Variable', ui-sans-serif, system-ui, sans-serif"

const PLAIN: BrandHeader = { style: 'plain', logo_size: 'md', show_title: true, nav: [], cta: null }

/**
 * A coloured header's own tokens: its buttons and links read on its colour (outline buttons
 * transparent with a light line, the call to action in the header's ink).
 */
function onColor(bg: string): CSSProperties {
  const ink = inkOn(bg)
  return {
    background: bg,
    color: ink,
    borderColor: 'transparent',
    '--background': bg,
    '--foreground': ink,
    '--muted-foreground': `color-mix(in oklab, ${ink} 72%, ${bg})`,
    '--border': `color-mix(in oklab, ${ink} 28%, ${bg})`,
    '--input': `color-mix(in oklab, ${ink} 28%, ${bg})`,
    '--accent': `color-mix(in oklab, ${ink} 12%, ${bg})`,
    '--accent-foreground': ink,
    '--primary': ink,
    '--primary-foreground': bg,
  } as CSSProperties
}

/**
 * The item's own type in the brand's fonts: what reads the app's font (`font-sans`, card titles,
 * a form's questions) takes the body font, headings (index.css, `.brand-fonts`) the heading font.
 */
function mainFonts(body: string | null, heading: string): CSSProperties {
  const head = `'${heading}', ${APP_FONT}`
  if (!body) return { '--font-heading': head } as CSSProperties
  const text = `'${body}', ${APP_FONT}`
  return { '--font-sans': text, '--default-font-family': text, '--font-heading': head } as CSSProperties
}

/** The band over the item: its title and the brand's tagline, on the brand's colour or its cover picture. */
function Cover({ brand, title }: { brand: BrandView; title: string }) {
  const image = brand.cover.style === 'image' ? brand.cover_image : null
  return (
    <section className="relative shrink-0 overflow-hidden px-4 py-8 sm:px-8 sm:py-10" style={image ? { color: '#ffffff' } : { background: brand.color, color: inkOn(brand.color) }}>
      {image && (
        <>
          <img src={image} alt="" className="absolute inset-0 size-full object-cover" />
          <div className="absolute inset-0 bg-linear-to-r from-black/70 via-black/45 to-black/20" />
        </>
      )}
      <div className="relative mx-auto max-w-5xl">
        <h1 className="text-2xl leading-tight font-semibold tracking-tight text-balance sm:text-[32px]" style={{ fontFamily: 'var(--brand-heading)' }}>{title}</h1>
        {brand.tagline && <p className="mt-2 max-w-2xl text-sm opacity-85 sm:text-base">{brand.tagline}</p>}
      </div>
    </section>
  )
}

/**
 * A public page around an item, in its brand: the header (logo to the brand's website, the item's
 * title, the brand's links, the page's actions and its call to action), a cover band when the brand
 * has one, the item in the middle on the brand's page colour, and the footer (its line, links,
 * contact address, social links). Without a brand, the space's name stands in for the logo.
 * `dark` forces the light or dark set (the brand editor's preview). `plain` (published with no
 * branding): only the item, filling the window, without the brand, its header, its footer or the
 * page's buttons, with space above and below it.
 */
export function PublicFrame({ brand, fallbackName, title, actions, children, className, dark: force, plain }: {
  brand: BrandView | null
  fallbackName: string
  /** The item's title. */
  title?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
  dark?: boolean
  plain?: boolean
}) {
  useBrandFonts(brand?.font_href)
  const dark = useBrandDark(brand?.theme, force)
  const bodyFont = brand?.body_font || null
  const headingFont = brand?.heading_font || bodyFont
  const fonts = useMemo(() => ({ body: bodyFont, heading: headingFont }), [bodyFont, headingFont])
  if (plain) {
    return (
      <PlainPage.Provider value>
        <div className={cn('flex flex-col bg-background py-6 text-foreground sm:py-8', className)}>
          <main className="min-h-0 flex-1">{children}</main>
        </div>
      </PlainPage.Provider>
    )
  }
  const header = brand?.header ?? PLAIN
  const headerBg = brand && header.style === 'brand' ? brand.color : brand && header.style === 'dark' ? brand.palette.dark.surface || '#111113' : null
  const logo = brand ? (
    <BrandLogo brand={brand} dark={headerBg ? inkOn(headerBg) === '#ffffff' : dark} size={header.logo_size} />
  ) : (
    <span className="truncate text-[15px] font-semibold tracking-tight">{fallbackName}</span>
  )
  return (
    <div className={cn(dark && 'dark', 'flex flex-col bg-(--page) text-foreground', headingFont && 'brand-fonts', className)} style={brandStyle(brand, dark)}>
      <header className="flex h-14 shrink-0 items-center gap-3 bg-background px-4 sm:px-6" style={headerBg ? onColor(headerBg) : undefined}>
        {brand?.website ? (
          <a href={brand.website} target="_blank" rel="noreferrer" className="flex min-w-0 shrink-0 items-center">{logo}</a>
        ) : (
          <div className="flex min-w-0 shrink-0 items-center">{logo}</div>
        )}
        {title && header.show_title && !(brand?.cover.show) && (
          <>
            <span className="hidden h-5 w-px shrink-0 bg-border sm:block" />
            <h1 className="hidden min-w-0 truncate text-sm font-medium text-muted-foreground sm:block" style={{ fontFamily: 'var(--brand-heading)' }}>{title}</h1>
          </>
        )}
        {header.nav.length > 0 && (
          <nav aria-label={brand?.name} className="ml-2 hidden items-center gap-5 lg:flex">
            {header.nav.map((l) => (
              <a key={l.url + l.label} href={l.url} target="_blank" rel="noreferrer" className="text-[13px] font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground">
                {l.label}
              </a>
            ))}
          </nav>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {actions}
          {header.cta && (
            <a href={header.cta.url} target="_blank" rel="noreferrer" className={buttonVariants({ size: 'sm' })}>
              {header.cta.label}
            </a>
          )}
        </div>
      </header>
      {brand?.cover.show && title && <Cover brand={brand} title={title} />}
      <main className="min-h-0 flex-1" style={headingFont ? mainFonts(bodyFont, headingFont) : undefined}>
        <BrandFonts.Provider value={fonts}>{children}</BrandFonts.Provider>
      </main>
      <footer className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-t bg-background px-4 py-2.5 text-xs text-muted-foreground sm:px-6">
        {brand?.footer && <span className="min-w-0">{brand.footer}</span>}
        {brand?.links.map((l) => (
          <a key={l.url + l.label} href={l.url} target="_blank" rel="noreferrer" className="hover:text-foreground hover:underline">
            {l.label}
          </a>
        ))}
        {brand?.email && (
          <a href={`mailto:${brand.email}`} className="inline-flex items-center gap-1 hover:text-foreground hover:underline">
            <Mail className="size-3.5" /> {brand.email}
          </a>
        )}
        <div className="ml-auto flex items-center gap-3">
          {brand?.social.map((s) => {
            const { label, icon: Icon } = SOCIAL[s.network]
            return (
              <a key={s.network} href={s.url} target="_blank" rel="noreferrer" aria-label={label} title={label} className="transition-colors hover:text-foreground">
                <Icon className="size-4" />
              </a>
            )
          })}
          {brand?.social.length ? <span className="h-3.5 w-px bg-border" /> : null}
          <a href="/" className="flex items-center gap-1.5 whitespace-nowrap hover:text-foreground">
            <FolioMark className="size-3.5" /> Published with Artifacts
          </a>
        </div>
      </footer>
    </div>
  )
}
