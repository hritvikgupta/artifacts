/**
 * A design's system: `tokens.json` in the W3C Design Tokens (DTCG) format, built into CSS variables
 * with Style Dictionary. `color.brand` becomes `--color-brand`; a typography token `text.h1` becomes
 * `--text-h1` plus a `.text-h1` class; a token's `$extensions.modes.dark` value applies under
 * `[data-theme="dark"]`. Every artboard gets the result.
 */
import StyleDictionary from 'style-dictionary'
import type { DesignTokens } from 'style-dictionary/types'

type Json = Record<string, unknown>
export type BuiltTokens = { css: string; variables: Record<string, string>; families: string[]; modes: string[] }

const REF = /\{([^{}]+)\}/g

function isToken(v: unknown): v is Json & { $value: unknown } {
  return typeof v === 'object' && v !== null && '$value' in v
}

/** Every token as [dotted path, token], walking groups. */
function walk(node: Json, path: string[] = [], out: Array<[string, Json & { $value: unknown }]> = []) {
  for (const [k, v] of Object.entries(node)) {
    if (k.startsWith('$')) continue
    if (isToken(v)) out.push([[...path, k].join('.'), v])
    else if (typeof v === 'object' && v !== null && !Array.isArray(v)) walk(v as Json, [...path, k], out)
  }
  return out
}

function refsIn(value: unknown): string[] {
  if (typeof value === 'string') return [...value.matchAll(REF)].map((m) => m[1])
  if (Array.isArray(value)) return value.flatMap(refsIn)
  if (typeof value === 'object' && value !== null) return Object.values(value).flatMap(refsIn)
  return []
}

const modesOf = (t: Json) => ((t.$extensions as Json | undefined)?.modes ?? {}) as Record<string, unknown>

/** Problems that would make the build wrong: bad JSON shape, references to tokens that do not exist. */
export function checkTokens(text: string): { tokens: Json; problems: string[] } {
  let tokens: Json
  try {
    tokens = JSON.parse(text) as Json
  } catch (err) {
    return { tokens: {}, problems: [`tokens.json is not valid JSON: ${(err as Error).message}`] }
  }
  if (typeof tokens !== 'object' || tokens === null || Array.isArray(tokens)) return { tokens: {}, problems: ['tokens.json must be an object of token groups.'] }
  const all = walk(tokens)
  const paths = new Set(all.map(([p]) => p))
  const problems: string[] = []
  for (const [p, t] of all) {
    for (const r of [...refsIn(t.$value), ...Object.values(modesOf(t)).flatMap(refsIn)]) {
      if (!paths.has(r)) problems.push(`${p} refers to {${r}}, which is not a token.`)
      if (r === p) problems.push(`${p} refers to itself.`)
    }
    if (!/^[A-Za-z0-9_-]+$/.test(p.split('.').at(-1)!)) problems.push(`${p}: token names use letters, digits, - and _ only.`)
  }
  return { tokens, problems }
}

async function cssFor(tokens: Json, selector: string, filter?: (t: { original: Json }) => boolean) {
  const sd = new StyleDictionary({
    tokens: tokens as DesignTokens,
    log: { verbosity: 'silent', warnings: 'disabled' },
    platforms: {
      css: {
        transformGroup: 'css',
        files: [{ destination: 'tokens.css', format: 'css/variables', filter, options: { outputReferences: true, selector, showFileHeader: false } }],
      },
    },
  })
  const [out] = await sd.formatPlatform('css')
  return { css: String(out.output).trim(), all: (await sd.getPlatformTokens('css')).allTokens }
}

const cache = new Map<string, BuiltTokens>()

/** Builds tokens.json into CSS. Throws with the list of problems when it cannot. */
export async function buildTokens(text: string): Promise<BuiltTokens> {
  const hit = cache.get(text)
  if (hit) return hit
  const { tokens, problems } = checkTokens(text)
  if (problems.length) throw new Error(problems.join('\n'))
  const base = await cssFor(tokens, ':root')
  const modes = [...new Set(walk(tokens).flatMap(([, t]) => Object.keys(modesOf(t))))]
  const blocks = [base.css]
  for (const mode of modes) {
    const themed = structuredClone(tokens)
    for (const [, t] of walk(themed)) if (modesOf(t)[mode] !== undefined) t.$value = modesOf(t)[mode]
    const out = await cssFor(themed, `[data-theme="${mode}"], [data-folio-theme="${mode}"]`, (t) => modesOf(t.original)[mode] !== undefined)
    blocks.push(out.css)
  }
  const variables: Record<string, string> = {}
  const families = new Set<string>()
  for (const t of base.all) {
    variables[`--${t.name}`] = String(t.$value ?? t.value)
    const type = (t.$type ?? t.type) as string | undefined
    const original = t.original.$value as unknown
    if (type === 'fontFamily') String(t.$value ?? t.value).split(',').forEach((f) => families.add(f.trim().replace(/^["']|["']$/g, '')))
    if (type === 'typography' && typeof original === 'object' && original !== null) {
      const o = original as Json
      const rules = [`font: var(--${t.name})`]
      if (o.letterSpacing && !refsIn(o.letterSpacing).length) rules.push(`letter-spacing: ${String(o.letterSpacing)}`)
      if (o.textTransform) rules.push(`text-transform: ${String(o.textTransform)}`)
      blocks.push(`.${t.name} { ${rules.join('; ')}; }`)
      const fam = String(t.$value ?? t.value).match(/\/\S+\s+(.+)$/)?.[1]
      fam?.split(',').forEach((f) => families.add(f.trim().replace(/^["']|["']$/g, '')))
    }
  }
  const built = { css: blocks.join('\n\n'), variables, families: [...families].filter((f) => !f.startsWith('var(')), modes }
  if (cache.size > 200) cache.clear()
  cache.set(text, built)
  return built
}

/** A small starting system for a new design. The agent or people replace it with the real one. */
export const STARTER_TOKENS = {
  color: {
    bg: { $type: 'color', $value: '#ffffff', $description: 'Page background', $extensions: { modes: { dark: '#0c0c0e' } } },
    surface: { $type: 'color', $value: '#f5f5f4', $description: 'Cards and panels on bg', $extensions: { modes: { dark: '#18181b' } } },
    ink: { $type: 'color', $value: '#18181b', $description: 'Body text on bg and surface', $extensions: { modes: { dark: '#fafafa' } } },
    muted: { $type: 'color', $value: '#57534e', $description: 'Secondary text on bg', $extensions: { modes: { dark: '#a8a29e' } } },
    line: { $type: 'color', $value: '#e7e5e4', $description: 'Borders and dividers', $extensions: { modes: { dark: '#27272a' } } },
    accent: { $type: 'color', $value: '#1d4ed8', $description: 'Primary actions and links', $extensions: { modes: { dark: '#60a5fa' } } },
    'on-accent': { $type: 'color', $value: '#ffffff', $description: 'Text on accent', $extensions: { modes: { dark: '#0c0c0e' } } },
  },
  font: {
    sans: { $type: 'fontFamily', $value: ['Inter', 'system-ui', 'sans-serif'], $description: 'UI and body text' },
  },
  text: {
    display: { $type: 'typography', $value: { fontFamily: '{font.sans}', fontSize: '56px', fontWeight: 700, lineHeight: 1.05, letterSpacing: '-0.02em' } },
    h2: { $type: 'typography', $value: { fontFamily: '{font.sans}', fontSize: '36px', fontWeight: 650, lineHeight: 1.15, letterSpacing: '-0.01em' } },
    h3: { $type: 'typography', $value: { fontFamily: '{font.sans}', fontSize: '22px', fontWeight: 600, lineHeight: 1.3 } },
    body: { $type: 'typography', $value: { fontFamily: '{font.sans}', fontSize: '17px', fontWeight: 400, lineHeight: 1.6 } },
    small: { $type: 'typography', $value: { fontFamily: '{font.sans}', fontSize: '14px', fontWeight: 500, lineHeight: 1.45 } },
  },
  space: {
    1: { $type: 'dimension', $value: '4px' }, 2: { $type: 'dimension', $value: '8px' }, 3: { $type: 'dimension', $value: '12px' },
    4: { $type: 'dimension', $value: '16px' }, 6: { $type: 'dimension', $value: '24px' }, 8: { $type: 'dimension', $value: '32px' },
    12: { $type: 'dimension', $value: '48px' }, 16: { $type: 'dimension', $value: '64px' }, 24: { $type: 'dimension', $value: '96px' },
  },
  radius: {
    sm: { $type: 'dimension', $value: '6px' }, md: { $type: 'dimension', $value: '10px' }, lg: { $type: 'dimension', $value: '16px' }, full: { $type: 'dimension', $value: '999px' },
  },
  shadow: {
    sm: { $type: 'shadow', $value: { offsetX: '0px', offsetY: '1px', blur: '2px', spread: '0px', color: '#0000000f' } },
    md: { $type: 'shadow', $value: { offsetX: '0px', offsetY: '8px', blur: '24px', spread: '-6px', color: '#0000001f' } },
  },
}
