/**
 * Files for the copied tools (Sim's apps/sim/lib/uploads/, apps/sim/app/api/files/authorization.ts and
 * apps/sim/executor/types.ts, commit 50dd74c0, with their signatures). In Sim a file is one in Sim's own storage; in
 * Artifacts it is a file uploaded to a space (assets/images.ts: /api/uploads/<id>), which the person running the tool must
 * be able to open. A tool that uploads one (S3 put object, Supabase storage upload, Textract) is given it as
 * { key: <file id>, name, size, type }: the runner (integrations/run.ts) makes that from the file's URL or id.
 *
 * RawFileInputSchema and FileInputSchema are Sim's, but a URL must be an Artifacts upload; isInternalFileUrl says which
 * URLs are. Sim's "document still processing" and model-safe workspace checks have no Artifacts counterpart: no file is
 * ever unready, and every file the person can open may go to a tool.
 */
import fs from 'node:fs'
import { z } from 'zod'
import { storedFile, uploadPath } from '../../assets/images.ts'
import { PUBLIC_URL } from '../../mcp/util.ts'
import { roleIn } from '../../spaces.ts'
import { assertKnownSizeWithinLimit } from './stream-limits.ts'

/** The largest file a tool reads into memory to send on (Sim's lib/uploads/shared/types.ts). */
export const MAX_BUFFERED_TRANSFER_BYTES = 100 * 1024 * 1024

/** A file as a tool takes it (Sim's executor/types.ts): `key` is the Artifacts file id. */
export type UserFile = {
  id: string
  name: string
  url: string
  size: number
  type: string
  key: string
  context?: string
  base64?: string
}

type Logger = { warn: (message: string, fields?: unknown) => void; error: (message: string, fields?: unknown) => void }

const UPLOAD_PATH = /^\/api\/uploads\/(f_[A-Za-z0-9_-]+)$/

/** The id of an Artifacts upload named by its URL (relative or on this server), or undefined. */
export function uploadIdOf(value: string): string | undefined {
  const v = value.trim()
  if (/^f_[A-Za-z0-9_-]+$/.test(v)) return v
  let path = v
  if (/^https?:\/\//i.test(v)) {
    const url = new URL(v)
    if (url.origin !== new URL(PUBLIC_URL).origin) return undefined
    path = url.pathname
  }
  return UPLOAD_PATH.exec(path)?.[1]
}

/** Whether a URL names an Artifacts upload. */
export function isInternalFileUrl(url: string): boolean {
  return uploadIdOf(url) !== undefined
}

/** The storage key of an upload's URL: its file id. */
export function extractStorageKey(url: string): string {
  return uploadIdOf(url) ?? url
}

export const RawFileInputSchema = z
  .object({
    id: z.string().optional(),
    key: z.string().optional(),
    path: z.string().optional(),
    url: z.string().optional(),
    name: z.string().min(1),
    size: z.number().nonnegative(),
    type: z.string().optional(),
    uploadedAt: z.union([z.string(), z.date()]).optional(),
    expiresAt: z.union([z.string(), z.date()]).optional(),
    context: z.string().optional(),
    base64: z.string().optional(),
  })
  .passthrough()
  .refine((data) => Boolean(data.key || data.path || data.url), { message: 'File must include key, path, or url' })
  .refine((data) => !data.url || Boolean(data.key) || isInternalFileUrl(data.url), { message: 'File url must reference an uploaded file' })

export type RawFileInput = z.infer<typeof RawFileInputSchema>

export const FileInputSchema = z.union([RawFileInputSchema, z.string()])

/** A tool's file input as a UserFile: its key is the Artifacts file id. */
export function processSingleFileToUserFile(file: RawFileInput, _requestId: string, _logger?: Logger): UserFile {
  if (Array.isArray(file)) throw new Error(`Expected a single file but received an array with ${(file as unknown[]).length} file(s).`)
  const id = [file.key, file.id, file.url, file.path].map((v) => (typeof v === 'string' ? uploadIdOf(v) : undefined)).find(Boolean)
  if (!id) throw new Error(`File has no storage key: ${file.name || 'unknown'}. Give an Artifacts file: its URL (/api/uploads/<id>) or id.`)
  const stored = storedFile(id)
  return { id, key: id, name: file.name || stored?.name || id, url: `/api/uploads/${id}`, size: file.size ?? stored?.size ?? 0, type: file.type || stored?.mime || 'application/octet-stream' }
}

/** A refusal when the person may not open the file (404, as Sim answers), or null. */
export async function assertToolFileAccess(key: string, userId: string | undefined, _requestId?: string, _logger?: Logger): Promise<Response | null> {
  const file = storedFile(key)
  if (!file || !userId || roleIn(file.space_id, userId) === null) return Response.json({ error: 'File not found' }, { status: 404 })
  return null
}

/** A file's bytes and type, at most `maxBytes`. */
export async function downloadServableFileFromStorage(userFile: Pick<UserFile, 'key' | 'type'>, _requestId: string, _logger?: Logger, o: { maxBytes?: number; signal?: AbortSignal } = {}): Promise<{ buffer: Buffer; contentType: string }> {
  const file = storedFile(userFile.key)
  if (!file || !fs.existsSync(uploadPath(file.id))) throw new Error('File not found')
  assertKnownSizeWithinLimit(file.size, o.maxBytes ?? MAX_BUFFERED_TRANSFER_BYTES, file.name)
  return { buffer: fs.readFileSync(uploadPath(file.id)), contentType: file.mime || userFile.type }
}

/**
 * An upload named by URL, for a tool that fetches it: Artifacts' uploads are read in place, never fetched, so the tool is
 * told to take it as a file instead.
 */
export async function resolveInternalFileUrl(_url: string, _userId: string, _requestId?: string, _logger?: Logger): Promise<{ fileUrl?: string; error?: { status: number; message: string } }> {
  return { error: { status: 400, message: 'This is an Artifacts file: give it as the tool\'s file, not as a URL to fetch.' } }
}

export const MODEL_UNSAFE_WORKSPACE_FILE_ERROR_MESSAGE = 'This file may not be sent to a tool.'

export async function isModelSafeWorkspaceFileKey(_key: string): Promise<boolean> {
  return true
}

export function isDocNotReadyError(_error: unknown): boolean {
  return false
}

export function docNotReadyMessage(): string {
  return 'The file is not ready yet.'
}

export function docNotReadyResponse(_error: unknown): Response | null {
  return null
}
