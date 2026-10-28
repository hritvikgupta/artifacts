import { useEffect, useState } from 'react'
import { Braces } from 'lucide-react'
import { HexColorPicker } from 'react-colorful'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import type { DesignData } from '../DesignView'

type Json = Record<string, unknown>
type Token = { path: string[]; token: Json & { $value: unknown }; type: string | undefined }

/** Every token with its path and $type (a group's $type applies to the tokens inside it). */
function walk(node: Json, path: string[] = [], inherited?: string, out: Token[] = []) {
  const type = (node.$type as string | undefined) ?? inherited
  for (const [k, v] of Object.entries(node)) {
    if (k.startsWith('$') || typeof v !== 'object' || v === null || Array.isArray(v)) continue
    if ('$value' in v) out.push({ path: [...path, k], token: v as Token['token'], type: ((v as Json).$type as string | undefined) ?? type })
    else walk(v as Json, [...path, k], type, out)
  }
  return out
}

const tokenAt = (json: Json, path: string[]) => path.reduce<Json | undefined>((n, k) => (n?.[k] as Json | undefined), json) as (Json & { $value: unknown }) | undefined
const cssName = (path: string[]) => `--${path.join('-')}`

function Swatch({ value, resolved, disabled, onChange }: { value: string; resolved: string; disabled: boolean; onChange: (v: string) => void }) {
  const [text, setText] = useState(value)
  useEffect(() => setText(value), [value])
  return (
    <Popover>
      <PopoverTrigger render={<button type="button" disabled={disabled} className="size-7 shrink-0 rounded-md border shadow-xs" style={{ background: resolved }} title={value} />} />
      <PopoverContent className="w-56 space-y-2 p-2">
        <HexColorPicker color={/^#[0-9a-f]{3,8}$/i.test(value) ? value : '#000000'} onChange={(c) => { setText(c); onChange(c) }} style={{ width: '100%' }} />
        <Input value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text !== value && onChange(text)} className="h-7 font-mono text-xs" placeholder="#rrggbb or {color.other}" />
      </PopoverContent>
    </Popover>
  )
}

function ValueInput({ value, disabled, onCommit }: { value: string; disabled: boolean; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return <Input value={v} disabled={disabled} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onCommit(v)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} className="h-7 px-2 font-mono text-xs" />
}

/**
 * The design system every artboard uses (tokens.json). Changing a value here restyles every artboard
 * that uses it, for everyone.
 */
export function SystemPanel({ tokens, data, canEdit, onChange, onReplace }: {
  tokens: string
  data: DesignData
  canEdit: boolean
  onChange: (m: (json: Json) => void) => void
  onReplace: (json: Json) => void
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const [error, setError] = useState('')
  let json: Json = {}
  try {
    json = JSON.parse(tokens) as Json
  } catch {
    json = {}
  }
  const all = walk(json)
  const colors = all.filter((t) => t.type === 'color')
  const fonts = all.filter((t) => t.type === 'fontFamily')
  const type = all.filter((t) => t.type === 'typography')
  const dims = all.filter((t) => t.type === 'dimension' || t.type === 'number')
  const shadows = all.filter((t) => t.type === 'shadow')
  const v = data.variables

  // Type samples use the design's fonts, so load them here too.
  useEffect(() => {
    if (!data.context.fontHref) return
    let link = document.getElementById('folio-design-fonts') as HTMLLinkElement | null
    if (!link) {
      link = document.createElement('link')
      link.id = 'folio-design-fonts'
      link.rel = 'stylesheet'
      document.head.appendChild(link)
    }
    link.href = data.context.fontHref
  }, [data.context.fontHref])

  const setValue = (path: string[], value: unknown, mode?: string) =>
    onChange((j) => {
      const t = tokenAt(j, path)
      if (!t) return
      if (!mode) t.$value = value
      else {
        const ext = (t.$extensions ?? {}) as Json
        ext.modes = { ...((ext.modes as Json) ?? {}), [mode]: value }
        t.$extensions = ext
      }
    })
  const modeValue = (t: Token, mode: string) => ((t.token.$extensions as Json | undefined)?.modes as Json | undefined)?.[mode] as string | undefined

  return (
    <div className="space-y-5 p-3">
      {data.tokenProblem && <p className="rounded-md bg-destructive/10 p-2 text-xs whitespace-pre-wrap text-destructive">{data.tokenProblem}</p>}

      <section className="space-y-2">
        <div className="flex items-baseline justify-between">
          <div className="text-xs font-medium">Colors</div>
          {data.modes.length > 0 && <div className="flex gap-3 pr-1 text-[11px] text-muted-foreground"><span>Light</span>{data.modes.map((m) => <span key={m}>{m[0].toUpperCase() + m.slice(1)}</span>)}</div>}
        </div>
        {colors.map((t) => (
          <div key={t.path.join('.')} className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <div className="truncate font-mono text-xs">{t.path.join('.')}</div>
              {typeof t.token.$description === 'string' && <div className="truncate text-[11px] text-muted-foreground">{t.token.$description}</div>}
            </div>
            <Swatch value={String(t.token.$value)} resolved={v[cssName(t.path)] ?? String(t.token.$value)} disabled={!canEdit} onChange={(c) => setValue(t.path, c)} />
            {data.modes.map((m) => {
              const mv = modeValue(t, m)
              return <Swatch key={m} value={mv ?? ''} resolved={mv && !mv.startsWith('{') ? mv : (v[cssName(t.path)] ?? '')} disabled={!canEdit} onChange={(c) => setValue(t.path, c, m)} />
            })}
          </div>
        ))}
        {!colors.length && <p className="text-xs text-muted-foreground">No color tokens.</p>}
      </section>

      {fonts.length > 0 && (
        <section className="space-y-2">
          <div className="text-xs font-medium">Fonts</div>
          {fonts.map((t) => (
            <label key={t.path.join('.')} className="grid grid-cols-[5.5rem_1fr] items-center gap-2 text-xs">
              <span className="truncate font-mono">{t.path.join('.')}</span>
              <ValueInput
                value={Array.isArray(t.token.$value) ? (t.token.$value as string[]).join(', ') : String(t.token.$value)}
                disabled={!canEdit}
                onCommit={(text) => setValue(t.path, text.split(',').map((s) => s.trim()).filter(Boolean))}
              />
            </label>
          ))}
          <p className="text-[11px] text-muted-foreground">Any Google Fonts family loads by itself.</p>
        </section>
      )}

      {type.length > 0 && (
        <section className="space-y-3">
          <div className="text-xs font-medium">Type styles</div>
          {type.map((t) => {
            const value = t.token.$value as Json
            const set = (key: string, raw: string) => onChange((j) => {
              const tok = tokenAt(j, t.path)
              if (tok && typeof tok.$value === 'object' && tok.$value !== null) (tok.$value as Json)[key] = /^-?\d+(\.\d+)?$/.test(raw) && key !== 'fontSize' ? Number(raw) : raw
            })
            return (
              <div key={t.path.join('.')} className="space-y-1.5 rounded-md border p-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-xs">.{t.path.join('-')}</span>
                </div>
                <div className="truncate" style={{ font: v[cssName(t.path)], letterSpacing: typeof value.letterSpacing === 'string' ? value.letterSpacing : undefined, fontSize: `min(${String(value.fontSize ?? '16px')}, 36px)` }}>
                  The quick brown fox
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['fontSize', 'fontWeight', 'lineHeight', 'letterSpacing'] as const).map((k) => (
                    <label key={k} className="space-y-0.5 text-[11px] text-muted-foreground">
                      <span>{k}</span>
                      <ValueInput value={value[k] === undefined ? '' : String(value[k])} disabled={!canEdit} onCommit={(raw) => set(k, raw)} />
                    </label>
                  ))}
                </div>
              </div>
            )
          })}
        </section>
      )}

      {dims.length > 0 && (
        <section className="space-y-2">
          <div className="text-xs font-medium">Spacing, radii and sizes</div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
            {dims.map((t) => (
              <label key={t.path.join('.')} className="grid grid-cols-[4.5rem_1fr] items-center gap-1.5 text-xs">
                <span className="truncate font-mono">{t.path.join('.')}</span>
                <ValueInput value={String(t.token.$value)} disabled={!canEdit} onCommit={(raw) => setValue(t.path, raw)} />
              </label>
            ))}
          </div>
        </section>
      )}

      {shadows.length > 0 && (
        <section className="space-y-2">
          <div className="text-xs font-medium">Shadows</div>
          <div className="flex flex-wrap gap-3">
            {shadows.map((t) => (
              <div key={t.path.join('.')} className="space-y-1 text-center">
                <div className="size-14 rounded-lg bg-background" style={{ boxShadow: v[cssName(t.path)] }} />
                <div className="font-mono text-[11px]">{t.path.join('.')}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      <Button size="sm" variant="outline" className="w-full" onClick={() => { setEditing(JSON.stringify(json, null, 2)); setError('') }}>
        <Braces /> {canEdit ? 'Edit tokens.json' : 'View tokens.json'}
      </Button>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>tokens.json</DialogTitle>
            <DialogDescription>W3C design tokens. A token’s dark value goes in $extensions.modes.dark.</DialogDescription>
          </DialogHeader>
          <Textarea value={editing ?? ''} readOnly={!canEdit} onChange={(e) => setEditing(e.target.value)} className="h-[55vh] font-mono text-xs" />
          {error && <p className="text-xs text-destructive">{error}</p>}
          {canEdit && (
            <DialogFooter>
              <Button
                onClick={() => {
                  try {
                    onReplace(JSON.parse(editing ?? '{}') as Json)
                    setEditing(null)
                  } catch (err) {
                    setError(`Not valid JSON: ${(err as Error).message}`)
                  }
                }}
              >
                Save
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
