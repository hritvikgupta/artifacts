import { type CSSProperties, useEffect, useState } from 'react'
import type { IconType } from 'react-icons'
import { FaBehance, FaBluesky, FaDribbble, FaFacebook, FaGithub, FaInstagram, FaLinkedin, FaMedium, FaThreads, FaTiktok, FaXTwitter, FaYoutube } from 'react-icons/fa6'
import type { BrandView, SocialNetwork } from '@/lib/api'
import { cn } from '@/lib/utils'

/** Black or white, whichever reads better on `hex` (WCAG relative luminance). */
export function inkOn(hex: string) {
  const v = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(v.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return (1.05 / (l + 0.05)) >= ((l + 0.05) / 0.05) ? '#ffffff' : '#0a0a0a'
}

const stack = (font: string) => (font ? `'${font}', var(--font-sans)` : 'var(--font-sans)')

type Styled = Pick<BrandView, 'color' | 'accent' | 'palette' | 'heading_font' | 'body_font'>

/**
 * The brand as the page's own tokens, so everything on the page wears it: the page's colours (its
 * light or dark set; what it leaves empty stays Folio's), buttons, links and focus rings in the main
 * colour, charts in the main colour then the accent, and the parts Folio draws inside an item (a
 * comparison's pick, a map's pins, a timeline's bars). Text takes the body font, headings
 * (`var(--brand-heading)`) the heading font.
 */
export function brandStyle(brand: Styled | null, dark = false): CSSProperties {
  if (!brand) return {}
  const set = dark ? brand.palette.dark : brand.palette.light
  const accent = brand.accent || brand.color
  const vars: Record<string, string> = {
    '--primary': brand.color,
    '--primary-foreground': inkOn(brand.color),
    '--ring': brand.color,
    '--brand': brand.color,
    '--brand-accent': accent,
    '--chart-1': brand.color,
    '--brand-heading': stack(brand.heading_font || brand.body_font),
    '--brand-body': stack(brand.body_font),
    fontFamily: stack(brand.body_font),
  }
  if (brand.accent) vars['--chart-2'] = brand.accent
  if (set.surface) Object.assign(vars, { '--background': set.surface, '--card': set.surface, '--popover': set.surface })
  if (set.text) Object.assign(vars, { '--foreground': set.text, '--card-foreground': set.text, '--popover-foreground': set.text, '--accent-foreground': set.text })
  if (set.muted) vars['--muted-foreground'] = set.muted
  if (set.border) Object.assign(vars, { '--border': set.border, '--input': set.border })
  if (set.page) Object.assign(vars, { '--muted': set.page, '--secondary': set.page, '--accent': set.page })
  // Worked out here, so they follow the brand's background and text rather than Folio's.
  vars['--page'] = set.page || 'color-mix(in oklab, var(--muted) 50%, var(--background))'
  Object.assign(vars, {
    '--pick': brand.color,
    '--pick-on': inkOn(brand.color),
    '--pick-soft': 'color-mix(in oklab, var(--brand) 9%, var(--background))',
    '--pick-line': 'color-mix(in oklab, var(--brand) 35%, var(--background))',
    '--pick-ink': 'color-mix(in oklab, var(--brand) 70%, var(--foreground))',
    '--pin': brand.color,
    '--pin-on': inkOn(brand.color),
    '--timeline-task': brand.color,
    '--timeline-task-fill': 'color-mix(in oklab, var(--brand) 72%, #000)',
    '--timeline-task-on': inkOn(brand.color),
    '--timeline-milestone': accent,
  })
  return vars as CSSProperties
}

/** Whether the page shows dark: the brand's choice, or with "auto" the visitor's own setting. */
export function useBrandDark(theme: BrandView['theme'] | undefined, force?: boolean) {
  const query = '(prefers-color-scheme: dark)'
  const [system, setSystem] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    if (theme !== 'auto') return
    const m = window.matchMedia(query)
    const on = () => setSystem(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [theme])
  if (force !== undefined) return force
  return theme === 'dark' || (theme === 'auto' && system)
}

/** Loads the brand's Google Fonts stylesheet once per page. */
export function useBrandFonts(href: string | null | undefined) {
  useEffect(() => {
    if (!href || document.querySelector(`link[data-brand-fonts="${CSS.escape(href)}"]`)) return
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = href
    link.dataset.brandFonts = href
    document.head.appendChild(link)
  }, [href])
}

const LOGO_SIZE = { sm: 'h-5 max-w-32', md: 'h-7 max-w-44', lg: 'h-9 max-w-56' }
const NAME_SIZE = { sm: 'text-[15px]', md: 'text-[17px]', lg: 'text-xl' }

/** The brand's logo for the background it sits on (its name in the heading font when it has none). */
export function BrandLogo({ brand, dark, size = 'md', className }: { brand: Pick<BrandView, 'name' | 'logo' | 'logo_dark'>; dark?: boolean; size?: keyof typeof LOGO_SIZE; className?: string }) {
  const src = (dark && brand.logo_dark) || brand.logo
  if (src) return <img src={src} alt={brand.name} className={cn('w-auto object-contain object-left', LOGO_SIZE[size], className)} />
  return (
    <span className={cn('truncate font-semibold tracking-tight', NAME_SIZE[size], className)} style={{ fontFamily: 'var(--brand-heading)' }}>
      {brand.name}
    </span>
  )
}

export const SOCIAL: Record<SocialNetwork, { label: string; icon: IconType }> = {
  linkedin: { label: 'LinkedIn', icon: FaLinkedin },
  x: { label: 'X', icon: FaXTwitter },
  instagram: { label: 'Instagram', icon: FaInstagram },
  facebook: { label: 'Facebook', icon: FaFacebook },
  youtube: { label: 'YouTube', icon: FaYoutube },
  github: { label: 'GitHub', icon: FaGithub },
  tiktok: { label: 'TikTok', icon: FaTiktok },
  threads: { label: 'Threads', icon: FaThreads },
  bluesky: { label: 'Bluesky', icon: FaBluesky },
  dribbble: { label: 'Dribbble', icon: FaDribbble },
  behance: { label: 'Behance', icon: FaBehance },
  medium: { label: 'Medium', icon: FaMedium },
}
