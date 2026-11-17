/**
 * Data: the files a person keeps in Artifacts to work on. They are the person's, not a space's: a workflow in any of
 * their spaces puts them in its runs' computer (its VM tab picks them). Here people add files (the button, or dropped
 * on the page), see which workflows use each, download and delete them.
 */
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, File, FileArchive, FileImage, FileSpreadsheet, FileText, Loader2, Search, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { AppShell } from '@/components/shell/AppShell'
import { TopBar } from '@/components/shell/TopBar'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { api, type DataFile } from '@/lib/api'
import { addToData, fileSize } from '@/lib/data'
import { timeAgo } from '@/lib/format'
import { cn } from '@/lib/utils'

export function DataPage() {
  return (
    <AppShell>
      <Data />
    </AppShell>
  )
}

const icon = (type: string, name: string) => {
  if (type.startsWith('image/')) return FileImage
  if (/csv|spreadsheet|excel/.test(type) || /\.(csv|tsv|xlsx?|parquet)$/i.test(name)) return FileSpreadsheet
  if (/zip|tar|gzip|compressed/.test(type)) return FileArchive
  if (type.startsWith('text/') || /json|xml|pdf|markdown/.test(type)) return FileText
  return File
}

function Data() {
  const queryClient = useQueryClient()
  const data = useQuery({ queryKey: ['data'], queryFn: () => api.get<{ files: DataFile[] }>('/data') })
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState<{ done: number; of: number } | null>(null)
  const [over, setOver] = useState(false)
  const files = data.data?.files ?? []
  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    return files.filter((f) => words.every((w) => f.name.toLowerCase().includes(w)))
  }, [files, query])
  const total = files.reduce((n, f) => n + f.size, 0)

  async function add(chosen: File[]) {
    if (!chosen.length || adding) return
    setAdding({ done: 0, of: chosen.length })
    try {
      const added = await addToData(chosen, (done) => setAdding({ done, of: chosen.length }))
      toast.success(added.length === 1 ? `${added[0].name} is in Data` : `${added.length} files are in Data`)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setAdding(null)
      await queryClient.invalidateQueries({ queryKey: ['data'] })
    }
  }

  async function remove(f: DataFile) {
    const used = f.usedBy.length
    if (!confirm(`Delete “${f.name}”?${used ? ` ${used === 1 ? 'The workflow' : `The ${used} workflows`} using it will no longer put it in their runs' computer.` : ''}`)) return
    try {
      await api.del(`/data/${f.id}`)
      toast.success(`${f.name} is deleted`)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['data'] })
    }
  }

  return (
    <>
      <TopBar>
        <span className="font-medium">Data</span>
      </TopBar>
      <div
        className="min-h-0 flex-1 overflow-y-auto"
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true) } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false) }}
        onDrop={(e) => { e.preventDefault(); setOver(false); void add([...e.dataTransfer.files]) }}
      >
        <div className="mx-auto w-full max-w-5xl px-8 pt-10 pb-16">
          <h1 className="text-[22px] font-semibold tracking-tight">Data</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Your files, for your workflows in any space. Pick them in a workflow's VM tab: each run copies them into its computer, in files/ of the run's folder, where its Agents read and process them.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search files" className="pl-8" aria-label="Search files" />
            </div>
            <label className={cn('inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90', adding && 'pointer-events-none opacity-70')}>
              {adding ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
              {adding ? `Uploading ${adding.done + 1 > adding.of ? adding.of : adding.done + 1} of ${adding.of}…` : 'Upload files'}
              <input type="file" multiple className="hidden" aria-label="Upload files" disabled={!!adding} onChange={(e) => { const chosen = [...(e.target.files ?? [])]; e.target.value = ''; void add(chosen) }} />
            </label>
          </div>

          <h2 className="mt-6 text-[13px] font-medium text-muted-foreground">
            Files {data.data ? <span className="tabular-nums">· {files.length}{files.length ? ` · ${fileSize(total)}` : ''}</span> : null}
          </h2>
          <div className={cn('mt-3 rounded-xl border transition-colors', over && 'border-primary bg-primary/5')}>
            {data.isPending ? (
              <div className="space-y-2 p-3">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
            ) : data.isError ? (
              <p className="p-6 text-sm text-destructive">{(data.error as Error).message}</p>
            ) : !files.length ? (
              <div className="flex flex-col items-center gap-1 px-6 py-14 text-center">
                <Upload className="size-5 text-muted-foreground" />
                <p className="mt-1 text-sm font-medium">No files yet</p>
                <p className="text-sm text-muted-foreground">Upload files, or drop them here.</p>
              </div>
            ) : !shown.length ? (
              <p className="px-6 py-10 text-center text-sm text-muted-foreground">No file matches.</p>
            ) : (
              <table className="w-full table-fixed text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Name</th>
                    <th className="w-24 px-3 py-2 font-medium">Size</th>
                    <th className="w-32 px-3 py-2 font-medium">Added</th>
                    <th className="w-[30%] px-3 py-2 font-medium">Used in</th>
                    <th className="w-20 px-3 py-2"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((f) => {
                    const Icon = icon(f.type, f.name)
                    return (
                      <tr key={f.id} className="border-b last:border-b-0 hover:bg-muted/40">
                        <td className="px-3 py-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <Icon className="size-4 shrink-0 text-muted-foreground" />
                            <span className="truncate" title={f.name}>{f.name}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2 text-muted-foreground tabular-nums">{fileSize(f.size)}</td>
                        <td className="px-3 py-2 text-muted-foreground">{timeAgo(f.createdAt)}</td>
                        <td className="px-3 py-2">
                          {f.usedBy.length ? (
                            <div className="flex min-w-0 flex-wrap gap-x-2 gap-y-0.5">
                              {f.usedBy.map((w) => (
                                <Link key={w.id} to={`/s/${w.spaceId}/${w.id}`} className="max-w-full truncate text-foreground underline-offset-2 hover:underline" title={w.title}>{w.title}</Link>
                              ))}
                            </div>
                          ) : <span className="text-muted-foreground">Not used</span>}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex justify-end gap-0.5">
                            <a href={`/api/data/${f.id}`} download={f.name} className={buttonVariants({ variant: 'ghost', size: 'icon-sm' })} aria-label={`Download ${f.name}`} title="Download"><Download className="size-3.5" /></a>
                            <Button variant="ghost" size="icon-sm" aria-label={`Delete ${f.name}`} title="Delete" onClick={() => void remove(f)}><Trash2 className="size-3.5" /></Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">Up to 25 MB a file.</p>
        </div>
      </div>
    </>
  )
}
