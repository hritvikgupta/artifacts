/**
 * Documents: a real word processor (WordCraft) that people edit live, Word-style, with pages. Beyond
 * creating (blank, from Markdown, or from a file), reading, picturing and exporting a document, the
 * tools are WordCraft's own MCP tools (typing, selecting, and any of its 400+ commands: styles,
 * lists, tables, page breaks, headers and footers, page numbers, pictures, references), run on
 * Folio's copy of the document named by `item_id`; what they change appears in every open tab at
 * once. An agent can undo its own changes.
 */
import { z } from 'zod'
import { downloadPublic } from '../../assets/download.ts'
import { createDocItem, itemUrl } from '../../items.ts'
import { requireItem, requireSpace } from '../../spaces.ts'
import { type ToolDefinition, toolDefinitions } from '../../words/craft.ts'
import { words } from '../../words/engine.ts'
import { expectKind, failure, itemRef, PUBLIC_URL, run, type ToolContext, withImages, withOurToolNames } from '../util.ts'

/**
 * WordCraft tools that act on Folio's document. Folio has its own for the rest: files (create_doc
 * with a file, export_doc; Folio owns the document), reading it whole (read_doc), pictures of pages
 * (render_doc), and undo (doc_undo takes back the agent's own change, where WordCraft's would take
 * back whatever was done last, a person's typing included).
 */
const DOC_TOOLS = toolDefinitions.map((d) => d.name).filter((n) => n !== 'render_page')

/** A WordCraft tool's input schema (without `doc`: Folio's document is the one open) plus the document to work on. Strict. */
function inputOf(def: ToolDefinition) {
  const schema = withOurToolNames(def.inputSchema, DOC_TOOLS, 'doc_') as { properties?: Record<string, unknown>; required?: string[] }
  const { doc: _doc, ...properties } = schema.properties ?? {}
  const shape = (z.fromJSONSchema({ ...schema, properties, required: (schema.required ?? []).filter((r) => r !== 'doc') } as never) as unknown as z.ZodObject).shape
  return z.object({ item_id: z.string().describe('The document (from create_doc or get_space)'), ...shape }).strict()
}

const MAX_FILE = 50_000_000
const FILE_TYPES = /\.(docx|dotx|docm|doc|odt|rtf|html?|md|txt)$/i
const MAX_PAGES = 12

/** A tool's text result as JSON when it is JSON. */
const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

export function registerDocTools({ server, actor }: ToolContext) {
  // Per person and agent: one person's agent never undoes another's.
  const by = `agent:${actor.user.id}:${actor.agent}`
  const author = actor.agent ?? actor.user.name
  const docItem = (itemId: string, role?: Parameters<typeof requireItem>[2]) => {
    const { item } = requireItem(itemId, actor, role)
    expectKind(item, 'doc')
    return item
  }
  const outcome = (out: { result: Array<{ type: string; text?: string }>; isError: boolean }) => {
    const texts = out.result.map((r) => r.text ?? '')
    if (out.isError) throw new Error(texts.join('\n'))
    // A writing tool answers with its result and, as a second item, `layout`: the caret's page as it now stands.
    const [first, second] = texts.map(parsed)
    const layout = (second as { layout?: unknown } | undefined)?.layout
    if (texts.length === 2 && layout !== undefined) return { result: first, layout }
    return parsed(texts.join('\n'))
  }
  const read = (itemId: string, name: string, args: unknown = {}) => outcome(words.tool(itemId, by, author, name, args))

  server.registerTool(
    'create_doc',
    {
      description:
        'Add a document to a space: a real Word-style document with pages (styles, headings, lists, tables, pictures, page breaks, headers and footers, page numbers, footnotes, a table of contents) that people edit together in Artifacts and download as Word (.docx) or PDF. Start it blank, from Markdown (headings, bold/italic, lists, tables, quotes, links), or from a file (.docx, .odt, .rtf, .html, .txt or a Word 97-2003 .doc, by public URL or base64). Then shape it with the doc_* tools and check it with render_doc. Read guide topic "docs" first.',
      inputSchema: {
        space_id: z.string(),
        title: z.string(),
        markdown: z.string().optional().describe('The document in Markdown'),
        file: z
          .object({
            name: z.string().describe('The file name; its extension gives the format: .docx, .odt, .rtf, .html, .md, .txt, .doc'),
            url: z.string().optional().describe('A public http(s) address of the file'),
            base64: z.string().optional().describe('Or the file itself, base64'),
          })
          .strict()
          .optional()
          .describe('Start from this document (up to 50 MB) instead.'),
      },
    },
    run(async ({ space_id, title, markdown, file }: { space_id: string; title: string; markdown?: string; file?: { name: string; url?: string; base64?: string } }) => {
      requireSpace(space_id, actor, 'edit')
      if (markdown !== undefined && file) throw new Error('Give markdown or file, not both.')
      let source: { bytes: Uint8Array; name: string } | undefined
      if (file) {
        if (!FILE_TYPES.test(file.name)) throw new Error(`"${file.name}" is not a document WordCraft opens (.docx, .odt, .rtf, .html, .md, .txt, .doc).`)
        if (!file.url === !file.base64) throw new Error('Give the file as url or base64, one of them.')
        const bytes = file.url ? (await downloadPublic(file.url, MAX_FILE)).bytes : new Uint8Array(Buffer.from(file.base64!, 'base64'))
        if (bytes.length > MAX_FILE) throw new Error('The file is over 50 MB.')
        source = { bytes, name: file.name }
      }
      const item = createDocItem(space_id, actor, title, source ? { file: source } : { markdown })
      return { ...itemRef(item), url: itemUrl(PUBLIC_URL, item) }
    }),
  )

  server.registerTool(
    'read_doc',
    {
      description:
        'Read a document as it is now, including people’s edits: its paragraphs and tables in order, each with its index, style (Heading1, Normal, ListParagraph…), text, list level and formatted runs; and its figures (pictures, charts, SmartArt diagrams, shapes, text boxes, groups) in reading order, each with its index, kind, name and block (the index of the paragraph or table it is in). To change it, find words with doc_select_text, then type over them (doc_type_text) or run commands on the selection (doc_execute, doc_batch); select a figure with doc_execute select.objects {index}.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const item = docItem(item_id)
      const figures = words.figures(item_id).map(({ index, kind, name, block }) => ({ index, kind, name, block }))
      return { ...itemRef(item), ...(read(item_id, 'inspect_document') as object), figures }
    }),
  )

  for (const def of toolDefinitions.filter((d) => DOC_TOOLS.includes(d.name))) {
    const readOnly = def.annotations?.readOnlyHint === true
    server.registerTool(
      `doc_${def.name}`,
      {
        title: def.annotations?.title ?? def.title,
        description: `${withOurToolNames(def.description, DOC_TOOLS, 'doc_')} Acts on the document item_id. ${readOnly ? '' : 'Everyone with the document open sees the change at once.'}`.trim(),
        inputSchema: inputOf(def),
        annotations: { readOnlyHint: readOnly },
      },
      run(({ item_id, ...args }: { item_id: string } & Record<string, unknown>) => {
        docItem(item_id, readOnly ? undefined : 'edit')
        return outcome(words.tool(item_id, by, author, def.name, args))
      }),
    )
  }

  server.registerTool(
    'doc_undo',
    {
      description:
        'Take back your own latest change to the document (one tool call); call again for the one before. Only while nobody has changed the document since: it never takes back a person\'s or another agent\'s work. Everyone with the document open sees it go back.',
      inputSchema: { item_id: z.string() },
    },
    run(({ item_id }: { item_id: string }) => {
      docItem(item_id, 'edit')
      return words.undo(item_id, by)
    }),
  )

  server.registerTool(
    'render_doc',
    {
      description: `See the document's pages as people and the PDF show them (WordCraft lays them out: margins, page breaks, headers and footers, tables across pages). Pass from (1-based page) to start later; up to ${MAX_PAGES} pages per call. Check it after your changes.`,
      inputSchema: { item_id: z.string(), from: z.number().int().min(1).optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, from = 1 }: { item_id: string; from?: number }) => {
      try {
        docItem(item_id)
        const page = (n: number) => words.tool(item_id, by, author, 'render_page', { page: n, scale: 1 })
        const first = page(from)
        if (first.isError) throw new Error(first.result.map((r) => ('text' in r ? r.text : '')).join('\n'))
        const info = parsed(first.result.find((r) => r.type === 'text')?.text ?? '{}') as { pages?: number }
        const total = info.pages ?? from
        const shown = Array.from({ length: Math.max(0, Math.min(MAX_PAGES, total - from + 1)) }, (_, i) => from + i)
        const images = shown.map((n) => {
          const out = n === from ? first : page(n)
          const img = out.result.find((r) => r.type === 'image') as { data: string } | undefined
          return { caption: `Page ${n} of ${total}:`, png: Buffer.from(img?.data ?? '', 'base64') }
        })
        const last = shown.at(-1) ?? from
        return withImages({ pages: total, shown: shown.length ? `${from}–${last}` : 'none', ...(last < total ? { more: `call again with from ${last + 1}` } : {}) }, images)
      } catch (err) {
        return failure(err)
      }
    },
  )

  server.registerTool(
    'export_doc',
    {
      description: 'Links to download the document as Word (.docx), PDF, OpenDocument (.odt) or Markdown. Fetch them with your Artifacts key (Authorization: Bearer).',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      docItem(item_id)
      const base = `${PUBLIC_URL}/api/items/${item_id}/doc/export`
      return { docx: `${base}?format=docx`, pdf: `${base}?format=pdf`, odt: `${base}?format=odt`, md: `${base}?format=md` }
    }),
  )
}
