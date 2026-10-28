/**
 * Slide decks: a real presentation (DeckCraft) that people edit live, PowerPoint-style. Beyond
 * creating (a title slide, an outline, or a .pptx), reading, checking, picturing and exporting a
 * deck, the tools are DeckCraft's own MCP tools (slides, shapes, text, pictures, tables, charts and
 * any of its 200+ commands), run on Folio's copy of the deck named by `item_id`; what they change
 * appears in every open tab at once. An agent can undo its own changes.
 */
import { z } from 'zod'
import { downloadPublic } from '../../assets/download.ts'
import { createSlidesItem, itemUrl } from '../../items.ts'
import { type ToolDefinition, toolDefinitions } from '../../slides/craft.ts'
import { decks } from '../../slides/engine.ts'
import { requireItem, requireSpace } from '../../spaces.ts'
import { expectKind, failure, itemRef, PUBLIC_URL, run, type ToolContext, withImages, withOurToolNames } from '../util.ts'

/**
 * DeckCraft tools that act on Folio's deck. Folio has its own for the rest: files (create_slides with
 * a file, export_slides; Folio owns the deck), pictures of slides (render_slides, with checks), and
 * undo (slides_undo takes back the agent's own change, where DeckCraft's would take back whatever was
 * done last, a person's typing included).
 */
const DECK_TOOLS = [
  'inspect_document', 'inspect_slide', 'list_commands', 'run_command', 'batch', 'add_slide', 'go_to_slide', 'add_shape', 'add_text_box',
  'set_text', 'insert_picture', 'insert_table', 'insert_chart', 'select', 'pointer', 'select_tool', 'key', 'type_text',
]

/** A DeckCraft tool's input schema plus the deck to work on. Strict: a parameter the tool doesn't have is refused. */
function inputOf(def: ToolDefinition, extra: z.ZodRawShape = {}) {
  const shape = (z.fromJSONSchema(withOurToolNames(def.inputSchema, DECK_TOOLS, 'slides_') as never) as unknown as z.ZodObject).shape
  return z
    .object({ item_id: z.string().describe('The slide deck (from create_slides or get_space)'), ...shape, ...extra })
    .strict()
}

const MAX_FILE = 50_000_000
const FILE_TYPES = /\.(pptx|potx|ppsx|deckcraft|md|txt)$/i
const MAX_PICTURE = 15_000_000

/** A tool's text result as JSON when it is JSON. */
const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

type InspectedShape = { id: number; name: string; kind: string; placeholder?: string; box: number[]; text?: string; table?: unknown; chart?: unknown }

export function registerSlideTools({ server, actor }: ToolContext) {
  // Per person and agent: one person's agent never undoes another's.
  const by = `agent:${actor.user.id}:${actor.agent}`
  const author = actor.agent ?? actor.user.name
  const deckItem = (itemId: string, role?: Parameters<typeof requireItem>[2]) => {
    const { item } = requireItem(itemId, actor, role)
    expectKind(item, 'slides')
    return item
  }
  const outcome = (out: { result: Array<{ type: string; text?: string }>; isError: boolean }) => {
    const text = out.result.map((r) => r.text ?? '').join('\n')
    if (out.isError) throw new Error(text)
    return parsed(text)
  }

  server.registerTool(
    'create_slides',
    {
      description:
        'Add a slide deck to a space: a real PowerPoint-style presentation (layouts, themes, text, shapes, pictures, tables, charts, speaker notes, transitions) that people edit and present in Artifacts and download as .pptx or PDF. Start it as one title slide, from an outline (markdown: each `# heading` starts a slide with that title, `- items` under it are its bullets, indented two spaces per level), or from a file (.pptx, by public URL or base64). Then shape it with the slides_* tools and check it with render_slides. Read guide topic "slides" first.',
      inputSchema: {
        space_id: z.string(),
        title: z.string(),
        outline: z.string().optional().describe('Markdown outline: "# Title of slide 1\\n- point\\n  - sub-point\\n# Title of slide 2\\n…"'),
        file: z
          .object({
            name: z.string().describe('The file name; its extension gives the format: .pptx (or .potx, .ppsx), .md, .txt'),
            url: z.string().optional().describe('A public http(s) address of the file'),
            base64: z.string().optional().describe('Or the file itself, base64'),
          })
          .strict()
          .optional()
          .describe('Start from this presentation (up to 50 MB) instead of a title slide.'),
      },
    },
    run(async ({ space_id, title, outline, file }: { space_id: string; title: string; outline?: string; file?: { name: string; url?: string; base64?: string } }) => {
      requireSpace(space_id, actor, 'edit')
      if (outline !== undefined && file) throw new Error('Give outline or file, not both.')
      let source: { bytes: Uint8Array; name: string } | undefined
      if (file) {
        if (!FILE_TYPES.test(file.name)) throw new Error(`"${file.name}" is not a presentation DeckCraft opens (.pptx, .potx, .ppsx, .md, .txt).`)
        if (!file.url === !file.base64) throw new Error('Give the file as url or base64, one of them.')
        const bytes = file.url ? (await downloadPublic(file.url, MAX_FILE)).bytes : new Uint8Array(Buffer.from(file.base64!, 'base64'))
        if (bytes.length > MAX_FILE) throw new Error('The file is over 50 MB.')
        source = { bytes, name: file.name }
      } else if (outline !== undefined) {
        if (!/^\s{0,3}#{1,6}\s/m.test(outline)) throw new Error('The outline has no heading: start each slide with a line "# Its title".')
        source = { bytes: new TextEncoder().encode(outline), name: 'outline.md' }
      }
      const item = createSlidesItem(space_id, actor, title, source)
      return { item_id: item.id, url: itemUrl(PUBLIC_URL, item), slides: decks.slides(item.id).map((s) => ({ number: s.index + 1, id: s.id, title: s.title })) }
    }),
  )

  server.registerTool(
    'read_slides',
    {
      description:
        'Read a deck as it is now, including people’s edits: every slide with its number (1-based), id, layout, title, hidden flag and speaker notes, and its shapes with their ids (what slides_set_text, slides_select and comment take), kinds, placeholder types, boxes [x, y, w, h] in points and text. Pass slides (numbers) to read only some.',
      inputSchema: { item_id: z.string(), slides: z.array(z.number().int().min(1)).optional() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id, slides }: { item_id: string; slides?: number[] }) => {
      const item = deckItem(item_id)
      const all = decks.slides(item_id)
      const want = slides?.length ? slides : all.map((s) => s.index + 1)
      const missing = want.filter((n) => n > all.length)
      if (missing.length) throw new Error(`The deck has ${all.length} slides; there is no slide ${missing.join(', ')}.`)
      const doc = decks.query(item_id, 'document.inspect') as { slideSize?: unknown; size?: unknown; theme?: unknown }
      return {
        ...itemRef(item),
        slide_size: doc.slideSize ?? doc.size,
        theme: doc.theme,
        slides: want.map((n) => {
          const s = decks.query(item_id, 'slide.inspect', { index: n - 1 }) as { id: number; layout: string; hidden: boolean; notes: string; shapes: InspectedShape[] }
          return {
            number: n,
            id: s.id,
            layout: s.layout,
            title: all[n - 1].title,
            ...(s.hidden ? { hidden: true } : {}),
            ...(s.notes ? { notes: s.notes } : {}),
            shapes: s.shapes.map((sh) => ({ id: sh.id, name: sh.name, kind: sh.kind, ...(sh.placeholder ? { placeholder: sh.placeholder } : {}), box: sh.box, ...(sh.text ? { text: sh.text } : {}), ...(sh.table ? { table: sh.table } : {}), ...(sh.chart ? { chart: sh.chart } : {}) })),
          }
        }),
      }
    }),
  )

  for (const def of toolDefinitions.filter((d) => DECK_TOOLS.includes(d.name))) {
    const readOnly = def.annotations?.readOnlyHint === true
    const picture = def.name === 'insert_picture'
    server.registerTool(
      `slides_${def.name}`,
      {
        title: def.annotations?.title ?? def.title,
        description: `${withOurToolNames(def.description, DECK_TOOLS, 'slides_')}${picture ? ' Give the picture as url (a public address; Artifacts downloads it) or data (base64) with name; path is not available.' : ''} Acts on the deck item_id: slide indexes here are 0-based (slide 1 is index 0); a call naming a shape (id, ids) works on that shape's slide, and new shapes, tables, charts and pictures go on the current slide (slides_go_to_slide). ${readOnly ? '' : 'Everyone with the deck open sees the change at once.'}`.trim(),
        inputSchema: inputOf(def, picture ? { url: z.string().optional().describe('A public http(s) address of the picture') } : {}),
        annotations: { readOnlyHint: readOnly },
      },
      run(async ({ item_id, ...args }: { item_id: string } & Record<string, unknown>) => {
        deckItem(item_id, readOnly ? undefined : 'edit')
        if (picture) {
          if (args.path !== undefined) throw new Error('path is not available: give url (a public address) or data (base64) with name.')
          if (typeof args.url === 'string') {
            if (args.data !== undefined) throw new Error('Give url or data, not both.')
            const file = await downloadPublic(args.url, MAX_PICTURE)
            if (!/^image\//.test(file.type)) throw new Error(`${args.url} is ${file.type || 'not a picture'}; give a PNG, JPEG, GIF or WebP.`)
            args = { ...args, data: Buffer.from(file.bytes).toString('base64'), name: (args.name as string | undefined) ?? file.name }
            delete args.url
          }
        }
        return outcome(decks.tool(item_id, by, author, def.name, args))
      }),
    )
  }

  server.registerTool(
    'slides_undo',
    {
      description:
        'Take back your own latest change to the deck (one tool call); call again for the one before. Only while nobody has changed the deck since: it never takes back a person\'s or another agent\'s work. Everyone with the deck open sees it go back.',
      inputSchema: { item_id: z.string() },
    },
    run(({ item_id }: { item_id: string }) => {
      deckItem(item_id, 'edit')
      return decks.undo(item_id, by)
    }),
  )

  server.registerTool(
    'render_slides',
    {
      description:
        'See slides as the audience does (DeckCraft draws them, as in the slide show), with problems per slide: text running out of its box, shapes off the slide, placeholders left empty (they show nothing in the show), slides with nothing on them, slides without a title, pictures without alternative text, text too faint against its background. Pass slides (numbers) to render only some; default all, up to 12 per call. Run it after every change you make and fix what it finds.',
      inputSchema: { item_id: z.string(), slides: z.array(z.number().int().min(1)).optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, slides }: { item_id: string; slides?: number[] }) => {
      try {
        deckItem(item_id)
        const all = decks.slides(item_id)
        const want = slides?.length ? [...new Set(slides)].sort((a, b) => a - b) : all.map((s) => s.index + 1)
        const missing = want.filter((n) => n > all.length)
        if (missing.length) throw new Error(`The deck has ${all.length} slides; there is no slide ${missing.join(', ')}.`)
        const shown = want.slice(0, 12)
        const more = want.slice(12)
        const checks = decks.checks(item_id)
        const problems = shown
          .map((n) => ({
            slide: n,
            title: all[n - 1].title,
            problems: checks.filter((c) => c.slide === n - 1).map((c) => ({ ...(c.shape !== undefined ? { shape: c.shape, name: c.name } : {}), issue: c.issue })),
          }))
          .filter((s) => s.problems.length)
        return withImages(
          {
            slides: all.length,
            shown: shown.length,
            problems: problems.length ? problems : 'none found',
            ...(more.length ? { not_rendered: `call again with slides ${JSON.stringify(more)}` } : {}),
          },
          shown.map((n) => ({ caption: `Slide ${n}${all[n - 1].title ? ` — ${all[n - 1].title}` : ''}:`, png: Buffer.from(decks.render(item_id, n - 1, 1)) })),
        )
      } catch (err) {
        return failure(err)
      }
    },
  )

  server.registerTool(
    'export_slides',
    {
      description: 'Links to download the deck as a PowerPoint file (.pptx) or a PDF (one page per slide). Fetch them with your Artifacts key (Authorization: Bearer).',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      deckItem(item_id)
      const base = `${PUBLIC_URL}/api/items/${item_id}/slides/export`
      return { pptx: `${base}?format=pptx`, pdf: `${base}?format=pdf` }
    }),
  )
}
