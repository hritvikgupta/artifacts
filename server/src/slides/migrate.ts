/**
 * Decks made before DeckCraft were Slidev markdown (data/decks/<id>/slides.md). The first time one
 * is opened it is rebuilt as a DeckCraft presentation with DeckCraft's own tools: a slide per
 * Slidev slide, its first heading as the title, lists as bullets, other lines as paragraphs, a
 * two-column slide (`::right::`) as DeckCraft's Two Content layout, a markdown table as a real
 * table, and the trailing <!-- note --> as the speaker notes. Slidev's
 * layouts, components and styling have no DeckCraft counterpart and are not carried over.
 */
import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR, db } from '../db.ts'
import { Deck, type ToolOutcome } from './craft.ts'

type Para = { level: number; text: string }
type Parsed = { title: string; body: Para[]; right: Para[]; table: string[][] | null; notes: string }

const legacyFile = (itemId: string) => path.join(DATA_DIR, 'decks', itemId, 'slides.md')

/** The deck an old Slidev deck becomes, or null when the item has no markdown. */
export function legacyDeck(itemId: string): Deck | null {
  const file = legacyFile(itemId)
  if (!fs.existsSync(file)) return null
  const row = db.prepare('SELECT title FROM items WHERE id = ?').get(itemId) as { title: string } | undefined
  return buildDeck(row?.title ?? 'Slides', parseSlidev(fs.readFileSync(file, 'utf8')))
}

/** Inline markdown as plain text: emphasis, code, links and HTML tags dropped. */
const plain = (s: string) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1$2')
    .replace(/`([^`]*)`/g, '$1')
    .trim()

const isYaml = (chunk: string) => {
  const lines = chunk.split('\n').filter((l) => l.trim())
  return lines.length > 0 && lines.every((l) => /^[A-Za-z_][\w-]*\s*:/.test(l) || /^\s+\S/.test(l))
}

export function parseSlidev(md: string): Parsed[] {
  // Slides are separated by lines of `---`; a slide may begin with its own frontmatter between two such lines.
  const chunks = md.replace(/\r\n/g, '\n').split(/^---[ \t]*$/m)
  const slides: string[] = []
  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i]
    if (!c.trim()) continue
    if (isYaml(c) && i + 1 < chunks.length) continue
    slides.push(c)
  }
  return slides.map(parseSlide).filter((s) => s.title || s.body.length || s.right.length || s.table)
}

function parseSlide(src: string): Parsed {
  const notes = [...src.matchAll(/<!--([\s\S]*?)-->/g)].map((m) => m[1].trim()).filter(Boolean)
  const lines = src.replace(/<!--[\s\S]*?-->/g, '').split('\n')
  let title = ''
  const left: Para[] = []
  const right: Para[] = []
  let body = left
  let table: string[][] | null = null
  let fence = false
  for (const raw of lines) {
    if (/^\s*```/.test(raw)) {
      fence = !fence
      continue
    }
    if (fence) {
      if (raw.trim()) body.push({ level: 1, text: raw.trimEnd() })
      continue
    }
    const line = raw.trimEnd()
    if (line.trim() === '::right::') {
      body = right
      continue
    }
    if (!line.trim() || /^::\w+::$/.test(line.trim()) || /^<\/?\w[^>]*>$/.test(line.trim())) continue
    const heading = line.match(/^#{1,6}\s+(.*)$/)
    if (heading) {
      if (!title) title = plain(heading[1])
      else body.push({ level: 0, text: plain(heading[1]) })
      continue
    }
    if (/^\s*\|/.test(line)) {
      const cells = line.trim().replace(/^\||\|$/g, '').split('|').map((c) => plain(c))
      if (cells.every((c) => /^:?-{2,}:?$/.test(c))) continue
      ;(table ??= []).push(cells)
      continue
    }
    const item = line.match(/^(\s*)[-*+]\s+(.*)$/) ?? line.match(/^(\s*)\d+[.)]\s+(.*)$/)
    if (item) {
      body.push({ level: Math.min(4, Math.floor(item[1].replace(/\t/g, '  ').length / 2)), text: plain(item[2]) })
      continue
    }
    body.push({ level: 0, text: plain(line) })
  }
  return { title, body: left.filter((p) => p.text), right: right.filter((p) => p.text), table, notes: notes.join('\n\n') }
}

/** Builds the presentation with DeckCraft's tools, as an agent would. */
export function buildDeck(deckTitle: string, slides: Parsed[]): Deck {
  const deck = Deck.blank(deckTitle)
  const call = (name: string, args: unknown) => {
    const out = JSON.parse(deck.callTool(name, JSON.stringify(args), 'Artifacts')) as ToolOutcome
    const text = out.result.map((r) => ('text' in r ? r.text : '')).join('\n')
    if (out.isError) throw new Error(`${name}: ${text}`)
    return text ? JSON.parse(text) : null
  }
  const bodyText = (paras: Para[]) => paras.map((p) => '\t'.repeat(p.level) + p.text).join('\n')
  const first = slides[0] ?? { title: deckTitle, body: [], right: [], table: null, notes: '' }

  // The new deck's title slide holds the first slide: its title, and its first lines as the subtitle.
  const titleSlide = call('inspect_slide', { index: 0 }) as { shapes: Array<{ id: number; placeholder?: string }> }
  const ph = (kinds: string[]) => titleSlide.shapes.find((s) => s.placeholder && kinds.includes(s.placeholder))?.id
  const titleId = ph(['ctrTitle', 'title'])
  const subId = ph(['subTitle', 'body'])
  if (titleId !== undefined) call('set_text', { id: titleId, text: first.title || deckTitle })
  if (subId !== undefined && first.body.length) call('set_text', { id: subId, text: first.body.map((p) => p.text).join('\n') })
  if (first.notes) call('run_command', { command: 'slide.notes', params: { text: first.notes, index: 0 } })

  slides.slice(1).forEach((s, i) => {
    const index = i + 1
    const twoCols = !s.table && s.right.length > 0
    const layout = s.table ? 'titleOnly' : twoCols ? 'twoContent' : s.body.length ? 'titleAndContent' : 'titleOnly'
    call('go_to_slide', { index: index - 1 })
    call('add_slide', { layout, title: s.title, ...(layout !== 'titleOnly' ? { body: bodyText(s.body) } : {}) })
    if (twoCols) {
      // The layout's second content placeholder holds the right column.
      const shapes = (call('inspect_slide', { index }) as { shapes: Array<{ id: number; placeholder?: string; box: number[] }> }).shapes
      const columns = shapes.filter((x) => x.placeholder && !['title', 'ctrTitle'].includes(x.placeholder)).sort((a, b) => a.box[0] - b.box[0])
      if (columns[1]) call('set_text', { id: columns[1].id, text: bodyText(s.right) })
    }
    if (s.table) {
      const cols = Math.max(...s.table.map((r) => r.length))
      const data = s.table.map((r) => Array.from({ length: cols }, (_, c) => r[c] ?? ''))
      const beside = s.body.length > 0
      if (beside) call('add_text_box', { x: 60, y: 140, w: 380, text: bodyText(s.body), size: 20 })
      call('insert_table', { rows: data.length, cols, data, x: beside ? 470 : 60, y: 140, w: beside ? 430 : 840, h: Math.min(360, data.length * 34) })
    } else if (!s.body.length && layout === 'titleOnly') {
      // A slide with only a heading (a big number, a section): nothing else to place.
    }
    if (s.notes) call('run_command', { command: 'slide.notes', params: { text: s.notes, index } })
  })
  call('go_to_slide', { index: 0 })
  return deck
}
