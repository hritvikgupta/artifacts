/** Wiki pages: Notion-style pages of blocks — make one, read it, change it block by block, see it. */
import { viewerOf } from '../../auth.ts'
import { z } from 'zod'
import { createWikiItem, itemUrl } from '../../items.ts'
import { renderView } from '../../render/view.ts'
import { type Item, requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { BLOCK_TYPES, type BlockInput, blocksForAgent, editWiki, readBlocks, type WikiEdit } from '../../wiki/wiki.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const block = z.object({
  type: z.string().describe(`The block's kind: ${BLOCK_TYPES.join(', ')}.`),
  props: z.record(z.string(), z.unknown()).optional().describe('heading: { level: 1-3 }. checkListItem: { checked }. callout: { emoji }. image, video and audio: { url, caption }. file: { url, name, caption }. artifact: { itemId, link }, link true for a row that opens it; an item of another space is always a link. subpage: { itemId }. codeBlock: { language }.'),
  content: z.unknown().optional().describe('Text as a string, or inline parts for formatting: [{ type: "text", text, styles: { bold: true } }, { type: "link", href, content }]. A table: { type: "tableContent", headerRows: 1, rows: [{ cells: ["a", "b"] }] }.'),
  // Written out rather than as a schema that refers to itself: not every agent's client reads those.
  children: z.array(z.record(z.string(), z.unknown())).optional().describe('Blocks under this one, each written the same way: nested list items, what a toggle opens to.'),
}) as unknown as z.ZodType<BlockInput>

const place = {
  after: z.string().optional().describe('After this block, by its id.'),
  before: z.string().optional().describe('Or before this block.'),
  inside: z.string().optional().describe('Or last under this block (in a list item or a toggle).'),
}

const edit = z.union([
  z.object({ op: z.literal('insert'), blocks: z.array(block).min(1).max(200), ...place }).describe('Add blocks; with no place, at the end of the page.'),
  z.object({ op: z.literal('update'), block: z.string(), type: z.string().optional(), props: z.record(z.string(), z.unknown()).optional(), content: z.unknown().optional() }).describe('Change one block; it keeps its id, its comments and the blocks under it. Give type to turn it into another kind: text carries over to a block that holds text.'),
  z.object({ op: z.literal('delete'), block: z.string() }).describe('Remove a block and the blocks under it.'),
  z.object({ op: z.literal('move'), block: z.string(), ...place }).describe('Move a block and the blocks under it.'),
])

const view = (item: Item) => ({
  item_id: item.id,
  title: item.title,
  url: itemUrl(PUBLIC_URL, item),
  ...(item.data.parent ? { parent: item.data.parent } : {}),
  blocks: blocksForAgent(readBlocks(item.id)),
})

export function registerWikiTools({ server, actor }: ToolContext) {
  server.registerTool(
    'create_wiki',
    {
      description: 'Add a wiki page to a space: a Notion-style page of blocks for a team handbook, a project brief, meeting notes or a runbook. Give parent to make it a page inside another wiki page, then link it there with a subpage block. Read the wikis guide first.',
      inputSchema: {
        space_id: z.string(),
        title: z.string().describe('What the page is: "Onboarding handbook", "Launch brief".'),
        blocks: z.array(block).max(500).optional().describe('The page\'s blocks, top to bottom.'),
        parent: z.string().optional().describe('The wiki page this one sits under.'),
      },
    },
    run((a: { space_id: string; title: string; blocks?: BlockInput[]; parent?: string }) => {
      requireSpace(a.space_id, actor, 'edit')
      return view(createWikiItem(a.space_id, actor, a.title, a))
    }),
  )

  server.registerTool(
    'read_wiki',
    {
      description: 'A wiki page as it is now, people\'s unsaved typing included: its title, the page it sits under, and its blocks top to bottom, each with the id update_wiki and comment take.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'wiki')
      return view(item)
    }),
  )

  server.registerTool(
    'update_wiki',
    {
      description: 'Change a wiki page block by block, live: everyone with it open sees the change. Only the blocks named change, so people typing elsewhere on the page are not disturbed. All the edits apply, or none when one can\'t. Give title to rename the page.',
      inputSchema: { item_id: z.string(), title: z.string().optional(), edits: z.array(edit).max(200).optional() },
    },
    run(async ({ item_id, title, edits }: { item_id: string; title?: string; edits?: WikiEdit[] }) => {
      const { item } = requireItem(item_id, actor, 'edit')
      expectKind(item, 'wiki')
      if (!title && !edits?.length) throw new Error('Give edits, or title.')
      if (edits?.length) await editWiki(item, edits, actor)
      if (title) updateItem(item.id, { title })
      return view(requireItem(item_id, actor).item)
    }),
  )

  server.registerTool(
    'render_wiki',
    {
      description: 'See a wiki page as people do, with the databases, boards and calendars shown in it: three screens from the top, or from from_screen. On a long page more_below_from_screen says where to go on from; a page is checked when you have seen all of it.',
      inputSchema: { item_id: z.string(), from_screen: z.number().int().min(1).optional().describe('First screen to show, default 1.') },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, from_screen }: { item_id: string; from_screen?: number }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'wiki')
        const height = 860
        const r = await renderView(item, viewerOf(actor), { width: 1100, height, max: 3, fromY: ((from_screen ?? 1) - 1) * height })
        return withImages(
          { item_id: item.id, title: item.title, url: itemUrl(PUBLIC_URL, item), screens: Math.ceil(r.height / height), page_errors: r.page_errors, ...(r.more_below !== undefined ? { more_below_from_screen: Math.floor(r.more_below / height) + 1 } : {}) },
          r.images.map((img) => ({ caption: `Screen ${Math.floor(img.y / height) + 1}:`, jpeg: img.jpeg })),
        )
      } catch (err) {
        return failure(err)
      }
    },
  )
}
