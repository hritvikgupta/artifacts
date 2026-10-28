/**
 * Designs, kept the way Claude's Design canvas keeps them: a canvas index (`canvas.json`: where each
 * artboard sits), a design system (`tokens.json`), components (`components/<Name>.html`) and one
 * static HTML file per artboard. Every file has a version; a write names the version it was based on
 * and is refused when someone saved that file since, so an agent never overwrites a person's edit it
 * has not seen (and people's editors replay their own edits on the newer file).
 */
import { HTTPException } from 'hono/http-exception'
import { JSDOM } from 'jsdom'
import {
  type Board, boardSpan, type CanvasIndex, compose, type ComposeContext, type ComposeNote, componentName, COMPONENTS_DIR, INDEX,
  TOKENS, type Viewport,
} from '../../../shared/design-compose.ts'
import { elementText } from '../../../shared/element-text.ts'
import type { Actor } from '../auth.ts'
import { db, now } from '../db.ts'
import { emitSpace } from '../events.ts'
import { type Item, markItemEdited } from '../spaces.ts'
import { inlineImages } from '../assets/images.ts'
import { familiesIn, fontHref, googleFamily } from './fonts.ts'
import { iconsIn } from './icons.ts'
import { type BuiltTokens, buildTokens, STARTER_TOKENS } from './tokens.ts'

export { INDEX, TOKENS, type Board, type CanvasIndex }

db.exec(`
CREATE TABLE IF NOT EXISTS design_files (
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  content TEXT NOT NULL,
  version INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT,
  updated_agent TEXT,
  PRIMARY KEY (item_id, path)
);
CREATE TABLE IF NOT EXISTS design_file_versions (
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  version INTEGER NOT NULL,
  content TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by TEXT,
  updated_agent TEXT,
  PRIMARY KEY (item_id, path, version)
);`)

export type DesignFile = { path: string; content: string; version: number; updated_at: number; updated_by: string | null; updated_agent: string | null }
export type BoardPatch = Partial<Omit<Board, 'viewports'>> & { viewports?: Viewport[] }
export type FileWrite = { path: string; content: string | null; base: number | null; board?: BoardPatch }

const HTML_PATH = /^(components\/)?[A-Za-z0-9_][A-Za-z0-9_.-]{0,80}\.html$/
const KEEP_VERSIONS = 100
const MAX_FILE = 2 * 1024 * 1024
const GAP = 80
const GENERIC = new Set([
  'serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded',
  'emoji', 'math', 'fangsong', '-apple-system', 'blinkmacsystemfont', 'inherit', 'initial', 'unset', 'revert', 'arial', 'helvetica',
  'helvetica neue', 'georgia', 'times new roman', 'times', 'courier new', 'courier', 'verdana', 'tahoma', 'trebuchet ms', 'segoe ui',
  'menlo', 'monaco', 'consolas', 'sf pro text', 'sf pro display', 'sf mono', 'apple color emoji', 'segoe ui emoji',
])

const parse = (html: string) => new JSDOM(html).window.document

export function listFiles(itemId: string): DesignFile[] {
  return db.prepare('SELECT path, content, version, updated_at, updated_by, updated_agent FROM design_files WHERE item_id = ? ORDER BY path').all(itemId) as DesignFile[]
}

function current(itemId: string, path: string) {
  return db.prepare('SELECT content, version FROM design_files WHERE item_id = ? AND path = ?').get(itemId, path) as { content: string; version: number } | undefined
}

export function readIndex(itemId: string): CanvasIndex {
  const row = current(itemId, INDEX)
  return row ? (JSON.parse(row.content) as CanvasIndex) : { v: 1, title: '', boards: {}, order: [] }
}

const bad = (message: string) => new HTTPException(400, { message })

function checkBoard(path: string, b: BoardPatch) {
  const num = (v: unknown, name: string, min: number, max: number) => {
    if (v === undefined) return
    if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw bad(`${path}: ${name} must be a number from ${min} to ${max}.`)
  }
  num(b.w, 'w', 40, 8000)
  num(b.h, 'h', 40, 20000)
  num(b.x, 'x', -100000, 100000)
  num(b.y, 'y', -100000, 100000)
  if (b.kind !== undefined && b.kind !== 'screen' && b.kind !== 'page') throw bad(`${path}: kind is "screen" (fixed size) or "page" (a fluid web page).`)
  if (b.viewports !== undefined) {
    if (!Array.isArray(b.viewports) || b.viewports.length > 4) throw bad(`${path}: viewports is a list of up to 4 {w, h, theme?}.`)
    b.viewports.forEach((v, i) => {
      num(v.w, `viewports[${i}].w`, 240, 4000)
      num(v.h, `viewports[${i}].h`, 40, 20000)
    })
  }
}

async function checkFile(w: FileWrite) {
  if (w.path === INDEX) {
    let idx: CanvasIndex
    try {
      idx = JSON.parse(w.content ?? '{}') as CanvasIndex
    } catch (err) {
      throw bad(`canvas.json is not valid JSON: ${(err as Error).message}`)
    }
    if (typeof idx.boards !== 'object' || !Array.isArray(idx.order)) throw bad('canvas.json needs boards and order.')
    for (const [p, b] of Object.entries(idx.boards)) checkBoard(p, b)
    return
  }
  if (w.path === TOKENS) {
    if (w.content === null) return
    try {
      await buildTokens(w.content)
    } catch (err) {
      throw bad(`tokens.json:\n${(err as Error).message}`)
    }
    return
  }
  if (!HTML_PATH.test(w.path)) throw bad(`"${w.path}" is not a valid file name: an artboard is Name.html, a component components/Name.html (letters, digits, _ . -).`)
  if (w.board) checkBoard(w.path, w.board)
  if (w.content === null) return
  if (w.content.length > MAX_FILE) throw new HTTPException(413, { message: `${w.path} is over 2 MB.` })
  if (/<script[\s>]/i.test(w.content)) throw bad(`${w.path}: designs are static HTML and CSS; remove <script>.`)
  const unsafe = activeContent(w.content)
  if (unsafe) throw bad(`${w.path}: ${unsafe}`)
  if (componentName(w.path)) {
    const doc = parse(w.content)
    const root = doc.body.firstElementChild
    if (!root) throw bad(`${w.path}: a component's <body> holds its root element (the part instances render).`)
    const props = root.getAttribute('data-props')
    if (props) {
      let parsed: Record<string, unknown>
      try {
        parsed = JSON.parse(props) as Record<string, unknown>
      } catch (err) {
        throw bad(`${w.path}: data-props on the root is not valid JSON: ${(err as Error).message}`)
      }
      const reserved = Object.keys(parsed).filter((k) => ['name', 'style', 'class', 'id'].includes(k) || k.startsWith('data-'))
      if (reserved.length) throw bad(`${w.path}: ${reserved.map((k) => `"${k}"`).join(', ')} cannot be a prop — instances use name, style, class, id and data-* themselves. Rename it (e.g. "title").`)
    }
  }
}

/**
 * Event handlers (onclick=…) and javascript: URLs anywhere in a design, found by reading the page, not
 * by pattern: an <x-component>'s attributes are its props (onAccent="true" is a value), so they are
 * checked only for javascript: links, which a template could place in an href.
 */
export function activeContent(html: string): string | null {
  const doc = parse(html)
  const scan = (root: ParentNode): string | null => {
    for (const el of root.querySelectorAll('*')) {
      for (const a of el.attributes) {
        const instance = el.tagName === 'X-COMPONENT'
        if (!instance && /^on/i.test(a.name)) return `<${el.tagName.toLowerCase()} ${a.name}="…">: designs are static, so event handlers are not allowed.`
        if (/^\s*javascript:/i.test(a.value) && (instance || ['href', 'src', 'action', 'formaction', 'xlink:href'].includes(a.name))) {
          return `<${el.tagName.toLowerCase()} ${a.name}="javascript:…">: no javascript: links.`
        }
      }
      if (el.tagName === 'TEMPLATE') {
        const inner = scan((el as HTMLTemplateElement).content)
        if (inner) return inner
      }
    }
    return null
  }
  return scan(doc)
}

/** Puts a new board where it does not overlap: artboards in a row to the right, components in a column to the left. */
function place(index: CanvasIndex, path: string, b: { w: number; h: number; viewports?: Viewport[] }) {
  const entries = Object.entries(index.boards)
  if (componentName(path)) {
    const comps = entries.filter(([p]) => componentName(p))
    const bottom = comps.length ? Math.max(...comps.map(([, c]) => c.y + c.h)) + GAP + 40 : 0
    return { x: -(b.w + 160), y: bottom }
  }
  const boards = entries.filter(([p]) => !componentName(p))
  return { x: boards.length ? Math.max(...boards.map(([, c]) => c.x + boardSpan(c))) + GAP : 0, y: 0 }
}

/** The canvas after these writes: deleted files leave it, new files and board settings join it. */
function mergeIndex(itemId: string, title: string, base: CanvasIndex | null, writes: FileWrite[]) {
  const index: CanvasIndex = structuredClone(base ?? readIndex(itemId))
  index.title ||= title
  let changed = false
  for (const w of writes) {
    if (!HTML_PATH.test(w.path)) continue
    if (w.content === null) {
      if (index.boards[w.path]) {
        delete index.boards[w.path]
        index.order = index.order.filter((p) => p !== w.path)
        changed = true
      }
      continue
    }
    const had = index.boards[w.path]
    if (had && !w.board) continue
    const fallback = componentName(w.path) ? { w: 480, h: 320 } : { w: 1440, h: 900, kind: 'page' as const }
    const merged = { ...fallback, ...had, ...w.board } as Board
    if (merged.kind === 'screen' || componentName(w.path)) delete merged.viewports
    if (typeof w.board?.x !== 'number' || typeof w.board?.y !== 'number') {
      if (!had) Object.assign(merged, place(index, w.path, merged))
    }
    for (const k of Object.keys(merged) as Array<keyof Board>) if (merged[k] === undefined || merged[k] === null) delete merged[k]
    index.boards[w.path] = merged
    if (!index.order.includes(w.path)) index.order.push(w.path)
    changed = true
  }
  index.order = index.order.filter((p) => index.boards[p])
  for (const p of Object.keys(index.boards)) if (!index.order.includes(p)) index.order.push(p)
  return { index, changed }
}

/**
 * Applies writes all-or-nothing. Any file whose current version differs from its base is stale:
 * nothing is written and the 409 lists those files with what is there now. canvas.json follows
 * along by itself: a new artboard or component joins it (placed, sized from `board`), a deleted one leaves.
 */
export async function writeFiles(item: Item, actor: Actor, writes: FileWrite[]) {
  for (const w of writes) await checkFile(w)
  const stale = writes
    .map((w) => ({ w, cur: current(item.id, w.path) }))
    .filter(({ w, cur }) => (cur?.version ?? null) !== w.base)
    .map(({ w, cur }) => ({ path: w.path, version: cur?.version ?? null, content: cur?.content ?? null }))
  if (stale.length) {
    const names = stale.map((s) => `${s.path} (now version ${s.version ?? 'none'})`).join(', ')
    throw new HTTPException(409, {
      message: `Someone changed ${names} since your version. Read it again and redo your change.`,
      res: Response.json({ error: `Changed since your version: ${names}.`, stale }, { status: 409 }),
    })
  }
  const all = [...writes]
  const explicit = writes.find((w) => w.path === INDEX)
  const { index, changed } = mergeIndex(item.id, item.title, explicit?.content ? (JSON.parse(explicit.content) as CanvasIndex) : null, writes)
  for (const p of index.order) {
    if (!writes.some((w) => w.path === p && w.content !== null) && !current(item.id, p)) throw bad(`canvas.json lists ${p}, but there is no such file. Write it in the same call.`)
  }
  if (explicit) explicit.content = JSON.stringify(index, null, 2)
  else if (changed) all.push({ path: INDEX, content: JSON.stringify(index, null, 2), base: current(item.id, INDEX)?.version ?? null })
  const t = now()
  const results: Array<{ path: string; version: number | null }> = []
  db.transaction(() => {
    for (const w of all) {
      // Every version a write replaces is kept (the newest KEEP_VERSIONS per file), so it can be restored.
      db.prepare(
        `INSERT OR IGNORE INTO design_file_versions (item_id, path, version, content, updated_at, updated_by, updated_agent)
         SELECT item_id, path, version, content, updated_at, updated_by, updated_agent FROM design_files WHERE item_id = ? AND path = ?`,
      ).run(item.id, w.path)
      db.prepare(
        `DELETE FROM design_file_versions WHERE item_id = ? AND path = ? AND version <= (
           SELECT MAX(version) - ? FROM design_file_versions WHERE item_id = ? AND path = ?)`,
      ).run(item.id, w.path, KEEP_VERSIONS, item.id, w.path)
      if (w.content === null) {
        db.prepare('DELETE FROM design_files WHERE item_id = ? AND path = ?').run(item.id, w.path)
        results.push({ path: w.path, version: null })
        continue
      }
      const prior = (db.prepare('SELECT MAX(version) AS v FROM design_file_versions WHERE item_id = ? AND path = ?').get(item.id, w.path) as { v: number | null }).v ?? 0
      const version = Math.max(w.base ?? 0, prior) + 1
      db.prepare(
        `INSERT INTO design_files (item_id, path, content, version, updated_at, updated_by, updated_agent) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(item_id, path) DO UPDATE SET content = excluded.content, version = excluded.version,
           updated_at = excluded.updated_at, updated_by = excluded.updated_by, updated_agent = excluded.updated_agent`,
      ).run(item.id, w.path, w.content, version, t, actor.user.id, actor.agent)
      results.push({ path: w.path, version })
    }
  })()
  markItemEdited(item.id)
  for (const r of results) emitSpace(item.space_id, { type: 'design', itemId: item.id, path: r.path, version: r.version })
  return results
}

export type FileVersion = { version: number; updated_at: number; updated_by: string | null; updated_agent: string | null; size: number; current: boolean }

/** A file's versions, newest first: the current one and every earlier one kept. */
export function fileHistory(itemId: string, path: string): FileVersion[] {
  const rows = db.prepare(
    `SELECT version, updated_at, updated_by, updated_agent, length(content) AS size, 1 AS current FROM design_files WHERE item_id = ? AND path = ?
     UNION ALL
     SELECT version, updated_at, updated_by, updated_agent, length(content) AS size, 0 AS current FROM design_file_versions WHERE item_id = ? AND path = ?
     ORDER BY version DESC`,
  ).all(itemId, path, itemId, path) as Array<Omit<FileVersion, 'current'> & { current: number }>
  return rows.map((r) => ({ ...r, current: !!r.current }))
}

export function fileVersion(itemId: string, path: string, version: number) {
  const row = (db.prepare('SELECT content, version FROM design_files WHERE item_id = ? AND path = ? AND version = ?').get(itemId, path, version) ??
    db.prepare('SELECT content, version FROM design_file_versions WHERE item_id = ? AND path = ? AND version = ?').get(itemId, path, version)) as { content: string; version: number } | undefined
  if (!row) throw new HTTPException(404, { message: `${path} has no version ${version}. See its history for the versions kept.` })
  return row
}

/** Writes an earlier version's content back as the newest version (same stale-write rule as any write). */
export async function restoreVersion(item: Item, actor: Actor, path: string, version: number, base: number) {
  const old = fileVersion(item.id, path, version)
  return writeFiles(item, actor, [{ path, content: old.content, base }])
}

/** What compose needs for this design: built tokens, fonts to load, components, icons. */
export async function designContext(itemId: string, files = listFiles(itemId)) {
  const tokensFile = files.find((f) => f.path === TOKENS)
  let built: BuiltTokens | null = null
  let tokenProblem: string | null = null
  if (tokensFile) {
    try {
      built = await buildTokens(tokensFile.content)
    } catch (err) {
      tokenProblem = (err as Error).message
    }
  }
  const html = files.filter((f) => f.path.endsWith('.html'))
  const components = Object.fromEntries(html.filter((f) => componentName(f.path)).map((f) => [componentName(f.path)!, f.content]))
  const families = [...(built?.families ?? []), ...html.flatMap((f) => familiesIn(f.content))]
  const ctx: ComposeContext = { tokensCss: built?.css ?? '', fontHref: fontHref(families), components, icons: iconsIn(html.map((f) => f.content)) }
  return { ctx, built, tokenProblem }
}

/** Quick checks without rendering: missing components or icons, props without values, fonts nobody has. */
export async function lintFiles(itemId: string, paths: string[]) {
  const files = listFiles(itemId)
  const { ctx, built, tokenProblem } = await designContext(itemId, files)
  const out: Record<string, ComposeNote[]> = {}
  if (tokenProblem) out[TOKENS] = [{ level: 'error', message: tokenProblem }]
  for (const f of files.filter((x) => paths.includes(x.path) && x.path.endsWith('.html'))) {
    const notes = compose(parse(f.content), ctx, parse)
    for (const fam of familiesIn(f.content)) {
      if (fam.startsWith('var(') || GENERIC.has(fam.toLowerCase()) || googleFamily(fam) || built?.families.includes(fam)) continue
      notes.push({ level: 'warning', message: `Font "${fam}" is not a Google Fonts family, so it is not loaded; people see a fallback unless they have it installed.` })
    }
    if (notes.length) out[f.path] = notes
  }
  if (paths.includes(TOKENS)) {
    for (const fam of new Set(built?.families ?? [])) {
      if (!GENERIC.has(fam.toLowerCase()) && !googleFamily(fam)) (out[TOKENS] ??= []).push({ level: 'warning', message: `Font "${fam}" in tokens is not a Google Fonts family, so it is not loaded.` })
    }
  }
  return out
}

/** One artboard as a standalone page: system CSS, fonts, components and icons written in. */
export async function composedPage(item: Item, path: string, opts: { theme?: string | null; inlineImages?: boolean; forExport?: boolean } = {}) {
  const files = listFiles(item.id)
  const file = files.find((f) => f.path === path && f.path.endsWith('.html'))
  if (!file) return null
  const { ctx } = await designContext(item.id, files)
  const doc = parse(file.content)
  // Instances are flattened: renders and exports are read, not edited, so the HTML is what it means.
  const notes = compose(doc, ctx, parse, opts.theme ?? readIndex(item.id).boards[path]?.theme ?? null, true)
  if (opts.forExport) {
    for (const el of [doc.documentElement, ...doc.querySelectorAll('*')]) {
      for (const a of [...el.attributes]) if (a.name === 'data-folio-instance' || a.name === 'data-folio-host') el.removeAttribute(a.name)
    }
  }
  const html = `<!doctype html>\n${doc.documentElement.outerHTML}\n`
  return { html: opts.inlineImages ? inlineImages(html, item.space_id) : html, notes }
}

export type NewBoard = { name?: string; html: string; width: number; height: number; kind?: 'screen' | 'page'; viewports?: Viewport[]; theme?: string }

const fileStem = (name: string, fallback: string) =>
  name.replace(/\.html$/, '').replace(/[^A-Za-z0-9_.-]+/g, '-').replace(/^[^A-Za-z0-9_]+/, '').slice(0, 80) || fallback

/** Writes a new design's first files: its system, components, then artboards in a row, 80 px apart. */
export async function createDesign(
  item: Item, actor: Actor,
  input: { boards: NewBoard[]; components?: Array<{ name: string; html: string; width?: number; height?: number }>; tokens?: unknown },
) {
  const writes: FileWrite[] = [{ path: TOKENS, content: `${JSON.stringify(input.tokens ?? STARTER_TOKENS, null, 2)}\n`, base: null }]
  for (const c of input.components ?? []) {
    writes.push({ path: `${COMPONENTS_DIR}${fileStem(c.name, 'Component')}.html`, content: c.html, base: null, board: { w: c.width ?? 480, h: c.height ?? 320, title: c.name } })
  }
  input.boards.forEach((b, i) => {
    const stem = fileStem(b.name ?? (i === 0 ? 'Main' : `Board-${i + 1}`), `Board-${i + 1}`)
    writes.push({
      path: `${stem}.html`, content: b.html, base: null,
      board: { w: b.width, h: b.height, title: b.name, kind: b.kind ?? (b.width >= 1024 ? 'page' : 'screen'), viewports: b.viewports, theme: b.theme },
    })
  })
  const seen = new Set<string>()
  for (const w of writes) {
    if (seen.has(w.path)) throw bad(`Two files would be named ${w.path}; give them different names.`)
    seen.add(w.path)
  }
  return writeFiles(item, actor, writes)
}

export function starterBoard(title: string) {
  const safe = title.replace(/[<&>]/g, '')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${safe}</title>
<style>body{margin:0;background:var(--color-bg);color:var(--color-ink)}</style>
</head>
<body>
<main style="box-sizing: border-box; min-height: 900px; padding: 96px 64px; display: flex; flex-direction: column; align-items: center; gap: 20px; text-align: center">
<h1 class="text-display" style="margin: 0">${safe}</h1>
<p class="text-body" style="margin: 0; color: var(--color-muted)">Select any element to style it, or ask your agent to design this screen.</p>
<a href="#" class="text-small" style="display: inline-block; padding: 12px 22px; border-radius: var(--radius-md); background: var(--color-accent); color: var(--color-on-accent); text-decoration: none">Get started</a>
</main>
</body>
</html>
`
}

/** The element a CSS selector picks in one artboard: its child-index path from <body> and a label. */
export function elementIn(html: string, selector: string) {
  const document = parse(html)
  let el: Element | null
  try {
    el = document.querySelector(selector)
  } catch {
    throw bad(`"${selector}" is not a valid CSS selector.`)
  }
  if (!el || !document.body.contains(el) || el === document.body) throw bad(`No element matches "${selector}".`)
  const steps: number[] = []
  for (let n: Element = el; n !== document.body; n = n.parentElement!) steps.unshift([...n.parentElement!.children].indexOf(n))
  const classes = [...el.classList].map((c) => `.${c}`).join('')
  const text = elementText(el).slice(0, 40)
  return { path: steps.join('/'), label: `${el.tagName.toLowerCase()}${classes}${text ? ` “${text}”` : ''}` }
}

