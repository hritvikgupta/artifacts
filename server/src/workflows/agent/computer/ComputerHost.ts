/**
 * The provider workflow runs' computers come from (ComputerSettings), through AgentRun's computer package: one
 * `ComputerProvider` (Docker on this machine, or a vendor's VMs: Daytona, E2B, Modal, or any other that implements the
 * package's provider), and computerd, its daemon, in every computer. Nothing here knows which: a computer is made,
 * found by its id, connected to and deleted the same way with every provider.
 *
 * - Docker: the run's folder is a folder of this machine (`<data>/computers/<run>`) bound into the computer at
 *   /workspace, so its files outlive the container (a Docker restart) until the run ends.
 * - Any other provider: the run's folder is `workspace` in the computer's home, on the vendor's disk.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { ComputerConnection, ComputerProvider, ComputerRef, ComputerSpec } from '@parcha/agentrun-computer'
import { DATA_DIR } from '../../../db.ts'
import { ComputerSettings, type NetworkSetting } from './ComputerSettings.ts'
import { ComputerStore } from './ComputerStore.ts'

/** Where the Docker computer holds the run's folder (AgentRun's WORKSPACE). */
const DOCKER_ROOT = '/workspace'
/** The labels every run's computer carries: the server that made it (ComputerStore.serverId), and the run's and workflow's ids. */
export const SERVER_LABEL = 'artifacts.server'
export const RUN_LABEL = 'artifacts.run'
export const WORKFLOW_LABEL = 'artifacts.workflow'
/** How many times a connection to a computer's daemon is tried, and the failures (AgentRun's codes) on the way to it that are tried again. */
const CONNECT_TRIES = 3
const CONNECT_RETRIED: ReadonlySet<string> = new Set(['timeout', 'unreachable', 'vendor'])

export class ComputerHost {
  private static current: Promise<ComputerHost | undefined> | undefined

  /** The host this server's settings name, made once; undefined when runs get no computer. */
  static get(): Promise<ComputerHost | undefined> {
    ComputerHost.current ??= ComputerHost.make(ComputerSettings.fromEnv()).catch((err) => {
      ComputerHost.current = undefined
      throw err
    })
    return ComputerHost.current
  }

  /** For a test: the host runs use (undefined: none), or, with no argument, the settings' one again. */
  static use(host?: ComputerHost | null): void {
    ComputerHost.current = host === undefined ? undefined : Promise.resolve(host ?? undefined)
  }

  /** The settings' host: its provider built. With no provider named, Docker where it answers and is fit for computers. */
  static async make(settings: ComputerSettings): Promise<ComputerHost | undefined> {
    if (settings.off) return undefined
    if (settings.provider === 'docker') {
      const { create } = await import('@parcha/agentrun-computer/docker')
      try {
        const provider = await create({})
        const host = await provider.host()
        if (!host.ok) throw new Error(host.error.message)
        if (host.value.problems.length) throw new Error(host.value.problems.join('; '))
        return new ComputerHost(settings, provider)
      } catch (err) {
        if (!settings.dockerIfThere) throw new Error(`The workflow computer's Docker is not usable: ${(err as Error).message}`)
        console.warn(`[workflows] no workflow computer: Docker is not usable here (${(err as Error).message})`)
        return undefined
      }
    }
    const { providerFor } = await import('@parcha/agentrun-computer')
    // What the provider notes as it works (a cut daemon upload sent again, a machine a listing left out): in the server's log.
    const onNote = (n: { computer: string; note: string }) => console.warn(`[workflows] computer ${n.computer}: ${n.note}`)
    return new ComputerHost(settings, await providerFor(settings.provider, { ...settings.o.options, onNote }))
  }

  private image: Promise<string> | undefined

  constructor(
    readonly settings: ComputerSettings,
    readonly provider: ComputerProvider,
  ) {}

  /** The provider's id, kept with each run's computer. */
  get id(): string {
    return this.provider.id
  }

  /**
   * A new computer for the run (its `generation`-th), made once whatever retries: the provider names it from the request.
   * Its size and network: the workflow's (`size`, `network`) when it set them, else the settings'.
   */
  async create(o: { runId: string; workflowId: string; generation: number; size?: { cpus: number; memoryMb: number }; network?: NetworkSetting }): Promise<{ ref: ComputerRef; root: string }> {
    const docker = this.provider.id === 'docker'
    // Docker binds the folder by its real path (no link on the way: the provider refuses one).
    let folder: string | undefined
    if (docker) {
      fs.mkdirSync(this.folderOf(o.runId), { recursive: true, mode: 0o700 })
      folder = fs.realpathSync(this.folderOf(o.runId))
    }
    const spec: ComputerSpec = {
      image: await this.imageTag(),
      // The settings' lifetime, held to the most the provider allows (Agent37's VMs: a day).
      lifetimeMs: Math.min(this.settings.o.lifetimeMs, this.provider.capabilities().maxLifetimeMs),
      network: o.network ?? this.settings.o.network,
      memoryMb: o.size?.memoryMb ?? this.settings.o.memoryMb,
      cpus: o.size?.cpus ?? this.settings.o.cpus,
      labels: { [SERVER_LABEL]: ComputerStore.serverId(), [RUN_LABEL]: o.runId, [WORKFLOW_LABEL]: o.workflowId },
      ...(folder ? { mount: { kind: 'bind' as const, path: folder } } : {}),
    }
    const refused = this.provider.check(spec)
    if (refused.length) throw new Error(`The workflow computer was refused: ${refused.map((r) => r.message).join('; ')}`)
    const made = await this.provider.create(spec, { requestId: `artifacts-run:${o.runId}#${o.generation}` })
    if (!made.ok) throw new Error(`The workflow computer could not be made: ${made.error.message}`)
    const ref = { id: made.value.id, name: made.value.name }
    if (docker) return { ref, root: DOCKER_ROOT }
    // On a vendor's computer, the run's folder is in its home.
    const connection = await this.connect(ref)
    try {
      const ran = await connection.client.call('exec.run', { argv: ['sh', '-c', 'mkdir -p "$HOME/workspace" && cd "$HOME/workspace" && pwd'], timeoutMs: 30_000 })
      if (!ran.ok || ran.value.exitCode !== 0) throw new Error(`The workflow computer's folder could not be made: ${ran.ok ? Buffer.from(ran.value.stderr, 'base64').toString('utf8') : ran.error.message}`)
      return { ref, root: Buffer.from(ran.value.stdout, 'base64').toString('utf8').trim() }
    } finally {
      await connection.close().catch(() => {})
    }
  }

  /** The computer of this id, when the provider still has it. */
  async attach(computerId: string): Promise<ComputerRef | undefined> {
    const found = await this.provider.attach({ id: computerId })
    return found.ok ? { id: found.value.id, name: found.value.name } : undefined
  }

  /**
   * A connection to the computer's daemon, tried again when the way to it failed (a connection that timed out, was cut or
   * did not open: seen live on Agent37, one connect in about forty silent for its whole 30 s), never when the computer
   * itself refuses (gone, not running, another daemon).
   */
  async connect(ref: ComputerRef): Promise<ComputerConnection> {
    for (let attempt = 1; ; attempt++) {
      const connected = await this.provider.connect(ref)
      if (connected.ok) return connected.value
      if (attempt >= CONNECT_TRIES || !CONNECT_RETRIED.has(connected.error.code)) throw new Error(`The workflow computer ${ref.name} could not be reached: ${connected.error.message}`)
      console.warn(`[workflows] computer ${ref.name}: could not be reached (${connected.error.message}); trying again (try ${attempt + 1} of ${CONNECT_TRIES})`)
      await new Promise((ok) => setTimeout(ok, 1_000 * attempt))
    }
  }

  /** Every computer this server made that the provider still has, with the run each one was made for. */
  async own(): Promise<Array<{ ref: ComputerRef; runId: string | undefined }>> {
    const listed = await this.provider.list({ [SERVER_LABEL]: ComputerStore.serverId() })
    if (!listed.ok) throw new Error(`The workflow computers could not be listed: ${listed.error.message}`)
    return listed.value.map((c) => ({ ref: c.ref, runId: c.labels[RUN_LABEL] }))
  }

  /** The computer deleted; with Docker, the run's folder on this machine stays (a computer made again binds it). */
  async delete(ref: ComputerRef): Promise<void> {
    const released = await this.provider.release(ref, 'delete')
    if (!released.ok) throw new Error(`The workflow computer ${ref.name} could not be deleted: ${released.error.message}`)
  }

  /** The run's computer deleted at the run's end, and with Docker, the run's folder on this machine too. */
  async release(ref: ComputerRef, runId: string): Promise<void> {
    await this.delete(ref)
    if (this.provider.id === 'docker') fs.rmSync(this.folderOf(runId), { recursive: true, force: true })
  }

  /** The run's folder on this machine (Docker's bind): one folder per run, never the folder of all of them. */
  folderOf(runId: string): string {
    if (!/^[A-Za-z0-9_-]+$/.test(runId)) throw new Error(`"${runId}" is not a run id`)
    return path.join(DATA_DIR, 'computers', runId)
  }

  /** The image computers start from: the settings', else the provider's own, made ready once. */
  private imageTag(): Promise<string> {
    if (this.settings.o.image) return Promise.resolve(this.settings.o.image)
    const prepare = this.provider.prepareImage
    if (!prepare) throw new Error(`The ${this.provider.id} provider needs an image: set ARTIFACTS_COMPUTER_IMAGE.`)
    this.image ??= prepare
      .call(this.provider, { onWait: (making, tag) => console.log(`[workflows] the workflow computer's image ${tag}: ${making === 'build' ? 'building' : 'pulling'} (first use only)`) })
      .then((r) => {
        if (!r.ok) throw new Error(`The workflow computer's image is not ready: ${r.error.message}`)
        return r.value
      })
      .catch((err) => {
        this.image = undefined
        throw err
      })
    return this.image
  }
}
