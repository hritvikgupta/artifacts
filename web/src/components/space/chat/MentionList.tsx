import { forwardRef, useEffect, useImperativeHandle, useState } from 'react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { AgentAvatar } from '@/components/space/AgentAvatar'
import type { AgentStatus } from '@/lib/api'
import { initials } from '@/lib/format'
import { cn } from '@/lib/utils'

/** Someone the composer can @mention: a person or an agent in the space. */
export type Candidate = { id: string; kind: 'user' | 'agent'; label: string; detail: string; color?: string; status?: AgentStatus }

export type MentionListHandle = { onKeyDown: (event: KeyboardEvent) => boolean }

/** The list under "@": arrow keys move, Enter or Tab picks, Escape closes. */
export const MentionList = forwardRef<MentionListHandle, { items: Candidate[]; command: (c: { id: string; label: string }) => void }>(
  function MentionList({ items, command }, ref) {
    const [index, setIndex] = useState(0)
    useEffect(() => setIndex(0), [items])
    const pick = (i: number) => {
      const c = items[i]
      if (c) command({ id: `${c.kind}:${c.id}`, label: c.label })
    }
    useImperativeHandle(ref, () => ({
      onKeyDown: (event) => {
        if (!items.length) return false
        if (event.key === 'ArrowDown') return setIndex((i) => (i + 1) % items.length), true
        if (event.key === 'ArrowUp') return setIndex((i) => (i - 1 + items.length) % items.length), true
        if (event.key === 'Enter' || event.key === 'Tab') return pick(index), true
        return false
      },
    }))

    if (!items.length) return <div className="w-64 rounded-lg border bg-popover px-3 py-2 text-[13px] text-muted-foreground shadow-md">No one by that name here</div>
    return (
      <div role="listbox" className="w-64 overflow-hidden rounded-lg border bg-popover p-1 shadow-md">
        {items.map((c, i) => (
          <button
            key={`${c.kind}:${c.id}`}
            type="button"
            role="option"
            aria-selected={i === index}
            onMouseEnter={() => setIndex(i)}
            onMouseDown={(e) => {
              e.preventDefault()
              pick(i)
            }}
            className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px]', i === index && 'bg-accent')}
          >
            {c.kind === 'agent' ? (
              <AgentAvatar status={c.status} className="size-6" />
            ) : (
              <Avatar className="size-6">
                <AvatarFallback style={{ background: c.color, color: 'white' }} className="text-[10px] font-medium">{initials(c.label)}</AvatarFallback>
              </Avatar>
            )}
            {/* Name over detail, so a long detail ("Artifacts agent · works with your access") wraps instead of pushing the name out. */}
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{c.label}</span>
              <span className="line-clamp-2 text-xs text-muted-foreground">{c.detail}</span>
            </span>
          </button>
        ))}
      </div>
    )
  },
)
