/**
 * An open card, beside the board. A database card is its record, in the database's own record panel (every
 * field with its editor, and the record's page of notes); a sheet card is its row, one box per cell of the
 * header row. What is changed here is written to the database or the sheet.
 */
import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink, MessageSquare, Trash2, X } from 'lucide-react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import type { Lookups } from '@/components/space/DatabaseFields'
import { RecordPanel } from '@/components/space/DatabaseView'
import { ItemIcon } from '@/components/space/ItemIcon'
import { Button } from '@/components/ui/button'
import { api, type DatabaseInfo, type DbRecords, type KanbanCard, type KanbanCardDetails, type KanbanSource, type Thread } from '@/lib/api'
import { cn } from '@/lib/utils'

export function CardPanel({ itemId, spaceId, card, source, canEdit, threads, onFocusThread, onClose, onDelete }: {
  itemId: string
  spaceId: string
  card: KanbanCard
  source: KanbanSource
  canEdit: boolean
  threads: Thread[]
  onFocusThread: (id: string) => void
  onClose: () => void
  onDelete: () => void
}) {
  return source.kind === 'database' && source.table ? (
    <RecordCard boardId={itemId} spaceId={spaceId} card={card} source={source} table={source.table} canEdit={canEdit} threads={threads} onFocusThread={onFocusThread} onClose={onClose} onDelete={onDelete} />
  ) : (
    <RowCard itemId={itemId} spaceId={spaceId} card={card} source={source} canEdit={canEdit} threads={threads} onFocusThread={onFocusThread} onClose={onClose} onDelete={onDelete} />
  )
}

/** A database card: the database's record panel, on the database's own data (its changes arrive live). */
function RecordCard({ boardId, spaceId, card, source, table: tableId, canEdit, threads, onFocusThread, onClose, onDelete }: {
  boardId: string
  spaceId: string
  card: KanbanCard
  source: KanbanSource
  table: string
  canEdit: boolean
  threads: Thread[]
  onFocusThread: (id: string) => void
  onClose: () => void
  onDelete: () => void
}) {
  const queryClient = useQueryClient()
  const dbId = source.item_id
  const info = useQuery({ queryKey: ['database', dbId, 'info'], queryFn: () => api.get<DatabaseInfo>(`/items/${dbId}/database`) })
  const records = useQuery({ queryKey: ['database', dbId, 'records', tableId], queryFn: () => api.get<DbRecords>(`/items/${dbId}/database/tables/${tableId}/records`) })
  const table = info.data?.tables.find((t) => t.id === tableId)
  const record = records.data?.records.find((r) => r.id === card.ref)
  const lookups: Lookups = useMemo(() => ({ people: info.data?.people ?? [], links: records.data?.links ?? {} }), [info.data?.people, records.data?.links])
  const send = async (ops: unknown[]) => {
    try {
      const out = await api.post<{ tables: string[]; fields: string[]; records: string[] }>(`/items/${dbId}/database/ops`, { ops })
      void queryClient.invalidateQueries({ queryKey: ['kanban', boardId] })
      return out
    } catch (err) {
      toast.error((err as Error).message)
      void queryClient.invalidateQueries({ queryKey: ['database', dbId] })
      throw err
    }
  }
  if (!table || !record) return <aside data-ask-avoid className="absolute inset-y-0 right-0 z-20 w-[380px] max-w-full border-l bg-background" />
  return (
    <RecordPanel
      key={record.id}
      itemId={dbId}
      spaceId={spaceId}
      table={table}
      record={record}
      published={false}
      lookups={lookups}
      canEdit={canEdit}
      send={send}
      threads={threads}
      onFocusThread={onFocusThread}
      onClose={onClose}
      onDelete={onDelete}
      onCommit={(field, value) => void send([{ op: 'update_records', table: table.id, records: [{ id: record.id, values: { [field.id]: value } }] }]).catch(() => {})}
    />
  )
}

/** A sheet card: its row's cells by the header row, each written to its cell when changed. */
function RowCard({ itemId, spaceId, card, source, canEdit, threads, onFocusThread, onClose, onDelete }: {
  itemId: string
  spaceId: string
  card: KanbanCard
  source: KanbanSource
  canEdit: boolean
  threads: Thread[]
  onFocusThread: (id: string) => void
  onClose: () => void
  onDelete: () => void
}) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const details = useQuery({
    queryKey: ['kanban', itemId, 'card', card.key],
    queryFn: () => api.get<KanbanCardDetails>(`/items/${itemId}/kanban/card?key=${encodeURIComponent(card.key)}`),
  })
  async function commit(field: string, value: string) {
    try {
      await api.patch(`/items/${itemId}/kanban/card`, { card: card.key, values: { [field]: value.trim() ? value : null } })
    } catch (err) {
      toast.error((err as Error).message)
    }
    void queryClient.invalidateQueries({ queryKey: ['kanban', itemId] })
  }
  const d = details.data
  return (
    <aside data-ask-avoid className="absolute inset-y-0 right-0 z-20 flex w-[380px] max-w-full flex-col border-l bg-background shadow-[-12px_0_32px_-12px_rgb(0_0_0/0.18)]">
      <div className="flex h-10 shrink-0 items-center gap-1.5 border-b px-3">
        <ItemIcon type="sheet" className="size-3.5" />
        <span className="truncate text-[12px] text-muted-foreground">
          {source.item_title}
          {d ? ` · ${d.source.where}` : ''}
        </span>
        <div className="ml-auto flex items-center">
          <Button variant="ghost" size="icon-xs" aria-label={`Open ${source.item_title}`} title={`Open ${source.item_title}`} onClick={() => navigate(`/s/${spaceId}/${source.item_id}`)}>
            <ExternalLink />
          </Button>
          {canEdit && (
            <Button variant="ghost" size="icon-xs" aria-label="Delete" title="Delete" onClick={onDelete}>
              <Trash2 />
            </Button>
          )}
          <Button variant="ghost" size="icon-xs" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-6">
        <h2 className={cn('text-[19px] leading-snug font-semibold break-words', !card.title && 'text-muted-foreground/60')}>{card.title || 'Untitled'}</h2>
        {threads.length > 0 && (
          <button type="button" onClick={() => onFocusThread(threads[0].id)} className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
            <MessageSquare className="size-3" /> {threads.length} {threads.length === 1 ? 'comment' : 'comments'}
          </button>
        )}
        {details.isError && <p className="mt-3 text-sm text-destructive">{(details.error as Error).message}</p>}
        <dl className="mt-3 -mx-2">
          {d?.fields.map((f) => (
            <div key={f.id} className="grid grid-cols-[112px_minmax(0,1fr)] items-start">
              <dt className="flex h-7 min-w-0 items-center px-2 text-[12px] text-muted-foreground">
                <span className="truncate">{f.name}</span>
              </dt>
              <dd className="min-w-0">
                <CellBox key={`${f.id}:${f.text}`} label={f.name} text={f.text} numeric={f.kind === 'number'} readOnly={!canEdit} onCommit={(v) => void commit(f.id, v)} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </aside>
  )
}

/** One cell of the row: typed into like the sheet's cell (numbers, dates and formulas parse as they do there). */
function CellBox({ label, text, numeric, readOnly, onCommit }: { label: string; text: string; numeric: boolean; readOnly: boolean; onCommit: (value: string) => void }) {
  const [value, setValue] = useState(text)
  useEffect(() => setValue(text), [text])
  if (readOnly) return <p className={cn('min-h-7 px-2 py-1 text-[13px] break-words', numeric && 'tabular-nums')}>{text}</p>
  return (
    <input
      value={value}
      aria-label={label}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => value !== text && onCommit(value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          setValue(text)
          e.currentTarget.blur()
        }
      }}
      className={cn('h-7 w-full rounded-md bg-transparent px-2 text-[13px] outline-none hover:bg-muted/60 focus:bg-muted/60 focus:ring-1 focus:ring-ring', numeric && 'tabular-nums')}
    />
  )
}
