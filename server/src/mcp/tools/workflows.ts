/**
 * Workflows, for any agent: the tools Sim gives its own workflow-building agent (its tool catalog:
 * get_block_config, create_workflow, edit_workflow, set_global_workflow_variables, get_block_outputs,
 * get_block_upstream_references, run_workflow, run_block, query_logs), redesigned for Artifacts:
 * workflow_blocks, app_events, create_workflow, read_workflow, edit_workflow, get_block_outputs,
 * get_block_upstream_references, run_workflow, read_workflow_run, resume_workflow_run; and for the VM its runs get
 * (create_workflow's and edit_workflow's computer), the person's Data: list_data, add_data. Guide topic "workflows" is
 * how to build one with them.
 */
import { z } from 'zod'
import {
  ARTIFACT_KINDS,
  BLOCK_TYPES,
  BLOCKS,
  type BlockState,
  branchesOf,
  COMPUTER_DEFAULT,
  COMPUTER_SIZES,
  type ComputerSize,
  computerOf,
  getBlock,
  handlesOf,
  optionsOf,
  outputsOf,
  outputPaths,
  refName,
  responseSchemaOf,
  VARIABLE_TYPES,
  valuesOf,
  type WorkflowComputer,
  type WorkflowState,
} from '../../../../shared/workflow-blocks/index.ts'
import { CONNECT } from '../../../../shared/toolkits.ts'
import { INTEGRATION_BY_ID, INTEGRATIONS } from '../../../../shared/integrations.ts'
import { integrationAsApp } from './integrations.ts'
import { dataFile, listData, MAX_DATA_FILE, storeData, usesOf } from '../../assets/data.ts'
import { downloadPublic } from '../../assets/download.ts'
import { Journal, RunComputer } from '../../workflows/agent/index.ts'
import { createWorkflowItem, itemUrl } from '../../items.ts'
import { type Item, requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { appConnected, appsOwner, type AppEvent, appTriggerTypes } from '../../toolkit.ts'
import { appTriggerOf } from '../../workflows/apps.ts'
import { pickersOf, picksOf, withPicks } from '../../workflows/app-pickers.ts'
import { pollerOf } from '../../workflows/pollers.ts'
import { getRun, listRuns, resumeRun, type Run, startRun, stopRun } from '../../workflows/runs.ts'
import { getSchedule, setPaused } from '../../workflows/schedules.ts'
import { webhookUrls } from '../../workflows/webhooks.ts'
import { type EditOperation, editVariables, editWorkflow, MAX_COMPUTER_FILES, saveWorkflow, upstreamOf, type VariableOperation, workflowData } from '../../workflows/workflow.ts'
import { clearMemory, listMemories, readMemory } from '../../workflows/memory.ts'
import { deleteSkill, listSkills, saveSkill } from '../../workflows/skills.ts'
import { viewerOf } from '../../auth.ts'
import { renderView } from '../../render/view.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const operation = z.object({
  operation_type: z.enum(['add', 'edit', 'delete']).describe('Type of operation to perform.'),
  block_id: z.string().describe('Block id for the operation. For add, the id the new block gets: short, lowercase letters, digits and - (e.g. "fetch-deals"). Later operations and connections use it.'),
  params: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(
      'Parameters for the operation.\n' +
        'For add: {"type": "agent", "name": "Write report", "inputs": {"task": "…", "artifacts": [{"action": "create", "kind": "report"}]}, "connections": {"source": "next-block-id"}}.\n' +
        'For edit: {"inputs": {"temperature": 0.5}} NOT {"subBlocks": {"temperature": {"value": 0.5}}}; also "name", "enabled", "errorEnabled", "connections" (replaces all of this block\'s outgoing connections), "removeEdges": [{"targetBlockId": "x", "sourceHandle": "source"}].\n' +
        'For delete: omit params (its edges go with it).\n' +
        'An App block\'s "app" is a Tool kit app (gmail, google-sheets, slack, hubspot…) or an integration (postgresql, mysql, mongodb, snowflake, s3, dynamodb, http, wikipedia…: integration_list lists them all). An app\'s event is one of app_events\' slugs, its settings in "eventConfig"; its fields are filled in for you. An integration has no event: its App block only gives the Agents it is connected to its tools.\n' +
        'inputs are the block\'s fields by id (workflow_blocks lists them); an Agent\'s own Inputs field is "inputs" among them ([{"name", "type", "value"}], the values its task works on). connections map a handle to a target block id, {"block": id}, or a list of those: "source" (or "success") when the block worked; "error" when it failed (needs "errorEnabled": true); a Condition\'s "if", "else-if-0", "else-if-1"…, "else"; a Router\'s "route-0", "route-1"… (in the order of its routes).',
    ),
})
const variableOperation = z.object({
  operation: z.enum(['add', 'edit', 'delete']),
  name: z.string().describe('Variable name; read as <variable.name> (case, spaces and dots ignored).'),
  type: z.enum(['plain', 'number', 'boolean', 'object', 'array']).optional().describe('For add/edit. Defaults to the existing type, or "plain" for a new one.'),
  value: z.unknown().optional().describe('For add/edit: the value every run starts with, converted to the type. Omit to leave it empty.'),
})
const computerInput = z
  .object({
    size: z
      .enum(['small', 'medium', 'large'])
      .optional()
      .describe(`${COMPUTER_SIZES.map((s) => `${s.id}: ${s.cpus} CPU, ${s.memoryMb / 1024} GB`).join('; ')}. Default ${COMPUTER_DEFAULT.size}.`),
    internet: z.boolean().optional().describe('Whether it reaches the internet (pip and npm installs, web pages, APIs). Default true.'),
    files: z
      .array(z.string())
      .max(MAX_COMPUTER_FILES)
      .optional()
      .describe("Ids of the person's Data files (list_data; add_data adds one), put in files/ of every run's folder. The whole list: it replaces the one there is."),
  })
  .describe("The VM (computer) each run gets, shared by all the run's Agents: its size, its internet, and the Data files put in it. What you leave out stays as it is.")
type ComputerInput = { size?: ComputerSize; internet?: boolean; files?: string[] }

/** The workflow's VM as an agent sets it: what it leaves out stays as it was (the default when none was set); a file it adds is one of the person's Data files. */
function computerFrom(current: WorkflowComputer | undefined, input: ComputerInput, person: string): WorkflowComputer {
  const now = current ?? COMPUTER_DEFAULT
  const had = new Map(now.files.map((f) => [f.id, f]))
  const files =
    input.files === undefined
      ? now.files
      : [...new Set(input.files)].map((id) => {
          const kept = had.get(id)
          if (kept) return kept
          const f = dataFile(id)
          if (!f || f.userId !== person) throw new Error(`"${id}" is not one of the person's Data files: list_data lists them, add_data adds one.`)
          return { id: f.id, name: f.name, size: f.size, type: f.type, url: f.url }
        })
  return computerOf({ size: input.size ?? now.size, internet: input.internet ?? now.internet, files })
}

/** A workflow's VM as an agent reads it: the default when it set none. */
function computerView(d: WorkflowState) {
  const c = d.computer ?? COMPUTER_DEFAULT
  const s = COMPUTER_SIZES.find((x) => x.id === c.size)!
  return { size: c.size, cpus: s.cpus, memory_gb: s.memoryMb / 1024, internet: c.internet, files: c.files.map((f) => ({ id: f.id, name: f.name, size: f.size, path: `files/${RunComputer.fileName(f.name)}` })) }
}

/** The handles an agent names in connections: the simple forms edit_workflow takes (Sim's). */
function handleNames(b: BlockState): string[] {
  const v = valuesOf(b)
  const error = b.errorEnabled ? ['error'] : []
  if (b.type === 'note') return []
  if (b.type === 'condition') {
    let n = 0
    return [...branchesOf(v.conditions).map((c) => (c.title?.toLowerCase() === 'if' ? 'if' : c.title?.toLowerCase() === 'else' ? 'else' : `else-if-${n++}`)), ...error]
  }
  if (b.type === 'router_v2') return [...branchesOf(v.routes).map((r, i) => `route-${i} (${r.title})`), ...error]
  return handlesOf(b).map((h) => h)
}

/** A stored handle as edit_workflow names it: a Condition's if / else-if-N / else, a Router's route-N. */
function handleLabel(d: WorkflowState, blockId: string, handle: string) {
  const b = d.blocks[blockId]
  if (!b) return handle
  const v = valuesOf(b)
  if (handle.startsWith('condition-')) {
    let n = 0
    for (const c of branchesOf(v.conditions)) {
      const t = c.title?.toLowerCase()
      const name = t === 'if' ? 'if' : t === 'else' ? 'else' : `else-if-${n++}`
      if (`condition-${c.id}` === handle) return name
    }
  }
  if (handle.startsWith('router-')) {
    const i = branchesOf(v.routes).findIndex((r) => `router-${r.id}` === handle)
    if (i >= 0) return `route-${i}`
  }
  return handle
}

/** Each output of a block as the tag that reads it (Sim's get_block_outputs). */
const outputTags = (b: BlockState) => outputPaths(outputsOf(b)).map(({ path: field, output: o }) => ({ tag: `<${refName(b.name)}.${field}>`, type: o.type, ...(o.description ? { description: o.description } : {}) }))

/** Facts about a workflow worth fixing before it runs on its own. */
function checks(d: WorkflowState): string[] {
  const out: string[] = []
  const blocks = Object.values(d.blocks)
  if (!blocks.some((b) => getBlock(b.type)?.category === 'triggers')) out.push('It has no trigger (a Start block, a Webhook, an RSS feed or an App event), so nothing starts it.')
  const targets = new Set(d.edges.map((e) => e.target))
  const alone = blocks.filter((b) => getBlock(b.type)?.category !== 'triggers' && b.type !== 'note' && !targets.has(b.id))
  if (alone.length) out.push(`Nothing leads to: ${alone.map((b) => b.name).join(', ')}. A block with no edge into it never runs.`)
  for (const b of blocks.filter((x) => x.type === 'router_v2')) if (!d.edges.some((e) => e.source === b.id && e.sourceHandle === 'error')) out.push(`Router "${b.name}" has no error connection: when no route fits (NO_MATCH) the run fails. Set errorEnabled and connect "error" to handle it.`)
  for (const b of blocks.filter((x) => x.type === 'agent')) {
    const v = valuesOf(b)
    const schema = responseSchemaOf(v.responseFormat)
    const clash = Object.keys(schema?.properties ?? {}).filter((k) => ['artifacts', 'model', 'tokens', 'toolCalls', 'providerTiming', 'cost'].includes(k))
    if (clash.length) out.push(`Agent "${b.name}": Response Format field(s) ${clash.join(', ')} are overwritten by the agent's own (its artifacts and metadata); rename them.`)
    if (!String(v.task ?? '').trim()) out.push(`Agent "${b.name}" has no task: write what the step must do in its "task".`)
  }
  return out
}

/** One block type as an agent needs it (Sim's get_block_config): its fields, its outputs, its rules. */
function catalogEntry(type: string) {
  const c = getBlock(type)!
  const fields = c.subBlocks
    .filter((s) => !s.hidden)
    .map((s) => ({
      id: s.id,
      type: s.type,
      ...(s.title ? { title: s.title } : {}),
      ...(s.description ? { description: s.description } : s.type === 'app-picks' ? { description: 'The app\'s own things the connected Agents work with, and the event uses (a spreadsheet and its sheet, a channel, a base…), by setting: { "spreadsheet_id": { "title": "Spreadsheet", "items": [{ "id": "1AbC…", "label": "Q3 deals" }] } }. Which settings an app takes: app_events (picks).' } : {}),
      ...(s.required === true ? { required: true } : {}),
      ...(s.mode && s.mode !== 'both' ? { mode: s.mode } : {}),
      ...(s.options ? { options: optionsOf(s, {}).map((o) => o.id) } : {}),
      ...(s.condition && typeof s.condition !== 'function' ? { shown_when: s.condition } : {}),
      ...(s.defaultValue !== undefined ? { default: s.defaultValue } : s.value ? { default: s.value({}) } : {}),
    }))
  return { type: c.type, name: c.name, category: c.category, description: c.longDescription ?? c.description, ...(c.bestPractices ? { best_practices: c.bestPractices.trim() } : {}), fields, outputs: c.outputs }
}

/** A workflow as an agent reads it (Sim's get_user_workflow). */
function described(d: WorkflowState) {
  return {
    blocks: Object.values(d.blocks).map((b) => ({
      id: b.id,
      type: b.type,
      name: b.name,
      ...(b.enabled === false ? { enabled: false } : {}),
      ...(b.errorEnabled ? { errorEnabled: true } : {}),
      inputs: valuesOf(b),
      outputs: outputTags(b).map((o) => `${o.tag}: ${o.type}`),
      handles: handleNames(b),
      position: b.position,
    })),
    edges: d.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, handle: handleLabel(d, e.source, e.sourceHandle) })),
    variables: Object.values(d.variables ?? {}).map((v) => ({ name: v.name, type: v.type, value: v.value, tag: `<variable.${refName(v.name)}>` })),
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** One of an app's events as an agent picks it: its slug, what it is, its settings (required ones marked) and the fields an event gives. */
const eventEntry = (e: AppEvent) => {
  const required = new Set(e.config.required ?? [])
  return {
    event: e.slug,
    name: e.name,
    description: e.description,
    settings: Object.fromEntries(Object.entries(e.config.properties ?? {}).map(([k, { title: _t, ...p }]) => [k, required.has(k) ? { ...p, required: true } : p])),
    fields: Object.entries(e.payload.properties ?? {}).map(([k, p]) => `${k}: ${String(p.type ?? 'json')}`),
  }
}
/** An event's fields as the App block keeps them (its outputs), as the panel writes them when a person picks the event. */
const eventFields = (e: AppEvent) => Object.entries(e.payload.properties ?? {}).map(([name, p]) => ({ name, type: String(p.type ?? 'json'), ...(typeof p.description === 'string' ? { description: p.description } : {}) }))

/**
 * App blocks given an app or an event over MCP get what the side panel does when a person picks them: an
 * event is checked against the app's events and its required settings, and its fields are kept as the block's
 * outputs; an App given another app loses the old app's event.
 */
async function withEventFields(d: WorkflowState | null, operations: EditOperation[] | undefined): Promise<EditOperation[] | undefined> {
  if (!operations?.length) return operations
  return Promise.all(
    operations.map(async (op) => {
      const p = isRecord(op.params) ? op.params : {}
      const inputs = isRecord(p.inputs) ? p.inputs : null
      if (op.operation_type === 'delete' || !inputs || !['app', 'event', 'eventConfig'].some((k) => k in inputs)) return op
      const old = op.operation_type === 'edit' && d ? (d.blocks[op.block_id] ?? Object.values(d.blocks).find((b) => refName(b.name) === refName(op.block_id))) : undefined
      if ((op.operation_type === 'add' ? p.type : old?.type) !== 'app') return op
      const was = old ? valuesOf(old) : {}
      const next: Record<string, unknown> = { ...inputs }
      const app = String(next.app ?? was.app ?? '')
      if ('app' in next && next.app !== was.app && !('event' in next)) next.event = ''
      if ('app' in next && next.app !== was.app && !('picks' in next)) next.picks = {}
      const event = String(next.event ?? was.event ?? '')
      if (app && !CONNECT[app] && !INTEGRATION_BY_ID[app]) throw new Error(`App block "${op.block_id}": "${app}" is not a Tool kit app or integration. The apps: ${Object.keys(CONNECT).join(', ')}. The integrations: ${INTEGRATIONS.map((i) => i.id).join(', ')}.`)
      if (event && INTEGRATION_BY_ID[app]) throw new Error(`App block "${op.block_id}": ${INTEGRATION_BY_ID[app].name} is an integration and has no events. Leave "event" empty: the block gives the Agents it is connected to its tools, and another trigger (Start, its schedule, a webhook) starts the run.`)
      if (!event) return { ...op, params: { ...p, inputs: { ...next, event: '', eventConfig: {}, eventOutputs: [] } } }
      const toolkit = CONNECT[app]
      if (!toolkit) throw new Error(`App block "${op.block_id}": pick its app before its event.`)
      const events = await appTriggerTypes(toolkit)
      const e = events.find((x) => x.slug === event)
      if (!e) throw new Error(`${app} has no event "${event}". Its events (app_events gives their settings and fields): ${events.map((x) => x.slug).join(', ') || 'none'}.`)
      const config = isRecord(next.eventConfig) ? next.eventConfig : was.event === event && isRecord(was.eventConfig) ? was.eventConfig : {}
      // A setting the block's picks cover (the spreadsheet picked on it) counts as given.
      const effective = withPicks(app, config, picksOf({ ...was, ...next, eventConfig: config }), e.config.properties ?? {})
      const missing = (e.config.required ?? []).filter((k) => effective[k] === undefined || effective[k] === null || effective[k] === '')
      if (missing.length) throw new Error(`App block "${op.block_id}": the event ${e.slug} needs ${missing.join(', ')}: in the block's "picks" when app_events lists it among the picks, else in "eventConfig" (app_events describes each setting).`)
      return { ...op, params: { ...p, inputs: { ...next, event, eventConfig: config, eventOutputs: eventFields(e) } } }
    }),
  )
}

/**
 * How each trigger of a workflow starts it, as it is now: the Start block (by hand, and its schedule), a
 * Webhook's URL and how it is called, an RSS feed and its last check, an App event switched on in Composio
 * or why not.
 */
function triggersOf(item: Item, d: WorkflowState) {
  const urls = webhookUrls(item.id)
  return Object.values(d.blocks)
    .filter((b) => getBlock(b.type)?.category === 'triggers' && b.enabled !== false)
    .flatMap((b): Array<Record<string, unknown>> => {
      const v = valuesOf(b)
      const at = { block: b.id, name: b.name }
      if (b.type === 'start_trigger') {
        const s = v.schedule === true ? getSchedule(item.id) : null
        return [{ ...at, starts: 'by hand: Run on the page, run_workflow, or a Workflow block of another workflow', schedule: s ? { cron: s.cron, timezone: s.timezone, next_run: new Date(s.next_run_at).toISOString(), paused: !!s.paused } : v.schedule === true ? 'on: saved, not set up yet' : 'off' }]
      }
      if (b.type === 'generic_webhook') {
        const header = v.requireAuth === false ? null : String(v.secretHeaderName || '') || 'Authorization: Bearer <token>'
        return [{ ...at, starts: 'when its URL is called (POST)', url: urls[b.id] ?? 'made when the workflow is saved', auth: header ? `the token (its "token" input) in the header ${header}` : 'none' }]
      }
      if (b.type === 'rss') {
        const p = pollerOf(item.id, b.id)
        return [{ ...at, starts: 'on each new item of the feed (checked every minute)', feed: v.feedUrl ?? null, ...(p ? { last_checked: p.last_checked_at ? new Date(Number(p.last_checked_at)).toISOString() : null, ...(p.last_error ? { last_error: p.last_error } : {}), ...(p.active ? {} : { switched_off: 'after 100 failed checks: save the workflow again to switch it back on' }) } : {}) }]
      }
      if (b.type === 'app') {
        if (!v.event) return []
        const t = appTriggerOf(item.id, b.id)
        const status = t?.trigger_id ? 'on: each event starts a run' : t?.error ? `not on: ${t.error}` : 'being switched on (read_workflow again in a few seconds)'
        return [{ ...at, starts: `on each ${String(v.app)} event ${String(v.event)}`, status }]
      }
      return []
    })
}

const brief = (r: Run, d: WorkflowState) => ({
  run_id: r.id,
  status: r.status,
  started_by: r.started_by,
  ...(r.error ? { error: r.error } : {}),
  ...(r.output !== null && r.output !== undefined ? { output: r.output } : {}),
  seconds: r.ended_at ? Math.round((r.ended_at - r.started_at) / 100) / 10 : null,
  blocks: Object.values(d.blocks)
    .filter((b) => r.blocks[b.id])
    .map((b) => {
      const s = r.blocks[b.id]
      return { id: b.id, name: b.name, status: s.status, ...(s.error ? { error: s.error } : {}), ...(s.output ? { output: s.output } : {}), ...(s.started_at && s.ended_at ? { seconds: Math.round((s.ended_at - s.started_at) / 100) / 10 } : {}) }
    }),
})

export function registerWorkflowTools({ server, actor }: ToolContext) {
  server.registerTool(
    'workflow_blocks',
    {
      description: `The blocks a workflow is built from (${BLOCKS.map((b) => `${b.name} (${b.type})`).join(', ')}): each with its fields (id, type, options, default, when it shows, advanced or not), its outputs and its best practices; and the kinds of item an Agent can create (its artifacts). Give type for one block. Read it before create_workflow or edit_workflow: inputs are set by these field ids.`,
      inputSchema: { type: z.string().optional().describe('One block type.') },
      annotations: { readOnlyHint: true },
    },
    run(({ type }: { type?: string }) => {
      if (type) {
        if (!getBlock(type)) throw new Error(`There is no block type "${type}". The types: ${BLOCK_TYPES.join(', ')}.`)
        return catalogEntry(type)
      }
      return { blocks: BLOCK_TYPES.map(catalogEntry), artifact_kinds: ARTIFACT_KINDS, variable_types: VARIABLE_TYPES }
    }),
  )

  server.registerTool(
    'app_events',
    {
      description:
        "A Tool kit app as an App block uses it: its picks (the app's own things a person picks on the block, such as a spreadsheet and its sheet or a channel: the connected Agents work only with them, event or no event, and the event uses them), and the events that can start a workflow: each one's slug, what it is, its settings for the block's eventConfig (the required ones marked; a setting a pick covers goes in picks) and the fields each event gives. Also whether the person has the app connected in Tool kit: an event of an app that is not connected is not switched on. " +
        'For an integration (postgresql, s3, snowflake, http…): whether it is connected, its guide topic and its tools; it has no picks and no events.',
      inputSchema: { app: z.string().describe('The Tool kit app or integration, as an App block names it (e.g. gmail, google-sheets, slack, hubspot; postgresql, s3, snowflake, http).') },
      annotations: { readOnlyHint: true },
    },
    async ({ app }: { app: string }) =>
      run(async () => {
        if (INTEGRATION_BY_ID[app]) {
          const i = integrationAsApp(appsOwner(actor), app)
          return { ...i, picks: {}, events: [], note: `${i.note ? `${i.note} ` : ''}${i.integration} is an integration: it has no events and no picks. Connected to an Agent by an edge, it gives that Agent the integration_ tools over it (integration_list, integration_tool_schemas, integration_run), and the Agent reads guide topic "${i.guide}".` }
        }
        const toolkit = CONNECT[app]
        if (!toolkit) throw new Error(`"${app}" is not a Tool kit app or integration. The apps: ${Object.keys(CONNECT).join(', ')}. The integrations: ${INTEGRATIONS.map((i) => i.id).join(', ')}.`)
        const owner = appsOwner(actor)
        const [events, connected] = await Promise.all([appTriggerTypes(toolkit), owner ? appConnected(owner, toolkit).catch(() => null) : Promise.resolve(null)])
        return {
          app,
          toolkit,
          connected,
          // The app's own things picked on the App block (its "picks" input), by setting: the connected Agents work with them, event or not, and an event's setting of the same name (or alias) takes them.
          picks: pickersOf(app),
          events: events.map(eventEntry),
          ...(events.length ? {} : { note: `${app} has no events: it can only give Agents its tools.` }),
        }
      })(undefined),
  )

  server.registerTool(
    'create_workflow',
    {
      description:
        'Make a workflow in a space. It starts with a Start block (id "start"); operations are edit_workflow operations applied to it (add the blocks, connect "start" to the first one), and variables are its workflow variables. ' +
        'computer is the VM its runs get (size, internet, Data files); without it, the default: small (2 CPU, 4 GB), internet on, no files. ' +
        'Read guide topic "workflows" and workflow_blocks first. Then run it with run_workflow and read what each block gave before you hand it over.',
      inputSchema: {
        space_id: z.string(),
        title: z.string().describe('Workflow name.'),
        description: z.string().optional().describe('One line: what it does and when.'),
        operations: z.array(operation).max(120).optional(),
        variables: z.array(variableOperation).max(60).optional().describe('Workflow variables to add (operation "add").'),
        computer: computerInput.optional(),
      },
    },
    async (a: { space_id: string; title: string; description?: string; operations?: EditOperation[]; variables?: VariableOperation[]; computer?: ComputerInput }) =>
      run(async () => {
        requireSpace(a.space_id, actor, 'edit')
        const computer = a.computer ? computerFrom(undefined, a.computer, viewerOf(actor)) : undefined
        const item = createWorkflowItem(a.space_id, actor, a.title, { ...a, operations: await withEventFields(null, a.operations), computer })
        const d = workflowData(item)
        return { item_id: item.id, url: itemUrl(PUBLIC_URL, item), ...described(d), computer: computerView(d), triggers: triggersOf(item, d), checks: checks(d) }
      })(undefined),
  )

  server.registerTool(
    'read_workflow',
    {
      description:
        "A workflow as it is now, people's edits included: every block with its inputs (field values), the tags its outputs are read by, and the handles a connection can leave it by; the edges; the workflow variables; its VM (computer: size, internet, Data files and where each is in the run's folder; vm: the VM service of this server, null when it makes none, and the VMs of its runs going on now); its triggers and how each starts it (the schedule, a webhook's URL and auth, an RSS feed's last check, whether an App event is switched on); its last runs; and checks worth fixing.",
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(async ({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'workflow')
      const d = workflowData(item)
      const s = getSchedule(item.id)
      const vm = await RunComputer.ofWorkflow(item.id)
      return {
        item_id: item.id,
        title: item.title,
        url: itemUrl(PUBLIC_URL, item),
        description: d.description,
        ...described(d),
        computer: computerView(d),
        vm: { service: vm.provider, running: vm.running.map((r) => ({ run_id: r.runId, name: r.name, made: new Date(r.createdAt).toISOString() })) },
        triggers: triggersOf(item, d),
        schedule: s ? { cron: s.cron, timezone: s.timezone, next_run: new Date(s.next_run_at).toISOString(), paused: !!s.paused, failures_in_a_row: s.failures } : null,
        runs: listRuns(item.id, 5).map((r) => ({ run_id: r.id, status: r.status, started_by: r.started_by, started: new Date(r.started_at).toISOString(), ...(r.error ? { error: r.error } : {}) })),
        checks: checks(d),
      }
    }),
  )

  server.registerTool(
    'render_workflow',
    {
      description:
        "See a workflow as people do: a screenshot of its canvas (every block as a card, with its fields in words, and the connections between them), with one block's panel open when block is given (its fields as people set them), and errors the page hit. Check a workflow you built or changed with it before you hand it over.",
      inputSchema: { item_id: z.string(), block: z.string().optional().describe("A block's id: shows its panel beside the canvas.") },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, block }: { item_id: string; block?: string }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'workflow')
        if (block && !workflowData(item).blocks[block]) throw new Error(`No block "${block}". The blocks: ${Object.keys(workflowData(item).blocks).join(', ')}.`)
        const r = await renderView(item, viewerOf(actor), { params: block ? { block } : {}, width: 1440, height: 900, max: 1 })
        return withImages({ url: itemUrl(PUBLIC_URL, item), ...(block ? { block } : {}), page_errors: r.page_errors }, r.images.map((img) => ({ caption: block ? `${item.title}, with ${block}'s panel:` : `${item.title}:`, jpeg: img.jpeg })))
      } catch (err) {
        return failure(err)
      }
    },
  )

  server.registerTool(
    'edit_workflow',
    {
      description:
        'Change a workflow with operations: add, edit and delete blocks, and their connections. Applied in this order whatever order you give them: deletes, adds, edits, then every connection (so a connection can name a block added in the same call). All or nothing: an unknown field, a reference to a block that does not run before, an output that block lacks, a handle the block does not have, a variable that does not exist or a loop is refused, saying what to fix. ' +
        'variables adds, edits or deletes workflow variables (applied first). computer sets the VM its runs get (size, internet, Data files). Also title, description, and pause_schedule (true pauses the Start block\'s schedule, false resumes it; the schedule itself is set on the Start block\'s inputs). read_workflow first: people may have changed it.',
      inputSchema: {
        item_id: z.string(),
        operations: z.array(operation).max(120).optional(),
        variables: z.array(variableOperation).max(60).optional(),
        computer: computerInput.optional(),
        title: z.string().optional(),
        description: z.string().optional(),
        pause_schedule: z.boolean().optional(),
      },
    },
    async (a: { item_id: string; operations?: EditOperation[]; variables?: VariableOperation[]; computer?: ComputerInput; title?: string; description?: string; pause_schedule?: boolean }) =>
      run(async () => {
        const { item } = requireItem(a.item_id, actor, 'edit')
        expectKind(item, 'workflow')
        let d = workflowData(item)
        const before = new Set((d.computer?.files ?? []).map((f) => f.id))
        const operations = await withEventFields(d, a.operations)
        if (a.description !== undefined) d = { ...d, description: a.description }
        if (a.variables?.length) d = editVariables(d, a.variables)
        if (operations?.length) d = editWorkflow(d, operations)
        if (a.computer) d = { ...d, computer: computerFrom(d.computer, a.computer, viewerOf(actor)) }
        saveWorkflow(item, d)
        if (a.title?.trim()) updateItem(item.id, { title: a.title })
        if (a.pause_schedule !== undefined) setPaused(item.id, a.pause_schedule)
        // Files added to the VM: into the VMs of the runs going on now as well (new runs get them when theirs is made), as the VM tab does.
        const added = (d.computer?.files ?? []).filter((f) => !before.has(f.id))
        if (added.length) void RunComputer.giveToRunning(item.id, added).catch((err) => console.error(`[workflows] ${item.id}: the VM's new files were not given to its runs:`, (err as Error).message))
        return { ok: true, url: itemUrl(PUBLIC_URL, item), ...described(d), computer: computerView(d), triggers: triggersOf(item, d), checks: checks(d) }
      })(undefined),
  )

  server.registerTool(
    'get_block_outputs',
    {
      description: "The outputs of a workflow's blocks as the tags that read them (<blockname.field>), with their types: what you write in a later block's inputs. Without block_ids, every block's.",
      inputSchema: { item_id: z.string(), block_ids: z.array(z.string()).optional() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id, block_ids }: { item_id: string; block_ids?: string[] }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'workflow')
      const d = workflowData(item)
      const blocks = block_ids?.length ? block_ids.map((id) => d.blocks[id]).filter(Boolean) : Object.values(d.blocks)
      return { blocks: blocks.map((b) => ({ id: b.id, name: b.name, type: b.type, outputs: outputTags(b) })), variables: Object.values(d.variables ?? {}).map((v) => ({ tag: `<variable.${refName(v.name)}>`, type: v.type })) }
    }),
  )

  server.registerTool(
    'get_block_upstream_references',
    {
      description: "What each given block can read: the outputs of the blocks that run before it (connected to it, directly or through others), as tags, and the workflow variables. A block can read only these.",
      inputSchema: { item_id: z.string(), block_ids: z.array(z.string()).min(1) },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id, block_ids }: { item_id: string; block_ids: string[] }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'workflow')
      const d = workflowData(item)
      return {
        blocks: block_ids.map((id) => {
          const b = d.blocks[id]
          if (!b) return { id, error: `No block "${id}". The blocks: ${Object.keys(d.blocks).join(', ')}.` }
          return { id, name: b.name, upstream: [...upstreamOf(d, id)].map((u) => d.blocks[u]).filter(Boolean).map((u) => ({ id: u.id, name: u.name, outputs: outputTags(u) })), variables: Object.values(d.variables ?? {}).map((v) => `<variable.${refName(v.name)}>`) }
        }),
      }
    }),
  )

  server.registerTool(
    'run_workflow',
    {
      description:
        "Run a workflow now, as the Run button does, and wait for it (up to wait_seconds; a longer run keeps going: read it with read_workflow_run). It starts at the Start block when that leads somewhere; otherwise at the workflow's event trigger, run by hand; or at the trigger block named by trigger. Returns each block's status, output and time, the error of a block that failed, and the run's result (a Response block's data, or else the output of the last block to finish with nothing after it). " +
        'An event trigger run by hand, with no workflow_input: at an App event no event comes: the App block passes nothing on, and the Agents connected to it do what their own task says with the app\'s tools (no Agent connected: refused); an RSS Feed takes the feed\'s newest item; a Webhook Trigger takes the body of its last call (never called: refused). With trigger and workflow_input, workflow_input is the event (a webhook body, a feed item, an email with the fields app_events lists). ' +
        'With block: run that one block alone, fed by what the blocks before it gave in their last run (Sim\'s run_block). A run is real: agents act in the person\'s apps and make and change items. A run that reaches a Human block waits for a person (status paused); resume_workflow_run answers it only when the person asked you to.',
      inputSchema: {
        item_id: z.string(),
        workflow_input: z.record(z.string(), z.unknown()).optional().describe("What the run starts with: for the Start block its Inputs fields by name, and input (text); from an event trigger, the event (leave it out to have the trigger find a stand-in itself)."),
        trigger: z.string().optional().describe('Start at this trigger block (its id): needed when the workflow has several event triggers and no Start block leading anywhere.'),
        block: z.string().optional().describe('Run only this block (its id).'),
        wait_seconds: z.number().int().min(0).max(280).optional().describe('How long to wait for it to finish. Default 120.'),
      },
    },
    async (a: { item_id: string; workflow_input?: Record<string, unknown>; trigger?: string; block?: string; wait_seconds?: number }) =>
      run(async () => {
        const { item } = requireItem(a.item_id, actor, 'edit')
        expectKind(item, 'workflow')
        if (a.trigger) {
          const t = workflowData(item).blocks[a.trigger]
          if (!t || getBlock(t.type)?.category !== 'triggers') throw new Error(`No trigger block "${a.trigger}" in this workflow. Its triggers: ${Object.values(workflowData(item).blocks).filter((b) => getBlock(b.type)?.category === 'triggers').map((b) => `${b.id} (${b.name})`).join(', ') || 'none'}.`)
          if (t.type === 'app' && !valuesOf(t).event) throw new Error(`App block "${t.name}" has no event, so no run starts there: it only gives the Agents it is connected to its tools.`)
        }
        const started = startRun(item, { startedBy: actor.agent ?? actor.user.name, input: a.workflow_input, only: a.block, trigger: a.trigger, manual: true })
        const waited = await Promise.race([started.done, new Promise<null>((r) => setTimeout(() => r(null), (a.wait_seconds ?? 120) * 1000))])
        const d = workflowData(item)
        const r = waited ?? getRun(started.run.id)!
        return waited ? brief(r, d) : { ...brief(r, d), note: r.status === 'paused' ? 'Waiting for a person at a Human block: they answer in the workflow page, or resume_workflow_run.' : 'Still running. read_workflow_run with this run_id shows where it is.' }
      })(undefined),
  )

  server.registerTool(
    'read_workflow_run',
    {
      description: 'One run of a workflow: its status, its result, and for each block what it was given (its inputs with the references filled in), what it returned, how long it took and its error. Without run_id, the latest run. stop: true stops a run that is going.',
      inputSchema: { item_id: z.string(), run_id: z.string().optional(), stop: z.boolean().optional() },
    },
    run(({ item_id, run_id, stop }: { item_id: string; run_id?: string; stop?: boolean }) => {
      const { item } = requireItem(item_id, actor, stop ? 'edit' : 'view')
      expectKind(item, 'workflow')
      const r = run_id ? getRun(run_id) : listRuns(item.id, 1)[0]
      if (!r || r.item_id !== item.id) throw new Error(run_id ? `No run ${run_id} of this workflow.` : 'This workflow has not run yet.')
      if (stop && (r.status === 'running' || r.status === 'paused')) stopRun(r.id)
      const d = workflowData(item)
      return { ...brief(r, d), inputs: Object.fromEntries(Object.values(d.blocks).filter((b) => r.blocks[b.id]?.input !== undefined).map((b) => [b.id, r.blocks[b.id].input])) }
    }),
  )

  server.registerTool(
    'list_workflow_runs',
    {
      description: "A workflow's runs, newest first (read_workflow shows only the last 5): each with its run_id, status, how it was started, when, how long it took, and its error. Read one in full with read_workflow_run, and an Agent block's work in it with read_agent_log.",
      inputSchema: { item_id: z.string(), limit: z.number().int().min(1).max(100).optional().describe('How many, 20 by default.') },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id, limit }: { item_id: string; limit?: number }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'workflow')
      return listRuns(item.id, limit ?? 20).map((r) => ({
        run_id: r.id, status: r.status, started_by: r.started_by, started: new Date(r.started_at).toISOString(),
        seconds: r.ended_at ? Math.round((r.ended_at - r.started_at) / 100) / 10 : null, ...(r.error ? { error: r.error } : {}),
      }))
    }),
  )

  server.registerTool(
    'read_agent_log',
    {
      description:
        "What an Agent block did in one run, step by step, as the Runs tab shows it: each try and model, its task, what the model said, every tool call with its arguments and what came back (the VM's read, write, edit and bash among them), the nudges, and the answer it submitted. read_workflow_run gives only what the block was given and what it returned; this is how it got there, for finding why a run went wrong or what it wrote in its VM. Without run_id, the latest run. A long log comes in parts: `from` is the character to start at, and `next_from` in the answer is where the next part starts.",
      inputSchema: {
        item_id: z.string(),
        block: z.string().describe("The Agent block: its id, or its name."),
        run_id: z.string().optional(),
        from: z.number().int().min(0).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    run(async ({ item_id, block, run_id, from }: { item_id: string; block: string; run_id?: string; from?: number }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'workflow')
      const r = run_id ? getRun(run_id) : listRuns(item.id, 1)[0]
      if (!r || r.item_id !== item.id) throw new Error(run_id ? `No run ${run_id} of this workflow.` : 'This workflow has not run yet.')
      const d = workflowData(item)
      const key = (name: string) => name.toLowerCase().replace(/[\s.]/g, '')
      const b = d.blocks[block] ?? Object.values(d.blocks).find((x) => key(x.name) === key(block))
      if (!b) throw new Error(`No block "${block}" in this workflow. Its blocks: ${Object.values(d.blocks).map((x) => `${x.name} (${x.id})`).join(', ')}.`)
      if (b.type !== 'agent') throw new Error(`"${b.name}" is a ${b.type} block: only an Agent block has a log. read_workflow_run shows what it was given and what it returned.`)
      const journal = Journal.of(r.id, b.id)
      if (!(await journal.exists())) throw new Error(`"${b.name}" did not run in ${r.id} (the run did not reach it, or it was skipped).`)
      const log = await journal.transcript()
      const PART = 60_000
      const start = Math.min(from ?? 0, log.length)
      const end = Math.min(start + PART, log.length)
      return { run_id: r.id, block: { id: b.id, name: b.name }, status: r.blocks[b.id]?.status ?? null, characters: log.length, from: start, ...(end < log.length ? { next_from: end } : {}), log: log.slice(start, end) }
    }),
  )

  server.registerTool(
    'list_data',
    {
      description:
        "The person's Data: the files they keep in Artifacts (from any of their spaces) for workflows' VMs, newest first. Each with its id (what a workflow's computer.files takes), name, type, size, when it was added, and the workflows whose runs get it.",
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    run(() => {
      const files = listData(viewerOf(actor))
      const uses = usesOf(files.map((f) => f.id), actor)
      return { files: files.map((f) => ({ id: f.id, name: f.name, type: f.type, size: f.size, added: new Date(f.createdAt).toISOString(), used_by: (uses.get(f.id) ?? []).map((w) => ({ item_id: w.id, title: w.title })) })) }
    }),
  )

  server.registerTool(
    'add_data',
    {
      description: `Add a file to the person's Data (up to ${MAX_DATA_FILE / 1024 / 1024} MB): from a public URL, as text (CSV, JSON, Markdown…), or as base64. Returns its id: give it in a workflow's computer.files (create_workflow, edit_workflow) and every run finds it in files/ of its folder.`,
      inputSchema: {
        url: z.string().url().optional(),
        text: z.string().optional(),
        base64: z.string().optional(),
        name: z.string().optional().describe('The file name with its extension, e.g. "orders.csv". Needed with text or base64.'),
        mime: z.string().optional().describe('Its type, e.g. "text/csv". Default: the URL\'s, text/plain for text.'),
      },
    },
    run(async ({ url, text, base64, name, mime }: { url?: string; text?: string; base64?: string; name?: string; mime?: string }) => {
      if ([url, text, base64].filter((v) => v !== undefined).length !== 1) throw new Error('Give one of url, text or base64.')
      const person = viewerOf(actor)
      if (url) {
        const f = await downloadPublic(url, MAX_DATA_FILE)
        return storeData(person, name || f.name || 'file', mime || f.type, Buffer.from(f.bytes))
      }
      if (!name?.trim()) throw new Error('Give the file a name with its extension, e.g. "orders.csv".')
      const bytes = text !== undefined ? Buffer.from(text, 'utf8') : Buffer.from(base64!, 'base64')
      return storeData(person, name.trim(), mime || (text !== undefined ? 'text/plain' : 'application/octet-stream'), bytes)
    }),
  )

  server.registerTool(
    'list_skills',
    {
      description: "The space's own skills an Agent block can be given (its skills input: [{\"skillId\": id}]): each one's id, name and description. An Agent sees their names and descriptions and loads one in full when it needs it. With name: that skill's full instructions too.",
      inputSchema: { space_id: z.string(), name: z.string().optional() },
      annotations: { readOnlyHint: true },
    },
    run(({ space_id, name }: { space_id: string; name?: string }) => {
      requireSpace(space_id, actor)
      // Artifacts' built-in skills are internal: every Agent has them, and they are not shown or picked.
      const own = listSkills(space_id).filter((s) => !s.builtin)
      if (name) {
        const s = own.find((x) => x.name === name)
        if (!s) throw new Error(`No skill "${name}" in this space. Its skills: ${own.map((x) => x.name).join(', ') || 'none yet (save_skill makes one)'}.`)
        return s
      }
      return { skills: own.map((s) => ({ id: s.id, name: s.name, description: s.description })) }
    }),
  )

  server.registerTool(
    'save_skill',
    {
      description: 'Make a skill in a space, or change one (give its id): reusable Markdown instructions an Agent loads when relevant, such as a scoring rubric, a support procedure or a writing style. name: kebab-case (lead-scoring-rubric); description: what it does and when to use it (up to 1,024 characters; the agent decides from it); content: the instructions (steps, expected output, edge cases; up to 50,000 characters). A whole SKILL.md (frontmatter name and description, then the body) can be given as content.',
      inputSchema: { space_id: z.string(), id: z.string().optional(), name: z.string().optional(), description: z.string().optional(), content: z.string() },
    },
    run((a: { space_id: string; id?: string; name?: string; description?: string; content: string }) => {
      requireSpace(a.space_id, actor, 'edit')
      const s = saveSkill(a.space_id, actor.user.id, a)
      return { id: s.id, name: s.name, description: s.description }
    }),
  )

  server.registerTool(
    'delete_skill',
    {
      description: "Delete one of a space's own skills (built-in ones can't be deleted). Agents that list it stop saving until it is taken off them.",
      inputSchema: { space_id: z.string(), id: z.string() },
    },
    run(({ space_id, id }: { space_id: string; id: string }) => {
      requireSpace(space_id, actor, 'edit')
      deleteSkill(space_id, id)
      return { ok: true }
    }),
  )

  server.registerTool(
    'agent_memory',
    {
      description: "The Agent blocks' memories in a space. Each Agent has its own (no two share one), named agent:<workflow item_id>:<block id>: the final results of its runs, of which it reads its last 5 at the start of each run. Without memory, the list; with it, that Agent's results; with clear: true, they are deleted (its next run starts with none).",
      inputSchema: { space_id: z.string(), memory: z.string().optional(), clear: z.boolean().optional() },
    },
    run(({ space_id, memory, clear }: { space_id: string; memory?: string; clear?: boolean }) => {
      requireSpace(space_id, actor, clear ? 'edit' : 'view')
      if (!memory) return { memories: listMemories(space_id).map((c) => ({ ...c, last: new Date(c.last).toISOString() })) }
      if (clear) return { deleted_results: clearMemory(space_id, memory) }
      return { memory, results: readMemory(space_id, memory) }
    }),
  )

  server.registerTool(
    'resume_workflow_run',
    {
      description: "Answer a run waiting at a Human block with the values of its Resume Form, by field name (typed: true, 3, not \"true\"). Resuming is not approving: the workflow's next blocks check what was submitted. Only when the person asked you to answer it for them.",
      inputSchema: { item_id: z.string(), run_id: z.string(), block_id: z.string(), values: z.record(z.string(), z.unknown()) },
    },
    run(({ item_id, run_id, block_id, values }: { item_id: string; run_id: string; block_id: string; values: Record<string, unknown> }) => {
      const { item } = requireItem(item_id, actor, 'edit')
      expectKind(item, 'workflow')
      resumeRun(run_id, block_id, values)
      return { ok: true }
    }),
  )
}
