/**
 * A workflow Agent's toolkit for one run. The Agent is connected to Artifacts' MCP server, in process, as the person the
 * workflow runs as (ArtifactsServer.ts), and gets that server's guide (its instructions) like any outside agent. Of the
 * server's tools it gets:
 *
 * - always: `guide` and `get_space`;
 * - to read: the read-only tools of every kind of item the space holds (it may read any item);
 * - to write: the tools of the kinds of item it creates and of the items it updates (its Artifacts), and no
 *   others. A call that would change an item that is not one of its artifacts, or create a kind it was not
 *   given, is refused with the reason.
 *
 * Every item it creates or changes is recorded: the Agent's answer lists them (`written`). The apps of the App blocks
 * connected to it come as the same four composio_ tools an outside agent has, over those apps only.
 *
 * An Agent that goes on after a restart gets its toolkit back with what it had written (`restore`, from its journal:
 * runtime/BlockRun.ts): the items it made stay its own to change, and its answer lists them.
 */
import { type ArtifactEntry, ARTIFACT_KINDS } from '../../../../../shared/workflow-blocks/index.ts'
import { INTEGRATION_BY_ID } from '../../../../../shared/integrations.ts'
import { CONNECT } from '../../../../../shared/toolkits.ts'
import { runTool, toolSchema } from '../../../integrations/run.ts'
import { integrationsForAgent } from '../../../mcp/tools/integrations.ts'
import { type Actor } from '../../../auth.ts'
import { itemUrl } from '../../../items.ts'
import { PUBLIC_URL } from '../../../mcp/util.ts'
import { getItem, type ItemType, listItems } from '../../../spaces.ts'
import { appsForAgent, appsOwner, executeTool, searchTools, toolSchemas } from '../../../toolkit.ts'
import { type Picks } from '../../app-pickers.ts'
import type { AgentTool } from './AgentTool.ts'
import { ArtifactsServer, type McpTool } from './ArtifactsServer.ts'
import { ToolAnswer } from './ToolAnswer.ts'

/** What an Agent wrote in a try: the items it changed, those of them it made, and when the try started (an item made after is "created"). */
export type ToolkitWrites = { startedAt: number; touched: string[]; made: string[] }

/** An App block connected to the Agent: its name, its app, and what the person picked on it. */
export type ConnectedApp = { name: string; app: string; picks?: Picks }

/** The MCP tool group (server.ts TOOL_GROUPS) that works on each kind of item. */
const ITEM_GROUP: Record<ItemType, string | null> = {
  sheet: 'sheets', doc: 'docs', pdf: 'pdfs', slides: 'slides', design: 'designs', map: 'maps', compare: 'compare', dashboard: 'dashboards', form: 'forms', diagram: 'diagrams', timeline: 'timelines',
  code: 'code', page: 'code', database: 'databases', catalog: 'products', kanban: 'kanban', poll: 'polls', calendar: 'calendars', media: 'media', scene: 'scenes', weather: 'weather', stock: 'stocks',
  invoice: 'invoices', wiki: 'wikis', report: 'reports', whiteboard: 'whiteboards', workflow: null,
}
/** Tools every workflow Agent has: the guide, and the space's list of items. */
const ALWAYS = new Set(['guide', 'get_space'])

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** A tool of the toolkit before the model sees it: its MCP schema, and the arguments the block fixes (the space). */
type ToolDef = { name: string; description: string; inputSchema: Record<string, unknown>; fixed: Record<string, unknown>; run: (args: Record<string, unknown>) => Promise<unknown>; replay?: 'safe' }

export class Toolkit {
  /** Each MCP tool's group, read once from the server's own registrations. */
  private static groups: Promise<Map<string, string>> | undefined

  /** The toolkit of one Agent run: its artifacts checked, Artifacts' server connected, its tools made. */
  static async open(o: { actor: Actor; spaceId: string; artifacts: ArtifactEntry[]; apps: ConnectedApp[] }): Promise<Toolkit> {
    const toolkit = new Toolkit(o)
    await toolkit.connect()
    return toolkit
  }

  /** Its tools, as the model sees and calls them. */
  readonly tools: AgentTool[] = []
  /** Its artifacts in words, for its task message. */
  readonly artifactLines: string[] = []
  /** Its apps in words, for its task message. */
  readonly appLines: string[] = []

  private startedAt = Date.now()
  private readonly kinds = new Map<string, (typeof ARTIFACT_KINDS)[number]>(ARTIFACT_KINDS.map((k) => [k.type, k]))
  /** The groups of the kinds it creates. */
  private readonly createGroups = new Set<string>()
  /** The items it may change: those it updates, and those it made. */
  private readonly allowed = new Set<string>()
  private readonly touched = new Set<string>()
  private readonly made = new Set<string>()
  private server!: ArtifactsServer

  private constructor(private readonly o: { actor: Actor; spaceId: string; artifacts: ArtifactEntry[]; apps: ConnectedApp[] }) {
    // What it may write: the kinds it creates, the items it updates.
    for (const a of o.artifacts) {
      if (a.action === 'create') {
        const k = this.kinds.get(a.kind)
        if (!k) throw new Error(`The agent's artifacts name "${a.kind}", which is not a kind of item it can create (${[...this.kinds.keys()].join(', ')}).`)
        this.createGroups.add(ITEM_GROUP[k.type as ItemType]!)
        this.artifactLines.push(`Create a new ${k.label.toLowerCase()} (guide topic "${k.guide}").`)
      } else {
        const item = getItem(a.itemId)
        if (!item || item.space_id !== o.spaceId) throw new Error(`The agent's artifacts name item "${a.itemId}", which is not in this space.`)
        this.allowed.add(item.id)
        this.artifactLines.push(`Update "${item.title}" (${item.type}, item_id ${item.id}, ${itemUrl(PUBLIC_URL, item)}).`)
      }
    }
  }

  /** Artifacts' MCP guide. */
  get guide(): string {
    return this.server.guide
  }

  /** The items it created or changed in this step. */
  written() {
    return [...this.touched].flatMap((id) => {
      const item = getItem(id)
      return item && item.space_id === this.o.spaceId ? [{ id: item.id, type: item.type, title: item.title, url: itemUrl(PUBLIC_URL, item), created: item.created_at >= this.startedAt }] : []
    })
  }

  /** What it wrote in this try, as its journal keeps it. */
  writes(): ToolkitWrites {
    return { startedAt: this.startedAt, touched: [...this.touched], made: [...this.made] }
  }

  /** What it wrote before a restart, given back: the items it made are still its own to change. */
  restore(w: ToolkitWrites): void {
    this.startedAt = w.startedAt
    for (const id of w.touched) this.touched.add(id)
    for (const id of w.made) {
      this.made.add(id)
      this.allowed.add(id)
    }
  }

  close(): Promise<void> {
    return this.server.close()
  }

  /** Connects to Artifacts' server and makes its tools: Artifacts' own, then its apps'. */
  private async connect(): Promise<void> {
    const updateGroups = new Set([...this.allowed].map((id) => ITEM_GROUP[getItem(id)!.type]).filter((g): g is string => !!g))
    const writeGroups = new Set([...this.createGroups, ...updateGroups])
    const readGroups = new Set([...listItems(this.o.spaceId).map((i) => ITEM_GROUP[i.type]).filter((g): g is string => !!g), ...writeGroups])
    const [server, groupOf] = await Promise.all([ArtifactsServer.connect(this.o.actor), Toolkit.toolGroups(this.o.actor)])
    this.server = server
    for (const t of server.list) {
      const group = groupOf.get(t.name) ?? ''
      const readOnly = ALWAYS.has(t.name) || !!t.annotations?.readOnlyHint
      const keep = ALWAYS.has(t.name) || (readOnly ? readGroups.has(group) : writeGroups.has(group) && (!t.name.startsWith('create_') || this.createGroups.has(group)))
      if (keep) this.add(this.artifactsTool(t, readOnly))
    }
    if (this.o.apps.length) await this.addApps()
  }

  /** One of Artifacts' tools, in the workflow's space; one that writes is refused on an item that is not its own. */
  private artifactsTool(t: McpTool, readOnly: boolean): ToolDef {
    const props = isRecord(t.inputSchema.properties) ? t.inputSchema.properties : {}
    const yours = () => [...this.o.artifacts.map((a) => (a.action === 'create' ? `a new ${a.kind}` : `item ${a.itemId}`)), ...[...this.made].map((id) => `item ${id} (made in this step)`)]
    return {
      name: t.name,
      description: t.description ?? t.name,
      inputSchema: t.inputSchema,
      // The workflow's space, always: the model does not see or set it.
      fixed: 'space_id' in props ? { space_id: this.o.spaceId } : {},
      ...(readOnly ? { replay: 'safe' as const } : {}),
      run: async (args) => {
        const target = typeof args.item_id === 'string' ? args.item_id : undefined
        if (!readOnly && target && !this.allowed.has(target))
          throw new Error(`${t.name} would change item ${target}, which is not one of this step's artifacts. This step writes only to: ${yours().join(', ') || 'nothing'}.`)
        const { text: result, images } = await this.server.call(t.name, args)
        if (!readOnly) {
          // The item it changed, or the one it made (create_ tools answer with its item_id).
          const id = target ?? /"item_id"\s*:\s*"([^"]+)"/.exec(result)?.[1]
          if (id) {
            this.touched.add(id)
            this.allowed.add(id)
            if (!target) this.made.add(id)
          }
        }
        // A render tool's screenshots go to the model beside its text (BlockRun.answerOf), as view_file's picture does.
        return images.length ? new ToolAnswer(result, images) : result
      },
    }
  }

  /** The apps of the App blocks connected to it: the four composio_ tools, over those apps only. */
  private async addApps(): Promise<void> {
    const apps = this.o.apps
    const owner = appsOwner(this.o.actor)
    if (!owner) throw new Error('This workflow cannot use connected apps: it runs as someone with no Tool kit.')
    for (const a of apps) if (!CONNECT[a.app] && !INTEGRATION_BY_ID[a.app]) throw new Error(`App block "${a.name}" names no Tool kit app; pick its app.`)
    const integrations = [...new Set(apps.filter((a) => INTEGRATION_BY_ID[a.app]).map((a) => a.app))]
    if (integrations.length) this.addIntegrations(owner, integrations, apps.filter((a) => INTEGRATION_BY_ID[a.app]))
    if (!apps.some((a) => CONNECT[a.app])) return
    const toolkits = [...new Set(apps.filter((a) => CONNECT[a.app]).map((a) => CONNECT[a.app]))]
    const connectAt = `${PUBLIC_URL}/toolkit`
    const live = new Map((await appsForAgent(owner, toolkits).catch(() => [])).map((x) => [x.toolkit, x.connected]))
    for (const a of apps.filter((x) => CONNECT[x.app])) {
      // What the person picked on the App block: the only things of that app this step works with.
      const picked = Object.values(a.picks ?? {}).filter((p) => p.items.length)
      const work = picked.length ? ` Work only with these: ${picked.map((p) => `${p.title} ${p.items.map((x) => (x.label && x.label !== x.id ? `"${x.label}" (id ${x.id})` : `"${x.id}"`)).join(', ')}`).join('; ')}.` : ''
      this.appLines.push(`${a.name} (${CONNECT[a.app]}): ${live.get(CONNECT[a.app]) === true ? 'connected' : live.get(CONNECT[a.app]) === false ? 'NOT connected: the person must connect it in Tool kit' : 'connection not checked'}.${work}`)
    }
    const run: Record<string, (args: Record<string, unknown>) => Promise<unknown>> = {
      composio_list_apps: async () => ({ apps: await appsForAgent(owner, toolkits), connect_at: connectAt }),
      composio_search_tools: (args) => searchTools(owner, (args.jobs as string[]) ?? [], connectAt, toolkits),
      composio_get_tool_schemas: (args) => toolSchemas(owner, (args.tools as string[]) ?? [], toolkits),
      composio_execute_tool: (args) => executeTool(owner, String(args.tool ?? ''), isRecord(args.arguments) ? args.arguments : {}, connectAt, toolkits),
    }
    const only = ` Your apps are only the ones connected to this step: ${toolkits.join(', ')}.`
    // Listing, searching and reading schemas only read; executing an app's tool acts in the app.
    for (const t of this.server.list)
      if (run[t.name]) this.add({ name: t.name, description: `${t.description ?? t.name}${only}`, inputSchema: t.inputSchema, fixed: {}, run: run[t.name], ...(t.name === 'composio_execute_tool' ? {} : { replay: 'safe' as const }) })
  }

  /**
   * The integrations of the App blocks connected to it (shared/integrations.ts): the three integration_ tools, over those
   * integrations only, with the saved connections of the person the workflow runs as.
   */
  private addIntegrations(owner: string, integrations: string[], blocks: ConnectedApp[]): void {
    const listed = new Map(integrationsForAgent(owner, integrations).map((i) => [i.integration, i.connected]))
    for (const a of blocks) {
      const c = listed.get(a.app)
      this.appLines.push(`${a.name} (integration ${a.app}): ${c === true ? 'connected' : c === false ? 'NOT connected: the person must connect it in Tool kit' : c}. Its guide: topic "integrations/${a.app}".`)
    }
    const run: Record<string, (args: Record<string, unknown>) => Promise<unknown>> = {
      integration_list: async () => ({ integrations: integrationsForAgent(owner, integrations) }),
      integration_tool_schemas: async (args) => ({ tools: ((args.tools as string[]) ?? []).map((id) => ({ tool: id, ...toolSchema(id) })) }),
      integration_run: (args) => runTool(owner, String(args.tool ?? ''), isRecord(args.arguments) ? args.arguments : {}, { only: integrations, spaceId: this.o.spaceId }),
    }
    const only = ` Your integrations are only the ones connected to this step: ${integrations.join(', ')}.`
    for (const t of this.server.list)
      // A file a tool returns is kept in the workflow's own space.
      if (run[t.name]) this.add({ name: t.name, description: `${t.description ?? t.name}${only}`, inputSchema: t.inputSchema, fixed: t.name === 'integration_run' ? { space_id: this.o.spaceId } : {}, run: run[t.name], ...(t.name === 'integration_run' ? {} : { replay: 'safe' as const }) })
  }

  /** A tool as the model sees it: its schema without the fixed arguments, run with them over the model's. */
  private add(t: ToolDef): void {
    this.tools.push({
      name: t.name,
      description: t.description,
      parameters: Toolkit.schemaForModel(t.inputSchema, t.fixed),
      ...(t.replay ? { replay: t.replay } : {}),
      run: (args) => t.run(Toolkit.mergeToolParameters(t.fixed, args)),
    })
  }

  /** Each MCP tool's group, from the server's own registrations. */
  private static toolGroups(actor: Actor): Promise<Map<string, string>> {
    Toolkit.groups ??= import('../../../mcp/server.ts').then(({ TOOL_GROUPS }) => {
      const m = new Map<string, string>()
      for (const [group, register] of Object.entries(TOOL_GROUPS)) {
        const recorder = new Proxy({}, { get: (_, key) => (key === 'registerTool' ? (name: string) => m.set(name, group) : () => undefined) })
        register({ server: recorder as never, actor })
      }
      return m
    })
    return Toolkit.groups
  }

  /** A tool's schema with the arguments the block fixes taken out (Sim's filterSchemaForLLM). */
  private static schemaForModel(schema: Record<string, unknown>, fixed: Record<string, unknown>): Record<string, unknown> {
    const properties = { ...((schema.properties as Record<string, unknown>) ?? {}) }
    const required = [...((schema.required as string[]) ?? [])]
    for (const [k, v] of Object.entries(fixed)) {
      if (v === undefined || v === null || v === '') continue
      delete properties[k]
      const i = required.indexOf(k)
      if (i > -1) required.splice(i, 1)
    }
    return { ...schema, type: 'object', properties, required }
  }

  /** The arguments a tool runs with: the model's, then the block's fixed ones over them (Sim's mergeToolParameters). */
  private static mergeToolParameters(fixed: Record<string, unknown>, fromModel: Record<string, unknown>): Record<string, unknown> {
    const out = { ...fromModel }
    for (const [k, v] of Object.entries(fixed)) if (v !== undefined && v !== null && v !== '') out[k] = v
    return out
  }
}
