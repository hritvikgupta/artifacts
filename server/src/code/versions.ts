/**
 * Versions of a code item's or a working page's files, like commits: what the files were after
 * each agent's change (with the message it gave), and after each person's run of edits (one
 * version per person, grown while they keep editing and closed after five quiet minutes).
 * Any two versions, or a version and the files now, compare as a diff.
 */
import { createTwoFilesPatch } from 'diff'
import type * as Y from 'yjs'
import { db, now } from '../db.ts'

db.exec(`
CREATE TABLE IF NOT EXISTS code_versions (
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  files TEXT NOT NULL,
  message TEXT NOT NULL,
  user_id TEXT,
  agent TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (item_id, version)
);`)
// typing = 1: a person's run of typing, which their next edits grow; agents' changes and restores are 0.
if (!(db.prepare('PRAGMA table_info(code_versions)').all() as Array<{ name: string }>).some((c) => c.name === 'typing')) {
  db.exec('ALTER TABLE code_versions ADD COLUMN typing INTEGER NOT NULL DEFAULT 0')
}

/** The Yjs map that holds the files: path → Y.Text. */
export const FILES = 'files'
export type Files = Record<string, string>
export type VersionAuthor = { userId: string; agent: string | null }

const KEEP_VERSIONS = 200
/** A person's edits after this long without one start a new version. */
const QUIET_MS = 5 * 60 * 1000

/** The files in a live document, by path in order. */
export function filesOf(doc: Y.Doc): Files {
  const map = doc.getMap<Y.Text>(FILES)
  return Object.fromEntries([...map.keys()].sort().map((p) => [p, map.get(p)!.toString()]))
}

export function changedPaths(a: Files, b: Files) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().filter((p) => a[p] !== b[p])
}

type Row = { version: number; files: string; message: string; user_id: string | null; agent: string | null; created_at: number; typing: number }

function latest(itemId: string) {
  return db.prepare('SELECT version, files, message, user_id, agent, created_at, typing FROM code_versions WHERE item_id = ? ORDER BY version DESC LIMIT 1').get(itemId) as Row | undefined
}

export function latestVersion(itemId: string) {
  return latest(itemId)?.version ?? 0
}

/** Saves the files as the next version; nothing when they are what the last version holds. */
export function saveVersion(itemId: string, files: Files, message: string, by: VersionAuthor, typing = false): number {
  const last = latest(itemId)
  const json = JSON.stringify(files)
  if (last && last.files === json) return last.version
  const version = (last?.version ?? 0) + 1
  db.prepare('INSERT INTO code_versions (item_id, version, files, message, user_id, agent, created_at, typing) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
    itemId, version, json, message, by.userId, by.agent, now(), typing ? 1 : 0,
  )
  db.prepare('DELETE FROM code_versions WHERE item_id = ? AND version <= ?').run(itemId, version - KEEP_VERSIONS)
  return version
}

/**
 * A person's edits, as the live document was stored: they grow that person's open version, or
 * start one when someone else (an agent included) changed the files last or they paused.
 */
export function recordPersonEdit(itemId: string, files: Files, userId: string) {
  const last = latest(itemId)
  const json = JSON.stringify(files)
  if (!last || last.files === json) return
  const changed = changedPaths(JSON.parse(last.files) as Files, files)
  if (last.typing && last.user_id === userId && now() - last.created_at < QUIET_MS) {
    const before = previousFiles(itemId, last.version)
    const edited = changedPaths(before, files)
    // Typing undone back to how the files were: that run of edits changed nothing, so it is no version.
    if (!edited.length) return void db.prepare('DELETE FROM code_versions WHERE item_id = ? AND version = ?').run(itemId, last.version)
    db.prepare('UPDATE code_versions SET files = ?, message = ?, created_at = ? WHERE item_id = ? AND version = ?').run(json, `Edited ${describe(edited)}`, now(), itemId, last.version)
    return
  }
  saveVersion(itemId, files, `Edited ${describe(changed)}`, { userId, agent: null }, true)
}

const describe = (paths: string[]) => (paths.length <= 3 ? paths.join(', ') : `${paths.slice(0, 2).join(', ')} and ${paths.length - 2} more files`) || 'the files'

function previousFiles(itemId: string, version: number): Files {
  const row = db.prepare('SELECT files FROM code_versions WHERE item_id = ? AND version < ? ORDER BY version DESC LIMIT 1').get(itemId, version) as { files: string } | undefined
  return row ? (JSON.parse(row.files) as Files) : {}
}

export function versionFiles(itemId: string, version: number): Files | null {
  const row = db.prepare('SELECT files FROM code_versions WHERE item_id = ? AND version = ?').get(itemId, version) as { files: string } | undefined
  return row ? (JSON.parse(row.files) as Files) : null
}

export type VersionInfo = { version: number; message: string; by: string; agent: string | null; created_at: number; changed: string[] }

/** Every kept version, newest first, with who made it and which files it changed. */
export function listVersions(itemId: string): VersionInfo[] {
  const rows = db
    .prepare(
      `SELECT v.version, v.files, v.message, v.agent, v.created_at, u.name AS user_name
       FROM code_versions v LEFT JOIN users u ON u.id = v.user_id WHERE v.item_id = ? ORDER BY v.version`,
    )
    .all(itemId) as Array<Row & { user_name: string | null }>
  let before: Files = {}
  const out = rows.map((r) => {
    const files = JSON.parse(r.files) as Files
    const info = { version: r.version, message: r.message, by: r.agent ? `${r.agent} (agent for ${r.user_name ?? 'someone'})` : (r.user_name ?? 'Someone'), agent: r.agent, created_at: r.created_at, changed: changedPaths(before, files) }
    before = files
    return info
  })
  return out.reverse()
}

/** The files two states differ in, each as it was and as it is (absent = the file didn't exist). */
export function comparePairs(a: Files, b: Files, path?: string) {
  return changedPaths(a, b)
    .filter((p) => !path || p === path)
    .map((p) => ({ path: p, before: a[p] ?? null, after: b[p] ?? null }))
}

/** A unified diff (as `git diff` prints it) from `a` to `b`, labelled with what each is. */
export function unifiedDiff(a: Files, b: Files, labels: { from: string; to: string }, path?: string) {
  return comparePairs(a, b, path)
    .map((f) =>
      createTwoFilesPatch(
        f.before === null ? '/dev/null' : `a/${f.path}`,
        f.after === null ? '/dev/null' : `b/${f.path}`,
        f.before ?? '',
        f.after ?? '',
        labels.from,
        labels.to,
        { context: 3 },
      ),
    )
    .join('\n')
}
