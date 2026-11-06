/**
 * What a wiki page is made of: BlockNote's blocks, and ours: a callout, a page inside the page, and
 * another item of the space shown in the page. Their contents are in shared/wiki-blocks.ts; the page
 * around them says, through WikiContext, what they can link to.
 */
import { createContext, lazy, type ReactNode, Suspense, useContext } from 'react'
import { BlockNoteSchema, createFileBlockConfig, defaultBlockSpecs, fileParse } from '@blocknote/core'
import { createReactBlockSpec, FileBlockWrapper, FileNameWithIcon, LinkWithCaption } from '@blocknote/react'
import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, FileQuestion } from 'lucide-react'
import { Link } from 'react-router'
import { ItemIcon, TYPE_LABEL } from '@/components/space/ItemIcon'
import { Skeleton } from '@/components/ui/skeleton'
import { api, type Item, type ItemType, type PublicMeta } from '@/lib/api'
import { artifactConfig, calloutConfig, safeAddress, subpageConfig } from '@shared/wiki-blocks'

const PublicBody = lazy(() => import('@/pages/PublicPage').then((m) => ({ default: m.PublicBody })))

/** The kinds drawn inside a page; the others (a spreadsheet, a document) are a link to open them. */
export const SHOWN_IN_PAGE: ItemType[] = ['database', 'kanban', 'calendar', 'timeline', 'dashboard', 'diagram', 'poll', 'compare', 'map', 'stock', 'weather', 'catalog']

/** What a published page may say about an item it links to; null: it is not published, so nothing. */
export type WikiLink = { title: string; type: ItemType; slug: string } | null

/** In the app, the space's items; on a public page, what the page may link to. */
export type WikiLinks = { spaceId: string; items: Item[]; links?: undefined } | { spaceId?: undefined; items?: undefined; links: Record<string, WikiLink> }

export const WikiContext = createContext<WikiLinks>({ links: {} })

const EMOJIS = ['💡', '⚠️', '✅', '❗', '📌', '🔥']

const createCallout = createReactBlockSpec(calloutConfig, {
  render: ({ block, editor, contentRef }) => (
    <div className="flex w-full gap-2.5 rounded-md bg-muted/70 px-3.5 py-3">
      <button
        type="button"
        contentEditable={false}
        aria-label="Change the mark"
        disabled={!editor.isEditable}
        className="h-6 shrink-0 cursor-pointer text-base leading-6 disabled:cursor-default"
        onClick={() => editor.updateBlock(block, { props: { emoji: EMOJIS[(EMOJIS.indexOf(block.props.emoji) + 1) % EMOJIS.length] } })}
      >
        {block.props.emoji}
      </button>
      <div ref={contentRef} className="min-w-0 flex-1" />
    </div>
  ),
})

const Gone = ({ children }: { children: ReactNode }) => (
  <div contentEditable={false} className="flex items-center gap-2 rounded-md border border-dashed px-3 py-2.5 text-sm text-muted-foreground">
    <FileQuestion className="size-4 shrink-0" /> {children}
  </div>
)

/** A row that opens an item: a page inside this one, or a kind that isn't drawn in a page. */
function OpenRow({ type, title, to, where }: { type: ItemType; title: string; to: string; where?: string }) {
  return (
    <Link to={to} data-wiki-link contentEditable={false} className="group flex items-center gap-2 rounded-md px-1.5 py-1 text-[15px] font-medium hover:bg-muted">
      <ItemIcon type={type} />
      <span className="min-w-0 truncate underline decoration-border underline-offset-4 group-hover:decoration-foreground/40">{title}</span>
      {where && <span className="shrink-0 text-xs text-muted-foreground">{where}</span>}
    </Link>
  )
}

function SubpageRow({ itemId }: { itemId: string }) {
  const wiki = useContext(WikiContext)
  if (wiki.links) {
    const link = wiki.links[itemId]
    return link ? <OpenRow type="wiki" title={link.title} to={`/p/${link.slug}`} /> : <Gone>A page that isn't published</Gone>
  }
  const page = wiki.items.find((i) => i.id === itemId)
  return page ? <OpenRow type="wiki" title={page.title} to={`/s/${wiki.spaceId}/${page.id}`} /> : <Gone>This page was deleted</Gone>
}

/** An item in the page, with its name and a way to open it, at a height that keeps the page readable. */
function Frame({ type, title, to, children }: { type: ItemType; title: string; to: string; children: ReactNode }) {
  return (
    <div data-wiki-frame contentEditable={false} className="my-1 w-full overflow-hidden rounded-lg border bg-background">
      <div className="flex h-9 items-center gap-2 border-b px-3">
        <ItemIcon type={type} />
        <span className="min-w-0 truncate text-[13px] font-medium">{title}</span>
        <span className="text-xs text-muted-foreground">{TYPE_LABEL[type]}</span>
        <Link to={to} className="ml-auto flex shrink-0 items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground">
          Open <ArrowUpRight className="size-3.5" />
        </Link>
      </div>
      <div className="h-[440px]">
        <Suspense fallback={<Skeleton className="m-3 h-[calc(100%-1.5rem)]" />}>{children}</Suspense>
      </div>
    </div>
  )
}

/** An item shown on a public page, from its own published version. */
function PublishedItem({ slug }: { slug: string }) {
  const source = `/public/p/${slug}`
  const meta = useQuery({ queryKey: ['public', source], queryFn: () => api.get<PublicMeta>(source), retry: false })
  if (!meta.data) return <Skeleton className="m-3 h-[calc(100%-1.5rem)]" />
  const m = meta.data
  const item: Item = { ...m.item, space_id: m.space.id, position: 0, created_by: '', created_at: m.item.updated_at }
  return <PublicBody item={item} source={source} base={`/api${source}`} />
}

/** An item of another space: its name only for those who can open it; for anyone else, not even that. */
function LinkElsewhere({ itemId }: { itemId: string }) {
  const found = useQuery({
    queryKey: ['item-link', itemId],
    queryFn: () => api.get<{ title: string; type: ItemType; space_id: string; space_title: string }>(`/items/${itemId}/link`),
    retry: false,
  })
  if (found.isPending) return <Skeleton className="my-1 h-10 w-full" />
  if (!found.data) return <Gone>This item was deleted, or you can't open it</Gone>
  const { title, type, space_id, space_title } = found.data
  return <OpenRow type={type} title={title} to={`/s/${space_id}/${itemId}`} where={space_title} />
}

function ArtifactFrame({ itemId, link }: { itemId: string; link: boolean }) {
  const wiki = useContext(WikiContext)
  if (wiki.links) {
    const found = wiki.links[itemId]
    if (!found) return <Gone>Something here isn't published</Gone>
    if (link || !SHOWN_IN_PAGE.includes(found.type)) return <OpenRow type={found.type} title={found.title} to={`/p/${found.slug}`} />
    return <Frame type={found.type} title={found.title} to={`/p/${found.slug}`}><PublishedItem slug={found.slug} /></Frame>
  }
  const item = wiki.items.find((i) => i.id === itemId)
  if (!item) return <LinkElsewhere itemId={itemId} />
  const to = `/s/${wiki.spaceId}/${item.id}`
  if (link || !SHOWN_IN_PAGE.includes(item.type)) return <OpenRow type={item.type} title={item.title} to={to} />
  return <Frame type={item.type} title={item.title} to={to}><PublicBody item={item} base="" /></Frame>
}

/**
 * A file, as BlockNote draws it, that opens when clicked. BlockNote opens one only from its editing
 * tools, so on a public page a reader had no way to it. While a page is edited, a click selects it.
 */
const createFile = createReactBlockSpec(createFileBlockConfig, {
  meta: { fileBlockAccept: ['*/*'] },
  parse: fileParse(),
  render: (props) => {
    const { url } = props.block.props
    return (
      <FileBlockWrapper {...props}>
        {url && safeAddress(url) ? (
          <a data-wiki-file href={url} target="_blank" rel="noreferrer" draggable={false} onClick={(e) => props.editor.isEditable && e.preventDefault()}>
            <FileNameWithIcon block={props.block} />
          </a>
        ) : undefined}
      </FileBlockWrapper>
    )
  },
  toExternalHTML: ({ block }) => {
    if (!block.props.url) return <p>Add file</p>
    const link = <a href={block.props.url}>{block.props.name || block.props.url}</a>
    return block.props.caption ? <LinkWithCaption caption={block.props.caption}>{link}</LinkWithCaption> : link
  },
})

const createSubpage = createReactBlockSpec(subpageConfig, { render: ({ block }) => <SubpageRow itemId={block.props.itemId} /> })
const createArtifact = createReactBlockSpec(artifactConfig, { render: ({ block }) => <ArtifactFrame itemId={block.props.itemId} link={block.props.link} /> })

export const wikiSchema = BlockNoteSchema.create({
  blockSpecs: { ...defaultBlockSpecs, file: createFile(), callout: createCallout(), subpage: createSubpage(), artifact: createArtifact() },
})
