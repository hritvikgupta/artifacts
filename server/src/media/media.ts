/**
 * Media: one video, sound or picture people review together, as on Frame.io — comments sit at a moment of a
 * video or a sound, or on a spot of a picture. The file is stored in the space as an upload (so publishing,
 * copies and who may open it work as for pictures); a YouTube or Vimeo video plays from there. Agents add
 * chapters and a transcript (they often wrote the script), which the page shows and seeks by.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import fs from 'node:fs'
import { downloadPublic } from '../assets/download.ts'
import { IMAGE_TYPES, uploadPath } from '../assets/images.ts'
import { db, now } from '../db.ts'
import { type Item, setItemData } from '../spaces.ts'

export const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg']
export const AUDIO_TYPES = ['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/ogg', 'audio/webm', 'audio/flac', 'audio/x-flac', 'audio/opus']
export const MEDIA_TYPES = [...VIDEO_TYPES, ...AUDIO_TYPES]
export const MAX_MEDIA = 100 * 1024 * 1024

export type MediaKind = 'video' | 'audio' | 'image'
export type Chapter = { at: number; title: string }
/** A line of the transcript: from `at` (to `end`) seconds, who says it. */
export type Cue = { at: number; end?: number; text: string; speaker?: string }
export type MediaData = {
  kind?: MediaKind
  /** The file, stored in the space. */
  file?: { url: string; name: string; mime: string; size: number }
  /** Or a video that plays from YouTube or Vimeo. */
  embed?: { provider: 'youtube' | 'vimeo'; url: string }
  description?: string
  /** Measured by the page when it first plays: seconds, and a picture's or video's size in pixels. */
  duration?: number
  width?: number
  height?: number
  chapters?: Chapter[]
  transcript?: Cue[]
}

const bad = (message: string) => new HTTPException(400, { message })
const EXT: Record<string, string> = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', ogv: 'video/ogg', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/opus', flac: 'audio/flac', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml' }

/** A file's type from what it says, or from its name when it says nothing useful. */
function typeOf(mime: string, name: string): string {
  const said = mime.split(';')[0].trim().toLowerCase()
  if (MEDIA_TYPES.includes(said) || IMAGE_TYPES.includes(said)) return said
  return EXT[name.split('.').pop()?.toLowerCase() ?? ''] ?? said
}
export const kindOf = (mime: string): MediaKind | null => (VIDEO_TYPES.includes(mime) ? 'video' : AUDIO_TYPES.includes(mime) ? 'audio' : IMAGE_TYPES.includes(mime) ? 'image' : null)

/** A video, sound or picture stored in the space as an upload. */
export function storeMedia(spaceId: string, name: string, mime: string, bytes: Buffer): NonNullable<MediaData['file']> & { kind: MediaKind } {
  const type = typeOf(mime, name)
  const kind = kindOf(type)
  if (!kind) throw bad(`That is ${type || 'a file of no known type'}; give a video (MP4, WebM, MOV), a sound (MP3, M4A, WAV, OGG, FLAC) or a picture (PNG, JPEG, GIF, WebP, AVIF, SVG).`)
  if (bytes.length > MAX_MEDIA) throw new HTTPException(413, { message: `Media files up to ${MAX_MEDIA / 1024 / 1024} MB.` })
  const id = `f_${nanoid(12)}`
  fs.writeFileSync(uploadPath(id), bytes)
  db.prepare('INSERT INTO files (id, space_id, name, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, spaceId, name, type, bytes.length, now())
  return { url: `/api/uploads/${id}`, name, mime: type, size: bytes.length, kind }
}

/** A YouTube or Vimeo page, played from there. */
export function embedOf(raw: string): MediaData['embed'] | null {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return null
  }
  const host = u.hostname.replace(/^(www|m|music)\./, '')
  if (host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') return { provider: 'youtube', url: u.toString() }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') return { provider: 'vimeo', url: u.toString() }
  return null
}

/** The media at a URL: a YouTube or Vimeo video as it is, any other file downloaded into the space. */
export async function mediaFromUrl(spaceId: string, url: string): Promise<Pick<MediaData, 'kind' | 'file' | 'embed'>> {
  const embed = embedOf(url)
  if (embed) return { kind: 'video', embed }
  let got: Awaited<ReturnType<typeof downloadPublic>>
  try {
    got = await downloadPublic(url, MAX_MEDIA)
  } catch (err) {
    throw bad((err as Error).message)
  }
  const { kind, ...file } = storeMedia(spaceId, got.name || 'media', got.type, Buffer.from(got.bytes))
  return { kind, file }
}

/** Seconds from 83, 83.5, "83", "1:23", "01:02:03" or "1:23.5". */
export function parseTime(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v
  const s = String(v ?? '').trim()
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s)
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/.exec(s)
  if (!m) throw bad(`"${s}" is not a time: give seconds (83) or minutes and seconds ("1:23").`)
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3])
}

/** A moment as people read it: "1:23", or "1:02:03" past an hour. */
export function timeLabel(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

export function cleanChapters(raw: unknown[]): Chapter[] {
  const list = raw.slice(0, 200).map((c) => {
    const o = c as Record<string, unknown>
    const title = typeof o.title === 'string' ? o.title.trim().slice(0, 200) : ''
    if (!title) throw bad('Every chapter needs a title.')
    return { at: parseTime(o.at), title }
  })
  return list.sort((a, b) => a.at - b.at)
}

export function cleanTranscript(raw: unknown[]): Cue[] {
  const list = raw.slice(0, 5000).map((c) => {
    const o = c as Record<string, unknown>
    const text = typeof o.text === 'string' ? o.text.trim().slice(0, 2000) : ''
    if (!text) throw bad('Every transcript line needs text.')
    const at = parseTime(o.at)
    const end = o.end === undefined || o.end === null || o.end === '' ? undefined : parseTime(o.end)
    if (end !== undefined && end < at) throw bad(`A transcript line ends (${timeLabel(end)}) before it starts (${timeLabel(at)}).`)
    const speaker = typeof o.speaker === 'string' && o.speaker.trim() ? o.speaker.trim().slice(0, 80) : undefined
    return { at, ...(end !== undefined ? { end } : {}), text, ...(speaker ? { speaker } : {}) }
  })
  return list.sort((a, b) => a.at - b.at)
}

export function mediaData(item: Item): MediaData {
  return item.data as MediaData
}

/** Saves the media's data, less what is empty. */
export function saveMedia(item: Item, data: MediaData) {
  if (data.kind === 'image') {
    delete data.chapters
    delete data.transcript
    delete data.duration
  }
  if (data.chapters && !data.chapters.length) delete data.chapters
  if (data.transcript && !data.transcript.length) delete data.transcript
  if (!data.description?.trim()) delete data.description
  setItemData(item.id, Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)))
}
