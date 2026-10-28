/** Designs: a canvas of artboards on a design system, components, icons and images, with render-and-check. */
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { COMPONENTS_DIR } from '../../../../shared/design-compose.ts'
import { designContext, fileHistory, fileVersion, INDEX, lintFiles, listFiles, readIndex, restoreVersion, TOKENS, writeFiles } from '../../design/design.ts'
import { db } from '../../db.ts'
import { type EditOp, editHtml, editTokens } from '../../design/edit.ts'
import { findFonts, fontsStatus } from '../../design/fonts.ts'
import { searchIcons } from '../../design/icons.ts'
import { framesOf, renderFrame } from '../../design/render.ts'
import { createDesignItem, itemUrl } from '../../items.ts'
import { requireItem, requireSpace } from '../../spaces.ts'
import { expectKind, failure, itemRef, PUBLIC_URL, run, type ToolContext } from '../util.ts'

const MAX_RENDER_IMAGES = 10
const userName = (id: string) => (db.prepare('SELECT name FROM users WHERE id = ?').get(id) as { name: string } | undefined)?.name ?? null

export function registerDesignTools({ server, actor }: ToolContext) {

  const viewportSchema = z.object({
    w: z.number().int().min(240).max(4000),
    h: z.number().int().min(40).max(20000),
    theme: z.string().optional().describe('"dark" shows the tokens\' dark values'),
  })
  const boardPatch = z.object({
    w: z.number().int().min(40).max(8000).optional(),
    h: z.number().int().min(40).max(20000).optional(),
    x: z.number().optional(),
    y: z.number().optional(),
    title: z.string().optional(),
    kind: z.enum(['screen', 'page']).optional(),
    theme: z.string().optional(),
    viewports: z.array(viewportSchema).max(4).optional(),
  }).describe('Where and how the file shows on the canvas. New files are placed for you; give w, h and kind.')
  const boardSchema = z.object({
    name: z.string().optional().describe('Artboard name; its file becomes <name>.html'),
    html: z.string().describe('The whole artboard file (see guide topic "design"): static HTML and CSS, look in inline styles, system values as var(--…).'),
    width: z.number().int().min(40).max(8000).describe('Frame width in px: page 1280–1440, phone 390, tablet 834'),
    height: z.number().int().min(40).max(20000).describe('Frame height: a screen\'s fixed height, or a page\'s full content height'),
    kind: z.enum(['screen', 'page']).optional().describe('screen = fixed frame (app screen, poster); page = fluid web page. Default: page from 1024px wide.'),
    viewports: z.array(viewportSchema).max(4).optional().describe('Pages only: the same file also shown at these widths, e.g. [{"w":390,"h":6000}]'),
    theme: z.string().optional(),
  })
  const componentSchema = z.object({
    name: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,60}$/).describe('Used as <x-component name="…">'),
    html: z.string().describe('Full HTML file; <body> holds ONE root element with {{holes}} and data-props on it.'),
    width: z.number().int().min(40).max(4000).optional().describe('Preview frame on the canvas'),
    height: z.number().int().min(40).max(4000).optional(),
  })
  const designItem = (item_id: string, role?: Parameters<typeof requireItem>[2]) => {
    const { item } = requireItem(item_id, actor, role)
    expectKind(item, 'design')
    return item
  }
  const withNotes = async (itemId: string, results: Array<{ path: string; version: number | null }>) => {
    const notes = await lintFiles(itemId, results.map((r) => r.path))
    return { files: results, ...(Object.keys(notes).length ? { problems: notes } : {}), next: 'render_design to see it and get layout and accessibility checks.' }
  }

  server.registerTool(
    'create_design',
    {
      description:
        'Add a design to a space: a canvas of artboards (landing pages, app screens, posters…) built on a design system (tokens) and components. People select any element to restyle it, comment, and click through linked artboards. Read guide topic "design" first. Returns the files with versions and any problems found.',
      inputSchema: {
        space_id: z.string(),
        title: z.string(),
        tokens: z.record(z.string(), z.any()).optional().describe('tokens.json: W3C design tokens (DTCG). Omit for a neutral placeholder system.'),
        components: z.array(componentSchema).max(40).optional(),
        boards: z.array(boardSchema).min(1).max(40),
      },
    },
    run(async (a: { space_id: string; title: string; tokens?: Record<string, unknown>; components?: Array<z.infer<typeof componentSchema>>; boards: Array<z.infer<typeof boardSchema>> }) => {
      requireSpace(a.space_id, actor, 'edit')
      const item = await createDesignItem(a.space_id, actor, a.title, { boards: a.boards, components: a.components, tokens: a.tokens })
      return { item_id: item.id, url: itemUrl(PUBLIC_URL, item), ...(await withNotes(item.id, listFiles(item.id).map((f) => ({ path: f.path, version: f.version })))) }
    }),
  )

  server.registerTool(
    'read_design',
    {
      description:
        'Read a design as it is now, including people’s edits: the canvas (boards with size, kind, viewports), tokens.json and the CSS variables it generates, components and artboards — each file with its version for edit_design/write_design. Pass files to read only some.',
      inputSchema: { item_id: z.string(), files: z.array(z.string()).optional().describe('e.g. ["Main.html", "components/Tier.html"]') },
      annotations: { readOnlyHint: true },
    },
    run(async ({ item_id, files }: { item_id: string; files?: string[] }) => {
      const item = designItem(item_id)
      const all = listFiles(item_id)
      const { built, tokenProblem } = await designContext(item_id, all)
      const index = readIndex(item_id)
      return {
        ...itemRef(item),
        canvas: { version: all.find((f) => f.path === INDEX)?.version ?? null, boards: index.order.map((p) => ({ file: p, ...index.boards[p] })) },
        variables: built?.variables ?? {},
        ...(tokenProblem ? { tokens_problem: tokenProblem } : {}),
        files: all
          .filter((f) => f.path !== INDEX && (!files || files.includes(f.path)))
          .map((f) => ({ path: f.path, version: f.version, edited_by: f.updated_agent ?? undefined, content: f.content })),
      }
    }),
  )

  server.registerTool(
    'write_design',
    {
      description:
        'Write whole design files in one all-or-nothing call: artboards (Name.html), components (components/Name.html) or tokens.json. Each file: path, full content (null deletes it), base_version = the version you read (null for a new file), and for a new artboard its board {w, h, kind, viewports}. The canvas follows by itself. If anyone saved a file after your version, nothing is written and the error names the files to read again. For small changes use edit_design.',
      inputSchema: {
        item_id: z.string(),
        files: z.array(z.object({ path: z.string(), content: z.string().nullable(), base_version: z.number().int().nullable(), board: boardPatch.optional() })).min(1).max(41),
      },
    },
    run(async ({ item_id, files }: { item_id: string; files: Array<{ path: string; content: string | null; base_version: number | null; board?: z.infer<typeof boardPatch> }> }) => {
      const item = designItem(item_id, 'edit')
      const results = await writeFiles(item, actor, files.map((f) => ({ path: f.path, content: f.content, base: f.base_version, board: f.board })))
      return withNotes(item.id, results)
    }),
  )

  const editSchema = z.object({
    op: z.enum(['set_style', 'set_text', 'set_html', 'replace', 'insert', 'remove', 'set_attrs', 'add_class', 'remove_class', 'replace_text', 'set_token', 'remove_token']),
    selector: z.string().optional().describe('CSS selector in the file; must match one element unless all is true'),
    all: z.boolean().optional(),
    styles: z.record(z.string(), z.string().nullable()).optional().describe('set_style: {"padding": "24px", "color": "var(--color-ink)", "margin": null}'),
    text: z.string().optional().describe('set_text'),
    html: z.string().optional().describe('set_html (inner), replace (whole element), insert'),
    position: z.enum(['before', 'after', 'prepend', 'append']).optional().describe('insert: where, relative to the selected element'),
    attrs: z.record(z.string(), z.string().nullable()).optional().describe('set_attrs: {"href": "Pricing.html", "hidden": null}'),
    classes: z.array(z.string()).optional(),
    find: z.string().optional().describe('replace_text: exact text in the file'),
    replace: z.string().optional(),
    token: z.string().optional().describe('set_token/remove_token: dotted path, e.g. "color.accent"'),
    value: z.any().optional().describe('set_token: the $value'),
    type: z.string().optional().describe('set_token: $type for a new token'),
    mode: z.string().optional().describe('set_token: set the value for this mode instead, e.g. "dark"'),
    description: z.string().optional(),
  })

  server.registerTool(
    'edit_design',
    {
      description:
        'Change one design file in place, leaving everything else (and people’s edits) as it is. On an artboard or component: set_style (inline style properties), set_text, set_html, replace, insert (before/after/prepend/append html), remove, set_attrs, add_class/remove_class — each by CSS selector — and replace_text (exact text). On tokens.json: set_token / remove_token. Edits apply in order, all or none, against base_version. board resizes or moves the file\'s frame (e.g. set h to the content height render_design reported).',
      inputSchema: {
        item_id: z.string(),
        file: z.string().describe('e.g. "Main.html", "components/Tier.html", "tokens.json"'),
        base_version: z.number().int().describe('The version you read'),
        edits: z.array(editSchema).max(100).optional(),
        board: boardPatch.optional(),
      },
    },
    run(async ({ item_id, file, base_version, edits, board }: { item_id: string; file: string; base_version: number; edits?: EditOp[]; board?: z.infer<typeof boardPatch> }) => {
      const item = designItem(item_id, 'edit')
      const cur = listFiles(item.id).find((f) => f.path === file)
      if (!cur) throw new Error(`No file ${file} in this design.`)
      if (!edits?.length && !board) throw new Error('Give edits, board, or both.')
      if (board && !file.endsWith('.html')) throw new Error('board applies to an artboard or component file.')
      const out = !edits?.length ? { content: cur.content, changes: [] as string[] } : file === TOKENS ? editTokens(cur.content, edits) : editHtml(cur.content, edits)
      const results = await writeFiles(item, actor, [{ path: file, content: out.content, base: base_version, board }])
      return { changes: [...out.changes, ...(board ? ['board updated'] : [])], ...(await withNotes(item.id, results)) }
    }),
  )

  server.registerTool(
    'render_design',
    {
      description:
        'See a design: renders artboards in Chromium exactly as the canvas shows them and returns screenshots plus problems with selectors — things sticking out of the frame, cut-off text, frame height vs content height, broken images, fonts not loaded, small text and tap targets, and WCAG failures from axe-core (contrast ratio, alt text, names, heading order). Every frame of a page (each viewport) is checked. Tall frames come in slices; pass from_y for the rest.',
      inputSchema: {
        item_id: z.string(),
        boards: z.array(z.string()).optional().describe('Files to render; default every artboard (not components)'),
        screenshots: z.boolean().optional().describe('false = checks only (faster, no images)'),
        from_y: z.number().int().min(0).optional().describe('Start the screenshot slices this far down'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, boards, screenshots, from_y }: { item_id: string; boards?: string[]; screenshots?: boolean; from_y?: number }): Promise<CallToolResult> => {
      try {
        const item = designItem(item_id)
        const index = readIndex(item.id)
        const paths = boards ?? index.order.filter((p) => !p.startsWith(COMPONENTS_DIR))
        const unknown = paths.filter((p) => !index.boards[p])
        if (unknown.length) throw new Error(`Not on the canvas: ${unknown.join(', ')}. Files: ${index.order.join(', ')}`)
        const content: CallToolResult['content'] = []
        const summary: unknown[] = []
        let images = 0
        for (const p of paths) {
          for (const frame of framesOf(item.id, p)) {
            const shoot = screenshots !== false && images < MAX_RENDER_IMAGES
            const r = await renderFrame(item, p, frame, { screenshot: shoot, fromY: from_y })
            summary.push({
              board: r.board, frame: r.frame, content_height: r.content_height,
              problems: r.issues.length ? r.issues : 'none found',
              ...(r.more_below !== undefined ? { more_below: `screenshots stop at y=${r.more_below}; call again with from_y=${r.more_below}` } : {}),
              ...(screenshots !== false && !shoot ? { screenshot: 'skipped (image limit for one call); render this board on its own' } : {}),
            })
            for (const img of r.images) {
              if (images >= MAX_RENDER_IMAGES) break
              content.push({ type: 'text', text: `${r.board} at ${r.frame}, y ${img.y}–${img.y + img.h}:` })
              content.push({ type: 'image', data: img.jpeg.toString('base64'), mimeType: 'image/jpeg' })
              images++
            }
          }
        }
        content.unshift({ type: 'text', text: JSON.stringify(summary, null, 2) })
        return { content }
      } catch (err) {
        return failure(err)
      }
    },
  )

  server.registerTool(
    'find_icons',
    {
      description: 'Search Lucide icon names (2,000+) for <x-icon name="…">. Query by meaning, e.g. "arrow right", "settings", "shield check".',
      inputSchema: { query: z.string(), limit: z.number().int().min(1).max(60).optional() },
      annotations: { readOnlyHint: true },
    },
    run(({ query, limit }: { query: string; limit?: number }) => ({ use: '<x-icon name="NAME" size="20"></x-icon>', icons: searchIcons(query, limit) })),
  )

  server.registerTool(
    'find_fonts',
    {
      description: 'Google Fonts families (most popular first) to use in font tokens or font-family; any family you name loads by itself.',
      inputSchema: {
        query: z.string().optional().describe('Part of a family name'),
        category: z.enum(['Sans Serif', 'Serif', 'Display', 'Handwriting', 'Monospace']).optional(),
        limit: z.number().int().min(1).max(60).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    run(({ query, category, limit }: { query?: string; category?: string; limit?: number }) => ({ status: fontsStatus, families: findFonts(query, category, limit) })),
  )


  server.registerTool(
    'design_history',
    {
      description: 'The versions of one design file, newest first (each save makes one; the last 100 are kept): who saved it and when. Read an old one with read_design_version, bring it back with restore_design_version.',
      inputSchema: { item_id: z.string(), file: z.string().describe('e.g. "Main.html", "tokens.json"') },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id, file }: { item_id: string; file: string }) => {
      designItem(item_id)
      const versions = fileHistory(item_id, file)
      if (!versions.length) throw new Error(`No file ${file} in this design.`)
      return versions.map((v) => ({ version: v.version, current: v.current, saved: new Date(v.updated_at).toISOString(), by: v.updated_agent ?? (v.updated_by ? userName(v.updated_by) : null), size: v.size }))
    }),
  )

  server.registerTool(
    'read_design_version',
    {
      description: 'The content of one earlier version of a design file (see design_history).',
      inputSchema: { item_id: z.string(), file: z.string(), version: z.number().int().min(1) },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id, file, version }: { item_id: string; file: string; version: number }) => {
      designItem(item_id)
      return { file, ...fileVersion(item_id, file, version) }
    }),
  )

  server.registerTool(
    'restore_design_version',
    {
      description: 'Bring back an earlier version of a design file: its content becomes the newest version (the current one stays in the history). base_version is the current version you read; refused if someone saved since.',
      inputSchema: { item_id: z.string(), file: z.string(), version: z.number().int().min(1), base_version: z.number().int() },
    },
    run(async ({ item_id, file, version, base_version }: { item_id: string; file: string; version: number; base_version: number }) => {
      const item = designItem(item_id, 'edit')
      return withNotes(item.id, await restoreVersion(item, actor, file, version, base_version))
    }),
  )

}
