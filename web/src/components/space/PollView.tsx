/**
 * A poll, as Slack's, Teams' and Loop's: the question (the item's title) and its context, then the options —
 * each with its picture and line of detail, a bar of its share of the people who voted, its count and the
 * faces of who voted for it (unless the poll is anonymous). A click votes, a second click takes the vote
 * back, a click on another option moves it; with several choices people tick several. Results move live as
 * people vote (a "poll" notice refetches them). Editors add, change, reorder and remove options and set how
 * people vote; when the poll takes people's options, anyone who can vote adds one. The votes are kept in a
 * spreadsheet tab or a database table of the space, a row per vote ("Votes in" says where and opens it).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { AlertTriangle, ArrowDown, ArrowUp, Bot, Check, Clock, ExternalLink, ImagePlus, Lock, MessageSquare, MoreHorizontal, Pencil, Plus, Settings2, Trash2, Trophy, Vote } from 'lucide-react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { focusAskBox } from '@/components/space/chat/askFocus'
import { ItemIcon } from '@/components/space/ItemIcon'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { api, atLeast, type Item, type KanbanConnectable, type PollCounts, type PollOption, type PollResults, type PollVoter, type Role, type Thread, type User } from '@/lib/api'
import { useMe } from '@/lib/auth'
import { cn } from '@/lib/utils'

/** What a new comment would be on: the option picked to comment on. */
export type PollSelection = { id: string; title: string }

type Op =
  | { op: 'set'; description?: string | null; multiple?: boolean; max_choices?: number | null; anonymous?: boolean; open_options?: boolean; closed?: boolean; closes_at?: string | null }
  | { op: 'add_options'; options: Array<Partial<PollOption>>; at?: number }
  | { op: 'change_option'; id: string; changes: { title?: string; description?: string | null; image?: string | null; url?: string | null } }
  | { op: 'remove_options'; ids: string[] }
  | { op: 'move_option'; id: string; to: number }
  | { op: 'clear_votes' }

/** The poll as published: its options and settings from the page's data, the counts as they were. */
function fromPublished(item: Item, c: PollCounts): PollResults {
  const d = item.data as Partial<PollResults>
  return {
    ...d,
    open: c.open,
    voters: c.voters,
    votes_cast: c.votes,
    leaders: c.leaders,
    mine: [],
    votes_in: null,
    problems: [],
    options: (d.options ?? []).map((o) => ({ ...o, votes: c.counts[o.id] ?? 0 })),
  }
}

/** The poll with `me`'s votes moved to `next`, as the server will have it (shown before it answers). */
function withVote(r: PollResults, next: string[], me: User): PollResults {
  const options = r.options.map((o) => {
    const had = r.mine.includes(o.id)
    const has = next.includes(o.id)
    if (had === has) return o
    return { ...o, votes: o.votes + (has ? 1 : -1), ...(o.voters ? { voters: has ? [...o.voters, { id: me.id, name: me.name, color: me.color }] : o.voters.filter((v) => v.id !== me.id) } : {}) }
  })
  const top = Math.max(0, ...options.map((o) => o.votes))
  const voters = r.voters + (next.length && !r.mine.length ? 1 : !next.length && r.mine.length ? -1 : 0)
  return { ...r, options, mine: next, voters, votes_cast: options.reduce((n, o) => n + o.votes, 0), leaders: top ? options.filter((o) => o.votes === top).map((o) => o.id) : [] }
}

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
/** An ISO time as a datetime-local input's value, in this browser's time zone. */
const localInput = (iso: string) => {
  const d = new Date(iso)
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

export function PollView({ item, role, threads, activeThreadId, onFocusThread, onSelection, render, onReady, source, canAsk }: {
  item: Item
  role: Role
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (selection: PollSelection | null) => void
  /** Drawn for a screenshot: nothing to click, nothing animated. */
  render?: boolean
  onReady?: () => void
  /** On a public page: where its published version is (counts only, no voting). */
  source?: string
  /** The space has agents to ask: an option's menu has "Ask an agent" (a click on an option is a vote). */
  canAsk?: boolean
}) {
  const queryClient = useQueryClient()
  const key = ['poll', item.id]
  const live = useQuery({ queryKey: key, queryFn: () => api.get<PollResults>(`/items/${item.id}/poll`), enabled: !source })
  const published = useQuery({ queryKey: ['poll', item.id, 'public', source], queryFn: () => api.get<PollCounts>(`${source}/poll`), enabled: !!source })
  const poll = source ? published.data && fromPublished(item, published.data) : live.data
  const me = useMe().data
  const navigate = useNavigate()
  const [placing, setPlacing] = useState(false)
  const canEdit = atLeast(role, 'edit') && !render && !source
  const canVote = !render && !source && !!me && !!poll?.open
  const canAdd = !!poll && !render && !source && poll.open && (canEdit || !!poll.open_options)
  const [order, setOrder] = useState<'list' | 'votes'>('list')
  const [picked, setPicked] = useState<string | null>(null)
  const [editing, setEditing] = useState<PollOption | null>(null)
  const [removing, setRemoving] = useState<(PollOption & { votes: number }) | null>(null)
  const list = useRef<HTMLUListElement>(null)

  useEffect(() => {
    if (poll) onReady?.()
  }, [poll, onReady])

  const send = useMutation({
    mutationFn: (ops: Op[]) => api.post<{ added: string[] }>(`/items/${item.id}/poll/ops`, { ops }),
    onError: (err) => toast.error((err as Error).message),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  })
  const vote = useMutation({
    mutationFn: (options: string[]) => api.post<PollResults>(`/items/${item.id}/poll/vote`, { options }),
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: key })
      const before = queryClient.getQueryData<PollResults>(key)
      if (before && me) queryClient.setQueryData(key, withVote(before, next, me))
      return { before }
    },
    onSuccess: (r) => queryClient.setQueryData(key, r),
    onError: (err, _next, ctx) => {
      if (ctx?.before) queryClient.setQueryData(key, ctx.before)
      toast.error((err as Error).message)
    },
  })
  const suggest = useMutation({
    mutationFn: (title: string) => api.post<PollOption>(`/items/${item.id}/poll/options`, { title }),
    onError: (err) => toast.error((err as Error).message),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  })

  // A comment opened in the panel picks its option and brings it into view.
  useEffect(() => {
    const t = threads.find((x) => x.id === activeThreadId)
    if (t?.anchor.kind !== 'option') return
    setPicked(t.anchor.id)
    list.current?.querySelector(`[data-option="${t.anchor.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [activeThreadId, threads])
  const pickedOption = poll?.options.find((o) => o.id === picked)
  useEffect(() => {
    onSelection(pickedOption ? { id: pickedOption.id, title: pickedOption.title } : null)
  }, [pickedOption, onSelection])

  const comments = useMemo(() => {
    const n = new Map<string, Thread[]>()
    for (const t of threads) if (!t.resolved && t.anchor.kind === 'option') n.set(t.anchor.id, [...(n.get(t.anchor.id) ?? []), t])
    return n
  }, [threads])

  if (live.isError || published.isError) return <p className="p-8 text-sm text-destructive">{((live.error ?? published.error) as Error).message}</p>
  if (!poll) return <div className="h-full" />

  const shown = order === 'votes' ? [...poll.options].sort((a, b) => b.votes - a.votes) : poll.options
  // The same room after every option's count (for its comments, link and menu), so the counts line up.
  const trailing = poll.options.some((o) => o.url && comments.has(o.id)) ? 'w-[6.25rem]' : poll.options.some((o) => o.url || comments.has(o.id)) ? 'w-[4.5rem]' : 'w-9'
  const top = poll.leaders.map((id) => poll.options.find((o) => o.id === id)!).filter(Boolean)
  const mine = poll.options.filter((o) => poll.mine.includes(o.id))

  function toggle(id: string) {
    if (!poll || !canVote) return
    let next: string[]
    if (!poll.multiple) next = poll.mine.includes(id) ? [] : [id]
    else if (poll.mine.includes(id)) next = poll.mine.filter((x) => x !== id)
    else if (poll.max_choices && poll.mine.length >= poll.max_choices) return void toast(`Up to ${poll.max_choices} choices: take one back first.`)
    else next = [...poll.mine, id]
    vote.mutate(next)
  }

  return (
    <div className={cn('overflow-y-auto bg-background', render ? 'h-svh' : 'h-full')}>
      <div className="mx-auto max-w-2xl px-5 pt-8 pb-16">
        <div className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1 text-[12px] whitespace-nowrap text-muted-foreground">
          <Vote className="size-3.5 text-purple-600" />
          <span className="font-medium text-foreground/80">Poll</span>
          <span aria-hidden>·</span>
          <span>{poll.multiple ? (poll.max_choices ? `Pick up to ${poll.max_choices}` : 'Pick any') : 'Pick one'}</span>
          {poll.anonymous && (
            <>
              <span aria-hidden>·</span>
              <span>Anonymous</span>
            </>
          )}
          {poll.open && poll.closes_at && (
            <>
              <span aria-hidden>·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="size-3" /> Closes {when(poll.closes_at)}
              </span>
            </>
          )}
          {(poll.votes_in || canEdit) && (
            <>
              <span aria-hidden>·</span>
              {poll.votes_in ? (
                <button
                  type="button"
                  disabled={render || !!source}
                  title={`Open ${poll.votes_in.item_title}`}
                  onClick={() => navigate(`/s/${item.space_id}/${poll.votes_in!.item_id}`)}
                  className="inline-flex min-w-0 items-center gap-1 rounded-sm px-1 py-0.5 hover:bg-muted hover:text-foreground disabled:hover:bg-transparent"
                >
                  Votes in <ItemIcon type={poll.votes_in.kind} className="size-3.5" />
                  <span className="truncate font-medium text-foreground/80">{poll.votes_in.item_title}</span>
                  <span className="truncate">· {poll.votes_in.where}</span>
                </button>
              ) : (
                <button type="button" onClick={() => setPlacing(true)} className="rounded-sm px-1 py-0.5 hover:bg-muted hover:text-foreground">
                  Votes go to a new sheet at the first vote
                </button>
              )}
            </>
          )}
          {canEdit && <PollSettings poll={poll} send={(ops) => send.mutate(ops)} onPlace={() => setPlacing(true)} />}
        </div>
        <h1 className="mt-2 text-2xl leading-tight font-semibold tracking-tight text-balance">{item.title}</h1>
        <Description value={poll.description ?? ''} editable={canEdit} onSave={(text) => send.mutate([{ op: 'set', description: text || null }])} />
        {poll.problems.length > 0 && (
          <p className="mt-4 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[13px] text-amber-900" title={poll.problems.join('\n')}>
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            <span>{poll.problems.join(' ')}</span>
          </p>
        )}

        {!poll.open && (
          <div className="mt-5 flex items-start gap-2.5 rounded-lg border bg-muted/40 px-3.5 py-2.5 text-[13px]">
            <Lock className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
            <p>
              <span className="font-medium">Voting is closed.</span>{' '}
              {!poll.voters
                ? 'Nobody voted.'
                : top.length === 1
                  ? `${top[0].title} won, with ${top[0].votes} of ${poll.voters} ${poll.voters === 1 ? 'voter' : 'voters'}.`
                  : `A tie between ${top.map((o) => o.title).join(' and ')}, ${top[0].votes} each of ${poll.voters} voters.`}
            </p>
          </div>
        )}

        <div className="mt-6 flex min-h-7 items-center gap-3 text-[13px] text-muted-foreground">
          <span>
            <span className="font-medium text-foreground tabular-nums">{poll.voters}</span> {poll.voters === 1 ? 'person' : 'people'} voted
            {mine.length > 0 && <> · You picked {mine.map((o) => o.title).join(', ')}</>}
            {canVote && !mine.length && poll.options.length > 0 && <> · Click an option to vote</>}
          </span>
          {poll.votes_cast > 0 && poll.options.length > 2 && (
            <button type="button" onClick={() => setOrder(order === 'list' ? 'votes' : 'list')} className="ml-auto inline-flex h-7 shrink-0 items-center gap-1 rounded-md px-2 whitespace-nowrap hover:bg-muted hover:text-foreground">
              {order === 'list' ? 'Most votes first' : 'In order'}
            </button>
          )}
        </div>

        <ul ref={list} className="mt-2 space-y-2">
          {shown.map((o) => (
            <OptionRow
              key={o.id}
              option={o}
              poll={poll}
              index={poll.options.indexOf(o)}
              mine={poll.mine.includes(o.id)}
              picked={picked === o.id}
              canVote={canVote}
              canEdit={canEdit}
              canComment={!render && !source}
              animate={!render}
              threads={comments.get(o.id) ?? []}
              trailing={trailing}
              onVote={() => toggle(o.id)}
              onComment={() => setPicked(o.id)}
              onAsk={canAsk && !render && !source ? () => {
                setPicked(o.id)
                focusAskBox()
              } : undefined}
              onFocusThread={onFocusThread}
              onEdit={() => setEditing(o)}
              onMove={(to) => send.mutate([{ op: 'move_option', id: o.id, to }])}
              onRemove={() => (o.votes ? setRemoving(o) : send.mutate([{ op: 'remove_options', ids: [o.id] }]))}
            />
          ))}
        </ul>
        {!poll.options.length && <p className="rounded-lg border border-dashed px-4 py-8 text-center text-[13px] text-muted-foreground">{canEdit ? 'No options yet. Add the choices people pick from.' : 'No options yet.'}</p>}
        {canAdd && <AddOption editor={canEdit} onAdd={(title) => (canEdit ? send.mutateAsync([{ op: 'add_options', options: [{ title }] }]) : suggest.mutateAsync(title))} />}
      </div>

      {placing && canEdit && <VotesPlace itemId={item.id} poll={poll} onClose={() => setPlacing(false)} />}
      {editing && <OptionDialog option={editing} spaceId={item.space_id} onClose={() => setEditing(null)} onSave={(changes) => send.mutateAsync([{ op: 'change_option', id: editing.id, changes }])} />}
      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete “{removing?.title}”?</DialogTitle>
            <DialogDescription>
              Its {removing?.votes} {removing?.votes === 1 ? 'vote is' : 'votes are'} deleted with it{poll.votes_in ? ` from ${poll.votes_in.item_title}` : ''}. The people who picked it can vote again.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (removing) send.mutate([{ op: 'remove_options', ids: [removing.id] }])
                setRemoving(null)
              }}
            >
              Delete option
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** One option: a button that votes (its mark, picture, title and detail, the bar of its share, its count), its voters, and its menu. */
function OptionRow({ option: o, poll, index, mine, picked, canVote, canEdit, canComment, animate, threads, trailing, onVote, onComment, onAsk, onFocusThread, onEdit, onMove, onRemove }: {
  option: PollResults['options'][number]
  poll: PollResults
  index: number
  mine: boolean
  picked: boolean
  canVote: boolean
  canEdit: boolean
  canComment: boolean
  animate: boolean
  threads: Thread[]
  /** The width after the count, the same on every row. */
  trailing: string
  onVote: () => void
  onComment: () => void
  /** Picks the option and puts the cursor in the ask box over it. */
  onAsk?: () => void
  onFocusThread: (id: string) => void
  onEdit: () => void
  onMove: (to: number) => void
  onRemove: () => void
}) {
  const share = poll.voters ? Math.round((o.votes / poll.voters) * 100) : 0
  const won = !poll.open && poll.leaders.includes(o.id)
  return (
    <li data-option={o.id} className={cn('group relative overflow-hidden rounded-lg border bg-card transition-colors', mine ? 'border-purple-500/60' : 'hover:border-foreground/20', picked && 'ring-2 ring-amber-300/70')}>
      <motion.div
        aria-hidden
        className={cn('absolute inset-y-0 left-0', mine ? 'bg-purple-500/12' : 'bg-foreground/[0.045]')}
        initial={false}
        animate={{ width: `${share}%` }}
        transition={animate ? { type: 'spring', stiffness: 160, damping: 26 } : { duration: 0 }}
      />
      <div className="relative flex items-center">
        <button
          type="button"
          aria-pressed={mine}
          disabled={!canVote}
          onClick={onVote}
          className="flex min-w-0 flex-1 items-center gap-3 py-3 pr-2 pl-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-inset disabled:cursor-default"
        >
          <span
            aria-hidden
            className={cn(
              'grid size-[18px] shrink-0 place-items-center border transition-colors',
              poll.multiple ? 'rounded-[5px]' : 'rounded-full',
              mine ? 'border-purple-600 bg-purple-600 text-white' : 'border-foreground/25 bg-background',
              !canVote && !mine && 'opacity-50',
            )}
          >
            {mine && <Check className="size-3" strokeWidth={3} />}
          </span>
          {o.image && <img src={o.image} alt="" className="size-12 shrink-0 rounded-md border object-cover" />}
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center gap-2">
              <span className="truncate text-[14px] font-medium">{o.title}</span>
              {won && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
                  <Trophy className="size-3" /> {poll.leaders.length > 1 ? 'Tie' : 'Winner'}
                </span>
              )}
            </span>
            {o.description && <span className="mt-0.5 line-clamp-2 block text-[13px] text-muted-foreground">{o.description}</span>}
          </span>
          {o.voters && o.voters.length > 0 && <Voters voters={o.voters} />}
          <span className="w-14 shrink-0 text-right tabular-nums">
            <span className={cn('block text-[14px] font-semibold', !o.votes && 'text-muted-foreground')}>{share}%</span>
            <span className="block text-[11px] text-muted-foreground">
              {o.votes} {o.votes === 1 ? 'vote' : 'votes'}
            </span>
          </span>
        </button>
        <div className={cn('flex shrink-0 items-center justify-end gap-0.5 pr-2', trailing)}>
          {threads.length > 0 && (
            <button type="button" onClick={() => onFocusThread(threads[0].id)} aria-label={`${threads.length} open comment${threads.length === 1 ? '' : 's'}`} className="inline-flex items-center gap-1 rounded-[3px] bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 hover:bg-amber-200">
              <MessageSquare className="size-3" /> {threads.length}
            </button>
          )}
          {o.url && (
            <a href={o.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${o.title}'s page`} title={o.url} className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
              <ExternalLink className="size-3.5" />
            </a>
          )}
          {(canComment || canEdit) && (
            <DropdownMenu>
              <DropdownMenuTrigger render={<button type="button" aria-label={`${o.title} options`} className="grid size-7 place-items-center rounded-md text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-muted hover:text-foreground focus-visible:opacity-100 data-[popup-open]:opacity-100" />}>
                <MoreHorizontal className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                {canComment && (
                  <DropdownMenuItem onClick={onComment}>
                    <MessageSquare /> Comment
                  </DropdownMenuItem>
                )}
                {onAsk && (
                  <DropdownMenuItem onClick={onAsk}>
                    <Bot /> Ask an agent
                  </DropdownMenuItem>
                )}
                {canEdit && (
                  <>
                    <DropdownMenuItem onClick={onEdit}>
                      <Pencil /> Edit option
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={index === 0} onClick={() => onMove(index - 1)}>
                      <ArrowUp /> Move up
                    </DropdownMenuItem>
                    <DropdownMenuItem disabled={index === poll.options.length - 1} onClick={() => onMove(index + 1)}>
                      <ArrowDown /> Move down
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={onRemove}>
                      <Trash2 /> Delete option
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </li>
  )
}

/** Who voted for an option: up to four faces, then how many more; their names on hover. */
function Voters({ voters }: { voters: PollVoter[] }) {
  return (
    <span className="flex shrink-0 items-center -space-x-1.5" title={voters.map((v) => v.name).join(', ')}>
      {voters.slice(0, 4).map((v) => (
        <span key={v.id} className="grid size-6 place-items-center rounded-full text-[10px] font-semibold text-white ring-2 ring-card" style={{ background: v.color }}>
          {v.name.slice(0, 1).toUpperCase()}
        </span>
      ))}
      {voters.length > 4 && <span className="grid size-6 place-items-center rounded-full bg-muted text-[10px] font-medium text-muted-foreground ring-2 ring-card">+{voters.length - 4}</span>}
    </span>
  )
}

/** The context under the question; editors write it in place. */
function Description({ value, editable, onSave }: { value: string; editable: boolean; onSave: (text: string) => void }) {
  const [draft, setDraft] = useState(value)
  useEffect(() => setDraft(value), [value])
  if (!editable) return value ? <p className="mt-2 text-[14px] leading-relaxed whitespace-pre-wrap text-muted-foreground">{value}</p> : null
  return (
    <Textarea
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft.trim() !== value && onSave(draft.trim())}
      placeholder="Add context: what is being decided, by when, and what happens with the result"
      aria-label="Context"
      rows={1}
      className="mt-1.5 -ml-2 min-h-0 w-[calc(100%+1rem)] resize-none border-transparent bg-transparent px-2 py-1 text-[14px] leading-relaxed text-muted-foreground shadow-none [field-sizing:content] hover:bg-muted/50 focus-visible:border-input focus-visible:bg-background dark:bg-transparent"
    />
  )
}

/** A new option: its title, typed and added with Enter. */
function AddOption({ editor, onAdd }: { editor: boolean; onAdd: (title: string) => Promise<unknown> }) {
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <form
      className="mt-2 flex items-center gap-2 rounded-lg border border-dashed px-3.5 py-1.5 focus-within:border-foreground/30"
      onSubmit={async (e) => {
        e.preventDefault()
        if (!title.trim() || busy) return
        setBusy(true)
        try {
          await onAdd(title.trim())
          setTitle('')
        } catch {
          // Shown where it was sent.
        } finally {
          setBusy(false)
        }
      }}
    >
      <Plus className="size-4 shrink-0 text-muted-foreground" />
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={editor ? 'Add an option' : 'Suggest an option'} aria-label={editor ? 'Add an option' : 'Suggest an option'} maxLength={200} className="h-8 min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted-foreground" />
      {title.trim() && (
        <Button type="submit" size="sm" disabled={busy}>
          Add
        </Button>
      )}
    </form>
  )
}

/** How people vote, when voting ends, and starting over: an editor's settings. */
function PollSettings({ poll, send, onPlace }: { poll: PollResults; send: (ops: Op[]) => void; onPlace: () => void }) {
  const [clearing, setClearing] = useState(false)
  const set = (changes: Omit<Extract<Op, { op: 'set' }>, 'op'>) => send([{ op: 'set', ...changes }])
  const row = 'flex items-center justify-between gap-4'
  return (
    <>
      <Popover>
        <PopoverTrigger render={<Button variant="ghost" size="sm" className="ml-auto -mr-2 text-muted-foreground" />}>
          <Settings2 /> Settings
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 gap-0 p-0">
          <div className="space-y-3.5 p-4">
            <label className={row}>
              <span className="text-sm">
                <span className="block font-medium">Several choices</span>
                <span className="block text-xs text-muted-foreground">{poll.multiple && poll.votes_cast > poll.voters ? 'Some picked several: clear votes to go back to one' : 'People tick more than one'}</span>
              </span>
              <Switch checked={!!poll.multiple} disabled={!!poll.multiple && poll.votes_cast > poll.voters} onCheckedChange={(v) => set({ multiple: v })} />
            </label>
            {poll.multiple && (
              <div className={row}>
                <Label htmlFor="poll-max" className="font-normal">
                  At most
                </Label>
                <Input
                  id="poll-max"
                  type="number"
                  min={1}
                  max={50}
                  placeholder="Any"
                  defaultValue={poll.max_choices ?? ''}
                  onBlur={(e) => {
                    const n = e.target.value ? Number(e.target.value) : null
                    if (n !== (poll.max_choices ?? null)) set({ max_choices: n })
                  }}
                  className="h-8 w-20 text-right"
                />
              </div>
            )}
            <label className={row}>
              <span className="text-sm">
                <span className="block font-medium">Anonymous</span>
                <span className="block text-xs text-muted-foreground">{poll.voters ? (poll.anonymous ? 'Votes were cast anonymously' : 'Set before the first vote') : 'Counts only, never who'}</span>
              </span>
              <Switch checked={!!poll.anonymous} disabled={!!poll.voters} onCheckedChange={(v) => set({ anonymous: v })} />
            </label>
            <label className={row}>
              <span className="text-sm">
                <span className="block font-medium">People add options</span>
                <span className="block text-xs text-muted-foreground">Anyone who votes can suggest one</span>
              </span>
              <Switch checked={!!poll.open_options} onCheckedChange={(v) => set({ open_options: v })} />
            </label>
            <div className={row}>
              <span className="min-w-0 text-sm">
                <span className="block font-medium">Votes in</span>
                <span className="block truncate text-xs text-muted-foreground">{poll.votes_in ? `${poll.votes_in.item_title} · ${poll.votes_in.where}` : 'A new sheet, at the first vote'}</span>
              </span>
              <Button variant="outline" size="sm" onClick={onPlace}>
                Change
              </Button>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="poll-closes" className="font-medium">
                Closes
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id="poll-closes"
                  type="datetime-local"
                  defaultValue={poll.closes_at ? localInput(poll.closes_at) : ''}
                  onBlur={(e) => {
                    const next = e.target.value ? new Date(e.target.value).toISOString() : null
                    if (next !== (poll.closes_at ?? null)) set({ closes_at: next })
                  }}
                  className="h-8"
                />
                {poll.closes_at && (
                  <Button variant="ghost" size="sm" onClick={() => set({ closes_at: null })}>
                    Clear
                  </Button>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 border-t p-3">
            <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" disabled={!poll.votes_cast} onClick={() => setClearing(true)}>
              Clear votes
            </Button>
            <Button variant={poll.open ? 'outline' : 'default'} size="sm" onClick={() => set(poll.open ? { closed: true } : { closed: false, ...(poll.closes_at && Date.parse(poll.closes_at) <= Date.now() ? { closes_at: null } : {}) })}>
              {poll.open ? (
                <>
                  <Lock /> Close voting
                </>
              ) : (
                'Reopen voting'
              )}
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <Dialog open={clearing} onOpenChange={setClearing}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Clear every vote?</DialogTitle>
            <DialogDescription>
              The {poll.votes_cast} {poll.votes_cast === 1 ? 'vote' : 'votes'} of {poll.voters} {poll.voters === 1 ? 'person' : 'people'} are deleted{poll.votes_in ? ` from ${poll.votes_in.item_title}` : ''}, and the poll starts over. The options stay.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClearing(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                send([{ op: 'clear_votes' }])
                setClearing(false)
              }}
            >
              Clear votes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

/** An option's title, detail, picture and page, changed by an editor. */
function OptionDialog({ option, spaceId, onClose, onSave }: { option: PollOption; spaceId: string; onClose: () => void; onSave: (changes: { title: string; description: string | null; image: string | null; url: string | null }) => Promise<unknown> }) {
  const [title, setTitle] = useState(option.title)
  const [description, setDescription] = useState(option.description ?? '')
  const [image, setImage] = useState(option.image ?? '')
  const [url, setUrl] = useState(option.url ?? '')
  const [busy, setBusy] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  async function upload(f: File) {
    const data = new FormData()
    data.append('file', f)
    try {
      setImage((await api.post<{ url: string }>(`/spaces/${spaceId}/uploads`, data)).url)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit option</DialogTitle>
        </DialogHeader>
        <form
          id="poll-option"
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!title.trim()) return
            setBusy(true)
            try {
              await onSave({ title: title.trim(), description: description.trim() || null, image: image.trim() || null, url: url.trim() || null })
              onClose()
            } catch {
              // Shown where it was sent.
            } finally {
              setBusy(false)
            }
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="option-title">Title</Label>
            <Input id="option-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="option-description">Detail</Label>
            <Textarea id="option-description" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder="What it means, what it costs, the trade-off" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="option-image">Picture</Label>
            <div className="flex items-center gap-2">
              {image && <img src={image} alt="" className="size-9 shrink-0 rounded-md border object-cover" />}
              <Input id="option-image" value={image} onChange={(e) => setImage(e.target.value)} placeholder="https://…" />
              <Button type="button" variant="outline" size="sm" onClick={() => file.current?.click()}>
                <ImagePlus /> Upload
              </Button>
              <input ref={file} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="option-url">Link</Label>
            <Input id="option-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="poll-option" disabled={busy || !title.trim()}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** A new tab or table, as the place picker lists it beside the existing ones. */
const NEW = ' new'
/** The name the server gives a new tab or table: "Votes", or "Votes 2", "Votes 3"… when taken (polls/target.ts). */
function freeName(taken: string[]) {
  const has = (n: string) => taken.some((t) => t.toLowerCase() === n.toLowerCase())
  if (!has('Votes')) return 'Votes'
  let i = 2
  while (has(`Votes ${i}`)) i++
  return `Votes ${i}`
}

/**
 * Where the votes go: a new spreadsheet of the poll's own, a tab of a spreadsheet, or a table of a database of
 * the space (a new tab or table, or an existing one made ready). The votes so far are copied there.
 */
function VotesPlace({ itemId, poll, onClose }: { itemId: string; poll: PollResults; onClose: () => void }) {
  const queryClient = useQueryClient()
  const options = useQuery({ queryKey: ['poll', itemId, 'connectable'], queryFn: () => api.get<KanbanConnectable>(`/items/${itemId}/poll/connectable`) })
  const [target, setTarget] = useState(NEW)
  const [part, setPart] = useState(NEW)
  const [busy, setBusy] = useState(false)
  const db = options.data?.databases.find((d) => d.id === target)
  const sheet = options.data?.sheets.find((s) => s.id === target)
  const titleOf = (id: string) => (id === NEW ? 'A new spreadsheet of its own' : (db?.title ?? sheet?.title ?? id))
  const fresh = `A new ${sheet ? 'tab' : 'table'}, “${freeName(sheet ? sheet.tabs.map((t) => t.name) : (db?.tables.map((t) => t.name) ?? []))}”`
  async function save() {
    setBusy(true)
    try {
      const body = db ? { database: db.id, ...(part !== NEW ? { table: part } : {}) } : sheet ? { sheet: sheet.id, ...(part !== NEW ? { tab: part } : {}) } : {}
      queryClient.setQueryData(['poll', itemId], await api.put<PollResults>(`/items/${itemId}/poll/votes-to`, body))
      onClose()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Where the votes go</DialogTitle>
          <DialogDescription>
            One row per vote: when, who (blank when anonymous), the option and a voter ID. {poll.votes_cast > 0 && `The ${poll.votes_cast} ${poll.votes_cast === 1 ? 'vote' : 'votes'} so far are copied there.`}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>Keep the votes in</Label>
            <Select value={target} onValueChange={(v) => { setTarget(String(v ?? NEW)); setPart(NEW) }}>
              <SelectTrigger className="w-full" aria-label="Keep the votes in">
                <SelectValue>{(v: string) => titleOf(v)}</SelectValue>
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectItem value={NEW}>A new spreadsheet of its own</SelectItem>
                {!!options.data?.sheets.length && (
                  <SelectGroup>
                    <SelectLabel>Spreadsheets</SelectLabel>
                    {options.data.sheets.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        <span className="flex min-w-0 items-center gap-2"><ItemIcon type="sheet" /><span className="truncate">{s.title}</span></span>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
                {!!options.data?.databases.length && (
                  <SelectGroup>
                    <SelectLabel>Databases</SelectLabel>
                    {options.data.databases.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        <span className="flex min-w-0 items-center gap-2"><ItemIcon type="database" /><span className="truncate">{d.title}</span></span>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
              </SelectContent>
            </Select>
          </div>
          {(sheet || db) && (
            <div className="grid gap-1.5">
              <Label>{sheet ? 'Tab' : 'Table'}</Label>
              <Select value={part} onValueChange={(v) => setPart(String(v ?? NEW))}>
                <SelectTrigger className="w-full" aria-label={sheet ? 'Tab' : 'Table'}>
                  <SelectValue>{(v: string) => (v === NEW ? fresh : v)}</SelectValue>
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  <SelectItem value={NEW}>{fresh}</SelectItem>
                  {sheet?.tabs.map((t) => (
                    <SelectItem key={t.name} value={t.name}>
                      {t.name}
                    </SelectItem>
                  ))}
                  {db?.tables.map((t) => (
                    <SelectItem key={t.id} value={t.name}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {part !== NEW && <span className="text-xs text-muted-foreground">{sheet ? 'Its header row gets the vote columns it is missing.' : 'It gets the vote fields it is missing.'}</span>}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={() => void save()}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
