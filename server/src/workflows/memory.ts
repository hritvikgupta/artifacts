/**
 * An Agent block's memory, as Sim's (apps/sim/executor/handlers/agent/memory.ts, lib/memory/conversation-store.ts,
 * packages/db/schema.ts `memory` and `memory_item`): a conversation kept across runs, stored per space under a
 * conversation ID.
 *
 * Storage, Sim's layout on Artifacts' SQLite database (Sim's is Postgres):
 * - `agent_memory_conversations`: one row per space and key (Sim's `memory`: workspace_id + key, unique).
 * - `agent_memory_items`: the conversation's messages, append-only and in order (Sim's `memory_item`: its
 *   sequence, a unique append key per conversation so a retried write is never kept twice, the turn it
 *   came from, a content hash).
 * Every write is one transaction (SQLite has one writer at a time: Sim's per-conversation lock).
 *
 * Whose memory: the conversation ID's. Every Agent in the space that uses the same ID reads and adds to the
 * same history; another ID is another history. An Agent with no ID has its own: this workflow and this block.
 *
 * What is kept: each run's task message (with what reached the block) and the agent's final answer, written
 * together once the answer is in (an Agent that fails keeps nothing; a later block failing the run does not undo it), never the system message. A message over Sim's
 * 100 KB cap keeps its task and as much of its input as fits, marked as cut.
 * What is read back: Sim's memory types are kept here (all of it, "conversation", up to 90% of the model's context
 * window; the last N messages, "sliding_window"; the newest within N tokens, "sliding_window_tokens"). A workflow
 * Agent always uses AGENT_MEMORY: memory on, its last 20 messages (its last 10 runs). People do not set it.
 *
 * Not built here: Sim's tool-call history and its turn journal, which Sim keeps behind its
 * "agent-memory-history" feature flag; its secret provenance and PII masking of stored messages.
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

/** Sim's MEMORY constants (lib/memory/constants.ts). */
export const MEMORY = { DEFAULT_SLIDING_WINDOW_SIZE: 10, DEFAULT_SLIDING_WINDOW_TOKENS: 4000, CONTEXT_WINDOW_UTILIZATION: 0.9, MAX_CONVERSATION_ID_LENGTH: 255, MAX_MESSAGE_CONTENT_BYTES: 100 * 1024 } as const
/** The context window of the models a block runs on (OpenRouter lists 1,048,576 tokens for both). */
const CONTEXT_WINDOW = 1_048_576

export type MemoryType = 'none' | 'conversation' | 'sliding_window' | 'sliding_window_tokens'
export type MemoryMessage = { role: 'user' | 'assistant'; content: string }
export type MemoryInputs = { memoryType?: string; conversationId?: string; slidingWindowSize?: string; slidingWindowTokens?: string }

export const memoryOn = (i: MemoryInputs) => !!i.memoryType && i.memoryType !== 'none'

/** Every workflow Agent's memory: always on, the newest 20 messages (a run keeps two: its task and its answer). */
export const AGENT_MEMORY: MemoryInputs = { memoryType: 'sliding_window', slidingWindowSize: '20' }

/** The conversation an Agent uses: its Conversation ID, or its own (this workflow and this block). */
export const conversationKey = (given: string | undefined, workflowId: string, blockId: string) => given?.trim() || `agent:${workflowId}:${blockId}`

function validateConversationId(id: string): string {
  if (!id.trim()) throw new Error('Conversation ID is required')
  if (id.length > MEMORY.MAX_CONVERSATION_ID_LENGTH) throw new Error(`Conversation ID too long (max ${MEMORY.MAX_CONVERSATION_ID_LENGTH} characters)`)
  return id
}
const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const bytes = (s: string) => Buffer.byteLength(s, 'utf8')
const positiveInt = (v: string | undefined, fallback: number) => {
  const n = Number.parseInt(v ?? '', 10)
  return Number.isNaN(n) || n <= 0 ? fallback : n
}
/** Sim counts tokens with a tokenizer and falls back to characters / 4; this uses that estimate. */
const tokens = (s: string) => Math.ceil(s.length / 4)

/** Sim's selectConversationMessageWindow: the last N messages. */
const messageWindow = (m: MemoryMessage[], limit: number) => m.slice(-limit)
/** Sim's selectConversationTokenWindow: the newest messages that fit in N tokens (at least the newest one). */
function tokenWindow(m: MemoryMessage[], maxTokens: number) {
  const out: MemoryMessage[] = []
  let count = 0
  for (let i = m.length - 1; i >= 0; i--) {
    const t = tokens(m[i].content)
    if (out.length && count + t > maxTokens) break
    out.unshift(m[i])
    count += t
  }
  return out
}

/** The conversation's row, made the first time it is written (Sim's seedMemoryMessages: once, never overwritten). */
function conversationId(spaceId: string, key: string, at = now()): string {
  const found = db.prepare('SELECT id FROM agent_memory_conversations WHERE space_id = ? AND key = ?').get(spaceId, key) as { id: string } | undefined
  if (found) return found.id
  const id = `mem_${nanoid(12)}`
  db.prepare('INSERT INTO agent_memory_conversations (id, space_id, key, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(id, spaceId, key, at, at)
  return id
}

function stored(spaceId: string, key: string): MemoryMessage[] {
  return db
    .prepare('SELECT i.role, i.content FROM agent_memory_items i JOIN agent_memory_conversations c ON c.id = i.memory_id WHERE c.space_id = ? AND c.key = ? ORDER BY i.seq')
    .all(spaceId, key) as MemoryMessage[]
}

/** Sim's fetchMemoryMessages: the history the block reads, by its memory type. */
export function fetchMemoryMessages(spaceId: string, key: string, inputs: MemoryInputs): MemoryMessage[] {
  if (!memoryOn(inputs)) return []
  const all = stored(spaceId, validateConversationId(key))
  switch (inputs.memoryType) {
    case 'conversation':
      return tokenWindow(all, Math.floor(CONTEXT_WINDOW * MEMORY.CONTEXT_WINDOW_UTILIZATION))
    case 'sliding_window':
      return messageWindow(all, positiveInt(inputs.slidingWindowSize, MEMORY.DEFAULT_SLIDING_WINDOW_SIZE))
    case 'sliding_window_tokens':
      return tokenWindow(all, positiveInt(inputs.slidingWindowTokens, MEMORY.DEFAULT_SLIDING_WINDOW_TOKENS))
    default:
      return all
  }
}

/** A message within Sim's 100 KB cap: past it, the part after `cutFrom` (the input) is cut, and says so. */
export function withinCap(content: string, cutFrom: number): string {
  if (bytes(content) <= MEMORY.MAX_MESSAGE_CONTENT_BYTES) return content
  const note = '\n\n[Cut for memory: the rest of this input is not kept.]'
  let keep = Math.max(0, Math.min(content.length, MEMORY.MAX_MESSAGE_CONTENT_BYTES - bytes(note)))
  while (keep > 0 && bytes(content.slice(0, keep)) + bytes(note) > MEMORY.MAX_MESSAGE_CONTENT_BYTES) keep = Math.floor(keep * 0.95)
  if (keep < cutFrom) throw new Error(`The task alone is over ${MEMORY.MAX_MESSAGE_CONTENT_BYTES / 1024} KB, the most one memory message holds.`)
  return content.slice(0, keep) + note
}

/**
 * One run's turn added to the conversation: its task message and the agent's answer, in one transaction, each
 * under its own append key (the run and the block), so a retried block never keeps them twice.
 */
export function appendTurn(spaceId: string, key: string, inputs: MemoryInputs, turnId: string, messages: MemoryMessage[]) {
  if (!memoryOn(inputs) || !messages.length) return
  validateConversationId(key)
  for (const m of messages)
    if (bytes(m.content) > MEMORY.MAX_MESSAGE_CONTENT_BYTES) throw new Error(`Message content too large (${bytes(m.content)} bytes, max ${MEMORY.MAX_MESSAGE_CONTENT_BYTES})`)
  db.transaction(() => {
    const id = conversationId(spaceId, key)
    const at = now()
    messages.forEach((m, i) =>
      db.prepare('INSERT OR IGNORE INTO agent_memory_items (memory_id, append_key, turn_id, role, content, content_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, `${turnId}:${i === 0 ? m.role : `${m.role}-${i}`}`, turnId, m.role, m.content, hash(m.content), at),
    )
    db.prepare('UPDATE agent_memory_conversations SET updated_at = ? WHERE id = ?').run(at, id)
  })()
}

/** A conversation as it is kept (for reading it, or the MCP tool that clears it). */
export function readConversation(spaceId: string, key: string) {
  return stored(spaceId, key)
}
export function clearConversation(spaceId: string, key: string) {
  if (!key) throw new HTTPException(400, { message: 'Give the conversation ID.' })
  const found = db.prepare('SELECT id FROM agent_memory_conversations WHERE space_id = ? AND key = ?').get(spaceId, key) as { id: string } | undefined
  if (!found) return 0
  const n = (db.prepare('SELECT COUNT(*) AS n FROM agent_memory_items WHERE memory_id = ?').get(found.id) as { n: number }).n
  db.prepare('DELETE FROM agent_memory_conversations WHERE id = ?').run(found.id)
  return n
}
export function listConversations(spaceId: string) {
  return db
    .prepare('SELECT c.key AS conversation_id, COUNT(i.seq) AS messages, c.updated_at AS last FROM agent_memory_conversations c LEFT JOIN agent_memory_items i ON i.memory_id = c.id WHERE c.space_id = ? GROUP BY c.id ORDER BY c.updated_at DESC')
    .all(spaceId) as Array<{ conversation_id: string; messages: number; last: number }>
}

/** The first layout (one table of messages) carried over once, in order, then dropped. */
// (Run last: it uses the helpers above.)
if (db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'agent_memory'").get()) {
  db.transaction(() => {
    const rows = db.prepare('SELECT seq, space_id, key, role, content, run_id, created_at FROM agent_memory ORDER BY seq').all() as Array<{ seq: number; space_id: string; key: string; role: string; content: string; run_id: string | null; created_at: number }>
    for (const r of rows) {
      const id = conversationId(r.space_id, r.key, r.created_at)
      db.prepare('INSERT OR IGNORE INTO agent_memory_items (memory_id, append_key, turn_id, role, content, content_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, `legacy:${r.seq}`, r.run_id, r.role, r.content, hash(r.content), r.created_at)
    }
    db.exec('DROP TABLE agent_memory')
  })()
}
