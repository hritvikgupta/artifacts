import { useState } from 'react'
import { useDraggable } from '@dnd-kit/core'
import { type Board, type ComposeContext, componentName, VIEWPORT_GAP } from '@shared/design-compose'
import { composedSource } from './lib'

/**
 * One artboard on the canvas: a name strip to drag it by, its frame, and for a page each extra
 * viewport frame beside it (the same file at another width or theme).
 */
export function Artboard({ id, path, board, origin, scale, draggable, active, source, ctx, reloadKey, frameRef, onLoad, onActivate }: {
  id: string
  path: string
  board: Board
  origin: { x: number; y: number }
  scale: number
  draggable: boolean
  active: boolean
  source: string
  ctx: ComposeContext
  reloadKey: number
  frameRef: (i: number, el: HTMLIFrameElement | null) => void
  onLoad: (i: number) => void
  onActivate: () => void
}) {
  const { attributes, listeners, setNodeRef, transform } = useDraggable({ id: path, disabled: !draggable })
  const frames = [{ w: board.w, h: board.h, theme: board.theme ?? null, label: '' }, ...(board.viewports ?? []).map((v) => ({ w: v.w, h: v.h, theme: v.theme ?? board.theme ?? null, label: `${v.w}${v.theme ? ` · ${v.theme}` : ''}` }))]
  const shape = frames.map((f) => `${f.w}:${f.theme}`).join('|')
  // Frames keep the HTML they loaded with; a new reloadKey (someone else's save) or a new frame layout
  // loads the latest. Tokens, components and icons are re-applied in place by the canvas.
  const [loaded, setLoaded] = useState({ key: `${reloadKey}/${shape}`, html: frames.map((f) => composedSource(source, ctx, f.theme)) })
  if (loaded.key !== `${reloadKey}/${shape}`) setLoaded({ key: `${reloadKey}/${shape}`, html: frames.map((f) => composedSource(source, ctx, f.theme)) })
  const dx = (transform?.x ?? 0) / scale
  const dy = (transform?.y ?? 0) / scale
  const component = componentName(path)
  const font = 13 / Math.max(scale, 0.08)
  return (
    <div id={id} className="absolute" style={{ left: board.x - origin.x + dx, top: board.y - origin.y + dy }}>
      <div
        ref={setNodeRef}
        {...listeners}
        {...attributes}
        onClick={onActivate}
        className={`board-strip mb-2 flex items-baseline gap-2 overflow-hidden whitespace-nowrap ${draggable ? 'cursor-grab' : ''}`}
        style={{ fontSize: font, width: board.w }}
      >
        <span className={`shrink-0 ${active ? 'font-semibold text-blue-700' : component ? 'font-medium text-violet-700' : 'font-medium text-neutral-700'}`}>
          {component ? `◇ ${board.title ?? component}` : (board.title ?? path.replace(/\.html$/, ''))}
        </span>
        <span className="min-w-0 truncate text-neutral-500">{board.w}×{board.h}{board.kind === 'page' ? ' · page' : ''}{component ? ' · component' : ''}</span>
      </div>
      <div className="flex items-start" style={{ gap: VIEWPORT_GAP }}>
        {frames.map((f, i) => (
          <div key={`${loaded.key}-${i}`} className="relative">
            {i > 0 && <div className="absolute bottom-full mb-1 text-neutral-500" style={{ fontSize: font * 0.85 }}>{f.label}</div>}
            <iframe
              ref={(el) => frameRef(i, el)}
              title={`${path} ${f.w}`}
              srcDoc={loaded.html[i]}
              sandbox="allow-same-origin"
              onLoad={() => onLoad(i)}
              className={`block shadow-md ${active ? 'outline-2 outline-blue-500' : ''}`}
              style={{ width: f.w, height: i === 0 ? board.h : board.viewports![i - 1].h, border: 0, background: 'white' }}
            />
          </div>
        ))}
      </div>
    </div>
  )
}
