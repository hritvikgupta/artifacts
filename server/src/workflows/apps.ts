/**
 * App blocks with an event picked: on save, each one's event is switched on in Composio for the person the
 * workflow runs as (their Tool kit connection), and switched off when the block goes, is disabled, or
 * changes. Composio delivers each event over its live connection (no webhook URL is set on the shared
 * Composio project); the event's trigger id names the block, and a run starts there with the event's
 * fields as the block's output.
 *
 * Switching on happens after the save, so a failure (the app not connected) does not refuse the save:
 * it is kept on the row and shown on the block.
 */
import { createHash } from 'node:crypto'
import { db, now } from '../db.ts'
import type { Item } from '../spaces.ts'
import { CONNECT } from '../../../shared/toolkits.ts'
import { appHasEvent, valuesOf, type WorkflowState } from '../../../shared/workflow-blocks/index.ts'
import { appTriggerTypes, createAppTrigger, deleteAppTrigger, listenAppTriggers } from '../toolkit.ts'
import { picksOf, withPicks } from './app-pickers.ts'
import { startRun, workflowItem } from './runs.ts'
import { onWorkflowSaved, workflowData } from './workflow.ts'

db.exec(`
CREATE TABLE IF NOT EXISTS workflow_app_triggers (
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  block_id TEXT NOT NULL,
  config_hash TEXT NOT NULL,
  trigger_id TEXT,
  user_id TEXT NOT NULL,
  event TEXT NOT NULL,
  error TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (item_id, block_id)
);
CREATE INDEX IF NOT EXISTS workflow_app_triggers_id ON workflow_app_triggers(trigger_id);
`)

type Row = { item_id: string; block_id: string; config_hash: string; trigger_id: string | null; user_id: string; event: string; error: string | null }

export const appTriggerOf = (itemId: string, blockId: string) =>
  db.prepare('SELECT trigger_id, event, error, updated_at FROM workflow_app_triggers WHERE item_id = ? AND block_id = ?').get(itemId, blockId) as { trigger_id: string | null; event: string; error: string | null; updated_at: number } | undefined

/** Each App block with an event: the event switched on in Composio, again when its settings change; off when it goes. */
async function sync(item: Item, d: WorkflowState) {
  const userId = d.runsAs ?? item.created_by
  // Each event's settings with the block's picks in them (the spreadsheet picked on the block is the one it watches).
  const wanted = await Promise.all(
    Object.values(d.blocks)
      .filter((b) => b.type === 'app' && b.enabled !== false && appHasEvent(valuesOf(b)))
      .map(async (b) => {
        const v = valuesOf(b)
        const own = v.eventConfig && typeof v.eventConfig === 'object' && !Array.isArray(v.eventConfig) ? (v.eventConfig as Record<string, unknown>) : {}
        const toolkit = CONNECT[String(v.app ?? '')]
        const properties = toolkit ? ((await appTriggerTypes(toolkit).catch(() => [])).find((e) => e.slug === v.event)?.config.properties ?? {}) : {}
        const config = withPicks(String(v.app ?? ''), own, picksOf(v), properties)
        return { block: b, app: String(v.app ?? ''), event: String(v.event), config, hash: createHash('sha256').update(JSON.stringify([userId, v.app, v.event, config])).digest('hex') }
      }),
  )
  const rows = db.prepare('SELECT * FROM workflow_app_triggers WHERE item_id = ?').all(item.id) as Row[]
  for (const r of rows) {
    const keep = wanted.find((w) => w.block.id === r.block_id && w.hash === r.config_hash && r.trigger_id)
    if (keep) continue
    if (r.trigger_id) await deleteAppTrigger(r.trigger_id).catch((err) => console.error(`[workflow] app trigger ${r.trigger_id} not deleted: ${(err as Error).message}`))
    db.prepare('DELETE FROM workflow_app_triggers WHERE item_id = ? AND block_id = ?').run(item.id, r.block_id)
  }
  for (const w of wanted) {
    if (rows.some((r) => r.block_id === w.block.id && r.config_hash === w.hash && r.trigger_id)) continue
    let triggerId: string | null = null
    let error: string | null = null
    try {
      if (!CONNECT[w.app]) throw new Error(`"${w.app}" is not a Tool kit app.`)
      triggerId = await createAppTrigger(userId, w.event, w.config)
    } catch (err) {
      // Composio's own message, without its JSON around it.
      const raw = (err as Error).message
      error = raw.match(/"message":"([^"]+)"/)?.[1] ?? raw
      if (/ConnectedAccountNotFound|No connected account/.test(raw)) error = `${w.app} is not connected for the person this workflow runs as. Connect it in Tool kit: the event switches on when you come back.`
    }
    db.prepare(
      `INSERT INTO workflow_app_triggers (item_id, block_id, config_hash, trigger_id, user_id, event, error, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (item_id, block_id) DO UPDATE SET config_hash = excluded.config_hash, trigger_id = excluded.trigger_id, user_id = excluded.user_id, event = excluded.event, error = excluded.error, updated_at = excluded.updated_at`,
    ).run(item.id, w.block.id, w.hash, triggerId, userId, w.event, error, now())
  }
}

/**
 * One event from Composio: the block whose trigger it is starts a run with the event's fields (`payload`).
 * Every delivery of ours is logged part by part (payload, originalPayload, metadata: their size, keys, and
 * whether originalPayload is the same as payload), so what Composio sends is on record.
 */
function deliver(event: { id: string; triggerSlug: string; payload?: Record<string, unknown>; originalPayload?: Record<string, unknown>; metadata?: { id?: string } & Record<string, unknown> }) {
  const ids = [event.id, event.metadata?.id].filter(Boolean)
  const row = ids.map((id) => db.prepare('SELECT * FROM workflow_app_triggers WHERE trigger_id = ?').get(id) as Row | undefined).find(Boolean)
  if (!row) return // another project's trigger on the shared Composio project
  const part = (v: unknown) => (v && typeof v === 'object' ? `${(JSON.stringify(v) ?? '').length.toLocaleString('en-US')} characters, keys: ${Object.keys(v).join(', ')}` : String(v))
  const same = JSON.stringify(event.originalPayload) === JSON.stringify(event.payload)
  console.log(
    `[workflow] app event ${event.triggerSlug} for ${row.item_id} block ${row.block_id}\n` +
      `  payload: ${part(event.payload)}\n  originalPayload: ${same ? 'the same as payload' : part(event.originalPayload)}\n  metadata: ${JSON.stringify(event.metadata ?? null)}`,
  )
  const item = workflowItem(row.item_id)
  const block = item ? workflowData(item).blocks[row.block_id] : undefined
  if (!item || !block || block.enabled === false) return
  try {
    startRun(item, { startedBy: `${valuesOf(block).app} event`, trigger: row.block_id, input: event.payload ?? {}, concurrent: true })
  } catch (err) {
    console.error(`[workflow] ${row.item_id} app event did not start a run: ${(err as Error).message}`)
  }
}

/**
 * After the person connects apps in Tool kit: each workflow that runs as them and has an App event of one of
 * those apps not switched on yet (it was not connected at the last save) is switched on now, without a save.
 */
export async function retryAppTriggers(userId: string, connected: string[]) {
  const items = db.prepare(`SELECT id FROM items WHERE type = 'workflow' AND data LIKE '%"app"%'`).all() as Array<{ id: string }>
  for (const { id } of items) {
    const item = workflowItem(id)
    if (!item) continue
    const d = workflowData(item)
    if ((d.runsAs ?? item.created_by) !== userId) continue
    const waiting = Object.values(d.blocks).some((b) => {
      const v = valuesOf(b)
      return b.type === 'app' && b.enabled !== false && appHasEvent(v) && connected.includes(CONNECT[String(v.app)]) && !appTriggerOf(item.id, b.id)?.trigger_id
    })
    if (waiting) await sync(item, d).catch((err) => console.error(`[workflow] ${id} app triggers`, err))
  }
}

export function startAppTriggers() {
  onWorkflowSaved(() => {}, (item, d) => void sync(item, d).catch((err) => console.error('[workflow] app triggers', err)))
  void listenAppTriggers(deliver).catch((err) => console.error('[workflow] Composio live events did not start:', (err as Error).message))
}
