/**
 * Workflows: Sim's blocks (shared/workflow-blocks, copied from github.com/simstudioai/sim) joined by
 * edges, kept as Sim keeps a workflow's state: blocks by id, each with its fields' values, and edges
 * that leave a block by a handle ("source", "error", "condition-<id>", "router-<id>"). A block reads an
 * earlier block's output as <blockname.field>, and a workflow variable as <variable.name>.
 *
 * The state lives in the item's data; runs and schedules have their own tables (runs.ts,
 * schedules.ts). People and agents change a workflow through small operations applied here, so one
 * never overwrites the other's whole workflow.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import {
  assignmentsOf,
  BLOCK_TYPES,
  type BlockState,
  branchesOf,
  type EdgeState,
  getBlock,
  handlesOf,
  isJsonField,
  jsonFieldsOf,
  jsonFieldValue,
  newBlock,
  outputsOf,
  undeclaredPath,
  referencesIn,
  refName,
  toolsOf,
  messagesOf,
  artifactsOf,
  appHasEvent,
  ARTIFACT_KINDS,
  type ArtifactEntry,
  VARIABLE_TYPES,
  type VariableType,
  type WorkflowState,
  type WorkflowVariable,
  computerOf,
  type WorkflowComputer,
} from '../../../shared/workflow-blocks/index.ts'
import { dataFile } from '../assets/data.ts'
import { getItem, type Item, setItemData } from '../spaces.ts'
import { skillById } from './skills.ts'
import { picksOf } from './app-pickers.ts'
import { FALLBACK_MODELS, skillsOf } from '../../../shared/workflow-blocks/index.ts'

export type { BlockState, EdgeState, WorkflowState }
export const MAX_BLOCKS = 60
const bad = (message: string) => new HTTPException(400, { message })
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})

export function workflowData(item: Item): WorkflowState {
  const d = item.data as Partial<WorkflowState>
  const blocks = d.blocks && typeof d.blocks === 'object' && !Array.isArray(d.blocks) ? d.blocks : {}
  const variables = d.variables && typeof d.variables === 'object' && !Array.isArray(d.variables) ? d.variables : {}
  const carried = scheduleIntoStart(Object.fromEntries(Object.entries(blocks).map(([id, b]) => [id, jsonFieldsAsJson(picksCarried(withoutFixedSettings(carriedOver(b))))])), Array.isArray(d.edges) ? d.edges : [])
  return { description: typeof d.description === 'string' ? d.description : undefined, blocks: carried.blocks, edges: oneEdgeEach(carried.edges), variables, runsAs: typeof d.runsAs === 'string' ? d.runsAs : undefined, ...(d.computer !== undefined ? { computer: computerOf(d.computer) } : {}) }
}

/** The most files a workflow's computer is given. */
export const MAX_COMPUTER_FILES = 50

/** An Agent's memory settings (Memory, Sliding Window Size, Max Tokens) from before they were fixed: memory is always on. */
const FIXED_AGENT_FIELDS = ['memoryType', 'slidingWindowSize', 'slidingWindowTokens']

/**
 * An App block saved before its picks were on the block: what its event's settings named (the spreadsheet, the
 * label…) becomes its picks, by id. The event's settings stay as they were, so its event is not switched again.
 */
function picksCarried(b: BlockState): BlockState {
  if (b.type !== 'app' || b.subBlocks.picks) return b
  const picks = picksOf(Object.fromEntries(Object.values(b.subBlocks).map((x) => [x.id, x.value])))
  return { ...b, subBlocks: { ...b.subBlocks, picks: { id: 'picks', type: 'app-picks', value: picks } } }
}

/** A block saved with settings that are fixed now: its own Retry on fail (retry is always on) and an Agent's memory settings. */
function withoutFixedSettings(b: BlockState): BlockState {
  const { retry: _retry, ...rest } = b as BlockState & { retry?: unknown }
  void _retry
  if (b.type !== 'agent' || !FIXED_AGENT_FIELDS.some((f) => f in b.subBlocks)) return rest
  return { ...rest, subBlocks: Object.fromEntries(Object.entries(b.subBlocks).filter(([id]) => !FIXED_AGENT_FIELDS.includes(id))) }
}

/** The fields a Schedule block held; the Start block holds them now. */
const SCHEDULE_VALUES = ['scheduleType', 'minutesInterval', 'hourlyMinute', 'dailyTime', 'weeklyDay', 'weeklyDayTime', 'monthlyDay', 'monthlyTime', 'cronExpression', 'timezone']

/**
 * A workflow saved with a Schedule block: its schedule moves into the Start block ("Run on a schedule", on
 * unless the Schedule block was off), its edges leave from Start, and the block goes. A workflow with no Start
 * gets one where the Schedule block was.
 */
function scheduleIntoStart(blocks: Record<string, BlockState>, edges: EdgeState[]): { blocks: Record<string, BlockState>; edges: EdgeState[] } {
  const schedule = Object.values(blocks).find((b) => b.type === 'schedule')
  if (!schedule) return { blocks, edges }
  const found = Object.values(blocks).find((b) => b.type === 'start_trigger')
  const start = found ?? newBlock('start_trigger', blocks.start ? `start-${nanoid(4)}` : 'start', 'Start', schedule.position)
  const values = Object.fromEntries(Object.values(schedule.subBlocks).map((x) => [x.id, x.value]))
  const fieldType = (id: string) => getBlock('start_trigger')!.subBlocks.find((f) => f.id === id)!.type
  const subBlocks: BlockState['subBlocks'] = { ...start.subBlocks, schedule: { id: 'schedule', type: 'switch', value: schedule.enabled !== false } }
  for (const id of SCHEDULE_VALUES) if (values[id] !== undefined && values[id] !== null) subBlocks[id] = { id, type: fieldType(id), value: values[id] }
  const { [schedule.id]: _gone, ...rest } = blocks
  void _gone
  return {
    blocks: { ...rest, [start.id]: { ...start, subBlocks } },
    edges: edges.map((e) => (e.source === schedule.id ? { ...e, source: start.id } : e)).filter((e) => e.target !== schedule.id),
  }
}

/**
 * A workflow saved before App blocks joined by one edge: an App's "tools" edge into an Agent is its ordinary
 * edge, and an App that had both (its event and its tools into the same Agent) keeps one.
 */
function oneEdgeEach(edges: EdgeState[]): EdgeState[] {
  const seen = new Set<string>()
  return edges.flatMap((e) => {
    const edge = e.sourceHandle === 'tools' ? { ...e, sourceHandle: 'source', targetHandle: 'target' } : e
    const key = `${edge.source}|${edge.sourceHandle}|${edge.target}`
    if (seen.has(key)) return []
    seen.add(key)
    return [edge]
  })
}

/**
 * An Agent saved before Task and Artifacts: its messages are its task (in their order), and each Artifacts
 * tool it had fixed to one item makes that item an artifact it updates. Its other tools are built in now
 * (reading the space, web search) or come from App blocks; Artifacts' built-in skills need no picking.
 */
function carriedOver(b: BlockState): BlockState {
  if (b.type !== 'agent' || (!b.subBlocks.messages && !b.subBlocks.tools)) return b
  const { messages, tools, ...rest } = b.subBlocks
  const subBlocks = { ...rest }
  if (!subBlocks.task)
    subBlocks.task = { id: 'task', type: 'long-input', value: messagesOf(messages?.value).map((m) => (typeof m?.content === 'string' ? m.content.trim() : '')).filter(Boolean).join('\n\n') }
  if (!subBlocks.artifacts) {
    const ids = [...new Set(toolsOf(tools?.value).flatMap((t) => (t.type === 'artifacts' && typeof t.params?.item_id === 'string' ? [t.params.item_id] : [])))]
    subBlocks.artifacts = { id: 'artifacts', type: 'artifact-input', value: ids.map((itemId): ArtifactEntry => ({ action: 'update', itemId })) }
  }
  if (subBlocks.skills) subBlocks.skills = { ...subBlocks.skills, value: skillsOf(subBlocks.skills.value).filter((c) => !c.skillId.startsWith('builtin-')) }
  return { ...b, subBlocks }
}

/** The blocks that run before `id` on some path to it. */
export function upstreamOf(d: WorkflowState, id: string): Set<string> {
  const seen = new Set<string>()
  const walk = (at: string) => {
    for (const e of d.edges) if (e.target === at && !seen.has(e.source)) {
      seen.add(e.source)
      walk(e.source)
    }
  }
  walk(id)
  return seen
}

/** The whole workflow holds together: known block types, unique names, edges by handles their block has, no loop, references that resolve. */
export function checkWorkflow(d: WorkflowState) {
  const blocks = Object.values(d.blocks)
  if (blocks.length > MAX_BLOCKS) throw bad(`A workflow holds up to ${MAX_BLOCKS} blocks.`)
  const names = new Map<string, BlockState>()
  for (const b of blocks) {
    if (!getBlock(b.type)) throw bad(`Block "${b.name}" has type "${b.type}"; the types are: ${BLOCK_TYPES.join(', ')}.`)
    const n = refName(b.name)
    if (!n) throw bad('Every block needs a name.')
    if (n === 'variable') throw bad('"variable" is kept for <variable.name>; give the block another name.')
    if (names.has(n)) throw bad(`Blocks "${names.get(n)!.name}" and "${b.name}" would both be <${n}.…> in references; rename one.`)
    names.set(n, b)
  }
  if (blocks.filter((b) => b.type === 'start_trigger').length > 1) throw bad('A workflow has at most one Start block (its schedule is on it).')
  const keys = new Set<string>()
  for (const e of d.edges) {
    const from = d.blocks[e.source]
    const to = d.blocks[e.target]
    if (!from || !to) throw bad(`An edge goes ${e.source} → ${e.target}, but there is no block "${from ? e.target : e.source}". The blocks are: ${Object.keys(d.blocks).join(', ')}.`)
    if (getBlock(to.type)?.category === 'triggers' || to.type === 'note') throw bad(`An edge goes into "${to.name}" (${getBlock(to.type)!.name}), which takes no edge in.`)
    if (!handlesOf(from).includes(e.sourceHandle)) throw bad(`An edge leaves "${from.name}" by "${e.sourceHandle}"; its handles are: ${handlesOf(from).join(', ') || 'none'}.`)
    if (from.type === 'app' && to.type !== 'agent' && !appHasEvent(Object.fromEntries(Object.values(from.subBlocks).map((s) => [s.id, s.value]))))
      throw bad(`App "${from.name}" has no event, so no run starts there: connect it only to Agents (they get its tools), or pick an event for it.`)
    const key = `${e.source}|${e.sourceHandle}|${e.target}`
    if (keys.has(key)) throw bad(`The same edge twice: ${from.name} → ${to.name}.`)
    keys.add(key)
  }
  for (const b of blocks) if (upstreamOf(d, b.id).has(b.id)) throw bad(`The edges make a loop through "${b.name}"; a workflow runs forward only.`)
  // Workflow variables (Sim's Variables panel): a name each, unique as <variable.name> spells it, and a type.
  const vars = Object.values(d.variables ?? {})
  const varNames = new Map<string, WorkflowVariable>()
  for (const v of vars) {
    const n = refName(v.name ?? '')
    if (!n) throw bad('Every workflow variable needs a name.')
    if (varNames.has(n)) throw bad(`Variables "${varNames.get(n)!.name}" and "${v.name}" would both be <variable.${n}>; rename one.`)
    if (!VARIABLE_TYPES.includes(v.type)) throw bad(`Variable "${v.name}" has type "${v.type}"; the types are: ${VARIABLE_TYPES.join(', ')}.`)
    varNames.set(n, v)
  }
  const varList = () => vars.map((v) => v.name).join(', ') || 'none (add them with variables)'
  for (const b of blocks) {
    const values = Object.fromEntries(Object.values(b.subBlocks).map((s) => [s.id, s.value]))
    if (b.type === 'agent')
      for (const a of artifactsOf(values.artifacts))
        if (a.action === 'create' && !ARTIFACT_KINDS.some((k) => k.type === a.kind)) throw bad(`Agent "${b.name}" creates "${a.kind}"; the kinds it can create: ${ARTIFACT_KINDS.map((k) => k.type).join(', ')}.`)
    if (b.type === 'variables')
      for (const a of assignmentsOf(values.variables)) if (a.variableName && !varNames.has(refName(a.variableName))) throw bad(`Variables block "${b.name}" sets "${a.variableName}", which is not one of this workflow's variables (${varList()}). Add it to the workflow's variables first.`)
  }
  for (const b of blocks) {
    const before = upstreamOf(d, b.id)
    for (const r of referencesIn(Object.values(b.subBlocks).map((s) => s.value))) {
      if (r.name === 'variable') {
        const name = r.path.split(/[.[]/)[0]
        if (!varNames.has(refName(name)) && !vars.some((v) => v.id === name)) throw bad(`"${b.name}" reads ${r.text}, but this workflow has no variable "${name}". Its variables: ${varList()}.`)
        continue
      }
      const from = names.get(r.name)
      if (!from) continue // not a block's name: the text is kept as written
      if (!before.has(from.id)) throw bad(`"${b.name}" reads ${r.text}, but "${from.name}" does not run before it. Connect "${from.name}" to it (directly or through other blocks).`)
      const field = r.path.split(/[.[]/)[0]
      const outputs = outputsOf(from)
      const fields = Object.keys(outputs)
      // Sim's rule: a block that declares no outputs (a Webhook Trigger) has an open shape, so any field may be read.
      if (fields.length && (!field || !fields.includes(field))) throw bad(`"${b.name}" reads ${r.text}, but "${from.name}" has no output "${field}". Its outputs: ${fields.join(', ') || 'none'}.`)
      // A field inside a group of fields (an Agent's answer, any depth): each name down the path must be one the group declares.
      const inside = fields.length ? undeclaredPath(outputs, r.path) : null
      if (inside) throw bad(`"${b.name}" reads ${r.text}, but "${from.name}" has no output "${inside.at}". The fields there: ${inside.known.join(', ')}.`)
    }
  }
}

/**
 * Checked, then saved; each trigger's hooks run before (its own check) and after (its table follows its
 * block: the schedule row, the webhook's URL).
 */
const beforeSave: Array<(d: WorkflowState) => void> = []
const afterSave: Array<(item: Item, d: WorkflowState) => void> = []
export const onWorkflowSaved = (check: (d: WorkflowState) => void, fn: (item: Item, d: WorkflowState) => void) => {
  beforeSave.push(check)
  afterSave.push(fn)
}
export function saveWorkflow(item: Item, d: WorkflowState) {
  checkWorkflow(d)
  // What only the item's space can say: the workflows a block or tool runs, the skills an agent uses.
  const workflow = (id: string, where: string) => {
    if (!id || id.startsWith('<')) return
    if (id === item.id) throw bad(`${where} runs this same workflow; pick another one.`)
    const w = getItem(id)
    if (!w || w.type !== 'workflow' || w.space_id !== item.space_id) throw bad(`${where} runs "${id}", which is not a workflow of this space.`)
  }
  for (const b of Object.values(d.blocks)) {
    const v = Object.fromEntries(Object.values(b.subBlocks).map((s) => [s.id, s.value]))
    if (b.type === 'workflow_input') workflow(String(v.workflowId ?? ''), `Workflow block "${b.name}"`)
    if (b.type === 'agent') {
      for (const a of artifactsOf(v.artifacts))
        if (a.action === 'update') {
          const it = getItem(a.itemId)
          if (!it || it.space_id !== item.space_id) throw bad(`Agent "${b.name}" updates item "${a.itemId}", which is not in this space. Remove it from its Artifacts or pick another.`)
          if (it.type === 'workflow') throw bad(`Agent "${b.name}" updates "${it.title}", a workflow: an Agent's artifacts are items people read (reports, sheets, databases…).`)
        }
      for (const sk of skillsOf(v.skills)) if (!skillById(item.space_id, sk.skillId)) throw bad(`Agent "${b.name}" uses skill "${sk.name ?? sk.skillId}", which this space does not have. list_skills shows them.`)
    }
    const fb = Array.isArray(v.fallbackModels) ? v.fallbackModels : []
    for (const m of fb) if (!FALLBACK_MODELS.some((f) => f.id === (typeof m === 'string' ? m : (m as { model?: string })?.model))) throw bad(`"${b.name}" falls back to "${JSON.stringify(m)}"; the fallback models are: ${FALLBACK_MODELS.map((f) => f.id).join(', ')}.`)
  }
  // The computer's files: files kept in Data (a person's, from any of their spaces).
  const files = d.computer?.files ?? []
  if (files.length > MAX_COMPUTER_FILES) throw bad(`A workflow's computer takes at most ${MAX_COMPUTER_FILES} files.`)
  for (const f of files) if (!dataFile(f.id)) throw bad(`The computer's file "${f.name}" is not in Data any more: add it again.`)
  for (const check of beforeSave) check(d)
  setItemData(item.id, { ...(d.description ? { description: d.description.slice(0, 500) } : {}), blocks: d.blocks, edges: d.edges, variables: d.variables ?? {}, ...(d.runsAs ? { runsAs: d.runsAs } : {}), ...(d.computer ? { computer: d.computer } : {}) })
  for (const fn of afterSave) fn(item, d)
}

export function findBlock(d: WorkflowState, ref: string): BlockState {
  const b = d.blocks[ref] ?? Object.values(d.blocks).find((x) => refName(x.name) === refName(ref))
  if (!b) throw bad(`No block "${ref}" in this workflow. Its blocks: ${Object.values(d.blocks).map((x) => `${x.id} (${x.name})`).join(', ') || 'none'}.`)
  return b
}

const freeName = (d: WorkflowState, base: string) => {
  const taken = new Set(Object.values(d.blocks).map((b) => refName(b.name)))
  if (!taken.has(refName(base))) return base
  let n = 1
  while (taken.has(refName(`${base} ${n}`))) n++
  return `${base} ${n}`
}

/**
 * New blocks: a type, and optionally its name, place and field values ({ fieldId: value }); the rest
 * start as Sim starts them. Sim names a new block by its type ("Agent 1").
 */
export function addBlocks(d: WorkflowState, raws: Array<Record<string, unknown>>): WorkflowState {
  const next = { ...d, blocks: { ...d.blocks } }
  for (const raw of raws) {
    const type = String(raw.type ?? '')
    const config = getBlock(type)
    if (!config) throw bad(`There is no block type "${type}". The types: ${BLOCK_TYPES.join(', ')}.`)
    const id = typeof raw.id === 'string' && raw.id ? raw.id : `${type.replace(/_/g, '-')}-${nanoid(6).toLowerCase()}`
    if (next.blocks[id]) throw bad(`Two blocks have the id "${id}".`)
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 60) : freeName(next, config.canvasPresentation?.defaultTitle ?? config.name)
    const pos = rec(raw.position)
    const block = newBlock(type, id, name, { x: Number(pos.x ?? raw.x ?? 0) || 0, y: Number(pos.y ?? raw.y ?? 0) || 0 })
    next.blocks[id] = setValues(block, rec(raw.values))
    if (raw.errorEnabled === true) next.blocks[id].errorEnabled = true
  }
  return next
}

/** Field values set on a block, by field id; an id the block's type does not have is refused, naming the ones it has. */
function setValues(block: BlockState, values: Record<string, unknown>): BlockState {
  const config = getBlock(block.type)!
  const known = new Map(config.subBlocks.map((s) => [s.id, s]))
  const subBlocks = { ...block.subBlocks }
  for (const [id, value] of Object.entries(values)) {
    const sub = known.get(id)
    if (!sub) throw bad(`Block "${block.name}" (${config.name}) has no field "${id}". Its fields: ${[...known.keys()].join(', ')}.`)
    if (!isJsonField(sub)) {
      subBlocks[id] = { id, type: sub.type, value }
      continue
    }
    // A JSON field is stored as JSON: its text is read as JSON (a <tag> may stand where a value goes), and text that is not JSON is refused.
    const json = jsonFieldValue(value)
    if ('error' in json) throw bad(`"${sub.title ?? id}" of "${block.name}" is not JSON (${json.error}). Write it as JSON; a value from an earlier block goes where a value goes, as <block.field> or "<block.field>".`)
    subBlocks[id] = { id, type: sub.type, value: json.value }
  }
  return { ...block, subBlocks }
}

/** A block saved when its JSON fields were stored as their text: each is its JSON now (text that is not JSON stays as it was). */
function jsonFieldsAsJson(b: BlockState): BlockState {
  const fields = jsonFieldsOf(b.type)
  if (!Object.values(b.subBlocks).some((s) => fields.has(s.id) && typeof s.value === 'string')) return b
  return {
    ...b,
    subBlocks: Object.fromEntries(Object.entries(b.subBlocks).map(([key, s]) => {
      if (!fields.has(s.id) || typeof s.value !== 'string') return [key, s]
      const json = jsonFieldValue(s.value)
      return [key, 'error' in json ? s : { ...s, value: json.value }]
    })),
  }
}

/** One block changed: its name, enabled, place, error output, and the field values given. */
export function changeBlock(d: WorkflowState, ref: string, fields: Record<string, unknown>): WorkflowState {
  const old = findBlock(d, ref)
  let next: BlockState = { ...old }
  if (typeof fields.name === 'string' && fields.name.trim()) next.name = fields.name.trim().slice(0, 60)
  if (typeof fields.enabled === 'boolean') next.enabled = fields.enabled
  if (typeof fields.errorEnabled === 'boolean') next.errorEnabled = fields.errorEnabled || undefined
  const pos = rec(fields.position)
  if (pos.x !== undefined && pos.y !== undefined) next.position = { x: Math.round(Number(pos.x)), y: Math.round(Number(pos.y)) }
  next = setValues(next, rec(fields.values))
  // Edges that left by a handle the block no longer has go with it (a removed branch or route, the error output off).
  const handles = handlesOf(next)
  return { ...d, blocks: { ...d.blocks, [old.id]: next }, edges: d.edges.filter((e) => e.source !== old.id || handles.includes(e.sourceHandle)) }
}

export function removeBlocks(d: WorkflowState, refs: string[]): WorkflowState {
  const gone = new Set(refs.map((r) => findBlock(d, r).id))
  return { ...d, blocks: Object.fromEntries(Object.entries(d.blocks).filter(([id]) => !gone.has(id))), edges: d.edges.filter((e) => !gone.has(e.source) && !gone.has(e.target)) }
}

export function addEdges(d: WorkflowState, raws: Array<Record<string, unknown>>): WorkflowState {
  const edges = raws.map((raw): EdgeState => {
    const source = findBlock(d, String(raw.source ?? '')).id
    const target = findBlock(d, String(raw.target ?? '')).id
    return { id: typeof raw.id === 'string' && raw.id ? raw.id : `e_${nanoid(8)}`, source, target, sourceHandle: typeof raw.sourceHandle === 'string' && raw.sourceHandle ? raw.sourceHandle : 'source', targetHandle: 'target' }
  })
  return { ...d, edges: [...d.edges, ...edges] }
}

export function removeEdges(d: WorkflowState, ids: string[]): WorkflowState {
  for (const id of ids) if (!d.edges.some((e) => e.id === id)) throw bad(`No edge ${id} in this workflow. read_workflow lists the edges with their ids.`)
  return { ...d, edges: d.edges.filter((e) => !ids.includes(e.id)) }
}

/** What people do on the canvas and in the side panel, applied to the workflow as it is now. */
export type Op =
  | { op: 'move'; id: string; x: number; y: number }
  | { op: 'add_block'; block: Record<string, unknown> }
  | { op: 'change_block'; id: string; fields: Record<string, unknown> }
  | { op: 'delete_block'; id: string }
  | { op: 'add_edge'; edge: Record<string, unknown> }
  | { op: 'delete_edge'; id: string }
  | { op: 'set_variables'; variables: WorkflowVariable[] }
  | { op: 'set_computer'; computer: WorkflowComputer }

export function applyOps(d: WorkflowState, ops: Op[]): WorkflowState {
  let next = d
  for (const o of ops) {
    if (o.op === 'move') next = changeBlock(next, o.id, { position: { x: o.x, y: o.y } })
    else if (o.op === 'add_block') next = addBlocks(next, [o.block])
    else if (o.op === 'change_block') next = changeBlock(next, o.id, o.fields)
    else if (o.op === 'delete_block') next = removeBlocks(next, [o.id])
    else if (o.op === 'add_edge') next = addEdges(next, [o.edge])
    else if (o.op === 'set_variables') next = { ...next, variables: Object.fromEntries(o.variables.map((v) => [v.id, v])) }
    else if (o.op === 'set_computer') next = { ...next, computer: computerOf(o.computer) }
    else next = removeEdges(next, [o.id])
  }
  return next
}

// ---- Sim's edit_workflow and set_global_workflow_variables (apps/sim/lib/workflows/editing), for agents ----

export type EditOperation = { operation_type: 'add' | 'edit' | 'delete'; block_id: string; params?: Record<string, unknown> }
export type VariableOperation = { operation: 'add' | 'edit' | 'delete'; name: string; type?: VariableType; value?: unknown }

/**
 * Sim's normalizeConditionRouterIds: an agent writes the branches, the ids are made from the block's id
 * (conditions: <id>-if, <id>-else-if-0…, <id>-else; routes: <id>-route1…).
 */
function canonicalBranches(blockId: string, key: string, value: unknown): unknown {
  if (key !== 'conditions' && key !== 'routes') return value
  const list = branchesOf(value)
  if (!list.length) return value
  let elseIf = 0
  const out = list.map((item, i) => ({
    ...item,
    id: key === 'routes' ? `${blockId}-route${i + 1}` : i === 0 ? `${blockId}-if` : i === list.length - 1 ? `${blockId}-else` : `${blockId}-else-if-${elseIf++}`,
  }))
  return out
}

/** A value an agent gives a field: a Condition's or Router's branches get their ids; every JSON field is stored as JSON (setValues). */
const inputValue = (blockId: string, key: string, value: unknown) => canonicalBranches(blockId, key, value)

/**
 * The handle an agent names, as an edge stores it (Sim's validateConditionHandle / validateRouterHandle):
 * "success" is "source"; a condition's "if", "else-if-0"… and "else"; a router's "route-0"… (from 0);
 * or the stored form itself (condition-<branch id>, router-<route id>, source, error).
 */
function normalizeHandle(block: BlockState, raw: string): string {
  const handle = raw === 'success' ? 'source' : raw
  const handles = handlesOf(block)
  if (handles.includes(handle)) return handle
  const values = Object.fromEntries(Object.values(block.subBlocks).map((s) => [s.id, s.value]))
  if (block.type === 'condition') {
    let elseIf = 0
    const alias = new Map<string, string>()
    for (const c of branchesOf(values.conditions)) {
      const t = c.title?.toLowerCase()
      if (t === 'if') alias.set('if', `condition-${c.id}`)
      else if (t === 'else if') alias.set(`else-if-${elseIf++}`, `condition-${c.id}`)
      else if (t === 'else') alias.set('else', `condition-${c.id}`)
    }
    if (alias.has(handle)) return alias.get(handle)!
    throw bad(`Invalid condition handle "${raw}" on "${block.name}". Valid handles: ${[...alias.keys(), ...(block.errorEnabled ? ['error'] : [])].join(', ')}`)
  }
  if (block.type === 'router_v2') {
    const routes = branchesOf(values.routes)
    const i = /^route-(\d+)$/.exec(handle)
    if (i && routes[Number(i[1])]) return `router-${routes[Number(i[1])].id}`
    throw bad(`Invalid router handle "${raw}" on "${block.name}". Valid handles: ${[...routes.map((_, n) => `route-${n}`), ...(block.errorEnabled ? ['error'] : [])].join(', ')}`)
  }
  throw bad(`Invalid source handle "${raw}" for ${getBlock(block.type)?.name ?? block.type} block "${block.name}". Valid handles: ${handles.join(', ')}`)
}

/** Sim's addConnectionsAsEdges: { handle: target id | { block, handle } | [those] }. */
function connectionsToEdges(d: WorkflowState, blockId: string, connections: Record<string, unknown>): EdgeState[] {
  const out: EdgeState[] = []
  const from = d.blocks[blockId]
  for (const [rawHandle, targets] of Object.entries(connections)) {
    if (targets === null || targets === undefined) continue
    const sourceHandle = normalizeHandle(from, rawHandle)
    const list = Array.isArray(targets) ? targets : [targets]
    for (const t of list) {
      const target = typeof t === 'string' ? t : rec(t).block
      if (typeof target !== 'string') throw bad(`connections["${rawHandle}"]: expected a target block id, {block, handle?}, or an array of those`)
      out.push({ id: `e_${nanoid(8)}`, source: blockId, target: findBlock(d, target).id, sourceHandle, targetHandle: 'target' })
    }
  }
  return out
}

/** Places blocks added without a position: left to right by how many blocks come before them. */
function placeNew(d: WorkflowState, placed: Set<string>): WorkflowState {
  if (!placed.size) return d
  const depth = new Map<string, number>()
  const depthOf = (id: string, seen = new Set<string>()): number => {
    if (depth.has(id)) return depth.get(id)!
    if (seen.has(id)) return 0
    seen.add(id)
    const into = d.edges.filter((e) => e.target === id).map((e) => depthOf(e.source, seen) + 1)
    const n = into.length ? Math.max(...into) : 0
    depth.set(id, n)
    return n
  }
  const rows = new Map<number, number>()
  const blocks = { ...d.blocks }
  for (const id of Object.keys(blocks)) {
    const n = depthOf(id)
    const row = rows.get(n) ?? 0
    rows.set(n, row + 1)
    if (placed.has(id)) blocks[id] = { ...blocks[id], position: { x: n * 360, y: row * 200 } }
  }
  return { ...d, blocks }
}

/**
 * Sim's edit_workflow operations, applied in Sim's order: deletes, then adds, then edits, then every
 * connection (so a connection may name a block added in the same call). add: { type, name, inputs,
 * connections, enabled, errorEnabled, position }; edit: { name, inputs (merged), connections (replace
 * the block's outgoing edges), removeEdges: [{ targetBlockId, sourceHandle }], enabled, errorEnabled };
 * delete: the block and its edges.
 */
export function editWorkflow(d: WorkflowState, operations: EditOperation[]): WorkflowState {
  let next = d
  const deferred: Array<{ id: string; connections: Record<string, unknown> }> = []
  const placed = new Set<string>()
  const order = [...operations.filter((o) => o.operation_type === 'delete'), ...operations.filter((o) => o.operation_type === 'add'), ...operations.filter((o) => o.operation_type === 'edit')]
  for (const op of order) {
    const p = rec(op.params)
    const inputs = rec(p.inputs)
    if (op.operation_type === 'delete') next = removeBlocks(next, [op.block_id])
    else if (op.operation_type === 'add') {
      const id = op.block_id
      if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(id)) throw bad(`Block id "${id}": lowercase letters, digits and -, up to 80.`)
      next = addBlocks(next, [{ id, type: p.type, name: p.name, values: Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, inputValue(id, k, v)])), errorEnabled: p.errorEnabled, ...(p.position ? { position: p.position } : {}) }])
      if (p.enabled === false) next = changeBlock(next, id, { enabled: false })
      if (!p.position) placed.add(id)
      if (p.connections) deferred.push({ id, connections: rec(p.connections) })
    } else if (op.operation_type === 'edit') {
      const b = findBlock(next, op.block_id)
      next = changeBlock(next, b.id, { name: p.name, enabled: p.enabled, errorEnabled: p.errorEnabled, position: p.position, values: Object.fromEntries(Object.entries(inputs).map(([k, v]) => [k, inputValue(b.id, k, v)])) })
      if (p.connections) {
        next = { ...next, edges: next.edges.filter((e) => e.source !== b.id) }
        deferred.push({ id: b.id, connections: rec(p.connections) })
      }
      for (const r of Array.isArray(p.removeEdges) ? p.removeEdges : []) {
        const x = rec(r)
        const target = findBlock(next, String(x.targetBlockId ?? '')).id
        const handle = normalizeHandle(next.blocks[b.id], String(x.sourceHandle ?? 'source'))
        next = { ...next, edges: next.edges.filter((e) => !(e.source === b.id && e.target === target && e.sourceHandle === handle)) }
      }
    } else throw bad(`operation_type is add, edit or delete; got "${String(op.operation_type)}".`)
  }
  for (const c of deferred) {
    const added = connectionsToEdges(next, c.id, c.connections).filter((e) => !next.edges.some((x) => x.source === e.source && x.target === e.target && x.sourceHandle === e.sourceHandle))
    next = { ...next, edges: [...next.edges, ...added] }
  }
  return placeNew(next, placed)
}

/** Sim's set_global_workflow_variables: add, edit (type and value) or delete a workflow variable by name. */
export function editVariables(d: WorkflowState, operations: VariableOperation[]): WorkflowState {
  const variables = { ...(d.variables ?? {}) }
  const byName = (name: string) => Object.values(variables).find((v) => refName(v.name) === refName(name))
  for (const op of operations) {
    const name = String(op.name ?? '').trim()
    if (!name) throw bad('A variable operation needs a name.')
    const found = byName(name)
    if (op.operation === 'delete') {
      if (!found) throw bad(`No variable "${name}". The variables: ${Object.values(variables).map((v) => v.name).join(', ') || 'none'}.`)
      delete variables[found.id]
    } else if (op.operation === 'add') {
      if (found) throw bad(`There is a variable "${found.name}" already; edit it.`)
      const id = `var-${nanoid(8).toLowerCase()}`
      variables[id] = { id, name, type: op.type ?? 'plain', value: op.value ?? '' }
    } else if (op.operation === 'edit') {
      if (!found) throw bad(`No variable "${name}" to edit; add it.`)
      variables[found.id] = { ...found, type: op.type ?? found.type, ...(op.value !== undefined ? { value: op.value } : {}) }
    } else throw bad(`A variable operation is add, edit or delete; got "${String(op.operation)}".`)
  }
  return { ...d, variables }
}
