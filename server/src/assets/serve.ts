/**
 * A stored file as a response, streamed from disk, with byte ranges: a video or audio element asks for the
 * part it needs (seeking, the end of an MP4), and the browser plays it as it arrives.
 */
import fs from 'node:fs'
import { Readable } from 'node:stream'

export function fileResponse(request: Request, filePath: string, headers: Record<string, string>): Response {
  const size = fs.statSync(filePath).size
  const stream = (start: number, end: number) => Readable.toWeb(fs.createReadStream(filePath, { start, end })) as ReadableStream
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range')?.trim() ?? '')
  if (range && (range[1] || range[2])) {
    // "bytes=100-", "bytes=100-199", or the last n bytes: "bytes=-500".
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } })
    return new Response(stream(start, end), { status: 206, headers: { ...headers, 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': String(end - start + 1) } })
  }
  return new Response(size ? stream(0, size - 1) : null, { headers: { ...headers, 'accept-ranges': 'bytes', 'content-length': String(size) } })
}
