/**
 * Which computer each workflow run has: one row per run, kept in folio.db, so a run that goes on after a restart of
 * Artifacts (or a pause at a Human block) finds the same computer, and its Agents the same files. A row is `active` while
 * its run may still use the computer, and `released` once the run ended and the computer was deleted.
 */
import { randomBytes } from 'node:crypto'
import { db, now } from '../../../db.ts'

// This server's id (ComputerStore.serverId): one row, made once per database.
db.exec('CREATE TABLE IF NOT EXISTS workflow_computer_server (id TEXT NOT NULL)')

db.exec(`
CREATE TABLE IF NOT EXISTS workflow_run_computers (
  run_id TEXT PRIMARY KEY,
  workflow_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  computer_id TEXT NOT NULL,
  computer_name TEXT NOT NULL,
  root TEXT NOT NULL,
  generation INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  released_at INTEGER,
  note TEXT
)`)

/** A run's computer as kept. */
export type ComputerRecord = {
  runId: string
  workflowId: string
  /** The provider that made it (`docker`, a vendor's id). */
  provider: string
  /** Its id with that provider (a container's id, a VM's id). */
  computerId: string
  computerName: string
  /** The run's folder in it: where every Agent of the run works. */
  root: string
  /** How many computers the run has had: a computer lost (its container gone) is made again under the next. */
  generation: number
  status: 'active' | 'released'
  createdAt: number
  releasedAt: number | null
  note: string | null
}

type Row = { run_id: string; workflow_id: string; provider: string; computer_id: string; computer_name: string; root: string; generation: number; status: string; created_at: number; released_at: number | null; note: string | null }

const recordOf = (r: Row): ComputerRecord => ({
  runId: r.run_id,
  workflowId: r.workflow_id,
  provider: r.provider,
  computerId: r.computer_id,
  computerName: r.computer_name,
  root: r.root,
  generation: r.generation,
  status: r.status === 'released' ? 'released' : 'active',
  createdAt: r.created_at,
  releasedAt: r.released_at,
  note: r.note,
})

export class ComputerStore {
  /**
   * This server's id, made once and kept in its database. Every computer it makes carries it (ComputerHost's
   * SERVER_LABEL), so its sweep finds its own computers and never another server's on the same provider account (the
   * live app and a developer's machine both make Agent37 VMs with one key).
   */
  static serverId(): string {
    const row = db.prepare('SELECT id FROM workflow_computer_server LIMIT 1').get() as { id: string } | undefined
    if (row) return row.id
    const id = randomBytes(8).toString('hex')
    db.prepare('INSERT INTO workflow_computer_server (id) VALUES (?)').run(id)
    return id
  }

  /** Whether the run may still use its computer: it is kept, and neither done nor failed (running, waiting, paused). */
  static runGoing(runId: string): boolean {
    const row = db.prepare('SELECT status FROM workflow_runs WHERE id = ?').get(runId) as { status: string } | undefined
    return !!row && row.status !== 'done' && row.status !== 'failed'
  }

  /** The run's computer, as kept; undefined when it never had one. */
  static get(runId: string): ComputerRecord | undefined {
    const row = db.prepare('SELECT * FROM workflow_run_computers WHERE run_id = ?').get(runId) as Row | undefined
    return row ? recordOf(row) : undefined
  }

  /** The run's computer kept as active (a new one, or one made again). */
  static save(r: Omit<ComputerRecord, 'status' | 'createdAt' | 'releasedAt'>): ComputerRecord {
    db.prepare(
      `INSERT INTO workflow_run_computers (run_id, workflow_id, provider, computer_id, computer_name, root, generation, status, created_at, released_at, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, NULL, ?)
       ON CONFLICT(run_id) DO UPDATE SET provider = excluded.provider, computer_id = excluded.computer_id, computer_name = excluded.computer_name,
         root = excluded.root, generation = excluded.generation, status = 'active', created_at = excluded.created_at, released_at = NULL, note = excluded.note`,
    ).run(r.runId, r.workflowId, r.provider, r.computerId, r.computerName, r.root, r.generation, now(), r.note)
    return ComputerStore.get(r.runId)!
  }

  /** The run's computer released: deleted with its provider, at the run's end. */
  static released(runId: string, note?: string): void {
    db.prepare("UPDATE workflow_run_computers SET status = 'released', released_at = ?, note = COALESCE(?, note) WHERE run_id = ?").run(now(), note ?? null, runId)
  }

  /** The computers of the workflow's runs that are going now (running, or paused at a Human block), the newest first. */
  static activeOf(workflowId: string): ComputerRecord[] {
    const rows = db
      .prepare(
        `SELECT c.* FROM workflow_run_computers c JOIN workflow_runs r ON r.id = c.run_id
         WHERE c.workflow_id = ? AND c.status = 'active' AND r.status NOT IN ('done', 'failed') ORDER BY c.created_at DESC`,
      )
      .all(workflowId) as Row[]
    return rows.map(recordOf)
  }

  /** Active computers whose run has ended (or is gone): what a restart of Artifacts left to release. */
  static ended(): ComputerRecord[] {
    const rows = db
      .prepare(
        `SELECT c.* FROM workflow_run_computers c LEFT JOIN workflow_runs r ON r.id = c.run_id
         WHERE c.status = 'active' AND (r.id IS NULL OR r.status IN ('done', 'failed'))`,
      )
      .all() as Row[]
    return rows.map(recordOf)
  }
}
