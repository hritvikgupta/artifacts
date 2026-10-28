/**
 * What each person has seen of a code item's files, so their editor can show what others (people
 * and agents) changed since they last had a file open, coloured by who changed it.
 */
import { db } from '../db.ts'
import { changedPaths, type Files, latestVersion } from './versions.ts'

db.exec(`
CREATE TABLE IF NOT EXISTS code_seen (
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  path TEXT NOT NULL,
  version INTEGER NOT NULL,
  PRIMARY KEY (item_id, user_id, path)
);`)

// Agents have no colour of their own; one from this list by name keeps each agent's the same everywhere.
const AGENT_COLORS = ['#7c3aed', '#c026d3', '#0d9488', '#4f46e5', '#be185d', '#0369a1', '#a16207', '#4d7c0f']
const agentColor = (name: string) => AGENT_COLORS[[...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % AGENT_COLORS.length]

/** Who made a version, as the editor labels and colours it. `mine`: the viewer's own typing. */
export type ChangeAuthor = { name: string; color: string; agent: boolean; for: string | null; mine: boolean; at: number }

type AuthorRow = { version: number; user_id: string | null; agent: string | null; created_at: number; user_name: string | null; user_color: string | null }

function authorOf(r: AuthorRow, viewer: string): ChangeAuthor {
  if (r.agent) return { name: r.agent, color: agentColor(r.agent), agent: true, for: r.user_name, mine: false, at: r.created_at }
  return { name: r.user_name ?? 'Someone', color: r.user_color ?? '#64748b', agent: false, for: null, mine: r.user_id === viewer, at: r.created_at }
}

/**
 * The version a person last saw a file at: when they last had it open, or for a file they never
 * opened, when they last had any of the item's files open. Null the first time they open the item.
 */
function baseline(itemId: string, userId: string, path: string): number | null {
  const row = db
    .prepare(`SELECT MAX(CASE WHEN path = ? THEN version END) AS file, MAX(version) AS item FROM code_seen WHERE item_id = ? AND user_id = ?`)
    .get(path, itemId, userId) as { file: number | null; item: number | null }
  return row.file ?? row.item
}

export function markSeen(itemId: string, userId: string, path: string, version: number) {
  db.prepare(
    `INSERT INTO code_seen (item_id, user_id, path, version) VALUES (?, ?, ?, ?)
     ON CONFLICT(item_id, user_id, path) DO UPDATE SET version = MAX(version, excluded.version)`,
  ).run(itemId, userId, path, Math.min(version, latestVersion(itemId)))
}

/**
 * One file since the viewer last saw it: the file then (`base`), and each later version that
 * changed it, in order, with who made it. Empty the first time (nothing to compare with yet).
 */
export function fileChanges(itemId: string, viewer: string, path: string) {
  const latest = latestVersion(itemId)
  const since = baseline(itemId, viewer, path)
  if (since === null || since >= latest) return { since, latest, base: null, steps: [] }
  // Only this file's text from each version (paths are letters, digits, - _ . /, so the JSON path needs no escaping).
  const rows = db
    .prepare(
      `SELECT v.version, v.user_id, v.agent, v.created_at, json_extract(v.files, ?) AS text, u.name AS user_name, u.color AS user_color
       FROM code_versions v LEFT JOIN users u ON u.id = v.user_id WHERE v.item_id = ? AND v.version >= ? ORDER BY v.version`,
    )
    .all(`$."${path}"`, itemId, since) as Array<AuthorRow & { text: string | null }>
  // The version they saw may be past the 200 kept; then the changes start from the oldest one kept.
  const [first, ...rest] = rows
  let text = first?.text ?? null
  const steps: Array<{ version: number; text: string | null; author: ChangeAuthor }> = []
  for (const r of rest) {
    if (r.text === text) continue
    text = r.text
    steps.push({ version: r.version, text: r.text, author: authorOf(r, viewer) })
  }
  return { since, latest, base: first?.text ?? null, steps }
}

/** The files others changed since the viewer last saw them. */
export function unseenPaths(itemId: string, viewer: string): string[] {
  const seen = db.prepare('SELECT path, version FROM code_seen WHERE item_id = ? AND user_id = ?').all(itemId, viewer) as Array<{ path: string; version: number }>
  if (!seen.length) return []
  const byPath = new Map(seen.map((s) => [s.path, s.version]))
  const itemSeen = Math.max(...seen.map((s) => s.version))
  const from = Math.min(...seen.map((s) => s.version))
  const rows = db
    .prepare('SELECT version, files, user_id, agent FROM code_versions WHERE item_id = ? AND version >= ? ORDER BY version')
    .all(itemId, from) as Array<{ version: number; files: string; user_id: string | null; agent: string | null }>
  const out = new Set<string>()
  let before: Files | null = null
  for (const r of rows) {
    const files = JSON.parse(r.files) as Files
    const mine = !r.agent && r.user_id === viewer
    if (before && !mine) for (const p of changedPaths(before, files)) if (r.version > (byPath.get(p) ?? itemSeen) && p in files) out.add(p)
    before = files
  }
  return [...out].sort()
}
