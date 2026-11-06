import { useEffect } from 'react'
import { useNavigate } from 'react-router'
import { useQueries, useQuery } from '@tanstack/react-query'
import { Bot, Home, Plus, Settings } from 'lucide-react'
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from '@/components/ui/command'
import { SpaceMark } from '@/components/shell/SpaceTree'
import { ItemIcon, TYPE_LABEL } from '@/components/space/ItemIcon'
import { api, type SpaceDetail, type SpaceSummary } from '@/lib/api'
import { typingIn, useShell } from '@/lib/shell'

/**
 * Every word typed has to appear in the entry (its name first): "q4 budget" finds "Q4 budget", not
 * any entry whose letters happen to come in that order. Name matches rank above other matches.
 */
export function matchWords(value: string, search: string, keywords?: string[]) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return 1
  const name = (keywords?.[0] ?? '').toLowerCase()
  const all = `${name} ${value.toLowerCase()}`
  if (!words.every((w) => all.includes(w))) return 0
  return words.every((w) => name.includes(w)) ? (name.startsWith(words[0]) ? 1 : 0.8) : 0.5
}

/**
 * Search (⌘K): every space and everything in them, and the app's main actions. ⌘K inside a document,
 * a spreadsheet or a field is left to them (it adds a link there).
 */
export function CommandMenu({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate()
  const shell = useShell()
  const spaces = useQuery({ queryKey: ['spaces'], queryFn: () => api.get<SpaceSummary[]>('/spaces') })
  const details = useQueries({
    queries: (spaces.data ?? []).map((s) => ({
      queryKey: ['space', s.id],
      queryFn: () => api.get<SpaceDetail>(`/spaces/${s.id}`),
      enabled: open,
    })),
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey) && !e.altKey && !typingIn(e.target)) {
        e.preventDefault()
        onOpenChange(!open)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onOpenChange])

  const go = (path: string) => {
    onOpenChange(false)
    navigate(path)
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Search" description="Find a space or anything in one: a spreadsheet, document, deck, design, map, comparison, dashboard, form, diagram, timeline, database, product catalog, Kanban board, poll, calendar, media, 3D scene, weather map, stock chart, invoice, page, code or PDF">
      <Command filter={matchWords}>
        <CommandInput placeholder="Search spaces and items…" />
        <CommandList className="max-h-[min(60vh,420px)]">
          <CommandEmpty>Nothing matches.</CommandEmpty>
          <CommandGroup heading="Items">
            {details.flatMap((d) =>
              (d.data?.items ?? []).map((item) => (
                <CommandItem key={item.id} value={`${item.title} ${d.data!.space.title} ${item.id}`} keywords={[item.title]} onSelect={() => go(`/s/${item.space_id}/${item.id}`)}>
                  <ItemIcon type={item.type} />
                  <span className="truncate">{item.title}</span>
                  <span className="ml-auto shrink-0 truncate text-xs text-muted-foreground">
                    {TYPE_LABEL[item.type]} · {d.data!.space.title}
                  </span>
                </CommandItem>
              )),
            )}
          </CommandGroup>
          <CommandGroup heading="Spaces">
            {spaces.data?.map((s) => (
              <CommandItem key={s.id} value={`${s.title} ${s.id}`} keywords={[s.title]} onSelect={() => go(`/s/${s.id}`)}>
                <SpaceMark space={s} />
                <span className="truncate">{s.title}</span>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">{s.item_count} items</span>
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Go to">
            <CommandItem value="home spaces" onSelect={() => go('/home')}>
              <Home /> Home
            </CommandItem>
            <CommandItem value="agents keys connect" onSelect={() => go('/settings#agents')}>
              <Bot /> Agents
            </CommandItem>
            <CommandItem value="settings account" onSelect={() => go('/settings')}>
              <Settings /> Settings
            </CommandItem>
            <CommandItem
              value="new space create"
              onSelect={() => {
                onOpenChange(false)
                shell.newSpace()
              }}
            >
              <Plus /> New space
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  )
}
