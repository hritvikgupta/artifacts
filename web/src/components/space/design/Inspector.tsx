import { useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Component, Copy, ExternalLink, ImageUp, Trash2, Unlink } from 'lucide-react'
import { HexColorPicker } from 'react-colorful'
import { toast } from 'sonner'
import { instanceValues, type PropDef, readComponent } from '@shared/design-compose'
import { inlineStyleValue } from '@shared/design-style'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { api } from '@/lib/api'
import { boxOf, labelOf, parse } from './lib'

type Kind = 'text' | 'color' | 'space' | 'radius' | 'shadow' | 'font'
const PANEL: Array<[string, Array<[string, Kind]>]> = [
  ['Layout', [['display', 'text'], ['flex-direction', 'text'], ['flex-wrap', 'text'], ['gap', 'space'], ['align-items', 'text'], ['justify-content', 'text'], ['grid-template-columns', 'text'], ['width', 'text'], ['max-width', 'text'], ['height', 'text'], ['min-height', 'text']]],
  ['Spacing', [['padding', 'space'], ['margin', 'space']]],
  ['Text', [['font-family', 'font'], ['font-size', 'text'], ['font-weight', 'text'], ['line-height', 'text'], ['letter-spacing', 'text'], ['text-align', 'text'], ['color', 'color']]],
  ['Fill & border', [['background', 'color'], ['border', 'text'], ['border-radius', 'radius'], ['box-shadow', 'shadow'], ['opacity', 'text']]],
]

const tokensOf = (variables: Record<string, string>, prefix: string) => Object.entries(variables).filter(([k]) => k.startsWith(`--${prefix}-`))

function ColorSwatch({ value, computed, variables, disabled, onPick }: { value: string; computed: string; variables: Record<string, string>; disabled: boolean; onPick: (v: string) => void }) {
  const colors = tokensOf(variables, 'color')
  return (
    <Popover>
      <PopoverTrigger render={<button type="button" disabled={disabled} className="size-6 shrink-0 rounded border" style={{ background: computed || value }} aria-label="Pick a color" />} />
      <PopoverContent className="w-60 space-y-2 p-2">
        {colors.length > 0 && (
          <div>
            <div className="mb-1 text-[11px] text-muted-foreground">System colors</div>
            <div className="grid grid-cols-6 gap-1">
              {colors.map(([name, hex]) => (
                <button key={name} type="button" title={name.slice(2)} onClick={() => onPick(`var(${name})`)} className={`size-7 rounded border ${value === `var(${name})` ? 'ring-2 ring-blue-500' : ''}`} style={{ background: hex }} />
              ))}
            </div>
          </div>
        )}
        <HexColorPicker color={/^#[0-9a-f]{3,8}$/i.test(value) ? value : '#000000'} onChange={onPick} style={{ width: '100%' }} />
      </PopoverContent>
    </Popover>
  )
}

function StyleField({ el, prop, kind, variables, canEdit, onStyle }: { el: Element; prop: string; kind: Kind; variables: Record<string, string>; canEdit: boolean; onStyle: (prop: string, value: string) => void }) {
  const inline = inlineStyleValue(el.getAttribute('style') ?? '', prop)
  const box = boxOf(el)
  const computed = box.ownerDocument.defaultView?.getComputedStyle(box).getPropertyValue(prop) ?? ''
  const [value, setValue] = useState(inline)
  const commit = (v: string) => v !== inline && onStyle(prop, v)
  const list = kind === 'space' || kind === 'radius' || kind === 'shadow' || kind === 'font' ? `dl-${kind}` : undefined
  return (
    <label className="grid grid-cols-[6.5rem_1fr] items-center gap-2 text-xs">
      <span className="truncate text-muted-foreground">{prop}</span>
      <div className="flex min-w-0 items-center gap-1">
        {kind === 'color' && <ColorSwatch value={value} computed={computed} variables={variables} disabled={!canEdit} onPick={(c) => { setValue(c); onStyle(prop, c) }} />}
        <Input
          value={value}
          list={list}
          placeholder={computed.length > 28 ? `${computed.slice(0, 28)}…` : computed}
          disabled={!canEdit}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => commit(value)}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="h-7 px-2 font-mono text-xs"
        />
      </div>
    </label>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid grid-cols-[6.5rem_1fr] items-center gap-2 text-xs">
      <span className="truncate text-muted-foreground">{label}</span>
      {children}
    </label>
  )
}

function TextInput({ value, disabled, list, onCommit, mono = false }: { value: string; disabled: boolean; list?: string; onCommit: (v: string) => void; mono?: boolean }) {
  const [v, setV] = useState(value)
  return (
    <Input
      value={v}
      list={list}
      disabled={disabled}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onCommit(v)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      className={`h-7 px-2 text-xs ${mono ? 'font-mono' : ''}`}
    />
  )
}

function IconPicker({ current, disabled, onPick }: { current: string; disabled: boolean; onPick: (name: string, svg: string) => void }) {
  const [q, setQ] = useState(current.replace(/-/g, ' '))
  const [results, setResults] = useState<Array<{ name: string; svg: string }>>([])
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const search = (text: string) => {
    setQ(text)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      api.get<Array<{ name: string; svg: string }>>(`/design/icons?q=${encodeURIComponent(text)}`).then(setResults, () => setResults([]))
    }, 200)
  }
  return (
    <Popover onOpenChange={(open) => open && search(q)}>
      <PopoverTrigger render={<Button size="sm" variant="outline" disabled={disabled} className="w-full justify-start font-mono text-xs" />}>{current || 'Choose icon'}</PopoverTrigger>
      <PopoverContent className="w-72 space-y-2 p-2">
        <Input autoFocus value={q} onChange={(e) => search(e.target.value)} placeholder="Search Lucide icons" className="h-7 text-xs" />
        <div className="grid max-h-64 grid-cols-6 gap-1 overflow-auto">
          {results.map((r) => (
            <button
              key={r.name}
              type="button"
              title={r.name}
              onClick={() => onPick(r.name, r.svg)}
              className={`grid size-9 place-items-center rounded border hover:bg-muted [&>svg]:size-5 ${r.name === current ? 'ring-2 ring-blue-500' : ''}`}
              dangerouslySetInnerHTML={{ __html: r.svg }}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** The selected element: its text, what kind of thing it is (image, link, icon, component), and its inline styles. */
export function Inspector({
  el, spaceId, boards, components, variables, canEdit,
  onStyle, onAttr, onText, onIcon, onDuplicate, onMove, onDelete, onMakeComponent, onDetach, onOpenComponent,
}: {
  el: HTMLElement
  spaceId: string
  boards: string[]
  components: Record<string, string>
  variables: Record<string, string>
  canEdit: boolean
  onStyle: (prop: string, value: string) => void
  onAttr: (name: string, value: string | null) => void
  onText: (text: string) => void
  onIcon: (name: string, svg: string) => void
  onDuplicate: () => void
  onMove: (dir: -1 | 1) => void
  onDelete: () => void
  onMakeComponent: (name: string) => void
  onDetach: () => void
  onOpenComponent: (name: string) => void
}) {
  const tag = el.tagName
  const isInstance = tag === 'X-COMPONENT'
  const isIcon = tag === 'X-ICON'
  const leaf = !el.children.length && !isInstance && !isIcon
  const [text, setText] = useState(el.textContent ?? '')
  const [naming, setNaming] = useState<string | null>(null)
  const upload = useRef<HTMLInputElement>(null)
  const name = el.getAttribute('name') ?? ''
  const def = useMemo(() => (isInstance && components[name] !== undefined ? readComponent(components[name], parse) : null), [isInstance, components, name])
  const values = def ? instanceValues(el, def) : {}
  const textStyles = tokensOf(variables, 'text').map(([k]) => k.slice(2))
  const currentTextStyle = [...el.classList].find((c) => textStyles.includes(c)) ?? ''
  const index = el.parentElement ? [...el.parentElement.children].indexOf(el) : 0
  const siblings = el.parentElement?.children.length ?? 1

  async function replaceImage(file: File) {
    const form = new FormData()
    form.append('file', file)
    try {
      const res = await api.post<{ url: string }>(`/spaces/${spaceId}/uploads`, form)
      onAttr('src', res.url)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  const propField = (key: string, p: PropDef) => {
    const v = values[key]
    const str = v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v)
    if (p.type === 'boolean') {
      return <input type="checkbox" checked={v === true || v === 'true'} disabled={!canEdit} onChange={(e) => onAttr(key, String(e.target.checked))} />
    }
    if (p.type === 'list') {
      return <ListField value={str} disabled={!canEdit} onCommit={(t) => onAttr(key, t)} />
    }
    if (p.type === 'color') {
      return (
        <div className="flex min-w-0 items-center gap-1">
          <ColorSwatch value={str} computed="" variables={variables} disabled={!canEdit} onPick={(c) => onAttr(key, c)} />
          <TextInput value={str} disabled={!canEdit} onCommit={(t) => onAttr(key, t)} mono />
        </div>
      )
    }
    return <TextInput value={str} disabled={!canEdit} list={p.type === 'link' ? 'dl-boards' : undefined} onCommit={(t) => onAttr(key, t)} />
  }

  return (
    <div className="space-y-4 p-3">
      <datalist id="dl-space">{tokensOf(variables, 'space').map(([k, v]) => <option key={k} value={`var(${k})`}>{v}</option>)}</datalist>
      <datalist id="dl-radius">{tokensOf(variables, 'radius').map(([k, v]) => <option key={k} value={`var(${k})`}>{v}</option>)}</datalist>
      <datalist id="dl-shadow">{tokensOf(variables, 'shadow').map(([k, v]) => <option key={k} value={`var(${k})`}>{v}</option>)}</datalist>
      <datalist id="dl-font">{tokensOf(variables, 'font').map(([k, v]) => <option key={k} value={`var(${k})`}>{v}</option>)}</datalist>
      <datalist id="dl-boards">{boards.map((b) => <option key={b} value={b} />)}</datalist>

      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-mono text-xs font-medium">{labelOf(el)}</div>
          <div className="text-[11px] text-muted-foreground">{isInstance ? 'A component instance.' : 'Edits change this element’s inline style.'}</div>
        </div>
        {canEdit && (
          <div className="flex shrink-0 gap-0.5">
            <Button size="icon-xs" variant="ghost" aria-label="Move up" disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp /></Button>
            <Button size="icon-xs" variant="ghost" aria-label="Move down" disabled={index >= siblings - 1} onClick={() => onMove(1)}><ArrowDown /></Button>
            <Button size="icon-xs" variant="ghost" aria-label="Duplicate element" onClick={onDuplicate}><Copy /></Button>
            <Button size="icon-xs" variant="ghost" aria-label="Delete element" onClick={onDelete}><Trash2 /></Button>
          </div>
        )}
      </div>

      {isInstance && (
        <section className="space-y-1.5">
          <div className="flex items-center justify-between">
            <div className="text-xs font-medium">◇ {name}</div>
            <div className="flex gap-0.5">
              <Button size="xs" variant="ghost" onClick={() => onOpenComponent(name)} disabled={!def}><ExternalLink /> Main</Button>
              {canEdit && <Button size="xs" variant="ghost" onClick={onDetach}><Unlink /> Detach</Button>}
            </div>
          </div>
          {!def && <p className="text-xs text-destructive">There is no component called “{name}”.</p>}
          {def && Object.entries(def.props).map(([key, p]) => <Field key={key} label={p.label ?? key}>{propField(key, p)}</Field>)}
          {def && !Object.keys(def.props).length && <p className="text-[11px] text-muted-foreground">This component declares no props (data-props on its root).</p>}
        </section>
      )}

      {isIcon && (
        <section className="space-y-1.5">
          <div className="text-xs font-medium">Icon</div>
          <IconPicker current={name} disabled={!canEdit} onPick={onIcon} />
          <Field label="size"><TextInput value={el.getAttribute('size') ?? '24'} disabled={!canEdit} onCommit={(v) => onAttr('size', v)} /></Field>
          <Field label="stroke-width"><TextInput value={el.getAttribute('stroke-width') ?? '2'} disabled={!canEdit} onCommit={(v) => onAttr('stroke-width', v)} /></Field>
          <Field label="label"><TextInput value={el.getAttribute('label') ?? ''} disabled={!canEdit} onCommit={(v) => onAttr('label', v || null)} /></Field>
        </section>
      )}

      {leaf && tag !== 'IMG' && (
        <section className="space-y-1">
          <div className="text-xs font-medium">Text</div>
          <Textarea value={text} disabled={!canEdit} onChange={(e) => setText(e.target.value)} onBlur={() => text !== el.textContent && onText(text)} className="min-h-14 text-xs" />
        </section>
      )}

      {tag === 'IMG' && (
        <section className="space-y-1.5">
          <div className="text-xs font-medium">Image</div>
          <Field label="src"><TextInput value={el.getAttribute('src') ?? ''} disabled={!canEdit} onCommit={(v) => onAttr('src', v)} mono /></Field>
          <Field label="alt"><TextInput value={el.getAttribute('alt') ?? ''} disabled={!canEdit} onCommit={(v) => onAttr('alt', v)} /></Field>
          {canEdit && (
            <>
              <input ref={upload} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && void replaceImage(e.target.files[0])} />
              <Button size="sm" variant="outline" className="w-full" onClick={() => upload.current?.click()}><ImageUp /> Replace image</Button>
            </>
          )}
        </section>
      )}

      {tag === 'A' && (
        <section className="space-y-1.5">
          <div className="text-xs font-medium">Link</div>
          <Field label="goes to"><TextInput value={el.getAttribute('href') ?? ''} disabled={!canEdit} list="dl-boards" onCommit={(v) => onAttr('href', v)} /></Field>
        </section>
      )}

      {!isIcon && (
        <section className="space-y-1.5">
          <div className="text-xs font-medium">Type style</div>
          <Select
            value={currentTextStyle || 'none'}
            disabled={!canEdit}
            onValueChange={(v) => onAttr('class', [...[...el.classList].filter((c) => !textStyles.includes(c)), v === 'none' ? '' : String(v)].filter(Boolean).join(' ') || null)}
          >
            <SelectTrigger size="sm" className="h-7 w-full text-xs"><SelectValue>{(v: string) => (v === 'none' ? 'None' : v)}</SelectValue></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">None</SelectItem>
              {textStyles.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
          <Field label="classes"><TextInput value={el.getAttribute('class') ?? ''} disabled={!canEdit} onCommit={(v) => onAttr('class', v.trim() || null)} mono /></Field>
        </section>
      )}

      {PANEL.map(([section, fields]) => (
        <section key={section} className="space-y-1.5">
          <div className="text-xs font-medium">{section}</div>
          {fields.map(([prop, kind]) => <StyleField key={prop} el={el} prop={prop} kind={kind} variables={variables} canEdit={canEdit} onStyle={onStyle} />)}
        </section>
      ))}

      {canEdit && !isInstance && !isIcon && (
        <section className="space-y-1.5 border-t pt-3">
          {naming === null ? (
            <Button size="sm" variant="outline" className="w-full" onClick={() => setNaming('')}><Component /> Make component</Button>
          ) : (
            <form
              className="flex gap-1"
              onSubmit={(e) => {
                e.preventDefault()
                const n = naming.trim().replace(/[^A-Za-z0-9_-]+/g, '-')
                if (/^[A-Za-z][A-Za-z0-9_-]*$/.test(n)) onMakeComponent(n)
                else toast.error('Start the name with a letter; use letters, digits, - and _.')
              }}
            >
              <Input autoFocus value={naming} onChange={(e) => setNaming(e.target.value)} placeholder="Component name" className="h-8 text-xs" />
              <Button size="sm" type="submit">Create</Button>
            </form>
          )}
        </section>
      )}
    </div>
  )
}

function ListField({ value, disabled, onCommit }: { value: string; disabled: boolean; onCommit: (v: string) => void }) {
  const [v, setV] = useState(value)
  const [error, setError] = useState('')
  return (
    <div className="space-y-1">
      <Textarea
        value={v}
        disabled={disabled}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => {
          if (v === value) return
          try {
            JSON.parse(v)
            setError('')
            onCommit(v)
          } catch {
            setError('Not valid JSON')
          }
        }}
        className="min-h-20 font-mono text-[11px]"
      />
      {error && <div className="text-[11px] text-destructive">{error}</div>}
    </div>
  )
}
