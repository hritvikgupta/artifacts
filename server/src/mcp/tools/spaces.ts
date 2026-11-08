/** Spaces: the one link a team opens, its items and members, and who can do what with the invite link. */
import { z } from 'zod'
import { listSpaceAgents } from '../../agents.ts'
import { brandView, spaceBrand } from '../../brands.ts'
import { listThreads } from '../../comments.ts'
import { itemUrl } from '../../items.ts'
import { differsFromPublished, publish, publishableItem, publishState, setPublishOptions, unpublish } from '../../publish.ts'
import { createSpace, getItem, listItems, listMembers, listSpaces, requireSpace, SHARE_ROLES, updateSpace } from '../../spaces.ts'
import { inviteUrl, PUBLIC_URL, run, spaceUrl, type ToolContext } from '../util.ts'

export function registerSpaceTools({ server, actor }: ToolContext) {
  server.registerTool(
    'list_spaces',
    { description: 'List the spaces you can open, most recently changed first.', inputSchema: {} },
    run(() =>
      (listSpaces(actor) as Array<{ id: string; title: string; role: string; item_count: number; updated_at: number }>).map((s) => ({
        space_id: s.id, title: s.title, your_access: s.role, items: s.item_count, url: spaceUrl(s.id), updated_at: new Date(s.updated_at).toISOString(),
      })),
    ),
  )

  server.registerTool(
    'create_space',
    {
      description: 'Create a space: one shareable link that will hold the spreadsheets, documents and PDFs you add. Returns its URL and an invite link for the team.',
      inputSchema: { title: z.string().describe('Short title people will see'), description: z.string().optional() },
    },
    run(({ title, description }: { title: string; description?: string }) => {
      const space = createSpace(actor, title, description)
      return { space_id: space.id, url: spaceUrl(space.id), invite_url: inviteUrl(space), invite_access: space.share_role }
    }),
  )

  server.registerTool(
    'get_space',
    {
      description:
        'Show a space: its items (with ids and links), its people and agents, open comment counts, and its brand (the company look its public pages wear: name, logo, colour, fonts). Match the brand in what you make for the space: its colour, fonts and logo in decks, designs and pages. Make or change a brand with create_brand and update_brand, and put it on the space with set_space_brand.',
      inputSchema: { space_id: z.string() },
    },
    run(({ space_id }: { space_id: string }) => {
      const { space, role } = requireSpace(space_id, actor)
      const threads = listThreads({ spaceId: space.id })
      const brand = spaceBrand(space.id)
      const view = brand && brandView(brand)
      return {
        space_id: space.id,
        title: space.title,
        description: space.description,
        url: spaceUrl(space.id),
        your_access: role,
        invite_url: role === 'owner' ? inviteUrl(space) : undefined,
        invite_access: space.share_role,
        items: listItems(space.id).map((i) => ({
          item_id: i.id, type: i.type, title: i.title, url: itemUrl(PUBLIC_URL, i),
          open_comments: threads.filter((t) => t.item_id === i.id && !t.resolved).length,
        })),
        members: listMembers(space.id).map((m) => ({ name: m.name, email: m.email, access: m.role })),
        agents: listSpaceAgents(space.id).map((a) => ({ name: a.name, kind: a.kind, owner: a.owner.name, access: a.role, status: a.status })),
        brand: view
          ? {
              name: view.name,
              website: view.website || undefined,
              color: view.color,
              page_theme: view.theme,
              heading_font: view.heading_font || undefined,
              body_font: view.body_font || undefined,
              logo_url: view.logo ? `${PUBLIC_URL}${view.logo}` : undefined,
              logo_for_dark_url: view.logo_dark ? `${PUBLIC_URL}${view.logo_dark}` : undefined,
              icon_url: view.icon ? `${PUBLIC_URL}${view.icon}` : undefined,
            }
          : null,
        published: listItems(space.id).filter((i) => i.published).map((i) => i.id),
      }
    }),
  )

  server.registerTool(
    'share_space',
    {
      description: 'Set what people who open the invite link can do (view, comment or edit) and get the link. Owner only.',
      inputSchema: { space_id: z.string(), access: z.enum(SHARE_ROLES).optional() },
    },
    run(({ space_id, access }: { space_id: string; access?: (typeof SHARE_ROLES)[number] }) => {
      const { space } = requireSpace(space_id, actor, 'owner')
      const next = access ? updateSpace(space.id, { share_role: access }) : space
      return { invite_url: inviteUrl(next), invite_access: next.share_role }
    }),
  )

  server.registerTool(
    'publish_item',
    {
      description:
        "Publish an item as a public web page anyone can open without signing in, in the space's brand (its logo, colours, fonts, header and footer), or publish the changes made since. Returns the page's URL to send. Publish only when the person asks you to publish or share it outside the space, and only on the space owner's say: the owner asked you in the chat, or you work on your own key and your owner owns the space.",
      inputSchema: {
        item_id: z.string(),
        allow_download: z.boolean().optional().describe('Visitors can download it: a sheet as .xlsx, a document, deck or PDF as PDF. Left out: unchanged (off on a first publish).'),
        allow_copy: z.boolean().optional().describe('Signed-in visitors can make a copy in their own space. Left out: unchanged (off on a first publish).'),
        plain: z.boolean().optional().describe("true: only the item on a padded page, without the brand's header and footer; false: with them. Left out: unchanged (with them on a first publish)."),
      },
    },
    run(async ({ item_id, allow_download, allow_copy, plain }: { item_id: string; allow_download?: boolean; allow_copy?: boolean; plain?: boolean }) => {
      const item = publishableItem(item_id, actor)
      const published = (await publishState(item)).published
      const changed = published && (await differsFromPublished(item))
      setPublishOptions(item, { download: allow_download, copy: allow_copy, plain })
      if (!published || changed) await publish(item)
      const now = await publishState(getItem(item.id)!)
      const brand = spaceBrand(item.space_id)
      return {
        item_id: item.id,
        title: item.title,
        url: `${PUBLIC_URL}/p/${now.slug}`,
        done: !published ? 'published' : changed ? 'published its changes' : 'already published with no changes since',
        allow_download: now.download,
        allow_copy: now.copy,
        page: now.plain ? 'plain: only the item, without header and footer' : 'with the brand’s header and footer',
        brand: brand ? brand.name : 'none: the page shows the space’s name instead of a logo',
      }
    }),
  )

  server.registerTool(
    'unpublish_item',
    {
      description: "Take an item's public page off the web. Its address stops working until it is published again, then it is the same address. Only when the person asks, and only on the space owner's say, as for publish_item.",
      inputSchema: { item_id: z.string() },
    },
    run(({ item_id }: { item_id: string }) => {
      const item = publishableItem(item_id, actor)
      unpublish(item)
      return { item_id: item.id, title: item.title, done: 'unpublished' }
    }),
  )
}
