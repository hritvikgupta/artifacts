import type { ReactNode } from 'react'
import { SidebarTrigger, useSidebar } from '@/components/ui/sidebar'

/**
 * The sidebar's toggle where the sidebar is not: the sidebar has its own beside its heading, so this one shows only
 * while the sidebar is hidden (and on a phone, where it is a drawer).
 */
export function SidebarOpener() {
  const { state, isMobile } = useSidebar()
  if (!isMobile && state === 'expanded') return null
  return <SidebarTrigger className="-ml-0.5 shrink-0 text-muted-foreground" />
}

/** The bar across the top of a page: where you are, and the page's actions. */
export function TopBar({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-background px-3">
      <SidebarOpener />
      <div className="flex min-w-0 flex-1 items-center gap-1.5 text-sm">{children}</div>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </header>
  )
}
