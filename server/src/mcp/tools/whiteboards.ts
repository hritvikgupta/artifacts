/** Whiteboards: an endless canvas people and agents arrange together — make one, read it, change it, see it. */
import { viewerOf } from '../../auth.ts'
import { z } from 'zod'
import { createWhiteboardItem, itemUrl } from '../../items.ts'
import { renderView } from '../../render/view.ts'
import { requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { boardChecks, boardForAgent, editBoard, readBoard } from '../../whiteboards/board.ts'
import { type ElementChange, type ElementInput, FILLS, INKS, SHAPES, SIZES } from '../../whiteboards/elements.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const point = z.tuple([z.number(), z.number()])
const fills = Object.keys(FILLS).join(', ')
const inks = Object.keys(INKS).join(', ')

const fields = {
  x: z.number().optional().describe('Left edge, in board units (1 unit = 1 px at 100%). For line and pen: where its points are measured from.'),
  y: z.number().optional().describe('Top edge.'),
  w: z.number().optional().describe('Width: shape, note (default 200), image, section.'),
  h: z.number().optional().describe('Height: shape, note (default 200), image, section. A box too small for its words is made taller.'),
  shape: z.enum(SHAPES).optional().describe('shape only: rounded (default), rectangle, ellipse, diamond.'),
  text: z.string().optional().describe('The words: on a shape or a note (inside it), or a text element. "\\n" breaks a line. A few words each.'),
  size: z.union([z.enum(Object.keys(SIZES) as [keyof typeof SIZES]), z.number()]).optional().describe(`Text size: small ${SIZES.small}, body ${SIZES.body} (default), large ${SIZES.large}, title ${SIZES.title}, huge ${SIZES.huge}, or pixels.`),
  align: z.enum(['left', 'center', 'right']).optional().describe('Where words sit: text left, shapes and notes center, by default.'),
  color: z.string().optional().describe(`shape and note: the fill, one of ${fills} (a note is yellow, a shape white, by default). text, arrow, line, pen: the ink, one of ${inks}. Or #rrggbb.`),
  stroke: z.string().optional().describe(`shape: its outline, one of ${inks} (ink by default; none for a borderless card).`),
  dashed: z.boolean().optional().describe('A dashed outline, arrow or line.'),
  wrap: z.number().optional().describe('text: the width it wraps at (often 300 to 400). Left out, it runs on one line.'),
  from: z.union([z.string(), point]).optional().describe('arrow: where it starts, an element id (it stays joined when people move it) or a point [x, y].'),
  to: z.union([z.string(), point]).optional().describe('arrow: where it points, an element id or a point [x, y].'),
  label: z.string().optional().describe('arrow: words on it, only when what it means is not plain.'),
  heads: z.enum(['end', 'both', 'none']).optional().describe('arrow: end (default), both, none.'),
  points: z.array(z.number()).optional().describe('line and pen: [x0, y0, x1, y1, …] from x, y. A pen stroke is drawn as a marker through them: for a curve, a point every 10 to 20 units.'),
  width: z.number().optional().describe('line and pen: thickness, 1 to 8 (default 2).'),
  src: z.string().optional().describe('image: a picture of this space, the url add_asset returned (/api/uploads/…).'),
  svg: z.string().optional().describe('image: your own drawing, one whole <svg viewBox="0 0 W H">…</svg> of g, path, rect, circle, ellipse, line, polyline and polygon only, no words; give w and h in its viewBox\'s ratio. The guide says how to draw well.'),
  title: z.string().optional().describe('section: its name, shown above it.'),
  section: z.string().optional().describe('The section it belongs in, by id ("" for none). Left out, it goes in the section it is placed inside, if any.'),
  link: z.string().optional().describe('A web address (https://…) or another item\'s link it opens.'),
  locked: z.boolean().optional().describe('Locked: people can\'t move or change it until they unlock it.'),
}

const element = z.object({
  id: z.string().optional().describe('Short and stable ("e1", "e2", …, or a name like "launch"); made for you when left out. Arrows, changes and comments use it.'),
  type: z.enum(['shape', 'note', 'text', 'arrow', 'line', 'pen', 'image', 'section']).describe('shape: a box with words (needs x, y, w, h). note: a sticky note (x, y, text). text: words with no box (x, y, text). arrow: from → to. line: straight segments through points. pen: a marker stroke through points. image: a picture (x, y, w, h and src or svg). section: a named frame that holds what is inside it (x, y, w, h, title).'),
  ...fields,
}) as unknown as z.ZodType<ElementInput>

const change = z.object({
  id: z.string().describe('The element to change, by id.'),
  ...fields,
  order: z.enum(['front', 'back']).optional().describe('Bring it to the front, or send it to the back.'),
}) as unknown as z.ZodType<ElementChange>

export function registerWhiteboardTools({ server, actor }: ToolContext) {
  server.registerTool(
    'create_whiteboard',
    {
      description:
        'Make a whiteboard in a space: an endless shared canvas of shapes, sticky notes, text, arrows, lines, pen strokes, pictures (yours drawn as SVG, or from add_asset) and sections — for brainstorms, retros, timelines, maps of ideas, explainers and plans that people rearrange together, with everyone\'s cursor live. ' +
        'Give its elements back to front, sections first. Read guide topic "whiteboards" first; see it with render_whiteboard.',
      inputSchema: {
        space_id: z.string(),
        title: z.string(),
        elements: z.array(element).max(600).optional(),
      },
    },
    run((a: { space_id: string; title: string; elements?: ElementInput[] }) => {
      requireSpace(a.space_id, actor, 'edit')
      const made = createWhiteboardItem(a.space_id, actor, a.title, a.elements ?? [])
      const state = readBoard(made.item.id)
      return { item_id: made.item.id, url: itemUrl(PUBLIC_URL, made.item), added: made.added, bounds: boardForAgent(state).bounds, checks: boardChecks(state, made.grown) }
    }),
  )

  server.registerTool(
    'read_whiteboard',
    {
      description: 'A whiteboard as it is now, people\'s drawing included: its elements back to front, each with its id, type, place (x, y, w, h), words, colours, the section it is in, what an arrow joins, and who made it (by), plus the board\'s bounds and checks. People move and change things: read before every change.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'whiteboard')
      const state = readBoard(item.id)
      return { item_id: item.id, title: item.title, url: itemUrl(PUBLIC_URL, item), ...boardForAgent(state), checks: boardChecks(state) }
    }),
  )

  server.registerTool(
    'update_whiteboard',
    {
      description:
        'Change a whiteboard. Any of: title; add (new elements, written like create_whiteboard\'s, drawn on top); change (by id: only the fields given change — moving a section moves what is in it, moving a shape takes its arrows along; order front or back); remove (by id: an element goes with its words and the arrows joined to it). Applied in that order, all or nothing, while people may be working on the board: only what you name changes. read_whiteboard first for the ids.',
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        add: z.array(element).max(600).optional(),
        change: z.array(change).max(600).optional(),
        remove: z.array(z.string()).max(600).optional(),
      },
    },
    run(async (a: { item_id: string; title?: string; add?: ElementInput[]; change?: ElementChange[]; remove?: string[] }) => {
      const { item } = requireItem(a.item_id, actor, 'edit')
      expectKind(item, 'whiteboard')
      const done = a.add?.length || a.change?.length || a.remove?.length ? await editBoard(item, actor, { add: a.add, change: a.change, remove: a.remove }) : null
      if (a.title?.trim()) updateItem(item.id, { title: a.title })
      const state = readBoard(item.id)
      return { ok: true, url: itemUrl(PUBLIC_URL, item), ...(done ? { added: done.added, removed: done.removed } : {}), bounds: boardForAgent(state).bounds, checks: boardChecks(state, done?.grown) }
    }),
  )

  server.registerTool(
    'render_whiteboard',
    {
      description: 'See a whiteboard as people do: a screenshot of the whole board fitted to the view (or of one area), with checks — things lying on each other, things sticking out of their section, boxes made taller to fit their words, pictures that did not load — and errors the page hit.',
      inputSchema: {
        item_id: z.string(),
        area: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }).optional().describe('Only this part of the board, in board units.'),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, area }: { item_id: string; area?: { x: number; y: number; w: number; h: number } }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'whiteboard')
        const r = await renderView(item, viewerOf(actor), { width: 1600, height: 1000, max: 1, ...(area ? { params: { area: [area.x, area.y, area.w, area.h].join(',') } } : {}) })
        const state = readBoard(item.id)
        const page = (r.facts ?? {}) as { checks?: string[] }
        return withImages(
          { url: itemUrl(PUBLIC_URL, item), elements: boardForAgent(state).count, bounds: boardForAgent(state).bounds, checks: [...boardChecks(state), ...(page.checks ?? [])], page_errors: r.page_errors },
          r.images.map((img) => ({ caption: area ? 'The area:' : 'The whole board:', jpeg: img.jpeg })),
        )
      } catch (err) {
        return failure(err)
      }
    },
  )
}
