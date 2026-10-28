import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LanguageDescription, syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { unifiedMergeView } from '@codemirror/merge'
import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, lineNumbers } from '@codemirror/view'
import { RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { AgentBadge } from '@/components/AgentBadge'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import { api, type CodeChange, type CodeVersion } from '@/lib/api'
import { timeAgo } from '@/lib/format'
import { cn } from '@/lib/utils'

const diffTheme = EditorView.theme({
  '&': { fontSize: '13px', backgroundColor: 'var(--background)' },
  '.cm-scroller': { fontFamily: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace", lineHeight: '1.6' },
  '.cm-gutters': { backgroundColor: 'var(--background)', color: 'var(--muted-foreground)', borderRight: '1px solid var(--border)' },
  '.cm-collapsedLines': { fontFamily: 'var(--font-sans)', fontSize: '12px' },
})

/** One file's change as `git diff` shows it: removed lines red, added lines green, unchanged runs folded. */
function FileDiff({ change }: { change: CodeChange }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const language = new Compartment()
    const v = new EditorView({
      parent: box.current!,
      state: EditorState.create({
        doc: change.after ?? '',
        extensions: [
          lineNumbers(),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          diffTheme,
          language.of([]),
          unifiedMergeView({ original: change.before ?? '', mergeControls: false, gutter: true, collapseUnchanged: { margin: 3, minSize: 6 } }),
        ],
      }),
    })
    let cancelled = false
    LanguageDescription.matchFilename(languages, change.path.split('/').pop() ?? change.path)
      ?.load()
      .then((support) => !cancelled && v.dispatch({ effects: language.reconfigure(support) }))
      .catch(() => {})
    return () => {
      cancelled = true
      v.destroy()
    }
  }, [change])

  const status = change.before === null ? 'Added' : change.after === null ? 'Deleted' : 'Changed'
  return (
    <section className="overflow-hidden rounded-lg border">
      <header className="flex items-center gap-2 border-b bg-muted/40 px-3 py-2">
        <span className="truncate font-mono text-[12.5px]">{change.path}</span>
        <span
          className={cn(
            'rounded px-1.5 py-0.5 text-[11px] font-medium',
            status === 'Added' && 'bg-emerald-50 text-emerald-700',
            status === 'Deleted' && 'bg-red-50 text-red-700',
            status === 'Changed' && 'bg-muted text-muted-foreground',
          )}
        >
          {status}
        </span>
      </header>
      <div ref={box} />
    </section>
  )
}

type Props = { itemId: string; canEdit: boolean; onClose: () => void }

/** Every version of a code item, newest first; one chosen shows what it changed, and can be put back. */
export function CodeHistory({ itemId, canEdit, onClose }: Props) {
  const queryClient = useQueryClient()
  const versions = useQuery({
    queryKey: ['code-versions', itemId],
    queryFn: () => api.get<CodeVersion[]>(`/items/${itemId}/code/versions`),
    refetchInterval: 5000,
  })
  const list = versions.data ?? []
  const [picked, setPicked] = useState<number | null>(null)
  const index = Math.max(0, list.findIndex((v) => v.version === picked))
  const current = list[index]
  // What a version changed: from the version before it (none before the first: everything is added).
  const from = list[index + 1]?.version ?? 0
  const changes = useQuery({
    // The latest version grows while its author keeps typing; its time says when it last did.
    queryKey: ['code-compare', itemId, from, current?.version, current?.created_at],
    queryFn: () => api.get<{ files: CodeChange[] }>(`/items/${itemId}/code/compare?from=${from}&to=${current!.version}`),
    enabled: !!current,
    staleTime: Infinity,
  })
  const [restoring, setRestoring] = useState(false)

  async function restore(version: number) {
    setRestoring(true)
    try {
      const out = await api.post<{ version: number | null }>(`/items/${itemId}/code/restore`, { version })
      toast(out.version === null ? `The files are already as they were in version ${version}.` : `Put back version ${version} as version ${out.version}`)
      setPicked(null)
      await queryClient.invalidateQueries({ queryKey: ['code-versions', itemId] })
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setRestoring(false)
    }
  }

  return (
    <div className="grid h-full min-h-0" style={{ gridTemplateColumns: '18rem minmax(0,1fr)' }}>
      <div className="flex min-h-0 flex-col border-r">
        <div className="flex h-10 shrink-0 items-center justify-between border-b px-3">
          <span className="text-[13px] font-medium">History</span>
          <Button size="sm" variant="ghost" className="h-7 text-muted-foreground" onClick={onClose}>
            Back to files
          </Button>
        </div>
        <ScrollArea className="min-h-0 flex-1">
          {versions.isPending ? (
            <div className="space-y-2 p-3">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : (
            <ol className="p-1.5">
              {list.map((v, i) => (
                <li key={v.version}>
                  <button
                    type="button"
                    onClick={() => setPicked(v.version)}
                    className={cn('w-full rounded-md px-2.5 py-2 text-left hover:bg-muted/60', i === index && 'bg-muted')}
                  >
                    <div className="line-clamp-2 text-[13px] font-medium">{v.message}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground">
                      <span className="tabular-nums">v{v.version}</span>
                      <span>·</span>
                      {v.agent ? <AgentBadge name={v.agent} /> : <span className="truncate">{v.by}</span>}
                      <span>·</span>
                      <span>{timeAgo(v.created_at)}</span>
                    </div>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </ScrollArea>
      </div>

      <div className="flex min-h-0 flex-col">
        {current && (
          <div className="flex h-10 shrink-0 items-center gap-3 border-b px-4">
            <span className="truncate text-[13px]">
              <span className="font-medium">Version {current.version}</span>
              <span className="text-muted-foreground"> · {current.changed.length === 1 ? '1 file changed' : `${current.changed.length} files changed`} · {current.by}</span>
            </span>
            {canEdit && index > 0 && (
              <Button size="sm" variant="outline" className="ml-auto h-7" disabled={restoring} onClick={() => restore(current.version)}>
                <RotateCcw /> Restore this version
              </Button>
            )}
            {index === 0 && <span className="ml-auto text-[12px] text-muted-foreground">Latest</span>}
          </div>
        )}
        <ScrollArea className="min-h-0 flex-1">
          <div className="space-y-4 p-4">
            {changes.isPending && current ? (
              <Skeleton className="h-40 w-full" />
            ) : changes.data?.files.length ? (
              changes.data.files.map((c) => <FileDiff key={`${current?.version}:${c.path}`} change={c} />)
            ) : (
              <p className="py-10 text-center text-[13px] text-muted-foreground">This version changed no files.</p>
            )}
          </div>
        </ScrollArea>
      </div>
    </div>
  )
}
