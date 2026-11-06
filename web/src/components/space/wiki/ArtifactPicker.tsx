/**
 * Picks an artifact for a page, from this space or any other the person can open. An item of this
 * space that can be drawn in a page is shown in it, unless they ask for a link; everything else is a
 * link, one row that opens it.
 */
import { useState } from 'react'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import { matchWords } from '@/components/shell/CommandMenu'
import { ItemIcon, TYPE_LABEL } from '@/components/space/ItemIcon'
import { SHOWN_IN_PAGE } from '@/components/space/wiki/blocks'
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Switch } from '@/components/ui/switch'
import { api, type Item, type ItemType, type SpaceDetail, type SpaceSummary } from '@/lib/api'

export function ArtifactPicker({ kind, items, here, spaceId, onPick, onClose }: {
  kind: ItemType | 'any'
  items: Item[]
  here: string
  spaceId: string
  onPick: (id: string, link: boolean) => void
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [asLink, setAsLink] = useState(false)
  const spaces = useQuery({ queryKey: ['spaces'], queryFn: () => api.get<SpaceSummary[]>('/spaces') })
  const others = useQueries({
    queries: (spaces.data ?? [])
      .filter((s) => s.id !== spaceId)
      .map((s) => ({ queryKey: ['space', s.id], queryFn: () => api.get<SpaceDetail>(`/spaces/${s.id}`) })),
  })
  const fits = (i: Item) => i.id !== here && (kind === 'any' || i.type === kind)
  const label = kind === 'any' ? 'artifact' : TYPE_LABEL[kind].toLowerCase()

  const make = async () => {
    if (kind === 'any') return
    try {
      const made = await api.post<Item>(`/spaces/${spaceId}/items`, { type: kind, title: `Untitled ${label}` })
      await queryClient.invalidateQueries({ queryKey: ['space', spaceId] })
      onPick(made.id, asLink)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  const row = (item: Item, where: string, shown: boolean) => (
    <CommandItem key={item.id} value={`${item.title} ${where} ${item.id}`} keywords={[item.title]} onSelect={() => onPick(item.id, !shown)}>
      <ItemIcon type={item.type} />
      <span className="min-w-0 flex-1 truncate">{item.title}</span>
      <span className="shrink-0 text-xs text-muted-foreground">{shown ? 'Shown in the page' : 'Link'}</span>
    </CommandItem>
  )

  return (
    <CommandDialog open onOpenChange={(open) => !open && onClose()} title={`Add ${kind === 'any' ? 'an' : 'a'} ${label} to this page`} description="Pick from this space or another one you can open.">
      <Command filter={matchWords}>
        <CommandInput placeholder={`Search for ${kind === 'any' ? 'an' : 'a'} ${label} in all your spaces…`} />
        <CommandList className="max-h-[min(55vh,340px)]">
          <CommandEmpty>Nothing matches.</CommandEmpty>
          {kind !== 'any' && (
            <CommandGroup>
              <CommandItem value={`new ${label}`} keywords={['new', label]} onSelect={make}>
                <Plus /> New {label}
              </CommandItem>
            </CommandGroup>
          )}
          <CommandGroup heading="This space">{items.filter(fits).map((i) => row(i, 'this space', !asLink && SHOWN_IN_PAGE.includes(i.type)))}</CommandGroup>
          {others.map(({ data }) => {
            const found = data?.items.filter(fits) ?? []
            return found.length ? <CommandGroup key={data!.space.id} heading={data!.space.title}>{found.map((i) => row(i, data!.space.title, false))}</CommandGroup> : null
          })}
        </CommandList>
      </Command>
      <label className="flex cursor-pointer items-center justify-between gap-3 border-t px-3 py-2 text-xs text-muted-foreground">
        Add as a link, not shown in the page
        <Switch size="sm" checked={asLink} onCheckedChange={setAsLink} />
      </label>
    </CommandDialog>
  )
}
