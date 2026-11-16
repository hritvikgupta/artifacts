/**
 * Restarting the local API server in the middle of a run, and reading a run as the server stores it. The server runs
 * under `tsx watch` (npm run dev), which stops it and starts it again when its entry file changes.
 */
import fs from 'node:fs'
import path from 'node:path'
import { API } from './env.ts'

const { db } = await import('../../../server/src/db.ts')
const INDEX = path.resolve(import.meta.dirname, '../../../server/src/index.ts')

export const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

/** Waits until `check` gives something (polling every `every` ms), or fails after `seconds`. */
export async function until<T>(what: string, check: () => T | undefined | false | Promise<T | undefined | false>, seconds = 120, every = 250): Promise<T> {
  const end = Date.now() + seconds * 1000
  for (;;) {
    const v = await check()
    if (v) return v
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`)
    await sleep(every)
  }
}

export type StoredRun = { id: string; status: string; error: string | null; output: unknown; blocks: Record<string, { status: string; started_at?: number; ended_at?: number; output?: Record<string, any>; error?: string; restarts?: number }>; parent_run: string | null; parent_block: string | null }
/** A run as the server stores it. */
export function storedRun(id: string): StoredRun {
  const r = db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(id) as Record<string, any>
  return { ...r, blocks: JSON.parse(r.blocks), output: r.output ? JSON.parse(r.output) : null } as StoredRun
}
/** The runs a run started from its Workflow blocks. */
export const childRuns = (parentRunId: string) => (db.prepare('SELECT id FROM workflow_runs WHERE parent_run = ?').all(parentRunId) as Array<{ id: string }>).map((r) => storedRun(r.id))
/** What a run's Agents have saved (agent/steps.ts), oldest first. */
export const agentSteps = (runId: string) => (db.prepare('SELECT block_id, kind, data FROM workflow_agent_steps WHERE run_id = ? ORDER BY block_id, seq').all(runId) as Array<{ block_id: string; kind: string; data: string }>).map((r) => ({ ...r, data: JSON.parse(r.data) }))

const answers = async () => !!(await fetch(`${API}/health`, { signal: AbortSignal.timeout(1000) }).catch(() => null))?.ok
/**
 * Restarts the server: it stops, and the new one answers (it goes on with the runs that were going before it listens,
 * resumeInterruptedRuns). Returns when the restart was asked.
 */
export async function restartDuring() {
  const at = new Date()
  fs.utimesSync(INDEX, at, at)
  await until('the server to stop', async () => !(await answers()), 30, 25)
  await until('the server to answer again', answers, 90)
  return at.getTime()
}
