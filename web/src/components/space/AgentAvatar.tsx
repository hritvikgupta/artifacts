import { Bot } from 'lucide-react'
import type { AgentStatus } from '@/lib/api'
import { cn } from '@/lib/utils'

const DOT: Record<AgentStatus, string> = {
  working: 'bg-amber-500 animate-pulse',
  online: 'bg-emerald-500',
  active: 'bg-emerald-500',
  offline: 'bg-zinc-300',
}

/** An agent's face: a violet square with a bot, and a dot for where it is (working, online, offline). */
export function AgentAvatar({ status, className, ring = false }: { status?: AgentStatus; className?: string; ring?: boolean }) {
  return (
    <span className={cn('relative inline-grid size-7 shrink-0 place-items-center rounded-lg bg-violet-100 text-violet-700', ring && 'ring-2 ring-background', className)}>
      <Bot className="size-[60%]" />
      {status && <span className={cn('absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-background', DOT[status])} />}
    </span>
  )
}
