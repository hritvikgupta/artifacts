import { useEffect, useState } from 'react'
import type { HocuspocusProvider } from '@hocuspocus/provider'
import { Skeleton } from '@/components/ui/skeleton'
import type { Item, Role, Thread, User } from '@/lib/api'
import { openChannel } from '@/lib/collab'
import type { CommentDraft } from './CommentsPanel'
import { type CodeSelection, CodeWorkspace } from './code/CodeWorkspace'

export type CodeViewProps = {
  item: Item
  role: Role
  me: User
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string | null) => void
  onStartComment: (draft: CommentDraft) => void
  onSelection: (sel: CodeSelection | null) => void
}

/** Opens a code item's (or a page's) live channel; children render once the first sync has arrived. */
export function useCodeChannel(itemId: string) {
  const [state, setState] = useState<{ provider: HocuspocusProvider; synced: boolean } | null>(null)
  useEffect(() => {
    const provider = openChannel(`code.${itemId}`, { onSynced: () => setState((s) => (s ? { ...s, synced: true } : s)) })
    setState({ provider, synced: false })
    return () => {
      provider.destroy()
      setState(null)
    }
  }, [itemId])
  return state?.synced ? state.provider : null
}

export const CodeLoading = () => (
  <div className="grid h-full" style={{ gridTemplateColumns: '15rem minmax(0,1fr)' }}>
    <div className="space-y-2 border-r p-3">
      <Skeleton className="h-5 w-3/4" />
      <Skeleton className="h-5 w-2/3" />
    </div>
    <div className="space-y-2 p-4">
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-1/3" />
    </div>
  </div>
)

/** A code item: its files in a live code editor, comments on lines, and History with each version's diff. */
export function CodeView(props: CodeViewProps) {
  const provider = useCodeChannel(props.item.id)
  if (!provider) return <CodeLoading />
  return <CodeWorkspace {...props} provider={provider} />
}
