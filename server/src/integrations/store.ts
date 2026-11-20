/**
 * Each person's integrations: one saved connection per integration (shared/integrations.ts), its details sealed
 * (secrets.ts). They are the person's, not a space's: their agents and workflows in any space use them. Integrations
 * that share a connection (every AWS service) keep it under the shared id ("aws").
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { db, now } from '../db.ts'
import { open, seal } from './secrets.ts'

db.exec(`
CREATE TABLE IF NOT EXISTS integration_connections (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  integration TEXT NOT NULL,
  sealed TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, integration)
)`)

/** A field's saved value: Call any API's secrets are named values. */
export type ConnectionValue = string | number | boolean | Record<string, string>
export type ConnectionValues = Record<string, ConnectionValue>
export type SavedConnection = { integration: string; values: ConnectionValues; createdAt: number; updatedAt: number }

type Row = { user_id: string; integration: string; sealed: string; created_at: number; updated_at: number }

/** Details being tried before they are saved (checkConnection), which get answers inside the try. */
const tryingNow = new AsyncLocalStorage<{ userId: string; integration: string; values: ConnectionValues }>()

const savedOf = (r: Row): SavedConnection => ({ integration: r.integration, values: open<ConnectionValues>(r.sealed), createdAt: r.created_at, updatedAt: r.updated_at })

export const IntegrationStore = {
  /** The person's connection to the integration, opened; undefined when they have none. */
  get(userId: string, integration: string): SavedConnection | undefined {
    const trying = tryingNow.getStore()
    if (trying && trying.userId === userId && trying.integration === integration) return { integration, values: trying.values, createdAt: 0, updatedAt: 0 }
    const row = db.prepare('SELECT * FROM integration_connections WHERE user_id = ? AND integration = ?').get(userId, integration) as Row | undefined
    return row ? savedOf(row) : undefined
  },

  /** Every connection the person has, opened. */
  all(userId: string): SavedConnection[] {
    return (db.prepare('SELECT * FROM integration_connections WHERE user_id = ? ORDER BY integration').all(userId) as Row[]).map(savedOf)
  },

  /** The person's connection saved (a new one, or the details of theirs replaced). */
  save(userId: string, integration: string, values: ConnectionValues): void {
    const at = now()
    db.prepare(
      `INSERT INTO integration_connections (user_id, integration, sealed, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id, integration) DO UPDATE SET sealed = excluded.sealed, updated_at = excluded.updated_at`,
    ).run(userId, integration, seal(values), at, at)
  },

  /** `run` with these details read as the person's connection to the integration, before they are saved. */
  trying<T>(userId: string, integration: string, values: ConnectionValues, run: () => Promise<T>): Promise<T> {
    return tryingNow.run({ userId, integration, values }, run)
  },

  /** The person's connection removed; whether there was one. */
  remove(userId: string, integration: string): boolean {
    return db.prepare('DELETE FROM integration_connections WHERE user_id = ? AND integration = ?').run(userId, integration).changes > 0
  },
}
