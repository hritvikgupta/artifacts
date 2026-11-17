/**
 * Which computer a workflow run's Agents share, and its size, from the server's environment. One computer per run: every
 * Agent of the run works in it, in one folder.
 *
 * - ARTIFACTS_COMPUTER: the provider, by AgentRun's computer package's id (`docker`, `daytona`, `e2b`, `modal`, …), or
 *   `none` for no computer. Unset: `docker` where this machine's Docker answers, else none (AgentRun's own rule: an
 *   agent with no computer setting gets the Docker sandbox where the server has Docker).
 * - ARTIFACTS_COMPUTER_OPTIONS: the provider's own options as JSON (a vendor's key, its region, …), given to its create().
 * - ARTIFACTS_COMPUTER_IMAGE: the image a computer starts from. Unset: the provider's own (Docker builds AgentRun's).
 * - ARTIFACTS_COMPUTER_MEMORY_MB, ARTIFACTS_COMPUTER_CPUS: its size when a workflow sets none (4096 MB, 2 CPUs: the
 *   smallest shape every VM service we use makes).
 * - ARTIFACTS_COMPUTER_NETWORK: `open` (the default: packages install, pages load) or `none`.
 * - ARTIFACTS_COMPUTER_LIFETIME_HOURS: the most a computer lives (168: a week, for a run that waits on a person), held
 *   to the most the provider allows (Agent37: 24 hours); a run that ends, however it ends, deletes its computer at once.
 */
export type NetworkSetting = 'open' | 'none'

const numberOr = (v: string | undefined, fallback: number) => (v !== undefined && v.trim() !== '' && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : fallback)

export class ComputerSettings {
  /** The settings this server runs with. */
  static fromEnv(env: NodeJS.ProcessEnv = process.env): ComputerSettings {
    const provider = (env.ARTIFACTS_COMPUTER ?? '').trim() || undefined
    let options: Record<string, unknown> = {}
    if (env.ARTIFACTS_COMPUTER_OPTIONS?.trim()) {
      try {
        options = JSON.parse(env.ARTIFACTS_COMPUTER_OPTIONS) as Record<string, unknown>
      } catch {
        throw new Error('ARTIFACTS_COMPUTER_OPTIONS is not JSON: give the provider\'s options as one JSON object.')
      }
    }
    const network = env.ARTIFACTS_COMPUTER_NETWORK === 'none' ? 'none' : 'open'
    return new ComputerSettings({
      provider,
      options,
      image: env.ARTIFACTS_COMPUTER_IMAGE?.trim() || undefined,
      memoryMb: numberOr(env.ARTIFACTS_COMPUTER_MEMORY_MB, 4096),
      cpus: numberOr(env.ARTIFACTS_COMPUTER_CPUS, 2),
      network,
      lifetimeMs: numberOr(env.ARTIFACTS_COMPUTER_LIFETIME_HOURS, 168) * 3_600_000,
    })
  }

  constructor(
    readonly o: {
      /** The provider's id; undefined: Docker where it answers. */
      provider?: string
      options: Record<string, unknown>
      image?: string
      memoryMb: number
      cpus: number
      network: NetworkSetting
      lifetimeMs: number
    },
  ) {}

  /** No computer at all. */
  get off(): boolean {
    return this.o.provider === 'none'
  }

  /** The provider asked for, `docker` when none is named. */
  get provider(): string {
    return this.o.provider ?? 'docker'
  }

  /** Docker was not named: it is used only where it answers. */
  get dockerIfThere(): boolean {
    return this.o.provider === undefined
  }
}
