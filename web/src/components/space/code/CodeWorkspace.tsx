import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { HocuspocusProvider } from '@hocuspocus/provider'
import { Check, Eye, EyeOff, FilePlus2, FileText, Folder, History, MessageSquarePlus, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import * as Y from 'yjs'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { api, atLeast, type Item, type Role, type Thread, type User } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { CommentDraft } from '../CommentsPanel'
import { CodeEditor, type LineSelection, type LineThread } from './CodeEditor'
import { CodeHistory } from './CodeHistory'
import { attribute, authorLabel, type FileChanges } from './changes'

/** Lines of one file a comment would go on. */
export type CodeSelection = LineSelection & { path: string }

export const linesLabel = (s: { from: number; to: number }) => (s.from === s.to ? `line ${s.from}` : `lines ${s.from}–${s.to}`)

// The server's rules for a file's name (server/src/code/files.ts).
const PATH = /^[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/
const MAX_FILES = 200

function pathProblem(path: string, taken: string[]) {
  if (!path) return 'Give the file a name.'
  if (path.length > 200 || !PATH.test(path)) return 'Use letters, numbers, - _ . and / for folders (like src/app.js).'
  if (taken.includes(path)) return `There is already a file ${path}.`
  return null
}

/** Paths in folder order: a folder's files together, files at the top level first. */
const byFolder = (a: string, b: string) => {
  const da = a.includes('/') ? a.slice(0, a.lastIndexOf('/')) : ''
  const db = b.includes('/') ? b.slice(0, b.lastIndexOf('/')) : ''
  return da === db ? a.localeCompare(b) : da.localeCompare(db)
}

type Props = {
  item: Item
  role: Role
  me: User
  provider: HocuspocusProvider
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string | null) => void
  onStartComment: (draft: CommentDraft) => void
  onSelection: (sel: CodeSelection | null) => void
  /** Files that must stay (a page's index.html): they can't be renamed or deleted. */
  keep?: string[]
  /** The file to open first. */
  start?: string
}

/** A code item's files: the list, the open file in a live editor, and its History. */
export function CodeWorkspace({ item, role, me, provider, threads, activeThreadId, onFocusThread, onStartComment, onSelection, keep = [], start }: Props) {
  const canEdit = atLeast(role, 'edit')
  const canComment = atLeast(role, 'comment')
  const files = useMemo(() => provider.document.getMap<Y.Text>('files'), [provider])
  const awareness = provider.awareness!
  const [paths, setPaths] = useState(() => [...files.keys()].sort(byFolder))
  const [open, setOpen] = useState<string | null>(null)
  const [history, setHistory] = useState(false)
  const [selection, setSelection] = useState<LineSelection | null>(null)
  const [dialog, setDialog] = useState<{ mode: 'new' } | { mode: 'rename'; path: string } | null>(null)
  const [who, setWho] = useState<Map<string, Array<{ name: string; color: string }>>>(new Map())
  const [showChanges, setShowChanges] = useState(true)
  const queryClient = useQueryClient()

  useEffect(() => {
    const update = () => setPaths([...files.keys()].sort(byFolder))
    files.observe(update)
    return () => files.unobserve(update)
  }, [files])

  const current = open && paths.includes(open) ? open : start && paths.includes(start) ? start : paths[0] ?? null

  // What others changed since this person last had the file open, and which files have such changes.
  const changesQuery = useQuery({
    queryKey: ['code-changes', item.id, current],
    queryFn: () => api.get<FileChanges>(`/items/${item.id}/code/changes?path=${encodeURIComponent(current!)}`),
    enabled: !!current,
  })
  const unseen = useQuery({ queryKey: ['code-unseen', item.id], queryFn: () => api.get<{ paths: string[] }>(`/items/${item.id}/code/unseen`) })
  const attribution = useMemo(() => (changesQuery.data ? attribute(changesQuery.data) : null), [changesQuery.data])

  // Others' edits arrive live; once they are saved as a version (people's typing within a few
  // seconds, an agent's at once), the marks are drawn again from it.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const onRemote = (_: unknown, tr: Y.Transaction) => {
      if (tr.local) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ['code-changes', item.id] })
        void queryClient.invalidateQueries({ queryKey: ['code-unseen', item.id] })
      }, 2500)
    }
    files.observeDeep(onRemote)
    return () => {
      clearTimeout(timer)
      files.unobserveDeep(onRemote)
    }
  }, [files, item.id, queryClient])

  // Leaving a file (another file, History, the item, the tab) marks it seen up to the version last shown.
  const shownUpTo = useRef(new Map<string, number>())
  useEffect(() => {
    if (current && changesQuery.data) shownUpTo.current.set(current, changesQuery.data.latest)
  }, [current, changesQuery.data])
  const markSeen = useCallback(
    (path: string, beacon = false) => {
      const version = shownUpTo.current.get(path)
      if (version === undefined) return
      shownUpTo.current.delete(path)
      const url = `/items/${item.id}/code/seen`
      if (beacon) navigator.sendBeacon(`/api${url}`, new Blob([JSON.stringify({ path, version })], { type: 'application/json' }))
      else void api.post(url, { path, version }).then(() => queryClient.invalidateQueries({ queryKey: ['code-unseen', item.id] }))
    },
    [item.id, queryClient],
  )
  useEffect(() => {
    if (!current || history) return
    const onHide = () => markSeen(current, true)
    window.addEventListener('pagehide', onHide)
    return () => {
      window.removeEventListener('pagehide', onHide)
      markSeen(current)
    }
  }, [current, history, markSeen])

  // Everyone's name and colour on their cursor, and which file each person has open.
  useEffect(() => {
    awareness.setLocalStateField('user', { name: me.name, color: me.color, colorLight: `${me.color}33` })
  }, [awareness, me.name, me.color])
  useEffect(() => {
    awareness.setLocalStateField('file', history ? null : current)
  }, [awareness, current, history])
  useEffect(() => {
    const update = () => {
      const m = new Map<string, Array<{ name: string; color: string }>>()
      awareness.getStates().forEach((s, id) => {
        if (id === awareness.clientID || !s.file || !s.user) return
        m.set(s.file, [...(m.get(s.file) ?? []), s.user])
      })
      setWho(m)
    }
    update()
    awareness.on('change', update)
    return () => awareness.off('change', update)
  }, [awareness])

  // A comment chosen in the panel opens its file.
  const activeThread = threads.find((t) => t.id === activeThreadId)
  useEffect(() => {
    if (activeThread?.anchor.kind === 'lines' && paths.includes(activeThread.anchor.path)) {
      setHistory(false)
      setOpen(activeThread.anchor.path)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThread?.id])

  const fileThreads = useMemo<LineThread[]>(
    () =>
      threads.flatMap((t) =>
        !t.resolved && t.anchor.kind === 'lines' && t.anchor.path === current
          ? [{ id: t.id, from: t.anchor.from, to: t.anchor.to, quote: t.anchor.quote, active: t.id === activeThreadId }]
          : [],
      ),
    [threads, current, activeThreadId],
  )

  useEffect(() => {
    onSelection(current && selection && !history ? { path: current, ...selection } : null)
  }, [current, selection, history, onSelection])
  useEffect(() => () => onSelection(null), [onSelection])

  function comment() {
    if (!current || !selection) return
    onStartComment({ anchor: { kind: 'lines', path: current, from: selection.from, to: selection.to, quote: '' } })
  }

  function addFile(path: string) {
    if (paths.length >= MAX_FILES) return toast.error(`A code item holds up to ${MAX_FILES} files.`)
    files.set(path, new Y.Text(''))
    setOpen(path)
  }
  function renameFile(from: string, to: string) {
    provider.document.transact(() => {
      const text = files.get(from)?.toString() ?? ''
      files.delete(from)
      files.set(to, new Y.Text(text))
    })
    setOpen(to)
  }
  function deleteFile(path: string) {
    if (!confirm(`Delete ${path} for everyone? It stays in History.`)) return
    files.delete(path)
  }

  if (history) return <CodeHistory itemId={item.id} canEdit={canEdit} onClose={() => setHistory(false)} />

  let lastFolder = ''
  return (
    <div className="grid h-full min-h-0" style={{ gridTemplateColumns: '15rem minmax(0,1fr)' }}>
      <div className="flex min-h-0 flex-col border-r bg-muted/20">
        <div className="flex h-10 shrink-0 items-center justify-between border-b pr-1.5 pl-3">
          <span className="text-[13px] font-medium">Files</span>
          {canEdit && (
            <Button size="icon-sm" variant="ghost" className="text-muted-foreground" aria-label="New file" onClick={() => setDialog({ mode: 'new' })}>
              <FilePlus2 />
            </Button>
          )}
        </div>
        <ScrollArea className="min-h-0 flex-1">
          <ul className="p-1.5">
            {paths.map((path) => {
              const slash = path.lastIndexOf('/')
              const folder = slash < 0 ? '' : path.slice(0, slash)
              const showFolder = folder && folder !== lastFolder
              lastFolder = folder
              const depth = folder ? folder.split('/').length : 0
              const people = who.get(path) ?? []
              return (
                <li key={path}>
                  {showFolder && (
                    <div className="flex items-center gap-1.5 px-2 pt-2 pb-1 text-[12px] text-muted-foreground">
                      <Folder className="size-3.5 shrink-0" />
                      <span className="truncate">{folder}</span>
                    </div>
                  )}
                  <div
                    className={cn('group flex items-center rounded-md hover:bg-muted/70', path === current && 'bg-muted')}
                    style={{ paddingLeft: depth ? 12 : 0 }}
                  >
                    <button type="button" onClick={() => setOpen(path)} className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1.5 text-left text-[13px]">
                      <FileText className="size-3.5 shrink-0 text-muted-foreground" />
                      <span className={cn('truncate', unseen.data?.paths.includes(path) && path !== current && 'font-semibold')}>{slash < 0 ? path : path.slice(slash + 1)}</span>
                      {unseen.data?.paths.includes(path) && path !== current && (
                        <span className="shrink-0 rounded bg-sky-50 px-1 text-[10.5px] leading-4 font-medium text-sky-700 ring-1 ring-sky-200 ring-inset" title="Changed by others since you last opened it">
                          Changed
                        </span>
                      )}
                      {people.length > 0 && (
                        <span className="ml-auto flex shrink-0 -space-x-1" title={people.map((p) => p.name).join(', ')}>
                          {people.slice(0, 3).map((p, i) => (
                            <span key={i} className="size-2 rounded-full ring-2 ring-background" style={{ background: p.color }} />
                          ))}
                        </span>
                      )}
                    </button>
                    {canEdit && !keep.includes(path) && (
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={<Button size="icon-xs" variant="ghost" className="mr-1 text-muted-foreground opacity-0 group-hover:opacity-100 aria-expanded:opacity-100" aria-label={`More for ${path}`} />}
                        >
                          <MoreHorizontal />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-40">
                          <DropdownMenuItem onClick={() => setDialog({ mode: 'rename', path })}>
                            <Pencil /> Rename
                          </DropdownMenuItem>
                          <DropdownMenuItem variant="destructive" onClick={() => deleteFile(path)}>
                            <Trash2 /> Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </ScrollArea>
      </div>

      <div className="flex min-h-0 min-w-0 flex-col">
        <div className="flex h-10 shrink-0 items-center gap-2 border-b px-3">
          <span className="truncate font-mono text-[12.5px] text-muted-foreground">{current ?? 'No files'}</span>
          {!canEdit && <span className="shrink-0 rounded border px-1.5 text-[11px] leading-4 text-muted-foreground">Read only</span>}
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {canComment && current && selection && (
              <Button size="sm" variant="ghost" className="h-7 text-muted-foreground" onClick={comment}>
                <MessageSquarePlus /> Comment on {linesLabel(selection)}
              </Button>
            )}
            <Button size="sm" variant="ghost" className="h-7 text-muted-foreground" onClick={() => setHistory(true)}>
              <History /> History
            </Button>
          </div>
        </div>
        {attribution && (
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-muted/30 px-3 py-1.5 text-[12px] text-muted-foreground">
            <span>Changed since you last opened this file:</span>
            {attribution.authors.map((a) => (
              <span key={authorLabel(a)} className="inline-flex items-center gap-1.5 text-foreground">
                <span className="size-2.5 rounded-sm" style={{ background: a.color }} />
                {authorLabel(a)}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-red-200 ring-1 ring-red-300 ring-inset" /> removed
            </span>
            <div className="ml-auto flex items-center gap-1">
              <Button size="sm" variant="ghost" className="h-6 px-2 text-[12px] text-muted-foreground" onClick={() => setShowChanges((v) => !v)}>
                {showChanges ? <EyeOff /> : <Eye />} {showChanges ? 'Hide' : 'Show'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-6 px-2 text-[12px] text-muted-foreground"
                onClick={async () => {
                  if (!current || !changesQuery.data) return
                  await api.post(`/items/${item.id}/code/seen`, { path: current, version: changesQuery.data.latest })
                  await queryClient.invalidateQueries({ queryKey: ['code-changes', item.id, current] })
                  await queryClient.invalidateQueries({ queryKey: ['code-unseen', item.id] })
                }}
              >
                <Check /> Mark as seen
              </Button>
            </div>
          </div>
        )}
        <div className="min-h-0 flex-1">
          {current ? (
            <CodeEditor
              key={current}
              text={files.get(current)!}
              path={current}
              awareness={awareness}
              editable={canEdit}
              threads={fileThreads}
              changes={showChanges ? attribution : null}
              onSelection={setSelection}
              onThread={onFocusThread}
              select={activeThread?.resolved && activeThread.anchor.kind === 'lines' && activeThread.anchor.path === current ? { key: activeThread.id, from: activeThread.anchor.from, to: activeThread.anchor.to } : null}
            />
          ) : (
            <p className="py-16 text-center text-[13px] text-muted-foreground">There are no files yet.</p>
          )}
        </div>
      </div>

      <FileNameDialog
        key={dialog ? (dialog.mode === 'new' ? 'new' : dialog.path) : 'closed'}
        dialog={dialog}
        taken={paths}
        onClose={() => setDialog(null)}
        onDone={(name) => {
          if (dialog?.mode === 'rename') renameFile(dialog.path, name)
          else addFile(name)
          setDialog(null)
        }}
      />
    </div>
  )
}

function FileNameDialog({
  dialog, taken, onClose, onDone,
}: { dialog: { mode: 'new' } | { mode: 'rename'; path: string } | null; taken: string[]; onClose: () => void; onDone: (path: string) => void }) {
  const [name, setName] = useState(dialog?.mode === 'rename' ? dialog.path : '')
  const [tried, setTried] = useState(false)
  const problem = pathProblem(name.trim(), taken.filter((p) => dialog?.mode !== 'rename' || p !== dialog.path))
  const unchanged = dialog?.mode === 'rename' && name.trim() === dialog.path
  return (
    <Dialog open={!!dialog} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{dialog?.mode === 'rename' ? `Rename ${dialog.path}` : 'New file'}</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            setTried(true)
            if (unchanged) return onClose()
            if (!problem) onDone(name.trim())
          }}
          className="space-y-2"
        >
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="src/app.js" className="font-mono" aria-label="File name" />
          {tried && problem && !unchanged && <p className="text-[12.5px] text-destructive">{problem}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">{dialog?.mode === 'rename' ? 'Rename' : 'Create'}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
