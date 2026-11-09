/**
 * A report block's settings, for people: what kind of block it is, its title and note, and where its
 * numbers come from — a range of one of the space's spreadsheets, or a table of one of its databases (the
 * fields in order, grouped and totalled, filtered, sorted) — or, for a picture, the picture, and for an item
 * of the space, which one. The same checks as an agent's update_report run when it is saved.
 */
import { type ReactNode, useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ImagePlus, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { ItemIcon, TYPE_LABEL } from '@/components/space/ItemIcon'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api, type DatabaseInfo, type Item, type ReportBlock, type ReportBlockKind, type ReportDatabaseSource, type ReportFilterOp, type SpaceDetail } from '@/lib/api'
import { cn } from '@/lib/utils'

export const DATA_KINDS = ['number', 'bar', 'line', 'area', 'pie', 'scatter', 'histogram', 'boxplot', 'heatmap', 'treemap', 'sunburst', 'sankey', 'table'] as const
export const KIND_LABEL: Record<ReportBlockKind, string> = {
  text: 'Text', callout: 'Callout', image: 'Picture', artifact: 'Item from this space', divider: 'Divider',
  number: 'Headline number', bar: 'Bar chart', line: 'Line chart', area: 'Area chart', pie: 'Pie chart', scatter: 'Scatter plot',
  histogram: 'Histogram', boxplot: 'Box plot', heatmap: 'Heatmap', treemap: 'Treemap', sunburst: 'Sunburst', sankey: 'Sankey', table: 'Table',
}
/** What a range holds for each kind, as the dashboards guide lays it out. */
const RANGE_HINT: Partial<Record<ReportBlockKind, string>> = {
  number: 'One cell: "Summary!B2"',
  bar: 'A header row naming the series, the first column labelling the bars: "Revenue!A1:D13"',
  line: 'A header row naming the series, the first column the points (months): "Revenue!A1:C13"',
  area: 'A header row naming the series, the first column the points: "Revenue!A1:C13"',
  pie: 'Labels and one column of values, with a header: "Mix!A1:B6"',
  scatter: 'Columns of x and y numbers; names before them label the points: "Deals!A1:C40"',
  histogram: 'One column of raw values, with a header: "Deals!D1:D400"',
  boxplot: 'One column of raw values per group, with a header: "Times!A1:C80"',
  heatmap: 'A cross table: header row, first column, numbers inside',
  treemap: 'Columns of names, outermost first, then a column of sizes',
  sunburst: 'Columns of names, outermost first, then a column of sizes',
  sankey: 'One row per flow: from, to, how much',
  table: 'A header row and the rows under it: "Summary!A1:E12"',
}
const WIDTHS: Array<[number, string]> = [[3, 'A quarter'], [4, 'A third'], [6, 'Half'], [8, 'Two thirds'], [9, 'Three quarters'], [12, 'Full width']]
const HEIGHTS = [6, 7, 8, 9, 10, 12, 14, 16]
const TOTALS: Array<[NonNullable<ReportDatabaseSource['total']>, string]> = [['sum', 'Sum'], ['avg', 'Average'], ['min', 'Smallest'], ['max', 'Largest'], ['count', 'Count of records']]
const OPS: Array<[ReportFilterOp, string]> = [['is', 'is'], ['is_not', 'is not'], ['contains', 'contains'], ['not_contains', 'does not contain'], ['gt', '>'], ['gte', '≥'], ['lt', '<'], ['lte', '≤'], ['empty', 'is empty'], ['not_empty', 'is not empty']]
const isChart = (k: ReportBlockKind) => (DATA_KINDS as readonly string[]).includes(k) && k !== 'number' && k !== 'table'

function Field({ label, hint, children, className }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={cn('block space-y-1.5', className)}>
      <span className="block text-[12.5px] font-medium">{label}</span>
      {children}
      {hint && <span className="block text-[11.5px] leading-snug text-muted-foreground">{hint}</span>}
    </label>
  )
}

function Choice<T extends string | number>({ value, onChange, options, placeholder, label }: { value: T | undefined; onChange: (v: T) => void; options: Array<[T, ReactNode]>; placeholder: string; label: string }) {
  return (
    <Select value={value === undefined ? '' : String(value)} onValueChange={(v) => onChange(options.find(([o]) => String(o) === v)![0])}>
      <SelectTrigger size="sm" aria-label={label} className="w-full justify-between">
        <SelectValue>{(v: string) => (v ? options.find(([o]) => String(o) === v)?.[1] : <span className="text-muted-foreground">{placeholder}</span>)}</SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {options.map(([o, l]) => (
          <SelectItem key={String(o)} value={String(o)}>
            {l}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

type Draft = {
  kind: ReportBlockKind
  title: string
  note: string
  w: number
  h: number
  source: 'sheet' | 'database'
  sheet?: string
  range: string
  compare_range: string
  compare_label: string
  better?: 'higher' | 'lower'
  trend_range: string
  stacked: boolean
  horizontal: boolean
  series_rows: boolean
  db?: string
  table?: string
  fields: string[]
  group_by?: string
  total?: ReportDatabaseSource['total']
  filters: NonNullable<ReportDatabaseSource['filters']>
  sort_field?: string
  sort_desc: boolean
  limit: string
  url: string
  caption: string
  item?: string
  link: boolean
}

const DEFAULT_W: Partial<Record<ReportBlockKind, number>> = { number: 3, table: 12, sankey: 12, image: 12, artifact: 12 }

function draftOf(block: ReportBlock | undefined, kind: ReportBlockKind, space: SpaceDetail | undefined): Draft {
  const b = block
  const d = b?.database
  const hasDatabases = !!space?.items.some((i) => i.type === 'database')
  const hasSheets = !!space?.items.some((i) => i.type === 'sheet')
  return {
    kind: b?.kind ?? kind,
    title: b?.title ?? '',
    note: b?.note ?? '',
    w: b?.w ?? DEFAULT_W[kind] ?? 6,
    h: b?.h ?? (kind === 'artifact' ? 11 : 8),
    source: d ? 'database' : b?.sheet ? 'sheet' : hasDatabases && !hasSheets ? 'database' : 'sheet',
    sheet: b?.sheet,
    range: b?.range ?? '',
    compare_range: b?.compare_range ?? '',
    compare_label: b?.compare_label ?? '',
    better: b?.better,
    trend_range: b?.trend_range ?? '',
    stacked: !!b?.stacked,
    horizontal: !!b?.horizontal,
    series_rows: b?.series_in === 'rows',
    db: d?.item,
    table: d?.table,
    fields: d?.fields ?? [],
    group_by: d?.group_by,
    total: d?.total,
    filters: d?.filters ?? [],
    sort_field: d?.sort?.[0]?.field,
    sort_desc: !!d?.sort?.[0]?.desc,
    limit: d?.limit ? String(d.limit) : '',
    url: b?.url ?? '',
    caption: b?.caption ?? '',
    item: b?.item,
    link: !!b?.link,
  }
}

/** What the server takes: the block's fields, with null clearing the ones it no longer has. */
function payload(d: Draft): Record<string, unknown> {
  const opt = (v: string) => (v.trim() ? v.trim() : null)
  if (d.kind === 'image') return { kind: d.kind, url: d.url.trim(), caption: opt(d.caption), w: d.w }
  if (d.kind === 'artifact') return { kind: d.kind, item: d.item, link: d.link || null, h: d.h, w: d.w }
  const out: Record<string, unknown> = { kind: d.kind, title: d.title.trim(), note: opt(d.note), w: d.w, h: isChart(d.kind) ? d.h : null }
  out.stacked = (d.kind === 'bar' || d.kind === 'area') && d.stacked ? true : null
  out.horizontal = d.kind === 'bar' && d.horizontal ? true : null
  out.series_in = (d.kind === 'bar' || d.kind === 'line' || d.kind === 'area') && d.series_rows ? 'rows' : null
  if (d.source === 'sheet') {
    Object.assign(out, { sheet: d.sheet, range: d.range.trim(), database: null })
    if (d.kind === 'number') Object.assign(out, { compare_range: opt(d.compare_range), compare_label: opt(d.compare_label), better: d.better ?? null, trend_range: opt(d.trend_range) })
  } else {
    const limit = Number(d.limit)
    Object.assign(out, {
      sheet: null,
      range: null,
      compare_range: null,
      trend_range: null,
      database: {
        item: d.db,
        table: d.table,
        fields: d.fields,
        ...(d.group_by ? { group_by: d.group_by } : {}),
        ...(d.total ? { total: d.total } : {}),
        ...(d.filters.length ? { filters: d.filters } : {}),
        ...(d.sort_field ? { sort: [{ field: d.sort_field, ...(d.sort_desc ? { desc: true } : {}) }] } : {}),
        ...(Number.isInteger(limit) && limit > 0 ? { limit } : {}),
      },
    })
  }
  return out
}

export function BlockSettings({ item, block, kind, after, onClose }: {
  item: Item
  /** The block to change; none: a new one of `kind`, after the block `after` names (or at the end). */
  block?: ReportBlock
  kind: ReportBlockKind
  after?: string
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const space = useQuery({ queryKey: ['space', item.space_id], queryFn: () => api.get<SpaceDetail>(`/spaces/${item.space_id}`) })
  const [d, setD] = useState<Draft>(() => draftOf(block, kind, space.data))
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const sheets = (space.data?.items ?? []).filter((i) => i.type === 'sheet')
  const databases = (space.data?.items ?? []).filter((i) => i.type === 'database')
  const others = (space.data?.items ?? []).filter((i) => i.id !== item.id && i.type !== 'report')
  const dbInfo = useQuery({ queryKey: ['database', d.db], queryFn: () => api.get<DatabaseInfo>(`/items/${d.db}/database`), enabled: d.source === 'database' && !!d.db })
  const table = useMemo(() => dbInfo.data?.tables.find((t) => t.name === d.table || t.id === d.table), [dbInfo.data, d.table])
  const fieldNames = table?.fields.map((f) => f.name) ?? []

  // The first table of a database just picked.
  useEffect(() => {
    if (d.source === 'database' && dbInfo.data && !table) set({ table: dbInfo.data.tables[0]?.name, fields: [], group_by: undefined, filters: [], sort_field: undefined })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dbInfo.data, d.source])

  const data = (DATA_KINDS as readonly string[]).includes(d.kind)
  const title = block ? `Edit ${KIND_LABEL[d.kind].toLowerCase()}` : `Add ${KIND_LABEL[d.kind].toLowerCase()}`

  async function upload(file: File) {
    const form = new FormData()
    form.append('file', file)
    setUploading(true)
    try {
      const { url } = await api.post<{ url: string }>(`/spaces/${item.space_id}/uploads`, form)
      set({ url })
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setUploading(false)
    }
  }

  async function save() {
    setBusy(true)
    setError(null)
    try {
      if (block) await api.patch(`/items/${item.id}/report/blocks/${block.id}`, payload(d))
      else await api.post(`/items/${item.id}/report/blocks`, { block: payload(d), after })
      await queryClient.invalidateQueries({ queryKey: ['report', item.id] })
      onClose()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const toggleField = (name: string) => set({ fields: d.fields.includes(name) ? d.fields.filter((f) => f !== name) : [...d.fields, name] })

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[88vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[34rem]">
        <div className="shrink-0 border-b px-5 pt-4 pr-12 pb-3">
          <DialogTitle className="text-[15px] font-semibold">{title}</DialogTitle>
          <DialogDescription className="mt-1 text-[13px]">
            {data ? 'Its numbers are read from the space each time the report opens, so it stays up to date.' : d.kind === 'artifact' ? 'The item itself, shown in the report as it is now.' : 'A picture in the report.'}
          </DialogDescription>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {data && (
            <>
              <Field label="Kind">
                <Choice label="Kind" value={d.kind} onChange={(k) => set({ kind: k, ...(DEFAULT_W[k] && !block ? { w: DEFAULT_W[k] } : {}) })} placeholder="Pick a kind" options={DATA_KINDS.map((k) => [k, KIND_LABEL[k]] as [ReportBlockKind, string])} />
              </Field>
              <Field label="Title" hint={isChart(d.kind) ? 'On a chart, say what it shows: "Pipeline doubled since July".' : undefined}>
                <Input value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder={d.kind === 'number' ? 'Open pipeline' : 'Revenue by month'} />
              </Field>
              <Field label="Note" hint="The unit, the period, the source.">
                <Input value={d.note} onChange={(e) => set({ note: e.target.value })} placeholder="USD, Q4 2026" />
              </Field>

              <div className="space-y-3 rounded-lg border p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[12.5px] font-medium">Numbers from</span>
                  <Tabs value={d.source} onValueChange={(v) => set({ source: v as Draft['source'] })}>
                    <TabsList className="h-8">
                      <TabsTrigger value="sheet" className="text-[12.5px]">A spreadsheet</TabsTrigger>
                      <TabsTrigger value="database" className="text-[12.5px]">A database</TabsTrigger>
                    </TabsList>
                  </Tabs>
                </div>

                {d.source === 'sheet' ? (
                  sheets.length ? (
                    <>
                      <Field label="Spreadsheet">
                        <Choice label="Spreadsheet" value={d.sheet} onChange={(v) => set({ sheet: v })} placeholder="Pick a spreadsheet" options={sheets.map((s) => [s.id, <span key={s.id} className="flex items-center gap-1.5"><ItemIcon type="sheet" className="size-3.5" />{s.title}</span>] as [string, ReactNode])} />
                      </Field>
                      <Field label="Cells" hint={RANGE_HINT[d.kind]}>
                        <Input value={d.range} onChange={(e) => set({ range: e.target.value })} placeholder="Tab!A1:C10" className="font-mono text-[13px]" />
                      </Field>
                      {d.kind === 'number' && (
                        <div className="grid grid-cols-2 gap-3">
                          <Field label="Compare with (cell)"><Input value={d.compare_range} onChange={(e) => set({ compare_range: e.target.value })} placeholder="Summary!C2" className="font-mono text-[13px]" /></Field>
                          <Field label="Comparison label"><Input value={d.compare_label} onChange={(e) => set({ compare_label: e.target.value })} placeholder="vs Q3" /></Field>
                          <Field label="Better when it is">
                            <Choice label="Better when it is" value={d.better} onChange={(v) => set({ better: v })} placeholder="Either" options={[['higher', 'Higher'], ['lower', 'Lower']]} />
                          </Field>
                          <Field label="Trend line (cells)"><Input value={d.trend_range} onChange={(e) => set({ trend_range: e.target.value })} placeholder="Summary!B7:B18" className="font-mono text-[13px]" /></Field>
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="text-[13px] text-muted-foreground">This space has no spreadsheets. Add one, or read a database.</p>
                  )
                ) : databases.length ? (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="Database">
                        <Choice label="Database" value={d.db} onChange={(v) => set({ db: v, table: undefined, fields: [], group_by: undefined, filters: [], sort_field: undefined })} placeholder="Pick a database" options={databases.map((x) => [x.id, x.title] as [string, string])} />
                      </Field>
                      <Field label="Table">
                        <Choice label="Table" value={d.table} onChange={(v) => set({ table: v, fields: [], group_by: undefined, filters: [], sort_field: undefined })} placeholder="Pick a table" options={(dbInfo.data?.tables ?? []).map((t) => [t.name, `${t.name} · ${t.count}`] as [string, string])} />
                      </Field>
                    </div>
                    {table && (
                      <>
                        <Field
                          label={d.kind === 'number' ? 'Field' : 'Fields, in order'}
                          hint={d.kind === 'number' ? 'The number field it shows, or totals.' : d.kind === 'table' ? 'The columns, in the order you pick them.' : 'The first one you pick labels the points; the next ones are the numbers.'}
                        >
                          <div className="flex flex-wrap gap-1.5">
                            {fieldNames.map((f) => {
                              const at = d.fields.indexOf(f)
                              return (
                                <button
                                  key={f}
                                  type="button"
                                  onClick={() => (d.kind === 'number' ? set({ fields: at >= 0 ? [] : [f] }) : toggleField(f))}
                                  className={cn('inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[12.5px]', at >= 0 ? 'border-foreground/40 bg-muted font-medium' : 'text-muted-foreground hover:bg-muted/60')}
                                >
                                  {at >= 0 && d.kind !== 'number' && <span className="grid size-4 place-items-center rounded-full bg-foreground text-[10px] text-background tabular-nums">{at + 1}</span>}
                                  {f}
                                </button>
                              )
                            })}
                          </div>
                        </Field>
                        <div className="grid grid-cols-2 gap-3">
                          <Field label={d.kind === 'number' ? 'Total over records' : 'One row per'}>
                            {d.kind === 'number' ? (
                              <Choice label="Total" value={d.total ?? ('none' as never)} onChange={(v) => set({ total: (v as string) === 'none' ? undefined : v })} placeholder="The first record's value" options={[['none' as never, 'None: the first record'], ...TOTALS]} />
                            ) : (
                              <Choice label="One row per" value={d.group_by ?? '__none'} onChange={(v) => set({ group_by: v === '__none' ? undefined : v })} placeholder="Record" options={[['__none', 'Record'], ...fieldNames.map((f) => [f, f] as [string, string])]} />
                            )}
                          </Field>
                          {d.kind !== 'number' && d.group_by && (
                            <Field label="Each group's number">
                              <Choice label="Total" value={d.total ?? 'sum'} onChange={(v) => set({ total: v })} placeholder="Sum" options={TOTALS} />
                            </Field>
                          )}
                        </div>
                        <div className="space-y-2">
                          <span className="block text-[12.5px] font-medium">Only records where</span>
                          {d.filters.map((f, i) => (
                            <div key={i} className="grid grid-cols-[1fr_8rem_1fr_auto] items-center gap-1.5">
                              <Choice label="Field" value={f.field} onChange={(v) => set({ filters: d.filters.map((x, j) => (j === i ? { ...x, field: v } : x)) })} placeholder="Field" options={fieldNames.map((n) => [n, n] as [string, string])} />
                              <Choice label="Condition" value={f.op} onChange={(v) => set({ filters: d.filters.map((x, j) => (j === i ? { ...x, op: v } : x)) })} placeholder="is" options={OPS} />
                              <Input value={f.value === undefined ? '' : String(f.value)} disabled={f.op === 'empty' || f.op === 'not_empty'} onChange={(e) => set({ filters: d.filters.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} placeholder="Value" className="h-8" />
                              <Button size="icon-sm" variant="ghost" aria-label="Remove this condition" onClick={() => set({ filters: d.filters.filter((_, j) => j !== i) })}>
                                <X />
                              </Button>
                            </div>
                          ))}
                          <Button size="sm" variant="outline" className="h-7" onClick={() => set({ filters: [...d.filters, { field: fieldNames[0], op: 'is', value: '' }] })}>
                            <Plus /> Add a condition
                          </Button>
                        </div>
                        {d.kind !== 'number' && (
                          <div className="grid grid-cols-[1fr_auto_6rem] items-end gap-3">
                            <Field label="Sort by">
                              <Choice label="Sort by" value={d.sort_field ?? '__none'} onChange={(v) => set({ sort_field: v === '__none' ? undefined : v })} placeholder="As they are" options={[['__none', 'As they are'], ...fieldNames.map((f) => [f, f] as [string, string])]} />
                            </Field>
                            <label className="flex h-8 items-center gap-2 text-[12.5px]">
                              <Switch checked={d.sort_desc} onCheckedChange={(v) => set({ sort_desc: !!v })} aria-label="Largest first" /> Largest first
                            </label>
                            <Field label="At most">
                              <Input value={d.limit} onChange={(e) => set({ limit: e.target.value.replace(/\D/g, '') })} placeholder="All" className="h-8" inputMode="numeric" />
                            </Field>
                          </div>
                        )}
                      </>
                    )}
                  </>
                ) : (
                  <p className="text-[13px] text-muted-foreground">This space has no databases. Add one, or read a spreadsheet.</p>
                )}
              </div>

              {(d.kind === 'bar' || d.kind === 'area' || d.kind === 'line') && (
                <div className="flex flex-wrap gap-x-5 gap-y-2 text-[12.5px]">
                  {(d.kind === 'bar' || d.kind === 'area') && <label className="flex items-center gap-2"><Switch checked={d.stacked} onCheckedChange={(v) => set({ stacked: !!v })} /> Stacked</label>}
                  {d.kind === 'bar' && <label className="flex items-center gap-2"><Switch checked={d.horizontal} onCheckedChange={(v) => set({ horizontal: !!v })} /> Sideways bars</label>}
                  {d.source === 'sheet' && <label className="flex items-center gap-2"><Switch checked={d.series_rows} onCheckedChange={(v) => set({ series_rows: !!v })} /> Each series is a row</label>}
                </div>
              )}
            </>
          )}

          {d.kind === 'image' && (
            <>
              {d.url && <img src={d.url} alt="" className="max-h-56 w-full rounded-lg border object-cover" />}
              <div className="flex items-end gap-2">
                <Field label="Picture" className="min-w-0 flex-1">
                  <Input value={d.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://… or upload one" />
                </Field>
                <label className={cn('inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-[13px] font-medium hover:bg-muted', uploading && 'pointer-events-none opacity-50')}>
                  <ImagePlus className="size-4" /> {uploading ? 'Uploading…' : 'Upload'}
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
                </label>
              </div>
              <Field label="Caption"><Input value={d.caption} onChange={(e) => set({ caption: e.target.value })} placeholder="What it shows" /></Field>
            </>
          )}

          {d.kind === 'artifact' && (
            <>
              <Field label="Item">
                <Choice
                  label="Item"
                  value={d.item}
                  onChange={(v) => set({ item: v })}
                  placeholder="Pick an item of this space"
                  options={others.map((o) => [o.id, <span key={o.id} className="flex items-center gap-1.5"><ItemIcon type={o.type} className="size-3.5" />{o.title}<span className="text-muted-foreground"> · {TYPE_LABEL[o.type]}</span></span>] as [string, ReactNode])}
                />
              </Field>
              <label className="flex items-center gap-2 text-[12.5px]"><Switch checked={d.link} onCheckedChange={(v) => set({ link: !!v })} /> Show a link that opens it, not the item itself</label>
            </>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Width">
              <Choice label="Width" value={d.w} onChange={(v) => set({ w: v })} placeholder="Width" options={WIDTHS} />
            </Field>
            {(isChart(d.kind) || (d.kind === 'artifact' && !d.link)) && (
              <Field label="Height">
                <Choice label="Height" value={d.h} onChange={(v) => set({ h: v })} placeholder="Height" options={(d.kind === 'artifact' ? [8, 10, 11, 12, 14, 16, 20] : HEIGHTS).map((h) => [h, `${h * 44 - 8} px`] as [number, string])} />
              </Field>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t bg-muted/40 px-5 py-3">
          {error && <p className="min-w-0 flex-1 text-[12.5px] text-rose-700">{error}</p>}
          <Button size="sm" variant="ghost" className="ml-auto" onClick={onClose}>Cancel</Button>
          <Button size="sm" onClick={save} disabled={busy || uploading}>
            {busy ? 'Saving…' : block ? 'Save' : 'Add to report'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
