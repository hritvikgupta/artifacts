import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Awareness } from 'y-protocols/awareness'
import * as Y from 'yjs'
import { FileText } from 'lucide-react'
import { CodeEditor } from '@/components/space/code/CodeEditor'
import { Skeleton } from '@/components/ui/skeleton'
import { api, type DesignFrame } from '@/lib/api'
import { cn } from '@/lib/utils'
import { useSize } from './PublicPdf'

const noop = () => {}

/** A row of tabs (a spreadsheet's sheets, a design's boards). */
function TabRow({ tabs, at, onPick, className }: { tabs: string[]; at: number; onPick: (i: number) => void; className?: string }) {
  return (
    <div role="tablist" className={cn('flex shrink-0 gap-1 overflow-x-auto bg-background px-2 py-1.5 [scrollbar-width:none]', className)}>
      {tabs.map((t, i) => (
        <button
          key={t + i}
          type="button"
          role="tab"
          aria-selected={i === at}
          onClick={() => onPick(i)}
          className={cn('shrink-0 rounded-md px-3 py-1 text-[13px] font-medium whitespace-nowrap transition-colors', i === at ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground')}
        >
          {t}
        </button>
      ))}
    </div>
  )
}

/** A spreadsheet's sheets, each as GridCraft's web page of it: values as displayed, formatting, pictures and charts. */
export function PublicSheet({ source }: { source: string }) {
  const q = useQuery({ queryKey: ['public-sheet', source], queryFn: () => api.get<{ tabs: Array<{ name: string; html: string | null; error: string | null }> }>(`${source}/sheet`) })
  const [at, setAt] = useState(0)
  if (q.isPending) return <Skeleton className="m-6 h-[60%]" />
  if (q.isError) return <p className="p-8 text-sm text-muted-foreground">{(q.error as Error).message}</p>
  const tabs = q.data.tabs
  const tab = tabs[Math.min(at, tabs.length - 1)]
  return (
    <div className="flex h-full flex-col bg-white">
      {tab?.html ? (
        <iframe title={tab.name} srcDoc={tab.html.replace('<body>', '<body style="margin:16px">')} sandbox="" className="min-h-0 w-full flex-1 border-0 bg-white" />
      ) : (
        <p className="flex-1 p-8 text-sm text-muted-foreground">{tab?.error ?? 'This sheet is empty.'}</p>
      )}
      {tabs.length > 1 && <TabRow tabs={tabs.map((t) => t.name)} at={at} onPick={setAt} className="border-t" />}
    </div>
  )
}

/**
 * A design's published boards and views, one at a time: each drawn as its own page at its width
 * (a phone view at a phone's width), scaled down when the screen is narrower.
 */
export function PublicDesign({ source, base }: { source: string; base: string }) {
  const q = useQuery({ queryKey: ['public-design', source], queryFn: () => api.get<{ frames: DesignFrame[] }>(`${source}/design`) })
  const [at, setAt] = useState(0)
  const [box, { width }] = useSize<HTMLDivElement>()
  const frames = q.data?.frames ?? []
  const frame = frames[Math.min(at, frames.length - 1)]
  const scale = frame ? Math.min(1, (width - 32) / frame.width) : 1
  // A board shown at more than one width says which width each tab is.
  const widths = (path: string) => frames.filter((f) => f.path === path).length
  return (
    <div className="flex h-full flex-col">
      {frames.length > 1 && <TabRow tabs={frames.map((f) => (widths(f.path) > 1 ? `${f.title} · ${f.width} wide` : f.title))} at={at} onPick={setAt} className="border-b" />}
      <div ref={box} className="min-h-0 flex-1 overflow-auto bg-(--page)">
        {q.isError && <p className="p-8 text-sm text-muted-foreground">{(q.error as Error).message}</p>}
        {frame && width > 0 && (
          <div className="mx-auto my-4 overflow-hidden rounded-md bg-white shadow-[0_1px_3px_rgb(0_0_0/0.08),0_8px_24px_-12px_rgb(0_0_0/0.25)]" style={{ width: frame.width * scale, height: frame.height * scale }}>
            <iframe
              key={frame.key}
              title={frame.title}
              src={`${base}/design/page/${encodeURIComponent(frame.path)}`}
              sandbox=""
              className="origin-top-left border-0"
              style={{ width: frame.width, height: frame.height, transform: `scale(${scale})` }}
            />
          </div>
        )}
        {!q.isPending && !frames.length && <p className="p-8 text-sm text-muted-foreground">This design has nothing published yet.</p>}
      </div>
    </div>
  )
}

/** A file's text in CodeMirror, read-only (no one else's edits come in: it is the published copy). */
function ReadOnlyFile({ path, content }: { path: string; content: string }) {
  const { text, awareness } = useMemo(() => {
    const doc = new Y.Doc()
    const t = doc.getText('file')
    t.insert(0, content)
    return { text: t, awareness: new Awareness(doc) }
  }, [content])
  return <CodeEditor text={text} path={path} awareness={awareness} editable={false} threads={[]} changes={null} onSelection={noop} onThread={noop} />
}

/** A code item to read: its files on the left, the one open on the right. */
export function PublicCode({ source }: { source: string }) {
  const q = useQuery({ queryKey: ['public-code', source], queryFn: () => api.get<{ files: Record<string, string> }>(`${source}/code`) })
  const paths = useMemo(() => Object.keys(q.data?.files ?? {}).sort((a, b) => a.localeCompare(b)), [q.data])
  const [open, setOpen] = useState<string | null>(null)
  const current = open && paths.includes(open) ? open : (paths.find((p) => /^readme\.md$/i.test(p)) ?? paths[0])
  if (q.isPending) return <Skeleton className="m-6 h-[60%]" />
  if (q.isError) return <p className="p-8 text-sm text-muted-foreground">{(q.error as Error).message}</p>
  return (
    <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)] md:grid-cols-[15rem_minmax(0,1fr)] md:grid-rows-1">
      <nav aria-label="Files" className="max-h-40 overflow-y-auto border-b bg-muted/30 p-2 md:max-h-none md:border-r md:border-b-0">
        {paths.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => setOpen(p)}
            aria-current={p === current ? 'page' : undefined}
            className={cn('flex w-full items-center gap-2 rounded-md px-2 py-1 text-left font-mono text-[12.5px]', p === current ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground')}
          >
            <FileText className="size-3.5 shrink-0 opacity-60" />
            <span className="truncate">{p}</span>
          </button>
        ))}
      </nav>
      <div className="min-h-0 min-w-0">{current && <ReadOnlyFile key={current} path={current} content={q.data.files[current]} />}</div>
    </div>
  )
}

/** A working page, running in its own sandbox (never as Folio), filling the page. */
export function PublicWorkingPage({ base, title }: { base: string; title: string }) {
  return <iframe title={title} src={`${base}/page`} sandbox="allow-scripts allow-forms allow-popups allow-modals" className="size-full border-0 bg-white" />
}
