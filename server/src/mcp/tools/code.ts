/**
 * Code items (files people read, edit live and review) and working pages (HTML, CSS and
 * JavaScript that run in the space): make one, read it, change it, see its versions and diffs,
 * and run a page to see it working.
 */
import { z } from 'zod'
import { type CodeEdit, editDiff, editFiles, readFiles, restoreFiles } from '../../code/files.ts'
import { composedPage, renderPage } from '../../code/page.ts'
import { type Files, latestVersion, listVersions, unifiedDiff, versionFiles } from '../../code/versions.ts'
import { createCodeItem, createPageItem } from '../../items.ts'
import { reportPage } from '../../reports/report.ts'
import { designChecks, writeGuards } from '../../code/guards.ts'
import { type Item, requireItem, requireSpace } from '../../spaces.ts'
import { expectKind, failure, itemRef, run, type ToolContext, withImages } from '../util.ts'

export const file = z.object({ path: z.string().describe('Where it goes: "src/app.ts", "README.md" (folders with /).'), content: z.string() })
export const edit = z.object({
  op: z.enum(['write', 'replace', 'delete', 'rename']).describe(
    'write (a whole file, made if new), replace (exact text in a file — prefer this for small changes, so people typing elsewhere in the file are untouched), delete, rename.',
  ),
  path: z.string().optional().describe('The file. A page\'s or a report\'s edit without one is to index.html; a code item\'s edit needs it.'),
  content: z.string().optional().describe('write: the whole file.'),
  find: z.string().optional().describe('replace: the exact text now in the file (spaces and line breaks too); include enough lines that it matches once.'),
  replace: z.string().optional().describe('replace: what it becomes.'),
  all: z.boolean().optional().describe('replace: change every match, not just one.'),
  to: z.string().optional().describe('rename: the new path.'),
})
export type EditInput = z.infer<typeof edit>


export function toEdits(given: EditInput[], defaultPath?: string): CodeEdit[] {
  // A page or a report is mostly its index.html: an edit that names no file is to that one.
  const edits = defaultPath ? given.map((e) => (e.path ? e : { ...e, path: defaultPath })) : given
  return edits.map((given, i) => {
    if (!given.path) throw new Error(`Edit ${i + 1} (${given.op}) needs path: the file it is to.`)
    const e = { ...given, path: given.path }
    const at = `Edit ${i + 1} (${e.op} ${e.path})`
    if (e.op === 'write') {
      if (e.content === undefined) throw new Error(`${at} needs content.`)
      return { op: 'write', path: e.path, content: e.content }
    }
    if (e.op === 'replace') {
      if (e.find === undefined || e.replace === undefined) throw new Error(`${at} needs find and replace.`)
      return { op: 'replace', path: e.path, find: e.find, replace: e.replace, all: e.all }
    }
    if (e.op === 'rename') {
      if (!e.to) throw new Error(`${at} needs to (the new path).`)
      return { op: 'rename', path: e.path, to: e.to }
    }
    return { op: 'delete', path: e.path }
  })
}

export const asFiles = (list: Array<{ path: string; content: string }>): Files => {
  const out: Files = {}
  for (const f of list) {
    if (Object.hasOwn(out, f.path)) throw new Error(`${f.path} is given twice.`)
    out[f.path] = f.content
  }
  return out
}

/** Line numbers as `cat -n` shows them: what comment's lines and a person's "line 12" refer to. */
const numbered = (text: string) => text.split('\n').map((line, i) => `${String(i + 1).padStart(5)}| ${line}`).join('\n')

export async function readOut(item: Item, paths?: string[], withNumbers?: boolean) {
  const files = await readFiles(item.id)
  const missing = (paths ?? []).filter((p) => !Object.hasOwn(files, p))
  if (missing.length) throw new Error(`No file ${missing.join(', ')}. Files: ${Object.keys(files).join(', ')}.`)
  const out = Object.entries(files)
    .filter(([p]) => !paths?.length || paths.includes(p))
    .map(([path, content]) => ({ path, lines: content.split('\n').length, content: withNumbers ? numbered(content) : content }))
  return {
    ...itemRef(item),
    version: latestVersion(item.id),
    ...(item.type === 'report'
      ? { guide: 'To build or change it: guide topic "reports" first (the standard look, and the HTML of each block).' }
      : item.type === 'page' && (item.data.design as { kind?: string } | undefined)?.kind
        ? { made_as: (item.data.design as { kind: string }).kind, guide: `To build or change it: guide topic "${(item.data.design as { kind: string }).kind}", and do its steps in order before the first write (a template, its rules, one design system, the template's example).` }
        : {}),
    files: out,
  }
}

export const editAnswer = (item: Item, out: { version: number | null; before: Files; after: Files }, extra: Record<string, unknown> = {}) => ({
  ...itemRef(item),
  version: out.version,
  changed: Object.keys({ ...out.before, ...out.after }).filter((p) => out.before[p] !== out.after[p]),
  diff: editDiff(out.before, out.after),
  ...(item.type === 'page' || item.type === 'report' ? writeGuards(out.before, out.after) : {}),
  ...extra,
})

export function registerCodeTools({ server, actor }: ToolContext) {
  const codeOrPage = (itemId: string, role?: Parameters<typeof requireItem>[2]) => {
    const { item } = requireItem(itemId, actor, role)
    if (item.type !== 'code' && item.type !== 'page' && item.type !== 'report') expectKind(item, 'code')
    return item
  }
  const ofKind = (itemId: string, kind: 'code' | 'page', role?: Parameters<typeof requireItem>[2]) => {
    const { item } = requireItem(itemId, actor, role)
    expectKind(item, kind)
    return item
  }

  // ---- code ----

  server.registerTool(
    'create_code',
    {
      description:
        'Put code in a space for people to read, edit together live and review: one or more files (a script, a module, a config, a small project). People see the files in a code editor, comment on lines, and see each version as a diff. ' +
        'Read guide topic "code" first. To make a web page or small app people can use, use create_page instead.',
      inputSchema: {
        space_id: z.string(),
        title: z.string(),
        files: z.array(file).min(1).max(200),
        message: z.string().optional().describe('What this first version is, as a commit message.'),
      },
    },
    run((a: { space_id: string; title: string; files: Array<{ path: string; content: string }>; message?: string }) => {
      requireSpace(a.space_id, actor, 'edit')
      const item = createCodeItem(a.space_id, actor, a.title, asFiles(a.files), a.message ?? 'Created')
      return { ...itemRef(item), version: 1, files: a.files.map((f) => f.path) }
    }),
  )

  server.registerTool(
    'read_code',
    {
      description:
        'A code item\'s files as they are now, people\'s live edits included, and its version number. Pass paths to read only some; numbered: true puts line numbers in front of each line (what comments on lines refer to).',
      inputSchema: { item_id: z.string(), paths: z.array(z.string()).optional(), numbered: z.boolean().optional() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id, paths, numbered: n }: { item_id: string; paths?: string[]; numbered?: boolean }) => readOut(ofKind(item_id, 'code'), paths, n)),
  )

  server.registerTool(
    'edit_code',
    {
      description:
        'Change a code item\'s files while people may be editing them: everyone with it open sees the change at once, and it becomes a new version with your message (people see it as a diff in History). ' +
        'Read the files first (read_code). Prefer replace with the exact current text for small changes; write a whole file for new files or rewrites. All edits in one call are one version; if one can\'t apply, none do.',
      inputSchema: { item_id: z.string(), message: z.string().describe('What changed and why, as a commit message: "Validate the email before sending".'), edits: z.array(edit).min(1).max(100) },
    },
    run(async ({ item_id, message, edits }: { item_id: string; message: string; edits: EditInput[] }) => {
      const item = ofKind(item_id, 'code', 'edit')
      return editAnswer(item, await editFiles(item, actor, toEdits(edits), message))
    }),
  )

  server.registerTool(
    'code_history',
    {
      description:
        'The versions of a code item, a page or a report (its files), newest first: number, message, who made it (a person or an agent), when, and which files it changed. People\'s typing is grouped into one version per person until they pause for five minutes.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const item = codeOrPage(item_id)
      return { ...itemRef(item), versions: listVersions(item.id).map((v) => ({ ...v, created_at: new Date(v.created_at).toISOString() })) }
    }),
  )

  server.registerTool(
    'code_diff',
    {
      description:
        'A unified diff (as git diff prints it) for a code item, a page or a report: what one version changed (version), or between two versions (from, to; to "now" for the files as they are this moment, people\'s typing included). Pass path for one file.',
      inputSchema: {
        item_id: z.string(),
        version: z.number().int().min(1).optional().describe('What this version changed, against the one before it.'),
        from: z.number().int().min(1).optional(),
        to: z.union([z.number().int().min(1), z.literal('now')]).optional().describe('Default "now".'),
        path: z.string().optional(),
      },
      annotations: { readOnlyHint: true },
    },
    run(async (a: { item_id: string; version?: number; from?: number; to?: number | 'now'; path?: string }) => {
      const item = codeOrPage(a.item_id)
      const at = async (v: number | 'now') => {
        if (v === 'now') return readFiles(item.id)
        const files = versionFiles(item.id, v)
        if (!files) throw new Error(`There is no version ${v} (code_history lists them; the last 200 are kept).`)
        return files
      }
      const [fromV, toV] = a.version ? [a.version - 1, a.version] : [a.from, a.to ?? 'now']
      if (fromV === undefined) throw new Error('Give version (what one version changed), or from (and to).')
      const before = fromV === 0 ? {} : await at(fromV)
      const after = await at(toV)
      const diff = unifiedDiff(before, after, { from: fromV === 0 ? 'empty' : `version ${fromV}`, to: toV === 'now' ? 'now' : `version ${toV}` }, a.path)
      return diff || 'No differences.'
    }),
  )

  server.registerTool(
    'code_restore',
    {
      description: 'Put a code item\'s, a page\'s or a report\'s files back as they were in a version. It becomes a new version ("Restored version N"); nothing is lost — the versions after it stay in the history.',
      inputSchema: { item_id: z.string(), version: z.number().int().min(1) },
    },
    run(async ({ item_id, version }: { item_id: string; version: number }) => {
      const item = codeOrPage(item_id, 'edit')
      const out = await restoreFiles(item, actor, version, item.type === 'page' || item.type === 'report' ? ['index.html'] : [])
      return out.version === null ? { ...itemRef(item), note: `The files are already as they were in version ${version}.` } : editAnswer(item, out)
    }),
  )

  // ---- pages ----

  server.registerTool(
    'create_page',
    {
      description:
        'Make a working web page in a space: HTML, CSS and JavaScript that run when people open it — a calculator, a quiz, a tracker, an interactive chart, a game, a simulation, custom 3D, generative art. People use it live, see its code, comment on a part of it or a line, and see each version as a diff. ' +
        'Give index.html (where it starts); put CSS and JavaScript in it or in files beside it (style.css, app.js) that it links. It runs in a sandbox: no localStorage or cookies, and nothing from Artifacts; libraries load from a CDN by full URL. ' +
        'A prototype (a product or app people click through) or a website (a landing page, a site, pricing, docs, an article): before its first write, do the steps of guide topic "prototype" or "website" in order: a template\'s guide, its rules, one design system read whole, the template\'s example. It is never designed without them, however short or simple the request. Anything else: guide topic "pages", and page-design, page-games, page-3d, page-simulations or page-art for what it is. ' +
        'A prototype or a website is built one part at a time: give its head, the design system\'s whole :root block, its styles and first finished part; edit_page adds the rest, a part a call. ' +
        ' Run it with render_page and lint_page once it is whole.',
      inputSchema: {
        space_id: z.string(),
        title: z.string(),
        kind: z.enum(['prototype', 'website']).optional().describe('When it is one: kept on the page, so whoever changes it later reads the right guide.'),
        html: z.string().describe('index.html: a whole document. For a large page, its head, styles and first finished part; edit_page adds the rest.'),
        files: z.array(file).max(50).optional().describe('Files beside it: CSS, JavaScript, JSON, SVG.'),
        message: z.string().optional(),
      },
    },
    run((a: { space_id: string; title: string; kind?: 'prototype' | 'website'; html: string; files?: Array<{ path: string; content: string }>; message?: string }) => {
      requireSpace(a.space_id, actor, 'edit')
      const files = asFiles([{ path: 'index.html', content: a.html }, ...(a.files ?? [])])
      const item = createPageItem(a.space_id, actor, a.title, files, a.message ?? 'Created', a.kind ? { design: { kind: a.kind } } : {})
      return {
        ...itemRef(item),
        version: 1,
        files: Object.keys(files),
        next: 'Review it, then one render_page (errors, layout at both widths, the whole page) and lint_page.',
      }
    }),
  )

  server.registerTool(
    'read_page',
    {
      description: 'A working page\'s files (index.html and the files beside it) as they are now, people\'s live edits included, and its version number. numbered: true puts line numbers in front of each line.',
      inputSchema: { item_id: z.string(), paths: z.array(z.string()).optional(), numbered: z.boolean().optional() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id, paths, numbered: n }: { item_id: string; paths?: string[]; numbered?: boolean }) => readOut(ofKind(item_id, 'page'), paths, n)),
  )

  server.registerTool(
    'edit_page',
    {
      description:
        'Change a working page\'s files while people may be using or editing it (a prototype or a website, when it is still empty or is being redesigned: first the steps of guide topic "prototype" or "website", in order — a template\'s guide, its rules, one design system, the template\'s example — then one part a call): everyone with it open gets the new page at once, and it becomes a new version with your message. Same edits as edit_code (replace exact text, write a whole file, delete, rename); index.html stays. Run it with render_page after.',
      inputSchema: { item_id: z.string(), message: z.string().describe('What changed, as a commit message.'), edits: z.array(edit).min(1).max(100) },
    },
    run(async ({ item_id, message, edits }: { item_id: string; message: string; edits: EditInput[] }) => {
      const item = ofKind(item_id, 'page', 'edit')
      const list = toEdits(edits, 'index.html')
      return editAnswer(item, await editFiles(item, actor, list, message, ['index.html']), {})
    }),
  )

  server.registerTool(
    'render_page',
    {
      description:
        'Run a working page as people see it (scripts on) and check all of it in one call: JavaScript errors, console errors and failed requests; its layout at desktop and phone widths, in words (what sticks out of the frame, text cut off, images and fonts that did not load, small tap targets, leftover placeholders); and pictures of the whole page. For a prototype or a website it also gives the anti-slop findings and whether the page wears the space\'s brand or a design system: every must_fix is fixed before you hand over. Call it once the page is built, not after every edit. steps clicks and types through it in order — { click: "#add" }, { type: { selector: "#email", text: "a@b.co" } }, { press: "Enter" }, { scroll: 800 }, { wait: 1000 } — and shows it after them. ' +
        'Fix every JavaScript error before you hand a page over.',
      inputSchema: {
        item_id: z.string(),
        width: z.number().int().min(320).max(1920).optional().describe('The width the pictures are taken at. Default 1280. The layout is checked at this width and at a phone\'s (390) either way.'),
        height: z.number().int().min(320).max(1600).optional().describe('Default 800.'),
        from_y: z.number().int().min(0).optional().describe('Where the pictures start, in px from the top (default 0). A call shows the whole page, up to eight screens; a longer page says where to continue.'),
        pictures: z.boolean().optional().describe('false: errors and layout findings only, no pictures. For re-checking after a fix.'),
        steps: z
          .array(
            z.object({
              click: z.string().optional().describe('A CSS selector to click.'),
              type: z.object({ selector: z.string(), text: z.string() }).optional(),
              press: z.string().optional().describe('A key: "Enter", "Escape", "ArrowDown".'),
              scroll: z.number().optional().describe('Scroll to this y.'),
              wait: z.number().max(5000).optional().describe('Milliseconds to wait after the step (default 400).'),
            }),
          )
          .max(15)
          .optional(),
      },
      annotations: { readOnlyHint: true },
    },
    async (a: { item_id: string; width?: number; height?: number; from_y?: number; pictures?: boolean; steps?: Array<Record<string, unknown>> }) => {
      try {
        const { item: found } = requireItem(a.item_id, actor)
        // A report is a page with its data: it runs here too, as render_report runs it.
        const item = found.type === 'report' ? found : ofKind(a.item_id, 'page')
        const html = item.type === 'report' ? (await reportPage(item, actor)).html : composedPage(await readFiles(item.id), item.space_id)
        const { images, ...facts } = await renderPage(item, { ...a, html })
        return withImages({ ...itemRef(item), ...facts, ...designChecks(item, html) }, images)
      } catch (err) {
        return failure(err)
      }
    },
  )
}
