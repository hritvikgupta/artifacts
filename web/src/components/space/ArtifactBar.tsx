import { type ReactNode, useCallback, useLayoutEffect, useRef, useState } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { EditableTitle } from '@/components/space/EditableTitle'
import { ItemIcon } from '@/components/space/ItemIcon'
import type { Item } from '@/lib/api'
import { TYPE_LABEL } from '@/lib/kinds'
import { cn } from '@/lib/utils'

/**
 * The open item's one row, at the top of its pane, as an artifact's in Claude: its name and kind on the left; on the
 * right, its own controls (`slot`: each kind puts them there, ItemBar), the zoom and full screen (`controls`), the
 * people here, and ⋯, the same menu on every item: Share, Publish, the downloads, comments and chat, and what the item
 * is (`menu`).
 */
export function ArtifactBar({ item, onRename, lead, slot, controls, people, menu, menuOpen, onMenuOpen }: {
  item: Item
  /** Renames the item (people who can edit it). */
  onRename: ((title: string) => Promise<void>) | null
  /** Before the name: the sidebar's toggle, when the sidebar is hidden and no panel is open. */
  lead?: ReactNode
  slot: (el: HTMLDivElement | null) => void
  controls: ReactNode
  people: ReactNode
  menu: ReactNode
  /** ⋯ open (a doc's or deck's File tab opens it too). */
  menuOpen: boolean
  onMenuOpen: (open: boolean) => void
}) {
  const row = useRef<HTMLDivElement>(null)
  const slotEl = useRef<HTMLDivElement | null>(null)
  const room = useRef<HTMLDivElement>(null)
  // One ref for the slot's life (a new one each render would move the kind's controls out and back).
  const slotRef = useCallback(
    (el: HTMLDivElement | null) => {
      slotEl.current = el
      slot(el)
    },
    [slot],
  )
  // Too narrow for all of the kind's controls (a narrow window, the title as short as it goes): they scroll, the last
  // resort; each kind's narrow forms (icons for words, one menu for a switch) come first.
  const [tight, setTight] = useState(false)
  const tightNow = useRef(false)

  useLayoutEffect(() => {
    const el = row.current
    if (!el) return
    const check = () => {
      const kind = slotEl.current
      if (!tightNow.current) {
        if (el.scrollWidth > el.clientWidth + 1) {
          tightNow.current = true
          setTight(true)
        }
      } else if (kind && kind.scrollWidth <= kind.clientWidth + 1 && (room.current?.offsetWidth ?? 0) > 2) {
        // Room again for all of the kind's controls.
        tightNow.current = false
        setTight(false)
      }
    }
    const sizes = new ResizeObserver(check)
    sizes.observe(el)
    // What a kind puts in the row changes its width too (a filter's count, a view switched).
    const changes = new MutationObserver(check)
    changes.observe(el, { childList: true, subtree: true, characterData: true })
    check()
    return () => {
      sizes.disconnect()
      changes.disconnect()
    }
  }, [])
  // Another item: its row is measured afresh.
  useLayoutEffect(() => {
    tightNow.current = false
    setTight(false)
  }, [item.id])

  return (
    <div ref={row} data-artifact-row className="@container/artifact flex h-12 shrink-0 items-center gap-1.5 overflow-hidden border-b bg-background px-3">
      {lead}
      <div className="flex min-w-36 shrink items-center gap-1.5 text-[13px]">
        <ItemIcon type={item.type} />
        {onRename ? <EditableTitle value={item.title} editable onSave={onRename} className="font-medium" /> : <span className="truncate font-medium">{item.title}</span>}
        {/* The kind, where there is room (its icon says it too). */}
        <span className="shrink-0 text-muted-foreground @max-[900px]/artifact:hidden">· {TYPE_LABEL[item.type]}</span>
      </div>
      {/* The name on the left; the rest on the right, together. */}
      <div ref={room} className="min-w-0 flex-1" />
      {/* The kind's own controls, as wide as they are (the title shortens first; only then do they scroll). Every one as
          tall as the row's own: buttons and switches 28px. */}
      <div
        ref={slotRef}
        data-artifact-slot
        className={cn(
          'flex items-center gap-1.5 whitespace-nowrap *:shrink-0',
          '[&_[role=radiogroup]]:h-7 [&_[role=radio]]:py-0.5 [&_[role=tab]]:py-0.5 [&_[role=tablist]]:h-7 [&_button:not([role=tab],[role=radio])]:h-7',
          // Quiet: bordered buttons and menus without their border (a background on hover), a search box to its height.
          '[&_[data-variant=outline]]:border-transparent [&_[data-variant=outline]]:bg-transparent [&_[data-variant=outline]]:shadow-none [&_[data-variant=outline]:hover]:bg-muted [&_[data-variant=outline][aria-expanded=true]]:bg-muted',
          '[&_[data-slot=select-trigger]]:border-transparent [&_[data-slot=select-trigger]]:bg-transparent [&_[data-slot=select-trigger]]:shadow-none [&_[data-slot=select-trigger]:hover]:bg-muted',
          '[&_[data-slot=input-group-control]]:h-full [&_[data-slot=input-group-control]]:w-auto [&_[data-slot=input-group-control]]:min-w-0',
          tight ? 'min-w-0 shrink overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden' : 'shrink-0',
        )}
      />
      {controls}
      {people}
      <DropdownMenu open={menuOpen} onOpenChange={onMenuOpen}>
        <DropdownMenuTrigger render={<Button size="icon-sm" variant="ghost" className="shrink-0 text-muted-foreground" aria-label="More" title="Share, publish, download and more" />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          {menu}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
