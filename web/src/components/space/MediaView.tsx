/**
 * Media to review together, as on Frame.io: a video (the Video.js player, its neutral skin; YouTube and
 * Vimeo play from there), a sound (its waveform, drawn by wavesurfer.js from the Video.js audio element), or
 * a picture. Comments sit at a moment — their markers line a timeline under the player, and opening one
 * jumps there — or on a spot of a picture, as numbered pins. Beside the player: the chapters and the
 * transcript, in a panel that scrolls on its own, each line a jump to its moment; under it, the title and
 * description. The player measures the media's length once, for agents.
 */
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { usePlayer } from '@videojs/react'
import { Audio, AudioPlayer, NeutralAudioSkin } from '@videojs/react/audio'
import '@videojs/react/audio/neutral-skin.css'
import { VimeoVideo } from '@videojs/react/media/vimeo-video'
import { YouTubeVideo } from '@videojs/react/media/youtube-video'
import { NeutralVideoSkin, Video, VideoPlayer } from '@videojs/react/video'
import '@videojs/react/video/neutral-skin.css'
import { Clapperboard, Download, Film, Image as ImageIcon, Music, RefreshCw, Upload } from 'lucide-react'
import { toast } from 'sonner'
import WaveSurfer from 'wavesurfer.js'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { api, atLeast, type Item, type MediaData, type Role, type Thread } from '@/lib/api'
import { cn } from '@/lib/utils'

/** What a new comment would be on: the moment the player is at, or the spot clicked on the picture. */
export type MediaSelection = { kind: 'moment'; at: number } | { kind: 'spot'; x: number; y: number }

/** A moment as people read it: "1:23", or "1:02:03" past an hour. */
export function timeLabel(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}
const size = (bytes: number) => (bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)
/** The transcript as WebVTT, for the player's captions. */
function captions(cues: NonNullable<MediaData['transcript']>, duration?: number) {
  const stamp = (t: number) => new Date(Math.round(t * 1000)).toISOString().slice(11, 23)
  return `WEBVTT\n\n${cues.map((c, i) => `${stamp(c.at)} --> ${stamp(Math.max(c.end ?? cues[i + 1]?.at ?? duration ?? c.at + 5, c.at + 0.5))}\n${c.speaker ? `<v ${c.speaker}>` : ''}${c.text.replace(/-->/g, '→')}`).join('\n\n')}\n`
}

/** The player's time and actions, from inside a Video.js player (video or audio). */
function usePlayback() {
  const store = usePlayer() as unknown as { seek: (t: number) => void; pause: () => void }
  const currentTime = (usePlayer((s) => (s as { currentTime?: number }).currentTime) as number | undefined) ?? 0
  const duration = (usePlayer((s) => (s as { duration?: number }).duration) as number | undefined) ?? 0
  const paused = (usePlayer((s) => (s as { paused?: boolean }).paused) as boolean | undefined) ?? true
  return { store, currentTime, duration, paused }
}

export function MediaView({ item, role, threads, activeThreadId, onFocusThread, onSelection, render, onReady, source, initialAt }: {
  item: Item
  role: Role
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (selection: MediaSelection | null) => void
  /** Drawn for a screenshot: nothing to click, nothing playing. */
  render?: boolean
  onReady?: () => void
  /** On a public page: its published version (no comments, no changes). */
  source?: string
  /** A video's moment to show, in seconds (a screenshot of that frame). */
  initialAt?: number
}) {
  const d = item.data as MediaData
  const queryClient = useQueryClient()
  const canEdit = atLeast(role, 'edit') && !render && !source
  const open = threads.filter((t) => !t.resolved)
  const moments = open.filter((t): t is Thread & { anchor: { kind: 'moment'; at: number; label: string } } => t.anchor.kind === 'moment').sort((a, b) => a.anchor.at - b.anchor.at)
  const spots = open.filter((t): t is Thread & { anchor: { kind: 'spot'; x: number; y: number; label: string } } => t.anchor.kind === 'spot')
  // Where the open comment (or a chat message about a moment or spot, given as a closed one) points.
  const active = threads.find((t) => t.id === activeThreadId)?.anchor
  const activeAt = active?.kind === 'moment' ? active.at : null
  const activeSpot = active?.kind === 'spot' ? { x: active.x, y: active.y } : null
  const measured = useRef(false)
  const ready = useRef(false)
  const done = () => {
    if (!ready.current) (ready.current = true), onReady?.()
  }

  /** The length and size, saved once when the media first loads without them (editors; the server checks). */
  function measure(m: { duration?: number; width?: number; height?: number }) {
    if (source || measured.current) return
    const missing = (m.duration && !d.duration) || (m.width && !d.width)
    if (!missing) return
    measured.current = true
    void api.post(`/items/${item.id}/media/measure`, { ...(m.duration && Number.isFinite(m.duration) ? { duration: m.duration } : {}), ...(m.width ? { width: Math.round(m.width) } : {}), ...(m.height ? { height: Math.round(m.height) } : {}) }).catch(() => {})
  }

  async function upload(file: File) {
    const form = new FormData()
    form.append('file', file)
    const id = toast.loading(`Uploading ${file.name}…`)
    try {
      await api.post(`/items/${item.id}/media/file`, form)
      toast.success('Uploaded', { id })
      void queryClient.invalidateQueries({ queryKey: ['space', item.space_id] })
    } catch (err) {
      toast.error((err as Error).message, { id })
    }
  }

  // Nothing to show yet: an editor drops a file on it.
  useEffect(() => {
    if (!d.file && !d.embed) done()
  }) // eslint-disable-line react-hooks/exhaustive-deps

  if (!d.file && !d.embed) return <Empty canEdit={canEdit} onFile={upload} />

  const header = (
    <Header data={d} item={item} canEdit={canEdit} onReplace={upload} />
  )
  const about = <About item={item} data={d} canEdit={canEdit} />
  const side = d.chapters?.length || d.transcript?.length ? <Side data={d} /> : null

  if (d.kind === 'image' && d.file) {
    return (
      <Page header={header} render={render}>
        <Layout about={about}>
          <Picture
            url={d.file.url}
            spots={spots}
            canComment={!render && !source}
            activeThreadId={activeThreadId}
            activeSpot={activeSpot}
            onFocusThread={onFocusThread}
            onSelection={onSelection}
            onLoad={(w, h) => {
              measure({ width: w, height: h })
              done()
            }}
          />
        </Layout>
      </Page>
    )
  }

  const shared = { moments, chapters: d.chapters ?? [], knownDuration: d.duration, activeThreadId, activeAt, onFocusThread, onSelection: render || source ? null : onSelection }
  const track = d.transcript?.length ? <Track cues={d.transcript} duration={d.duration} /> : null

  if (d.kind === 'audio' && d.file) {
    return (
      <Page header={header} render={render}>
        <AudioPlayer>
          <Layout about={about} side={side}>
            <Waveform url={d.file.url} render={!!render} onReady={done} onMeasure={(duration) => measure({ duration })}>
              {(ref) => (
                <NeutralAudioSkin className="w-full">
                  <Audio ref={ref} src={d.file!.url} preload="metadata">
                    {track}
                  </Audio>
                </NeutralAudioSkin>
              )}
            </Waveform>
            <Moments {...shared} />
          </Layout>
        </AudioPlayer>
      </Page>
    )
  }

  const ratio = d.width && d.height ? `${d.width} / ${d.height}` : '16 / 9'
  return (
    <Page header={header} render={render}>
      <VideoPlayer>
        <Layout about={about} side={side}>
          <div className="overflow-hidden rounded-lg bg-black">
            <NeutralVideoSkin className="mx-auto max-h-[68vh] w-full" style={{ aspectRatio: ratio }}>
              {d.embed?.provider === 'youtube' ? (
                <YouTubeVideo src={d.embed.url} onLoadedMetadata={done} onError={done} />
              ) : d.embed?.provider === 'vimeo' ? (
                <VimeoVideo src={d.embed.url} onLoadedMetadata={done} onError={done} />
              ) : (
                <Video
                  src={d.file!.url}
                  playsInline
                  preload="metadata"
                  onLoadedMetadata={(e) => {
                    const v = e.currentTarget
                    measure({ duration: v.duration, width: v.videoWidth, height: v.videoHeight })
                    if (initialAt) v.currentTime = Math.min(initialAt, v.duration || initialAt)
                  }}
                  onLoadedData={(e) => !initialAt && (e.currentTarget.readyState >= 2 ? done() : undefined)}
                  onSeeked={() => initialAt !== undefined && done()}
                  onError={done}
                >
                  {track}
                </Video>
              )}
            </NeutralVideoSkin>
          </div>
          <Moments {...shared} />
        </Layout>
      </VideoPlayer>
    </Page>
  )
}

/** The page around the media: a centred column that scrolls. */
function Page({ header, render, children }: { header: ReactNode; render?: boolean; children: ReactNode }) {
  return (
    <div className={cn('@container overflow-y-auto bg-background', render ? 'h-svh' : 'h-full')}>
      <div className="mx-auto max-w-6xl px-5 pt-5 pb-16">
        {header}
        {children}
      </div>
    </div>
  )
}

/** What the file is (kind, name, size, length), its download, and for editors a new cut. */
function Header({ data: d, item, canEdit, onReplace }: { data: MediaData; item: Item; canEdit: boolean; onReplace: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const Icon = d.kind === 'audio' ? Music : d.kind === 'image' ? ImageIcon : Film
  return (
    <div className="mb-3 flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted-foreground">
      <Icon className="size-3.5 text-red-500" />
      <span className="font-medium text-foreground/80">{d.kind === 'audio' ? 'Audio' : d.kind === 'image' ? 'Picture' : 'Video'}</span>
      {d.file && (
        <>
          <span aria-hidden>·</span>
          <span className="max-w-64 truncate" title={d.file.name}>
            {d.file.name}
          </span>
          <span aria-hidden>·</span>
          <span>{size(d.file.size)}</span>
        </>
      )}
      {d.embed && (
        <>
          <span aria-hidden>·</span>
          <a href={d.embed.url} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
            {d.embed.provider === 'youtube' ? 'YouTube' : 'Vimeo'}
          </a>
        </>
      )}
      {d.duration && d.kind !== 'image' ? (
        <>
          <span aria-hidden>·</span>
          <span className="tabular-nums">{timeLabel(d.duration)}</span>
        </>
      ) : null}
      {d.width && d.height ? (
        <>
          <span aria-hidden>·</span>
          <span className="tabular-nums">
            {d.width}×{d.height}
          </span>
        </>
      ) : null}
      <div className="ml-auto flex items-center gap-1">
        {d.file && (
          <Button variant="ghost" size="sm" render={<a href={d.file.url} download={d.file.name} />} nativeButton={false}>
            <Download /> Download
          </Button>
        )}
        {canEdit && (
          <>
            <Button variant="ghost" size="sm" onClick={() => input.current?.click()} title={`A new file for ${item.title}; its comments stay at their times`}>
              <RefreshCw /> New version
            </Button>
            <input ref={input} type="file" accept="video/*,audio/*,image/*" hidden onChange={(e) => e.target.files?.[0] && onReplace(e.target.files[0])} />
          </>
        )}
      </div>
    </div>
  )
}

/** A media item with no file yet: an editor drops or picks one. */
function Empty({ canEdit, onFile }: { canEdit: boolean; onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <div className="grid h-full place-items-center p-6">
      <div
        onDragOver={(e) => {
          if (!canEdit) return
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          const f = e.dataTransfer.files[0]
          if (f && canEdit) onFile(f)
        }}
        className={cn('flex w-full max-w-lg flex-col items-center rounded-xl border border-dashed px-6 py-12 text-center', over && 'border-red-400 bg-red-50/50')}
      >
        <Clapperboard className="size-7 text-red-500" />
        <h3 className="mt-3 text-sm font-semibold">{canEdit ? 'Drop a video, a sound or a picture' : 'Nothing here yet'}</h3>
        <p className="mt-1 text-[13px] text-muted-foreground">{canEdit ? 'MP4, WebM or MOV; MP3, M4A, WAV or FLAC; PNG, JPEG or WebP — up to 100 MB. People comment at a moment of it, or on a spot.' : 'Someone who can edit adds the file.'}</p>
        {canEdit && (
          <>
            <Button size="sm" className="mt-4" onClick={() => input.current?.click()}>
              <Upload /> Choose a file
            </Button>
            <input ref={input} type="file" accept="video/*,audio/*,image/*" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </>
        )}
      </div>
    </div>
  )
}

/** The transcript as the player's captions track. */
function Track({ cues, duration }: { cues: NonNullable<MediaData['transcript']>; duration?: number }) {
  const url = useMemo(() => URL.createObjectURL(new Blob([captions(cues, duration)], { type: 'text/vtt' })), [cues, duration])
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  return <track kind="captions" src={url} srcLang="en" label="Transcript" />
}

/** A sound's waveform, drawn from the Video.js audio element (which plays it). */
function Waveform({ url, render, onReady, onMeasure, children }: { url: string; render: boolean; onReady: () => void; onMeasure: (duration: number) => void; children: (ref: (el: HTMLAudioElement | null) => void) => ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null)
  useEffect(() => {
    if (!box.current || !audio) return
    const css = getComputedStyle(document.documentElement)
    const ws = WaveSurfer.create({
      container: box.current,
      media: audio,
      url,
      height: 88,
      barWidth: 2,
      barGap: 2,
      barRadius: 2,
      normalize: true,
      waveColor: css.getPropertyValue('--muted-foreground').trim() || '#999',
      progressColor: css.getPropertyValue('--foreground').trim() || '#111',
      cursorColor: 'transparent',
      dragToSeek: !render,
      interact: !render,
    })
    ws.on('ready', (duration) => {
      onMeasure(duration)
      onReady()
    })
    ws.on('error', onReady)
    return () => ws.destroy()
  }, [audio, url]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="rounded-lg border bg-card p-4">
      <div ref={box} className="w-full" />
      <div className="mt-3">{children(setAudio)}</div>
    </div>
  )
}

/**
 * The comments' timeline under the player: a marker per comment at its moment (a click jumps there and opens
 * it), the chapters as ticks, and the playhead. Inside a player, it also reports the moment a new comment
 * would be at, and jumps to the comment opened in the panel.
 */
function Moments({ moments, chapters, knownDuration, activeThreadId, activeAt, onFocusThread, onSelection }: {
  moments: Array<Thread & { anchor: { kind: 'moment'; at: number; label: string } }>
  chapters: NonNullable<MediaData['chapters']>
  knownDuration?: number
  activeThreadId: string | null
  /** The moment of the comment (or chat message) opened, in seconds. */
  activeAt: number | null
  onFocusThread: (id: string) => void
  onSelection: ((s: MediaSelection | null) => void) | null
}) {
  const { store, currentTime, duration: live, paused } = usePlayback()
  const duration = live || knownDuration || 0
  const second = Math.floor(currentTime)
  // A new comment is at the second the player is on.
  useEffect(() => {
    onSelection?.({ kind: 'moment', at: second })
  }, [second, onSelection])
  // A comment opened in the panel: the player goes to its moment and waits there.
  useEffect(() => {
    if (activeAt === null) return
    store.seek(activeAt)
    store.pause()
  }, [activeThreadId]) // eslint-disable-line react-hooks/exhaustive-deps
  const pct = (t: number) => `${duration ? Math.min(100, (t / duration) * 100) : 0}%`
  if (!duration) return <div className="h-10" />
  return (
    <div className="mt-2">
      <div className="relative h-9" aria-label="Comments along the media">
        <div className="absolute inset-x-0 top-1/2 h-px bg-border" />
        {chapters.map((c) => (
          <button key={c.at} type="button" title={`${timeLabel(c.at)} · ${c.title}`} onClick={() => store.seek(c.at)} className="absolute top-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/25 hover:bg-foreground/60" style={{ left: pct(c.at) }} />
        ))}
        <div aria-hidden data-media-playhead data-paused={(paused && currentTime > 0) || undefined} className={cn('absolute top-1/2 h-4 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500', !paused && 'transition-[left] duration-300 ease-linear')} style={{ left: pct(currentTime) }} />
        {moments.map((t) => {
          const who = t.comments[0]?.author
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                store.seek(t.anchor.at)
                store.pause()
                onFocusThread(t.id)
              }}
              title={`${t.anchor.label} · ${who?.name ?? ''}: ${t.comments[0]?.body ?? ''}`}
              aria-label={`Open the comment at ${t.anchor.label}`}
              className={cn('absolute top-1/2 grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-[10px] font-semibold text-white ring-2 ring-background transition-transform hover:scale-110', t.id === activeThreadId && 'scale-110 ring-amber-300')}
              style={{ left: pct(t.anchor.at), background: who?.color ?? 'var(--muted-foreground)' }}
            >
              {(who?.name ?? '?').slice(0, 1).toUpperCase()}
            </button>
          )
        })}
      </div>
      <div className="flex justify-between gap-3 text-[11px] text-muted-foreground tabular-nums">
        <span>{moments.length ? `${moments.length} ${moments.length === 1 ? 'comment' : 'comments'} on the timeline` : 'Pause where you mean, then comment at that moment'}</span>
        <span className="shrink-0">
          {timeLabel(currentTime)} / {timeLabel(duration)}
        </span>
      </div>
    </div>
  )
}

/**
 * The player, with the chapters and transcript beside it in a panel as tall as the player (under it, at a
 * set height, on a narrow page), and the title and description under the player. However long the media
 * runs, its lines scroll inside the panel, not the page.
 */
function Layout({ about, side, children }: { about: ReactNode; side?: ReactNode; children: ReactNode }) {
  return (
    <div className={cn('grid grid-cols-1 gap-6', side && '@5xl:grid-cols-[minmax(0,1fr)_22rem]')}>
      <div className="min-w-0">{children}</div>
      {about}
      {side}
    </div>
  )
}

/** The title, and the description (editors write it in place). */
function About({ item, data: d, canEdit }: { item: Item; data: MediaData; canEdit: boolean }) {
  const [draft, setDraft] = useState(d.description ?? '')
  useEffect(() => setDraft(d.description ?? ''), [d.description])
  return (
    <div className="min-w-0 @5xl:col-start-1 @5xl:row-start-2">
      <h1 className="text-xl leading-tight font-semibold tracking-tight">{item.title}</h1>
      {canEdit ? (
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => draft.trim() !== (d.description ?? '') && void api.patch(`/items/${item.id}/media`, { description: draft.trim() }).catch((err) => toast.error((err as Error).message))}
          placeholder="Add a description: what this is, which version, what you want back"
          aria-label="Description"
          rows={1}
          className="mt-1.5 -ml-2 min-h-0 w-[calc(100%+1rem)] resize-none border-transparent bg-transparent px-2 py-1 text-[14px] leading-relaxed text-muted-foreground shadow-none [field-sizing:content] hover:bg-muted/50 focus-visible:border-input focus-visible:bg-background dark:bg-transparent"
        />
      ) : (
        d.description && <p className="mt-2 text-[14px] leading-relaxed whitespace-pre-wrap text-muted-foreground">{d.description}</p>
      )}
    </div>
  )
}

/** The chapters and the transcript, a tab each, every line a jump to its moment. */
function Side({ data: d }: { data: MediaData }) {
  const chapters = d.chapters ?? []
  const cues = d.transcript ?? []
  return (
    <div className="min-w-0 @5xl:relative @5xl:col-start-2 @5xl:row-start-1 @5xl:min-h-80">
      <Tabs defaultValue={chapters.length ? 'chapters' : 'transcript'} className="flex max-h-96 flex-col gap-0 overflow-hidden rounded-lg border bg-card @5xl:absolute @5xl:inset-0 @5xl:max-h-none">
        <div className="shrink-0 border-b p-2">
          {chapters.length && cues.length ? (
            <TabsList className="w-full">
              <TabsTrigger value="chapters">Chapters</TabsTrigger>
              <TabsTrigger value="transcript">Transcript</TabsTrigger>
            </TabsList>
          ) : (
            <h2 className="px-2 py-1 text-[13px] font-semibold">{chapters.length ? 'Chapters' : 'Transcript'}</h2>
          )}
        </div>
        {chapters.length ? (
          <TabsContent value="chapters" className="flex min-h-0 flex-col">
            <Chapters chapters={chapters} />
          </TabsContent>
        ) : null}
        {cues.length ? (
          <TabsContent value="transcript" className="flex min-h-0 flex-col">
            <Transcript cues={cues} />
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  )
}

/** Keeps the line at the player's time in view, scrolling the panel (never the page) when it is out of sight. */
function useFollow<T extends HTMLElement>(at: number) {
  const list = useRef<T>(null)
  useEffect(() => {
    const row = list.current?.children[at]
    const view = list.current?.closest('[data-slot=scroll-area-viewport]')
    if (!row || !view) return
    const r = row.getBoundingClientRect()
    const v = view.getBoundingClientRect()
    if (r.top < v.top || r.bottom > v.bottom) view.scrollTo({ top: view.scrollTop + r.top - v.top - v.height / 3, behavior: 'smooth' })
  }, [at])
  return list
}

function Chapters({ chapters }: { chapters: NonNullable<MediaData['chapters']> }) {
  const { store, currentTime } = usePlayback()
  const at = chapters.findLastIndex((c) => c.at <= currentTime + 0.25)
  const list = useFollow<HTMLOListElement>(at)
  return (
    <ScrollArea className="flex min-h-0 flex-1 flex-col">
      <ol ref={list} className="space-y-0.5 p-2">
        {chapters.map((c, i) => (
          <li key={`${c.at}-${i}`}>
            <button type="button" onClick={() => store.seek(c.at)} className={cn('flex w-full items-baseline gap-3 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-muted', i === at && 'bg-muted font-medium')}>
              <span className="w-12 shrink-0 text-muted-foreground tabular-nums">{timeLabel(c.at)}</span>
              <span className="min-w-0">{c.title}</span>
            </button>
          </li>
        ))}
      </ol>
    </ScrollArea>
  )
}

function Transcript({ cues }: { cues: NonNullable<MediaData['transcript']> }) {
  const { store, currentTime } = usePlayback()
  const at = cues.findLastIndex((c) => c.at <= currentTime + 0.25)
  const list = useFollow<HTMLDivElement>(at)
  return (
    <ScrollArea className="flex min-h-0 flex-1 flex-col">
      <div ref={list} className="space-y-0.5 p-2">
        {cues.map((c, i) => (
          <button key={`${c.at}-${i}`} type="button" onClick={() => store.seek(c.at)} className={cn('flex w-full items-baseline gap-3 rounded-md px-2 py-1.5 text-left text-[13px] leading-relaxed hover:bg-muted', i === at && 'bg-red-50 dark:bg-red-950/30')}>
            <span className="w-12 shrink-0 text-muted-foreground tabular-nums">{timeLabel(c.at)}</span>
            <span className="min-w-0">
              {c.speaker && <span className="font-medium">{c.speaker}: </span>}
              {c.text}
            </span>
          </button>
        ))}
      </div>
    </ScrollArea>
  )
}

/** A picture fitted to the page, its comments as numbered pins; a click on it marks where a new comment goes. */
function Picture({ url, spots, canComment, activeThreadId, activeSpot, onFocusThread, onSelection, onLoad }: {
  url: string
  spots: Array<Thread & { anchor: { kind: 'spot'; x: number; y: number } }>
  canComment: boolean
  activeThreadId: string | null
  /** The spot of the comment (or chat message) opened. */
  activeSpot: { x: number; y: number } | null
  onFocusThread: (id: string) => void
  onSelection: (s: MediaSelection | null) => void
  onLoad: (width: number, height: number) => void
}) {
  const [pending, setPending] = useState<{ x: number; y: number } | null>(null)
  // A comment made there replaces the mark.
  const count = spots.length
  useEffect(() => {
    setPending(null)
    onSelection(null)
  }, [count, onSelection])
  // A chat message about a spot (opened from the chat): the spot is marked again, as if just clicked.
  const jumped = activeSpot && !spots.some((t) => t.id === activeThreadId) ? activeSpot : null
  useEffect(() => {
    if (!jumped) return
    setPending(jumped)
    onSelection({ kind: 'spot', ...jumped })
  }, [activeThreadId]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="flex justify-center rounded-lg border bg-muted/30 p-3">
      <div className="relative inline-block">
        <img
          src={url}
          alt=""
          draggable={false}
          onLoad={(e) => onLoad(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight)}
          onError={() => onLoad(0, 0)}
          onClick={(e) => {
            if (!canComment) return
            const r = e.currentTarget.getBoundingClientRect()
            const spot = { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
            setPending(spot)
            onSelection({ kind: 'spot', ...spot })
          }}
          className={cn('block max-h-[68vh] max-w-full select-none', canComment && 'cursor-crosshair')}
        />
        {spots.map((t, i) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onFocusThread(t.id)}
            title={`${t.comments[0]?.author.name ?? ''}: ${t.comments[0]?.body ?? ''}`}
            aria-label={`Open comment ${i + 1}`}
            className={cn('absolute grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full rounded-bl-none bg-red-500 text-[11px] font-semibold text-white shadow-md ring-2 ring-white transition-transform hover:scale-110', t.id === activeThreadId && 'scale-110 ring-amber-300')}
            style={{ left: `${t.anchor.x * 100}%`, top: `${t.anchor.y * 100}%` }}
          >
            {i + 1}
          </button>
        ))}
        {pending && <span aria-hidden data-media-spot className="pointer-events-none absolute size-7 -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-full rounded-bl-none border-2 border-dashed border-red-500 bg-red-500/20" style={{ left: `${pending.x * 100}%`, top: `${pending.y * 100}%` }} />}
      </div>
    </div>
  )
}
