/**
 * Data: the files a person keeps in Artifacts to work on. They are the person's, not a space's: a workflow in any of
 * their spaces can use them. Each is a row here and its bytes in the files folder with every other upload
 * (server/data/files; on the server, the volume). A workflow's VM tab picks some of them, and each run copies those
 * into its computer's files/ folder.
 */
import fs from 'node:fs'
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { db, now } from '../db.ts'
import { getItem, roleOf, setItemData, type Who } from '../spaces.ts'
import { uploadPath } from './images.ts'

db.exec(`
CREATE TABLE IF NOT EXISTS data_files (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS data_files_user ON data_files(user_id, created_at);
`)

/** The largest file Data takes, as every other upload of Artifacts. */
export const MAX_DATA_FILE = 25 * 1024 * 1024

type Row = { id: string; user_id: string; name: string; mime: string; size: number; created_at: number }
/** A Data file as the pages and the VM tab show it (its `url` downloads it). */
export type DataFile = { id: string; name: string; type: string; size: number; url: string; createdAt: number }
/** A workflow that puts a Data file in its runs' computer. */
export type DataUse = { id: string; title: string; spaceId: string }

const view = (r: Row): DataFile => ({ id: r.id, name: r.name, type: r.mime, size: r.size, url: `/api/data/${r.id}`, createdAt: r.created_at })

/** Where a Data file's bytes are: the files folder, as every upload. */
export const dataPath = (id: string) => uploadPath(id)

/** Stores a file in a person's Data. */
export function storeData(userId: string, name: string, mime: string, bytes: Buffer): DataFile {
  if (bytes.length > MAX_DATA_FILE) throw new HTTPException(413, { message: 'Files up to 25 MB.' })
  const type = mime.split(';')[0].trim().toLowerCase() || 'application/octet-stream'
  const id = `d_${nanoid(12)}`
  fs.writeFileSync(dataPath(id), bytes)
  db.prepare('INSERT INTO data_files (id, user_id, name, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, userId, name.slice(0, 255) || 'file', type, bytes.length, now())
  return view(dataRow(id)!)
}

function dataRow(id: string) {
  return db.prepare('SELECT * FROM data_files WHERE id = ?').get(id) as Row | undefined
}

/** A Data file with its owner, or undefined. */
export function dataFile(id: string): (DataFile & { userId: string }) | undefined {
  const r = dataRow(id)
  return r && { ...view(r), userId: r.user_id }
}

/** A person's Data, newest first. */
export function listData(userId: string): DataFile[] {
  return (db.prepare('SELECT * FROM data_files WHERE user_id = ? ORDER BY created_at DESC, id').all(userId) as Row[]).map(view)
}

/** The workflows' VM files: workflow → the ids of the Data files its runs get. */
function vmFiles() {
  const rows = db.prepare("SELECT id, title, space_id, data FROM items WHERE type = 'workflow' AND data LIKE '%\"computer\"%'").all() as Array<{ id: string; title: string; space_id: string; data: string }>
  return rows.map((r) => {
    const files = (JSON.parse(r.data) as { computer?: { files?: Array<{ id: string }> } }).computer?.files ?? []
    return { id: r.id, title: r.title, spaceId: r.space_id, ids: new Set(files.map((f) => f.id)) }
  })
}

/** For each Data file, the workflows that use it, among those the person can open. */
export function usesOf(ids: string[], who: Who): Map<string, DataUse[]> {
  const out = new Map<string, DataUse[]>(ids.map((id) => [id, []]))
  for (const w of vmFiles()) {
    if (roleOf(w.spaceId, who) === null) continue
    for (const id of ids) if (w.ids.has(id)) out.get(id)!.push({ id: w.id, title: w.title, spaceId: w.spaceId })
  }
  return out
}

/** Deletes a Data file: its bytes, its row, and its place in every workflow's VM files. Returns how many workflows had it. */
export function deleteData(id: string): number {
  let had = 0
  for (const w of vmFiles()) {
    if (!w.ids.has(id)) continue
    const item = getItem(w.id)
    if (!item) continue
    const data = item.data as Record<string, unknown> & { computer: { files: Array<{ id: string }> } }
    setItemData(item.id, { ...data, computer: { ...data.computer, files: data.computer.files.filter((f) => f.id !== id) } })
    had++
  }
  db.prepare('DELETE FROM data_files WHERE id = ?').run(id)
  fs.rmSync(dataPath(id), { force: true })
  return had
}
