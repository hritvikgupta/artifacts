import { type CSSProperties, type ReactNode, useMemo, useState } from 'react'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { AppSidebar } from '@/components/shell/AppSidebar'
import { CommandMenu } from '@/components/shell/CommandMenu'
import { NewSpaceDialog } from '@/components/shell/NewSpaceDialog'
import { AppNotice } from '@/components/NoticeCard'
import { type OpenSpace, ShellContext } from '@/lib/shell'

/** Every signed-in page: the sidebar on the left, the page on the right, search and New space on call, and the notice card (the guide for someone new, then updates). */
export function AppShell({ children, space = null }: { children: ReactNode; space?: OpenSpace | null }) {
  const [searching, setSearching] = useState(false)
  const [creating, setCreating] = useState(false)
  const api = useMemo(() => ({ newSpace: () => setCreating(true), search: () => setSearching(true) }), [])

  return (
    <ShellContext.Provider value={api}>
      <SidebarProvider className="h-svh min-h-0" style={{ '--sidebar-width': '16rem' } as CSSProperties}>
        <AppSidebar current={space} />
        <SidebarInset className="min-h-0 min-w-0 overflow-hidden">{children}</SidebarInset>
      </SidebarProvider>
      <CommandMenu open={searching} onOpenChange={setSearching} />
      <NewSpaceDialog open={creating} onOpenChange={setCreating} />
      <AppNotice />
    </ShellContext.Provider>
  )
}
