/**
 * One process of an Agent's run in its workflow run's computer (computer.test.ts), over the folio.db of the folder it is
 * given: it opens run `runId`'s computer as the Agent block does (RunComputer.for), runs the Agent on it, and with
 * KILL_AT=in-bash kills itself (SIGKILL, as a crash of Artifacts) once its bash call has started in the computer. With
 * RESUMED=1 it is the block the engine runs again after the restart. Each event is a JSON line in the log file.
 *
 * The task, decided from what the request holds: write notes/plan.txt, then run a long bash command, then read
 * notes/plan.txt back and answer with it and with what bash came back with.
 */
import fs from 'node:fs'

const [dataDir, logFile, runId] = process.argv.slice(2)
process.env.ARTIFACTS_DATA_DIR = dataDir
const { call, runAgent, scriptedModels, submit, toolResults } = await import('../../lib/pi.ts')
const { RunComputer } = await import('../../../../server/src/workflows/agent/computer/RunComputer.ts')

const log = (row: Record<string, unknown>) => fs.appendFileSync(logFile, `${JSON.stringify({ pid: process.pid, ...row })}\n`)

const computer = await RunComputer.for({ runId, workflowId: 'wf_computer' })
if (!computer) {
  log({ event: 'no-computer' })
  process.exit(0)
}
log({ event: 'computer', id: computer.record.computerId, name: computer.record.computerName, generation: computer.record.generation, root: computer.root })

const tools = computer.tools().map((tool) =>
  tool.name !== 'bash' || process.env.KILL_AT !== 'in-bash'
    ? tool
    : {
        ...tool,
        execute: async (args: never, api: never, context: never) => {
          const running = tool.execute(args, api, context)
          // The command has started in the computer: the crash comes while it runs.
          await new Promise((resolve) => setTimeout(resolve, 1500))
          log({ event: 'killed', at: 'in-bash' })
          process.kill(process.pid, 'SIGKILL')
          return running
        },
      },
)

const models = scriptedModels()
models.script(
  Array.from({ length: 8 }, () => (messages: Parameters<typeof toolResults>[0]) => {
    const results = toolResults(messages)
    const of = (name: string) => results.filter((r) => r.name === name).at(-1)
    if (!of('write')) return call('write', { path: 'notes/plan.txt', content: 'step one done' })
    if (!of('bash')) return call('bash', { command: 'sleep 30 && echo late' })
    if (!of('read')) return call('read', { path: 'notes/plan.txt' })
    return submit({ content: `${of('read')!.text} | bash: ${of('bash')!.text}` })
  }),
)

const done = await runAgent({ runId, blockId: 'agent', resumed: process.env.RESUMED === '1', computer: { env: computer.env(), cwd: computer.root, tools } })
log({ event: 'answered', record: done.record, calls: done.report.calls.map((c) => ({ name: c.name, error: c.error ?? null })) })
await computer.connection.close()
process.exit(0)
