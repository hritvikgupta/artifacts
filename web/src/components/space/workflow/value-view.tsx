/**
 * A value from a run (a block's output or input, the run's result), as people read it: text as Markdown,
 * yes / no, numbers, lists and tables, fields as labelled rows, the items a step made as links. The JSON
 * it was is one click away, never the first thing shown.
 */
import { createContext, isValidElement, type ReactNode, useContext, useState } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Link } from 'react-router'
import { ChevronRight } from 'lucide-react'
import { ItemIcon } from '@/components/space/ItemIcon'
import type { ItemType } from '@/lib/api'
import { cn } from '@/lib/utils'

/** An Agent's own outputs besides its answer: shown as one line of details, not as fields. */
const AGENT_META = new Set(['model', 'tokens', 'toolCalls', 'providerTiming', 'cost', '_responseFormatWarning'])

/** A field's name in words: "urgent_count" is "Urgent count", "selectedPath" is "Selected path". */
export const fieldWords = (key: string) => key.replace(/[_-]+/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase())

/** Text that holds JSON (a result kept as text) is read as the JSON it holds. */
function parsed(v: unknown): unknown {
  if (typeof v !== 'string') return v
  const t = v.trim()
  if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) {
    try {
      return JSON.parse(t)
    } catch {
      return v
    }
  }
  return v
}
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const isPrimitive = (v: unknown) => v === null || ['string', 'number', 'boolean'].includes(typeof v)
type ItemRef = { id: string; type: string; title: string; url?: string; created?: boolean }
const isItemRef = (v: unknown): v is ItemRef => isRecord(v) && typeof v.id === 'string' && typeof v.type === 'string' && typeof v.title === 'string'

/** The space's items by id, to show a link to one as its badge (its kind's icon and its title). */
export const SpaceItems = createContext<Map<string, { title: string; type: string }>>(new Map())

const linkStyle = 'break-words font-medium text-blue-700 underline decoration-blue-700/30 underline-offset-2 hover:decoration-blue-700 dark:text-blue-400'
/** The words of a link's text, when it is plain text (a bare address written as its own link). */
const plain = (children: ReactNode): string | null => (typeof children === 'string' ? children : Array.isArray(children) && children.every((c) => typeof c === 'string') ? children.join('') : null)

/** An item of the space as a badge: its kind's icon and its title, opening it. */
function ItemBadge({ id, title, type, to }: { id: string; title: string; type: string; to: string }) {
  return (
    <Link to={to} title={title} data-item={id} className="mx-px inline-flex max-w-full items-center gap-1 rounded-md border bg-background px-1.5 align-[-3px] text-[12.5px] leading-5 font-medium text-foreground no-underline hover:bg-muted">
      <ItemIcon type={type as ItemType} className="size-3.5 shrink-0" />
      <span className="truncate">{title}</span>
    </Link>
  )
}

/**
 * A link as a run shows it: an item of this space as its badge, another page of the app in place, the web
 * in a new tab under a short name (its site and the start of its path; the whole address on hover), and an
 * email address as the text it is.
 */
function ValueLink({ href, children }: { href: string; children: ReactNode }) {
  const items = useContext(SpaceItems)
  let url: URL
  try {
    url = new URL(href, window.location.origin)
  } catch {
    return <>{children}</>
  }
  if (url.protocol === 'mailto:') return <>{children}</>
  const text = plain(children)
  const bare = text !== null && (text === href || href.endsWith(text) || text === url.host + url.pathname)
  // A page of an item of this space (whichever address the app was reached at): its badge.
  const [, s, , itemId] = url.pathname.split('/')
  const item = s === 's' && itemId ? items.get(itemId) : undefined
  if (item && bare) return <ItemBadge id={itemId} title={item.title} type={item.type} to={url.pathname + url.search + url.hash} />
  if (url.origin === window.location.origin) return <Link to={url.pathname + url.search + url.hash} className={linkStyle}>{children}</Link>
  const short = `${url.host.replace(/^www\./, '')}${url.pathname === '/' ? '' : url.pathname}`
  return (
    <a href={url.href} target="_blank" rel="noopener noreferrer" title={url.href} className={linkStyle}>
      {bare ? (short.length > 42 ? `${short.slice(0, 41)}…` : short) : children}
    </a>
  )
}

const MD: Components = {
  p: ({ children }) => <p className="mb-1.5 last:mb-0">{children}</p>,
  h1: ({ children }) => <p className="mt-2 mb-1 font-semibold first:mt-0">{children}</p>,
  h2: ({ children }) => <p className="mt-2 mb-1 font-semibold first:mt-0">{children}</p>,
  h3: ({ children }) => <p className="mt-2 mb-1 font-semibold first:mt-0">{children}</p>,
  h4: ({ children }) => <p className="mt-2 mb-1 font-semibold first:mt-0">{children}</p>,
  ul: ({ children }) => <ul className="mb-1.5 list-disc space-y-0.5 pl-5 marker:text-muted-foreground last:mb-0">{children}</ul>,
  ol: ({ children }) => <ol className="mb-1.5 list-decimal space-y-0.5 pl-5 marker:text-muted-foreground last:mb-0">{children}</ol>,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  blockquote: ({ children }) => <blockquote className="mb-1.5 border-l-2 pl-3 text-muted-foreground last:mb-0">{children}</blockquote>,
  hr: () => <hr className="my-2 border-border" />,
  code: ({ children, className }) => (className ? <code className={className}>{children}</code> : <code className="rounded bg-muted px-1 py-px font-mono text-[12px]">{children}</code>),
  pre: ({ children }) => <pre className="mb-1.5 overflow-x-auto rounded-md border bg-muted/50 px-2.5 py-2 font-mono text-[11.5px] leading-relaxed last:mb-0">{children}</pre>,
  table: ({ children }) => (
    <div className="mb-1.5 overflow-x-auto rounded-md border last:mb-0">
      <table className="w-full text-[12px]">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border-b bg-muted/50 px-2 py-1 text-left font-medium">{children}</th>,
  td: ({ children }) => <td className="border-b px-2 py-1 align-top [tr:last-child_&]:border-b-0">{children}</td>,
  a: ({ href, children }) => (href ? <ValueLink href={href}>{children}</ValueLink> : <>{children}</>),
}

/** Text: a short line as it is (a link when it is one), anything longer as Markdown. */
function TextView({ text }: { text: string }) {
  const t = text.trim()
  if (/^https?:\/\/\S+$/.test(t)) return <ValueLink href={t}>{t}</ValueLink>
  if (!t.includes('\n') && t.length <= 140 && !/[*_`#[\]|>]/.test(t)) return <span className="break-words">{t}</span>
  return (
    <div className="min-w-0 break-words">
      <Markdown remarkPlugins={[remarkGfm]} components={MD}>
        {t}
      </Markdown>
    </div>
  )
}

/** The items a step created or changed, as their badges, with whether it made or changed each. */
function ItemsView({ items }: { items: ItemRef[] }) {
  return (
    <div className="flex flex-col items-start gap-1">
      {items.map((it) => {
        let to = ''
        try {
          to = it.url ? new URL(it.url, window.location.origin).pathname : ''
        } catch {
          to = ''
        }
        return (
          <span key={it.id} className="flex max-w-full min-w-0 items-center gap-1.5">
            {to ? <ItemBadge id={it.id} title={it.title} type={it.type} to={to} /> : <span className="truncate font-medium">{it.title}</span>}
            {it.created !== undefined && <span className="shrink-0 text-xs text-muted-foreground">{it.created ? 'created' : 'updated'}</span>}
          </span>
        )
      })}
    </div>
  )
}

function ListView({ items, depth }: { items: unknown[]; depth: number }) {
  if (!items.length) return <span className="text-muted-foreground">None</span>
  if (items.every(isItemRef)) return <ItemsView items={items} />
  if (items.every((x) => isPrimitive(x)))
    return (
      <ul className="list-disc space-y-0.5 pl-4 marker:text-muted-foreground">
        {items.map((x, i) => (
          <li key={i}>
            <ValueView value={x} depth={depth + 1} />
          </li>
        ))}
      </ul>
    )
  // Rows of the same few plain fields: a table.
  const keys = [...new Set(items.flatMap((x) => (isRecord(x) ? Object.keys(x) : [])))]
  if (items.every((x) => isRecord(x) && Object.values(x).every(isPrimitive)) && keys.length <= 5 && items.length <= 50)
    return (
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-[12px]">
          <thead>
            <tr>{keys.map((k) => <th key={k} className="border-b bg-muted/50 px-2 py-1 text-left font-medium">{fieldWords(k)}</th>)}</tr>
          </thead>
          <tbody>
            {items.map((x, i) => (
              <tr key={i}>{keys.map((k) => <td key={k} className="border-b px-2 py-1 align-top [tr:last-child_&]:border-b-0"><ValueView value={(x as Record<string, unknown>)[k]} depth={depth + 1} /></td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  return (
    <div className="flex flex-col gap-1.5">
      {items.map((x, i) => (
        <div key={i} className="rounded-md border px-2 py-1.5">
          <ValueView value={x} depth={depth + 1} />
        </div>
      ))}
    </div>
  )
}

function ObjectView({ obj, depth }: { obj: Record<string, unknown>; depth: number }) {
  const keys = Object.keys(obj).filter((k) => !AGENT_META.has(k))
  if (!keys.length) return <span className="text-muted-foreground">Nothing</span>
  // An answer in words only: the words.
  if (keys.length === 1 && keys[0] === 'content') return <ValueView value={obj.content} depth={depth} />
  return (
    <dl className="grid min-w-0 grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5">
      {keys.map((k) => {
        // A field given its own view (a block's Response Format as its fields): under its name, across the whole width.
        if (isValidElement(obj[k]))
          return (
            <div key={k} className="contents">
              <dt className="col-span-2 truncate pt-0.5 text-xs font-medium text-muted-foreground" title={k}>{fieldWords(k)}</dt>
              <dd className="col-span-2 -mt-1 min-w-0">{obj[k] as ReactNode}</dd>
            </div>
          )
        const v = parsed(obj[k])
        const nested = (isRecord(v) && Object.keys(v).length > 0) || (Array.isArray(v) && v.length > 0 && !v.every(isPrimitive) && !v.every(isItemRef))
        // Long text and anything with parts of its own read under their name, across the whole width.
        const wide = nested || (typeof v === 'string' && (v.length > 60 || v.includes('\n'))) || (Array.isArray(v) && v.length > 0 && !v.every(isPrimitive))
        return (
          <div key={k} className="contents">
            <dt className={cn('truncate pt-px text-muted-foreground', wide && 'col-span-2 pt-0.5 pb-0 text-xs font-medium')} title={k}>{fieldWords(k)}</dt>
            <dd className={cn('min-w-0', wide && 'col-span-2 -mt-1')}>{nested && depth >= 1 ? <Fold label={Array.isArray(v) ? `${v.length} ${v.length === 1 ? 'entry' : 'entries'}` : `${Object.keys(v as object).length} ${Object.keys(v as object).length === 1 ? 'field' : 'fields'}`}><ValueView value={v} depth={depth + 1} /></Fold> : <ValueView value={v} depth={depth + 1} />}</dd>
          </div>
        )
      })}
    </dl>
  )
}

/** Something deeper, shut until opened. */
function Fold({ label, children }: { label: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex items-center gap-1 text-muted-foreground hover:text-foreground">
        <ChevronRight className={cn('size-3 transition-transform', open && 'rotate-90')} />
        {label}
      </button>
      {open && <div className="mt-1 border-l pl-2.5">{children}</div>}
    </div>
  )
}

/** Any value, read as people read it. */
export function ValueView({ value, depth = 0 }: { value: unknown; depth?: number }) {
  const v = parsed(value)
  if (v === null || v === undefined || v === '') return <span className="text-muted-foreground">—</span>
  if (typeof v === 'boolean') return <span>{v ? 'Yes' : 'No'}</span>
  if (typeof v === 'number') return <span className="tabular-nums">{v.toLocaleString()}</span>
  if (typeof v === 'string') return <TextView text={v} />
  if (Array.isArray(v)) return <ListView items={v} depth={depth} />
  if (isRecord(v)) return <ObjectView obj={v} depth={depth} />
  return <span>{String(v)}</span>
}

/**
 * A value in a box: read as people read it (an Agent's own details, its model, tokens and tool calls,
 * are left out), with a JSON switch for the exact value. `labels` names fields by their titles (a block's input by its fields');
 * `views` shows a field its own way (an Agent's Response Format as its fields).
 */
export function ValueBox({ value, labels, views, className }: { value: unknown; labels?: Record<string, string>; views?: Record<string, (v: unknown) => ReactNode>; className?: string }) {
  const [json, setJson] = useState(false)
  const v = parsed(value)
  const shown = (labels || views) && isRecord(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [labels?.[k] ?? k, views?.[k] ? views[k](x) : x])) : v
  return (
    <div className={cn('group/value relative rounded-md border bg-background px-2.5 py-2 text-[13px] leading-relaxed', className)}>
      <button type="button" onClick={() => setJson((j) => !j)} className="absolute top-1.5 right-1.5 rounded px-1.5 py-0.5 text-[10.5px] font-medium text-muted-foreground opacity-0 group-hover/value:opacity-100 hover:bg-muted hover:text-foreground focus-visible:opacity-100">
        {json ? 'Readable' : 'JSON'}
      </button>
      {json ? (
        <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px]">{typeof value === 'string' ? value : JSON.stringify(value, null, 2)}</pre>
      ) : (
        <ValueView value={shown} />
      )}
    </div>
  )
}
