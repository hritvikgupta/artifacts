/**
 * Google Fonts for designs. The family list comes from Google's public metadata (cached in data/ for a
 * week); any Google family a design names — in its tokens or in a font-family rule — is loaded with
 * one css2 stylesheet covering the weights and italics that family really has.
 */
import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR } from '../db.ts'

type Family = { family: string; category: string; popularity: number; fonts: string[]; axes: Array<{ tag: string; min: number; max: number }> }

const CACHE = path.join(DATA_DIR, 'google-fonts.json')
const SOURCE = 'https://fonts.google.com/metadata/fonts'
const WEEK = 7 * 24 * 3600 * 1000
let families = new Map<string, Family>()
export let fontsStatus = 'Google Fonts list not loaded yet.'

function use(list: Family[]) {
  families = new Map(list.map((f) => [f.family.toLowerCase(), f]))
  fontsStatus = `${families.size} Google Fonts families.`
}

/** Loads the family list: the cached copy when fresh, else from Google. */
export async function loadFonts() {
  const cached = fs.existsSync(CACHE) ? fs.statSync(CACHE) : null
  if (cached && Date.now() - cached.mtimeMs < WEEK) return use(JSON.parse(fs.readFileSync(CACHE, 'utf8')) as Family[])
  try {
    const res = await fetch(SOURCE)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const raw = JSON.parse((await res.text()).replace(/^\)\]\}'/, '')) as { familyMetadataList: Array<Family & Record<string, unknown>> }
    const list = raw.familyMetadataList.map(({ family, category, popularity, fonts, axes }) => ({ family, category, popularity, fonts: Object.keys(fonts), axes }))
    fs.writeFileSync(CACHE, JSON.stringify(list))
    use(list)
  } catch (err) {
    if (cached) use(JSON.parse(fs.readFileSync(CACHE, 'utf8')) as Family[])
    fontsStatus = `Could not load the Google Fonts list from ${SOURCE}: ${(err as Error).message}${cached ? ' (using the copy from ' + new Date(cached.mtimeMs).toISOString() + ')' : ''}`
    console.error(fontsStatus)
  }
}

export const googleFamily = (name: string) => families.get(name.trim().replace(/^["']|["']$/g, '').toLowerCase()) ?? null

/** Families named in CSS: inline styles, <style> blocks and token output. */
export function familiesIn(text: string) {
  const out = new Set<string>()
  for (const m of text.replace(/&quot;/g, '"').matchAll(/font-family\s*:\s*([^;}<>]+)/gi)) {
    for (const f of m[1].replace(/["']\s*$/, '').split(',')) out.add(f.trim().replace(/^["']+|["']+$/g, ''))
  }
  return [...out].filter(Boolean)
}

/** One css2 URL for every Google family in the list (others are ignored: generic or system fonts). */
export function fontHref(names: string[]) {
  const params: string[] = []
  const seen = new Set<string>()
  for (const name of names) {
    const f = googleFamily(name)
    if (!f || seen.has(f.family)) continue
    seen.add(f.family)
    const wght = f.axes.find((a) => a.tag === 'wght')
    const italics = f.fonts.some((k) => k.endsWith('i'))
    const fam = encodeURIComponent(f.family).replace(/%20/g, '+')
    if (wght) {
      const range = `${wght.min}..${wght.max}`
      params.push(italics ? `family=${fam}:ital,wght@0,${range};1,${range}` : `family=${fam}:wght@${range}`)
    } else {
      const weights = (k: string) => k.replace('i', '')
      const upright = f.fonts.filter((k) => !k.endsWith('i')).map(weights)
      const slanted = f.fonts.filter((k) => k.endsWith('i')).map(weights)
      const sort = (a: string, b: string) => Number(a) - Number(b)
      params.push(
        slanted.length
          ? `family=${fam}:ital,wght@${[...upright.sort(sort).map((w) => `0,${w}`), ...slanted.sort(sort).map((w) => `1,${w}`)].join(';')}`
          : `family=${fam}:wght@${upright.sort(sort).join(';')}`,
      )
    }
  }
  return params.length ? `https://fonts.googleapis.com/css2?${params.join('&')}&display=swap` : null
}

/** Google families matching a query and/or category, most popular first. */
export function findFonts(query?: string, category?: string, limit = 24) {
  const q = query?.trim().toLowerCase()
  const cat = category?.trim().toLowerCase()
  return [...families.values()]
    .filter((f) => (!q || f.family.toLowerCase().includes(q)) && (!cat || f.category.toLowerCase() === cat))
    .sort((a, b) => a.popularity - b.popularity)
    .slice(0, limit)
    .map((f) => ({
      family: f.family,
      category: f.category,
      weights: f.axes.find((a) => a.tag === 'wght') ? `${f.axes.find((a) => a.tag === 'wght')!.min}–${f.axes.find((a) => a.tag === 'wght')!.max} (variable)` : f.fonts.filter((k) => !k.endsWith('i')).join(', '),
      italics: f.fonts.some((k) => k.endsWith('i')),
    }))
}
