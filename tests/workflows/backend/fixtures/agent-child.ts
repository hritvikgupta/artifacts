/**
 * One process of an Agent's run on pi (agent-resume.test.ts), over the folio.db of the folder it is given: it runs the
 * Agent of run `run_1` as the Agent block does (lib/pi.ts runAgent), and kills itself (SIGKILL, as a crash of
 * Artifacts) at KILL_AT. With RESUMED=1 it is the block the engine runs again after a restart. Each event is a JSON line
 * in the log file the test reads.
 *
 * The task: look Ana up (`lookup`, which only reads), add her (`add_records`, which writes), then answer. The scripted
 * model decides from what its request holds, so a process that goes on asks it as the first one would: `lookup` until
 * it has lookup's result, then `add_records`, then the answer, which lists what each tool came back with.
 *
 * KILL_AT: `in-lookup` and `in-add` inside the tool, after it started; `asking-add` and `asking-answer` inside the
 * model's request for that turn; `after-answer` once the answer is committed and the Harness let go.
 */
import fs from 'node:fs'

const [dataDir, logFile] = process.argv.slice(2)
process.env.ARTIFACTS_DATA_DIR = dataDir
const { call, runAgent, scriptedModels, submit, testTool, toolResults, writesOf } = await import('../../lib/pi.ts')

const log = (row: Record<string, unknown>) => fs.appendFileSync(logFile, `${JSON.stringify({ pid: process.pid, ...row })}\n`)
const dieAt = (point: string) => {
  if (process.env.KILL_AT !== point) return
  log({ event: 'killed', at: point })
  process.kill(process.pid, 'SIGKILL')
  for (;;);
}

const models = scriptedModels()
models.script(
  Array.from({ length: 12 }, () => (messages: Parameters<typeof toolResults>[0]) => {
    const results = toolResults(messages)
    const has = (name: string) => results.some((r) => r.name === name)
    const next = !has('lookup') ? 'lookup' : !has('add_records') ? 'add_records' : 'answer'
    log({ event: 'request', next })
    if (next === 'add_records') dieAt('asking-add')
    if (next === 'answer') dieAt('asking-answer')
    if (next === 'lookup') return call('lookup', { name: 'Ana' })
    if (next === 'add_records') return call('add_records', { rows: [{ Name: 'Ana Ruiz' }] })
    return submit({ content: results.map((r) => `${r.name}=${r.text}`).join(' | ') })
  }),
)

const writes = writesOf()
const lookup = testTool('lookup', {
  safe: true,
  run: async (args) => {
    log({ event: 'tool', name: 'lookup', args })
    dieAt('in-lookup')
    return 'Ana Ruiz works at Acme.'
  },
})
const add = testTool('add_records', {
  run: async (args) => {
    log({ event: 'tool', name: 'add_records', args })
    writes.wrote('db_1')
    dieAt('in-add')
    return 'added 1 record'
  },
})

try {
  const out = await runAgent({ runId: 'run_1', resumed: process.env.RESUMED === '1', tools: [lookup.tool, add.tool], writes, user: '# Task\nLook Ana up, then add her to the Leads table.' })
  dieAt('after-answer')
  log({ event: 'end', record: out.record, tries: out.tries, restored: out.restored ?? null, calls: out.report.calls.map((c) => ({ name: c.name, error: c.error ?? null, result: c.result ?? null })) })
} catch (err) {
  log({ event: 'failed', message: (err as Error).message, unanswered: (err as { unanswered?: unknown }).unanswered ?? null })
}
process.exit(0)
