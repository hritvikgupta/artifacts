/**
 * The whiteboard's own controls, in the app's look (Excalidraw's are hidden): a bar over the board
 * with the tools, undo and redo, zoom and download, and a bar under what is picked to colour it, size
 * its words, line it, layer it, group it, lock it or delete it.
 */
import { type ReactNode, useEffect, useState } from 'react'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import type { AppState, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import {
  ArrowLeftToLine, ArrowRightToLine, BringToFront, Circle, Copy, Diamond, Download, Eraser, Frame, Group, Hand, ImagePlus, Lock, LockOpen,
  Maximize, Minus, MousePointer2, MoveUpRight, Pencil, Redo2, SendToBack, Square, StickyNote, Trash2, Type, Undo2, Ungroup, ZoomIn, ZoomOut,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { download, FILLS, INKS, restyle, setTextSize, shortcut, SIZES, WIDTHS } from './commands'

type ToolType = 'selection' | 'hand' | 'rectangle' | 'ellipse' | 'diamond' | 'arrow' | 'line' | 'freedraw' | 'text' | 'frame' | 'image' | 'eraser'
const TOOLS: Array<Array<{ type: ToolType; label: string; key: string; Icon: typeof Square }>> = [
  [
    { type: 'selection', label: 'Select', key: 'V', Icon: MousePointer2 },
    { type: 'hand', label: 'Move around', key: 'H', Icon: Hand },
  ],
  [
    { type: 'rectangle', label: 'Box', key: 'R', Icon: Square },
    { type: 'ellipse', label: 'Ellipse', key: 'O', Icon: Circle },
    { type: 'diamond', label: 'Diamond', key: 'D', Icon: Diamond },
    { type: 'arrow', label: 'Arrow', key: 'A', Icon: MoveUpRight },
    { type: 'line', label: 'Line', key: 'L', Icon: Minus },
    { type: 'freedraw', label: 'Pen', key: 'P', Icon: Pencil },
    { type: 'text', label: 'Text', key: 'T', Icon: Type },
  ],
  [
    { type: 'frame', label: 'Section', key: 'F', Icon: Frame },
    { type: 'image', label: 'Picture', key: '9', Icon: ImagePlus },
    { type: 'eraser', label: 'Eraser', key: 'E', Icon: Eraser },
  ],
]

export type BoardView = { tool: string; zoom: number; picked: ExcalidrawElement[]; busy: boolean; empty: boolean }

/** What the bars show, read from the canvas as it changes (only when something they show changed). */
export function useBoardView(excalidraw: ExcalidrawImperativeAPI | null): BoardView {
  const [view, setView] = useState<BoardView>({ tool: 'selection', zoom: 1, picked: [], busy: false, empty: true })
  useEffect(() => {
    if (!excalidraw) return
    let frameId = 0
    let last = ''
    const look = () => {
      cancelAnimationFrame(frameId)
      frameId = requestAnimationFrame(() => {
        const st = excalidraw.getAppState()
        const els = excalidraw.getSceneElements()
        // A label goes with its box; picking the box picks it.
        const picked = els.filter((e) => st.selectedElementIds[e.id] && !(e.type === 'text' && e.containerId && st.selectedElementIds[e.containerId]))
        const busy = !!st.editingTextElement || !!st.newElement || !!st.selectedElementsAreBeingDragged || !!st.resizingElement
        const sig = [st.activeTool.type, st.zoom.value, busy, els.length === 0, picked.map((e) => `${e.id}:${e.version}`).join(',')].join('|')
        if (sig === last) return
        last = sig
        setView({ tool: st.activeTool.type, zoom: st.zoom.value, picked, busy, empty: els.length === 0 })
      })
    }
    const offs = [excalidraw.onChange(look), excalidraw.onScrollChange(look)]
    look()
    return () => {
      cancelAnimationFrame(frameId)
      for (const off of offs) off()
    }
  }, [excalidraw])
  return view
}

const IconButton = ({ label, onClick, active, disabled, children, className }: { label: string; onClick?: () => void; active?: boolean; disabled?: boolean; children: ReactNode; className?: string }) => (
  <Button
    type="button"
    size="icon-sm"
    variant="ghost"
    aria-label={label}
    title={label}
    aria-pressed={active}
    disabled={disabled}
    onClick={onClick}
    className={cn('text-muted-foreground hover:text-foreground', active && 'bg-muted text-foreground', className)}
  >
    {children}
  </Button>
)

const Divider = () => <span className="mx-1 h-5 w-px shrink-0 bg-border" />

/** Zoom out, the zoom (click: fit the board), zoom in. */
function ZoomControls({ host, zoom, onFit }: { host: () => HTMLElement | null; zoom: number; onFit: () => void }) {
  return (
    <div className="flex shrink-0 items-center">
      <IconButton label="Zoom out" onClick={() => shortcut.zoomOut(host())}>
        <ZoomOut />
      </IconButton>
      <button type="button" onClick={onFit} title="Fit the board" className="w-12 rounded-md py-1 text-center text-[13px] text-muted-foreground tabular-nums hover:bg-muted hover:text-foreground">
        {Math.round(zoom * 100)}%
      </button>
      <IconButton label="Zoom in" onClick={() => shortcut.zoomIn(host())}>
        <ZoomIn />
      </IconButton>
      <IconButton label="Fit the board" onClick={onFit}>
        <Maximize />
      </IconButton>
    </div>
  )
}

function DownloadMenu({ excalidraw, title, picked }: { excalidraw: ExcalidrawImperativeAPI; title: string; picked: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" size="icon-sm" variant="ghost" aria-label="Download" title="Download" className="text-muted-foreground hover:text-foreground" />}>
        <Download />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuItem onClick={() => void download(excalidraw, title, 'png', false)}>Download as PNG</DropdownMenuItem>
        <DropdownMenuItem onClick={() => void download(excalidraw, title, 'svg', false)}>Download as SVG</DropdownMenuItem>
        {picked && <DropdownMenuItem onClick={() => void download(excalidraw, title, 'png', true)}>Download what is picked (PNG)</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The bar over the board: tools (for editors), undo and redo, zoom, download. */
export function BoardBar({ excalidraw, host, view, canEdit, title, note, onNote, onFit }: { excalidraw: ExcalidrawImperativeAPI | null; host: () => HTMLElement | null; view: BoardView; canEdit: boolean; title: string; note?: string; onNote: () => void; onFit: () => void }) {
  return (
    <div className="flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-b bg-background px-3" data-board-bar>
      {canEdit ? (
        <div className="flex shrink-0 items-center" role="toolbar" aria-label="Tools">
          {TOOLS.map((group, i) => (
            <div key={i} className="flex items-center">
              {i > 0 && <Divider />}
              {group.map((t) => (
                <IconButton key={t.type} label={`${t.label} (${t.key})`} active={view.tool === t.type} onClick={() => excalidraw?.setActiveTool({ type: t.type })}>
                  <t.Icon />
                </IconButton>
              ))}
              {i === 1 && (
                <Button type="button" size="sm" variant="ghost" onClick={onNote} data-add-note title="Add a sticky note" className="ml-1 gap-1.5 bg-[#fff3bf] text-stone-800 hover:bg-[#ffec99]">
                  <StickyNote /> Note
                </Button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="min-w-0 truncate text-[13px] text-muted-foreground">{note}</p>
      )}
      <div className="ml-auto flex shrink-0 items-center gap-0.5">
        {canEdit && (
          <>
            <IconButton label="Undo" onClick={() => shortcut.undo(host())}>
              <Undo2 />
            </IconButton>
            <IconButton label="Redo" onClick={() => shortcut.redo(host())}>
              <Redo2 />
            </IconButton>
            <Divider />
          </>
        )}
        <ZoomControls host={host} zoom={view.zoom} onFit={onFit} />
        {excalidraw && (
          <>
            <Divider />
            <DownloadMenu excalidraw={excalidraw} title={title} picked={view.picked.length > 0} />
          </>
        )}
      </div>
    </div>
  )
}

const same = <T,>(values: T[]) => (values.length && values.every((v) => v === values[0]) ? values[0] : undefined)

function Swatches({ label, value, options, onPick }: { label: string; value: string | undefined; options: Array<[string, string]>; onPick: (hex: string) => void }) {
  return (
    <Popover>
      <PopoverTrigger render={<Button type="button" size="sm" variant="ghost" title={label} className="gap-1.5 px-2 text-[13px] text-muted-foreground hover:text-foreground" />}>
        <span className={cn('size-4 rounded-full border border-black/15', value === 'transparent' && 'bg-[linear-gradient(135deg,transparent_45%,#e03131_45%,#e03131_55%,transparent_55%)]')} style={value && value !== 'transparent' ? { background: value } : undefined} />
        {label}
      </PopoverTrigger>
      <PopoverContent side="top" className="w-auto p-2">
        <div className="grid grid-cols-6 gap-1.5">
          {options.map(([name, hex]) => (
            <button
              key={hex}
              type="button"
              title={name}
              aria-label={name}
              onClick={() => onPick(hex)}
              className={cn('size-7 rounded-md border border-black/15 transition-transform hover:scale-110', value === hex && 'ring-2 ring-primary ring-offset-1', hex === 'transparent' && 'bg-[linear-gradient(135deg,transparent_45%,#e03131_45%,#e03131_55%,transparent_55%)]')}
              style={hex !== 'transparent' ? { background: hex } : undefined}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

function Segmented<T extends string | number>({ label, value, options, onPick }: { label: string; value: T | undefined; options: Array<[string, T]>; onPick: (v: T) => void }) {
  return (
    <div className="flex shrink-0 rounded-md bg-muted p-0.5" role="radiogroup" aria-label={label} title={label}>
      {options.map(([name, v]) => (
        <button
          key={String(v)}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onPick(v)}
          className={cn('rounded px-2 py-0.5 text-[12px] font-medium transition-colors', value === v ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}
        >
          {name}
        </button>
      ))}
    </div>
  )
}

const SHAPES = new Set(['rectangle', 'ellipse', 'diamond'])

/** The bar under what is picked: its colours, words, lines and order, and the actions on it. */
export function StyleBar({ excalidraw, host, picked }: { excalidraw: ExcalidrawImperativeAPI; host: () => HTMLElement | null; picked: ExcalidrawElement[] }) {
  const ids = new Set(picked.map((e) => e.id))
  const all = new Map(excalidraw.getSceneElements().map((e) => [e.id, e]))
  const shapes = picked.filter((e) => SHAPES.has(e.type))
  const lined = picked.filter((e) => SHAPES.has(e.type) || e.type === 'arrow' || e.type === 'line' || e.type === 'freedraw')
  const inked = picked.filter((e) => e.type !== 'image' && e.type !== 'frame')
  const arrows = picked.filter((e) => e.type === 'arrow')
  const texts: ExcalidrawElement[] = picked.flatMap((e) => (e.type === 'text' ? [e] : (e.boundElements ?? []).filter((b) => b.type === 'text').flatMap((b) => { const t = all.get(b.id); return t ? [t as ExcalidrawElement] : [] })))
  const sized = picked.filter((e) => e.type === 'text' || e.boundElements?.some((b) => b.type === 'text'))
  const onlyShapes = inked.length > 0 && inked.every((e) => SHAPES.has(e.type))
  const locked = picked.every((e) => e.locked)
  const grouped = picked.some((e) => e.groupIds.length > 0)
  const set = (change: (el: ExcalidrawElement) => Partial<ExcalidrawElement> | null, current?: Partial<AppState>) => restyle(excalidraw, ids, change, current)
  const fontSize = same(texts.map((t) => (t.type === 'text' ? t.fontSize : 0)))

  return (
    <div className="pointer-events-auto flex max-w-[calc(100%-24px)] items-center gap-1 overflow-x-auto rounded-xl border bg-background/95 px-2 py-1.5 shadow-lg backdrop-blur" data-style-bar>
      {shapes.length > 0 && (
        <Swatches label="Fill" value={same(shapes.map((e) => e.backgroundColor))} options={FILLS} onPick={(hex) => set((e) => (SHAPES.has(e.type) ? { backgroundColor: hex, fillStyle: 'solid' } : null), { currentItemBackgroundColor: hex })} />
      )}
      {inked.length > 0 && (
        <Swatches
          label={onlyShapes ? 'Border' : 'Colour'}
          value={same(inked.map((e) => e.strokeColor))}
          options={onlyShapes ? [['None', 'transparent'], ...INKS] : INKS}
          onPick={(hex) => set((e) => (e.type === 'image' || e.type === 'frame' ? null : { strokeColor: hex }), { currentItemStrokeColor: hex })}
        />
      )}
      {sized.length > 0 && <Segmented label="Text size" value={fontSize} options={SIZES} onPick={(size) => setTextSize(excalidraw, ids, size)} />}
      {lined.length > 0 && (
        <Segmented
          label="Line"
          value={same(lined.map((e) => e.strokeStyle))}
          options={[['—', 'solid'], ['- -', 'dashed'], ['···', 'dotted']]}
          onPick={(style) => set((e) => (SHAPES.has(e.type) || e.type === 'arrow' || e.type === 'line' ? { strokeStyle: style } : null), { currentItemStrokeStyle: style })}
        />
      )}
      {lined.length > 0 && (
        <Segmented label="Thickness" value={same(lined.map((e) => e.strokeWidth))} options={WIDTHS.map(([n, w]) => [n[0], w] as [string, number])} onPick={(w) => set(() => ({ strokeWidth: w }), { currentItemStrokeWidth: w })} />
      )}
      {arrows.length > 0 && (
        <>
          <IconButton label="Arrowhead at the start" active={arrows.every((a) => a.type === 'arrow' && !!a.startArrowhead)} onClick={() => set((e) => (e.type === 'arrow' ? { startArrowhead: arrows.every((a) => a.type === 'arrow' && !!a.startArrowhead) ? null : 'arrow' } : null))}>
            <ArrowLeftToLine />
          </IconButton>
          <IconButton label="Arrowhead at the end" active={arrows.every((a) => a.type === 'arrow' && !!a.endArrowhead)} onClick={() => set((e) => (e.type === 'arrow' ? { endArrowhead: arrows.every((a) => a.type === 'arrow' && !!a.endArrowhead) ? null : 'arrow' } : null))}>
            <ArrowRightToLine />
          </IconButton>
        </>
      )}
      {(shapes.length > 0 || inked.length > 0 || sized.length > 0) && <Divider />}
      <IconButton label="Bring to front" onClick={() => shortcut.front(host())}>
        <BringToFront />
      </IconButton>
      <IconButton label="Send to back" onClick={() => shortcut.back(host())}>
        <SendToBack />
      </IconButton>
      <IconButton label="Duplicate" onClick={() => shortcut.duplicate(host())}>
        <Copy />
      </IconButton>
      {picked.length > 1 && !grouped && (
        <IconButton label="Group" onClick={() => shortcut.group(host())}>
          <Group />
        </IconButton>
      )}
      {grouped && (
        <IconButton label="Ungroup" onClick={() => shortcut.ungroup(host())}>
          <Ungroup />
        </IconButton>
      )}
      <IconButton label={locked ? 'Unlock' : 'Lock'} active={locked} onClick={() => shortcut.lock(host())}>
        {locked ? <Lock /> : <LockOpen />}
      </IconButton>
      <IconButton label="Delete" onClick={() => shortcut.remove(host())} className="hover:text-destructive">
        <Trash2 />
      </IconButton>
    </div>
  )
}
