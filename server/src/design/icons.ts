/** Lucide icons (lucide-static, ISC) for designs: `<x-icon name="arrow-right" size="20">`. */
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(import.meta.url)
const ROOT = path.dirname(require.resolve('lucide-static/package.json'))
const DIR = path.join(ROOT, 'icons')
const TAGS = JSON.parse(fs.readFileSync(path.join(ROOT, 'tags.json'), 'utf8')) as Record<string, string[]>
const NAMES = fs.readdirSync(DIR).filter((f) => f.endsWith('.svg')).map((f) => f.slice(0, -4))
const svgs = new Map<string, string | null>()

export function iconSvg(name: string): string | null {
  if (!/^[a-z0-9-]+$/.test(name)) return null
  if (!svgs.has(name)) {
    const file = path.join(DIR, `${name}.svg`)
    svgs.set(
      name,
      fs.existsSync(file)
        ? fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '').replace(/\s*class="[^"]*"/, '').replace(/\s+/g, ' ').replace(/> </g, '><').trim()
        : null,
    )
  }
  return svgs.get(name) ?? null
}

/**
 * Every icon these files can draw, with its SVG: literal <x-icon name="…"> plus any quoted word that is a
 * Lucide name, because components take icon names as props (icon="table-2", or a data-props default).
 */
export function iconsIn(contents: string[]) {
  const out: Record<string, string> = {}
  for (const c of contents) {
    for (const m of c.matchAll(/["']([a-z0-9]+(?:-[a-z0-9]+)*)["']/g)) {
      if (out[m[1]]) continue
      const svg = iconSvg(m[1])
      if (svg) out[m[1]] = svg
    }
  }
  return out
}

/** Lucide names for a query, best matches first: exact name, name contains it, then tags. */
export function searchIcons(query: string, limit = 30) {
  const words = query.toLowerCase().split(/[\s,]+/).filter(Boolean)
  const joined = words.join('-')
  const scored: Array<{ name: string; score: number }> = []
  for (const name of NAMES) {
    const tags = TAGS[name] ?? []
    let score = name === joined ? 40 : name.startsWith(`${joined}-`) ? 15 : 0
    for (const w of words) {
      if (name === w) score += 10
      else if (name.split('-').includes(w)) score += 6
      else if (name.includes(w)) score += 3
      if (tags.includes(w)) score += 4
      else if (tags.some((t) => t.includes(w))) score += 1
    }
    if (score) scored.push({ name, score })
  }
  return scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)).slice(0, limit).map(({ name }) => ({ name, tags: (TAGS[name] ?? []).slice(0, 5) }))
}
