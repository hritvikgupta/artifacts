/**
 * A database: its tables listed on the left, the chosen table as an editable grid (the Dice UI Data Grid:
 * typed cells, sort, filter, search, paste, undo, keyboard), and the record a person clicks open in a side
 * panel on the right with every field — as in Airtable, Notion or Twenty. Each edit goes to the server as
 * an op (POST /items/:id/database/ops); what other people and agents change arrives as a "database"
 * notice and is patched into the grid cell by cell, so an edit in progress is kept.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SWARM_INK, useAgentWrote } from '@/lib/agentSwarm'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { type ColumnDef, Subscribe } from '@tanstack/react-table'
import { ChevronDown, ChevronUp, MessageSquare, MoreHorizontal, Pencil, Plus, Search, Table2, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import { DataGrid } from '@/components/data-grid/data-grid'
import { DataGridFilterMenu } from '@/components/data-grid/data-grid-filter-menu'
import { DataGridKeyboardShortcuts } from '@/components/data-grid/data-grid-keyboard-shortcuts'
import { getDataGridSelectColumn } from '@/components/data-grid/data-grid-select-column'
import { DataGridSortMenu } from '@/components/data-grid/data-grid-sort-menu'
import { DataGridViewMenu } from '@/components/data-grid/data-grid-view-menu'
import { cellOf, FIELD_ICONS, FieldDialog, type FieldDraft, FieldEditor, type Lookups, valueText } from '@/components/space/DatabaseFields'
import { RecordPage } from '@/components/space/RecordPage'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useDataGrid } from '@/hooks/use-data-grid'
import { api, atLeast, type DatabaseInfo, type DatabaseSnapshot, type DbField, type DbFile, type DbRecords, type DbTable, type DbValue, type Item, type Role, type Thread } from '@/lib/api'
import { type DataGridFeatures, getSelectedCells } from '@/lib/data-grid-features'
import { getFilterFn } from '@/lib/data-grid-filters'
import type { DataChangeDetails } from '@/lib/data-grid-types'
import { getFocusedCellPosition } from '@/lib/data-grid-utils'
import { cn } from '@/lib/utils'
import { ItemBar } from '@/components/space/ItemBar'

/** What a new comment would be on: the open record. */
export type DatabaseSelection = { id: string; title: string }

type Row = { id: string } & Record<string, DbValue>
type FieldInput = Partial<FieldDraft> & { width?: number }
/** The server's ops (databases/database.ts Op). */
type DbOp =
  | { op: 'add_table'; name: string; fields?: FieldInput[] }
  | { op: 'rename_table'; table: string; name: string }
  | { op: 'remove_table'; table: string }
  | { op: 'add_field'; table: string; field: FieldInput; at?: number }
  | { op: 'change_field'; table: string; field: string; changes: FieldInput }
  | { op: 'remove_field'; table: string; field: string }
  | { op: 'add_records'; table: string; records: Array<{ id?: string; values: Record<string, DbValue> }>; after?: string | null }
  | { op: 'update_records'; table: string; records: Array<{ id: string; values?: Record<string, DbValue>; page?: string | null }> }
  | { op: 'delete_records'; table: string; ids: string[] }
type Send = (ops: DbOp[]) => Promise<{ tables: string[]; fields: string[]; records: string[] }>

const newRecordId = () => `rec_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`
const rowsOf = (records: DbRecords['records']): Row[] => records.map((r) => ({ ...r.values, id: r.id }))
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
/** Column widths by type, until people resize them. */
const WIDTH: Partial<Record<DbField['type'], number>> = { long_text: 260, checkbox: 110, number: 130, date: 140, file: 200, link: 220, multi_select: 220, url: 200, email: 220 }

export function DatabaseView({ item, role, threads, activeThreadId, onFocusThread, onSelection, onRows, render, onReady, source, initialTable, initialRecord }: {
  item: Item
  role: Role
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (selection: DatabaseSelection | null) => void
  /** The records ticked in the open table's grid, or a block of its cells dragged over (its records and fields); none: null. */
  onRows?: (rows: { table: string; tableName: string; ids: string[]; fields?: string[] } | null) => void
  /** Drawn for a screenshot: nothing to edit, nothing animated. */
  render?: boolean
  onReady?: () => void
  /** On a public page: where its published version is (read only). */
  source?: string
  initialTable?: string
  initialRecord?: string
}) {
  const queryClient = useQueryClient()
  const canEdit = atLeast(role, 'edit') && !render && !source
  const snap = useQuery({ queryKey: ['database', item.id, 'snapshot', source], queryFn: () => api.get<DatabaseSnapshot>(`${source}/database`), enabled: !!source })
  const infoQ = useQuery({ queryKey: ['database', item.id, 'info'], queryFn: () => api.get<DatabaseInfo>(`/items/${item.id}/database`), enabled: !source, placeholderData: (p) => p })
  const info: DatabaseInfo | undefined = source
    ? snap.data && { tables: snap.data.tables.map((t) => ({ id: t.id, name: t.name, fields: t.fields, count: t.records.length })), people: snap.data.people }
    : infoQ.data
  const [tableId, setTableId] = useState<string | null>(initialTable ?? null)
  const table = info?.tables.find((t) => t.id === tableId) ?? info?.tables[0]

  const recQ = useQuery({
    queryKey: ['database', item.id, 'records', table?.id],
    queryFn: () => api.get<DbRecords>(`/items/${item.id}/database/tables/${table!.id}/records`),
    enabled: !source && !!table,
  })
  const records: DbRecords | undefined = useMemo(() => {
    if (!source) return recQ.data?.table === table?.id ? recQ.data : undefined
    const t = snap.data?.tables.find((x) => x.id === table?.id)
    if (!t || !snap.data) return undefined
    // Links' labels from the published tables themselves.
    const links = Object.fromEntries(
      snap.data.tables.map((x) => [x.id, x.records.map((r) => ({ id: r.id, label: valueText(x.fields[0], r.values[x.fields[0]?.id], { people: snap.data!.people, links: {} }) }))]),
    )
    return { table: t.id, records: t.records, links }
  }, [source, recQ.data, snap.data, table?.id])

  const send: Send = useCallback(
    async (ops) => {
      try {
        return await api.post<{ tables: string[]; fields: string[]; records: string[] }>(`/items/${item.id}/database/ops`, { ops })
      } catch (err) {
        toast.error((err as Error).message)
        void queryClient.invalidateQueries({ queryKey: ['database', item.id] })
        throw err
      }
    },
    [item.id, queryClient],
  )

  const [recordId, setRecordId] = useState<string | null>(initialRecord ?? null)
  // What the page's ask box is about in the grid: rows ticked, else a block of cells dragged over.
  const [ticked, setTicked] = useState<string[]>([])
  const [block, setBlock] = useState<{ rows: string[]; fields: string[] } | null>(null)
  const record = records?.records.find((r) => r.id === recordId)
  const lookups: Lookups = useMemo(() => ({ people: info?.people ?? [], links: records?.links ?? {} }), [info?.people, records?.links])
  const label = table && record ? valueText(table.fields[0], record.values[table.fields[0]?.id], lookups) || 'Untitled' : ''

  // Rows ticked first; else a block of cells (its records, and only its fields).
  useEffect(() => {
    if (!onRows) return
    if (!table) return onRows(null)
    if (ticked.length) onRows({ table: table.id, tableName: table.name, ids: ticked })
    else if (block) onRows({ table: table.id, tableName: table.name, ids: block.rows, fields: block.fields })
    else onRows(null)
  }, [ticked, block, table?.id, table?.name, onRows]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    onSelection(table && record ? { id: record.id, title: `${table.name} › ${label}` } : null)
  }, [table, record, label, onSelection])

  // Opening a record's comment in the panel opens that record (its table is named in the comment).
  useEffect(() => {
    const t = threads.find((x) => x.id === activeThreadId)
    if (t?.anchor.kind !== 'record' || !info) return
    const owner = info.tables.find((x) => t.anchor.kind === 'record' && t.anchor.label.startsWith(`${x.name} › `))
    if (owner) setTableId(owner.id)
    setRecordId(t.anchor.id)
  }, [activeThreadId, threads, info])

  useEffect(() => {
    if (info && records) onReady?.()
  }, [info, records, onReady])

  if (infoQ.isError || snap.isError) return <p className="p-8 text-sm text-destructive">{((infoQ.error ?? snap.error) as Error).message}</p>
  if (!info || !table) return <div className="h-full" />

  return (
    <div className={cn('flex min-h-0 bg-background', render ? 'h-svh' : 'h-full')}>
      <TableList
        tables={info.tables}
        current={table.id}
        canEdit={canEdit}
        send={send}
        onPick={(id) => {
          setTableId(id)
          setRecordId(null)
        }}
      />
      {records ? (
        <TableGrid
          key={table.id}
          itemId={item.id}
          spaceId={item.space_id}
          published={!!source}
          table={table}
          tables={info.tables}
          records={records}
          lookups={lookups}
          canEdit={canEdit}
          send={send}
          openRecord={recordId}
          onOpen={setRecordId}
          onTicked={onRows ? setTicked : undefined}
          onCells={onRows ? setBlock : undefined}
          threads={threads}
          onFocusThread={onFocusThread}
        />
      ) : (
        <div className="flex-1" />
      )}
    </div>
  )
}

/** The database's tables: pick one, add one, rename or delete one. */
function TableList({ tables, current, canEdit, send, onPick }: { tables: DbTable[]; current: string; canEdit: boolean; send: Send; onPick: (id: string) => void }) {
  const [renaming, setRenaming] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [removing, setRemoving] = useState<DbTable | null>(null)

  async function add() {
    let n = tables.length + 1
    while (tables.some((t) => t.name === `Table ${n}`)) n++
    const out = await send([{ op: 'add_table', name: `Table ${n}`, fields: [{ name: 'Name', type: 'text' }, { name: 'Notes', type: 'long_text' }] }]).catch(() => null)
    if (!out) return
    onPick(out.tables[0])
    setName(`Table ${n}`)
    setRenaming(out.tables[0])
  }
  async function rename(id: string) {
    const t = tables.find((x) => x.id === id)
    setRenaming(null)
    if (t && name.trim() && name.trim() !== t.name) await send([{ op: 'rename_table', table: id, name: name.trim() }]).catch(() => {})
  }

  return (
    <aside data-ask-avoid className="flex w-52 shrink-0 flex-col border-r bg-muted/30">
      <div className="flex h-10 shrink-0 items-center justify-between pr-2 pl-3.5">
        <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Tables</span>
        {canEdit && (
          <Button variant="ghost" size="icon-xs" aria-label="New table" title="New table" onClick={() => void add()}>
            <Plus />
          </Button>
        )}
      </div>
      <nav className="min-h-0 flex-1 space-y-px overflow-y-auto px-1.5 pb-2">
        {tables.map((t) =>
          renaming === t.id ? (
            <form
              key={t.id}
              onSubmit={(e) => {
                e.preventDefault()
                void rename(t.id)
              }}
            >
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => void rename(t.id)}
                onKeyDown={(e) => e.key === 'Escape' && setRenaming(null)}
                aria-label="Table name"
                className="h-7 w-full rounded-md border bg-background px-2 text-[13px] outline-none focus:border-foreground/40"
              />
            </form>
          ) : (
            <div key={t.id} className={cn('group flex h-7 items-center rounded-md text-[13px]', t.id === current ? 'bg-background font-medium shadow-xs ring-1 ring-border' : 'hover:bg-muted')}>
              <button type="button" onClick={() => onPick(t.id)} onDoubleClick={() => canEdit && (setName(t.name), setRenaming(t.id))} className="flex h-full min-w-0 flex-1 items-center gap-2 px-2 text-left">
                <Table2 className="size-3.5 shrink-0 text-lime-600" />
                <span className="truncate">{t.name}</span>
                <span className="ml-auto text-[11px] font-normal text-muted-foreground tabular-nums">{t.count}</span>
              </button>
              {canEdit && (
                <DropdownMenu>
                  <DropdownMenuTrigger render={<button type="button" aria-label={`${t.name} options`} className="mr-1 grid size-6 shrink-0 place-items-center rounded text-muted-foreground opacity-0 group-hover:opacity-100 hover:bg-muted hover:text-foreground data-[popup-open]:opacity-100" />}>
                    <MoreHorizontal className="size-3.5" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuItem onClick={() => (setName(t.name), setRenaming(t.id))}>
                      <Pencil /> Rename
                    </DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" disabled={tables.length === 1} onClick={() => setRemoving(t)}>
                      <Trash2 /> Delete table
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          ),
        )}
        {canEdit && (
          <button type="button" onClick={() => void add()} className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground">
            <Plus className="size-3.5" /> New table
          </button>
        )}
      </nav>
      <Confirm
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Delete ${removing?.name}?`}
        body={`Its ${removing?.count ?? 0} records go with it. Links to them from other tables become text.`}
        action="Delete table"
        onConfirm={async () => {
          if (!removing) return
          await send([{ op: 'remove_table', table: removing.id }])
          if (removing.id === current) onPick(tables.find((t) => t.id !== removing.id)!.id)
        }}
      />
    </aside>
  )
}

function Confirm({ open, onOpenChange, title, body, action, onConfirm }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; body: string; action: string; onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await onConfirm()
                onOpenChange(false)
              } catch {
                // Shown where it was sent.
              } finally {
                setBusy(false)
              }
            }}
          >
            {action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** One table: its toolbar, its grid, and the side panel of the record that is open. */
function TableGrid({ itemId, spaceId, table, tables, records, lookups, canEdit, published, send, openRecord, onOpen, onTicked, onCells, threads, onFocusThread }: {
  /** The ids of the rows ticked in the grid, when that changes. */
  onTicked?: (ids: string[]) => void
  /** The block of cells selected (more than one), as its rows and fields, when that changes; null for one cell or none. */
  onCells?: (block: { rows: string[]; fields: string[] } | null) => void
  itemId: string
  spaceId: string
  table: DbTable
  tables: DbTable[]
  records: DbRecords
  lookups: Lookups
  canEdit: boolean
  send: Send
  openRecord: string | null
  onOpen: (id: string | null) => void
  threads: Thread[]
  onFocusThread: (id: string) => void
  /** On a public page: pages come with the records. */
  published: boolean
}) {
  const [data, setData] = useState(() => rowsOf(records.records))
  /** The grid's data as it is now (its own edits included). */
  const current = useRef(data)
  const [editing, setEditing] = useState<DbField | 'new' | null>(null)
  const [removing, setRemoving] = useState<DbField | null>(null)
  const fieldsRef = useRef(table.fields)
  fieldsRef.current = table.fields

  const columns = useMemo<ColumnDef<DataGridFeatures, Row>[]>(() => {
    const filterFn = getFilterFn<Row>()
    return [
      getDataGridSelectColumn<Row>({ readOnly: !canEdit }),
      ...table.fields.map(
        (f, i): ColumnDef<DataGridFeatures, Row> => ({
          id: f.id,
          accessorFn: (row) => row[f.id] ?? (f.type === 'checkbox' ? false : f.type === 'multi_select' || f.type === 'link' || f.type === 'file' ? [] : ''),
          header: f.name,
          size: f.width ?? WIDTH[f.type] ?? (i === 0 ? 220 : 170),
          minSize: 90,
          filterFn,
          meta: {
            label: f.name,
            icon: FIELD_ICONS[f.type],
            cell: cellOf(f, lookups),
            menu: canEdit ? (
              <>
                <DropdownMenuItem className="[&_svg]:text-muted-foreground" onClick={() => setEditing(f)}>
                  <Pencil /> Edit field
                </DropdownMenuItem>
                {i > 0 && (
                  <DropdownMenuItem variant="destructive" onClick={() => setRemoving(f)}>
                    <Trash2 /> Delete field
                  </DropdownMenuItem>
                )}
              </>
            ) : undefined,
          },
        }),
      ),
    ]
  }, [table.fields, lookups, canEdit])

  function save(next: Row[], d: DataChangeDetails<Row>) {
    const ops: DbOp[] = []
    if (d.removedRows.length) ops.push({ op: 'delete_records', table: table.id, ids: d.removedRows.map((r) => r.id) })
    const added = new Set(d.addedRows.map((r) => r.id))
    // New rows in the order they stand, each after the row above it (added before it in these ops).
    for (const row of next.filter((r) => added.has(r.id))) {
      const at = next.findIndex((r) => r.id === row.id)
      const values = Object.fromEntries(fieldsRef.current.flatMap((f) => (row[f.id] === undefined || row[f.id] === '' ? [] : [[f.id, row[f.id]]])))
      ops.push({ op: 'add_records', table: table.id, records: [{ id: row.id, values }], after: at > 0 ? next[at - 1].id : null })
    }
    const changed = new Map<string, Record<string, DbValue>>()
    for (const c of d.changes) {
      if (added.has(c.rowId) || !fieldsRef.current.some((f) => f.id === c.columnId)) continue
      changed.set(c.rowId, { ...changed.get(c.rowId), [c.columnId]: (c.newValue as DbValue) ?? null })
    }
    if (changed.size) ops.push({ op: 'update_records', table: table.id, records: [...changed].map(([id, values]) => ({ id, values })) })
    if (ops.length) void send(ops).catch(() => {})
  }

  const { table: grid, ...gridProps } = useDataGrid<Row>({
    data,
    columns,
    getRowId: (row) => row.id,
    readOnly: !canEdit,
    enableSearch: true,
    enablePaste: canEdit,
    enableRowDeletion: canEdit,
    createRow: canEdit ? () => ({ id: newRecordId() }) : undefined,
    onDataChange: (next, details) => {
      current.current = next
      // Patches from the server (below) are already saved.
      if (details.reason !== 'update-cells') save(next, details)
    },
    uploadFiles: async ({ files }) =>
      Promise.all(
        files.map(async (file) => {
          const form = new FormData()
          form.append('file', file)
          return api.post<DbFile>(`/spaces/${spaceId}/files`, form)
        }),
      ),
    initialState: { columnPinning: { start: ['select', table.fields[0]?.id].filter(Boolean) as string[], end: [] } },
  })

  // What others changed: rows added or removed replace the grid's data; changed values are patched in place.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const fetched = rowsOf(records.records)
    const now = current.current
    if (fetched.map((r) => r.id).join('|') !== now.map((r) => r.id).join('|')) {
      current.current = fetched
      setData(fetched)
      return
    }
    const updates = fetched.flatMap((r, i) => table.fields.filter((f) => !same(now[i][f.id], r[f.id])).map((f) => ({ rowId: r.id, columnId: f.id, value: r[f.id] ?? null })))
    if (updates.length) grid.updateCells(updates, { history: false })
  }, [records, table.fields, grid])

  // The grid fills the space under the toolbar.
  const box = useRef<HTMLDivElement>(null)
  // Records an agent added or changed are built by the swarm, row by row (the rows on screen).
  useAgentWrote(
    useMemo(() => [itemId], [itemId]),
    box,
    (root, record) => root.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(record)}"]`),
    (el) => el.querySelector('[role="gridcell"]:nth-child(2)')?.textContent?.trim().slice(0, 40) || 'Record',
    SWARM_INK.database,
  )
  const [height, setHeight] = useState(400)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const observer = new ResizeObserver(() => setHeight(Math.max(200, Math.floor(el.clientHeight))))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  function addRecord() {
    const id = newRecordId()
    grid.addRows([{ id }])
    onOpen(id)
  }

  const order = records.records
  const at = order.findIndex((r) => r.id === openRecord)
  const record = at >= 0 ? order[at] : null
  const recordThreads = threads.filter((t) => !t.resolved && t.anchor.kind === 'record' && t.anchor.id === openRecord)

  return (
    <div className="relative flex min-w-0 flex-1">
      {/* Clipped: nothing of the table paints over the record or comments panel beside it. */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* In the item's one row at the top (ItemBar); drawn on its own, a container (toolbar). When the row or the
            toolbar is narrow, the buttons show their icons only, as square buttons; narrower still, the table's name
            (also in the tables list) and count give way to them. */}
        <ItemBar itemId={itemId} className="@container/toolbar flex h-10 shrink-0 items-center gap-2 border-b px-3">
          <h2 className="min-w-0 truncate text-[13.5px] font-semibold @max-[320px]/toolbar:hidden">{table.name}</h2>
          <span className="shrink-0 text-[12px] text-muted-foreground tabular-nums @max-[320px]/toolbar:hidden">{table.count.toLocaleString('en-US')}</span>
          <div className="ml-auto flex shrink-0 items-center gap-1.5 [&_button]:h-7 @max-[600px]/toolbar:gap-1 @max-[600px]/toolbar:[&_button]:px-1.5 @max-[1100px]/artifact:gap-1 @max-[1100px]/artifact:[&_button]:px-1.5">
            <DataGridFilterMenu table={grid} />
            <DataGridSortMenu table={grid} />
            <DataGridViewMenu table={grid} />
            <Button variant="outline" size="icon-sm" onClick={() => grid.openSearch()} aria-label="Search the table" title="Search (⌘F)">
              <Search />
            </Button>
            {canEdit && (
              <>
                <Button variant="outline" size="sm" onClick={() => setEditing('new')} title="Add a field">
                  <Plus /> <span className="@max-[600px]/toolbar:sr-only @max-[1100px]/artifact:sr-only">Field</span>
                </Button>
                <Button size="sm" onClick={addRecord} title="New record">
                  <Plus /> <span className="@max-[600px]/toolbar:sr-only @max-[1100px]/artifact:sr-only">New record</span>
                </Button>
              </>
            )}
          </div>
        </ItemBar>
        <DataGridKeyboardShortcuts enableSearch enablePaste={canEdit} enableRowCreation={canEdit} enableRowDeletion={canEdit} />
        {/* A click on a row (any of its cells) opens that record in the side panel. */}
        <Subscribe source={grid.store} selector={(state) => getFocusedCellPosition(state.cellSelection)?.rowId ?? null}>
          {(rowId) => <OpenOnFocus rowId={rowId} onOpen={onOpen} />}
        </Subscribe>
        {onTicked && (
          <Subscribe source={grid.store} selector={(state) => Object.keys(state.rowSelection).filter((id) => state.rowSelection[id]).join('\n')}>
            {(ticked) => <ReportTicked ids={ticked} onTicked={onTicked} />}
          </Subscribe>
        )}
        {onCells && (
          <Subscribe source={grid.store} selector={(state) => state.cellSelection}>
            {(ranges) => <ReportCells grid={grid} ranges={ranges} onCells={onCells} />}
          </Subscribe>
        )}
        <div className="relative min-h-0 flex-1">
          <div ref={box} className="absolute inset-0">
            <DataGrid table={grid} {...gridProps} height={height} className="[&_[data-slot=data-grid]]:rounded-none" />
          </div>
          {/* The open record slides over the grid's right side (as Notion's side peek), so the grid keeps its width. */}
          {record && (
            <RecordPanel
              key={record.id}
              itemId={itemId}
              spaceId={spaceId}
              table={table}
              record={record}
              published={published}
              lookups={lookups}
              canEdit={canEdit}
              send={send}
              threads={recordThreads}
              onFocusThread={onFocusThread}
              onPrev={at > 0 ? () => onOpen(order[at - 1].id) : undefined}
              onNext={at < order.length - 1 ? () => onOpen(order[at + 1].id) : undefined}
              onClose={() => onOpen(null)}
              onCommit={(field, value) => {
                grid.updateCells([{ rowId: record.id, columnId: field.id, value }], { history: false })
                void send([{ op: 'update_records', table: table.id, records: [{ id: record.id, values: { [field.id]: value } }] }]).catch(() => {})
              }}
            />
          )}
        </div>
      </div>
      {editing && (
        <FieldDialog
          open
          onOpenChange={(o) => !o && setEditing(null)}
          field={editing === 'new' ? null : editing}
          table={table}
          tables={tables}
          onSave={async (draft) => {
            if (editing === 'new') await send([{ op: 'add_field', table: table.id, field: draft }])
            else await send([{ op: 'change_field', table: table.id, field: editing.id, changes: draft }])
          }}
        />
      )}
      <Confirm
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Delete ${removing?.name}?`}
        body={`Its values in all ${table.count} records go with it.`}
        action="Delete field"
        onConfirm={async () => {
          if (removing) await send([{ op: 'remove_field', table: table.id, field: removing.id }])
        }}
      />
    </div>
  )
}

/** Tells the page which rows are ticked (their ids, one per line), when that changes; none when the table goes. */
function ReportTicked({ ids, onTicked }: { ids: string; onTicked: (ids: string[]) => void }) {
  const latest = useRef(onTicked)
  latest.current = onTicked
  useEffect(() => latest.current(ids ? ids.split('\n') : []), [ids])
  useEffect(() => () => latest.current([]), [])
  return null
}

/** Tells the page which block of cells is selected (its rows and fields, in order) when that changes; none when the table goes. */
function ReportCells({ grid, ranges, onCells }: { grid: unknown; ranges: unknown; onCells: (block: { rows: string[]; fields: string[] } | null) => void }) {
  const latest = useRef(onCells)
  latest.current = onCells
  const key = useMemo(() => {
    const cells = getSelectedCells(grid as Parameters<typeof getSelectedCells>[0])
    if (cells.length < 2) return ''
    return JSON.stringify({ rows: [...new Set(cells.map((c) => c.rowId))], fields: [...new Set(cells.map((c) => c.columnId))] })
  }, [grid, ranges])
  useEffect(() => latest.current(key ? (JSON.parse(key) as { rows: string[]; fields: string[] }) : null), [key])
  useEffect(() => () => latest.current(null), [])
  return null
}

/** Opens the record whose cell has focus, when that changes. */
function OpenOnFocus({ rowId, onOpen }: { rowId: string | null; onOpen: (id: string) => void }) {
  useEffect(() => {
    if (rowId) onOpen(rowId)
  }, [rowId, onOpen])
  return null
}

/**
 * The open record, as a Notion page: its name as the title (when the first field is text), its fields as
 * rows of name and value, and under them its page of notes. Every change is saved as it is made.
 */
export function RecordPanel({ itemId, spaceId, table, record, published, lookups, canEdit, send, threads, onFocusThread, onPrev, onNext, onClose, onCommit, onDelete }: {
  itemId: string
  spaceId: string
  table: DbTable
  record: DbRecords['records'][number]
  published: boolean
  lookups: Lookups
  canEdit: boolean
  send: Send
  threads: Thread[]
  onFocusThread: (id: string) => void
  onPrev?: () => void
  onNext?: () => void
  onClose: () => void
  onCommit: (field: DbField, value: DbValue) => void
  /** Where the panel offers to delete the record (a Kanban card). */
  onDelete?: () => void
}) {
  const first = table.fields[0]
  const titled = !!first && ['text', 'email', 'url', 'phone'].includes(first.type)
  const name = valueText(first, record.values[first?.id], lookups)
  const [title, setTitle] = useState(name)
  useEffect(() => setTitle(name), [name])
  const pageQ = useQuery({
    queryKey: ['database', itemId, 'page', record.id],
    queryFn: () => api.get<{ page: string | null }>(`/items/${itemId}/database/records/${record.id}/page`),
    enabled: !published,
  })
  const page = published ? (record.page ?? '') : pageQ.data ? (pageQ.data.page ?? '') : null

  return (
    <aside data-ask-avoid className="absolute inset-y-0 right-0 z-20 flex w-[380px] max-w-full flex-col border-l bg-background shadow-[-12px_0_32px_-12px_rgb(0_0_0/0.18)]">
      <div className="flex h-10 shrink-0 items-center gap-1.5 border-b px-3">
        <Table2 className="size-3.5 text-lime-600" />
        <span className="truncate text-[12px] text-muted-foreground">{table.name}</span>
        <div className="ml-auto flex items-center">
          <Button variant="ghost" size="icon-xs" aria-label="Previous record" disabled={!onPrev} onClick={onPrev}>
            <ChevronUp />
          </Button>
          <Button variant="ghost" size="icon-xs" aria-label="Next record" disabled={!onNext} onClick={onNext}>
            <ChevronDown />
          </Button>
          {onDelete && canEdit && (
            <Button variant="ghost" size="icon-xs" aria-label="Delete" title="Delete" onClick={onDelete}>
              <Trash2 />
            </Button>
          )}
          <Button variant="ghost" size="icon-xs" aria-label="Close" onClick={onClose}>
            <X />
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4">
        {titled && canEdit ? (
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title !== name && onCommit(first, title.trim() || null)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            placeholder="Untitled"
            aria-label={first.name}
            className="w-full bg-transparent text-[19px] leading-snug font-semibold outline-none placeholder:text-muted-foreground/60"
          />
        ) : (
          <h2 className={cn('text-[19px] leading-snug font-semibold break-words', !name && 'text-muted-foreground/60')}>{name || 'Untitled'}</h2>
        )}
        {threads.length > 0 && (
          <button type="button" onClick={() => onFocusThread(threads[0].id)} className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900">
            <MessageSquare className="size-3" /> {threads.length} {threads.length === 1 ? 'comment' : 'comments'}
          </button>
        )}
        <dl className="mt-3 -mx-2">
          {table.fields
            .filter((f) => !(titled && f === first))
            .map((f) => {
              const Icon = FIELD_ICONS[f.type]
              return (
                <div key={f.id} className="grid grid-cols-[112px_minmax(0,1fr)] items-start">
                  <dt className="flex h-7 min-w-0 items-center gap-1.5 px-2 text-[12px] text-muted-foreground">
                    <Icon className="size-3.5 shrink-0" />
                    <span className="truncate">{f.name}</span>
                  </dt>
                  <dd className="min-w-0">
                    <FieldEditor field={f} value={record.values[f.id]} lookups={lookups} readOnly={!canEdit} spaceId={spaceId} onCommit={(value) => onCommit(f, value)} />
                  </dd>
                </div>
              )
            })}
        </dl>
        <div className="mt-3 border-t pt-3">
          {page === null ? (
            <div className="h-40" />
          ) : (
            <RecordPage value={page} editable={canEdit} onSave={(md) => void send([{ op: 'update_records', table: table.id, records: [{ id: record.id, page: md }] }]).catch(() => {})} />
          )}
        </div>
      </div>
    </aside>
  )
}
