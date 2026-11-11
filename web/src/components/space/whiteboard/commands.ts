/**
 * What the whiteboard's own controls do to the canvas. Tools go through Excalidraw's API; actions
 * whose rules live inside Excalidraw (undo, layers, groups, duplicate, lock, delete, zoom) are its own
 * keyboard shortcuts, sent to the canvas exactly as its key tests expect them, so its undo history,
 * groups and frames stay right; colours, lines and text sizes are written on the elements.
 */
import { CaptureUpdateAction, exportToBlob, exportToSvg, newElementWith, restoreElements } from '@excalidraw/excalidraw'
import type { ExcalidrawElement, ExcalidrawTextElement } from '@excalidraw/excalidraw/element/types'
import type { AppState, ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'

const MAC = /Mac|iPod|iPhone|iPad/.test(navigator.platform)

/** One of Excalidraw's shortcuts, sent to the canvas inside `host`. */
function press(host: HTMLElement | null, key: string, code: string, mods: { cmd?: boolean; shift?: boolean; alt?: boolean } = {}) {
  host?.querySelector('.excalidraw')?.dispatchEvent(
    new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true, metaKey: MAC && !!mods.cmd, ctrlKey: !MAC && !!mods.cmd, shiftKey: !!mods.shift, altKey: !!mods.alt }),
  )
}

export const shortcut = {
  undo: (h: HTMLElement | null) => press(h, 'z', 'KeyZ', { cmd: true }),
  redo: (h: HTMLElement | null) => press(h, 'z', 'KeyZ', { cmd: true, shift: true }),
  zoomIn: (h: HTMLElement | null) => press(h, '=', 'Equal', { cmd: true }),
  zoomOut: (h: HTMLElement | null) => press(h, '-', 'Minus', { cmd: true }),
  duplicate: (h: HTMLElement | null) => press(h, 'd', 'KeyD', { cmd: true }),
  remove: (h: HTMLElement | null) => press(h, 'Delete', 'Delete'),
  lock: (h: HTMLElement | null) => press(h, 'L', 'KeyL', { cmd: true, shift: true }),
  group: (h: HTMLElement | null) => press(h, 'g', 'KeyG', { cmd: true }),
  ungroup: (h: HTMLElement | null) => press(h, 'G', 'KeyG', { cmd: true, shift: true }),
  front: (h: HTMLElement | null) => press(h, ']', 'BracketRight', MAC ? { cmd: true, alt: true } : { cmd: true, shift: true }),
  back: (h: HTMLElement | null) => press(h, '[', 'BracketLeft', MAC ? { cmd: true, alt: true } : { cmd: true, shift: true }),
  /** Typing starts in the one picked box (Enter, as in Excalidraw itself). */
  type: (h: HTMLElement | null) => press(h, 'Enter', 'Enter'),
}

/** The board's swatches: the fills and inks agents use too (server/src/whiteboards/elements.ts). */
export const FILLS: Array<[string, string]> = [
  ['None', 'transparent'], ['White', '#ffffff'], ['Yellow', '#ffec99'], ['Orange', '#ffd8a8'], ['Pink', '#fcc2d7'], ['Red', '#ffc9c9'],
  ['Purple', '#d0bfff'], ['Blue', '#a5d8ff'], ['Teal', '#96f2d7'], ['Green', '#b2f2bb'], ['Grey', '#e9ecef'],
]
export const INKS: Array<[string, string]> = [
  ['Ink', '#1e1e1e'], ['Grey', '#868e96'], ['Red', '#e03131'], ['Orange', '#e8590c'], ['Yellow', '#f08c00'], ['Green', '#2f9e44'],
  ['Teal', '#099268'], ['Blue', '#1971c2'], ['Purple', '#6741d9'], ['Pink', '#c2255c'], ['White', '#ffffff'],
]
export const SIZES: Array<[string, number]> = [['S', 16], ['M', 20], ['L', 28], ['XL', 48]]
export const WIDTHS: Array<[string, number]> = [['Thin', 1], ['Medium', 2], ['Bold', 4]]

/** The picked elements, written over with `change` (a new version each, one undo step). */
export function restyle(excalidraw: ExcalidrawImperativeAPI, ids: Set<string>, change: (el: ExcalidrawElement) => Partial<ExcalidrawElement> | null, current?: Partial<AppState>) {
  const next = excalidraw.getSceneElementsIncludingDeleted().map((el) => {
    if (!ids.has(el.id)) return el
    const props = change(el)
    return props ? newElementWith(el, props as never) : el
  })
  excalidraw.updateScene({ elements: next, ...(current ? { appState: current as AppState } : {}), captureUpdate: CaptureUpdateAction.IMMEDIATELY })
}

const PADDING = 5
const innerHeight = (c: ExcalidrawElement) => (c.type === 'ellipse' ? Math.round((c.height / 2) * Math.SQRT2) - PADDING * 2 : c.type === 'diamond' ? Math.round(c.height / 2) - PADDING * 2 : c.height - PADDING * 2)
const innerWidth = (c: ExcalidrawElement) => (c.type === 'ellipse' ? Math.round((c.width / 2) * Math.SQRT2) - PADDING * 2 : c.type === 'diamond' ? Math.round(c.width / 2) - PADDING * 2 : c.width - PADDING * 2)
const neededHeight = (type: string, h: number) => (type === 'ellipse' ? Math.round(((Math.ceil(h) + PADDING * 2) / Math.SQRT2) * 2) : type === 'diamond' ? 2 * (Math.ceil(h) + PADDING * 2) : Math.ceil(h) + PADDING * 2)
function labelOrigin(c: ExcalidrawElement) {
  let ox = PADDING
  let oy = PADDING
  if (c.type === 'ellipse') {
    ox += (c.width / 2) * (1 - Math.SQRT2 / 2)
    oy += (c.height / 2) * (1 - Math.SQRT2 / 2)
  }
  if (c.type === 'diamond') {
    ox += c.width / 4
    oy += c.height / 4
  }
  return { x: c.x + ox, y: c.y + oy }
}

/**
 * Words at a new size: each text picked, and the words in each box picked, measured and wrapped again
 * by Excalidraw; a box too small for them grows, as it does when someone types in it.
 */
export function setTextSize(excalidraw: ExcalidrawImperativeAPI, ids: Set<string>, size: number) {
  const all = excalidraw.getSceneElementsIncludingDeleted()
  const byId = new Map(all.map((e) => [e.id, e]))
  const out = new Map<string, ExcalidrawElement>()
  for (const id of ids) {
    const el = byId.get(id)
    if (!el) continue
    const texts: ExcalidrawElement[] = el.type === 'text' ? [el] : (el.boundElements ?? []).filter((b) => b.type === 'text').flatMap((b) => { const t = byId.get(b.id); return t && !t.isDeleted ? [t as ExcalidrawElement] : [] })
    for (const t of texts as ExcalidrawTextElement[]) {
      const container = t.containerId ? (out.get(t.containerId) ?? byId.get(t.containerId)) : undefined
      const restored = restoreElements([...(container ? [container] : []), { ...t, text: t.originalText, fontSize: size }], null, { refreshDimensions: true, repairBindings: true })
      const m = restored.find((e) => e.id === t.id) as ExcalidrawTextElement
      let x = t.x
      let y = t.y
      if (container && container.type !== 'arrow') {
        let box = container
        if (m.height > innerHeight(box)) {
          box = newElementWith(box, { height: neededHeight(box.type, m.height) })
          out.set(box.id, box)
        }
        const at = labelOrigin(box)
        x = m.textAlign === 'left' ? at.x : m.textAlign === 'right' ? at.x + innerWidth(box) - m.width : at.x + innerWidth(box) / 2 - m.width / 2
        y = m.verticalAlign === 'top' ? at.y : at.y + innerHeight(box) / 2 - m.height / 2
      } else if (container) {
        // An arrow's words stay centred where they were.
        x = t.x + t.width / 2 - m.width / 2
        y = t.y + t.height / 2 - m.height / 2
      }
      out.set(t.id, newElementWith(t, { fontSize: size, text: m.text, width: m.width, height: m.height, x, y }))
    }
  }
  excalidraw.updateScene({ elements: all.map((e) => out.get(e.id) ?? e), appState: { currentItemFontSize: size } as AppState, captureUpdate: CaptureUpdateAction.IMMEDIATELY })
}

/** The board (or what is picked) as a PNG or SVG file, downloaded. */
export async function download(excalidraw: ExcalidrawImperativeAPI, name: string, kind: 'png' | 'svg', onlyPicked: boolean) {
  const st = excalidraw.getAppState()
  const all = excalidraw.getSceneElements()
  const picked = onlyPicked ? all.filter((e) => st.selectedElementIds[e.id] || (e.type === 'text' && e.containerId && st.selectedElementIds[e.containerId])) : all
  const elements = picked.length ? picked : all
  const appState = { ...st, exportBackground: true, exportWithDarkMode: false }
  const files = excalidraw.getFiles()
  const blob =
    kind === 'png'
      ? await exportToBlob({ elements, appState, files, mimeType: 'image/png', exportPadding: 24, getDimensions: (w: number, h: number) => ({ width: w * 2, height: h * 2, scale: 2 }) })
      : new Blob([(await exportToSvg({ elements, appState, files, exportPadding: 24 })).outerHTML], { type: 'image/svg+xml' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Whiteboard'}.${kind}`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
