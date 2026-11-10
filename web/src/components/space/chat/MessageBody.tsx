import type { ReactNode } from 'react'
import { Link } from 'react-router'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ItemIcon } from '@/components/space/ItemIcon'
import type { ChatMessage, Item } from '@/lib/api'
import { cn } from '@/lib/utils'

type MdNode = { type: string; value?: string; children?: MdNode[]; data?: Record<string, unknown> }

/** Sets off each "@name" of the message's mentions (outside links and code) as a span the chat draws as a chip. */
function remarkMentions(mentions: ChatMessage['mentions']) {
  const names = mentions.map((m) => m.name).sort((a, b) => b.length - a.length)
  const pattern = new RegExp(`(${names.map((n) => `@${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).join('|')})`, 'g')
  const split = (node: MdNode) => {
    if (!node.children || node.type === 'link') return
    node.children = node.children.flatMap((child) => {
      if (child.type !== 'text' || !child.value) return (split(child), [child])
      return child.value
        .split(pattern)
        .filter(Boolean)
        .map((part): MdNode => {
          const mention = part.startsWith('@') ? mentions.find((m) => m.name === part.slice(1)) : undefined
          return mention ? { type: 'text', value: part, data: { hName: 'span', hProperties: { dataMention: mention.kind } } } : { type: 'text', value: part }
        })
    })
  }
  return () => (tree: MdNode) => {
    if (names.length) split(tree)
  }
}

/** A link as the chat shows it: an item of this space as its chip, another Folio page in place, the web in a new tab. */
function ChatLink({ href, children, spaceId, items }: { href?: string; children: ReactNode; spaceId: string; items: Map<string, Item> }) {
  if (!href) return <>{children}</>
  let url: URL
  try {
    url = new URL(href, window.location.origin)
  } catch {
    return <>{children}</>
  }
  const [, s, space, itemId] = url.pathname.split('/')
  const item = s === 's' && space === spaceId && itemId ? items.get(itemId) : undefined
  if (item) {
    return (
      <Link
        to={`/s/${spaceId}/${item.id}`}
        title={item.title}
        className="mx-px inline-flex max-w-full items-center gap-1 rounded-md border bg-background px-1.5 align-[-3px] text-[13px] leading-5 font-medium text-foreground no-underline hover:bg-muted"
      >
        <ItemIcon type={item.type} className="size-3.5 shrink-0" />
        <span className="truncate">{item.title}</span>
      </Link>
    )
  }
  // A bare address reads as its site and the start of its path (all of it on hover), not the whole URL.
  const bare = typeof children === 'string' && (children === href || href.endsWith(children))
  const short = `${url.host.replace(/^www\./, '')}${url.pathname === '/' ? '' : url.pathname}`
  const label = bare ? (short.length > 40 ? `${short.slice(0, 39)}…` : short) : children
  const style = 'font-medium text-blue-700 underline decoration-blue-700/30 underline-offset-2 hover:decoration-blue-700'
  if (url.origin === window.location.origin) {
    return (
      <Link to={url.pathname + url.search + url.hash} className={cn(style, 'break-words')}>
        {label}
      </Link>
    )
  }
  return (
    <a href={url.href} target="_blank" rel="noopener noreferrer" title={url.href} className={style}>
      {label}
    </a>
  )
}

/** A chat message's text, as Markdown (links, bold, lists, code), with its @mentions set off and its items as chips. */
export function MessageBody({ message, spaceId, items }: { message: ChatMessage; spaceId: string; items: Map<string, Item> }) {
  const components: Components = {
    p: ({ children }) => <p className="mb-1.5 whitespace-pre-wrap last:mb-0">{children}</p>,
    h1: ({ children }) => <p className="mt-2 mb-1 font-semibold first:mt-0">{children}</p>,
    h2: ({ children }) => <p className="mt-2 mb-1 font-semibold first:mt-0">{children}</p>,
    h3: ({ children }) => <p className="mt-2 mb-1 font-semibold first:mt-0">{children}</p>,
    h4: ({ children }) => <p className="mt-2 mb-1 font-semibold first:mt-0">{children}</p>,
    ul: ({ children }) => <ul className="mb-1.5 list-disc space-y-0.5 pl-5 last:mb-0 marker:text-muted-foreground">{children}</ul>,
    ol: ({ children }) => <ol className="mb-1.5 list-decimal space-y-0.5 pl-5 last:mb-0 marker:text-muted-foreground">{children}</ol>,
    li: ({ children }) => <li className="pl-0.5">{children}</li>,
    strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
    blockquote: ({ children }) => <blockquote className="mb-1.5 border-l-2 pl-3 text-muted-foreground last:mb-0">{children}</blockquote>,
    hr: () => <hr className="my-2 border-border" />,
    code: ({ children, className }) =>
      className ? <code className={className}>{children}</code> : <code className="rounded bg-muted px-1 py-px font-mono text-[12.5px]">{children}</code>,
    pre: ({ children }) => <pre className="mb-1.5 overflow-x-auto rounded-md border bg-muted/50 px-3 py-2 font-mono text-[12px] leading-relaxed last:mb-0">{children}</pre>,
    table: ({ children }) => (
      <div className="mb-1.5 overflow-x-auto rounded-md border last:mb-0">
        <table className="w-full text-[12.5px]">{children}</table>
      </div>
    ),
    th: ({ children }) => <th className="border-b bg-muted/50 px-2 py-1 text-left font-medium">{children}</th>,
    td: ({ children }) => <td className="border-b px-2 py-1 align-top [tr:last-child_&]:border-b-0">{children}</td>,
    img: ({ src, alt }) => <ChatLink href={typeof src === 'string' ? src : undefined} spaceId={spaceId} items={items}>{alt || 'image'}</ChatLink>,
    a: ({ href, children }) => <ChatLink href={href} spaceId={spaceId} items={items}>{children}</ChatLink>,
    span: ({ node, children }) => {
      const kind = node?.properties?.dataMention
      if (!kind) return <span>{children}</span>
      return <span className={cn('rounded px-0.5 font-medium', kind === 'agent' ? 'bg-violet-100 text-violet-800' : 'bg-blue-100 text-blue-800')}>{children}</span>
    },
  }
  return (
    <div className="text-[13px] leading-[1.625] text-ink break-words">
      <Markdown remarkPlugins={[remarkGfm, remarkMentions(message.mentions)]} components={components}>
        {message.body}
      </Markdown>
    </div>
  )
}

/** A message's text on one line (a reply's quote of what it answers): the words without the Markdown. */
export function MessageLine({ body }: { body: string }) {
  return (
    <Markdown remarkPlugins={[remarkGfm]} allowedElements={[]} unwrapDisallowed>
      {body}
    </Markdown>
  )
}
