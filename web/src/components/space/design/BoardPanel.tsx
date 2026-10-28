import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, ExternalLink, History, Image, Play, Plus, RotateCcw, Ruler, X } from 'lucide-react'
import { toast } from 'sonner'
import { type Board, componentName, type Viewport } from '@shared/design-compose'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { api } from '@/lib/api'
import { contentHeight } from './lib'

const VIEWPORTS = [
  { label: 'Phone 390', w: 390 },
  { label: 'Tablet 834', w: 834 },
  { label: 'Laptop 1280', w: 1280 },
]

function NumberField({ label, value, min, max, disabled, onCommit }: { label: string; value: number; min: number; max: number; disabled: boolean; onCommit: (v: number) => void }) {
  return (
    <label className="grid grid-cols-[3rem_1fr] items-center gap-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <Input
        key={value}
        type="number"
        defaultValue={value}
        disabled={disabled}
        onBlur={(e) => {
          const v = Math.round(Number(e.target.value))
          if (Number.isFinite(v) && v !== value) onCommit(Math.min(max, Math.max(min, v)))
        }}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="h-7 px-2 text-xs"
      />
    </label>
  )
}

/** An artboard's frame: size, place, kind, theme, extra viewports, and ways to take it out. */
export function BoardPanel({ itemId, path, board, modes, canEdit, frameDoc, onChange, onPreview }: {
  itemId: string
  path: string
  board: Board
  modes: string[]
  canEdit: boolean
  frameDoc: (i: number) => Document | null
  onChange: (patch: Partial<Board>) => void
  onPreview: () => void
}) {
  const component = componentName(path)
  const viewports = board.viewports ?? []
  const setViewports = (next: Viewport[]) => onChange({ viewports: next.length ? next : undefined })
  const fit = (i: number) => {
    const doc = frameDoc(i)
    if (!doc) return
    const h = Math.max(40, contentHeight(doc))
    if (i === 0) onChange({ h })
    else setViewports(viewports.map((v, j) => (j === i - 1 ? { ...v, h } : v)))
  }
  const enc = encodeURIComponent(path)
  const themeSelect = (value: string | undefined, set: (v: string | undefined) => void) => (
    <Select value={value ?? 'base'} onValueChange={(v) => set(v === 'base' ? undefined : String(v))} disabled={!canEdit}>
      <SelectTrigger size="sm" className="h-7 w-full text-xs"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="base">Default theme</SelectItem>
        {modes.map((m) => <SelectItem key={m} value={m}>{m[0].toUpperCase() + m.slice(1)}</SelectItem>)}
      </SelectContent>
    </Select>
  )

  return (
    <div className="space-y-5 p-3">
      <div>
        <div className="text-sm font-medium">{component ? `◇ ${board.title ?? component}` : (board.title ?? path.replace(/\.html$/, ''))}</div>
        <div className="font-mono text-[11px] text-muted-foreground">{path}</div>
        {component && <p className="mt-1 text-[11px] text-muted-foreground">The main component. Changes here show in every instance; {'{{…}}'} marks where each instance's values go.</p>}
      </div>

      <section className="space-y-2">
        <div className="text-xs font-medium">Frame</div>
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="Width" value={board.w} min={40} max={8000} disabled={!canEdit} onCommit={(w) => onChange({ w })} />
          <NumberField label="Height" value={board.h} min={40} max={20000} disabled={!canEdit} onCommit={(h) => onChange({ h })} />
          <NumberField label="X" value={board.x} min={-100000} max={100000} disabled={!canEdit} onCommit={(x) => onChange({ x })} />
          <NumberField label="Y" value={board.y} min={-100000} max={100000} disabled={!canEdit} onCommit={(y) => onChange({ y })} />
        </div>
        {!component && (
          <div className="grid grid-cols-2 gap-2">
            <Select value={board.kind ?? 'screen'} onValueChange={(v) => onChange({ kind: v as Board['kind'] })} disabled={!canEdit}>
              <SelectTrigger size="sm" className="h-7 w-full text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="screen">Screen (fixed)</SelectItem>
                <SelectItem value="page">Page (fluid)</SelectItem>
              </SelectContent>
            </Select>
            {themeSelect(board.theme, (theme) => onChange({ theme }))}
          </div>
        )}
        {canEdit && (
          <Button size="sm" variant="outline" className="w-full" onClick={() => fit(0)}>
            <Ruler /> Fit height to content
          </Button>
        )}
      </section>

      {board.kind === 'page' && !component && (
        <section className="space-y-2">
          <div className="text-xs font-medium">Also show at</div>
          {viewports.map((v, i) => (
            <div key={i} className="space-y-1.5 rounded-md border p-2">
              <div className="flex items-center justify-between text-xs">
                <span>{v.w} px wide</span>
                {canEdit && <Button size="icon-xs" variant="ghost" aria-label="Remove viewport" onClick={() => setViewports(viewports.filter((_, j) => j !== i))}><X /></Button>}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <NumberField label="Height" value={v.h} min={40} max={20000} disabled={!canEdit} onCommit={(h) => setViewports(viewports.map((x, j) => (j === i ? { ...x, h } : x)))} />
                {themeSelect(v.theme, (theme) => setViewports(viewports.map((x, j) => (j === i ? { ...x, theme } : x))))}
              </div>
              {canEdit && <Button size="xs" variant="ghost" onClick={() => fit(i + 1)}><Ruler /> Fit height</Button>}
            </div>
          ))}
          {canEdit && viewports.length < 4 && (
            <div className="flex flex-wrap gap-1">
              {VIEWPORTS.filter((p) => !viewports.some((v) => v.w === p.w)).map((p) => (
                <Button key={p.w} size="xs" variant="outline" onClick={() => setViewports([...viewports, { w: p.w, h: board.h }])}>
                  <Plus /> {p.label}
                </Button>
              ))}
            </div>
          )}
        </section>
      )}

      <VersionHistory itemId={itemId} path={path} canEdit={canEdit} />

      <section className="flex flex-col gap-1.5">
        {!component && <Button size="sm" variant="outline" onClick={onPreview}><Play /> Preview from here</Button>}
        <Button size="sm" variant="outline" onClick={() => window.open(`/api/items/${itemId}/design/page/${enc}`, '_blank')}><ExternalLink /> Open as page</Button>
        <Button size="sm" variant="outline" onClick={() => window.open(`/api/items/${itemId}/design/page/${enc}?download`, '_blank')}><Download /> Download HTML</Button>
        {[{ w: board.w, i: 0 }, ...viewports.map((v, i) => ({ w: v.w, i: i + 1 }))].map((f) => (
          <Button key={f.i} size="sm" variant="outline" onClick={() => window.open(`/api/items/${itemId}/design/png/${enc}?frame=${f.i}`, '_blank')}>
            <Image /> Download PNG{viewports.length ? ` (${f.w})` : ''}
          </Button>
        ))}
      </section>
    </div>
  )
}

type Version = { version: number; updated_at: number; updated_agent: string | null; updated_by_name?: string; size: number; current: boolean }

/** Earlier saves of this file; restoring one makes it the newest version (the current one stays listed). */
function VersionHistory({ itemId, path, canEdit }: { itemId: string; path: string; canEdit: boolean }) {
  const [open, setOpen] = useState(false)
  const enc = encodeURIComponent(path)
  const history = useQuery({ queryKey: ['design-history', itemId, path], queryFn: () => api.get<Version[]>(`/items/${itemId}/design/history/${enc}`), enabled: open })
  const restore = async (v: Version) => {
    const current = history.data?.find((h) => h.current)
    if (!current) return
    try {
      await api.post(`/items/${itemId}/design/restore/${enc}`, { version: v.version, base: current.version })
      toast.success(`Restored version ${v.version}`)
      void history.refetch()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  return (
    <section className="space-y-2">
      <Button size="sm" variant="ghost" className="w-full justify-start" onClick={() => setOpen((o) => !o)}>
        <History /> Version history
      </Button>
      {open && (
        <div className="space-y-1">
          {history.isLoading && <p className="text-xs text-muted-foreground">Loading…</p>}
          {history.data?.map((v) => (
            <div key={v.version} className="flex items-center justify-between gap-2 rounded-md px-2 py-1 text-xs hover:bg-muted">
              <div className="min-w-0">
                <div className="font-medium">v{v.version}{v.current ? ' · current' : ''}</div>
                <div className="truncate text-muted-foreground">{new Date(v.updated_at).toLocaleString()}{v.updated_agent ? ` · ${v.updated_agent}` : ''}</div>
              </div>
              {canEdit && !v.current && <Button size="icon-xs" variant="ghost" aria-label={`Restore version ${v.version}`} onClick={() => void restore(v)}><RotateCcw /></Button>}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
