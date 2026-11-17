/**
 * Restarting the local API server in the middle of a run, and reading a run as the server stores it. The server runs
 * under `tsx watch` (npm run dev), which stops it and starts it again when its entry file changes.
 */
import fs from 'node:fs'
import path from 'node:path'
import { API } from './env.ts'

const { db } = await import('../../../server/src/db.ts')
const { Journal } = await import('../../../server/src/workflows/agent/runtime/Journal.ts')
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
/** An entry of an Agent's journal as pi stores it: its kind, and its model message. */
export type JournalEntry = { kind: string; model?: Array<{ role: string; content?: any; toolCallId?: string; toolName?: string; isError?: boolean }> }
/** The entries of an Agent's journal in a run (agent/runtime/Journal.ts: its pi_ rows under `<run id>/<block id>`), oldest first. */
export const agentEntries = (runId: string, blockId: string) => (db.prepare('SELECT record FROM pi_entries WHERE run_id = ? ORDER BY id').all(Journal.key(runId, blockId)) as Array<{ record: string }>).map((r) => JSON.parse(r.record) as JournalEntry)
const textOf = (content: unknown): string => (typeof content === 'string' ? content : Array.isArray(content) ? content.map((p) => (p?.type === 'text' ? p.text : '')).join('') : '')
/** The task an Agent was given in a run: the first user message of its journal. */
export const agentTask = (runId: string, blockId: string) => textOf(agentEntries(runId, blockId).find((e) => e.kind === 'pi.user')?.model?.[0]?.content)
/** The tool calls an Agent made in a run, from its journal, in order: each with what came back, once it has. */
export function agentCalls(runId: string, blockId: string) {
  const calls: Array<{ id: string; name: string; arguments: unknown; result?: { text: string; isError: boolean } }> = []
  for (const e of agentEntries(runId, blockId)) {
    const m = e.model?.[0]
    if (e.kind === 'pi.assistant') for (const p of (m?.content as Array<Record<string, any>>) ?? []) if (p.type === 'toolCall') calls.push({ id: p.id, name: p.name, arguments: p.arguments })
    if (e.kind === 'pi.tool-result') {
      const c = calls.find((x) => x.id === m?.toolCallId)
      if (c) c.result = { text: textOf(m?.content), isError: !!m?.isError }
    }
  }
  return calls
}
/** How many times a restart cut each of an Agent's tool calls in a run (the restarts pi gave its task), by call id. */
export function agentCallRestarts(runId: string, blockId: string) {
  const out = new Map<string, number>()
  const rows = db.prepare("SELECT value FROM pi_commit_writes WHERE run_id = ? AND kind = 'task' ORDER BY seq").all(Journal.key(runId, blockId)) as Array<{ value: string }>
  for (const { value } of rows) {
    const task = JSON.parse(value) as { kind: string; input?: { callId?: string }; restarts?: number }
    if (task.kind !== 'pi.tool' || !task.input?.callId) continue
    out.set(task.input.callId, Math.max(out.get(task.input.callId) ?? 0, task.restarts ?? 0))
  }
  return out
}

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
