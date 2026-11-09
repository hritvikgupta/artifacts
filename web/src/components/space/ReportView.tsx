/**
 * A report: one page that reads like a published research report — its title, the line on what it finds
 * and who wrote it, then its blocks on a 12-column page in the order the agent laid them out: words,
 * headline numbers, charts and tables read live from the space's sheets and databases (the dashboard
 * engine draws them), pictures, callouts and the space's other items. A saved sheet or a changed database
 * reads its numbers again. Selecting a block is what a new comment is on; blocks with open comments are
 * ringed. On a public page it shows the published version, and only the items that are published too.
 */
import { type ReactElement, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { AlertTriangle, ArrowDown, ArrowUp, WandSparkles, ChartArea, ChartColumn, ChartLine, ChartPie, ChartScatter, ChevronsUpDown, Columns3, FileChartColumn, GripVertical, Hash, Heading2, ImagePlus, LayoutGrid, MessageSquare, Minus, Plus, SlidersHorizontal, StickyNote, Table2, Trash2, Type } from 'lucide-react'
import { Link } from 'react-router'
import { useBrandFonts } from '@/components/brand/brand'
import { TileChart } from '@/components/space/DashboardCharts'
import { type Look, NumberTile } from '@/components/space/DashboardView'
import { ItemIcon } from '@/components/space/ItemIcon'
import { Frame, OpenRow, PublicBody, PublishedItem, SHOWN_IN_PAGE } from '@/components/space/ItemEmbed'
import { RecordPage } from '@/components/space/RecordPage'
import { BlockSettings, KIND_LABEL } from '@/components/space/report/BlockSettings'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { type Placed, ReportGrid } from '@/components/space/report/ReportGrid'
import { api, atLeast, type Item, type ReportBlock, type ReportBlockKind, type ReportInfo, type ResolvedTile, type Role, type SpaceDetail, type Thread, type TileData } from '@/lib/api'
import { cn } from '@/lib/utils'

/** What a new comment would be on: a block. */
export type ReportSelection = { id: string; title: string }

/** Width on the 12-column page (Tailwind needs each class written out). */
const SPAN: Record<number, string> = {
  1: 'md:col-span-1', 2: 'md:col-span-2', 3: 'md:col-span-3', 4: 'md:col-span-4', 5: 'md:col-span-5', 6: 'md:col-span-6',
  7: 'md:col-span-7', 8: 'md:col-span-8', 9: 'md:col-span-9', 10: 'md:col-span-10', 11: 'md:col-span-11', 12: 'md:col-span-12',
}
/** A row of the grid is 44 px, as on dashboards: a block h rows tall is h × 44 − 8 px. */
const rowsPx = (h: number) => h * 44 - 8

const isData = (b: ReportBlock) => !['text', 'callout', 'image', 'artifact', 'divider'].includes(b.kind)

/** A block's name, for its comment. */
export const blockTitle = (b: ReportBlock) =>
  b.title ?? (b.kind === 'text' || b.kind === 'callout' ? (b.text ?? '').replace(/[#*_>`\n]+/g, ' ').trim().slice(0, 60) || 'Text' : b.kind === 'image' ? b.caption || 'Picture' : b.kind === 'artifact' ? (b.target?.title ?? 'An item') : 'Divider')

/** The report's words: headings, paragraphs, lists, links, quotes and small tables, set for reading. */
const PROSE: Components = {
  h1: ({ children }) => <h2 className="mt-2 mb-3 text-[26px] leading-tight font-semibold tracking-[-0.015em] text-balance first:mt-0">{children}</h2>,
  h2: ({ children }) => <h2 className="mt-2 mb-3 text-[22px] leading-snug font-semibold tracking-[-0.01em] text-balance first:mt-0">{children}</h2>,
  h3: ({ children }) => <h3 className="mt-5 mb-2 text-[17px] font-semibold first:mt-0">{children}</h3>,
  h4: ({ children }) => <h4 className="mt-4 mb-1.5 text-[15px] font-semibold first:mt-0">{children}</h4>,
  p: ({ children }) => <p className="mb-4 text-pretty last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="mb-4 list-disc space-y-1.5 pl-5 last:mb-0 marker:text-muted-foreground">{children}</ul>,
  ol: ({ children }) => <ol className="mb-4 list-decimal space-y-1.5 pl-5 last:mb-0 marker:text-muted-foreground">{children}</ol>,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline decoration-primary/30 underline-offset-[3px] hover:decoration-primary">
      {children}
    </a>
  ),
  strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
  blockquote: ({ children }) => <blockquote className="mb-4 border-l-2 pl-4 text-muted-foreground italic last:mb-0">{children}</blockquote>,
  code: ({ children }) => <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.88em]">{children}</code>,
  hr: () => <hr className="my-6 border-border" />,
  table: ({ children }) => (
    <div className="mb-4 overflow-x-auto last:mb-0">
      <table className="w-full border-collapse text-[14px]">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="border-b px-3 py-2 text-left text-[12px] font-medium tracking-wide text-muted-foreground uppercase first:pl-0">{children}</th>,
  td: ({ children }) => <td className="border-b px-3 py-2 align-top first:pl-0">{children}</td>,
}

function Prose({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn('text-[16px] leading-[1.7] text-foreground/90', className)}>
      <Markdown remarkPlugins={[remarkGfm]} components={PROSE}>
        {text}
      </Markdown>
    </div>
  )
}

/** A cell's number as people read it ("$1,234", "(5.2%)", "12k" stays text), for sorting. */
function sortValue(text: string): number | null {
  const t = text.trim()
  if (!t) return null
  const negative = /^\(.*\)$/.test(t) || /^[−-]/.test(t)
  const n = Number(t.replace(/[^0-9.]/g, ''))
  return Number.isFinite(n) && /\d/.test(t) ? (negative ? -n : n) : null
}

/** Exact values: people sort by any column with a click on its header (again for the other way). */
function SortableTable({ data }: { data: Extract<TileData, { kind: 'table' }> }) {
  const [sort, setSort] = useState<{ col: number; desc: boolean } | null>(null)
  const rows = useMemo(() => {
    if (!sort) return data.rows
    const { col, desc } = sort
    return [...data.rows].sort((a, b) => {
      const x = data.numeric[col] ? sortValue(a[col] ?? '') : null
      const y = data.numeric[col] ? sortValue(b[col] ?? '') : null
      const c = x !== null && y !== null ? x - y : (a[col] ?? '').localeCompare(b[col] ?? '', 'en', { numeric: true })
      return desc ? -c : c
    })
  }, [data, sort])
  return (
    <div className={cn('overflow-auto', data.rows.length > 16 && 'max-h-[600px]')}>
      <table className="w-full border-collapse text-[14px]">
        <thead className="sticky top-0 z-10 bg-background">
          <tr className="border-b">
            {data.header.map((h, c) => {
              const on = sort?.col === c
              const Icon = on ? (sort.desc ? ArrowDown : ArrowUp) : ChevronsUpDown
              return (
                <th key={c} className={cn('px-3 py-2.5 align-bottom first:pl-0 last:pr-0', data.numeric[c] ? 'text-right' : 'text-left')}>
                  <button
                    type="button"
                    onClick={() => setSort(on && sort.desc ? null : { col: c, desc: on })}
                    aria-label={`Sort by ${h}`}
                    className={cn('group inline-flex items-center gap-1 text-[12px] font-medium tracking-wide whitespace-nowrap uppercase', on ? 'text-foreground' : 'text-muted-foreground hover:text-foreground', data.numeric[c] && 'flex-row-reverse')}
                  >
                    {h}
                    <Icon className={cn('size-3', !on && 'opacity-0 group-hover:opacity-60')} />
                  </button>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b last:border-b-0 hover:bg-muted/40">
              {r.map((v, c) => (
                <td key={c} className={cn('px-3 py-2.5 first:pl-0 last:pr-0', data.numeric[c] ? 'text-right whitespace-nowrap tabular-nums' : c === 0 ? 'font-medium' : '')}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A data block's heading: its title (on a chart, the finding) and the line on what and when. */
function BlockHead({ b, comments, onComments }: { b: ReportBlock; comments?: number; onComments?: () => void }) {
  return (
    <div className="mb-3 flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <h3 className="text-[15px] leading-snug font-semibold text-balance">{b.title}</h3>
        {b.note && <p className="mt-0.5 text-[13px] text-muted-foreground">{b.note}</p>}
      </div>
      {!!comments && <CommentBadge count={comments} onClick={onComments} />}
    </div>
  )
}

function CommentBadge({ count, onClick }: { count: number; onClick?: () => void }) {
  return (
    <button
      type="button"
      aria-label="Open the comments on this block"
      className="inline-flex shrink-0 items-center gap-1 bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900"
      onClick={(e) => {
        e.stopPropagation()
        onClick?.()
      }}
    >
      <MessageSquare className="size-3" /> {count}
    </button>
  )
}

function Problem({ children, tone = 'error' }: { children: ReactNode; tone?: 'error' | 'warning' }) {
  return (
    <p className={cn('flex items-start gap-2 text-[13px]', tone === 'error' ? 'text-rose-700' : 'text-amber-900')}>
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  )
}

/** A line of the header people edit in place: it saves when they leave it or press Enter. */
function InlineText({ value, placeholder, onCommit, className, label }: { value: string; placeholder: string; onCommit: (next: string) => Promise<unknown>; className?: string; label: string }) {
  const [draft, setDraft] = useState(value)
  const ref = useRef<HTMLTextAreaElement>(null)
  useEffect(() => setDraft(value), [value])
  // As tall as its words.
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${el.scrollHeight}px`
  }, [draft])
  const commit = () => {
    const next = draft.replace(/\s+/g, ' ').trim()
    if (next === value) return
    onCommit(next).catch((err) => {
      toast.error((err as Error).message)
      setDraft(value)
    })
  }
  return (
    <textarea
      ref={ref}
      rows={1}
      aria-label={label}
      value={draft}
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          e.currentTarget.blur()
        }
      }}
      className={cn('block w-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-muted-foreground/60 hover:bg-muted/40 focus:bg-muted/40', className)}
    />
  )
}

const ADD: Array<{ group: string; kinds: Array<[ReportBlockKind | 'heading', ReactNode, string]> }> = [
  { group: 'Write', kinds: [['text', <Type key="t" />, 'Text'], ['heading', <Heading2 key="h" />, 'Heading'], ['callout', <StickyNote key="c" />, 'Callout'], ['image', <ImagePlus key="i" />, 'Picture'], ['divider', <Minus key="d" />, 'Divider']] },
  { group: 'Numbers', kinds: [['number', <Hash key="n" />, 'Headline number'], ['table', <Table2 key="tb" />, 'Table']] },
  { group: 'Charts', kinds: [['bar', <ChartColumn key="b" />, 'Bar chart'], ['line', <ChartLine key="l" />, 'Line chart'], ['area', <ChartArea key="a" />, 'Area chart'], ['pie', <ChartPie key="p" />, 'Pie chart'], ['scatter', <ChartScatter key="s" />, 'Scatter plot']] },
]
const MORE_CHARTS: ReportBlockKind[] = ['histogram', 'boxplot', 'heatmap', 'treemap', 'sunburst', 'sankey']

/** The menu that adds a block: words at once, anything that reads data or shows something through its settings. */
function AddMenu({ trigger, onAdd }: { trigger: ReactElement; onAdd: (kind: ReportBlockKind | 'heading') => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={trigger} />
      <DropdownMenuContent align="start" className="w-56">
        {ADD.map((g, i) => (
          <DropdownMenuGroup key={g.group}>
            {i > 0 && <DropdownMenuSeparator />}
            <DropdownMenuLabel>{g.group}</DropdownMenuLabel>
            {g.kinds.map(([k, icon, label]) => (
              <DropdownMenuItem key={k} onClick={() => onAdd(k)}>
                {icon} {label}
              </DropdownMenuItem>
            ))}
            {g.group === 'Charts' && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <ChartColumn /> More charts
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {MORE_CHARTS.map((k) => (
                    <DropdownMenuItem key={k} onClick={() => onAdd(k)}>
                      {KIND_LABEL[k]}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
          </DropdownMenuGroup>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => onAdd('artifact')}>
          <LayoutGrid /> Item from this space
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const WIDTHS: Array<[number, string]> = [[3, 'A quarter'], [4, 'A third'], [6, 'Half'], [8, 'Two thirds'], [9, 'Three quarters'], [12, 'Full width']]
/** What the server keeps of a block (for putting a deleted one back). */
const stored = (b: ReportBlock) => {
  const { id: _i, data: _d, error: _e, problems: _p, target: _t, data_from: _f, ...rest } = b
  return rest
}

export function ReportView({ item, role, threads, activeThreadId, onFocusThread, onSelection, render, onReady, source }: {
  item: Item
  /** Who is reading: people who can edit change it in place. */
  role?: Role
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (selection: ReportSelection | null) => void
  /** Drawn for a screenshot: no animation. */
  render?: boolean
  onReady?: () => void
  /** On a public page: where its data comes from (no sheet to open, nothing to change). */
  source?: string
}) {
  const query = useQuery({
    queryKey: ['report', item.id, item.updated_at, source],
    queryFn: () => api.get<ReportInfo>(source ? `${source}/report` : `/items/${item.id}/report`),
    placeholderData: (prev) => prev,
  })
  // In the app, the space's items: what an artifact block draws (on a public page, each item's published version).
  const space = useQuery({ queryKey: ['space', item.space_id], queryFn: () => api.get<SpaceDetail>(`/spaces/${item.space_id}`), enabled: !source })
  const fetched = useMemo(() => query.data?.blocks ?? [], [query.data])
  const queryClient = useQueryClient()
  const canEdit = atLeast(role ?? 'view', 'edit') && !render && !source
  const blocks = fetched
  const [settings, setSettings] = useState<{ block?: ReportBlock; kind: ReportBlockKind; after?: string } | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['report', item.id] })
  const run = (fn: () => Promise<unknown>) => fn().then(refresh, (err) => toast.error((err as Error).message))
  const add = (kind: ReportBlockKind | 'heading', after?: string) => {
    if (kind === 'text' || kind === 'heading' || kind === 'callout' || kind === 'divider') {
      const block = kind === 'divider' ? { kind } : { kind: kind === 'heading' ? 'text' : kind, text: kind === 'heading' ? '## New section' : '' }
      return run(() => api.post(`/items/${item.id}/report/blocks`, { block, after }))
    }
    setSettings({ kind, after })
  }
  const change = (b: ReportBlock, fields: Record<string, unknown>) => run(() => api.patch(`/items/${item.id}/report/blocks/${b.id}`, fields))
  const remove = (b: ReportBlock) => {
    const before = blocks[blocks.findIndex((x) => x.id === b.id) - 1]?.id
    run(() => api.del(`/items/${item.id}/report/blocks/${b.id}`)).then(() =>
      toast.success('Block removed', { action: { label: 'Undo', onClick: () => run(() => api.post(`/items/${item.id}/report/blocks`, { block: stored(b), after: before })) } }),
    )
  }
  const tidy = () => run(() => api.post(`/items/${item.id}/report/tidy`, {}))
  const saveLayout = (placed: Placed[]) => run(() => api.put(`/items/${item.id}/report/layout`, { blocks: placed }))
  const animate = !render
  const lookData = query.data?.look
  const font = lookData?.font
  useBrandFonts(query.data?.font_href)
  const [fontReady, setFontReady] = useState(0)
  useEffect(() => {
    if (!font) return
    let live = true
    document.fonts.load(`12px '${font}'`).then(() => live && setFontReady((n) => n + 1), () => {})
    return () => {
      live = false
    }
  }, [font])
  const look = useMemo<Look>(() => ({ look: lookData ?? {}, fontReady, animate }), [lookData, fontReady, animate])

  useEffect(() => {
    if (query.data) onReady?.()
  }, [query.data, onReady])

  const open = useMemo(() => {
    const by = new Map<string, Thread[]>()
    for (const t of threads) if (!t.resolved && t.anchor.kind === 'tile') by.set(t.anchor.id, [...(by.get(t.anchor.id) ?? []), t])
    return by
  }, [threads])

  useEffect(() => {
    const b = blocks.find((x) => x.id === selected)
    onSelection(b ? { id: b.id, title: blockTitle(b) } : null)
  }, [selected, blocks, onSelection])

  // Opening a block's comment in the panel selects it and brings it into view.
  useEffect(() => {
    const t = threads.find((x) => x.id === activeThreadId)
    if (t?.anchor.kind !== 'tile') return
    const id = t.anchor.id
    setSelected(id)
    requestAnimationFrame(() => document.querySelector(`[data-block="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  }, [activeThreadId, threads])

  if (query.isPending) return <div className="h-full" />
  if (query.isError) return <p className="p-8 text-sm text-destructive">{(query.error as Error).message}</p>
  const data = query.data!

  /** What a block shows, without its frame. */
  const body = (b: ReportBlock, heightPx = 340): ReactNode => {
    const comments = open.get(b.id)
    const focus = comments ? () => onFocusThread(comments[0].id) : undefined
    if (b.kind === 'divider') return <hr className="border-border" />
    if (b.kind === 'text') {
      if (canEdit) return <RecordPage value={b.text ?? ''} editable onSave={(text) => change(b, { text })} label="Text" placeholder="Write… ## for a heading, - for a list" className="report-prose text-[16px] leading-[1.7] text-foreground/90" />
      return b.text?.trim() ? <Prose text={b.text} /> : null
    }
    if (b.kind === 'callout') {
      if (!canEdit && !b.text?.trim()) return null
      return (
        <div className="border-l-[3px] border-primary bg-muted/50 px-5 py-4">
          {canEdit ? (
            <RecordPage value={b.text ?? ''} editable onSave={(text) => change(b, { text })} label="Callout" placeholder="The one thing a reader must not miss…" className="report-prose text-[15px] leading-relaxed" />
          ) : (
            <Prose text={b.text ?? ''} className="text-[15px] leading-relaxed" />
          )}
        </div>
      )
    }
    if (b.kind === 'image') {
      return (
        <figure>
          <img src={b.url} alt={b.caption ?? ''} className="w-full border object-cover" />
          {b.caption && <figcaption className="mt-2 text-[13px] text-muted-foreground">{b.caption}</figcaption>}
        </figure>
      )
    }
    if (b.kind === 'artifact') {
      const height = Math.max(120, heightPx - 36)
      if (source) {
        // On a public page: the item's own published version, or nothing when it isn't published.
        const link = b.item ? data.links?.[b.item] : null
        if (!link) return null
        if (b.link || !SHOWN_IN_PAGE.includes(link.type)) return <OpenRow type={link.type} title={link.title} to={`/p/${link.slug}`} />
        return (
          <Frame type={link.type} title={link.title} to={`/p/${link.slug}`} height={height} className="my-0 rounded-none">
            <PublishedItem slug={link.slug} />
          </Frame>
        )
      }
      const other = space.data?.items.find((i) => i.id === b.item)
      if (!other) return b.target === null ? <Problem tone="warning">This item was deleted.</Problem> : <div style={{ height: height + 36 }} />
      const to = `/s/${item.space_id}/${other.id}`
      if (b.link || !SHOWN_IN_PAGE.includes(other.type)) return <OpenRow type={other.type} title={other.title} to={to} />
      return (
        <Frame type={other.type} title={other.title} to={to} height={height} className="my-0 rounded-none">
          <PublicBody item={other} base="" />
        </Frame>
      )
    }
    // A data block: a headline number, a chart or a table, with its title.
    const tile = { ...b, x: 0, y: 0, h: b.h ?? 8 } as unknown as ResolvedTile
    const problem = b.error ? <Problem>{b.error}</Problem> : null
    if (b.kind === 'number') {
      return (
        <div className="flex flex-col px-4 py-4 sm:px-5">
          <div className="flex items-start gap-2">
            <p className="min-w-0 flex-1 text-[13px] leading-snug font-medium text-muted-foreground">{b.title}</p>
            {!!comments && <CommentBadge count={comments.length} onClick={focus} />}
          </div>
          <div className="mt-2 min-h-0 flex-1">{problem ?? (b.data?.kind === 'number' ? <NumberTile tile={tile} data={b.data} look={look} figureClassName="text-[21px] leading-7 sm:text-[28px] sm:leading-[34px]" /> : null)}</div>
          {b.note && <p className="mt-1.5 text-[12px] text-muted-foreground">{b.note}</p>}
        </div>
      )
    }
    return (
      <figure>
        <BlockHead b={b} comments={comments?.length} onComments={focus} />
        {problem ??
          (b.data?.kind === 'table' ? (
            <SortableTable data={b.data} />
          ) : b.data ? (
            <div style={{ height: Math.max(120, heightPx - 24 - 62) }}>
              <TileChart tile={tile} data={b.data} {...look} />
            </div>
          ) : null)}
        {!!b.problems?.length && !b.error && !source && (
          <p className="mt-2 flex items-center gap-1.5 text-[12px] text-amber-900" title={b.problems.join('\n')}>
            <AlertTriangle className="size-3 shrink-0" />
            <span className="truncate">{b.problems[0]}</span>
          </p>
        )}
      </figure>
    )
  }

  return (
    <div className={cn('bg-background', render ? 'min-h-svh' : 'h-full min-h-0 overflow-y-auto')} style={font ? { fontFamily: `'${font}', ui-sans-serif, system-ui, sans-serif` } : undefined}>
      <article className="relative mx-auto max-w-[1120px] px-5 pt-10 pb-20 sm:px-10 sm:pt-14">
        {canEdit && blocks.length > 1 && (
          <Button size="sm" variant="outline" className="absolute top-4 right-5 rounded-none sm:right-10" onClick={tidy} title="Fill every row to the page's width">
            <WandSparkles /> Tidy up
          </Button>
        )}
        <header className="mb-12 max-w-[760px]">
          {canEdit ? (
            <>
              <InlineText label="Byline" value={data.byline ?? ''} placeholder="Who and when: Northwind Sales · November 2026" onCommit={(byline) => api.patch(`/items/${item.id}/report`, { byline }).then(refresh)} className="-mx-1.5 px-1.5 py-0.5 text-[13px] font-medium text-muted-foreground" />
              <InlineText
                label="Title"
                value={item.title}
                placeholder="Untitled report"
                onCommit={(title) => (title ? api.patch(`/items/${item.id}`, { title }).then(() => queryClient.invalidateQueries({ queryKey: ['space', item.space_id] })) : Promise.resolve())}
                className="-mx-1.5 mt-2 px-1.5 text-[32px] leading-[1.15] font-semibold tracking-[-0.022em] sm:text-[40px]"
              />
              <InlineText label="Subtitle" value={data.subtitle ?? ''} placeholder="One or two sentences: what it covers and what it finds" onCommit={(subtitle) => api.patch(`/items/${item.id}/report`, { subtitle }).then(refresh)} className="-mx-1.5 mt-3 px-1.5 py-0.5 text-[18px] leading-relaxed text-muted-foreground" />
            </>
          ) : (
            <>
              {data.byline && <p className="text-[13px] font-medium text-muted-foreground">{data.byline}</p>}
              <h1 className={cn('text-[32px] leading-[1.15] font-semibold tracking-[-0.022em] text-balance sm:text-[40px]', data.byline && 'mt-3')}>{item.title}</h1>
              {data.subtitle && <p className="mt-4 text-[18px] leading-relaxed text-pretty text-muted-foreground">{data.subtitle}</p>}
            </>
          )}
          {/* Where the numbers come from is the space's business: a public page doesn't say. */}
          {!source && !render && data.sources.length > 0 && (
            <p className="mt-5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted-foreground">
              <span>Data from</span>
              {data.sources.map((s) => (
                <Link key={s.id} to={`/s/${item.space_id}/${s.id}`} className="inline-flex items-center gap-1 font-medium text-foreground hover:underline">
                  <ItemIcon type={s.type} className="size-3.5" />
                  {s.title}
                </Link>
              ))}
            </p>
          )}
        </header>

        {!blocks.length ? (
          <div className="grid place-items-center border border-dashed px-6 py-20 text-center">
            <div className="max-w-sm">
              <FileChartColumn className="mx-auto size-8 text-blue-700" />
              <h2 className="mt-3 font-semibold">Nothing in this report yet</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {canEdit ? 'Add words, headline numbers, charts and tables that read this space’s sheets and databases, or @mention an agent in the chat to write it.' : 'Its owner hasn’t added anything yet.'}
              </p>
              {canEdit && <AddMenu onAdd={(k) => add(k)} trigger={<Button size="sm" className="mt-4 rounded-none"><Plus /> Add a block</Button>} />}
            </div>
          </div>
        ) : (
          <ReportGrid blocks={blocks} canEdit={canEdit} fixed={!!render} onLayout={saveLayout}>
            {(b, heightPx, measure) => {
              const tall = isData(b) ? b.kind !== 'number' && b.kind !== 'table' : b.kind === 'artifact' && !b.link
              const framed = b.kind === 'artifact' && !b.link
              const shown = body(b, heightPx)
              const comments = open.get(b.id)
              const plain = !isData(b) && b.kind !== 'artifact'
              return (
                <div
                  data-block={b.id}
                  onClick={source ? undefined : () => setSelected(b.id)}
                  onDoubleClick={canEdit && !plain ? () => setSettings({ block: b, kind: b.kind }) : undefined}
                  style={{ height: heightPx }}
                  className={cn(
                    'group/block relative',
                    !source && selected === b.id && 'outline-2 -outline-offset-1 outline-foreground/40',
                    !source && comments && 'outline-2 -outline-offset-1 outline-amber-400',
                    canEdit && !selected && 'hover:outline-1 hover:-outline-offset-1 hover:outline-foreground/15',
                  )}
                >
                  {canEdit && (
                    <div
                      className={cn(
                        'absolute right-0 bottom-full z-20 mb-1 flex items-center border bg-background p-0.5 shadow-sm transition-opacity [&_button]:rounded-none',
                        selected === b.id ? 'opacity-100' : 'opacity-0 group-hover/block:opacity-100 focus-within:opacity-100',
                      )}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <span aria-label="Drag to move" title="Drag to move it anywhere" className="report-drag grid size-7 cursor-grab place-items-center text-muted-foreground hover:bg-muted active:cursor-grabbing">
                        <GripVertical className="size-4" />
                      </span>
                      <AddMenu onAdd={(k) => add(k, b.id)} trigger={<Button size="icon-sm" variant="ghost" aria-label="Add a block below" title="Add a block below"><Plus /></Button>} />
                      {!plain && (
                        <Button size="icon-sm" variant="ghost" aria-label="Settings" title={`Edit ${KIND_LABEL[b.kind].toLowerCase()}`} onClick={() => setSettings({ block: b, kind: b.kind })}>
                          <SlidersHorizontal />
                        </Button>
                      )}
                      <Button size="icon-sm" variant="ghost" aria-label="Remove" title="Remove" onClick={() => remove(b)} className="text-muted-foreground hover:text-rose-700">
                        <Trash2 />
                      </Button>
                    </div>
                  )}
                  {plain && comments && (
                    <div className="absolute top-1 right-1 z-10">
                      <CommentBadge count={comments.length} onClick={() => onFocusThread(comments[0].id)} />
                    </div>
                  )}
                  {/* A headline number's card: a line drawn over the box, inside the same 12 px as the words beside it. */}
                  {b.kind === 'number' && <div aria-hidden className="pointer-events-none absolute inset-3 ring-1 ring-border ring-inset" />}
                  <div className={cn('h-full overflow-hidden', tall && !framed && 'p-3')}>
                    {/* As tall as what it shows, measured with its padding, or filling the height people gave it. */}
                    {tall ? shown : <div ref={measure} className={cn(!framed && 'p-3')}>{shown}</div>}
                  </div>
                </div>
              )
            }}
          </ReportGrid>
        )}
        {canEdit && blocks.length > 0 && (
          <AddMenu
            onAdd={(k) => add(k)}
            trigger={
              <button type="button" className="mt-10 flex w-full items-center justify-center gap-1.5 border border-dashed py-3 text-[13px] font-medium text-muted-foreground hover:bg-muted/40 hover:text-foreground">
                <Plus className="size-4" /> Add a block
              </button>
            }
          />
        )}
        {settings && <BlockSettings item={item} block={settings.block} kind={settings.kind} after={settings.after} onClose={() => setSettings(null)} />}
      </article>
    </div>
  )
}
