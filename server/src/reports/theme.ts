/**
 * The standard look of a report: one stylesheet every report links as theme.css (its components: title and
 * meta line, headline numbers, figures, cards, panels, tables…), over a theme — the fonts and colors, as tokens.
 * Changing the theme changes only those tokens, so a report restyles whole without its HTML changing.
 */
import fs from 'node:fs'

const BASE = fs.readFileSync(new URL('./theme/report.css', import.meta.url), 'utf8')

type Theme = { about: string; fonts: string; tokens: Record<string, string> }

const charts = (a: string, b: string, c: string, d: string) => ({ '--chart-1': a, '--chart-2': b, '--chart-3': c, '--chart-4': d })

export const THEMES: Record<string, Theme> = {
  // forest's fonts and colors, on a white page.
  paper: {
    about: 'The standard: white page, deep green ink and accent, a serif title face (Lora) over a clean sans (Nunito Sans).',
    fonts: 'family=DM+Mono:wght@400;500&family=Lora:wght@400;500;600&family=Nunito+Sans:opsz,wght@6..12,400;6..12,600;6..12,700',
    tokens: {
      '--font-display': '"Lora", Georgia, serif', '--font-body': '"Nunito Sans", system-ui, sans-serif', '--font-mono': '"DM Mono", ui-monospace, monospace',
      '--page': '#ffffff', '--soft': '#f4f2e9', '--chip': '#ecead9', '--line': '#e3e0cf', '--line-strong': '#c6c2ab',
      '--ink': '#1d241f', '--ink-2': '#39443c', '--muted': '#6c7568',
      '--accent': '#2f6b4f', '--on-accent': '#ffffff', '--accent-soft': '#e2efe6', '--mark': '#f3e9b5',
      '--good': '#2f6b4f', '--bad': '#b4472f', '--panel': '#1f3329', '--panel-ink': '#f1f0e6',
      ...charts('#2f6b4f', '#d08a2e', '#4a7be8', '#9c5a3c'),
    },
  },
  slate: {
    about: 'Cool and exact: blue-grey ink, a blue accent, for finance, engineering and operations.',
    fonts: 'family=IBM+Plex+Mono:wght@400;500&family=IBM+Plex+Sans:wght@400;500;600;700&family=Source+Serif+4:opsz,wght@8..60,400;8..60,500;8..60,600',
    tokens: {
      '--font-display': '"Source Serif 4", Georgia, serif', '--font-body': '"IBM Plex Sans", system-ui, sans-serif', '--font-mono': '"IBM Plex Mono", ui-monospace, monospace',
      '--page': '#ffffff', '--soft': '#f4f6f9', '--chip': '#eceff4', '--line': '#e1e5ec', '--line-strong': '#c3cad6',
      '--ink': '#16202b', '--ink-2': '#34404e', '--muted': '#667385',
      '--accent': '#2f5fd0', '--on-accent': '#ffffff', '--accent-soft': '#e6edfb', '--mark': '#fdf0b8',
      '--good': '#1f7a4d', '--bad': '#c0392b', '--panel': '#1c2836', '--panel-ink': '#eef2f7',
      ...charts('#2f5fd0', '#e08a3c', '#1f7a4d', '#7a5cc7'),
    },
  },
  ink: {
    about: 'Black on white, editorial: a book serif, no color but one red, for essays and research.',
    fonts: 'family=Libre+Caslon+Text:ital,wght@0,400;0,700;1,400&family=Space+Mono:wght@400;700&family=Work+Sans:wght@400;500;600;700',
    tokens: {
      '--font-display': '"Libre Caslon Text", Georgia, serif', '--font-body': '"Work Sans", system-ui, sans-serif', '--font-mono': '"Space Mono", ui-monospace, monospace',
      '--page': '#ffffff', '--soft': '#f5f5f4', '--chip': '#efefed', '--line': '#e4e4e1', '--line-strong': '#bdbdb8',
      '--ink': '#111111', '--ink-2': '#333333', '--muted': '#6b6b68',
      '--accent': '#c8102e', '--on-accent': '#ffffff', '--accent-soft': '#fbe9ec', '--mark': '#fff1a8',
      '--good': '#1c7c45', '--bad': '#c8102e', '--panel': '#111111', '--panel-ink': '#f5f5f4',
      ...charts('#111111', '#c8102e', '#8a8a86', '#3f6fb5'),
    },
  },
  forest: {
    about: 'Warm and natural: cream page, deep green accent, for sustainability, food, health and field work.',
    fonts: 'family=DM+Mono:wght@400;500&family=Lora:wght@400;500;600&family=Nunito+Sans:opsz,wght@6..12,400;6..12,600;6..12,700',
    tokens: {
      '--font-display': '"Lora", Georgia, serif', '--font-body': '"Nunito Sans", system-ui, sans-serif', '--font-mono': '"DM Mono", ui-monospace, monospace',
      '--page': '#fdfcf8', '--soft': '#f4f2e9', '--chip': '#ecead9', '--line': '#e3e0cf', '--line-strong': '#c6c2ab',
      '--ink': '#1d241f', '--ink-2': '#39443c', '--muted': '#6c7568',
      '--accent': '#2f6b4f', '--on-accent': '#ffffff', '--accent-soft': '#e2efe6', '--mark': '#f3e9b5',
      '--good': '#2f6b4f', '--bad': '#b4472f', '--panel': '#1f3329', '--panel-ink': '#f1f0e6',
      ...charts('#2f6b4f', '#d08a2e', '#4a7be8', '#9c5a3c'),
    },
  },
  midnight: {
    about: 'Dark: near-black page, light ink, a bright accent, for product, technology and night reading.',
    fonts: 'family=Geist+Mono:wght@400;500&family=Geist:wght@400;500;600;700&family=Instrument+Serif:ital@0;1',
    tokens: {
      '--font-display': '"Instrument Serif", Georgia, serif', '--font-body': '"Geist", system-ui, sans-serif', '--font-mono': '"Geist Mono", ui-monospace, monospace',
      '--page': '#131416', '--soft': '#1b1d20', '--chip': '#25282c', '--line': '#2c2f34', '--line-strong': '#454950',
      '--ink': '#eceae4', '--ink-2': '#cfcdc6', '--muted': '#9a988f',
      '--accent': '#e8a15c', '--on-accent': '#17130d', '--accent-soft': '#33281b', '--mark': '#5a4a1c',
      '--good': '#6cc48b', '--bad': '#f0806f', '--panel': '#eceae4', '--panel-ink': '#17181a',
      ...charts('#7aa7ff', '#e8a15c', '#6cc48b', '#c79bf2'),
    },
  },
}

export const DEFAULT_THEME = 'paper'
export const THEME_NAMES = Object.keys(THEMES)
export const THEME_FILE = 'theme.css'

/** The stylesheet of a theme: its fonts, its tokens, then the components. */
export function themeCss(name: string = DEFAULT_THEME): string {
  const theme = THEMES[name]
  if (!theme) throw new Error(`There is no theme "${name}". Themes: ${THEME_NAMES.join(', ')}.`)
  const tokens = Object.entries(theme.tokens).map(([k, v]) => `  ${k}: ${v};`).join('\n')
  return `@import url("https://fonts.googleapis.com/css2?${theme.fonts}&display=swap");\n/* theme: ${name} — fonts and colors; change these to restyle the whole report */\n:root {\n${tokens}\n}\n\n${BASE}`
}

/** Which theme a report's stylesheet is, if it is one of ours (people may have changed its tokens since). */
export const themeOf = (css: string | undefined) => (css ? /\/\* theme: ([a-z]+) —/.exec(css)?.[1] ?? null : null)

export const themeList = () => THEME_NAMES.map((n) => `- \`${n}\`${n === DEFAULT_THEME ? ' (the standard)' : ''}: ${THEMES[n].about}`).join('\n')
