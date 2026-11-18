import { type ReactNode, useEffect, useState } from 'react'
import { ChevronDown, Maximize2, Minimize2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { ItemType } from '@/lib/api'

/** Kinds that zoom on their own (their own zoom control, or a map or canvas): shown as they are. */
const OWN_ZOOM = new Set<ItemType>(['sheet', 'doc', 'slides', 'design', 'diagram', 'map', 'scene', 'whiteboard', 'workflow', 'weather'])
const ZOOMS = [50, 67, 75, 85, 90, 100, 110, 125]
/** The zoom an item is first shown at: a little smaller than life, so more of it fits. */
const START_ZOOM = 85

export type ItemZoom = { zoomable: boolean; zoom: number; setZoom: (zoom: number) => void }
/** One file an item downloads as (in its ⋯ menu). */
export type ItemDownload = { label: string; href: string }

/** The zoom the open item's kind is shown at, as the person last set it (kept in this browser, by kind). */
export function useItemZoom(type: ItemType | undefined): ItemZoom {
  const key = `artifacts.zoom.${type ?? ''}`
  const read = () => {
    try {
      const kept = Number(localStorage.getItem(key))
      return ZOOMS.includes(kept) ? kept : START_ZOOM
    } catch {
      return START_ZOOM
    }
  }
  const [zoom, setZoom] = useState(read)
  // Another kind opened: its own zoom.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setZoom(read()), [type])
  return {
    zoomable: !!type && !OWN_ZOOM.has(type),
    zoom,
    setZoom: (z: number) => {
      setZoom(z)
      try {
        localStorage.setItem(key, String(z))
      } catch {
        // No storage (a private window): the zoom lasts for this page only.
      }
    },
  }
}

/** The open item's controls in its row, as Claude's beside an artifact: the zoom it is shown at, and full screen. */
export function ItemControls({ zoom, full, onFull }: { zoom: ItemZoom; full: boolean; onFull: (full: boolean) => void }) {
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {zoom.zoomable && (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-[12.5px] text-muted-foreground tabular-nums" aria-label={`Zoom: ${zoom.zoom}%`} />}>
            {zoom.zoom}%
            <ChevronDown className="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-28">
            <DropdownMenuRadioGroup value={String(zoom.zoom)} onValueChange={(v) => zoom.setZoom(Number(v))}>
              {ZOOMS.map((z) => (
                <DropdownMenuRadioItem key={z} value={String(z)} className="tabular-nums">
                  {z}%
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={full ? 'Exit full screen' : 'Full screen'} title={full ? 'Exit full screen' : 'Full screen'} onClick={() => onFull(!full)}>
        {full ? <Minimize2 /> : <Maximize2 />}
      </Button>
    </div>
  )
}

/** The open item, at its zoom (kinds that zoom on their own keep theirs). */
export function ItemFrame({ zoom, areaRef, children }: {
  zoom: ItemZoom
  /** The item's own area (where a selection is looked for), inside the zoom. */
  areaRef: (el: HTMLDivElement | null) => void
  children: ReactNode
}) {
  return (
    <div ref={areaRef} className="min-h-0 flex-1">
      <div className="h-full" style={zoom.zoomable && zoom.zoom !== 100 ? { zoom: zoom.zoom / 100 } : undefined}>
        {children}
      </div>
    </div>
  )
}
