/**
 * An Agent that a restart of Artifacts cuts goes on from its journal (agent/runtime/BlockRun.ts; pi-durable's rules, as
 * AgentRun's node runner relies on them). Each case runs the Agent in a process of its own (fixtures/agent-child.ts),
 * over a database of its own (a scratch folder): the first is killed (SIGKILL) at one point, and the next is the
 * block the engine runs again after the restart (resumed). The scripted model asks the same as a real one would: look
 * Ana up (a tool that only reads), add her (a tool that writes), answer.
 * - A turn the model had answered is not asked again; a request the restart cut is asked again.
 * - A call that only reads, cut while it ran, runs again with the same arguments; a call that writes is not run again,
 *   and the model is told it was cut and may have partly run. A call cut 5 times in a row is not run again.
 * - What a try wrote before the restart comes back to its toolkit.
 * - An Agent that had answered asks nothing again: its answer is the one it gave.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, describe, test } from 'node:test'

const ROOT = path.resolve(import.meta.dirname, '../../..')
const CHILD = path.join(import.meta.dirname, 'fixtures/agent-child.ts')
const dirs: string[] = []
after(() => {
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true })
})

type Row = { pid: number; event: string; [k: string]: any }
/** A scratch folder of its own for one Agent's run, and the processes that run it, in turn. */
function agentRun() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-resume-'))
  dirs.push(dir)
  const logFile = path.join(dir, 'log.jsonl')
  fs.writeFileSync(logFile, '')
  const rows = (): Row[] => fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
  /** One process: killed at `killAt`, or run to the end; `resumed` as the block run again after a restart. */
  const process_ = (o: { killAt?: string; resumed?: boolean }) => {
    const ran = spawnSync(process.execPath, ['--import', 'tsx', CHILD, dir, logFile], {
      cwd: ROOT,
      env: { ...process.env, KILL_AT: o.killAt ?? '', RESUMED: o.resumed ? '1' : '0' },
      encoding: 'utf8',
      timeout: 120_000,
    })
    if (o.killAt) assert.equal(ran.signal, 'SIGKILL', `killed at ${o.killAt}:\n${ran.stderr}`)
    else assert.equal(ran.status, 0, ran.stderr)
    return ran
  }
  return { rows, run: process_ }
}
const of = (rows: Row[], event: string) => rows.filter((r) => r.event === event)
const ended = (rows: Row[]) => {
  const end = of(rows, 'end')
  assert.equal(end.length, 1, JSON.stringify(rows, null, 1))
  return end[0]
}
/** A result pi gives the model in place of a tool's: its reason, as pi renders a call's error diagnostics. */
const fromPi = (reason: string) => `<harness>\n[error] ${reason}\n</harness>`
const INTERRUPTED = 'Tool add_records was interrupted and may have partially run'

describe('an Agent with no restart', () => {
  test('looks up, adds, answers: three requests, each tool once', () => {
    const a = agentRun()
    a.run({})
    const rows = a.rows()
    assert.deepEqual(of(rows, 'request').map((r) => r.next), ['lookup', 'add_records', 'answer'])
    assert.deepEqual(of(rows, 'tool').map((r) => r.name), ['lookup', 'add_records'])
    const end = ended(rows)
    assert.deepEqual(end.record, { content: 'lookup=Ana Ruiz works at Acme. | add_records=added 1 record' })
    assert.deepEqual(end.calls.map((c: { name: string }) => c.name), ['lookup', 'add_records', 'submit'])
    assert.equal(end.tries, 1)
  })
})

describe('a call a restart cut while it ran', () => {
  test('one that only reads runs again, with the same arguments; the model is not asked that turn again', () => {
    const a = agentRun()
    a.run({ killAt: 'in-lookup' })
    a.run({ resumed: true })
    const rows = a.rows()
    const [first, second] = [...new Set(rows.map((r) => r.pid))]
    assert.deepEqual(of(rows, 'tool').map((r) => [r.pid === first ? 1 : 2, r.name, r.args]), [
      [1, 'lookup', { name: 'Ana' }],
      [2, 'lookup', { name: 'Ana' }],
      [2, 'add_records', { rows: [{ Name: 'Ana Ruiz' }] }],
    ])
    assert.deepEqual(of(rows, 'request').map((r) => [r.pid === second ? 2 : 1, r.next]), [[1, 'lookup'], [2, 'add_records'], [2, 'answer']])
    const end = ended(rows)
    assert.deepEqual(end.record, { content: 'lookup=Ana Ruiz works at Acme. | add_records=added 1 record' })
    // The same try: the engine ran the block again, not a new try of it.
    assert.equal(end.tries, 1)
    assert.deepEqual(end.calls[0], { name: 'lookup', error: null, result: 'Ana Ruiz works at Acme.' })
  })

  test('one that writes is not run again: the model is told it was cut and may have partly run, and goes on', () => {
    const a = agentRun()
    a.run({ killAt: 'in-add' })
    a.run({ resumed: true })
    const rows = a.rows()
    assert.deepEqual(of(rows, 'tool').map((r) => r.name), ['lookup', 'add_records'])
    const end = ended(rows)
    assert.deepEqual(end.record, { content: `lookup=Ana Ruiz works at Acme. | add_records=${fromPi(INTERRUPTED)}` })
    // The block's record of its tool calls holds the reason too.
    assert.equal(end.calls[1].name, 'add_records')
    assert.equal(end.calls[1].error, INTERRUPTED)
  })

  test('one cut 5 times in a row is not run again: the model is told so, and goes on', () => {
    const a = agentRun()
    for (let i = 0; i < 5; i++) a.run({ killAt: 'in-lookup', resumed: i > 0 })
    a.run({ resumed: true })
    const rows = a.rows()
    assert.equal(of(rows, 'tool').filter((r) => r.name === 'lookup').length, 5)
    const end = ended(rows)
    assert.deepEqual(end.record, { content: `lookup=${fromPi('Tool lookup was interrupted 5 times in a row; it is not run again')} | add_records=added 1 record` })
  })
})

describe('a model request a restart cut', () => {
  test('is asked again; the calls before it are not run again', () => {
    const a = agentRun()
    a.run({ killAt: 'asking-add' })
    a.run({ resumed: true })
    const rows = a.rows()
    assert.deepEqual(of(rows, 'request').map((r) => r.next), ['lookup', 'add_records', 'add_records', 'answer'])
    assert.deepEqual(of(rows, 'tool').map((r) => r.name), ['lookup', 'add_records'])
    assert.deepEqual(ended(rows).record, { content: 'lookup=Ana Ruiz works at Acme. | add_records=added 1 record' })
  })
})

describe('what the Agent wrote before a restart', () => {
  test('comes back to its toolkit with the try it goes on in', () => {
    const a = agentRun()
    a.run({ killAt: 'asking-answer' })
    a.run({ resumed: true })
    const end = ended(a.rows())
    assert.deepEqual(end.restored.touched, ['db_1'])
    assert.equal(typeof end.restored.startedAt, 'number')
    assert.deepEqual(end.record, { content: 'lookup=Ana Ruiz works at Acme. | add_records=added 1 record' })
  })
})

describe('an Agent that had answered when the restart came', () => {
  test('asks nothing again, and its answer is the one it gave', () => {
    const a = agentRun()
    a.run({ killAt: 'after-answer' })
    const before = of(a.rows(), 'request').length
    a.run({ resumed: true })
    const rows = a.rows()
    assert.equal(of(rows, 'request').length, before)
    assert.equal(of(rows, 'tool').length, 2)
    assert.deepEqual(ended(rows).record, { content: 'lookup=Ana Ruiz works at Acme. | add_records=added 1 record' })
  })
})
