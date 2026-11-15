/**
 * Workflows on a schedule, the way Sim keeps them (its lib/workflows/schedules and
 * /api/schedules/execute): a row per workflow whose Start block has "Run on a schedule" on, with the next
 * time it is due; a tick claims the rows that are due by moving each one's next time forward first, then
 * starts their runs from the Start block (as a run by hand, with its inputs' default values), so a run is
 * never started twice for one due time. The cron expression comes from the Start block's schedule fields as
 * Sim makes it from its Schedule block's (scheduleCron), the next time from croner.
 */
import { Cron } from 'croner'
import { HTTPException } from 'hono/http-exception'
import { db, now } from '../db.ts'
import type { Item } from '../spaces.ts'
import { startRun, workflowItem } from './runs.ts'
import { scheduleCron, valuesOf } from '../../../shared/workflow-blocks/index.ts'
import { onWorkflowSaved, type WorkflowState } from './workflow.ts'

db.exec(`
CREATE TABLE IF NOT EXISTS workflow_schedules (
  item_id TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,
  cron TEXT NOT NULL,
  timezone TEXT NOT NULL,
  next_run_at INTEGER NOT NULL,
  last_run_at INTEGER,
  last_status TEXT,
  failures INTEGER NOT NULL DEFAULT 0,
  paused INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS workflow_schedules_due ON workflow_schedules(paused, next_run_at);
`)

export type Schedule = { item_id: string; cron: string; timezone: string; next_run_at: number; last_run_at: number | null; last_status: string | null; failures: number; paused: number }
/** After this many failed runs in a row a schedule pauses itself, as Sim's does. */
const MAX_FAILURES = 100
const TICK_MS = 30_000

/** The next time a cron expression is due after `from`; throws, saying why, when the expression or timezone is not valid. */
export function nextRun(cron: string, timezone: string, from = new Date()): number {
  let next: Date | null
  try {
    next = new Cron(cron, { timezone }).nextRun(from)
  } catch (err) {
    throw new HTTPException(400, { message: `The schedule "${cron}" (${timezone}) is not valid: ${(err as Error).message}` })
  }
  if (!next) throw new HTTPException(400, { message: `The schedule "${cron}" never comes due.` })
  return next.getTime()
}

/** The cron expression and timezone the Start block's schedule asks for, or null when it is off (or the block is). */
function scheduleOf(d: WorkflowState) {
  const block = Object.values(d.blocks).find((b) => b.type === 'start_trigger' && b.enabled !== false && valuesOf(b).schedule === true)
  if (!block) return null
  try {
    return scheduleCron(valuesOf(block))
  } catch (err) {
    throw new HTTPException(400, { message: `The Start block's schedule: ${(err as Error).message}` })
  }
}

/** The schedule, checked before the workflow is saved. */
function checkSchedule(d: WorkflowState) {
  const s = scheduleOf(d)
  if (s) nextRun(s.cron, s.timezone)
}

export const getSchedule = (itemId: string) => (db.prepare('SELECT * FROM workflow_schedules WHERE item_id = ?').get(itemId) as Schedule | undefined) ?? null

/** The schedule row follows the Start block's schedule: made or moved when it is on, removed when it is off. */
function sync(item: Item, d: WorkflowState) {
  const t = scheduleOf(d)
  if (!t) return void db.prepare('DELETE FROM workflow_schedules WHERE item_id = ?').run(item.id)
  const timezone = t.timezone
  const had = getSchedule(item.id)
  if (had && had.cron === t.cron && had.timezone === timezone) return
  db.prepare(
    `INSERT INTO workflow_schedules (item_id, cron, timezone, next_run_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (item_id) DO UPDATE SET cron = excluded.cron, timezone = excluded.timezone, next_run_at = excluded.next_run_at, failures = 0, paused = 0`,
  ).run(item.id, t.cron, timezone, nextRun(t.cron, timezone))
}

export function setPaused(itemId: string, paused: boolean) {
  const s = getSchedule(itemId)
  if (!s) throw new HTTPException(400, { message: 'This workflow is not on a schedule.' })
  db.prepare('UPDATE workflow_schedules SET paused = ?, failures = 0, next_run_at = ? WHERE item_id = ?').run(paused ? 1 : 0, nextRun(s.cron, s.timezone), itemId)
}

function tick() {
  const due = db.prepare('SELECT * FROM workflow_schedules WHERE paused = 0 AND next_run_at <= ?').all(now()) as Schedule[]
  for (const s of due) {
    // Claimed first: only the tick whose update moved this due time starts the run.
    const claimed = db.prepare('UPDATE workflow_schedules SET next_run_at = ?, last_run_at = ? WHERE item_id = ? AND next_run_at = ?').run(nextRun(s.cron, s.timezone), now(), s.item_id, s.next_run_at)
    if (!claimed.changes) continue
    const item = workflowItem(s.item_id)
    if (!item) continue
    const settle = (status: string) => {
      const failures = status === 'done' ? 0 : s.failures + 1
      db.prepare('UPDATE workflow_schedules SET last_status = ?, failures = ?, paused = ? WHERE item_id = ?').run(status, failures, failures >= MAX_FAILURES ? 1 : 0, s.item_id)
    }
    try {
      void startRun(item, { startedBy: 'schedule' }).done.then((run) => settle(run.status))
    } catch (err) {
      console.error(`[workflow] ${s.item_id} did not start on its schedule: ${(err as Error).message}`)
      settle('failed')
    }
  }
}

export function startSchedules() {
  onWorkflowSaved(checkSchedule, sync)
  setInterval(() => {
    try {
      tick()
    } catch (err) {
      console.error('[workflow] schedule tick', err)
    }
  }, TICK_MS).unref()
}
