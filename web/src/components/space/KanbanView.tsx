/**
 * A Kanban board, as on Trello, Jira or Linear: cards in columns. Its cards are read from the space's
 * database tables and spreadsheets (its connections) each time it is opened, as a dashboard reads its
 * numbers; dragging a card to another column writes that column into the card's record or row, and a
 * change made in the table or the sheet shows here (their "database" and "sheet" notices read the board
 * again). Columns are dragged by their handle; the board keeps their order and the cards' order. Built on
 * the Dice UI Kanban (@dnd-kit).
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { SWARM_INK, useAgentWrote } from '@/lib/agentSwarm'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CalendarDays, Cable, CheckSquare, GripVertical, MessageSquare, MoreHorizontal, Pencil, Plus, SquareKanban, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { ItemIcon } from '@/components/space/ItemIcon'
import { CardPanel } from '@/components/space/kanban/CardPanel'
import { KanbanConnect } from '@/components/space/kanban/KanbanConnect'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuGroup, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Kanban, KanbanBoard, KanbanColumn, KanbanColumnHandle, KanbanItem, KanbanOverlay } from '@/components/ui/kanban'
import { api, atLeast, type Item, type KanbanBoard as Board, type KanbanCard, type Role, type Thread } from '@/lib/api'
import { cn } from '@/lib/utils'
import { ItemBar, useInItemRow, useItemAbout } from '@/components/space/ItemBar'

/** What a new comment would be on: a card. */
export type KanbanSelection = { id: string; title: string }

type Columns = Record<string, KanbanCard[]>
/** A column's key: "c:" and its name ("c:" alone for cards with no value), so every key is a non-empty string. */
const keyOf = (name: string) => `c:${name}`
const nameOf = (key: string) => key.slice(2)
const toColumns = (board: Board): Columns => Object.fromEntries(board.columns.map((c) => [keyOf(c.name), c.cards]))

export function KanbanView({ item, role, threads, activeThreadId, onFocusThread, onSelection, render, onReady, source }: {
  item: Item
  role: Role
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (selection: KanbanSelection | null) => void
  /** Drawn for a screenshot: every column at its full height, nothing to drag. */
  render?: boolean
  onReady?: () => void
  /** On a public page: where its board comes from (nothing to open or change). */
  source?: string
}) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const query = useQuery({
    queryKey: ['kanban', item.id, item.updated_at, source],
    queryFn: () => api.get<Board>(source ? `${source}/kanban` : `/items/${item.id}/kanban`),
    placeholderData: (prev) => prev,
  })
  const board = query.data
  const canEdit = atLeast(role, 'edit') && !render && !source
  // Cards an agent added or moved in a connected database are built by the swarm where they land.
  const area = useRef<HTMLDivElement>(null)
  const fromDatabases = useMemo(() => (board?.sources ?? []).filter((s) => s.kind === 'database').map((s) => s.item_id), [board?.sources])
  useAgentWrote(
    fromDatabases,
    area,
    (root, record) => root.querySelector<HTMLElement>(`[data-card-ref="${CSS.escape(record)}"]`),
    (el) => el.querySelector('p, h3, h4, span')?.textContent?.trim().slice(0, 40) || 'Card',
    SWARM_INK.kanban,
  )
  const [connecting, setConnecting] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  /** The card asked to be deleted, waiting for its Delete to be confirmed. */
  const [deleting, setDeleting] = useState<KanbanCard | null>(null)
  /** The column whose name is being typed. */
  const [renaming, setRenaming] = useState<string | null>(null)
  const [columns, setColumns] = useState<Columns>({})
  const dragging = useRef(false)
  // What others change redraws the board, but never under a card being dragged.
  useEffect(() => {
    if (board && !dragging.current) setColumns(toColumns(board))
  }, [board])
  useEffect(() => {
    if (board) onReady?.()
  }, [board, onReady])

  const reload = () => queryClient.invalidateQueries({ queryKey: ['kanban', item.id] })
  const failed = (err: unknown) => {
    toast.error((err as Error).message)
    void reload()
  }

  // A drop is sent once the board has its final order (the Kanban sets it right after onDragEnd).
  const dropped = useRef<string | null>(null)
  const [drops, setDrops] = useState(0)
  useEffect(() => {
    const id = dropped.current
    if (!id || !board) return
    dropped.current = null
    if (id in columns) {
      const order = Object.keys(columns).map(nameOf).filter(Boolean)
      if (order.join('\n') !== board.columns.map((c) => c.name).filter(Boolean).join('\n')) api.put(`/items/${item.id}/kanban/columns`, { columns: order }).then(reload, failed)
      return
    }
    const key = Object.keys(columns).find((k) => columns[k].some((c) => c.key === id))
    if (!key) return
    const list = columns[key]
    const was = board.columns.find((c) => c.cards.some((x) => x.key === id))
    if (was && keyOf(was.name) === key && was.cards.map((c) => c.key).join() === list.map((c) => c.key).join()) return
    const at = list.findIndex((c) => c.key === id)
    api.post(`/items/${item.id}/kanban/move`, { card: id, column: nameOf(key), before: list[at + 1]?.key ?? null }).then(reload, failed)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per drop, on the board as dropped
  }, [drops])

  const comments = useMemo(() => {
    const by = new Map<string, Thread[]>()
    for (const t of threads) if (!t.resolved && t.anchor.kind === 'card') by.set(t.anchor.id, [...(by.get(t.anchor.id) ?? []), t])
    return by
  }, [threads])
  const cards = useMemo(() => board?.columns.flatMap((c) => c.cards) ?? [], [board])
  const openCard = cards.find((c) => c.key === open)

  useEffect(() => {
    onSelection(openCard ? { id: openCard.key, title: openCard.title || 'Untitled card' } : null)
  }, [openCard, onSelection])

  // Opening a card's comment in the panel opens the card and brings it into view.
  useEffect(() => {
    const t = threads.find((x) => x.id === activeThreadId)
    if (t?.anchor.kind !== 'card') return
    const id = t.anchor.id
    setOpen(id)
    requestAnimationFrame(() => document.querySelector(`[data-card="${CSS.escape(id)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' }))
  }, [activeThreadId, threads])

  // Under the space page's row: its controls go there, its description into the row's ⋯ menu.
  const inRow = useInItemRow(item.id)
  useItemAbout(item.id, board?.description)
  if (query.isPending) return <div className="h-full" />
  if (query.isError) return <p className="p-8 text-sm text-destructive">{(query.error as Error).message}</p>
  if (!board) return null

  const sources = board.sources
  const groupName = board.group ?? (sources.length && sources.every((s) => s.group === sources[0].group) ? sources[0].group : 'column')
  const connect = canEdit && <KanbanConnect itemId={item.id} sources={sources} open={connecting} onOpenChange={setConnecting} />

  if (!sources.length && !source) {
    return (
      <div className="grid h-full place-items-center px-6 text-center">
        <div className="max-w-sm">
          <SquareKanban className="mx-auto size-8 text-purple-600" />
          <h2 className="mt-3 font-semibold">Connect this board</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Its cards are the records of a database table or the rows of a spreadsheet in this space, in columns by a status or a stage. Moving a card writes its new column back there.
          </p>
          {canEdit && (
            <Button className="mt-4" onClick={() => setConnecting(true)}>
              <Cable /> Connect a database or spreadsheet
            </Button>
          )}
        </div>
        {connect}
      </div>
    )
  }

  const overlay = (key: string) => {
    const c = cards.find((x) => x.key === key)
    return c ? (
      <div className="size-full rotate-[1.5deg] rounded-md border bg-card p-3 shadow-lg">
        <CardBody card={c} comments={0} />
      </div>
    ) : null
  }

  return (
    <div ref={area} className={cn('flex flex-col bg-background', render ? 'min-h-svh' : 'h-full min-h-0')}>
      {/* Where the cards come from is the space's business: a public page shows only the description. */}
      {(!source || (board.description && !inRow)) && (
        <ItemBar itemId={item.id} className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2.5">
          {!inRow && <p className="min-w-0 flex-1 basis-48 truncate text-sm text-muted-foreground">{board.description}</p>}
          {!source && (
            <p className="flex min-w-0 shrink flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              {!inRow && <span className="shrink-0">Cards from</span>}
              {sources.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={render}
                  title={inRow ? `Cards from ${s.item_title}${s.where ? ` · ${s.where}` : ''}` : `Open ${s.item_title}`}
                  onClick={() => navigate(`/s/${item.space_id}/${s.item_id}`)}
                  className="inline-flex min-w-0 items-center gap-1 rounded-sm px-1 py-0.5 font-medium text-foreground hover:bg-muted disabled:hover:bg-transparent"
                >
                  <ItemIcon type={s.kind} className="size-3.5" />
                  <span className={cn('truncate', inRow && 'max-w-40')}>{s.item_title}</span>
                  {s.where && !inRow && <span className="truncate font-normal text-muted-foreground">· {s.where}</span>}
                </button>
              ))}
            </p>
          )}
          {canEdit && (
            <Button size="sm" variant="outline" onClick={() => setConnecting(true)}>
              <Cable /> Connect
            </Button>
          )}
        </ItemBar>
      )}
      {board.problems.length > 0 && (
        <p className="flex shrink-0 items-center gap-1.5 border-b bg-amber-50/70 px-4 py-1.5 text-xs text-amber-900" title={board.problems.join('\n')}>
          <AlertTriangle className="size-3.5 shrink-0" />
          <span className="truncate">{board.problems[0]}</span>
        </p>
      )}
      <div className={cn('relative', !render && 'min-h-0 flex-1')}>
        <Kanban
          value={columns}
          onValueChange={setColumns}
          getItemValue={(c) => c.key}
          onDragStart={() => (dragging.current = true)}
          onDragEnd={(e) => {
            dragging.current = false
            dropped.current = String(e.active.id)
            setDrops((n) => n + 1)
          }}
          onDragCancel={() => {
            dragging.current = false
            setColumns(toColumns(board))
          }}
        >
          <KanbanBoard className={cn('gap-3 p-3', render ? 'items-start' : 'absolute inset-0 overflow-x-auto')} style={render ? { width: 'max-content' } : undefined}>
            {Object.entries(columns).map(([key, list]) => {
              const name = nameOf(key)
              return (
                <KanbanColumn key={key} value={key} className={cn('w-72 shrink-0 gap-2 p-2', render ? 'h-auto' : 'h-full')}>
                  <div className="flex h-7 items-center gap-2 pl-1">
                    {renaming === name && name ? (
                      <ColumnName
                        name={name}
                        onDone={(to) => {
                          setRenaming(null)
                          if (to && to !== name) api.post(`/items/${item.id}/kanban/columns/rename`, { from: name, to }).then(reload, failed)
                        }}
                      />
                    ) : (
                      <span className={cn('truncate text-sm font-semibold', !name && 'text-muted-foreground')}>{name || `No ${groupName.toLowerCase()}`}</span>
                    )}
                    <Badge variant="secondary" className="pointer-events-none tabular-nums">
                      {list.length}
                    </Badge>
                    {canEdit && name && (
                      <span className="ml-auto flex items-center">
                        <ColumnMenu name={name} empty={!list.length} onRename={() => setRenaming(name)} onRemove={() => api.put(`/items/${item.id}/kanban/columns`, { columns: Object.keys(columns).map(nameOf).filter((n) => n && n !== name) }).then(reload, failed)} />
                        <KanbanColumnHandle render={<Button variant="ghost" size="icon-xs" className="text-muted-foreground" />} aria-label={`Move the ${name} column`}>
                          <GripVertical />
                        </KanbanColumnHandle>
                      </span>
                    )}
                  </div>
                  <div className={cn('flex min-h-0 flex-col gap-2 p-0.5', !render && 'overflow-y-auto')}>
                    {list.map((c) => (
                      <KanbanItem
                        key={c.key}
                        value={c.key}
                        asHandle={canEdit}
                        data-card={c.key}
                        data-card-ref={c.ref}
                        onClick={() => !render && !source && setOpen(c.key)}
                        className={cn(!render && !source && 'cursor-pointer', 'rounded-md border bg-card p-3 shadow-xs transition-colors hover:border-foreground/20', c.key === open && 'border-ring ring-2 ring-ring/30', comments.has(c.key) && c.key !== open && 'border-amber-300')}
                      >
                        <CardBody card={c} comments={comments.get(c.key)?.length ?? 0} />
                      </KanbanItem>
                    ))}
                  </div>
                  {canEdit && <AddCard column={name} sources={sources} onAdd={(input) => api.post<{ card: string }>(`/items/${item.id}/kanban/cards`, { ...input, column: name }).then(() => reload(), failed)} />}
                </KanbanColumn>
              )
            })}
            {canEdit && <AddColumn onAdd={(name) => api.put(`/items/${item.id}/kanban/columns`, { columns: [...Object.keys(columns).map(nameOf).filter(Boolean), name] }).then(reload, failed)} />}
          </KanbanBoard>
          <KanbanOverlay>{({ value, variant }) => (variant === 'column' ? <div className="size-full rounded-lg bg-primary/10" /> : overlay(String(value)))}</KanbanOverlay>
        </Kanban>
        {openCard && !render && !source && (
          <CardPanel
            key={openCard.key}
            itemId={item.id}
            spaceId={item.space_id}
            card={openCard}
            source={sources.find((s) => s.id === openCard.source)!}
            canEdit={canEdit}
            threads={comments.get(openCard.key) ?? []}
            onFocusThread={onFocusThread}
            onClose={() => setOpen(null)}
            onDelete={() => setDeleting(openCard)}
          />
        )}
      </div>
      {connect}
      <Dialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete “{deleting?.title || 'Untitled'}”?</DialogTitle>
            <DialogDescription>{deleting && deleteNote(deleting, sources.find((s) => s.id === deleting.source))}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const key = deleting!.key
                setDeleting(null)
                setOpen(null)
                api.post(`/items/${item.id}/kanban/delete`, { card: key }).then(reload, failed)
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** A card: its title, the fields its connection shows, and its open comments. */
function CardBody({ card, comments }: { card: KanbanCard; comments: number }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className={cn('line-clamp-3 text-sm leading-snug font-medium break-words', !card.title && 'text-muted-foreground')}>{card.title || 'Untitled'}</p>
      {card.values.length > 0 && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
          {card.values.map((v) => (
            <Value key={v.field} value={v} />
          ))}
        </div>
      )}
      {comments > 0 && (
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
          <MessageSquare className="size-3" /> {comments}
        </span>
      )}
    </div>
  )
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/
/** A day as people read it: "Nov 3, 2026". */
function dayText(text: string) {
  const m = DAY.exec(text)
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : text
}

/** One field on a card, named on hover: choices as chips, a person with their color, a date with its icon. */
function Value({ value: v }: { value: KanbanCard['values'][number] }) {
  if (v.kind === 'select' || v.kind === 'multi_select') {
    return (
      <>
        {v.text.split(', ').map((t) => (
          <Badge key={t} variant="secondary" title={v.name} className="h-5 max-w-full rounded-sm px-1.5 font-normal">
            <span className="truncate">{t}</span>
          </Badge>
        ))}
      </>
    )
  }
  if (v.kind === 'person') {
    return (
      <span title={v.name} className="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
        <span aria-hidden className="grid size-4 shrink-0 place-items-center rounded-full text-[9px] font-semibold text-white" style={{ background: v.color ?? 'var(--muted-foreground)' }}>
          {v.text.slice(0, 1).toUpperCase()}
        </span>
        <span className="truncate">{v.text}</span>
      </span>
    )
  }
  if (v.kind === 'date') {
    return (
      <span title={v.name} className="inline-flex items-center gap-1 text-xs text-muted-foreground">
        <CalendarDays className="size-3" /> {dayText(v.text)}
      </span>
    )
  }
  if (v.kind === 'checkbox') {
    return v.text === 'Yes' ? (
      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
        <CheckSquare className="size-3" /> {v.name}
      </span>
    ) : null
  }
  return (
    <span title={v.name} className={cn('min-w-0 truncate text-xs text-muted-foreground', v.kind === 'number' && 'tabular-nums')}>
      {v.text}
    </span>
  )
}

/** What deleting a card deletes: its record, or its row. */
function deleteNote(card: KanbanCard, source: Board['sources'][number] | undefined) {
  if (!source) return 'It is deleted from where it comes from.'
  return source.kind === 'database'
    ? `Its record is deleted from ${source.item_title} › ${source.where}, with its notes. Move it to another column to keep it.`
    : `Its row is deleted from ${source.item_title} (row ${card.ref} of ${source.tab ?? source.where.split('!')[0]}); the rows under it move up. Move it to another column to keep it.`
}

/** A column's name, typed in its header: Enter keeps it, Escape leaves it as it was. */
function ColumnName({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const [value, setValue] = useState(name)
  return (
    <input
      autoFocus
      value={value}
      aria-label={`Rename the ${name} column`}
      onChange={(e) => setValue(e.target.value)}
      onFocus={(e) => e.currentTarget.select()}
      onBlur={() => onDone(value.trim() || null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') onDone(null)
      }}
      className="h-7 min-w-0 flex-1 rounded-md border bg-background px-1.5 text-sm font-semibold outline-none focus:ring-1 focus:ring-ring"
    />
  )
}

/** A column's menu: rename it (in its tables and sheets too), or remove it when no card is in it. */
function ColumnMenu({ name, empty, onRename, onRemove }: { name: string; empty: boolean; onRename: () => void; onRemove: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-xs" className="text-muted-foreground" aria-label={`${name} column options`} />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem onClick={onRename}>
          <Pencil /> Rename column
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!empty} onClick={onRemove}>
          <Trash2 /> Remove column
        </DropdownMenuItem>
        {!empty && <p className="px-2 pb-1.5 text-xs text-muted-foreground">Move its cards out first.</p>}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** A new card at the bottom of a column: its title, and (on a board with several) which table or sheet it goes in. */
function AddCard({ column, sources, onAdd }: { column: string; sources: Board['sources']; onAdd: (input: { title: string; source: string }) => Promise<unknown> }) {
  const usable = sources.filter((s) => !s.error)
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [into, setInto] = useState(usable[0]?.id ?? '')
  const [busy, setBusy] = useState(false)
  if (!usable.length) return null
  const target = usable.find((s) => s.id === into) ?? usable[0]
  async function save() {
    if (!title.trim() || busy) return
    setBusy(true)
    await onAdd({ title: title.trim(), source: target.id })
    setBusy(false)
    setTitle('')
  }
  if (!adding) {
    return (
      <button type="button" onClick={() => setAdding(true)} className="flex h-7 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-[13px] text-muted-foreground hover:bg-background/70 hover:text-foreground">
        <Plus className="size-3.5" /> New card
      </button>
    )
  }
  return (
    <div className="flex shrink-0 flex-col gap-2 rounded-md border bg-card p-2 shadow-xs">
      <textarea
        autoFocus
        rows={2}
        value={title}
        aria-label={`New card in ${column || 'this column'}`}
        placeholder="Title"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            void save()
          }
          if (e.key === 'Escape') setAdding(false)
        }}
        className="w-full resize-none bg-transparent text-sm outline-none placeholder:text-muted-foreground"
      />
      <div className="flex items-center gap-1.5">
        {usable.length > 1 && (
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" size="xs" className="min-w-0 text-muted-foreground" />}>
              <ItemIcon type={target.kind} className="size-3.5" />
              <span className="truncate">{target.item_title}</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-60">
              <DropdownMenuGroup>
                <DropdownMenuLabel>Add it to</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={target.id} onValueChange={(v) => setInto(String(v))}>
                  {usable.map((s) => (
                    <DropdownMenuRadioItem key={s.id} value={s.id} closeOnClick>
                      <ItemIcon type={s.kind} /> <span className="truncate">{s.item_title}</span>
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <p className="px-2 pb-1.5 text-xs text-muted-foreground">A record in a table, or a row under a sheet's last.</p>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <Button size="xs" className="ml-auto" variant="ghost" onClick={() => setAdding(false)}>
          Cancel
        </Button>
        <Button size="xs" disabled={!title.trim() || busy} onClick={() => void save()}>
          Add
        </Button>
      </div>
    </div>
  )
}

/** A new, empty column after the last. */
function AddColumn({ onAdd }: { onAdd: (name: string) => Promise<unknown> }) {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  if (!adding) {
    return (
      <button type="button" onClick={() => setAdding(true)} className="flex h-11 w-72 shrink-0 items-center gap-1.5 self-start rounded-lg border border-dashed px-3 text-[13px] text-muted-foreground hover:bg-muted/60 hover:text-foreground">
        <Plus className="size-3.5" /> Add a column
      </button>
    )
  }
  const save = async () => {
    if (!name.trim()) return setAdding(false)
    await onAdd(name.trim())
    setName('')
    setAdding(false)
  }
  return (
    <div className="flex w-72 shrink-0 flex-col gap-2 self-start rounded-lg border bg-muted p-2">
      <input
        autoFocus
        value={name}
        aria-label="New column"
        placeholder="Column name"
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void save()
          if (e.key === 'Escape') setAdding(false)
        }}
        className="h-8 rounded-md border bg-background px-2 text-sm outline-none focus:ring-1 focus:ring-ring"
      />
      <div className="flex justify-end gap-1.5">
        <Button size="xs" variant="ghost" onClick={() => setAdding(false)}>
          Cancel
        </Button>
        <Button size="xs" disabled={!name.trim()} onClick={() => void save()}>
          Add column
        </Button>
      </div>
    </div>
  )
}
