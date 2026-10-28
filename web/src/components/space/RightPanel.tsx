import type { ReactNode } from 'react'
import { MessageSquare, MessagesSquare, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type PanelTab = 'comments' | 'chat'

/**
 * The right side of a space: Comments (on the item open) and the space's Chat, one at a time. No
 * Chat for people given only an item: the chat is the space's.
 */
export function RightPanel({ tab, onTab, onClose, comments, chat = true, children }: {
  tab: PanelTab
  onTab: (tab: PanelTab) => void
  onClose: () => void
  comments: number
  chat?: boolean
  children: ReactNode
}) {
  const Tab = ({ id, icon, label, count }: { id: PanelTab; icon: ReactNode; label: string; count?: number }) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => onTab(id)}
      className={cn(
        'relative flex h-12 items-center gap-1.5 px-1 text-[13px] font-medium transition-colors [&>svg]:size-4',
        tab === id ? 'text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full after:bg-foreground' : 'text-muted-foreground hover:text-foreground',
      )}
    >
      {icon}
      {label}
      {count ? <span className="rounded-full bg-muted px-1.5 text-[11px] leading-4 tabular-nums">{count}</span> : null}
    </button>
  )
  return (
    <aside className="flex h-full min-h-0 flex-col border-l bg-muted/20">
      <div className="flex shrink-0 items-center gap-4 border-b px-3" role="tablist">
        <Tab id="comments" icon={<MessageSquare />} label="Comments" count={comments || undefined} />
        {chat && <Tab id="chat" icon={<MessagesSquare />} label="Chat" />}
        <Button size="icon-xs" variant="ghost" className="ml-auto text-muted-foreground" aria-label="Close panel" onClick={onClose}>
          <X />
        </Button>
      </div>
      {children}
    </aside>
  )
}
