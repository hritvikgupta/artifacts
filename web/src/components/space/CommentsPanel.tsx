import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Bot, Box, CalendarDays, Check, ChartCandlestick, ChevronRight, ClipboardList, Clock, Crosshair, ReceiptText, Columns3, FileCode2, GanttChart, Image, LayoutDashboard, MapPin, MessageSquarePlus, RotateCcw, ShoppingBag, SquareKanban, Table2, Trash2, Vote, Workflow, BookOpenText } from 'lucide-react'
import { toast } from 'sonner'
import { AgentBadge } from '@/components/AgentBadge'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { type Anchor, api, atLeast, type Author, type Item, type Role, type Thread, type User, type ItemType } from '@/lib/api'
import { initials, timeAgo } from '@/lib/format'
import { cn } from '@/lib/utils'

export type CommentDraft = { anchor: Anchor; onCreated?: (thread: Thread) => void }

type Props = {
  item: Item
  threads: Thread[]
  role: Role
  me: User
  draft: CommentDraft | null
  onDraftDone: () => void
  activeId: string | null
  onActivate: (id: string | null) => void
  /** What a new comment would attach to right now (sheet: the selected cell). */
  newCommentTarget: { label: string; start: () => void } | null
}

function AuthorAvatar({ author }: { author: Author }) {
  return (
    <Avatar className="size-6">
      <AvatarFallback
        className="text-[10px] font-medium"
        style={author.agent ? { background: '#ede9fe', color: '#6d28d9' } : { background: author.color, color: 'white' }}
      >
        {author.agent ? <Bot className="size-3.5" /> : initials(author.name)}
      </AvatarFallback>
    </Avatar>
  )
}

function AnchorLabel({ anchor, itemType }: { anchor: Anchor; itemType?: ItemType }) {
  if (anchor.kind === 'figure') {
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200 ring-inset">
        <Image className="size-3 shrink-0" />
        <span className="truncate">{anchor.label}</span>
      </span>
    )
  }
  if (anchor.kind === 'entry') {
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-pink-50 px-1.5 py-0.5 text-[11px] font-medium text-pink-800 ring-1 ring-pink-200 ring-inset">
        <GanttChart className="size-3 shrink-0" />
        <span className="truncate">{anchor.label}</span>
      </span>
    )
  }
  if (anchor.kind === 'node') {
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-cyan-50 px-1.5 py-0.5 text-[11px] font-medium text-cyan-800 ring-1 ring-cyan-200 ring-inset">
        <Workflow className="size-3 shrink-0" />
        <span className="truncate">{anchor.label}</span>
      </span>
    )
  }
  if (anchor.kind === 'question') {
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-800 ring-1 ring-violet-200 ring-inset">
        <ClipboardList className="size-3 shrink-0" />
        <span className="truncate">{anchor.label}</span>
      </span>
    )
  }
  if (anchor.kind === 'tile') {
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-teal-50 px-1.5 py-0.5 text-[11px] font-medium text-teal-800 ring-1 ring-teal-200 ring-inset">
        <LayoutDashboard className="size-3 shrink-0" />
        <span className="truncate">{anchor.label}</span>
      </span>
    )
  }
  if (anchor.kind === 'record') {
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-lime-50 px-1.5 py-0.5 text-[11px] font-medium text-lime-800 ring-1 ring-lime-200 ring-inset">
        <Table2 className="size-3 shrink-0" />
        <span className="truncate">{anchor.label}</span>
      </span>
    )
  }
  if (anchor.kind === 'product') {
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-orange-50 px-1.5 py-0.5 text-[11px] font-medium text-orange-800 ring-1 ring-orange-200 ring-inset">
        <ShoppingBag className="size-3 shrink-0" />
        <span className="truncate">{anchor.label}</span>
      </span>
    )
  }
  if (anchor.kind === 'card') {
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-purple-50 px-1.5 py-0.5 text-[11px] font-medium text-purple-800 ring-1 ring-purple-200 ring-inset">
        <SquareKanban className="size-3 shrink-0" />
        <span className="truncate">{anchor.label}</span>
      </span>
    )
  }
  if (anchor.kind === 'moment' || anchor.kind === 'spot') {
    const Icon = anchor.kind === 'moment' ? Clock : Crosshair
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-medium text-red-800 tabular-nums ring-1 ring-red-200 ring-inset">
        <Icon className="size-3 shrink-0" />
        <span className="truncate">{anchor.kind === 'moment' ? anchor.label || `${Math.floor(anchor.at / 60)}:${String(Math.floor(anchor.at % 60)).padStart(2, '0')}` : 'On the picture'}</span>
      </span>
    )
  }
  if (anchor.kind === 'part') {
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-800 ring-1 ring-sky-200 ring-inset">
        <Box className="size-3 shrink-0" />
        <span className="truncate">{anchor.label}</span>
      </span>
    )
  }
  if (anchor.kind === 'block') {
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-stone-100 px-1.5 py-0.5 text-[11px] font-medium text-stone-800 ring-1 ring-stone-200">
        <BookOpenText className="size-3 shrink-0" />
        <span className="truncate">{anchor.label}</span>
      </span>
    )
  }
  if (anchor.kind === 'clause') {
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-800 ring-1 ring-emerald-200 ring-inset">
        <ReceiptText className="size-3 shrink-0" />
        <span className="truncate">{anchor.label}</span>
      </span>
    )
  }
  if (anchor.kind === 'event') {
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-medium text-red-800 ring-1 ring-red-200 ring-inset">
        <CalendarDays className="size-3 shrink-0" />
        <span className="truncate">{anchor.label}</span>
      </span>
    )
  }
  if (anchor.kind === 'option' && itemType === 'poll') {
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-800 ring-1 ring-violet-200 ring-inset">
        <Vote className="size-3 shrink-0" />
        <span className="truncate">{anchor.label}</span>
      </span>
    )
  }
  if (anchor.kind === 'option') {
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-800 ring-1 ring-indigo-200 ring-inset">
        <Columns3 className="size-3 shrink-0" />
        <span className="truncate">{anchor.label}</span>
      </span>
    )
  }
  if (anchor.kind === 'ticker') {
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-green-50 px-1.5 py-0.5 text-[11px] font-medium text-green-800 ring-1 ring-green-200 ring-inset">
        <ChartCandlestick className="size-3 shrink-0" />
        <span className="truncate">{anchor.label}</span>
      </span>
    )
  }
  if (anchor.kind === 'place') {
    return (
      <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-800 ring-1 ring-sky-200 ring-inset">
        <MapPin className="size-3 shrink-0" />
        <span className="truncate">{anchor.label}</span>
      </span>
    )
  }
  if (anchor.kind === 'lines') {
    return (
      <div className="space-y-1">
        <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-800 ring-1 ring-slate-200 ring-inset">
          <FileCode2 className="size-3 shrink-0" />
          <span className="truncate font-mono">{anchor.path}</span>
          <span className="shrink-0">· {anchor.from === anchor.to ? `line ${anchor.from}` : `lines ${anchor.from}–${anchor.to}`}</span>
        </span>
        {anchor.quote.trim() && (
          <pre className="line-clamp-3 border-l-2 border-amber-400 pl-2 font-mono text-[12px] whitespace-pre-wrap text-muted-foreground">{anchor.quote}</pre>
        )}
      </div>
    )
  }
  if (anchor.kind === 'element') {
    return (
      <span className="inline-flex max-w-full items-center truncate rounded bg-fuchsia-50 px-1.5 py-0.5 font-mono text-[11px] text-fuchsia-800 ring-1 ring-fuchsia-200 ring-inset">
        {anchor.label}
      </span>
    )
  }
  if (anchor.kind === 'slide') {
    return (
      <span className="inline-flex max-w-full items-center truncate rounded bg-orange-50 px-1.5 py-0.5 text-[11px] font-medium text-orange-800 ring-1 ring-orange-200 ring-inset">
        Slide {anchor.slide}
        {anchor.label ? ` · ${anchor.label}` : ''}
      </span>
    )
  }
  if (anchor.kind === 'cell') {
    return (
      <span className="inline-flex items-center rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[11px] text-emerald-800 ring-1 ring-emerald-200 ring-inset">
        {anchor.tab} · {anchor.cell}
      </span>
    )
  }
  if (anchor.kind === 'object') {
    return (
      <span className="inline-flex max-w-full items-center truncate rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-800 ring-1 ring-emerald-200 ring-inset">
        {anchor.tab} · {anchor.label}
      </span>
    )
  }
  return (
    <div className="space-y-1">
      {anchor.kind === 'pdf' && <div className="text-[11px] font-medium text-muted-foreground">Page {anchor.page}</div>}
      {anchor.quote && (
        <div className="line-clamp-2 border-l-2 border-amber-400 pl-2 text-[13px] text-muted-foreground italic">{anchor.quote}</div>
      )}
    </div>
  )
}

function Composer({ placeholder, onSubmit, autoFocus, onCancel, submitLabel }: {
  placeholder: string
  onSubmit: (body: string) => Promise<void>
  autoFocus?: boolean
  onCancel?: () => void
  submitLabel: string
}) {
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [focused, setFocused] = useState(!!autoFocus)
  const send = async () => {
    if (!body.trim() || busy) return
    setBusy(true)
    try {
      await onSubmit(body)
      setBody('')
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-2">
      <Textarea
        value={body}
        autoFocus={autoFocus}
        onFocus={() => setFocused(true)}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send()
          if (e.key === 'Escape') onCancel?.()
        }}
        placeholder={placeholder}
        className={cn('min-h-9 resize-none text-sm', focused && 'min-h-16')}
      />
      {(focused || body) && (
        <div className="flex items-center justify-end gap-2">
          {onCancel && (
            <Button size="sm" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button size="sm" onClick={send} disabled={!body.trim() || busy}>
            {submitLabel}
          </Button>
        </div>
      )}
    </div>
  )
}

function ThreadCard({ thread, active, onActivate, role, me }: {
  thread: Thread
  active: boolean
  onActivate: () => void
  role: Role
  me: User
}) {
  const queryClient = useQueryClient()
  const ref = useRef<HTMLDivElement>(null)
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['threads'] })
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [active])
  const canComment = atLeast(role, 'comment')
  const starter = thread.comments[0]
  const canDelete = starter?.author.id === me.id || atLeast(role, 'edit')

  const act = (fn: () => Promise<unknown>) => fn().then(refresh).catch((err) => toast.error((err as Error).message))

  return (
    <div
      ref={ref}
      onClick={onActivate}
      className={cn(
        'group cursor-pointer rounded-xl border bg-card p-3 transition-shadow',
        active ? 'border-amber-300 shadow-sm ring-2 ring-amber-200/60' : 'hover:shadow-sm',
        thread.resolved && 'opacity-70',
      )}
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <AnchorLabel anchor={thread.anchor} itemType={thread.item_type} />
        {canComment && (
          <div className="flex shrink-0 gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 data-[active=true]:opacity-100" data-active={active}>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button size="icon-xs" variant="ghost" onClick={(e) => { e.stopPropagation(); act(() => api.post(`/threads/${thread.id}/resolve`, { resolved: !thread.resolved })) }} />
                }
              >
                {thread.resolved ? <RotateCcw /> : <Check />}
              </TooltipTrigger>
              <TooltipContent>{thread.resolved ? 'Reopen' : 'Resolve'}</TooltipContent>
            </Tooltip>
            {canDelete && (
              <Tooltip>
                <TooltipTrigger
                  render={<Button size="icon-xs" variant="ghost" onClick={(e) => { e.stopPropagation(); act(() => api.del(`/threads/${thread.id}`)) }} />}
                >
                  <Trash2 />
                </TooltipTrigger>
                <TooltipContent>Delete thread</TooltipContent>
              </Tooltip>
            )}
          </div>
        )}
      </div>

      <ol className="space-y-3">
        {thread.comments.map((c) => (
          <li key={c.id} className="flex gap-2">
            <AuthorAvatar author={c.author} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px]">
                {c.author.agent ? (
                  <>
                    <AgentBadge name={c.author.agent} />
                    <span className="text-muted-foreground">for {c.author.name}</span>
                  </>
                ) : (
                  <span className="font-medium">{c.author.name}</span>
                )}
                <span className="text-xs text-muted-foreground">{c.created_at ? timeAgo(c.created_at) : ''}</span>
              </div>
              <p className="mt-0.5 text-sm break-words whitespace-pre-wrap">{c.body}</p>
            </div>
          </li>
        ))}
      </ol>

      {canComment && !thread.resolved && (active || thread.comments.length === 0) && (
        <div className="mt-3" onClick={(e) => e.stopPropagation()}>
          <Composer placeholder="Reply…" submitLabel="Reply" onSubmit={(body) => api.post(`/threads/${thread.id}/replies`, { body }).then(refresh)} />
        </div>
      )}
    </div>
  )
}

export function CommentsPanel(props: Props) {
  const { item, threads, role, me, draft, onDraftDone, activeId, onActivate, newCommentTarget } = props
  const queryClient = useQueryClient()
  const [showResolved, setShowResolved] = useState(false)
  const open = threads.filter((t) => !t.resolved)
  const resolved = threads.filter((t) => t.resolved)
  const canComment = atLeast(role, 'comment')

  async function createThread(body: string) {
    if (!draft) return
    const thread = await api.post<Thread>(`/items/${item.id}/threads`, { anchor: draft.anchor, body })
    draft.onCreated?.(thread)
    onDraftDone()
    await queryClient.invalidateQueries({ queryKey: ['threads', item.space_id] })
    onActivate(thread.id)
  }

  const hint =
    item.type === 'sheet'
      ? 'Select a cell, a range or a chart, then add a comment. You can also right-click cells.'
      : item.type === 'doc'
        ? 'Select text in the document to comment on it.'
        : item.type === 'slides'
          ? 'Go to a slide, then comment on it.'
          : item.type === 'design'
            ? 'Select an element on the canvas, then comment on it.'
            : item.type === 'map'
              ? 'Select a place on the map or its card, then comment on it.'
              : item.type === 'weather'
                ? 'Open a place on the map, then comment on it.'
              : item.type === 'compare'
                ? 'Select an option, or a value in the table, then comment on it.'
                : item.type === 'dashboard'
                  ? 'Select a tile, then comment on it.'
                  : item.type === 'report'
                  ? 'Select a block, then comment on it.'
                  : item.type === 'form'
                    ? 'Select a question, then comment on it.'
                    : item.type === 'diagram'
                      ? 'Select a node, then comment on it.'
                      : item.type === 'timeline'
                        ? 'Select an entry on the chart or in the list, then comment on it.'
                        : item.type === 'database'
                          ? 'Open a record, then comment on it.'
                        : item.type === 'catalog'
                          ? 'Open a product, then comment on it.'
                        : item.type === 'kanban'
                          ? 'Open a card, then comment on it.'
                        : item.type === 'calendar'
                          ? 'Open an event, then comment on it.'
                        : item.type === 'invoice'
                          ? 'Click a price line, then comment on it.'
                        : item.type === 'wiki'
                          ? 'Click in a block, then comment on it.'
                        : item.type === 'whiteboard'
                          ? 'Click an element on the board (or drag a box round several), then comment on it.'
                        : item.type === 'scene'
                          ? 'Click a point on an object, then comment on it.'
                        : item.type === 'media'
                          ? (item.data as { kind?: string }).kind === 'image' ? 'Click a spot on the picture, then comment on it.' : 'Play or pause where you mean, then comment at that moment.'
                        : item.type === 'poll'
                          ? 'Pick Comment in an option\'s menu, then write.'
                        : 'Select text on a page to comment on it.'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {canComment && newCommentTarget && !draft && (
        <div className="shrink-0 px-3 pt-3">
          <Button size="sm" variant="outline" className="w-full min-w-0 justify-center" title={newCommentTarget.label} onClick={newCommentTarget.start}>
            <MessageSquarePlus /> <span className="truncate">{newCommentTarget.label}</span>
          </Button>
        </div>
      )}
      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-2.5 p-3">
          {draft && (
            <div className="rounded-xl border border-amber-300 bg-card p-3 ring-2 ring-amber-200/60">
              <div className="mb-2">
                <AnchorLabel anchor={draft.anchor} itemType={item.type} />
              </div>
              <Composer autoFocus placeholder="Add a comment… (⌘↵ to send)" submitLabel="Comment" onSubmit={createThread} onCancel={onDraftDone} />
            </div>
          )}

          {!open.length && !draft && (
            <div className="px-2 py-10 text-center">
              <p className="text-sm font-medium">No open comments</p>
              {canComment && <p className="mt-1 text-[13px] text-muted-foreground">{hint}</p>}
            </div>
          )}

          {open.map((t) => (
            <ThreadCard key={t.id} thread={t} role={role} me={me} active={t.id === activeId} onActivate={() => onActivate(t.id)} />
          ))}

          {resolved.length > 0 && (
            <div className="pt-2">
              <button
                className="flex items-center gap-1 px-1 text-[13px] font-medium text-muted-foreground hover:text-foreground"
                onClick={() => setShowResolved((v) => !v)}
              >
                <ChevronRight className={cn('size-3.5 transition-transform', showResolved && 'rotate-90')} />
                Resolved ({resolved.length})
              </button>
              {showResolved && (
                <div className="mt-2 space-y-2.5">
                  {resolved.map((t) => (
                    <ThreadCard key={t.id} thread={t} role={role} me={me} active={t.id === activeId} onActivate={() => onActivate(t.id)} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
