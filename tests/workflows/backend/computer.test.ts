/**
 * A workflow run's computer (agent/computer/), on this machine's Docker, with a scripted model and a database of its own
 * (a scratch folder), not the app's:
 * - One computer per run, made when its first Agent starts and kept (its provider, its id, its folder) in folio.db.
 * - Every Agent of the run works in it: what one Agent writes and computes there, the next one reads.
 * - Each run has its own: another run's computer is another container, and holds none of its files.
 * - A restart of Artifacts in the middle of a command: the run goes on in the same computer, its files there; the cut
 *   bash call is answered as interrupted (pi's rule), never run again.
 * - A computer lost (its container gone) is made again for the run, its folder's files kept.
 * - When the run ends its computer is deleted, its folder with it; one a restart left behind is deleted at start.
 * - One the provider made but folio.db never recorded (a restart while it was being made) is kept while its run goes
 *   on and deleted once the run has ended; a computer another server made (another database, same provider) is never
 *   touched.
 * - An Agent's tools (pi's read, write, edit and bash, as pi ships them) reach any file of the computer, which is the
 *   run's alone; a relative path starts in the run's folder. The Runs tab's record of each call is pi's own, bash's
 *   output included.
 * - A workflow's VM settings: its size and internet make the run's computer; its files, from its person's Data, are in
 *   files/, and a file added while a run goes on reaches that run's computer.
 * Docker must answer; with no usable Docker, every case is skipped, saying so.
 */
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'computer-'))
process.env.ARTIFACTS_DATA_DIR = dir
const { call, runAgent, scriptedModels, submit, toolResults } = await import('../lib/pi.ts')
const { db } = await import('../../../server/src/db.ts')
const { ComputerHost } = await import('../../../server/src/workflows/agent/computer/ComputerHost.ts')
const { ComputerStore } = await import('../../../server/src/workflows/agent/computer/ComputerStore.ts')
const { RunComputer } = await import('../../../server/src/workflows/agent/computer/RunComputer.ts')
// The runs' table as runs.ts makes it (the columns ComputerStore.ended reads).
db.exec("CREATE TABLE IF NOT EXISTS workflow_runs (id TEXT PRIMARY KEY, item_id TEXT NOT NULL, status TEXT NOT NULL, started_by TEXT NOT NULL, only_block TEXT, input TEXT NOT NULL DEFAULT '{}', blocks TEXT NOT NULL DEFAULT '{}', error TEXT, started_at INTEGER NOT NULL, ended_at INTEGER)")

const CHILD = path.join(import.meta.dirname, 'fixtures/computer-child.ts')
const host = await ComputerHost.get().catch(() => undefined)
const skip = host ? false : 'no usable Docker on this machine'
const models = scriptedModels()
const made: string[] = []
after(async () => {
  models.reset()
  for (const runId of made) await RunComputer.release(runId).catch(() => {})
  fs.rmSync(dir, { recursive: true, force: true })
})

/** The Docker container of this id, as Docker reports it; undefined when there is none. */
const container = (id: string) => {
  try {
    return JSON.parse(execFileSync('docker', ['inspect', id], { encoding: 'utf8' }))[0] as { State: { Running: boolean }; Config: { Labels: Record<string, string> } }
  } catch {
    return undefined
  }
}
/** The run's computer for an Agent, as the Agent block gives it. */
const forAgent = (c: NonNullable<Awaited<ReturnType<typeof RunComputer.for>>>) => ({ env: c.env(), cwd: c.root, tools: c.tools() })

describe("a run's computer, shared by its Agents", { skip }, () => {
  const runId = 'run_shared'
  let first: NonNullable<Awaited<ReturnType<typeof RunComputer.for>>>
  before(async () => {
    first = (await RunComputer.for({ runId, workflowId: 'wf_1' }))!
    made.push(runId)
  })

  test('made once for the run, and kept: its provider, its id, its folder', async () => {
    assert.equal(await RunComputer.for({ runId, workflowId: 'wf_1' }), first)
    const kept = ComputerStore.get(runId)!
    assert.deepEqual([kept.provider, kept.status, kept.root, kept.generation, kept.workflowId], ['docker', 'active', '/workspace', 1, 'wf_1'])
    assert.equal(kept.computerId, first.record.computerId)
    const c = container(kept.computerId)!
    assert.equal(c.State.Running, true)
    assert.equal(c.Config.Labels['artifacts.run'], runId)
    assert.equal(c.Config.Labels['artifacts.workflow'], 'wf_1')
  })

  test('what one Agent writes and computes there, the next one reads', async () => {
    models.script([
      call('write', { path: 'data/leads.csv', content: 'name,score\nAna,5\nBo,2\nCy,4\n' }),
      call('bash', { command: "python3 -c \"import csv; rows=list(csv.DictReader(open('data/leads.csv'))); hot=[r['name'] for r in rows if int(r['score'])>=4]; open('data/hot.txt','w').write(','.join(hot)); print(len(hot), 'hot')\"" }),
      (messages) => submit({ content: `wrote data/hot.txt: ${toolResults(messages).at(-1)!.text.trim()}` }),
    ])
    const one = await runAgent({ runId, blockId: 'first', computer: forAgent(first) })
    assert.equal((one.record as { content: string }).content, 'wrote data/hot.txt: 2 hot')
    const second = (await RunComputer.for({ runId, workflowId: 'wf_1' }))!
    models.script([call('read', { path: 'data/hot.txt' }), call('bash', { command: 'ls data && pwd' }), (messages) => submit({ content: toolResults(messages).map((r) => r.text.trim()).join(' | ') })])
    const two = await runAgent({ runId, blockId: 'second', computer: forAgent(second) })
    assert.match((two.record as { content: string }).content, /Ana,Cy/)
    assert.match((two.record as { content: string }).content, /hot\.txt\nleads\.csv\n\/workspace/)
    // The task message lists the folder.
    assert.deepEqual(await second.listing(), ['data/ (2 entries)', '  data/hot.txt (6 B)', '  data/leads.csv (27 B)'])
  })

  test("an Agent's tools reach any file of the computer; the Runs tab keeps each call as pi recorded it", async () => {
    models.script([
      call('read', { path: '/etc/os-release' }),
      call('write', { path: '/tmp/agent-note.txt', content: 'from write' }),
      call('edit', { path: '/tmp/agent-note.txt', edits: [{ oldText: 'from write', newText: 'from edit' }] }),
      call('bash', { command: 'cat /tmp/agent-note.txt && echo && pwd && cat ../workspace/data/hot.txt' }),
      (messages) => submit({ content: toolResults(messages).map((r) => `${r.name}:${r.isError}`).join(' | ') }),
    ])
    const done = await runAgent({ runId, blockId: 'third', computer: forAgent(first) })
    assert.equal((done.record as { content: string }).content, 'read:false | write:false | edit:false | bash:false')
    const calls = done.report.calls
    assert.deepEqual(calls.map((c) => c.name), ['read', 'write', 'edit', 'bash', 'submit'])
    assert.match(String(calls[0].result ?? ''), /Debian/)
    // bash's output, in the record the Runs tab shows: what the command printed, from the run's folder.
    assert.equal(String(calls[3].result ?? '').trim(), 'from edit\n/workspace\nAna,Cy')
  })
})

describe("a workflow's VM settings (its page's VM panel)", { skip }, () => {
  test("size and internet make the run's computer; the workflow's files are in files/; a file added later reaches a run going on", async () => {
    const { storeData } = await import('../../../server/src/assets/data.ts')
    db.prepare("INSERT OR IGNORE INTO users (id, email, name, password_hash, color, created_at) VALUES ('u_vm', 'vm@test.local', 'VM test', 'x', '#000000', 1)").run()
    db.prepare("INSERT OR IGNORE INTO spaces (id, title, owner_id, share_token, created_at, updated_at) VALUES ('sp_vm', 'VM test', 'u_vm', 'token_vm', 1, 1)").run()
    // The workflow's files: files in its person's Data.
    const first = storeData('u_vm', 'regions.csv', 'text/csv', Buffer.from('region,manager\nWest,Ana\n'))
    const computer = { size: 'small', internet: false, files: [{ id: first.id, name: 'regions.csv', size: first.size }] }
    db.prepare("INSERT INTO items (id, space_id, type, title, position, data, created_by, created_at, updated_at) VALUES ('wf_vm', 'sp_vm', 'workflow', 'VM test', 1, ?, 'u_vm', 1, 1)").run(JSON.stringify({ blocks: {}, edges: [], computer }))
    const runId = 'run_vm'
    made.push(runId)
    db.prepare("INSERT INTO workflow_runs (id, item_id, status, started_by, started_at) VALUES (?, 'wf_vm', 'running', 'test', 1)").run(runId)
    const c = (await RunComputer.for({ runId, workflowId: 'wf_vm' }))!
    const sh = async (command: string) => Buffer.from((await c.workspace.exec(['sh', '-c', command], { timeoutMs: 30_000, env: { PATH: '/usr/local/bin:/usr/bin:/bin' } })).stdout).toString().trim()
    // Small: 2 CPUs and 4 GB, as the computer's own limits say.
    assert.equal(await sh('cat /sys/fs/cgroup/memory.max'), String(4 * 1024 * 1024 * 1024))
    assert.match(await sh('cat /sys/fs/cgroup/cpu.max'), /^200000 100000$/)
    // Internet off: nothing outside answers.
    assert.equal(await sh('curl -sS -m 5 -o /dev/null https://example.com && echo up || echo down'), 'down')
    assert.equal(Buffer.from(await c.workspace.read('files/regions.csv')).toString(), 'region,manager\nWest,Ana\n')
    // A file added in the panel while the run goes on: put in its computer.
    const second = storeData('u_vm', 'targets.csv', 'text/csv', Buffer.from('West,9000\n'))
    await RunComputer.giveToRunning('wf_vm', [{ id: second.id, name: 'targets.csv', size: second.size }])
    assert.equal(Buffer.from(await c.workspace.read('files/targets.csv')).toString(), 'West,9000\n')
    // What the panel shows: where computers come from, and the run going on with its computer.
    const shown = await RunComputer.ofWorkflow('wf_vm')
    assert.equal(shown.provider, 'docker')
    assert.deepEqual(shown.running.map((r) => [r.runId, r.name]), [[runId, c.record.computerName]])
  })
})

describe('each run has its own computer', { skip }, () => {
  test("another run's computer is another container, and holds none of the first's files", async () => {
    const a = (await RunComputer.for({ runId: 'run_own_a', workflowId: 'wf_1' }))!
    const b = (await RunComputer.for({ runId: 'run_own_b', workflowId: 'wf_2' }))!
    made.push('run_own_a', 'run_own_b')
    assert.notEqual(a.record.computerId, b.record.computerId)
    await a.workspace.write('mine.txt', 'a')
    assert.equal(await b.workspace.stat('mine.txt'), undefined)
    assert.equal(Buffer.from(await a.workspace.read('mine.txt')).toString(), 'a')
  })
})

describe('a restart of Artifacts in the middle of a command', { skip }, () => {
  test('the run goes on in the same computer, its files there; the cut bash call is answered as interrupted', () => {
    const runId = 'run_restart'
    made.push(runId)
    const logFile = path.join(dir, 'restart.log')
    const child = (env: Record<string, string>) => spawnSync(process.execPath, ['--import', 'tsx', CHILD, dir, logFile, runId], { env: { ...process.env, ...env }, encoding: 'utf8', timeout: 120_000 })
    const cut = child({ KILL_AT: 'in-bash' })
    assert.equal(cut.signal, 'SIGKILL', cut.stderr)
    const goneOn = child({ RESUMED: '1' })
    assert.equal(goneOn.status, 0, goneOn.stderr)
    const events = fs.readFileSync(logFile, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    const computers = events.filter((e) => e.event === 'computer')
    assert.equal(computers.length, 2)
    assert.equal(computers[0].id, computers[1].id, 'the same computer after the restart')
    assert.equal(computers[1].generation, 1)
    const answered = events.find((e) => e.event === 'answered')
    assert.match(answered.record.content, /^step one done \| bash: /)
    assert.match(answered.record.content, /Tool bash was interrupted and may have partially run/)
    assert.deepEqual(answered.calls.map((c: { name: string }) => c.name), ['write', 'bash', 'read', 'submit'])
  })
})

describe('a lost computer, and the end of a run', { skip }, () => {
  test("a computer lost is made again for the run, its folder's files kept", async () => {
    const runId = 'run_lost'
    made.push(runId)
    const c = (await RunComputer.for({ runId, workflowId: 'wf_1' }))!
    await c.workspace.write('kept.txt', 'still here')
    const lostId = c.record.computerId
    await c.connection.close()
    execFileSync('docker', ['rm', '-f', lostId])
    // A new process (Artifacts after a restart) opens the run's computer again.
    const out = spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `
      process.env.ARTIFACTS_DATA_DIR = ${JSON.stringify(dir)}
      const { RunComputer } = await import(${JSON.stringify(path.resolve(import.meta.dirname, '../../../server/src/workflows/agent/computer/RunComputer.ts'))})
      const c = await RunComputer.for({ runId: ${JSON.stringify(runId)}, workflowId: 'wf_1' })
      console.log(JSON.stringify({ id: c.record.computerId, generation: c.record.generation, note: c.record.note, text: Buffer.from(await c.workspace.read('kept.txt')).toString() }))
      await c.connection.close()
      process.exit(0)
    `], { encoding: 'utf8', timeout: 120_000, cwd: path.resolve(import.meta.dirname, '../../..') })
    assert.equal(out.status, 0, out.stderr)
    const again = JSON.parse(out.stdout.trim().split('\n').at(-1)!)
    assert.notEqual(again.id, lostId)
    assert.equal(again.generation, 2)
    assert.match(again.note, /was gone, so it was made again/)
    assert.equal(again.text, 'still here')
  })

  test('when the run ends its computer is deleted, its folder with it', async () => {
    const runId = 'run_lost'
    const kept = ComputerStore.get(runId)!
    const folder = host!.folderOf(runId)
    assert.equal(fs.existsSync(folder), true)
    await RunComputer.release(runId)
    assert.equal(container(kept.computerId), undefined)
    assert.equal(fs.existsSync(folder), false)
    assert.equal(ComputerStore.get(runId)!.status, 'released')
  })

  test('one a restart left behind (its run ended) is deleted when Artifacts starts', async () => {
    const runId = 'run_left'
    made.push(runId)
    const c = (await RunComputer.for({ runId, workflowId: 'wf_1' }))!
    db.prepare("INSERT INTO workflow_runs (id, item_id, status, started_by, started_at, ended_at) VALUES (?, 'wf_1', 'done', 'test', 1, 2)").run(runId)
    // A run still going keeps its computer.
    db.prepare("INSERT INTO workflow_runs (id, item_id, status, started_by, started_at) VALUES ('run_shared', 'wf_1', 'paused', 'test', 1)").run()
    await RunComputer.releaseEnded()
    assert.equal(container(c.record.computerId), undefined)
    assert.equal(ComputerStore.get(runId)!.status, 'released')
    assert.equal(ComputerStore.get('run_shared')!.status, 'active')
  })

  test('one made but never recorded (a restart while it was being made) is kept while its run goes on, deleted once it ended', async () => {
    const runId = 'run_unrecorded'
    db.prepare("INSERT INTO workflow_runs (id, item_id, status, started_by, started_at) VALUES (?, 'wf_1', 'running', 'test', 1)").run(runId)
    // Made by the provider, with no record in folio.db: what a restart between the two leaves.
    const { ref } = await host!.create({ runId, workflowId: 'wf_1', generation: 1 })
    assert.equal(ComputerStore.get(runId), undefined)
    assert.equal(container(ref.id)!.Config.Labels['artifacts.server'], ComputerStore.serverId())
    await RunComputer.releaseEnded()
    assert.equal(container(ref.id)?.State.Running, true)
    db.prepare("UPDATE workflow_runs SET status = 'failed', ended_at = 2 WHERE id = ?").run(runId)
    await RunComputer.releaseEnded()
    assert.equal(container(ref.id), undefined)
    assert.equal(fs.existsSync(host!.folderOf(runId)), false)
  })

  test("a computer another server made (another database on the same provider) is never touched", async () => {
    const mine = ComputerStore.serverId()
    db.prepare('UPDATE workflow_computer_server SET id = ?').run('another-server')
    const { ref } = await host!.create({ runId: 'run_theirs', workflowId: 'wf_1', generation: 1 })
    db.prepare('UPDATE workflow_computer_server SET id = ?').run(mine)
    try {
      // Its run is not in this database, which to this server is a run that is gone: still not its computer to delete.
      await RunComputer.releaseEnded()
      assert.equal(container(ref.id)?.State.Running, true)
    } finally {
      await host!.release(ref, 'run_theirs')
    }
  })
})

describe('a connection that drops while the computer stays up', { skip }, () => {
  test('is made again to the same computer: a read is sent again, a command waits for the check and runs once; none after the run ends', async () => {
    const runId = 'run_dropped'
    made.push(runId)
    const c = (await RunComputer.for({ runId, workflowId: 'wf_1' }))!
    await c.workspace.write('before.txt', 'written before the drop')
    // The connection drops (its stream ends); the computer stays up.
    const first = c.connection
    first.client.close()
    assert.equal(Buffer.from(await c.workspace.read('before.txt')).toString(), 'written before the drop')
    assert.notEqual(c.connection, first)
    // Dropped again, and unused past the check's wait: a command goes on a new connection, and runs once.
    const second = c.connection
    second.client.close()
    await new Promise((ok) => setTimeout(ok, 1_100))
    const ran = await c.workspace.exec(['sh', '-c', 'echo ran >> runs.txt; cat runs.txt'], { env: { PATH: '/usr/local/bin:/usr/bin:/bin' }, timeoutMs: 30_000 })
    assert.equal(ran.code, 0)
    assert.equal(Buffer.from(ran.stdout).toString(), 'ran\n')
    assert.notEqual(c.connection, second)
    // The same computer all along: not made again.
    assert.equal(ComputerStore.get(runId)!.generation, 1)
    assert.equal(ComputerStore.get(runId)!.computerId, c.record.computerId)
    assert.equal(container(c.record.computerId)?.State.Running, true)
    // The run ends: its computer deleted, and a call after it makes no connection again.
    await RunComputer.release(runId)
    const closed = c.connection
    await assert.rejects(c.workspace.read('before.txt'))
    assert.equal(c.connection, closed)
  })
})
