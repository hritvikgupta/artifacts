/**
 * past_runs: the Agent's own earlier runs of this step (this workflow's block), never another step's or another
 * workflow's. Without a run named, the list of them, newest first: when each ran, how it ended and its final result. With
 * a run, that run's log (its journal as pi recorded it: runtime/Journal.ts transcript), a page at a time, so nothing in it
 * is cut. With a query, where a text occurs in those logs, each place with the offset to read it from. It only reads.
 */
import { db } from '../../../db.ts'
import { memoryKeyOf, resultOf } from '../../memory.ts'
import { Journal } from '../runtime/Journal.ts'
import { JournalConnection } from '../runtime/JournalConnection.ts'
import type { AgentTool } from './AgentTool.ts'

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

const iso = (at: number | null) => (at ? new Date(at).toISOString() : null)

export class PastRunsTool implements AgentTool {
  readonly name = 'past_runs'
  readonly description =
    "Your own earlier runs of this step (never another step's). With no arguments: the list of them, newest first, each with when it ran, how it ended and the start of its final result (10 a page; offset gives the next page). With run_id: that run's log, everything you did in it in order (your reasoning, what you said, each tool call with its arguments and what came back, your answer), 8,000 characters a page from offset (next_offset gives the next page). With query: where that exact text occurs in your runs' logs (in run_id's alone when it is given), each place with its run_id and the offset to read it from."
  readonly parameters = {
    type: 'object',
    properties: {
      run_id: { type: 'string', description: 'An earlier run, from the list: read its log (or, with query, search it alone).' },
      offset: { type: 'integer', minimum: 0, description: "Where to start: a character of the run's log, or, with no run_id, a run of the list." },
      query: { type: 'string', minLength: 2, maxLength: 200, description: "A text to find in your runs' logs (case does not matter)." },
    },
    additionalProperties: false,
  }
  readonly replay = 'safe' as const

  /** This step's runs: those whose Agent left a journal (its block ran in them). */
  private static readonly MINE = `FROM workflow_runs r WHERE r.item_id = ? AND r.id != ? AND EXISTS (SELECT 1 FROM pi_metadata m WHERE m.run_id = r.id || '/' || ?)`

  constructor(private readonly o: { spaceId: string; workflowId: string; blockId: string; runId: string }) {
    // The journals' tables, made when pi's connection first opens.
    JournalConnection.shared()
  }

  async run(args: Record<string, unknown>): Promise<unknown> {
    const run_id = typeof args.run_id === 'string' ? args.run_id : undefined
    const offset = typeof args.offset === 'number' ? args.offset : 0
    const query = typeof args.query === 'string' ? args.query : undefined
    if (query) return this.search(query, run_id)
    if (run_id) return this.page(run_id, offset)
    return this.list(offset)
  }

  /** Where `query` occurs in the logs: of `run_id`, or of the last SEARCHED runs. */
  private async search(query: string, run_id: string | undefined) {
    const needle = query.toLowerCase()
    const searched = run_id ? [this.runOf(run_id)] : this.runs(SEARCHED, 0)
    const hits: Array<{ run_id: string; started: string | null; offset: number; text: string }> = []
    for (const r of searched) {
      const text = await this.log(r.id)
      const lower = text.toLowerCase()
      for (let at = lower.indexOf(needle); at >= 0 && hits.length < HITS; at = lower.indexOf(needle, at + needle.length))
        hits.push({ run_id: r.id, started: iso(r.started_at), offset: Math.max(0, at - AROUND), text: text.slice(Math.max(0, at - AROUND), at + needle.length + AROUND) })
      if (hits.length >= HITS) break
    }
    return { query, searched_runs: searched.length, hits, more: hits.length >= HITS }
  }

  /** A page of one run's log. */
  private async page(run_id: string, offset: number) {
    const r = this.runOf(run_id)
    const text = await this.log(r.id)
    const end = Math.min(text.length, offset + PAGE)
    return { run_id: r.id, started: iso(r.started_at), ended: iso(r.ended_at), ...this.ending(r), total_chars: text.length, offset, next_offset: end < text.length ? end : null, text: text.slice(offset, end) }
  }

  /** A page of the list of its runs, newest first, each with the start of its final result. */
  private list(offset: number) {
    const o = this.o
    const key = memoryKeyOf(o.workflowId, o.blockId)
    const total = (db.prepare(`SELECT COUNT(*) AS n ${PastRunsTool.MINE}`).get(o.workflowId, o.runId, o.blockId) as { n: number }).n
    const page = this.runs(RUNS_PAGE, offset)
    return {
      total,
      next_offset: offset + page.length < total ? offset + page.length : null,
      runs: page.map((r) => {
        const result = resultOf(o.spaceId, key, r.id)
        return { run_id: r.id, started: iso(r.started_at), ended: iso(r.ended_at), ...this.ending(r), result: result === undefined ? null : result.length > PREVIEW ? `${result.slice(0, PREVIEW)}… [${result.length} characters: all of it is at the end of this run's log]` : result }
      }),
    }
  }

  private runs(limit: number, offset: number): RunRow[] {
    return db.prepare(`SELECT r.id, r.started_at, r.ended_at, r.status, r.error, r.blocks ${PastRunsTool.MINE} ORDER BY r.started_at DESC LIMIT ? OFFSET ?`).all(this.o.workflowId, this.o.runId, this.o.blockId, limit, offset) as RunRow[]
  }

  private runOf(id: string): RunRow {
    const row = db.prepare(`SELECT r.id, r.started_at, r.ended_at, r.status, r.error, r.blocks ${PastRunsTool.MINE} AND r.id = ?`).get(this.o.workflowId, this.o.runId, this.o.blockId, id) as RunRow | undefined
    if (row) return row
    throw new Error(id === this.o.runId ? `"${id}" is this run: what you did in it is your conversation.` : `There is no earlier run "${id}" of this step. Call past_runs with no run_id for the list.`)
  }

  /** How this step ended in the run: its block's state there, or, never finished, the run's. */
  private ending(r: RunRow) {
    const b = (JSON.parse(r.blocks) as Record<string, { status?: string; error?: string }>)[this.o.blockId]
    if (b?.status === 'done') return { status: 'done' }
    if (b?.status === 'failed') return { status: 'failed', error: b.error ?? null }
    if (r.status === 'running' || r.status === 'paused') return { status: 'running' }
    return { status: 'did not finish', error: r.error }
  }

  private log(id: string): Promise<string> {
    return Journal.of(id, this.o.blockId).transcript()
  }
}
