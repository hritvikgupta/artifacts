/**
 * Values from earlier blocks, as people pick and see them in the workflow panel. A workflow stores a
 * value as a tag (<addlead.score>), which the server, the MCP tools and agents read and write as they
 * always did. People never type or read one: a field that takes values lists the blocks that run
 * before this one by name, with their fields (and the workflow's variables), and shows a picked value
 * as a chip, "Add lead › score". What is saved is the same text as before.
 */
import { createContext, forwardRef, type ReactElement, type ReactNode, useContext, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { autoUpdate, computePosition, flip, offset, shift, size } from '@floating-ui/react'
import { Extension } from '@tiptap/core'
import Mention from '@tiptap/extension-mention'
import { Placeholder } from '@tiptap/extensions'
import { type Editor, EditorContent, type JSONContent, ReactRenderer, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { PluginKey } from '@tiptap/pm/state'
import { exitSuggestion, type SuggestionKeyDownProps, type SuggestionProps } from '@tiptap/suggestion'
import { Braces, ChevronDown } from 'lucide-react'
import { fieldsOf, getBlock, outputPaths, refName, valuesOf, type WorkflowVariable } from '@shared/workflow-blocks/index.ts'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { WorkflowBlockView as Block, WorkflowView as WorkflowData } from '@/lib/api'
import { cn } from '@/lib/utils'
import { BlockGlyph } from './icons'
import { TAG } from './rules'

const TAGS = new RegExp(TAG, 'g')
const PARTS = /^<([a-zA-Z0-9_][a-zA-Z0-9_ -]*)((?:\.[a-zA-Z0-9_-]+|\[\d+\])*)>$/

/** A value people can pick: its tag (what is saved), the field's name, its chip's words, its type. */
export type ValueOption = { tag: string; field: string; label: string; type: string; description?: string }
/** The values of one earlier block (or the workflow's variables), under its name and icon. */
export type ValueGroup = { key: string; name: string; type: string; app?: string; color: string; options: ValueOption[] }
/** How a saved tag shows: its words, its block's colour, and whether this block can read it (else red, with why). */
export type Chip = { label: string; color: string; broken: boolean; note?: string }
export type ValueScope = {
  groups: ValueGroup[]
  resolve: (tag: string) => Chip | null
  option: (tag: string) => ValueOption | undefined
  editable: boolean
  /** Changes when what the chips show changes (a name, a connection, a variable), and after each fetch of the workflow. */
  key: string
}

const VARIABLE_COLOR = getBlock('variables')?.bgColor ?? '#64748b'
const colorOf = (b: Block) => getBlock(b.type)?.bgColor ?? '#64748b'
/** A type in words, for the value list. */
const TYPE_WORD: Record<string, string> = { string: 'text', plain: 'text', number: 'number', boolean: 'yes / no', json: 'object', object: 'object', array: 'list', 'file[]': 'files', any: 'any' }
export const typeWord = (t: string) => TYPE_WORD[t] ?? t

/** The fields a block gives later blocks, as values to pick. */
function optionsOf(b: Block): ValueOption[] {
  // Each output, and a group's own fields under it, any depth ("Add lead › address › city").
  const out: ValueOption[] = outputPaths(b.outputs)
    .filter(({ output }) => !output.hiddenFromDisplay)
    .map(({ path, output }) => ({ tag: `<${b.reference}.${path}>`, field: path.split('.').join(' › '), label: [b.name, ...path.split('.')].join(' › '), type: output.type, description: output.description }))
  // A Webhook Trigger takes any body: its fields are the ones its Input Format names, and the whole body.
  if (b.type === 'generic_webhook') {
    for (const f of fieldsOf(valuesOf(b).inputFormat)) if (f.name) out.push({ tag: `<${b.reference}.${f.name}>`, field: f.name, label: `${b.name} › ${f.name}`, type: f.type })
    out.push({ tag: `<${b.reference}>`, field: 'Everything it received', label: b.name, type: 'json' })
  }
  return out
}

/**
 * What a block can read: the blocks connected before it, nearest first (as Sim's tag list orders
 * them), and the workflow's variables. `at` null is the canvas, where every block's chips show and
 * none is red.
 */
export function valueScope(d: Pick<WorkflowData, 'blocks' | 'edges' | 'variables'>, at: string | null, editable: boolean, revision = 0): ValueScope {
  const blocks = Object.values(d.blocks)
  const byRef = new Map(blocks.map((b) => [b.reference, b]))
  const before: string[] = []
  if (at) {
    const seen = new Set([at])
    let frontier = [at]
    while (frontier.length) {
      const next: string[] = []
      for (const id of frontier)
        for (const e of d.edges)
          if (e.target === id && !seen.has(e.source)) {
            seen.add(e.source)
            before.push(e.source)
            next.push(e.source)
          }
      frontier = next
    }
  }
  const upstream = new Set(before)
  const variables: WorkflowVariable[] = Object.values(d.variables ?? {})
  const groups: ValueGroup[] = []
  for (const id of before) {
    const b = d.blocks[id]
    if (!b || b.type === 'note') continue
    const options = optionsOf(b)
    if (options.length) groups.push({ key: b.id, name: b.name, type: b.type, app: b.type === 'app' ? String(valuesOf(b).app ?? '') : undefined, color: colorOf(b), options })
  }
  if (variables.length)
    groups.push({ key: 'variables', name: 'Workflow variables', type: 'variables', color: VARIABLE_COLOR, options: variables.map((v) => ({ tag: `<variable.${refName(v.name)}>`, field: v.name, label: `Variables › ${v.name}`, type: v.type === 'plain' ? 'string' : v.type })) })
  const byKey = new Map<string, ValueOption>()
  for (const g of groups) for (const o of g.options) byKey.set(keyOf(o.tag) ?? o.tag, o)
  const resolve = (tag: string): Chip | null => {
    const m = PARTS.exec(tag)
    if (!m) return null
    const name = refName(m[1])
    const path = m[2].replace(/^\./, '')
    if (name === 'variable') {
      const [first = '', ...rest] = path.split('.')
      const v = variables.find((x) => refName(x.name) === refName(first) || x.id === first)
      return { label: ['Variables', v?.name ?? first, ...rest].join(' › '), color: VARIABLE_COLOR, broken: !v, note: v ? undefined : `This workflow has no variable "${first}". Add it in the Variables tab.` }
    }
    const b = byRef.get(name)
    if (!b) return null
    const broken = at !== null && !upstream.has(b.id)
    return { label: [b.name, ...path.split('.').filter(Boolean)].join(' › '), color: colorOf(b), broken, note: broken ? `${b.name} does not run before this block. Connect it to use this value.` : undefined }
  }
  return {
    groups,
    resolve,
    option: (tag) => byKey.get(keyOf(tag) ?? tag),
    editable,
    // With the fetch's revision: a field shows the saved text again after each fetch (a save the server refused goes back).
    key: JSON.stringify([at, revision, blocks.map((b) => [b.id, b.name, b.reference]), d.edges.map((e) => [e.source, e.target]), variables.map((v) => v.name)]),
  }
}
/** A tag's name and path as the server compares them (case and spaces aside). */
function keyOf(tag: string) {
  const m = PARTS.exec(tag)
  return m ? `${refName(m[1])}${m[2]}` : undefined
}

export const ValueScopeContext = createContext<ValueScope>({ groups: [], resolve: () => null, option: () => undefined, editable: false, key: '' })

/** Text with its tags in words ("Add lead › score is at least 4"), for the canvas cards. */
export function inWords(text: string, scope: ValueScope): string {
  return text.replace(TAGS, (t) => scope.resolve(t)?.label ?? t)
}

/** A block's icon on its colour (an app's logo for an App block), small, as the list of values shows it. */
export function BlockTile({ type, app, color }: { type: string; app?: string; color: string }) {
  return <BlockGlyph icon={getBlock(type)?.icon ?? 'VariableIcon'} color={color} app={type === 'app' && app ? app : undefined} size="sm" />
}

// ---- the editor: text with values as chips ----

/** Text as the editor holds it: a paragraph a line, each tag the server knows a chip. */
function toDoc(text: string, scope: ValueScope): JSONContent {
  return {
    type: 'doc',
    content: text.split('\n').map((line) => {
      const content: JSONContent[] = []
      let last = 0
      for (const m of line.matchAll(TAGS)) {
        const chip = scope.resolve(m[0])
        if (!chip) continue
        if (m.index > last) content.push({ type: 'text', text: line.slice(last, m.index) })
        content.push({ type: 'value', attrs: { id: m[0], ...chip } })
        last = m.index + m[0].length
      }
      if (last < line.length) content.push({ type: 'text', text: line.slice(last) })
      return content.length ? { type: 'paragraph', content } : { type: 'paragraph' }
    }),
  }
}
const textOf = (editor: Editor) => editor.getText({ blockSeparator: '\n' })

/** A value chip, a node of its own: its tag is what the text saves. */
const ValueNode = Mention.extend({
  name: 'value',
  addAttributes() {
    return { ...this.parent?.(), color: { default: null, rendered: false }, broken: { default: false, rendered: false }, note: { default: null, rendered: false } }
  },
})

type ListItem = { group: ValueGroup; option: ValueOption }
/** The values whose block, field or tag has what was typed after "<". */
function matching(scope: ValueScope, query: string): ListItem[] {
  const q = query.toLowerCase().replace(/\s+/g, '')
  const out: ListItem[] = []
  for (const group of scope.groups)
    for (const option of group.options)
      if (!q || `${refName(group.name)}.${option.field}`.toLowerCase().includes(q) || option.tag.toLowerCase().includes(q)) out.push({ group, option })
  return out
}

type ListHandle = { onKeyDown: (event: KeyboardEvent) => boolean }
/** The list under "<": arrow keys move, Enter or Tab picks, Escape closes. */
const ValueList = forwardRef<ListHandle, { items: ListItem[]; command: (attrs: Record<string, unknown>) => void; empty: string }>(function ValueList({ items, command, empty }, ref) {
  const [index, setIndex] = useState(0)
  useEffect(() => setIndex(0), [items])
  const pick = (i: number) => {
    const it = items[i]
    if (it) command({ id: it.option.tag, label: it.option.label, color: it.group.color, broken: false })
  }
  useImperativeHandle(ref, () => ({
    onKeyDown: (event) => {
      if (!items.length) return false
      if (event.key === 'ArrowDown') return setIndex((i) => (i + 1) % items.length), true
      if (event.key === 'ArrowUp') return setIndex((i) => (i - 1 + items.length) % items.length), true
      if (event.key === 'Enter' || event.key === 'Tab') return pick(index), true
      return false
    },
  }))
  if (!items.length) return <div className="w-72 rounded-lg border bg-popover px-3 py-2 text-[13px] text-muted-foreground shadow-md">{empty}</div>
  return (
    // A press anywhere in the list (a group's name, its scrollbar) leaves the field focused, as a row does.
    <div role="listbox" onMouseDown={(e) => e.preventDefault()} className="w-72 overflow-y-auto rounded-lg border bg-popover p-1 shadow-md">
      {items.map((it, i) => (
        <div key={it.option.tag}>
          {(i === 0 || items[i - 1].group.key !== it.group.key) && (
            <div className="flex items-center gap-1.5 px-2 pt-1.5 pb-1 text-xs font-medium text-muted-foreground"><BlockTile type={it.group.type} app={it.group.app} color={it.group.color} />{it.group.name}</div>
          )}
          <button type="button" role="option" aria-selected={i === index} onMouseEnter={() => setIndex(i)} onMouseDown={(e) => { e.preventDefault(); pick(i) }} className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[13px]', i === index && 'bg-accent')}>
            <span className="min-w-0 flex-1 truncate">{it.option.field}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{typeWord(it.option.type)}</span>
          </button>
        </div>
      ))}
    </div>
  )
})

/** The values this block can read, in a searchable list by block, to pick one. */
export function ValueMenu({ trigger, onPick, align = 'end' }: { trigger: ReactElement; onPick: (o: ValueOption, g: ValueGroup) => void; align?: 'start' | 'end' }) {
  const scope = useContext(ValueScopeContext)
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger} />
      <PopoverContent className="w-72 p-0" align={align}>
        <Command>
          <CommandInput placeholder="Search values…" />
          <CommandList className="max-h-80">
            <CommandEmpty>{scope.groups.length ? 'Nothing by that name.' : 'Connect a block to this one to use what it gives.'}</CommandEmpty>
            {scope.groups.map((g) => (
              <CommandGroup key={g.key} heading={<span className="flex items-center gap-1.5"><BlockTile type={g.type} app={g.app} color={g.color} />{g.name}</span>}>
                {g.options.map((o) => (
                  <CommandItem key={o.tag} value={o.tag} keywords={[g.name, o.field]} onSelect={() => { onPick(o, g); setOpen(false) }}>
                    <span className="min-w-0 flex-1 truncate">{o.field}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{typeWord(o.type)}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/**
 * Text that can hold values from earlier blocks: typed as text, values picked from the { } button or
 * by typing "<", each shown as a chip. Saved when people leave it (or press Enter in a one-line one)
 * and when they pick a value; what is saved is the text with each value as its tag.
 */
export function ValueText({ value, onSave, placeholder, multiline, mono, label }: { value: string; onSave: (v: string) => void; placeholder?: string; multiline?: boolean; mono?: boolean; label?: string }) {
  const scope = useContext(ValueScopeContext)
  // The editor is built once; these stay current for its callbacks.
  const latest = useRef({ scope, onSave, value })
  latest.current = { scope, onSave, value }
  const listOpen = useRef(false)
  // The value list typing "<" opens, by its own key: leaving the field closes it (exitSuggestion).
  const [listKey] = useState(() => new PluginKey('value-list'))
  // Where a value picked from the button goes: the caret when the field was last in use, else the end.
  const caret = useRef<number | null>(null)
  const commit = (editor: Editor) => {
    const t = textOf(editor)
    if (t !== latest.current.value) {
      latest.current.value = t
      latest.current.onSave(t)
    }
  }
  const editor = useEditor({
    immediatelyRender: true,
    content: toDoc(value, scope),
    editable: scope.editable,
    editorProps: { attributes: { class: cn('wf-value-text outline-none', multiline ? 'min-h-[60px]' : 'min-h-[22px]'), 'aria-label': label ?? placeholder ?? 'Value' } },
    onSelectionUpdate: ({ editor }) => {
      caret.current = editor.state.selection.from
    },
    onBlur: ({ editor }) => {
      // Picking from the list keeps the field focused (its rows take no focus), so a blur with the list open is the
      // person leaving the field: the list closes and what they typed is saved, a tag typed by hand included.
      if (listOpen.current) exitSuggestion(editor.view, listKey)
      commit(editor)
      // Tags typed or pasted as text become chips.
      editor.commands.setContent(toDoc(textOf(editor), latest.current.scope), { emitUpdate: false })
    },
    extensions: [
      StarterKit.configure({ heading: false, blockquote: false, codeBlock: false, horizontalRule: false, bulletList: false, orderedList: false, listItem: false, listKeymap: false, bold: false, italic: false, strike: false, code: false, underline: false, link: false, trailingNode: false, dropcursor: false, gapcursor: false, hardBreak: multiline ? {} : false }),
      Placeholder.configure({ placeholder: placeholder ?? '' }),
      ValueNode.configure({
        renderText: ({ node }) => String(node.attrs.id),
        renderHTML: ({ options, node }) => [
          'span',
          { ...options.HTMLAttributes, class: cn('wf-value', node.attrs.broken && 'wf-value-broken'), title: node.attrs.note ?? node.attrs.label, contenteditable: 'false' },
          ['span', { class: 'wf-value-dot', style: `background:${node.attrs.color ?? '#94a3b8'}` }],
          ['span', {}, String(node.attrs.label ?? node.attrs.id)],
        ],
        suggestion: {
          pluginKey: listKey,
          char: '<',
          allowedPrefixes: null,
          items: ({ query }) => matching(latest.current.scope, query).slice(0, 60),
          command: ({ editor, range, props }) => {
            editor.chain().focus().insertContentAt(range, [{ type: 'value', attrs: props }]).run()
          },
          render: () => {
            let renderer: ReactRenderer<ListHandle> | null = null
            let current: SuggestionProps<ListItem> | null = null
            let stopPlacing: (() => void) | null = null
            const anchor = { getBoundingClientRect: () => current?.clientRect?.() ?? new DOMRect() }
            const place = () => {
              const el = renderer?.element as HTMLElement | undefined
              if (!el || !current?.clientRect?.()) return
              void computePosition(anchor, el, {
                placement: 'bottom-start',
                strategy: 'fixed',
                middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 }), size({ padding: 8, apply: ({ availableHeight }) => { Object.assign(el.style, { maxHeight: `${Math.max(140, Math.min(320, availableHeight))}px`, display: 'flex' }) } })],
              }).then(({ x, y }) => Object.assign(el.style, { left: `${x}px`, top: `${y}px` }))
            }
            const close = () => {
              listOpen.current = false
              stopPlacing?.()
              stopPlacing = null
              renderer?.destroy()
              renderer?.element.remove()
              renderer = null
            }
            const props = (p: SuggestionProps<ListItem>) => ({ items: p.items, command: p.command, empty: latest.current.scope.groups.length ? 'No value by that name.' : 'Connect a block to this one to use what it gives.' })
            return {
              onStart: (p: SuggestionProps<ListItem>) => {
                listOpen.current = true
                current = p
                renderer = new ReactRenderer(ValueList, { props: props(p), editor: p.editor })
                const el = renderer.element as HTMLElement
                Object.assign(el.style, { position: 'fixed', zIndex: '60' })
                document.body.appendChild(el)
                stopPlacing = autoUpdate(anchor, el, place, { elementResize: true })
              },
              onUpdate: (p: SuggestionProps<ListItem>) => {
                current = p
                renderer?.updateProps(props(p))
                place()
              },
              onKeyDown: (p: SuggestionKeyDownProps) => {
                if (p.event.key === 'Escape') {
                  close()
                  return true
                }
                return renderer?.ref?.onKeyDown(p.event) ?? false
              },
              onExit: close,
            }
          },
        },
      }),
      // A one-line field: Enter leaves it (and saves), as in the panel's other one-line fields.
      Extension.create({
        name: 'enterLeaves',
        priority: 1000,
        addKeyboardShortcuts: (): Record<string, (p: { editor: Editor }) => boolean> => (multiline ? {} : { Enter: ({ editor }) => (listOpen.current ? false : (editor.commands.blur(), true)) }),
      }),
    ],
  })

  // Saved text changed elsewhere (another person, an agent), or a block was renamed or connected: shown again, unless being typed in.
  useEffect(() => {
    if (!editor || editor.isFocused) return
    editor.commands.setContent(toDoc(value, scope), { emitUpdate: false })
  }, [editor, value, scope.key]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    editor?.setEditable(scope.editable)
  }, [editor, scope.editable])

  const insert = (o: ValueOption, g: ValueGroup) => {
    if (!editor) return
    const end = editor.state.doc.content.size - 1
    const at = Math.max(1, Math.min(caret.current ?? end, end))
    // Not stuck to the word or value before it.
    const before = editor.state.doc.textBetween(Math.max(0, at - 1), at, '\n', '\u0001')
    const chip = { type: 'value', attrs: { id: o.tag, label: o.label, color: g.color, broken: false } }
    editor.chain().focus().insertContentAt(at, before && !/\s/.test(before) ? [{ type: 'text', text: ' ' }, chip] : [chip]).run()
    commit(editor)
  }

  return (
    <div className={cn('flex w-full min-w-0 items-start gap-1 rounded-lg border border-input bg-background py-[5px] pr-1 pl-2.5 text-sm transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30', multiline && 'py-2', mono && 'font-mono text-xs', !scope.editable && 'opacity-70')}>
      <EditorContent editor={editor} className="min-w-0 flex-1 cursor-text break-words" />
      {scope.editable && (
        <ValueMenu
          onPick={insert}
          trigger={
            <button type="button" title="Insert a value from an earlier block" aria-label="Insert a value from an earlier block" className="grid size-[22px] shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
              <Braces className="size-3.5" />
            </button>
          }
        />
      )}
    </div>
  )
}

/** One value picked from the list (a Condition's left side): its chip, or "Choose a value". */
export function ValuePick({ value, onChange, placeholder = 'Choose a value' }: { value: string; onChange: (tag: string) => void; placeholder?: string }) {
  const scope = useContext(ValueScopeContext)
  const chip = value ? scope.resolve(value) : null
  return (
    <ValueMenu
      align="start"
      onPick={(o) => onChange(o.tag)}
      trigger={
        <button type="button" disabled={!scope.editable} className="flex h-8 w-full min-w-0 items-center gap-2 rounded-lg border border-input bg-background px-2.5 text-left text-sm transition-colors hover:bg-muted/50 disabled:opacity-70 dark:bg-input/30">
          {value ? <ChipView chip={chip} tag={value} /> : <span className="truncate text-muted-foreground">{placeholder}</span>}
          <ChevronDown className="ml-auto size-4 shrink-0 opacity-50" />
        </button>
      }
    />
  )
}

/** A chip outside the editor: the same look. */
export function ChipView({ chip, tag }: { chip: Chip | null; tag: string }): ReactNode {
  return (
    <span className={cn('wf-value min-w-0', chip?.broken && 'wf-value-broken')} title={chip?.note ?? chip?.label ?? tag}>
      <span className="wf-value-dot" style={{ background: chip?.color ?? '#94a3b8' }} />
      <span className="truncate">{chip?.label ?? tag}</span>
    </span>
  )
}
