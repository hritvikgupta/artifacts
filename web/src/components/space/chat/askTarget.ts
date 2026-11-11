import type { ChatAnchor } from '@/lib/api'

/**
 * Where a selection is on screen, for the ask box: found from the selection itself in the item's
 * area, by the attributes the views already give what they draw (a card's `data-card`, a tile's
 * `data-tile`, a grid row's `data-row-id`, a diagram node's `data-id`…), the code editor's drawn
 * selection, the page's own text selection (a wiki), or the element the design editor marks. Views
 * drawn on a canvas (slides, sheets, documents) say where it is themselves: `viewRect`.
 */
export function findAskRect(anchor: ChatAnchor, area: HTMLElement, viewRect: (() => DOMRect | null) | null): DOMRect | null {
  const q = (selector: string) => area.querySelector<HTMLElement>(selector)
  const id = (v: string) => CSS.escape(v)
  const box = (el: Element | Range | null | undefined) => {
    const r = el?.getBoundingClientRect()
    return r && (r.width > 0 || r.height > 0) ? r : null
  }
  // A grid row's first field (its name): the row runs on under an open record's panel, its name doesn't.
  const firstCell = (rowId: string) => q(`[data-row-id="${id(rowId)}"]:not([data-column-id="select"])`) ?? q(`[data-row-id="${id(rowId)}"]`)
  switch (anchor.kind) {
    case 'slide':
    case 'cell':
    case 'object':
    case 'text':
    case 'figure':
      return viewRect?.() ?? null
    case 'tile':
      return box(q(`[data-tile="${id(anchor.id)}"]`) ?? q(`[data-block="${id(anchor.id)}"]`))
    case 'question':
      return box(q(`[data-question="${id(anchor.name)}"]`))
    case 'card':
      return box(q(`[data-card="${id(anchor.id)}"]`))
    case 'clause':
      return box(q(`[data-clause="${id(anchor.id)}"]`))
    case 'event':
      return box(q(`[data-event="${id(anchor.id)}"]`))
    case 'product':
      // The open product's page covers the grid: its title; else the product's card.
      return box(q(`[data-product-page="${id(anchor.id)}"]`) ?? q(`[data-product="${id(anchor.id)}"]`))
    case 'place': {
      // A map opens on its first place's card: the box waits for a place the person picks.
      const pin = q(`[data-place="${id(anchor.id)}"]`)
      return pin?.closest('[data-place-picked="false"]') ? null : box(pin)
    }
    case 'ticker':
      return box(q(`[data-ticker="${id(anchor.id)}"]`))
    case 'option':
      return box((anchor.criterion ? q(`[data-option="${id(anchor.id)}"][data-criterion="${id(anchor.criterion)}"]`) : null) ?? q(`[data-option="${id(anchor.id)}"]`))
    case 'entry':
      // The list's row, or the Gantt chart's bar (SVAR Gantt writes a text id with a colon before it).
      return box(q(`[data-entry="${id(anchor.id)}"]`) ?? q(`.wx-bar[data-id=":${id(anchor.id)}"]`) ?? q(`.wx-bar[data-id="${id(anchor.id)}"]`))
    case 'node':
      // A diagram's node; on a whiteboard (drawn on a canvas) the view says where its selection is.
      return box(q(`.react-flow__node[data-id="${id(anchor.id)}"]`)) ?? viewRect?.() ?? null
    case 'record':
      return box(firstCell(anchor.id))
    case 'records': {
      // A block of cells: all of it, from its first cell to its last.
      if (anchor.fields?.length) {
        const cells = [anchor.ids[0], anchor.ids.at(-1)!].flatMap((r) => [anchor.fields![0], anchor.fields!.at(-1)!].map((f) => q(`[data-row-id="${id(r)}"][data-column-id="${id(f)}"]`)))
        const rects = cells.flatMap((c) => (c ? [c.getBoundingClientRect()] : []))
        if (rects.length) {
          const [l, t, r, b] = [Math.min(...rects.map((x) => x.left)), Math.min(...rects.map((x) => x.top)), Math.max(...rects.map((x) => x.right)), Math.max(...rects.map((x) => x.bottom))]
          return new DOMRect(l, t, r - l, b - t)
        }
      }
      return box(anchor.ids.map(firstCell).find(Boolean))
    }
    case 'moment':
      return box(q('[data-media-playhead][data-paused]'))
    case 'spot':
      return box(q('[data-media-spot]'))
    case 'part':
      return box(q('[data-scene-pick]'))
    case 'pdf': {
      // The selected words' boxes on their page (kept as parts of the page, so they hold after the selection goes).
      const page = q(`[data-page="${anchor.page}"]`)?.getBoundingClientRect()
      if (!page || !anchor.rects.length) return null
      const xs = anchor.rects.flatMap((r) => [r.x, r.x + r.w])
      const ys = anchor.rects.flatMap((r) => [r.y, r.y + r.h])
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
      return new DOMRect(page.left + x0 * page.width, page.top + y0 * page.height, (x1 - x0) * page.width, (y1 - y0) * page.height)
    }
    case 'lines':
      // CodeMirror draws a selection only when there is one (not for a caret).
      return box(q('.cm-selectionBackground'))
    case 'block': {
      // Words selected in the wiki page; a caret in a block gets no box.
      const sel = window.getSelection()
      if (!sel || sel.isCollapsed || !sel.rangeCount || !area.contains(sel.anchorNode)) return null
      return box(sel.getRangeAt(0))
    }
    case 'element': {
      // A design's element, marked by the design editor inside its artboard's frame (frames are scaled).
      for (const frame of area.querySelectorAll('iframe')) {
        const el = frame.contentDocument?.querySelector('[data-folio-sel]')
        if (!el) continue
        const f = frame.getBoundingClientRect()
        const scale = frame.offsetWidth ? f.width / frame.offsetWidth : 1
        const r = el.getBoundingClientRect()
        return new DOMRect(f.left + r.left * scale, f.top + r.top * scale, r.width * scale, r.height * scale)
      }
      // A working page runs in a frame of its own origin: it says where its picked part is.
      return viewRect?.() ?? null
    }
    default:
      return null
  }
}
