/**
 * OpenDesign's checks at the write boundary, for a page or a report: its publication guard (template
 * placeholders still in the HTML) and its stub guard (a rewrite that keeps under a fifth of a page that
 * was at least 4 KB: the agent wrote a stub where the page was). Both are told to the agent with the
 * edit's answer, as OpenDesign's default (warn) does.
 */
import { spaceBrand } from '../brands.ts'
import type { Item } from '../spaces.ts'
import { designSystemOf } from './library.ts'
import { lintArtifact } from './lint.ts'
import { findUnresolvedArtifactPlaceholders } from './publication-guard.ts'
import type { Files } from './versions.ts'

/** OpenDesign's DEFAULT_ARTIFACT_STUB_GUARD_CONFIG. */
const MIN_RETAINED_RATIO = 0.2
const MIN_PRIOR_BYTES = 4096

export function writeGuards(before: Files, after: Files): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  const html = Object.entries(after).filter(([p]) => /\.html?$/i.test(p))
  const placeholders = [...new Set(html.flatMap(([, text]) => findUnresolvedArtifactPlaceholders(text)))]
  if (placeholders.length) out.placeholders_left = `Template placeholders are still in the page: ${placeholders.map((p) => `"${p}"`).join(', ')}. Replace each with real content before you hand it over.`
  for (const [path, text] of html) {
    const prior = Buffer.byteLength(before[path] ?? '')
    const now = Buffer.byteLength(text)
    if (prior >= MIN_PRIOR_BYTES && now < prior * MIN_RETAINED_RATIO) {
      out.stub_warning = `${path} went from ${prior} to ${now} bytes: under a fifth of what it was. If you meant to change part of it, restore it (code_restore) and edit with replace; never write a shortened page over the full one.`
      break
    }
  }
  return out
}

/**
 * What a render says about a page's design, beside how it runs: the anti-slop findings, and whether the page
 * wears a look it was given (the space's brand, or a design system's tokens) or made one up. For a prototype,
 * a website and a report; another working page (a game, a tool) is only linted.
 */
export function designChecks(item: Item, html: string): Record<string, unknown> {
  const findings = lintArtifact(html)
  const p0 = findings.filter((f) => f.severity === 'P0')
  const out: Record<string, unknown> = {
    anti_slop: findings.length ? { must_fix: p0.map((f) => `${f.id}: ${f.message}`), advice: findings.filter((f) => f.severity !== 'P0').map((f) => `${f.id}: ${f.message}`).slice(0, 8), details: 'lint_page' } : 'No findings.',
  }
  const kind = (item.data.design as { kind?: string } | undefined)?.kind
  if (!kind) return out
  const text = html.toLowerCase()
  const brand = spaceBrand(item.space_id)
  const system = designSystemOf(html)
  const branded = !!brand?.color && text.includes(brand.color.toLowerCase())
  if (system && system.have / system.of >= 0.6) out.design_system = `Wears ${system.id} (${system.have} of its ${system.of} tokens)${branded ? `, with the space's brand (${brand!.name})` : ''}.`
  else if (system)
    out.design_system = { must_fix: `Only ${system.have} of the ${system.of} tokens of ${system.id} are in the page: the rest of its look is made up. Paste the whole \`:root\` block of its tokens.css (read_library "${system.id}", paths ["tokens.css"]) as it is, and take every color, font, radius and space from those tokens.` }
  else
    out.design_system = {
      must_fix: `The page wears no design system${branded ? ' (only the space\'s brand color)' : ''}: its look is made up. Pick a design system (guide topic "design-systems"), read it (read_library with its id and paths ["tokens.css"]), paste the whole \`:root\` block of its tokens.css as it is, and take every color, font, radius and space from those tokens${brand ? `; the space's brand (${brand.name}: ${brand.color}${brand.heading_font ? `, ${brand.heading_font}` : ''}) replaces its accent color and font families when the work speaks as that organisation` : ''}.`,
    }
  if (kind === 'website' && !/<img\b|<picture\b|<video\b|background(-image)?:[^;]*url\(/i.test(html)) out.pictures = 'The page has no picture. A site that sells or explains shows the real thing: the product, the place, the people (find_images and add_asset, or a product screen built in HTML). If the photo search is down, build a product visual in HTML rather than leave the page bare.'
  return out
}
