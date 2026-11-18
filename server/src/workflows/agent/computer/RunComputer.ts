/**
 * A workflow run's computer: one per run, shared by every Agent of the run, so each one works in the same folder and
 * finds what the Agents before it left there. It is made when the run's first Agent starts, kept (ComputerStore) while
 * the run may go on (a restart of Artifacts, a pause at a Human block), and deleted when the run ends.
 *
 * An Agent works in it with pi's own coding tools (read, write, edit, bash: AgentRun's pi-env.ts over the computer's
 * daemon, computer-workspace.ts): on any file of the computer, which is the run's alone, its working directory the run's
 * folder.
 *
 * The workflow's computer settings (its page's VM panel), when it set them: the computer's size and whether it reaches
 * the internet, and the workflow's files (stored in Artifacts), copied into its folder under files/ when it is made, and
 * into the computers of runs going on when files are added.
 */
import fs from 'node:fs'
import type { ToolRegistration } from '@earendil-works/pi-durable'
import type { ExecutionEnv } from '@earendil-works/pi-durable/env'
import type { ComputerConnection, ComputerRef } from '@parcha/agentrun-computer'
import { COMPUTER_SIZES, type ComputerFile, computerOf, type WorkflowComputer } from '../../../../../shared/workflow-blocks/index.ts'
import { dataFile, dataPath } from '../../../assets/data.ts'
import { getItem } from '../../../spaces.ts'
import { ComputerHost } from './ComputerHost.ts'
import { type ComputerRecord, ComputerStore } from './ComputerStore.ts'
import { computerWorkspace } from './computer-workspace.ts'
import { bashTool, fileTools, piEnv } from './pi-env.ts'
import type { Workspace } from './workspace.ts'

/** bash's deadline when a call names none, in seconds. */
const BASH_TIMEOUT_S = 300
/** The most lines the folder's listing gives an Agent. */
const LISTING_MAX = 60

export class RunComputer {
  /** Each run's computer this process has open, by run. */
  private static readonly live = new Map<string, Promise<RunComputer | undefined>>()

  /** The run's computer: the one it has (found again after a restart), else a new one. Undefined when runs get none. */
  static for(o: { runId: string; workflowId: string }): Promise<RunComputer | undefined> {
    let open = RunComputer.live.get(o.runId)
    if (!open) {
      open = RunComputer.open(o).catch((err) => {
        RunComputer.live.delete(o.runId)
        // Logged as it happens: a block's next try may fail otherwise, and its error is the one the run keeps.
        console.error(`[workflows] run ${o.runId}: its computer could not be made: ${(err as Error).message}`)
        throw err
      })
      RunComputer.live.set(o.runId, open)
    }
    return open
  }

  /** A file's name in files/ of the run's folder. */
  static fileName(name: string): string {
    return name.replace(/[/\\\0]/g, '_') || 'file'
  }

  /** The run's computer deleted, once the run has ended. Nothing when it had none. */
  static async release(runId: string): Promise<void> {
    const record = ComputerStore.get(runId)
    const open = RunComputer.live.get(runId)
    RunComputer.live.delete(runId)
    const current = await open?.catch(() => undefined)
    await current?.connection.close().catch(() => {})
    if (!record || record.status !== 'active') return
    const host = await ComputerHost.get().catch(() => undefined)
    if (!host || host.id !== record.provider) {
      ComputerStore.released(runId, `not deleted: this server has no ${record.provider} provider now`)
      console.warn(`[workflows] run ${runId}: its computer ${record.computerName} (${record.provider}) was not deleted: this server has no ${record.provider} provider now`)
      return
    }
    await host.release({ id: record.computerId, name: record.computerName }, runId)
    ComputerStore.released(runId)
    console.log(`[workflows] run ${runId}: its computer ${record.computerName} was deleted`)
  }

  /** The computers of runs that ended while Artifacts was down, deleted (when the server starts). */
  static async releaseEnded(): Promise<void> {
    for (const r of ComputerStore.ended()) await RunComputer.release(r.runId).catch((err) => console.error(`[workflows] run ${r.runId}: its computer was not deleted:`, (err as Error).message))
  }

  /** Files added to the workflow's computer: put in the computer of each of its runs going on now (new runs get them when theirs is made). */
  static async giveToRunning(workflowId: string, files: ComputerFile[]): Promise<void> {
    for (const r of ComputerStore.activeOf(workflowId)) {
      try {
        const computer = await RunComputer.for({ runId: r.runId, workflowId })
        const given = computer ? await computer.give(files) : 0
        console.log(`[workflows] run ${r.runId}: ${given} new workflow file(s) put in its computer ${r.computerName}`)
      } catch (err) {
        console.error(`[workflows] run ${r.runId}: the workflow's new files were not put in its computer:`, (err as Error).message)
      }
    }
  }

  /** What the workflow's page shows: the provider its runs' computers come from (null: they get none), and the computers of its runs going on now. */
  static async ofWorkflow(workflowId: string): Promise<{ provider: string | null; running: Array<{ runId: string; name: string; provider: string; generation: number; createdAt: number }> }> {
    const host = await ComputerHost.get().catch(() => undefined)
    return { provider: host?.id ?? null, running: ComputerStore.activeOf(workflowId).map((r) => ({ runId: r.runId, name: r.computerName, provider: r.provider, generation: r.generation, createdAt: r.createdAt })) }
  }

  /** The workflow's computer settings, when it set them. */
  private static settingsOf(workflowId: string): WorkflowComputer | undefined {
    const item = getItem(workflowId)
    const set = item?.type === 'workflow' ? (item.data as { computer?: unknown }).computer : undefined
    return set === undefined ? undefined : computerOf(set)
  }

  private static async open(o: { runId: string; workflowId: string }): Promise<RunComputer | undefined> {
    const host = await ComputerHost.get()
    if (!host) return undefined
    const kept = ComputerStore.get(o.runId)
    let note: string | null = null
    if (kept?.status === 'active' && kept.provider === host.id) {
      const ref = await host.attach(kept.computerId)
      if (ref) {
        try {
          return new RunComputer(kept, await host.connect(ref), ref)
        } catch (err) {
          note = `computer ${kept.computerName} could not be reached (${(err as Error).message}), so it was made again`
        }
        await host.delete(ref).catch(() => {})
      } else note = `computer ${kept.computerName} was gone, so it was made again`
      console.warn(`[workflows] run ${o.runId}: its ${note}`)
    }
    const generation = (kept?.generation ?? 0) + 1
    // The workflow's settings, when it set them: its size, and no internet when it is off.
    const wanted = RunComputer.settingsOf(o.workflowId)
    const size = wanted ? COMPUTER_SIZES.find((s) => s.id === wanted.size) : undefined
    const { ref, root } = await host.create({
      runId: o.runId,
      workflowId: o.workflowId,
      generation,
      ...(size ? { size: { cpus: size.cpus, memoryMb: size.memoryMb } } : {}),
      ...(wanted && !wanted.internet ? { network: 'none' as const } : {}),
    })
    const connection = await host.connect(ref)
    const record = ComputerStore.save({ runId: o.runId, workflowId: o.workflowId, provider: host.id, computerId: ref.id, computerName: ref.name, root, generation, note })
    const made = new RunComputer(record, connection, ref)
    const given = await made.give(wanted?.files ?? [])
    const shape = `${size ? `${size.label}, ${size.cpus} CPU, ${size.memoryMb} MB` : `${host.settings.o.cpus} CPU, ${host.settings.o.memoryMb} MB`}, internet ${wanted && !wanted.internet ? 'off' : host.settings.o.network === 'none' ? 'off' : 'on'}`
    console.log(`[workflows] run ${o.runId}: computer ${ref.name} (${host.id}; ${shape}) made, its folder ${root}${given ? `; ${given} workflow file(s) in files/` : ''}`)
    return made
  }

  /** The run's folder in the computer, through its daemon. */
  readonly workspace: Workspace
  /** The whole computer (its root "/"), through its daemon: what pi's environment works on. */
  private readonly machine: Workspace

  private constructor(
    readonly record: ComputerRecord,
    readonly connection: ComputerConnection,
    readonly ref: ComputerRef,
  ) {
    this.workspace = computerWorkspace(connection.client, record.root)
    this.machine = computerWorkspace(connection.client, '/')
  }

  /** The run's folder: every Agent's working directory. */
  get root(): string {
    return this.record.root
  }

  /** pi's environment for an Agent: the whole computer, its working directory the run's folder. */
  env(): ExecutionEnv {
    return piEnv(this.machine, { cwd: this.root, env: {}, defaultTimeoutS: BASH_TIMEOUT_S })
  }

  /** pi's coding tools, as pi ships them, on that environment: read, write, edit, bash. */
  tools(): ToolRegistration[] {
    return [...fileTools(), bashTool()]
  }

  /** Files put in the run's folder, under `files/` (the Agent's Files field), each by its name. */
  async put(files: Array<{ name: string; bytes: Uint8Array }>): Promise<string[]> {
    const put: string[] = []
    for (const f of files) {
      const name = RunComputer.fileName(f.name)
      await this.workspace.write(`files/${name}`, f.bytes)
      put.push(`files/${name}`)
    }
    return put
  }

  /** The workflow's files (kept in Data) put in the run's folder, under files/; how many were. A file no longer in Data is left out, and the log says so. */
  async give(files: ComputerFile[]): Promise<number> {
    const found: Array<{ name: string; bytes: Uint8Array }> = []
    for (const f of files) {
      const kept = dataFile(f.id)
      if (!kept || !fs.existsSync(dataPath(kept.id))) {
        console.warn(`[workflows] run ${this.record.runId}: the workflow's file ${f.name} (${f.id}) is not in Data any more; it was left out of the computer`)
        continue
      }
      found.push({ name: f.name, bytes: fs.readFileSync(dataPath(kept.id)) })
    }
    await this.put(found)
    return found.length
  }

  /** What is in the run's folder, for an Agent's message: each entry and, one level down, each folder's entries. */
  async listing(): Promise<string[]> {
    const lines: string[] = []
    const size = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)
    for (const entry of await this.workspace.list('')) {
      if (lines.length >= LISTING_MAX) break
      if (entry.name === '.agentrun') continue
      if (entry.kind === 'file') {
        lines.push(`${entry.name} (${size(entry.size)})`)
        continue
      }
      const inside = await this.workspace.list(entry.name).catch(() => [])
      lines.push(`${entry.name}/ (${inside.length} entr${inside.length === 1 ? 'y' : 'ies'})`)
      for (const sub of inside.slice(0, 10)) if (lines.length < LISTING_MAX) lines.push(`  ${entry.name}/${sub.name}${sub.kind === 'dir' ? '/' : ` (${size(sub.size)})`}`)
      if (inside.length > 10) lines.push(`  … and ${inside.length - 10} more`)
    }
    return lines
  }
}
