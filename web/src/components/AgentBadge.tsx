import { Bot } from 'lucide-react'
import { cn } from '@/lib/utils'

/** Marks something an agent did, so people can tell agent work from human work at a glance. */
export function AgentBadge({ name, className }: { name: string; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-medium text-violet-700 ring-1 ring-violet-200 ring-inset', className)}>
      <Bot className="size-3" />
      {name}
    </span>
  )
}
