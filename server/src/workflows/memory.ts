/**
 * An Agent block's memory: the final results of its own earlier runs, kept per space and read back when it runs again.
 *
 * Whose memory: one Agent's alone, this workflow's block (`agent:<workflow id>:<block id>`). No two Agents share one,
 * as each AgentRun (pi) node has its own conversation; what an Agent gets from the other steps of a run is their final
 * answers, in its input (agent/prompt/RunInput.ts), never their memory.
 *
 * What is kept: each run's final result (its text, or its submitted record as JSON), once it has answered (an Agent
 * that fails keeps nothing; a later block failing the run does not undo it), under the run so a retried or resumed
 * block never keeps it twice. What is read back: the newest RUNS_REMEMBERED results, with when each was given. What
 * an earlier run did to reach its result (its tool calls and their results) stays in its journal
 * (agent/runtime/Journal.ts), which the Agent reads with its past_runs tool (agent/tools/PastRunsTool.ts).
 *
 * Storage, on Artifacts' SQLite database (Sim's `memory` and `memory_item` layout):
 * - `agent_memory_conversations`: one row per space and key.
 * - `agent_memory_items`: the kept results, append-only and in order, each under a unique append key.
 */
import { createHash } from 'node:crypto'
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { db, now } from '../db.ts'

db.exec(`
CREATE TABLE IF NOT EXISTS agent_memory_conversations (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  UNIQUE (space_id, key)
);
CREATE TABLE IF NOT EXISTS agent_memory_items (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  memory_id TEXT NOT NULL REFERENCES agent_memory_conversations(id) ON DELETE CASCADE,
  append_key TEXT NOT NULL,
  turn_id TEXT,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (memory_id, append_key)
);
CREATE INDEX IF NOT EXISTS agent_memory_items_order ON agent_memory_items(memory_id, seq);
`)

/** How many of its own earlier runs an Agent reads back. */
export const RUNS_REMEMBERED = 5
/** The most one kept result holds (Sim's MAX_MESSAGE_CONTENT_BYTES). */
const MAX_RESULT_BYTES = 100 * 1024

/** An Agent's memory: its own, this workflow's block. */
export const memoryKeyOf = (workflowId: string, blockId: string) => `agent:${workflowId}:${blockId}`

const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const bytes = (s: string) => Buffer.byteLength(s, 'utf8')

/** A result within the cap: past it, its start, marked as cut (the whole stays in the run's journal). */
function withinCap(content: string): string {
  if (bytes(content) <= MAX_RESULT_BYTES) return content
  const note = '\n\n[Cut for memory: the whole result is in this run, read it with past_runs.]'
  let keep = Math.min(content.length, MAX_RESULT_BYTES - bytes(note))
  while (keep > 0 && bytes(content.slice(0, keep)) + bytes(note) > MAX_RESULT_BYTES) keep = Math.floor(keep * 0.95)
  return content.slice(0, keep) + note
}

/** The memory's row, made the first time it is written. */
function memoryId(spaceId: string, key: string, at = now()): string {
  const found = db.prepare('SELECT id FROM agent_memory_conversations WHERE space_id = ? AND key = ?').get(spaceId, key) as { id: string } | undefined
  if (found) return found.id
  const id = `mem_${nanoid(12)}`
  db.prepare('INSERT INTO agent_memory_conversations (id, space_id, key, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, spaceId, key, at, at)
  return id
}

/** A run's final result kept, once: a block retried or resumed in the same run keeps it a single time. */
export function rememberResult(spaceId: string, key: string, runId: string, blockId: string, result: string) {
  if (!result) return
  db.transaction(() => {
    const id = memoryId(spaceId, key)
    const at = now()
    const content = withinCap(result)
    db.prepare('INSERT OR IGNORE INTO agent_memory_items (memory_id, append_key, turn_id, role, content, content_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, `${runId}:result`, `${runId}:${blockId}`, 'assistant', content, hash(content), at)
    db.prepare('UPDATE agent_memory_conversations SET updated_at = ? WHERE id = ?').run(at, id)
  })()
}

export type RememberedResult = { runId: string | null; at: number; result: string }

/**
 * The newest `limit` results the Agent gave, oldest first, leaving out `exceptRun` (the run going on now). A memory
 * kept before results were kept alone holds each run's task beside its answer: only the answers are results.
 */
export function lastResults(spaceId: string, key: string, limit = RUNS_REMEMBERED, exceptRun?: string): RememberedResult[] {
  const rows = db
    .prepare(
      `SELECT i.turn_id, i.content, i.created_at FROM agent_memory_items i JOIN agent_memory_conversations c ON c.id = i.memory_id
       WHERE c.space_id = ? AND c.key = ? AND i.role = 'assistant' AND (? IS NULL OR i.turn_id IS NULL OR i.turn_id NOT LIKE ? || ':%')
       ORDER BY i.seq DESC LIMIT ?`,
    )
    .all(spaceId, key, exceptRun ?? null, exceptRun ?? '', limit) as Array<{ turn_id: string | null; content: string; created_at: number }>
  return rows.reverse().map((r) => ({ runId: r.turn_id ? r.turn_id.split(':')[0] : null, at: r.created_at, result: r.content }))
}

/** The result an Agent kept in one run, if it kept one (past_runs' list). */
export function resultOf(spaceId: string, key: string, runId: string): string | undefined {
  const row = db
    .prepare('SELECT i.content FROM agent_memory_items i JOIN agent_memory_conversations c ON c.id = i.memory_id WHERE c.space_id = ? AND c.key = ? AND i.append_key = ?')
    .get(spaceId, key, `${runId}:result`) as { content: string } | undefined
  return row?.content
}

/** An Agent's memory as it is kept (the MCP tool that reads or clears it). */
export function readMemory(spaceId: string, key: string) {
  return lastResults(spaceId, key, 1000).map((r) => ({ run_id: r.runId, at: new Date(r.at).toISOString(), result: r.result }))
}
export function clearMemory(spaceId: string, key: string) {
  if (!key) throw new HTTPException(400, { message: 'Give the memory (agent:<workflow item_id>:<block id>).' })
  const found = db.prepare('SELECT id FROM agent_memory_conversations WHERE space_id = ? AND key = ?').get(spaceId, key) as { id: string } | undefined
  if (!found) return 0
  const n = (db.prepare("SELECT COUNT(*) AS n FROM agent_memory_items WHERE memory_id = ? AND role = 'assistant'").get(found.id) as { n: number }).n
  db.prepare('DELETE FROM agent_memory_conversations WHERE id = ?').run(found.id)
  return n
}
export function listMemories(spaceId: string) {
  return db
    .prepare("SELECT c.key AS memory, COUNT(i.seq) AS results, c.updated_at AS last FROM agent_memory_conversations c LEFT JOIN agent_memory_items i ON i.memory_id = c.id AND i.role = 'assistant' WHERE c.space_id = ? GROUP BY c.id ORDER BY c.updated_at DESC")
    .all(spaceId) as Array<{ memory: string; results: number; last: number }>
}

/**
 * An Agent could be given a Conversation ID (Sim's), and its memory was kept under that id. Its memory is now its own
 * (memoryKeyOf), so what was kept under an id moves to the Agent that named it; an id two Agents named is copied to
 * each (each read all of it). Once: the id's memory is gone after.
 */
export function adoptConversationMemories() {
  if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'items'").get()) return
  const named = db
    .prepare(
      `SELECT i.id AS workflow, i.space_id AS space, b.key AS block, json_extract(b.value, '$.subBlocks.conversationId.value') AS conversation
       FROM items i, json_each(i.data, '$.blocks') b
       WHERE i.type = 'workflow' AND json_extract(b.value, '$.type') = 'agent' AND trim(coalesce(json_extract(b.value, '$.subBlocks.conversationId.value'), '')) != ''`,
    )
    .all() as Array<{ workflow: string; space: string; block: string; conversation: unknown }>
  const byId = new Map<string, { space: string; key: string; owners: string[] }>()
  for (const n of named) {
    const key = String(n.conversation).trim()
    const at = `${n.space}\n${key}`
    const g = byId.get(at) ?? { space: n.space, key, owners: [] }
    g.owners.push(memoryKeyOf(n.workflow, n.block))
    byId.set(at, g)
  }
  for (const g of byId.values()) {
    const from = db.prepare('SELECT id FROM agent_memory_conversations WHERE space_id = ? AND key = ?').get(g.space, g.key) as { id: string } | undefined
    if (!from) continue
    db.transaction(() => {
      const items = db.prepare('SELECT append_key, turn_id, role, content, content_hash, created_at FROM agent_memory_items WHERE memory_id = ? ORDER BY seq').all(from.id) as Array<Record<string, unknown>>
      for (const owner of g.owners) {
        const to = memoryId(g.space, owner)
        for (const it of items)
          db.prepare('INSERT OR IGNORE INTO agent_memory_items (memory_id, append_key, turn_id, role, content, content_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(to, it.append_key, it.turn_id, it.role, it.content, it.content_hash, it.created_at)
      }
      db.prepare('DELETE FROM agent_memory_conversations WHERE id = ?').run(from.id)
    })()
    console.log(`[workflows] memory "${g.key}" moved to ${g.owners.join(', ')}`)
  }
}

/** The first layout (one table of messages) carried over once, in order, then dropped. */
if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'agent_memory'").get()) {
  db.transaction(() => {
    const rows = db.prepare('SELECT seq, space_id, key, role, content, run_id, created_at FROM agent_memory ORDER BY seq').all() as Array<{ seq: number; space_id: string; key: string; role: string; content: string; run_id: string | null; created_at: number }>
    for (const r of rows) {
      const id = memoryId(r.space_id, r.key, r.created_at)
      db.prepare('INSERT OR IGNORE INTO agent_memory_items (memory_id, append_key, turn_id, role, content, content_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, `legacy:${r.seq}`, r.run_id, r.role, r.content, hash(r.content), r.created_at)
    }
    db.exec('DROP TABLE agent_memory')
  })()
}

adoptConversationMemories()
