/** Media: a video, sound or picture people review together, with comments at a moment or on a spot — add one, read it with its comments, change its words, see it. */
import { viewerOf } from '../../auth.ts'
import { z } from 'zod'
import { listThreads } from '../../comments.ts'
import { createMediaItem, itemUrl } from '../../items.ts'
import { cleanChapters, cleanTranscript, MAX_MEDIA, type MediaData, mediaData, mediaFromUrl, saveMedia, storeMedia, timeLabel } from '../../media/media.ts'
import { renderView } from '../../render/view.ts'
import { type Item, requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const time = z.union([z.number().min(0), z.string()]).describe('Seconds (83) or minutes and seconds ("1:23").')
const chapters = z.array(z.object({ at: time, title: z.string().describe('What this part is: "Intro", "Pricing", "Q&A".') })).max(200).describe('The parts of a video or a sound, by where each starts: markers on its timeline and a list beside it. A whole list: it replaces the chapters there.')
const transcript = z
  .array(z.object({ at: time, end: time.optional(), text: z.string(), speaker: z.string().optional() }))
  .max(5000)
  .describe('What is said, line by line with when (a script you wrote, or a transcript you were given): the player\'s captions and a list people click to jump to a line. A whole list: it replaces the transcript.')

/** The media as an agent reads it: what it is, its words, and its comments by where they sit. */
function view(item: Item) {
  const d = mediaData(item)
  const threads = listThreads({ spaceId: item.space_id, itemId: item.id })
  return {
    item_id: item.id,
    title: item.title,
    url: itemUrl(PUBLIC_URL, item),
    kind: d.kind ?? null,
    ...(d.file ? { file: { name: d.file.name, type: d.file.mime, size_mb: Math.round((d.file.size / 1024 / 1024) * 10) / 10 } } : {}),
    ...(d.embed ? { plays_from: d.embed.url } : {}),
    ...(d.duration ? { duration: timeLabel(d.duration), seconds: d.duration } : d.kind && d.kind !== 'image' ? { duration: 'not measured yet: render_media measures it' } : {}),
    ...(d.width && d.height ? { size: `${d.width}×${d.height}` } : {}),
    ...(d.description ? { description: d.description } : {}),
    ...(d.chapters ? { chapters: d.chapters.map((c) => ({ at: timeLabel(c.at), title: c.title })) } : {}),
    ...(d.transcript ? { transcript_lines: d.transcript.length } : {}),
    comments: threads
      .filter((t) => t.anchor.kind === 'moment' || t.anchor.kind === 'spot')
      .sort((a, b) => (a.anchor.kind === 'moment' && b.anchor.kind === 'moment' ? a.anchor.at - b.anchor.at : 0))
      .map((t) => ({
        thread_id: t.id,
        ...(t.anchor.kind === 'moment' ? { at: t.anchor.label, seconds: t.anchor.at } : t.anchor.kind === 'spot' ? { spot: { x: t.anchor.x, y: t.anchor.y } } : {}),
        resolved: t.resolved,
        conversation: t.comments.map((c) => `${c.author.name}: ${c.body}`),
      })),
  }
}

/** What to fix before people review it. */
function checks(item: Item): string[] {
  const d = mediaData(item)
  const out: string[] = []
  if (!d.file && !d.embed) out.push('It has no file yet: give url or base64, or a person drops one on it.')
  if (d.duration && d.chapters?.some((c) => c.at > d.duration!)) out.push(`A chapter starts past the end (${timeLabel(d.duration)}).`)
  if (d.duration && d.transcript?.some((c) => c.at > d.duration!)) out.push(`A transcript line starts past the end (${timeLabel(d.duration)}).`)
  if (d.chapters?.length && d.chapters[0].at > 0) out.push(`The first chapter starts at ${timeLabel(d.chapters[0].at)}, not 0:00: what comes before it has no chapter.`)
  return out
}

export function registerMediaTools({ server, actor }: ToolContext) {
  server.registerTool(
    'add_media',
    {
      description:
        `Add media to a space for people to review: a video (MP4, WebM, MOV), a sound (MP3, M4A, WAV, OGG, FLAC) or a picture, up to ${MAX_MEDIA / 1024 / 1024} MB, from a URL (a public file, downloaded into the space; a YouTube or Vimeo page plays from there) or base64 (small files only: a call stops at 4 MB). A local file of any size up to the limit uploads instead: curl -F file=@cut.mp4 -F title="Launch video" -H "Authorization: Bearer $KEY" ${PUBLIC_URL}/api/spaces/<space_id>/media (it returns the new item; then update_media for its words). People play it and comment at a moment of it (or on a spot of a picture); read_media gives you those comments by time. Give chapters and a transcript when you have them (a script you wrote). Read guide topic "media" first; check it with render_media.`,
      inputSchema: {
        space_id: z.string(),
        title: z.string().describe('What it is: "Launch video — cut 2", "Podcast ep. 14", "Homepage hero, option B".'),
        url: z.string().url().optional(),
        base64: z.string().optional().describe('The file\'s bytes, for a small file (the whole call stops at 4 MB); upload larger local files with curl (see above).'),
        mime: z.string().optional().describe('With base64: "video/mp4", "audio/mpeg", "image/png"…'),
        name: z.string().optional().describe('With base64: the file\'s name, "cut-2.mp4".'),
        description: z.string().optional().describe('What people should look or listen for, and what you want back from them.'),
        chapters: chapters.optional(),
        transcript: transcript.optional(),
      },
    },
    run(async (a: { space_id: string; title: string; url?: string; base64?: string; mime?: string; name?: string; description?: string; chapters?: unknown[]; transcript?: unknown[] }) => {
      requireSpace(a.space_id, actor, 'edit')
      let source: Pick<MediaData, 'kind' | 'file' | 'embed'>
      if (a.url) source = await mediaFromUrl(a.space_id, a.url)
      else if (a.base64 && a.mime) {
        const { kind, ...file } = storeMedia(a.space_id, a.name ?? 'media', a.mime, Buffer.from(a.base64, 'base64'))
        source = { kind, file }
      } else throw new Error('Give url, or base64 with mime.')
      const item = createMediaItem(a.space_id, actor, a.title, { ...source, description: a.description, chapters: a.chapters, transcript: a.transcript })
      return { ...view(item), checks: checks(item) }
    }),
  )

  server.registerTool(
    'read_media',
    {
      description: 'Media as it is now: its kind, file, length (once measured), description, chapters, and every comment with where it sits (at a time for a video or a sound, at x and y from 0 to 1 for a picture) and its conversation, in order through the media.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'media')
      return view(item)
    }),
  )

  server.registerTool(
    'update_media',
    {
      description: 'Change media: title, description, chapters, transcript (each list replaces the one there; [] removes it), or a new file (url, or base64 with mime) — a new cut, its comments stay at their times.',
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        description: z.string().optional(),
        chapters: chapters.optional(),
        transcript: transcript.optional(),
        url: z.string().url().optional(),
        base64: z.string().optional(),
        mime: z.string().optional(),
        name: z.string().optional(),
      },
    },
    run(async (a: { item_id: string; title?: string; description?: string; chapters?: unknown[]; transcript?: unknown[]; url?: string; base64?: string; mime?: string; name?: string }) => {
      const { item } = requireItem(a.item_id, actor, 'edit')
      expectKind(item, 'media')
      let d = mediaData(item)
      if (a.url || a.base64) {
        let source: Pick<MediaData, 'kind' | 'file' | 'embed'>
        if (a.url) source = await mediaFromUrl(item.space_id, a.url)
        else if (a.mime) {
          const { kind, ...file } = storeMedia(item.space_id, a.name ?? 'media', a.mime, Buffer.from(a.base64!, 'base64'))
          source = { kind, file }
        } else throw new Error('With base64, give mime.')
        const { duration: _d, width: _w, height: _h, file: _f, embed: _e, ...rest } = d
        d = { ...rest, ...source }
      }
      if (a.description !== undefined) d.description = a.description
      if (a.chapters) d.chapters = cleanChapters(a.chapters)
      if (a.transcript) d.transcript = cleanTranscript(a.transcript)
      saveMedia(item, d)
      if (a.title?.trim()) updateItem(item.id, { title: a.title })
      const now = requireItem(item.id, actor).item
      return { ...view(now), checks: checks(now) }
    }),
  )

  server.registerTool(
    'render_media',
    {
      description: 'See media as people do: a screenshot of the player (for a video, the frame at `at`), its comments\' markers and its chapters and transcript — and it measures the length when not measured yet. Plus checks and errors the page hit.',
      inputSchema: { item_id: z.string(), at: time.optional().describe('A video: the moment to show, seconds or "1:23" (default the start).') },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, at }: { item_id: string; at?: number | string }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'media')
        const r = await renderView(item, viewerOf(actor), { params: at !== undefined ? { at: String(at) } : {}, width: 1280, height: 860, max: 1 })
        const now = requireItem(item.id, actor).item
        return withImages({ ...view(now), checks: checks(now), page_errors: r.page_errors }, r.images.map((img) => ({ caption: `${now.title}${at !== undefined ? ` at ${at}` : ''}:`, jpeg: img.jpeg })))
      } catch (err) {
        return failure(err)
      }
    },
  )
}
