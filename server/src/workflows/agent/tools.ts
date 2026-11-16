/**
 * A workflow Agent's tools. The Agent is connected to Artifacts' MCP server, in process, as the person the
 * workflow runs as, and gets that server's guide (its instructions) like any outside agent. Of the server's
 * tools it gets:
 *
 * - always: `guide` and `get_space`;
 * - to read: the read-only tools of every kind of item the space holds (it may read any item);
 * - to write: the tools of the kinds of item it creates and of the items it updates (its Artifacts), and no
 *   others. A call that would change an item that is not one of its artifacts, or create a kind it was not
 *   given, is refused with the reason.
 *
 * Every item it creates or changes is recorded: the Agent's answer lists them (`artifacts`). The apps of the
 * App blocks connected to it come as the same four composio_ tools an outside agent has, over those apps only.
 *
 * An Agent that goes on after a restart (agent/steps.ts) gets its toolkit back with what it had written: the items
 * it made stay its own to change, and its answer lists them.
 */
import type { JSONSchema7 } from 'ai'
import { type ArtifactEntry, ARTIFACT_KINDS } from '../../../../shared/workflow-blocks/index.ts'
import { CONNECT } from '../../../../shared/toolkits.ts'
import { type Actor } from '../../auth.ts'
import { itemUrl } from '../../items.ts'
import { PUBLIC_URL } from '../../mcp/util.ts'
import { getItem, type ItemType, listItems } from '../../spaces.ts'
import { appsForAgent, appsOwner, executeTool, searchTools, toolSchemas } from '../../toolkit.ts'
import { type Picks } from '../app-pickers.ts'

export type McpTool = { name: string; description?: string; inputSchema: Record<string, unknown>; annotations?: { readOnlyHint?: boolean } }

/** Artifacts' MCP server, in process, as the person the workflow runs as: its tools, its guide, a call. */
export async function artifactsServer(actor: Actor) {
  const [{ folioMcpServer }, { Client }, { InMemoryTransport }] = await Promise.all([import('../../mcp/server.ts'), import('@modelcontextprotocol/sdk/client/index.js'), import('@modelcontextprotocol/sdk/inMemory.js')])
  const server = folioMcpServer(actor)
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair()
  await server.connect(serverSide)
  const client = new Client({ name: 'workflow', version: '1.0.0' })
  await client.connect(clientSide)
  const list = (await client.listTools()).tools as McpTool[]
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { content?: Array<{ type: string; text?: string }>; isError?: boolean; structuredContent?: unknown }
    const text = (r.content ?? []).filter((c) => c.type === 'text' && typeof c.text === 'string').map((c) => c.text).join('\n')
    if (r.isError) throw new Error(text || 'The tool reported an error.')
    return text || (r.structuredContent === undefined ? '' : JSON.stringify(r.structuredContent))
  }
  return { list, call, guide: client.getInstructions() ?? '', close: () => client.close() }
}

/** The MCP tool group (server.ts TOOL_GROUPS) that works on each kind of item. */
const ITEM_GROUP: Record<ItemType, string | null> = {
  sheet: 'sheets', doc: 'docs', pdf: 'pdfs', slides: 'slides', design: 'designs', map: 'maps', compare: 'compare', dashboard: 'dashboards', form: 'forms', diagram: 'diagrams', timeline: 'timelines',
  code: 'code', page: 'code', database: 'databases', catalog: 'products', kanban: 'kanban', poll: 'polls', calendar: 'calendars', media: 'media', scene: 'scenes', weather: 'weather', stock: 'stocks',
  invoice: 'invoices', wiki: 'wikis', report: 'reports', whiteboard: 'whiteboards', workflow: null,
}
/** Tools every workflow Agent has: the guide, and the space's list of items. */
const ALWAYS = new Set(['guide', 'get_space'])

/** Each MCP tool's group, read once from the server's own registrations. */
let groups: Promise<Map<string, string>> | undefined
function toolGroups(actor: Actor) {
  groups ??= import('../../mcp/server.ts').then(({ TOOL_GROUPS }) => {
    const m = new Map<string, string>()
    for (const [group, register] of Object.entries(TOOL_GROUPS)) {
      const recorder = new Proxy({}, { get: (_, key) => (key === 'registerTool' ? (name: string) => m.set(name, group) : () => undefined) })
      register({ server: recorder as never, actor })
    }
    return m
  })
  return groups
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** A tool of the toolkit; `replay: 'safe'` for one that only reads (run again when a restart cut it, ModelTool). */
export type AgentToolDef = { name: string; description: string; inputSchema: Record<string, unknown>; fixed: Record<string, unknown>; run: (args: Record<string, unknown>) => Promise<unknown>; replay?: 'safe' }

/** What an Agent wrote before a restart: the items it changed, those of them it made, and when it started (an item made after is "created"). */
export type ToolkitWrites = { startedAt: number; touched: string[]; made: string[] }

/**
 * An Agent's toolkit for one run: its tools, Artifacts' guide, its artifacts and apps in words, what it wrote.
 * `restore` is what it wrote before a restart; `onWrite` hears each item it changes (made: it created it).
 */
export async function agentToolkit(o: { actor: Actor; spaceId: string; artifacts: ArtifactEntry[]; apps: Array<{ name: string; app: string; picks?: Picks }>; restore?: ToolkitWrites; onWrite?: (itemId: string, made: boolean) => void }) {
  const startedAt = o.restore?.startedAt ?? Date.now()
  const kinds = new Map<string, (typeof ARTIFACT_KINDS)[number]>(ARTIFACT_KINDS.map((k) => [k.type, k]))
  // What it may write: the kinds it creates, the items it updates.
  const createGroups = new Set<string>()
  const allowed = new Set<string>()
  const artifactLines: string[] = []
  for (const a of o.artifacts) {
    if (a.action === 'create') {
      const k = kinds.get(a.kind)
      if (!k) throw new Error(`The agent's artifacts name "${a.kind}", which is not a kind of item it can create (${[...kinds.keys()].join(', ')}).`)
      createGroups.add(ITEM_GROUP[k.type as ItemType]!)
      artifactLines.push(`Create a new ${k.label.toLowerCase()} (guide topic "${k.guide}").`)
    } else {
      const item = getItem(a.itemId)
      if (!item || item.space_id !== o.spaceId) throw new Error(`The agent's artifacts name item "${a.itemId}", which is not in this space.`)
      allowed.add(item.id)
      artifactLines.push(`Update "${item.title}" (${item.type}, item_id ${item.id}, ${itemUrl(PUBLIC_URL, item)}).`)
    }
  }
  const updateGroups = new Set([...allowed].map((id) => ITEM_GROUP[getItem(id)!.type]).filter((g): g is string => !!g))
  const writeGroups = new Set([...createGroups, ...updateGroups])
  const readGroups = new Set([...listItems(o.spaceId).map((i) => ITEM_GROUP[i.type]).filter((g): g is string => !!g), ...writeGroups])

  const [server, groupOf] = await Promise.all([artifactsServer(o.actor), toolGroups(o.actor)])
  const touched = new Set<string>(o.restore?.touched)
  const made = new Set<string>(o.restore?.made)
  // The items it made before a restart are still its own to change.
  for (const id of made) allowed.add(id)
  const yours = () => [...o.artifacts.map((a) => (a.action === 'create' ? `a new ${a.kind}` : `item ${a.itemId}`)), ...[...made].map((id) => `item ${id} (made in this step)`)]
  const tools: AgentToolDef[] = []
  for (const t of server.list) {
    const group = groupOf.get(t.name) ?? ''
    const readOnly = ALWAYS.has(t.name) || !!t.annotations?.readOnlyHint
    const keep = ALWAYS.has(t.name) || (readOnly ? readGroups.has(group) : writeGroups.has(group) && (!t.name.startsWith('create_') || createGroups.has(group)))
    if (!keep) continue
    const props = isRecord(t.inputSchema.properties) ? t.inputSchema.properties : {}
    tools.push({
      name: t.name,
      description: t.description ?? t.name,
      inputSchema: t.inputSchema,
      // The workflow's space, always: the model does not see or set it.
      fixed: 'space_id' in props ? { space_id: o.spaceId } : {},
      ...(readOnly ? { replay: 'safe' as const } : {}),
      run: async (args) => {
        const target = typeof args.item_id === 'string' ? args.item_id : undefined
        if (!readOnly && target && !allowed.has(target))
          throw new Error(`${t.name} would change item ${target}, which is not one of this step's artifacts. This step writes only to: ${yours().join(', ') || 'nothing'}.`)
        const result = await server.call(t.name, args)
        if (!readOnly) {
          // The item it changed, or the one it made (create_ tools answer with its item_id).
          const id = target ?? /"item_id"\s*:\s*"([^"]+)"/.exec(result)?.[1]
          if (id) {
            touched.add(id)
            allowed.add(id)
            if (!target) made.add(id)
            o.onWrite?.(id, !target)
          }
        }
        return result
      },
    })
  }

  // The apps of the App blocks connected to it: the four composio_ tools, over those apps only.
  const appLines: string[] = []
  if (o.apps.length) {
    const owner = appsOwner(o.actor)
    if (!owner) throw new Error('This workflow cannot use connected apps: it runs as someone with no Tool kit.')
    for (const a of o.apps) if (!CONNECT[a.app]) throw new Error(`App block "${a.name}" names no Tool kit app; pick its app.`)
    const toolkits = [...new Set(o.apps.map((a) => CONNECT[a.app]))]
    const connectAt = `${PUBLIC_URL}/toolkit`
    const live = new Map((await appsForAgent(owner, toolkits).catch(() => [])).map((x) => [x.toolkit, x.connected]))
    for (const a of o.apps) {
      // What the person picked on the App block: the only things of that app this step works with.
      const picked = Object.values(a.picks ?? {}).filter((p) => p.items.length)
      const work = picked.length ? ` Work only with these: ${picked.map((p) => `${p.title} ${p.items.map((x) => (x.label && x.label !== x.id ? `"${x.label}" (id ${x.id})` : `"${x.id}"`)).join(', ')}`).join('; ')}.` : ''
      appLines.push(`${a.name} (${CONNECT[a.app]}): ${live.get(CONNECT[a.app]) === true ? 'connected' : live.get(CONNECT[a.app]) === false ? 'NOT connected: the person must connect it in Tool kit' : 'connection not checked'}.${work}`)
    }
    const run: Record<string, (args: Record<string, unknown>) => Promise<unknown>> = {
      composio_list_apps: async () => ({ apps: await appsForAgent(owner, toolkits), connect_at: connectAt }),
      composio_search_tools: (args) => searchTools(owner, (args.jobs as string[]) ?? [], connectAt, toolkits),
      composio_get_tool_schemas: (args) => toolSchemas(owner, (args.tools as string[]) ?? [], toolkits),
      composio_execute_tool: (args) => executeTool(owner, String(args.tool ?? ''), isRecord(args.arguments) ? args.arguments : {}, connectAt, toolkits),
    }
    const only = ` Your apps are only the ones connected to this step: ${toolkits.join(', ')}.`
    // Listing, searching and reading schemas only read; executing an app's tool acts in the app.
    for (const t of server.list)
      if (run[t.name]) tools.push({ name: t.name, description: `${t.description ?? t.name}${only}`, inputSchema: t.inputSchema, fixed: {}, run: run[t.name], ...(t.name === 'composio_execute_tool' ? {} : { replay: 'safe' as const }) })
  }

  return {
    tools,
    guide: server.guide,
    artifactLines,
    appLines,
    /** The items it created or changed in this step. */
    written: () =>
      [...touched].flatMap((id) => {
        const item = getItem(id)
        return item && item.space_id === o.spaceId ? [{ id: item.id, type: item.type, title: item.title, url: itemUrl(PUBLIC_URL, item), created: item.created_at >= startedAt }] : []
      }),
    close: () => server.close(),
  }
}

/** A tool's schema with the arguments the block fixes taken out (Sim's filterSchemaForLLM). */
export function schemaForModel(schema: Record<string, unknown>, fixed: Record<string, unknown>): JSONSchema7 {
  const properties = { ...((schema.properties as Record<string, unknown>) ?? {}) }
  const required = [...((schema.required as string[]) ?? [])]
  for (const [k, v] of Object.entries(fixed)) {
    if (v === undefined || v === null || v === '') continue
    delete properties[k]
    const i = required.indexOf(k)
    if (i > -1) required.splice(i, 1)
  }
  return { ...(schema as JSONSchema7), type: 'object', properties: properties as JSONSchema7['properties'], required }
}

/** The arguments a tool runs with: the model's, then the block's fixed ones over them (Sim's mergeToolParameters). */
export function mergeToolParameters(fixed: Record<string, unknown>, fromModel: Record<string, unknown>): Record<string, unknown> {
  const out = { ...fromModel }
  for (const [k, v] of Object.entries(fixed)) if (v !== undefined && v !== null && v !== '') out[k] = v
  return out
}
