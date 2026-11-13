/**
 * What a prototype and a website are designed from: OpenDesign's templates for each (code/templates/
 * prototype, code/templates/website), its design systems, craft rules and rule texts
 * (code/design-systems, code/craft, code/rules), copied unchanged (Apache-2.0, see OPENDESIGN-NOTICE.md).
 * Indexed once so an agent can find the template that fits and read it, file by file.
 */
import fs from 'node:fs'
import path from 'node:path'

const SRC = path.resolve(import.meta.dirname, '..')

export const SECTIONS = ['prototype', 'website', 'skills', 'examples', 'design-systems', 'craft', 'atoms', 'rules'] as const
export type Section = (typeof SECTIONS)[number]
export const TEMPLATE_SECTIONS = ['prototype', 'website'] as const

/** Where each section's files are, inside server/src. */
const ROOT: Record<Section, string> = {
  prototype: 'code/templates/prototype',
  website: 'code/templates/website',
  skills: 'code/skills',
  examples: 'code/examples',
  atoms: 'code/atoms',
  'design-systems': 'code/design-systems',
  craft: 'code/craft',
  rules: 'code/rules',
}

export type Entry = {
  /** "<section>/<name>": what read_library takes; a template's is also its guide topic. */
  id: string
  section: Section
  name: string
  title: string
  /** Who it is for: design, marketing, finance, operations… (OpenDesign's `od.scenario`), or a design system's category. */
  scenario?: string
  description: string
  triggers: string[]
  /** Folder (or the file's folder) inside server/src, and its files relative to it. */
  dir: string
  main: string
  files: string[]
}

const read = (p: string) => fs.readFileSync(path.join(SRC, p), 'utf8')
const exists = (p: string) => fs.existsSync(path.join(SRC, p))
const subdirs = (p: string) => fs.readdirSync(path.join(SRC, p)).filter((n) => !n.startsWith('.') && fs.statSync(path.join(SRC, p, n)).isDirectory()).sort()

/** Every file under a folder, relative to it, skipping dot files. */
function walk(dir: string, prefix = ''): string[] {
  const abs = path.join(SRC, dir, prefix)
  return fs
    .readdirSync(abs)
    .filter((n) => !n.startsWith('.'))
    .sort()
    .flatMap((n) => {
      const rel = prefix ? `${prefix}/${n}` : n
      return fs.statSync(path.join(abs, n)).isDirectory() ? walk(dir, rel) : [rel]
    })
}

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

/** The YAML front matter of a SKILL.md, as much of it as the index needs. */
function frontMatter(text: string) {
  const m = /^---\n([\s\S]*?)\n---/.exec(text)
  const y = m?.[1] ?? ''
  const field = (k: string) => {
    const line = new RegExp(`^\\s*${k}:\\s*(.*)$`, 'm').exec(y)
    if (!line) return undefined
    const v = line[1].trim()
    if (v === '|' || v === '>' || v === '|-' || v === '>-' || v === '') {
      // A block: the indented lines after it.
      const rest = y.slice(y.indexOf(line[0]) + line[0].length).split('\n').slice(1)
      const block: string[] = []
      for (const l of rest) {
        if (l.trim() && !/^\s/.test(l)) break
        block.push(l.trim())
      }
      return clean(block.join(' ')) || undefined
    }
    return v.replace(/^["']|["']$/g, '')
  }
  const triggers: string[] = []
  const t = /^triggers:\s*\n((?:\s+-\s*.+\n?)+)/m.exec(y)
  if (t)
    for (const l of t[1].split('\n')) {
      const v = l.replace(/^\s*-\s*/, '').trim().replace(/^["']|["']$/g, '')
      if (v) triggers.push(v)
    }
  return { name: field('name'), description: field('description') ?? field('en_description'), scenario: field('scenario'), triggers, body: m ? text.slice(m[0].length) : text }
}

const firstProse = (body: string) => clean(body.split(/\n\s*\n/).find((p) => p.trim() && !/^\s*(#|>|```|\||- |\* |<)/.test(p)) ?? '')
const firstHeading = (body: string) => /^#\s+(.+)$/m.exec(body)?.[1].trim()

function template(section: Section, name: string): Entry | null {
  const dir = `${ROOT[section]}/${name}`
  // A finished example with no SKILL.md is its manifest and its page.
  const main = ['SKILL.md', 'README.md', 'open-design.json'].find((f) => exists(`${dir}/${f}`))
  if (!main) return null
  const fm = frontMatter(main.endsWith('.md') ? read(`${dir}/${main}`) : '')
  let title = firstHeading(fm.body) ?? fm.name ?? name
  let description = fm.description ?? firstProse(fm.body)
  if (section === 'examples' && exists(`${dir}/open-design.json`)) {
    try {
      const m = JSON.parse(read(`${dir}/open-design.json`)) as { title?: string; description?: string }
      title = m.title ?? title
      description = m.description ?? description
    } catch {
      /* a manifest that does not parse leaves the SKILL.md's own words */
    }
  }
  return { id: `${section}/${name}`, section, name, title, scenario: fm.scenario, description: clean(description ?? ''), triggers: fm.triggers, dir, main, files: walk(dir) }
}

function designSystem(name: string): Entry | null {
  const dir = `${ROOT['design-systems']}/${name}`
  if (!exists(`${dir}/DESIGN.md`)) return null
  const text = read(`${dir}/DESIGN.md`)
  const category = /^>\s*Category:\s*(.+)$/m.exec(text)?.[1].trim()
  const line = text.split('\n').find((l) => l.startsWith('>') && !/^>\s*Category:/.test(l))?.replace(/^>\s*/, '').trim()
  return { id: `design-systems/${name}`, section: 'design-systems', name, title: firstHeading(text)?.replace(/^Design System (Inspired by|for)\s+/i, '') ?? name, scenario: category, description: clean(line ?? firstProse(text)), triggers: [], dir, main: 'DESIGN.md', files: walk(dir) }
}

function singleFile(section: Section, file: string): Entry {
  const name = file.replace(/\.md$/, '')
  const fm = frontMatter(read(`${ROOT[section]}/${file}`))
  return { id: `${section}/${name}`, section, name, title: firstHeading(fm.body) ?? name, description: clean(fm.description ?? firstProse(fm.body)), triggers: [], dir: ROOT[section], main: file, files: [file] }
}

let INDEX: Entry[] | null = null

export function libraryIndex(): Entry[] {
  if (INDEX) return INDEX
  const out: Entry[] = []
  for (const s of [...TEMPLATE_SECTIONS, 'skills', 'examples', 'atoms'] as const) for (const n of subdirs(ROOT[s])) out.push(...[template(s, n)].filter((e): e is Entry => !!e))
  for (const n of subdirs(ROOT['design-systems'])) out.push(...[designSystem(n)].filter((e): e is Entry => !!e))
  for (const s of ['craft', 'rules'] as const)
    for (const f of fs.readdirSync(path.join(SRC, ROOT[s])).filter((n) => n.endsWith('.md') && n !== 'README.md' && n !== 'FUTURE_SECTIONS.md').sort()) out.push(singleFile(s, f))
  // The prototype and website profile ships its phone shells and layout primitives beside it.
  const profile = out.find((e) => e.id === 'rules/profile-prototype')
  if (profile) profile.files = [profile.main, ...walk(ROOT.rules, 'prototype-frames')]
  INDEX = out
  return out
}

export function findEntry(id: string): Entry {
  const e = libraryIndex().find((x) => x.id === id || (!id.includes('/') && x.name === id))
  if (!e) throw new Error(`Nothing is called "${id}". find_templates lists them by id, such as prototype/web-prototype, website/saas-landing or design-systems/linear-app.`)
  return e
}

/**
 * Entries matching a request, best first: the more of the query's words an entry has (in its name, title or
 * triggers; then in its category and description), the higher. An entry with none of them is left out.
 */
export function searchLibrary(opts: { section?: Section; query?: string; limit?: number }) {
  const words = (opts.query ?? '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1)
  const scored = libraryIndex()
    .filter((e) => !opts.section || e.section === opts.section)
    .map((e) => {
      if (!words.length) return { e, score: 0 }
      const strong = `${e.name} ${e.title} ${e.triggers.join(' ')}`.toLowerCase()
      const weak = `${e.scenario ?? ''} ${e.description}`.toLowerCase()
      let score = 0
      for (const w of words) score += strong.includes(w) ? 3 : weak.includes(w) ? 1 : 0
      return { e, score: score || -1 }
    })
    .filter((x) => x.score >= 0)
    .sort((a, b) => b.score - a.score)
  return { total: scored.length, entries: scored.slice(0, opts.limit ?? 40).map((x) => x.e) }
}

/** The design systems by their category, a line each: what an agent picks from without searching. */
export function designSystemList(): string {
  const groups = new Map<string, Entry[]>()
  for (const e of libraryIndex().filter((x) => x.section === 'design-systems')) {
    const c = e.scenario ?? 'Other'
    groups.set(c, [...(groups.get(c) ?? []), e])
  }
  return [...groups.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([c, list]) => `### ${c}\n\n${list.map((e) => `- \`${e.id}\`: ${e.description.length > 110 ? `${e.description.slice(0, 107)}…` : e.description}`).join('\n')}`)
    .join('\n\n')
}

const TEXT = /\.(md|html?|css|js|mjs|cjs|ts|tsx|jsx|json|svg|txt|py|ya?ml|csv|xml)$/i

/** A file of an entry, if it is text (pictures and fonts are listed, not read). */
export function entryFile(e: Entry, rel: string): string {
  if (!e.files.includes(rel)) throw new Error(`${e.id} has no file "${rel}". Its files: ${e.files.slice(0, 60).join(', ')}${e.files.length > 60 ? ', …' : ''}.`)
  if (!TEXT.test(rel)) throw new Error(`${rel} is not a text file (pictures and fonts are listed, not read).`)
  return read(`${e.dir}/${rel}`)
}

export const fileSize = (e: Entry, rel: string) => fs.statSync(path.join(SRC, e.dir, rel)).size
export const isTextFile = (rel: string) => TEXT.test(rel)

export function sectionCounts() {
  const counts = Object.fromEntries(SECTIONS.map((s) => [s, 0])) as Record<Section, number>
  for (const e of libraryIndex()) counts[e.section]++
  return counts
}

// Only a real seed: a template's example.html is someone else's finished page (its sample content, its language), never what a new item starts as.
const SEED_FILES = ['assets/template.html', 'references/template.html']
const SEED_PATH = /^[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/
const SEED_SIDE = /\.(css|js|mjs|svg|json)$/i

/**
 * The files a page or report starts from when made from a template: its starter page (assets/template.html)
 * as index.html, and the CSS, JavaScript, SVG and JSON beside that page at the
 * same relative paths, so what it links still resolves.
 */
export function templateFiles(id: string): { files: Record<string, string>; from: string; entry: Entry } {
  const e = findEntry(id)
  const start = SEED_FILES.find((f) => e.files.includes(f))
  if (!start) throw new Error(`${e.id} has no page to start from (no assets/template.html).`)
  const base = start.includes('/') ? `${path.dirname(start)}/` : ''
  const files: Record<string, string> = { 'index.html': entryFile(e, start) }
  for (const f of e.files) {
    if (!f.startsWith(base) || f === start || !SEED_SIDE.test(f) || f.endsWith('open-design.json') || f.endsWith('template.json')) continue
    const rel = f.slice(base.length)
    if (!SEED_PATH.test(rel) || rel.startsWith('references/') || fileSize(e, f) > 400 * 1024) continue
    files[rel] = entryFile(e, f)
  }
  return { files, from: start, entry: e }
}

/**
 * The copied texts under Artifacts' name: what an agent reads says Artifacts, since the design skills,
 * templates and systems are Artifacts' own now (their origin and licence are in OPENDESIGN-NOTICE.md).
 */
export const ours = (text: string) =>
  text
    // Authoring notes about a skill's own front matter are for whoever writes skills, not for a build.
    .replace(/^.*`od:` front-matter block.*\n/gm, '')
    .replace(/[Bb]efore emitting `<artifact>`/g, (m) => (m[0] === 'B' ? 'Before handing over' : 'before handing over'))
    .replace(/ ?Stop after `<\/artifact>`\./g, '')
    .replace(/\(?The daemon's `lint-artifact`(?: linter)?/g, (m) => `${m.startsWith('(') ? '(' : ''}\`lint_page\``)
    .replace(/the daemon's `lint-artifact`(?: linter)?/g, '`lint_page`')
    .replace(/`apps\/daemon\/src\/lint-artifact\.ts`/g, '`lint_page`')
    .replace(/Open ?Design's/g, "Artifacts'")
    .replace(/Open ?Design/g, 'Artifacts')
    .replace(/\bOD Next\b/g, 'Artifacts')
    .replace(/\bOD\b(?![_-])/g, 'Artifacts')

/** The side files a template's workflow starts from, in the order to read them. */
const START_FILES = ['assets/template.html', 'references/template.html', 'references/layouts.md', 'references/themes.md', 'references/components.md']

/**
 * A template's guide, from its folder: its skill (the workflow), its checklist, and its files by name. The
 * skill's "output" section, written for another app's chat markup, says where the result goes here.
 */
export function templateGuide(e: Entry): string {
  const text = entryFile(e, 'SKILL.md')
  const front = /^---\n[\s\S]*?\n---\n?/.exec(text)
  const output = `The finished page is the item's \`index.html\`, written with \`create_page\` and \`edit_page\`, in steps. Then one short summary of what now exists, with its link.`
  const body = (front ? text.slice(front[0].length) : text)
    .trim()
    .replace(/^## Output contract\n[\s\S]*?(?=^## |(?![\s\S]))/m, `## Output\n\n${output}\n\n`)
    .replace(/^(#{2,4} (?:Step \d+ — )?)Emit the artifact[^\n]*\n[\s\S]*?(?=^#{2,4} |(?![\s\S]))/m, (_m, head: string) => `${head}Hand over\n\n${output}\n\n`)
    .replace(/```[a-z]*\n<artifact[^\n]*\n[\s\S]*?<\/artifact>\n```/g, '(the page: `index.html`)')
  const start = START_FILES.filter((f) => e.files.includes(f))
  const craft = craftOf(e)
  const rules = ['rules/design-rules', ...craft.map((c) => `craft/${c}`)]
  const read = [...start, ...(e.files.includes('example.html') ? ['example.html'] : [])]
  const lines = [
    `# ${e.title} (${e.id})`,
    '',
    '## Read these before you write: three calls, in this order',
    '',
    'The page is designed from these files, not from your own head. Write no HTML until all three are read, however short the request.',
    '',
    `1. **Its rules.** \`read_library\` with \`ids: ${JSON.stringify(rules)}\`. The design rules every page meets${craft.length ? ' and the craft rules this template is built to' : ''}; the page is held to all of them.`,
    '2. **One design system.** Pick it from `guide` topic "design-systems", then `read_library` with its id and `paths: ["tokens.css"]` (its DESIGN.md comes with it). Pick for this subject and its reader. The space\'s brand replaces its accent color and font families only when the work speaks as that organisation.',
    read.length
      ? `3. **Its design.** \`read_library\` with \`id: "${e.id}"\`, \`main: false\`, \`paths: ${JSON.stringify(read)}\`.${start.length ? ' The seed holds the styles and class system you write with; the layouts are the skeletons to use.' : ''}${e.files.includes('example.html') ? ' `example.html` is a finished page of this template: take its components, its class system and its level of finish. Its words, numbers, language and the order of its page are a sample, not yours.' : ''}`
      : '3. **Its design** is the workflow below; this template has no example file.',
    '',
    `Then build the page one part at a time, as guide topic "${e.section}" says (step 5): the first call carries the design system's whole \`:root\` block, pasted as it is.`,
    '',
    `All its files (\`read_library\` "${e.id}" with \`paths\`): ${e.files.filter((f) => isTextFile(f)).slice(0, 40).map((f) => `\`${f}\``).join(', ')}.`,
    '',
    '## Its workflow',
    '',
    body.trim(),
  ]
  if (e.files.includes('references/checklist.md')) lines.push('', '## Checklist (before you hand over: every P0 passes)', '', entryFile(e, 'references/checklist.md').trim())
  return ours(lines.join('\n'))
}

/** The craft rules a template's skill asks for (its \`od.craft.requires\`), in its order; ones not in the library are left out. */
export function craftOf(e: Entry): string[] {
  if (e.main !== 'SKILL.md') return []
  const front = /^---\n([\s\S]*?)\n---/.exec(entryFile(e, 'SKILL.md'))?.[1] ?? ''
  const inline = /^\s+craft:\s*\n\s+requires:\s*\[([^\]]*)\]/m.exec(front)
  const block = /^\s+craft:\s*\n\s+requires:\s*\n((?:\s+-\s*.+\n?)+)/m.exec(front)
  const names = inline ? inline[1].split(',') : block ? block[1].split('\n').map((l) => l.replace(/^\s*-\s*/, '')) : []
  const have = new Set(libraryIndex().filter((x) => x.section === 'craft').map((x) => x.name))
  return [...new Set(names.map((n) => n.trim().replace(/^["']|["']$/g, '').toLowerCase()).filter((n) => have.has(n)))]
}

const TOKEN = /(--[a-z0-9-]+)\s*:\s*([^;}]+)[;}]/gi
const tokensOf = (css: string) => {
  const out = new Map<string, string>()
  for (const m of css.matchAll(TOKEN)) if (!out.has(m[1])) out.set(m[1], m[2].trim().toLowerCase().replace(/\s+/g, ' '))
  return out
}
let SYSTEM_TOKENS: Array<{ id: string; tokens: Map<string, string> }> | null = null

/**
 * Which design system a page wears, by its tokens: the system most of whose tokens.css (name and value) is in
 * the page's CSS, and how much of it. A page wearing none of them has made its look up.
 */
export function designSystemOf(css: string): { id: string; have: number; of: number } | null {
  SYSTEM_TOKENS ??= libraryIndex()
    .filter((e) => e.section === 'design-systems' && e.files.includes('tokens.css'))
    .map((e) => ({ id: e.id, tokens: tokensOf(entryFile(e, 'tokens.css')) }))
    .filter((x) => x.tokens.size >= 8)
  const page = tokensOf(css)
  let best: { id: string; have: number; of: number } | null = null
  for (const sys of SYSTEM_TOKENS) {
    let have = 0
    for (const [name, value] of sys.tokens) if (page.get(name) === value) have++
    if (!best || have / sys.tokens.size > best.have / best.of) best = { id: sys.id, have, of: sys.tokens.size }
  }
  return best && best.have >= 4 ? best : null
}

/** The templates of a kind, one line each: what a main guide ends with. */
export function templateList(section: (typeof TEMPLATE_SECTIONS)[number]): string {
  return libraryIndex()
    .filter((e) => e.section === section)
    .map((e) => `- \`${e.id}\`: ${ours(e.description.length > 170 ? `${e.description.slice(0, 167)}…` : e.description)}`)
    .join('\n')
}

