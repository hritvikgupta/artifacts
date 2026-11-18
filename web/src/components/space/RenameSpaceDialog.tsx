import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { DynamicIcon, type IconName, iconNames } from 'lucide-react/dynamic'
import { SpaceMark } from '@/components/shell/SpaceTree'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

/** Icons offered before a search: common subjects of a team's space. */
const COMMON: IconName[] = [
  'rocket', 'briefcase', 'chart-line', 'chart-pie', 'target', 'trending-up', 'dollar-sign', 'shopping-cart',
  'users', 'user', 'handshake', 'megaphone', 'mail', 'message-circle', 'calendar', 'clock',
  'folder', 'file-text', 'book-open', 'graduation-cap', 'lightbulb', 'flask-conical', 'code', 'cpu',
  'database', 'server', 'cloud', 'shield', 'lock', 'workflow', 'bot', 'sparkles',
  'palette', 'pen-tool', 'camera', 'music', 'globe', 'map', 'plane', 'truck',
  'building-2', 'store', 'house', 'heart', 'star', 'flag', 'trophy', 'zap',
]
/** How many icons a search shows at once. */
const SHOWN = 64

/** Renaming the space and picking its icon (the sidebar's pencil, and its ⋯ menu beside an open item). */
export function RenameSpaceDialog({ space, open, onOpenChange }: { space: { id: string; title: string; icon?: string | null }; open: boolean; onOpenChange: (open: boolean) => void }) {
  const queryClient = useQueryClient()
  const [title, setTitle] = useState(space.title)
  const [icon, setIcon] = useState<string | null>(space.icon ?? null)
  const [search, setSearch] = useState('')
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (!open) return
    setTitle(space.title)
    setIcon(space.icon ?? null)
    setSearch('')
  }, [open, space.title, space.icon])

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/\s+/g, '-')
    return q ? iconNames.filter((n) => n.includes(q)).slice(0, SHOWN) : COMMON
  }, [search])

  const save = async () => {
    const next = title.trim()
    if (!next) return
    if (next === space.title && icon === (space.icon ?? null)) return onOpenChange(false)
    setSaving(true)
    try {
      await api.patch(`/spaces/${space.id}`, { title: next, icon })
      await queryClient.invalidateQueries({ queryKey: ['space', space.id] })
      await queryClient.invalidateQueries({ queryKey: ['spaces'] })
      onOpenChange(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Space name and icon</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <div className="flex items-center gap-2">
            <SpaceMark space={{ id: space.id, title: title || space.title, icon }} className="size-9 rounded-lg text-[14px]" />
            <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Space name" maxLength={200} />
          </div>
          <div className="mt-4 flex items-center gap-2">
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search icons" aria-label="Search icons" className="h-8" />
            <Button type="button" size="sm" variant="ghost" className="shrink-0 text-muted-foreground" onClick={() => setIcon(null)} disabled={!icon}>
              Use default
            </Button>
          </div>
          <div className="mt-2 grid max-h-64 grid-cols-8 gap-1 overflow-y-auto" role="radiogroup" aria-label="Icon">
            {shown.map((name) => (
              <button
                key={name}
                type="button"
                role="radio"
                aria-checked={icon === name}
                aria-label={name.replace(/-/g, ' ')}
                title={name.replace(/-/g, ' ')}
                onClick={() => setIcon(name)}
                className={cn('grid aspect-square place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground', icon === name && 'bg-foreground text-background hover:bg-foreground hover:text-background')}
              >
                <DynamicIcon name={name} className="size-[18px]" aria-hidden />
              </button>
            ))}
            {!shown.length && <p className="col-span-8 py-6 text-center text-[13px] text-muted-foreground">No icon called that.</p>}
          </div>
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving || !title.trim()}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
