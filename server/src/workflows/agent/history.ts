/**
 * The Agent's history tool, past_runs: its own earlier runs of this step (this workflow's block), never another
 * step's or another workflow's. Without a run named, the list of them, newest first: when each ran, how it ended and
 * its final result. With a run, that run's log (AgentSteps.transcript), a page at a time, so nothing in it is cut.
 * With a query, where a text occurs in those logs, each place with the offset to read it from.
 */
import { tool } from 'ai'
import { z } from 'zod'
import { db } from '../../db.ts'
import { memoryKeyOf, resultOf } from '../memory.ts'
import { AgentSteps } from './steps.ts'

/** Characters of a log a page gives. */
const PAGE = 8_000
/** Runs the list gives a page. */
const RUNS_PAGE = 10
/** Characters of each run's final result the list shows (all of it is at the end of its log). */
const PREVIEW = 1_000
/** Places a query gives at most, and the characters around each. */
const HITS = 20
const AROUND = 150
/** Runs a query searches when no run is named, newest first. */
const SEARCHED = 50

type RunRow = { id: string; started_at: number; ended_at: number | null; status: string; error: string | null; blocks: string }

export function pastRunsTool(o: { spaceId: string; workflowId: string; blockId: string; runId: string }) {
  const iso = (at: number | null) => (at ? new Date(at).toISOString() : null)
  const mine = `FROM workflow_runs r WHERE r.item_id = ? AND r.id != ? AND EXISTS (SELECT 1 FROM workflow_agent_steps s WHERE s.run_id = r.id AND s.block_id = ?)`
  const runs = (limit: number, offset: number) =>
    db.prepare(`SELECT r.id, r.started_at, r.ended_at, r.status, r.error, r.blocks ${mine} ORDER BY r.started_at DESC LIMIT ? OFFSET ?`).all(o.workflowId, o.runId, o.blockId, limit, offset) as RunRow[]
  const runOf = (id: string) => {
    const row = db.prepare(`SELECT r.id, r.started_at, r.ended_at, r.status, r.error, r.blocks ${mine} AND r.id = ?`).get(o.workflowId, o.runId, o.blockId, id) as RunRow | undefined
    if (row) return row
    throw new Error(id === o.runId ? `"${id}" is this run: what you did in it is your conversation.` : `There is no earlier run "${id}" of this step. Call past_runs with no run_id for the list.`)
  }
  // How this step ended in the run: its block's state there, or, never finished, the run's.
  const ending = (r: RunRow) => {
    const b = (JSON.parse(r.blocks) as Record<string, { status?: string; error?: string }>)[o.blockId]
    if (b?.status === 'done') return { status: 'done' }
    if (b?.status === 'failed') return { status: 'failed', error: b.error ?? null }
    if (r.status === 'running' || r.status === 'paused') return { status: 'running' }
    return { status: 'did not finish', error: r.error }
  }
  const log = (id: string) => new AgentSteps(id, o.blockId).transcript()
  const key = memoryKeyOf(o.workflowId, o.blockId)

  return tool({
    description:
      "Your own earlier runs of this step (never another step's). With no arguments: the list of them, newest first, each with when it ran, how it ended and the start of its final result (10 a page; offset gives the next page). With run_id: that run's log, everything you did in it in order (your reasoning, what you said, each tool call with its arguments and what came back, your answer), 8,000 characters a page from offset (next_offset gives the next page). With query: where that exact text occurs in your runs' logs (in run_id's alone when it is given), each place with its run_id and the offset to read it from.",
    inputSchema: z.object({
      run_id: z.string().optional().describe('An earlier run, from the list: read its log (or, with query, search it alone).'),
      offset: z.number().int().min(0).optional().describe("Where to start: a character of the run's log, or, with no run_id, a run of the list."),
      query: z.string().min(2).max(200).optional().describe('A text to find in your runs\' logs (case does not matter).'),
    }),
    async execute({ run_id, offset = 0, query }) {
      if (query) {
        const needle = query.toLowerCase()
        const searched = run_id ? [runOf(run_id)] : runs(SEARCHED, 0)
        const hits: Array<{ run_id: string; started: string | null; offset: number; text: string }> = []
        for (const r of searched) {
          const text = log(r.id)
          const lower = text.toLowerCase()
          for (let at = lower.indexOf(needle); at >= 0 && hits.length < HITS; at = lower.indexOf(needle, at + needle.length))
            hits.push({ run_id: r.id, started: iso(r.started_at), offset: Math.max(0, at - AROUND), text: text.slice(Math.max(0, at - AROUND), at + needle.length + AROUND) })
          if (hits.length >= HITS) break
        }
        return { query, searched_runs: searched.length, hits, more: hits.length >= HITS }
      }
      if (run_id) {
        const r = runOf(run_id)
        const text = log(r.id)
        const end = Math.min(text.length, offset + PAGE)
        return { run_id: r.id, started: iso(r.started_at), ended: iso(r.ended_at), ...ending(r), total_chars: text.length, offset, next_offset: end < text.length ? end : null, text: text.slice(offset, end) }
      }
      const total = (db.prepare(`SELECT COUNT(*) AS n ${mine}`).get(o.workflowId, o.runId, o.blockId) as { n: number }).n
      const page = runs(RUNS_PAGE, offset)
      return {
        total,
        next_offset: offset + page.length < total ? offset + page.length : null,
        runs: page.map((r) => {
          const result = resultOf(o.spaceId, key, r.id)
          return { run_id: r.id, started: iso(r.started_at), ended: iso(r.ended_at), ...ending(r), result: result === undefined ? null : result.length > PREVIEW ? `${result.slice(0, PREVIEW)}… [${result.length} characters: all of it is at the end of this run's log]` : result }
        }),
      }
    },
  })
}
