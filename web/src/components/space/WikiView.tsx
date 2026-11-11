/**
 * A wiki page, as in Notion: one long page of blocks. People type in it together (BlockNote on the
 * page's live channel), press / to add a block, drag blocks to move them, put pages inside it and show
 * the space's databases, boards and calendars in it. Comments are on a block, in the comments panel.
 */
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { HocuspocusProvider } from '@hocuspocus/provider'
import { filterSuggestionItems, insertOrUpdateBlockForSlashMenu, type PartialBlock } from '@blocknote/core'
import { withCollaboration } from '@blocknote/core/yjs'
import { getDefaultReactSlashMenuItems, SideMenuController, SuggestionMenuController, useCreateBlockNote } from '@blocknote/react'
import { BlockNoteView } from '@blocknote/shadcn'
import '@blocknote/shadcn/style.css'
import { offset } from '@floating-ui/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, Globe, Link2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { ItemIcon } from '@/components/space/ItemIcon'
import { ArtifactPicker } from '@/components/space/wiki/ArtifactPicker'
import { WikiContext, type WikiLink, wikiSchema } from '@/components/space/wiki/blocks'
import { LinkDialog } from '@/components/space/wiki/LinkDialog'
import { SlashMenu } from '@/components/space/wiki/SlashMenu'
import { Skeleton } from '@/components/ui/skeleton'
import { buildWithSwarm, SWARM_INK } from '@/lib/agentSwarm'
import { api, atLeast, type Item, type ItemType, type Role, type SpaceDetail, type Thread } from '@/lib/api'
import { openChannel } from '@/lib/collab'
import { WIKI_FRAGMENT } from '@shared/wiki-blocks'

/** What a new comment would be on: a block. */
export type WikiSelection = { id: string; label: string }

type Block = { id: string; type: string; content?: unknown; props?: Record<string, unknown> }

/** A block in a few words, for "Comment on …". */
function blockLabel(block: Block, items: Item[]) {
  const content = Array.isArray(block.content) ? block.content : []
  const text = content.map((c: { text?: string }) => c.text ?? '').join('').replace(/\s+/g, ' ').trim()
  if (text) return text.length > 48 ? `${text.slice(0, 48)}…` : text
  return items.find((i) => i.id === block.props?.itemId)?.title ?? `this ${block.type === 'paragraph' ? 'line' : 'block'}`
}

/** The light or dark set of whatever the page sits in (a brand's public page can be dark). */
function useThemeOf() {
  const ref = useRef<HTMLDivElement>(null)
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  useLayoutEffect(() => setTheme(ref.current?.closest('.dark') ? 'dark' : 'light'), [])
  return [ref, theme] as const
}

/** The page's title, as big as Notion's; Enter goes on to the page. */
function Title({ item, canEdit }: { item: Item; canEdit: boolean }) {
  const queryClient = useQueryClient()
  const [title, setTitle] = useState(item.title)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => setTitle(item.title), [item.title])
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [title])
  const save = async () => {
    const next = title.trim()
    if (!next || next === item.title) return setTitle(item.title)
    await api.patch(`/items/${item.id}`, { title: next })
    await queryClient.invalidateQueries({ queryKey: ['space', item.space_id] })
  }
  return (
    <textarea
      ref={box}
      rows={1}
      value={title}
      readOnly={!canEdit}
      aria-label="Page title"
      placeholder="Untitled"
      onChange={(e) => setTitle(e.target.value.replace(/\n/g, ''))}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key !== 'Enter') return
        e.preventDefault()
        box.current?.blur()
        box.current?.closest('[data-wiki-page]')?.querySelector<HTMLElement>('.bn-editor')?.focus()
      }}
      className="block w-full resize-none overflow-hidden bg-transparent text-3xl leading-[1.15] font-bold tracking-tight outline-none placeholder:text-muted-foreground/40 sm:text-[40px]"
    />
  )
}

/** Where this page sits: the pages above it. */
function Trail({ item, items }: { item: Item; items: Item[] }) {
  const above: Item[] = []
  let at: Item | undefined = item
  while (at?.data.parent && above.length < 8) {
    at = items.find((i) => i.id === at!.data.parent)
    if (at) above.unshift(at)
  }
  if (!above.length) return null
  return (
    <nav aria-label="Pages above this one" className="mb-3 flex flex-wrap items-center gap-1 text-[13px] text-muted-foreground">
      {above.map((p) => (
        <span key={p.id} className="flex items-center gap-1">
          <Link to={`/s/${p.space_id}/${p.id}`} className="hover:text-foreground">{p.title}</Link>
          <ChevronRight className="size-3.5" />
        </span>
      ))}
      <span className="text-foreground">{item.title}</span>
    </nav>
  )
}

/**
 * Puts the + and the handle on a block's first line. BlockNote places them by fixed numbers for its
 * own text sizes; this reads where the line is, so it stays right for every block and any size.
 */
const onFirstLine = offset(({ elements, rects }) => {
  const reference = elements.reference as Element | { contextElement?: Element }
  const block = reference instanceof Element ? reference : reference.contextElement
  const content = block?.querySelector('.bn-block-content')
  if (!content) return {}
  const top = block!.getBoundingClientRect().top
  const text = content.querySelector('.bn-inline-content, :is(td, th) > *')
  const row = content.querySelector('.bn-file-name, [data-wiki-link], [data-wiki-frame] > :first-child')
  const box = (text ?? row ?? content).getBoundingClientRect()
  // The first of a block's lines; a row's middle; or the top of what has neither, a picture or a divider.
  const height = text ? parseFloat(getComputedStyle(text).lineHeight) || box.height : row ? box.height : Math.min(box.height, rects.floating.height)
  const middle = box.top - top + height / 2
  return { crossAxis: middle - rects.floating.height / 2 }
})

const sideMenuOptions = { useFloatingOptions: { middleware: [onFirstLine] } }

const ARTIFACT_MENU: Array<{ kind: ItemType; title: string; subtext: string; aliases: string[] }> = [
  { kind: 'database', title: 'Database', subtext: 'Show a table of records', aliases: ['table', 'records', 'crm'] },
  { kind: 'kanban', title: 'Kanban board', subtext: 'Show cards in columns', aliases: ['board', 'tasks'] },
  { kind: 'calendar', title: 'Calendar', subtext: 'Show events on their days', aliases: ['events', 'dates'] },
  { kind: 'timeline', title: 'Timeline', subtext: 'Show phases and milestones', aliases: ['roadmap', 'gantt'] },
  { kind: 'dashboard', title: 'Dashboard', subtext: 'Show charts and numbers', aliases: ['chart', 'report'] },
]

function Editor({ item, role, provider, me, items, threads, activeThreadId, onFocusThread, onSelection }: WikiViewProps & { provider: HocuspocusProvider; items: Item[] }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const canEdit = atLeast(role, 'edit')
  const [picking, setPicking] = useState<ItemType | 'any' | null>(null)
  const [linking, setLinking] = useState(false)
  const [frame, theme] = useThemeOf()

  const editor = useCreateBlockNote(
    withCollaboration({
      schema: wikiSchema,
      collaboration: {
        provider: provider as never,
        fragment: provider.document.getXmlFragment(WIKI_FRAGMENT),
        user: { name: me?.name ?? 'Someone', color: me?.color ?? '#3764e0' },
        showCursorLabels: 'activity',
      },
      uploadFile: async (file: File) => {
        const form = new FormData()
        form.append('file', file)
        const image = file.type.startsWith('image/')
        return (await api.post<{ url: string }>(`/spaces/${item.space_id}/${image ? 'uploads' : 'files'}`, form)).url
      },
    }),
    [provider],
  )

  // What an agent writes on the page, shown being built. The server names the blocks a change will
  // write (in its awareness state) just before it writes them: each is hidden as it arrives, then
  // framed and typed in from a layer above the editor (which puts back anything else changes in
  // its own text), and shown again once its build is done, one block after another.
  useEffect(() => {
    const awareness = provider.awareness
    if (!awareness) return
    const seen = new Map<number, number>()
    const stops: Array<() => void> = []
    const timers: number[] = []
    const hidden = new Map<string, HTMLStyleElement>()
    const show = (id: string) => {
      hidden.get(id)?.remove()
      hidden.delete(id)
    }
    const hide = (id: string) => {
      if (hidden.has(id)) return
      const rule = document.createElement('style')
      rule.textContent = `.bn-block-outer[data-id="${CSS.escape(id)}"] > .bn-block { visibility: hidden }`
      document.head.appendChild(rule)
      hidden.set(id, rule)
      // Never left hidden, whatever happens to the build.
      timers.push(window.setTimeout(() => show(id), 60_000))
    }
    // Changes made before the page opened are shown already.
    for (const [client, state] of awareness.getStates()) {
      const change = (state as { change?: unknown }).change
      if (typeof change === 'number') seen.set(client, change)
    }
    const kinds: Record<string, string> = { heading: 'Heading', paragraph: 'Text', bulletListItem: 'List item', numberedListItem: 'List item', checkListItem: 'To-do', quote: 'Quote', codeBlock: 'Code', table: 'Table', image: 'Picture', callout: 'Callout', subpage: 'Page' }
    const build = (ids: string[], tries: number) => {
      const root = frame.current
      if (!root) return ids.forEach(show)
      const found = ids.flatMap((id) => {
        const el = root.querySelector<HTMLElement>(`.bn-block-outer[data-id="${CSS.escape(id)}"]`)
        return el ? [el] : []
      })
      // The blocks arrive in their own message, just after the agent's state: wait for them.
      if (found.length < ids.length && tries < 15) {
        timers.push(window.setTimeout(() => build(ids, tries + 1), 120))
        return
      }
      if (!found.length) return ids.forEach(show)
      for (const id of ids) if (!found.some((el) => el.dataset.id === id)) show(id)
      if (getComputedStyle(root).position === 'static') root.style.position = 'relative'
      const base = root.getBoundingClientRect()
      const made: HTMLElement[] = []
      const parts = found.map((el) => {
        const id = el.dataset.id ?? ''
        const content = el.querySelector<HTMLElement>(':scope > .bn-block > .bn-block-content') ?? el
        const words = content.querySelector<HTMLElement>('.bn-inline-content') ?? content
        const r = content.getBoundingClientRect()
        const at = words.getBoundingClientRect()
        const look = getComputedStyle(words)
        const box = document.createElement('div')
        Object.assign(box.style, {
          position: 'absolute',
          left: `${r.left - base.left}px`,
          top: `${r.top - base.top}px`,
          width: `${r.width}px`,
          height: `${r.height}px`,
          fontFamily: look.fontFamily,
          fontSize: look.fontSize,
          fontWeight: look.fontWeight,
          fontStyle: look.fontStyle,
          color: look.color,
          lineHeight: look.lineHeight,
          letterSpacing: look.letterSpacing,
          paddingLeft: `${at.left - r.left}px`,
          paddingTop: `${Math.max(0, at.top - r.top)}px`,
          pointerEvents: 'none',
          zIndex: '5',
        })
        box.textContent = words.textContent ?? ''
        root.appendChild(box)
        made.push(box)
        const kind = el.querySelector('[data-content-type]')?.getAttribute('data-content-type') ?? ''
        // Built: the block itself takes its place, in its own look (bullets, pictures, colours).
        const built = () => {
          show(id)
          box.remove()
        }
        return { el: box, label: kinds[kind] ?? 'Block', built }
      })
      stops.push(
        buildWithSwarm(root, parts, SWARM_INK.wiki, () => {
          for (const m of made) m.remove()
          found.forEach((el) => show(el.dataset.id ?? ''))
        }),
      )
    }
    const onChange = () => {
      for (const [client, state] of awareness.getStates()) {
        const s = state as { user?: { agent?: boolean }; wrote?: unknown; change?: unknown }
        if (!s.user?.agent || typeof s.change !== 'number' || !Array.isArray(s.wrote) || seen.get(client) === s.change) continue
        seen.set(client, s.change)
        const ids = s.wrote.filter((x): x is string => typeof x === 'string')
        // Hidden before they arrive, so they are never seen all at once.
        ids.forEach(hide)
        timers.push(window.setTimeout(() => build(ids, 0), 80))
      }
    }
    awareness.on('change', onChange)
    return () => {
      awareness.off('change', onChange)
      for (const t of timers) clearTimeout(t)
      for (const stop of stops) stop()
      for (const id of [...hidden.keys()]) show(id)
    }
  }, [provider, frame])

  const addBlock = (block: PartialBlock<typeof wikiSchema.blockSchema>) => insertOrUpdateBlockForSlashMenu(editor, block as never)

  const addPage = async () => {
    try {
      const made = await api.post<Item>(`/spaces/${item.space_id}/items`, { type: 'wiki', title: 'Untitled page', parent: item.id })
      addBlock({ type: 'subpage', props: { itemId: made.id } })
      await queryClient.invalidateQueries({ queryKey: ['space', item.space_id] })
      navigate(`/s/${item.space_id}/${made.id}`)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  const slashItems = () => {
    // A group's items sit together, so the callout goes in with the other basic blocks.
    const basics = getDefaultReactSlashMenuItems(editor)
    const after = basics.findLastIndex((i) => i.group === 'Basic blocks') + 1
    basics.splice(after, 0, {
      title: 'Callout',
      subtext: 'A note set apart from the text',
      aliases: ['note', 'tip', 'warning'],
      group: 'Basic blocks',
      icon: <span>💡</span>,
      onItemClick: () => addBlock({ type: 'callout' }),
    })
    return [...links(), ...basics, ...shown()]
  }

  const links = () => [
    {
      title: 'Artifact',
      subtext: 'Show or link anything from this space or another',
      aliases: ['link', 'item', 'embed', 'space', 'sheet', 'document', 'slides', 'poll', 'map', 'wiki'],
      group: 'Link',
      icon: <Link2 />,
      onItemClick: () => setPicking('any'),
    },
    {
      title: 'Web link',
      subtext: 'A link to a web page, where the cursor is',
      aliases: ['link', 'url', 'address', 'website'],
      group: 'Link',
      icon: <Globe />,
      onItemClick: () => setLinking(true),
    },
    {
      title: 'Page',
      subtext: 'A new page inside this one',
      aliases: ['subpage', 'child', 'new page'],
      group: 'Link',
      icon: <ItemIcon type="wiki" />,
      onItemClick: addPage,
    },
  ]

  const shown = () =>
    ARTIFACT_MENU.map(({ kind, title, subtext, aliases }) => ({
      title,
      subtext,
      aliases,
      group: 'Show in this page',
      icon: <ItemIcon type={kind} />,
      onItemClick: () => setPicking(kind),
    }))

  const open = useMemo(() => threads.filter((t) => !t.resolved && t.anchor.kind === 'block'), [threads])
  const blockOf = (t: Thread) => (t.anchor.kind === 'block' ? t.anchor.id : '')

  // A block people talk about is marked; the open thread's block is marked more, and brought into view.
  const marks = open
    .map((t) => `[data-wiki-page] .bn-block-outer[data-id="${blockOf(t)}"] > .bn-block { background: ${t.id === activeThreadId ? 'rgb(250 204 21 / 0.28)' : 'rgb(250 204 21 / 0.12)'}; border-radius: 4px; cursor: pointer; }`)
    .join('\n')
  useEffect(() => {
    const thread = threads.find((t) => t.id === activeThreadId)
    if (!thread || thread.anchor.kind !== 'block') return
    const block = frame.current?.querySelector<HTMLElement>(`.bn-block-outer[data-id="${thread.anchor.id}"]`)
    block?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    // A chat message about words in the block (gone to from the chat): the words are selected again.
    const quote = thread.anchor.quote
    if (!block || !quote) return
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const at = n.textContent?.indexOf(quote) ?? -1
      if (at < 0) continue
      const range = document.createRange()
      range.setStart(n, at)
      range.setEnd(n, at + quote.length)
      block.closest<HTMLElement>('[contenteditable="true"]')?.focus({ preventScroll: true })
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
      break
    }
  }, [activeThreadId, threads, frame])

  return (
    <div
      ref={frame}
      onClick={(e) => {
        const id = (e.target as HTMLElement).closest('.bn-block-outer')?.getAttribute('data-id')
        const thread = id ? open.find((t) => blockOf(t) === id) : null
        if (thread) onFocusThread(thread.id)
      }}
    >
      <style>{marks}</style>
      <WikiContext.Provider value={{ spaceId: item.space_id, items }}>
        <BlockNoteView
          editor={editor}
          theme={theme}
          editable={canEdit}
          slashMenu={false}
          sideMenu={false}
          onSelectionChange={() => {
            const block = editor.getTextCursorPosition().block as unknown as Block
            onSelection({ id: block.id, label: blockLabel(block, items) })
          }}
        >
          <SuggestionMenuController triggerCharacter="/" suggestionMenuComponent={SlashMenu} getItems={async (query) => filterSuggestionItems(slashItems(), query)} />
          <SideMenuController floatingUIOptions={sideMenuOptions} />
        </BlockNoteView>
      </WikiContext.Provider>
      {picking && (
        <ArtifactPicker
          kind={picking}
          items={items}
          here={item.id}
          spaceId={item.space_id}
          onClose={() => setPicking(null)}
          onPick={(itemId, link) => {
            setPicking(null)
            addBlock({ type: 'artifact', props: { itemId, link } })
          }}
        />
      )}
      {linking && (
        <LinkDialog
          onClose={() => setLinking(false)}
          onAdd={(url, text) => {
            setLinking(false)
            editor.focus()
            editor.createLink(url, text || url)
          }}
        />
      )}
    </div>
  )
}

const Loading = () => (
  <div className="space-y-3 px-5 pt-4 sm:px-[54px]">
    <Skeleton className="h-5 w-2/3" />
    <Skeleton className="h-5 w-1/2" />
    <Skeleton className="h-5 w-3/5" />
  </div>
)

/** A page to read: the same blocks, nothing to change (a published page, a screenshot). */
export function WikiBlocks({ blocks, links, items, spaceId }: { blocks: unknown[]; links?: Record<string, WikiLink>; items?: Item[]; spaceId?: string }) {
  const [frame, theme] = useThemeOf()
  const editor = useCreateBlockNote({ schema: wikiSchema, initialContent: (blocks.length ? blocks : undefined) as never }, [blocks])
  return (
    <div ref={frame}>
      <WikiContext.Provider value={links ? { links } : { spaceId: spaceId!, items: items! }}>
        <BlockNoteView editor={editor} theme={theme} editable={false} sideMenu={false} formattingToolbar={false} slashMenu={false} />
      </WikiContext.Provider>
    </div>
  )
}

/** The page's column: as wide as a page you read, its title and text on one line. */
const Page = ({ title, children }: { title: ReactNode; children: ReactNode }) => (
  <div data-wiki-page className="h-full overflow-y-auto bg-background">
    <div className="mx-auto max-w-[900px] pt-12 pb-32">
      <div className="px-5 pb-3 sm:px-[54px]">{title}</div>
      {children}
    </div>
  </div>
)

/** A wiki page on its published page. */
export function WikiPublic({ source, title }: { source: string; title: string }) {
  const page = useQuery({ queryKey: ['public-wiki', source], queryFn: () => api.get<{ blocks: unknown[]; links: Record<string, WikiLink> }>(`${source}/wiki`) })
  return (
    <Page title={<h1 className="text-3xl leading-[1.15] font-bold tracking-tight sm:text-[40px]">{title}</h1>}>
      {page.data ? <WikiBlocks blocks={page.data.blocks} links={page.data.links} /> : <Loading />}
    </Page>
  )
}

export type WikiViewProps = {
  item: Item
  role: Role
  me?: { name: string; color: string }
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (selection: WikiSelection | null) => void
  /** Drawn for a screenshot: read once, nothing to edit. */
  render?: boolean
  onReady?: () => void
}

/** Opens a page's live channel; the editor starts once the first sync has arrived. */
function useWikiChannel(itemId: string, on: boolean) {
  const [state, setState] = useState<{ provider: HocuspocusProvider; synced: boolean } | null>(null)
  useEffect(() => {
    if (!on) return
    const provider = openChannel(`wiki.${itemId}`, { onSynced: () => setState((s) => (s ? { ...s, synced: true } : s)) })
    setState({ provider, synced: false })
    return () => {
      provider.destroy()
      setState(null)
    }
  }, [itemId, on])
  return state?.synced ? state.provider : null
}

export function WikiView(props: WikiViewProps) {
  const { item, role, render, onReady } = props
  const detail = useQuery({ queryKey: ['space', item.space_id], queryFn: () => api.get<SpaceDetail>(`/spaces/${item.space_id}`) })
  const items = detail.data?.items ?? []
  const provider = useWikiChannel(item.id, !render)
  const blocks = useQuery({ queryKey: ['wiki', item.id], queryFn: () => api.get<{ blocks: unknown[] }>(`/items/${item.id}/wiki`), enabled: !!render })

  // For a screenshot: the time for the items shown in the page to load what they show.
  useEffect(() => {
    if (!blocks.data || !onReady) return
    const id = setTimeout(onReady, 1500)
    return () => clearTimeout(id)
  }, [blocks.data, onReady])

  const title = (
    <>
      <Trail item={item} items={items} />
      <Title item={item} canEdit={atLeast(role, 'edit') && !render} />
    </>
  )
  if (render) return <Page title={title}>{blocks.data && detail.data ? <WikiBlocks blocks={blocks.data.blocks} items={items} spaceId={item.space_id} /> : <Loading />}</Page>
  return <Page title={title}>{provider && detail.data ? <Editor key={item.id} {...props} provider={provider} items={items} /> : <Loading />}</Page>
}
