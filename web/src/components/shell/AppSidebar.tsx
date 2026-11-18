import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Blocks, Bot, ChevronsUpDown, Database, Home, LogOut, Plus, Search, Settings } from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupAction, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarMenuSkeleton, SidebarRail, SidebarTrigger,
} from '@/components/ui/sidebar'
import { Kbd } from '@/components/shell/Kbd'
import { SpaceTree } from '@/components/shell/SpaceTree'
import { forgetAnalyticsPerson } from '@/lib/analytics'
import { api, type SpaceSummary } from '@/lib/api'
import { useMe } from '@/lib/auth'
import { initials } from '@/lib/format'
import { type OpenSpace, useShell } from '@/lib/shell'
import { FolioMark } from '@/components/FolioMark'

/**
 * The app's left side, on every page: the account, search, Home, Agents, Tool kit and Data, then every space as a
 * tree of its items. The space on screen is open; the others open on a click and stay as left.
 */
export function AppSidebar({ current }: { current: OpenSpace | null }) {
  const me = useMe().data!
  const shell = useShell()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { pathname } = useLocation()
  const spaces = useQuery({ queryKey: ['spaces'], queryFn: () => api.get<SpaceSummary[]>('/spaces') })
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(current ? [current.id] : []))

  // Arriving in a space opens it in the tree.
  useEffect(() => {
    if (current?.id) setExpanded((s) => (s.has(current.id) ? s : new Set(s).add(current.id)))
  }, [current?.id])

  const toggle = (id: string, open: boolean) =>
    setExpanded((s) => {
      const next = new Set(s)
      if (open) next.add(id)
      else next.delete(id)
      return next
    })

  return (
    <Sidebar collapsible="offcanvas">
      <SidebarHeader className="gap-1 pb-0">
        <SidebarMenu>
          {/* The account, and beside it the sidebar's toggle. */}
          <SidebarMenuItem className="flex items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger render={<SidebarMenuButton className="h-9 min-w-0 flex-1 data-popup-open:bg-sidebar-accent" />}>
                <FolioMark className="size-6" />
                <span className="min-w-0 flex-1 truncate font-semibold tracking-tight">Artifacts</span>
                <ChevronsUpDown className="ml-auto size-3.5 text-muted-foreground" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-60">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="flex items-center gap-2 py-1.5">
                    <Avatar className="size-7">
                      <AvatarFallback style={{ background: me.color, color: 'white' }} className="text-[11px] font-medium">{initials(me.name)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-foreground">{me.name}</div>
                      <div className="truncate text-xs font-normal text-muted-foreground">{me.email}</div>
                    </div>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate('/settings')}>
                  <Settings /> Settings
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate('/toolkit')}>
                  <Blocks /> Tool kit
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={async () => {
                    await api.post('/auth/logout')
                    forgetAnalyticsPerson()
                    queryClient.clear()
                    navigate('/login')
                  }}
                >
                  <LogOut /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <SidebarTrigger className="shrink-0 text-muted-foreground" />
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={shell.search} className="text-muted-foreground">
              <Search />
              <span>Search</span>
              <Kbd className="ml-auto">⌘K</Kbd>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton render={<Link to="/home" />} isActive={pathname === '/home'}>
              <Home />
              <span>Home</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton render={<Link to="/settings#agents" />} isActive={pathname === '/settings'}>
              <Bot />
              <span>Agents</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton render={<Link to="/toolkit" />} isActive={pathname === '/toolkit'}>
              <Blocks />
              <span>Tool kit</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton render={<Link to="/data" />} isActive={pathname === '/data'}>
              <Database />
              <span>Data</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Spaces</SidebarGroupLabel>
          <SidebarGroupAction title="New space" onClick={shell.newSpace}>
            <Plus />
            <span className="sr-only">New space</span>
          </SidebarGroupAction>
          <SidebarGroupContent>
            <SidebarMenu>
              {spaces.isPending &&
                [0, 1, 2].map((i) => (
                  <SidebarMenuItem key={i}>
                    <SidebarMenuSkeleton showIcon />
                  </SidebarMenuItem>
                ))}
              {spaces.data?.map((s) => (
                <SpaceTree key={s.id} space={s} open={expanded.has(s.id)} onOpenChange={(o) => toggle(s.id, o)} current={current} />
              ))}
              {spaces.isSuccess && !spaces.data.length && (
                <li className="px-2 py-1.5 text-xs text-muted-foreground">No spaces yet. Use + to start one, or ask your agent.</li>
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton render={<Link to="/settings" />} size="lg" className="gap-2.5">
              <Avatar className="size-7">
                <AvatarFallback style={{ background: me.color, color: 'white' }} className="text-[11px] font-medium">{initials(me.name)}</AvatarFallback>
              </Avatar>
              <div className="grid min-w-0 flex-1 leading-tight">
                <span className="truncate text-[13px] font-medium">{me.name}</span>
                <span className="truncate text-xs text-muted-foreground">{me.email}</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
