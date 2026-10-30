/**
 * Where a Kanban board's cards come from: its connections, each a database table or a spreadsheet tab, and
 * the field (or the sheet's column) whose value is a card's column. People add, change and remove them here;
 * agents give the same with create_kanban and update_kanban (sources).
 */
import { type ReactNode, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { ItemIcon } from '@/components/space/ItemIcon'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { api, type KanbanConnectable, type KanbanSource, type KanbanSourceInput } from '@/lib/api'

/** A database field a card's column can come from (the server's GROUP_TYPES). */
const GROUP_TYPES = ['select', 'person', 'text']
const STATUS = { name: 'Status', type: 'select', choices: ['To do', 'In progress', 'Done'] }
/** The card title's choice when none is picked (the table's first field, the sheet's first column); names are trimmed, so none starts with a space. */
const DEFAULT = ' default'

/** A connection as it was made, to send back with the others. */
export function inputOf(s: KanbanSource): KanbanSourceInput {
  const shown = { group: s.group, ...(s.title ? { title: s.title } : {}), ...(s.fields.length ? { fields: s.fields } : {}) }
  return s.kind === 'database'
    ? { id: s.id, database: s.item_id, ...(s.table ? { table: s.table } : {}), ...shown }
    : { id: s.id, sheet: s.item_id, ...(s.tab ? { tab: s.tab } : {}), ...(s.range ? { range: s.range } : {}), ...(s.key ? { key: s.key } : {}), ...shown }
}

type Draft = { item: string; table: string; tab: string; group: string; title: string; fields: string[] }
const EMPTY: Draft = { item: '', table: '', tab: '', group: '', title: '', fields: [] }

export function KanbanConnect({ itemId, sources, open, onOpenChange }: { itemId: string; sources: KanbanSource[]; open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient()
  const options = useQuery({ queryKey: ['kanban', itemId, 'connectable'], queryFn: () => api.get<KanbanConnectable>(`/items/${itemId}/kanban/connectable`), enabled: open })
  const [draft, setDraft] = useState<Draft>(EMPTY)
  const [busy, setBusy] = useState(false)
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }))

  const db = options.data?.databases.find((d) => d.id === draft.item)
  const sheet = options.data?.sheets.find((s) => s.id === draft.item)
  const table = db ? (db.tables.find((t) => t.id === draft.table) ?? (db.tables.length === 1 ? db.tables[0] : undefined)) : undefined
  const tab = sheet ? (sheet.tabs.find((t) => t.name === draft.tab) ?? sheet.tabs[0]) : undefined
  /** What the columns can come from, and what a card can show: field names, or the tab's header row. */
  const groups = useMemo(() => (table ? table.fields.filter((f) => GROUP_TYPES.includes(f.type)).sort((a, b) => GROUP_TYPES.indexOf(a.type) - GROUP_TYPES.indexOf(b.type)).map((f) => f.name) : (tab?.header ?? [])), [table, tab])
  const names = table ? table.fields.map((f) => f.name) : (tab?.header ?? [])
  const noSelect = !!table && !table.fields.some((f) => f.type === 'select')
  const kindOf = (id: string) => (options.data?.databases.some((d) => d.id === id) ? 'database' : 'sheet')
  const titleOf = (id: string) => [...(options.data?.databases ?? []), ...(options.data?.sheets ?? [])].find((x) => x.id === id)?.title ?? id

  async function save(list: KanbanSourceInput[]) {
    setBusy(true)
    try {
      await api.put(`/items/${itemId}/kanban/sources`, { sources: list })
      await queryClient.invalidateQueries({ queryKey: ['kanban', itemId] })
      return true
    } catch (err) {
      toast.error((err as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function add() {
    const made: KanbanSourceInput = db
      ? { database: db.id, ...(table ? { table: table.id } : {}), group: draft.group, ...(draft.title ? { title: draft.title } : {}), ...(draft.fields.length ? { fields: draft.fields } : {}) }
      : { sheet: draft.item, ...(tab ? { tab: tab.name } : {}), group: draft.group, ...(draft.title ? { title: draft.title } : {}), ...(draft.fields.length ? { fields: draft.fields } : {}) }
    if (await save([...sources.map(inputOf), made])) {
      setDraft(EMPTY)
      onOpenChange(false)
    }
  }

  /** A table with no select field gets a Status field to make the columns from. */
  async function addStatus() {
    if (!db || !table) return
    setBusy(true)
    try {
      await api.post(`/items/${db.id}/database/ops`, { ops: [{ op: 'add_field', table: table.id, field: STATUS }] })
      await options.refetch()
      set({ group: STATUS.name })
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const nothing = options.data && !options.data.databases.length && !options.data.sheets.length

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Connect the board</DialogTitle>
          <DialogDescription>Its cards are the records of a database table or the rows of a spreadsheet. Moving a card writes its column back there.</DialogDescription>
        </DialogHeader>

        {sources.length > 0 && (
          <ul className="flex flex-col divide-y rounded-md border">
            {sources.map((s) => (
              <li key={s.id} className="flex min-w-0 items-center gap-2 px-3 py-2 text-sm">
                <ItemIcon type={s.kind} />
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{s.item_title}</span>
                  <span className="text-muted-foreground">
                    {s.where ? ` · ${s.where}` : ''} · columns from {s.group}
                  </span>
                  {s.error && <span className="block truncate text-xs text-destructive">{s.error}</span>}
                </span>
                <Button variant="ghost" size="icon-xs" aria-label={`Disconnect ${s.item_title}`} disabled={busy} onClick={() => void save(sources.filter((x) => x.id !== s.id).map(inputOf))}>
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        )}

        {nothing ? (
          <p className="text-sm text-muted-foreground">This space has no database or spreadsheet yet. Add one from the + menu, then connect it here.</p>
        ) : (
          <div className="grid gap-3">
            <Field label={sources.length ? 'Add cards from' : 'Cards from'}>
              <Select value={draft.item || null} onValueChange={(v) => setDraft({ ...EMPTY, item: String(v ?? '') })}>
                <SelectTrigger className="w-full" aria-label="Database or spreadsheet">
                  <SelectValue placeholder="A database or a spreadsheet">{(v: string | null) => (v ? <Choice kind={kindOf(v)} title={titleOf(v)} /> : 'A database or a spreadsheet')}</SelectValue>
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {!!options.data?.databases.length && (
                    <SelectGroup>
                      <SelectLabel>Databases</SelectLabel>
                      {options.data.databases.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          <Choice kind="database" title={d.title} />
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                  {!!options.data?.sheets.length && (
                    <SelectGroup>
                      <SelectLabel>Spreadsheets</SelectLabel>
                      {options.data.sheets.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          <Choice kind="sheet" title={s.title} />
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  )}
                </SelectContent>
              </Select>
            </Field>

            {db && db.tables.length > 1 && (
              <Field label="Table">
                <Select value={table?.id ?? null} onValueChange={(v) => set({ table: String(v ?? ''), group: '', title: '', fields: [] })}>
                  <SelectTrigger className="w-full" aria-label="Table">
                    <SelectValue placeholder="Pick a table">{(v: string | null) => db.tables.find((t) => t.id === v)?.name ?? 'Pick a table'}</SelectValue>
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    {db.tables.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}

            {sheet && sheet.tabs.length > 1 && (
              <Field label="Tab">
                <Select value={tab?.name ?? null} onValueChange={(v) => set({ tab: String(v ?? ''), group: '', title: '', fields: [] })}>
                  <SelectTrigger className="w-full" aria-label="Tab">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    {sheet.tabs.map((t) => (
                      <SelectItem key={t.name} value={t.name}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}

            {(table || tab) && (
              <>
                <Field label="Columns from" hint={table ? 'A select field (a status, a stage), a person field or a text field.' : 'The column of the header row whose values are the stages.'}>
                  {groups.length > 0 && (
                    <Select value={draft.group || null} onValueChange={(v) => set({ group: String(v ?? ''), fields: draft.fields.filter((f) => f !== v) })}>
                      <SelectTrigger className="w-full" aria-label="Columns from">
                        <SelectValue placeholder={table ? 'Pick a field' : 'Pick a column'} />
                      </SelectTrigger>
                      <SelectContent alignItemWithTrigger={false}>
                        {groups.map((g) => (
                          <SelectItem key={g} value={g}>
                            {g}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  {noSelect && (
                    <Button variant="outline" size="sm" className="mt-2 self-start" disabled={busy} onClick={() => void addStatus()}>
                      <Plus /> Add a Status field to {table!.name}
                    </Button>
                  )}
                </Field>
                {draft.group && (
                  <>
                    <Field label="Card title">
                      <Select value={draft.title || DEFAULT} onValueChange={(v) => set({ title: v === DEFAULT ? '' : String(v ?? '') })}>
                        <SelectTrigger className="w-full" aria-label="Card title">
                          <SelectValue>{(v: string) => (v === DEFAULT ? `${names.find((n) => n !== draft.group) ?? ''} (default)` : v)}</SelectValue>
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false}>
                          <SelectItem value={DEFAULT}>{names.find((n) => n !== draft.group) ?? ''} (default)</SelectItem>
                          {names
                            .filter((n) => n !== draft.group)
                            .map((n) => (
                              <SelectItem key={n} value={n}>
                                {n}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field label="Show on cards" hint="Left empty, a few of the fields are picked for you.">
                      <div className="grid max-h-36 grid-cols-2 gap-x-3 gap-y-1.5 overflow-y-auto">
                        {names
                          .filter((n) => n !== draft.group && n !== (draft.title || names.find((x) => x !== draft.group)))
                          .map((n) => (
                            <label key={n} className="flex min-w-0 items-center gap-2 text-sm">
                              <Checkbox
                                checked={draft.fields.includes(n)}
                                onCheckedChange={(on) => set({ fields: on ? [...draft.fields, n].slice(0, 8) : draft.fields.filter((f) => f !== n) })}
                              />
                              <span className="truncate">{n}</span>
                            </label>
                          ))}
                      </div>
                    </Field>
                  </>
                )}
              </>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Done
          </Button>
          {!nothing && (
            <Button disabled={busy || !draft.group || (!!db && !table)} onClick={() => void add()}>
              Connect
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  )
}

function Choice({ kind, title }: { kind: 'database' | 'sheet'; title: string }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <ItemIcon type={kind} />
      <span className="truncate">{title}</span>
    </span>
  )
}
