import { useState } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Anchor, Bookmark, Box, ChevronRight, Compass, Feather, Flame, Folder, Gem, Hexagon, Layers, Leaf, type LucideIcon, Mountain, Orbit, Pencil, Plus, Shapes, Sparkles, Sun } from 'lucide-react'
import { DynamicIcon, type IconName } from 'lucide-react/dynamic'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  SidebarMenuAction, SidebarMenuButton, SidebarMenuItem, SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem,
} from '@/components/ui/sidebar'
import { ItemIcon } from '@/components/space/ItemIcon'
import { NewItemMenu } from '@/components/space/NewItemMenu'
import { RenameSpaceDialog } from '@/components/space/RenameSpaceDialog'
import { api, atLeast, type SpaceDetail, type SpaceSummary } from '@/lib/api'
import type { OpenSpace } from '@/lib/shell'
import { cn } from '@/lib/utils'

/** A colour for a space's mark, the same every time for the same space. */
const MARKS = ['bg-blue-500', 'bg-emerald-500', 'bg-amber-500', 'bg-rose-500', 'bg-violet-500', 'bg-cyan-500', 'bg-orange-500', 'bg-fuchsia-500']
const hashOf = (id: string) => {
  let h = 0
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h
}
function spaceMark(id: string) {
  return MARKS[hashOf(id) % MARKS.length]
}
/** A space's icon until its people pick one: a neutral one, the same every time for the same space (bundled, so it shows at once). */
const DEFAULT_ICONS: LucideIcon[] = [Folder, Layers, Box, Compass, Hexagon, Shapes, Bookmark, Sparkles, Leaf, Feather, Gem, Flame, Mountain, Anchor, Orbit, Sun]
/** The icon's size in its tile, inline: the sidebar's own rule sizes every icon in its buttons to 16px, the tile's own size. */
const ICON_SIZE = { width: '64%', height: '64%' }
const defaultIcon = (id: string) => DEFAULT_ICONS[(hashOf(id) >>> 3) % DEFAULT_ICONS.length]

/** A space's mark, in its colour: the icon its people picked (a Lucide icon), else its default icon. */
export function SpaceMark({ space, className }: { space: Pick<SpaceSummary, 'id' | 'title'> & { icon?: string | null }; className?: string }) {
  const Default = defaultIcon(space.id)
  return (
    <span className={cn('grid size-4 shrink-0 place-items-center rounded-[4px] text-white', spaceMark(space.id), className)}>
      {space.icon ? (
        <DynamicIcon name={space.icon as IconName} style={ICON_SIZE} strokeWidth={2.2} aria-hidden fallback={() => <Default style={ICON_SIZE} strokeWidth={2.2} aria-hidden />} />
      ) : (
        <Default style={ICON_SIZE} strokeWidth={2.2} aria-hidden />
      )}
    </span>
  )
}

/**
 * One space in the sidebar: its name, and when open, its items with their open comments and who is
 * looking at each. The space on screen starts open; others load their items when opened.
 */
export function SpaceTree({ space, open, onOpenChange, current }: {
  space: SpaceSummary
  open: boolean
  onOpenChange: (open: boolean) => void
  current: OpenSpace | null
}) {
  const detail = useQuery({
    queryKey: ['space', space.id],
    queryFn: () => api.get<SpaceDetail>(`/spaces/${space.id}`),
    enabled: open,
  })
  const here = current?.id === space.id ? current : null
  const items = detail.data?.items ?? []
  const canEdit = atLeast(space.role, 'edit')
  const [renaming, setRenaming] = useState(false)

  return (
    <Collapsible open={open} onOpenChange={onOpenChange} render={<SidebarMenuItem />}>
      <SidebarMenuButton
        render={<Link to={`/s/${space.id}`} />}
        isActive={!!here && !here.itemId}
        // Room for the buttons on the right (rename, + and the arrow); the sidebar's own rule leaves room for one.
        className={cn('font-medium', canEdit ? 'group-has-data-[sidebar=menu-action]/menu-item:pr-[4.75rem]' : 'group-has-data-[sidebar=menu-action]/menu-item:pr-12')}
      >
        <SpaceMark space={space} />
        <span className="truncate">{space.title}</span>
      </SidebarMenuButton>
      {canEdit && (
        <SidebarMenuAction showOnHover className="right-[3.25rem]" aria-label={`Rename ${space.title}`} title="Rename space" onClick={() => setRenaming(true)}>
          <Pencil />
        </SidebarMenuAction>
      )}
      {canEdit && renaming && <RenameSpaceDialog space={space} open={renaming} onOpenChange={setRenaming} />}
      {canEdit && (
        <NewItemMenu
          spaceId={space.id}
          trigger={
            <SidebarMenuAction showOnHover className="right-7" aria-label={`Add to ${space.title}`}>
              <Plus />
            </SidebarMenuAction>
          }
        />
      )}
      <CollapsibleTrigger render={<SidebarMenuAction aria-label={open ? 'Collapse' : 'Expand'} />}>
        <ChevronRight className={cn('transition-transform', open && 'rotate-90')} />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <SidebarMenuSub className="mr-0 pr-0">
          {items.map((item) => {
            const watching = here?.people.filter((p) => p.itemId === item.id) ?? []
            const comments = here?.threads.filter((t) => t.item_id === item.id && !t.resolved).length ?? 0
            return (
              <SidebarMenuSubItem key={item.id}>
                <SidebarMenuSubButton render={<Link to={`/s/${space.id}/${item.id}`} />} isActive={here?.itemId === item.id} className="pr-1.5">
                  {/* Wrapped: the sub-menu greys icons that are its direct children, and each type keeps its colour. */}
                  <span className="grid shrink-0 place-items-center">
                    <ItemIcon type={item.type} />
                  </span>
                  <span className="min-w-0 flex-1 truncate">{item.title}</span>
                  {watching.length > 0 && (
                    <span className="flex -space-x-1">
                      {watching.slice(0, 3).map((p) => (
                        <span key={p.user.id} title={`${p.user.name} is here`} className="size-2 rounded-full ring-2 ring-sidebar" style={{ background: p.user.color }} />
                      ))}
                    </span>
                  )}
                  {comments > 0 && (
                    <span className="ml-0.5 rounded bg-amber-100 px-1 text-[10px] leading-4 font-medium text-amber-800 tabular-nums" title={`${comments} open comment${comments === 1 ? '' : 's'}`}>
                      {comments}
                    </span>
                  )}
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            )
          })}
          {open && detail.isSuccess && !items.length && (
            <li className="px-2 py-1 text-xs text-muted-foreground">Nothing here yet</li>
          )}
        </SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  )
}
