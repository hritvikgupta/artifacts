/**
 * Triggers that check a source on a timer, as Sim's polling triggers (apps/sim/lib/webhooks/polling:
 * orchestrator.ts, utils.ts, and a handler per provider). Each such block of a saved workflow has a
 * row here: its provider's state (what it has seen), when it was set up (items from before are not
 * runs), and its failures.
 *
 * Every minute each active row is polled, unless it is backing off: after a failed fetch of its source
 * it waits 1 minute, doubling to at most 1 hour (Sim's backoffWithJitter, 0.8–1.2 jitter), or longer
 * when the source sends Retry-After. A poll that finds new events starts one run per event from the
 * block, the event as the block's output; an event key already run in the last 3 days is skipped
 * (Sim's polling idempotency). After 100 failed polls in a row the row is switched off (Sim's
 * MAX_CONSECUTIVE_FAILURES); saving the workflow again switches it back on.
 */
import { createHash } from 'node:crypto'
import { db, now } from '../db.ts'
import { isPublicHost } from '../render/capture.ts'
import type { Item } from '../spaces.ts'
import { valuesOf, type BlockState, type WorkflowState } from '../../../shared/workflow-blocks/index.ts'
import { startRun, workflowItem } from './runs.ts'
import { onWorkflowSaved, workflowData } from './workflow.ts'
import { rssPoller } from './pollers/rss.ts'

db.exec(`
CREATE TABLE IF NOT EXISTS workflow_pollers (
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  block_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  config_hash TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  last_checked_at INTEGER,
  last_status TEXT,
  last_error TEXT,
  failed_count INTEGER NOT NULL DEFAULT 0,
  source_failures INTEGER NOT NULL DEFAULT 0,
  backoff_until INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (item_id, block_id)
);
CREATE TABLE IF NOT EXISTS workflow_poll_events (
  key TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);
`)

/** A source fetch that failed, with the HTTP status and any Retry-After it sent (Sim's PollFetchError). */
export class PollFetchError extends Error {
  constructor(message: string, readonly status: number, readonly retryAfterMs: number | null) {
    super(message)
  }
}

export type PollEvent = { key: string; payload: Record<string, unknown> }
export type PollResult = { events: PollEvent[]; state: Record<string, unknown> }
export type Poller = {
  /** Checks the source: the new events, oldest to run first, and the state to keep. */
  poll(config: Record<string, unknown>, state: Record<string, unknown>, since: number): Promise<PollResult>
  /** After the runs started: the state to keep given the events that ran (default: the poll's state). */
  settle?(state: Record<string, unknown>, ran: PollEvent[]): Record<string, unknown>
}
const POLLERS: Record<string, Poller> = { rss: rssPoller }

/** Sim's constants: tick, backoff base and ceiling, failures before a trigger is switched off, the event window. */
const TICK_MS = 60_000
const BACKOFF_BASE_MS = 60_000
const BACKOFF_MAX_MS = 60 * 60_000
const MAX_CONSECUTIVE_FAILURES = 100
const EVENT_TTL_MS = 3 * 24 * 60 * 60_000

type Row = { item_id: string; block_id: string; provider: string; config_hash: string; state: string; created_at: number; failed_count: number; source_failures: number; backoff_until: number | null; active: number }

const configHash = (b: BlockState) => createHash('sha256').update(JSON.stringify(valuesOf(b))).digest('hex')

/** A polling block keeps its row; a changed configuration starts it over (new state, set up now), as a redeploy does in Sim. */
function sync(item: Item, d: WorkflowState) {
  const blocks = Object.values(d.blocks).filter((b) => POLLERS[b.type])
  const kept = new Set(blocks.map((b) => b.id))
  for (const r of db.prepare('SELECT block_id FROM workflow_pollers WHERE item_id = ?').all(item.id) as Array<{ block_id: string }>)
    if (!kept.has(r.block_id)) db.prepare('DELETE FROM workflow_pollers WHERE item_id = ? AND block_id = ?').run(item.id, r.block_id)
  for (const b of blocks) {
    const hash = configHash(b)
    const had = db.prepare('SELECT config_hash FROM workflow_pollers WHERE item_id = ? AND block_id = ?').get(item.id, b.id) as { config_hash: string } | undefined
    if (!had) db.prepare('INSERT INTO workflow_pollers (item_id, block_id, provider, config_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(item.id, b.id, b.type, hash, now())
    else if (had.config_hash !== hash) db.prepare("UPDATE workflow_pollers SET config_hash = ?, state = '{}', created_at = ?, failed_count = 0, source_failures = 0, backoff_until = NULL, active = 1, last_error = NULL WHERE item_id = ? AND block_id = ?").run(hash, now(), item.id, b.id)
    else db.prepare('UPDATE workflow_pollers SET active = 1, failed_count = 0 WHERE item_id = ? AND block_id = ? AND active = 0').run(item.id, b.id)
  }
}

/** A polled source's newest event now, whatever was seen before (a run by hand of its trigger), or null when it has none. */
export async function newestEvent(provider: string, config: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  const poller = POLLERS[provider]
  if (!poller) throw new Error(`No poller for "${provider}".`)
  const { events } = await poller.poll(config, {}, 0)
  return events[0]?.payload ?? null
}

export const pollerOf = (itemId: string, blockId: string) =>
  db.prepare('SELECT provider, created_at, last_checked_at, last_status, last_error, failed_count, backoff_until, active FROM workflow_pollers WHERE item_id = ? AND block_id = ?').get(itemId, blockId) as Record<string, unknown> | undefined

/** Sim's backoffWithJitter. */
function backoff(attempt: number, retryAfterMs: number | null) {
  if (retryAfterMs !== null) return Math.min(Math.max(retryAfterMs, BACKOFF_BASE_MS), BACKOFF_MAX_MS)
  return Math.min(BACKOFF_BASE_MS * 2 ** (attempt - 1), BACKOFF_MAX_MS) * (0.8 + Math.random() * 0.4)
}

/** Sim's markWebhookFailed: one more failure; at the limit the trigger is switched off. */
function markFailed(r: Row, error: string) {
  const failed = r.failed_count + 1
  db.prepare('UPDATE workflow_pollers SET failed_count = ?, active = ?, last_status = ?, last_error = ?, last_checked_at = ? WHERE item_id = ? AND block_id = ?').run(failed, failed >= MAX_CONSECUTIVE_FAILURES ? 0 : 1, 'failure', error, now(), r.item_id, r.block_id)
  if (failed >= MAX_CONSECUTIVE_FAILURES) console.warn(`[workflow] ${r.item_id} trigger ${r.block_id} switched off after ${failed} failed polls`)
}

/** True the first time an event key is seen in 3 days (and remembers it). */
function firstEvent(key: string) {
  db.prepare('DELETE FROM workflow_poll_events WHERE created_at < ?').run(now() - EVENT_TTL_MS)
  return db.prepare('INSERT OR IGNORE INTO workflow_poll_events (key, created_at) VALUES (?, ?)').run(key, now()).changes === 1
}

const going = new Set<string>()
async function pollOne(r: Row) {
  const id = `${r.item_id}:${r.block_id}`
  if (going.has(id)) return
  going.add(id)
  try {
    const item = workflowItem(r.item_id)
    const block: BlockState | undefined = item ? workflowData(item).blocks[r.block_id] : undefined
    if (!item || !block || block.enabled === false) return
    const poller = POLLERS[r.provider]
    let result: PollResult
    try {
      result = await poller.poll(valuesOf(block), JSON.parse(r.state), r.created_at)
    } catch (err) {
      // Sim's recordPollSourceFailure: back off, then count the failure.
      const failures = r.source_failures + 1
      const retryAfter = err instanceof PollFetchError ? err.retryAfterMs : null
      db.prepare('UPDATE workflow_pollers SET source_failures = ?, backoff_until = ? WHERE item_id = ? AND block_id = ?').run(failures, Math.max(now() + backoff(failures, null), now() + (retryAfter ?? 0)), r.item_id, r.block_id)
      markFailed(r, (err as Error).message)
      return
    }
    const ran: PollEvent[] = []
    let failed = 0
    for (const e of result.events) {
      if (!firstEvent(`${r.provider}:${id}:${e.key}`)) {
        ran.push(e)
        continue
      }
      try {
        startRun(item, { startedBy: r.provider, trigger: r.block_id, input: e.payload, concurrent: true })
        ran.push(e)
      } catch (err) {
        failed++
        db.prepare('DELETE FROM workflow_poll_events WHERE key = ?').run(`${r.provider}:${id}:${e.key}`)
        console.error(`[workflow] ${r.item_id} ${r.provider} event did not start: ${(err as Error).message}`)
      }
    }
    const state = poller.settle ? poller.settle(result.state, ran) : result.state
    db.prepare('UPDATE workflow_pollers SET state = ?, source_failures = 0, backoff_until = NULL, last_checked_at = ? WHERE item_id = ? AND block_id = ?').run(JSON.stringify(state), now(), r.item_id, r.block_id)
    if (failed > 0 && failed === result.events.length) markFailed(r, `All ${failed} new events failed to start a run.`)
    else db.prepare("UPDATE workflow_pollers SET failed_count = 0, last_status = 'success', last_error = NULL WHERE item_id = ? AND block_id = ?").run(r.item_id, r.block_id)
  } finally {
    going.delete(id)
  }
}

export function pollDue() {
  const due = db.prepare('SELECT * FROM workflow_pollers WHERE active = 1 AND (backoff_until IS NULL OR backoff_until <= ?)').all(now()) as Row[]
  return Promise.all(due.map((r) => pollOne(r).catch((err) => console.error('[workflow] poll', r.item_id, err))))
}

export function startPollers() {
  onWorkflowSaved(() => {}, sync)
  setInterval(() => void pollDue(), TICK_MS).unref()
}

// ---- fetching a source, as Sim's secureFetchWithPinnedIP: public addresses only, a size cap, a time limit ----

const MAX_REDIRECTS = 3
/** GETs a public URL (a private or local address is refused, at every redirect); the body is read up to maxBytes. */
export async function fetchPublic(raw: string, init: { headers?: Record<string, string>; maxBytes: number; timeoutMs: number }): Promise<{ status: number; headers: Headers; text: string }> {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error(`"${raw}" is not a URL.`)
  }
  for (let hop = 0; ; hop++) {
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Only http(s) URLs.')
    if (!(await isPublicHost(url.hostname))) throw new Error(`${url.hostname} is not a public address.`)
    const res = await fetch(url, { redirect: 'manual', headers: init.headers, signal: AbortSignal.timeout(init.timeoutMs) })
    const next = res.status >= 300 && res.status < 400 && res.status !== 304 ? res.headers.get('location') : null
    if (next) {
      if (hop >= MAX_REDIRECTS) throw new Error(`${raw} redirects more than ${MAX_REDIRECTS} times.`)
      url = new URL(next, url)
      continue
    }
    const size = Number(res.headers.get('content-length') ?? 0)
    if (size > init.maxBytes) throw new Error(`The response is over ${Math.round(init.maxBytes / 1e6)} MB.`)
    const bytes = Buffer.from(await res.arrayBuffer())
    if (bytes.length > init.maxBytes) throw new Error(`The response is over ${Math.round(init.maxBytes / 1e6)} MB.`)
    return { status: res.status, headers: res.headers, text: bytes.toString('utf8') }
  }
}

/** Sim's readPollRetryAfterMs: Retry-After as seconds or a date, in ms. */
export function retryAfterMs(header: string | null): number | null {
  if (!header) return null
  const seconds = Number(header)
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000)
  const at = Date.parse(header)
  return Number.isNaN(at) ? null : Math.max(0, at - Date.now())
}
