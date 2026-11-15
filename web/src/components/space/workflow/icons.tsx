/**
 * The icons of the workflow blocks: one set (lucide, the app's own icons), drawn alike on the canvas cards,
 * in the Toolbar, in the panel and in the list of values. BLOCK_ICONS maps a block's `icon` name
 * (shared/workflow-blocks, Sim's names) to its icon; BlockGlyph draws one on its block's colour.
 */
import type { ComponentType, CSSProperties } from 'react'
import { Blocks, Bot, CalendarClock, Gauge, GitBranch, Play, Reply, Rss, Signpost, StickyNote, Timer, UserCheck, Variable, Webhook, Workflow } from 'lucide-react'
import { cn } from '@/lib/utils'

export const BLOCK_ICONS: Record<string, ComponentType<{ className?: string; strokeWidth?: number }>> = {
  StartIcon: Play,
  Webhook,
  RssIcon: Rss,
  AppIcon: Blocks,
  Clock: CalendarClock,
  AgentIcon: Bot,
  ConditionalIcon: GitBranch,
  ConnectIcon: Signpost,
  ChartBarIcon: Gauge,
  WorkflowIcon: Workflow,
  HumanInTheLoopIcon: UserCheck,
  VariableIcon: Variable,
  CirclePause: Timer,
  ResponseIcon: Reply,
  NoteIcon: StickyNote,
}

/**
 * A block's icon on a soft square of its colour (the icon in that colour, the square a light tint of it,
 * with a hairline of it): the same in light and dark. An App block shows its app's logo.
 */
export function BlockGlyph({ icon, color, app, size = 'md', className }: { icon: string; color: string; app?: string; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const box = size === 'sm' ? 'size-4 rounded-[5px]' : size === 'lg' ? 'size-8 rounded-[9px]' : 'size-7 rounded-lg'
  const glyph = size === 'sm' ? 'size-2.5' : size === 'lg' ? 'size-[17px]' : 'size-[15px]'
  if (app)
    return (
      <span className={cn('grid shrink-0 place-items-center border border-border bg-white', box, className)}>
        <img src={`/apps/${app}.svg`} alt="" className={glyph} />
      </span>
    )
  const Icon = BLOCK_ICONS[icon] ?? Blocks
  const tint: CSSProperties = { color, background: `color-mix(in oklab, ${color} 13%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${color} 24%, transparent)` }
  return (
    <span className={cn('grid shrink-0 place-items-center', box, className)} style={tint}>
      <Icon className={glyph} strokeWidth={size === 'sm' ? 2.25 : 2} />
    </span>
  )
}
