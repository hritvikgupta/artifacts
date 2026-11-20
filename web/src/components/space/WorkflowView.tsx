import { type ComponentType, createContext, Fragment, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import dagre from '@dagrejs/dagre'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Background, BackgroundVariant, type Connection, ConnectionLineType, Controls, type Edge, type EdgeProps, type Node, type NodeProps, ReactFlow, ReactFlowProvider, useNodesState, useReactFlow } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { ChevronDown, CircleCheck, CircleX, Copy, Database, LoaderCircle, Pause, Play, Plus, Server, Square, Trash2, Upload, X } from 'lucide-react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { BLOCK_DIMENSIONS, NoteBlockView, normalizeCursorSourceHandleId, SubBlockRowView, type WorkflowEdge as SimEdge, WorkflowBlockView, WorkflowEdgeView } from '@sim/workflow-renderer'
import {
  ARTIFACT_KINDS,
  artifactsOf,
  type ArtifactEntry,
  BLOCKS,
  branchesOf,
  type Branch,
  fieldsOf,
  getBlock,
  type InputField,
  isRequired,
  jsonFieldValue,
  metricsOf,
  optionsOf,
  type SubBlockConfig,
  FALLBACK_MODELS,
  type FileRef,
  type SkillChoice,
  skillsOf,
  assignmentsOf,
  VARIABLE_TYPES,
  type VariableType,
  valuesOf,
  visibleSubBlocks,
  type WorkflowVariable,
  appHasEvent,
  refName,
  COMPUTER_DEFAULT,
  COMPUTER_SIZES,
  type ComputerFile,
  type ComputerSize,
  type WorkflowComputer,
} from '@shared/workflow-blocks/index.ts'
import { Button } from '@/components/ui/button'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { Switch } from '@/components/ui/switch'
import { api, atLeast, type DataFile, type Item, type Role, type WorkflowBlockRun, type WorkflowBlockView as Block, type WorkflowRun, type WorkflowView as WorkflowData } from '@/lib/api'
import { addToData, fileSize } from '@/lib/data'
import { cn } from '@/lib/utils'
import { BLOCK_ICONS, BlockGlyph } from './workflow/icons'
import { codeToRules, defaultOp, fieldName, OPS, opsFor, type Rule, type Rules, rulesToCode, sameValue, TAG } from './workflow/rules'
import { FIELD_KINDS, type FieldKind, newField, readResponseFormat, type ResponseShape, responseFieldNames, restInWords, type SchemaField, withKind, writeResponseFormat } from './workflow/schema-fields'
import { inWords, ValuePick, type ValueScope, ValueScopeContext, ValueText, valueScope } from './workflow/values'
import { SpaceItems, ValueBox } from './workflow/value-view'
import { APPS } from '@/lib/roles/apps'
import { ConnectDialog } from '@/components/toolkit/Integrations'
import { CONNECT, TOOLKIT_NAMES } from '@shared/toolkits'
import { INTEGRATION_BY_ID, INTEGRATION_GROUPS, INTEGRATIONS, type IntegrationEntry } from '@shared/integrations'
import { ItemBar } from '@/components/space/ItemBar'

type Op =
  | { op: 'move'; id: string; x: number; y: number }
  | { op: 'add_block'; block: Record<string, unknown> }
  | { op: 'change_block'; id: string; fields: Record<string, unknown> }
  | { op: 'delete_block'; id: string }
  | { op: 'add_edge'; edge: Record<string, unknown> }
  | { op: 'delete_edge'; id: string }
  | { op: 'set_variables'; variables: WorkflowVariable[] }
  | { op: 'set_computer'; computer: WorkflowComputer }

/**
 * What edits change, on the workflow as the page holds it (the server's applyOps, for the edits that set
 * values: a block's name, switches, position and field values; the variables; the VM). Blocks and edges added
 * or removed show when the server answers.
 */
function applyLocally(d: WorkflowData, ops: Op[]): WorkflowData {
  let blocks = d.blocks
  let variables = d.variables
  let computer = d.computer
  for (const o of ops) {
    if (o.op === 'set_variables') variables = Object.fromEntries(o.variables.map((v) => [v.id, v]))
    else if (o.op === 'set_computer') computer = o.computer
    else if (o.op === 'move' || o.op === 'change_block') {
      const b = blocks[o.id]
      if (!b) continue
      const f: Record<string, unknown> = o.op === 'move' ? { position: { x: o.x, y: o.y } } : o.fields
      const values = f.values && typeof f.values === 'object' ? (f.values as Record<string, unknown>) : {}
      blocks = {
        ...blocks,
        [o.id]: {
          ...b,
          ...(typeof f.name === 'string' && f.name.trim() ? { name: f.name.trim().slice(0, 60) } : {}),
          ...(typeof f.enabled === 'boolean' ? { enabled: f.enabled } : {}),
          ...(typeof f.errorEnabled === 'boolean' ? { errorEnabled: f.errorEnabled || undefined } : {}),
          ...(f.position ? { position: f.position as Block['position'] } : {}),
          subBlocks: { ...b.subBlocks, ...Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { ...(b.subBlocks[k] ?? { id: k, type: 'short-input' }), value: v }])) } as Block['subBlocks'],
        },
      }
    }
  }
  return { ...d, blocks, variables, computer }
}

const CARD_W = BLOCK_DIMENSIONS.FIXED_WIDTH
const iconOf = (type: string) => BLOCK_ICONS[getBlock(type)?.icon ?? ''] ?? BLOCK_ICONS.AgentIcon
/** A Tool kit app's or integration's name and its logo (web/public/apps/<id>.svg), for the App block. */
const appName = (id: unknown) => (typeof id === 'string' && (APPS[id]?.name || TOOLKIT_NAMES[id] || INTEGRATION_BY_ID[id]?.name)) || (typeof id === 'string' ? id : '')
const appLogos = new Map<string, ComponentType<{ className?: string }>>()
function appLogo(id: string) {
  if (!appLogos.has(id)) appLogos.set(id, ({ className }) => <img src={`/apps/${id}.svg`} alt="" className={cn(className, 'rounded-sm bg-white p-px')} />)
  return appLogos.get(id)!
}
const text = (v: unknown) => (v === undefined || v === null ? '' : typeof v === 'string' ? v : JSON.stringify(v))
const HAS_TAG = new RegExp(TAG)

/** A Condition's test in words, as its card row shows it: "Add lead › score is at least 4". */
function conditionInWords(code: string, scope: ValueScope): string {
  const rules = codeToRules(code)
  if (!rules) return inWords(code, scope)
  const word = (s: string) => (HAS_TAG.test(s) ? inWords(s, scope) : s.trim() === '' ? '""' : s)
  return rules.rules
    .filter((r) => r.left)
    .map((r) => {
      const op = OPS.find((o) => o.id === r.op)!
      return `${inWords(r.left, scope)} ${op.label}${op.right ? ` ${word(r.right)}` : ''}`
    })
    .join(rules.join === 'and' ? ' and ' : ' or ')
}

/** A field's value as a card's row shows it (Sim's preview rows: the title, then the value in a few words), values from earlier blocks in words. */
function display(sub: SubBlockConfig, v: unknown, values: Record<string, unknown>, scope: ValueScope, workflowTitles: Record<string, string>): string | null {
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return null
  switch (sub.type) {
    case 'artifact-input':
      return artifactsOf(v).map((a) => (a.action === 'create' ? `New ${ARTIFACT_KINDS.find((k) => k.type === a.kind)?.label.toLowerCase() ?? a.kind}` : 'Update an item')).join(', ') || null
    case 'dropdown':
    case 'combobox':
      if (sub.id === 'app' && typeof v === 'string' && (CONNECT[v] || INTEGRATION_BY_ID[v])) return appName(v)
      return optionsOf(sub, values).find((o) => o.id === v)?.label ?? text(v)
    case 'app-event':
      // Composio's event slug in words: GMAIL_NEW_GMAIL_MESSAGE is "New gmail message".
      return typeof v === 'string' && v ? v.split('_').slice(1).join(' ').toLowerCase().replace(/^./, (c) => c.toUpperCase()) : null
    case 'app-event-config':
      return null
    case 'app-picks':
      return Object.values(picksIn(values)).map((p) => p.items.map((x) => x.label).join(', ')).join(' · ') || null
    case 'switch':
      return v ? 'On' : null
    case 'input-format':
    case 'response-format':
      return fieldsOf(v).map((f) => f.name).filter(Boolean).join(', ') || null
    case 'variables-input':
      return assignmentsOf(v).map((a) => a.variableName).filter(Boolean).join(', ') || null
    case 'eval-input':
      return metricsOf(v).map((m) => m.name).join(', ') || null
    case 'skill-input':
      return skillsOf(v).map((x) => x.name ?? x.skillId).join(', ') || null
    case 'file-upload':
      return Array.isArray(v) ? (v as FileRef[]).map((f) => f.name).join(', ') || null : inWords(text(v), scope)
    case 'workflow-selector':
      return workflowTitles[text(v)] ?? 'A workflow not in this space'
    case 'model-fallback-list':
      return Array.isArray(v) ? (v as string[]).join(', ') || null : null
    case 'input-mapping':
      return v && typeof v === 'object' ? Object.keys(v).join(', ') || null : null
    case 'schedule-info':
    case 'condition-input':
    case 'router-input':
      return null
    case 'code': {
      // An Agent's Response Format: its fields' names; other JSON: its keys' names.
      if (sub.id === 'responseFormat') return responseFieldNames(readResponseFormat(v)).join(', ') || 'JSON Schema'
      const obj = jsonObject(v)
      return obj ? Object.keys(obj).join(', ') || null : inWords(text(v), scope)
    }
    default:
      return inWords(text(v), scope)
  }
}

/** A stored JSON object (as text or as itself), or null. */
function jsonObject(v: unknown): Record<string, unknown> | null {
  let o = v
  if (typeof v === 'string') {
    try {
      o = JSON.parse(v)
    } catch {
      return null
    }
  }
  return o && typeof o === 'object' && !Array.isArray(o) ? (o as Record<string, unknown>) : null
}

/** Left to right, by dagre, for blocks still at the origin (made without a place). */
function layout(blocks: Block[], edges: WorkflowData['edges']) {
  const unplaced = blocks.filter((b) => !b.position || (b.position.x === 0 && b.position.y === 0))
  if (unplaced.length <= 1) return new Map(blocks.map((b) => [b.id, b.position ?? { x: 0, y: 0 }]))
  const g = new dagre.graphlib.Graph().setGraph({ rankdir: 'LR', nodesep: 60, ranksep: 110 }).setDefaultEdgeLabel(() => ({}))
  for (const b of blocks) g.setNode(b.id, { width: CARD_W, height: 140 })
  for (const e of edges) g.setEdge(e.source, e.target)
  dagre.layout(g)
  return new Map(blocks.map((b) => [b.id, unplaced.includes(b) ? { x: g.node(b.id).x - CARD_W / 2, y: g.node(b.id).y - 70 } : b.position]))
}

type Ctx = { runBlocks: Record<string, WorkflowBlockRun>; running: boolean; selected: string | null; select: (id: string) => void; canEdit: boolean; edges: WorkflowData['edges']; send: (ops: Op[]) => void; webhooks: Record<string, string>; scope: ValueScope; workflowTitles: Record<string, string> }
const WorkflowContext = createContext<Ctx>({ runBlocks: {}, running: false, selected: null, select: () => {}, canEdit: false, edges: [], send: () => {}, webhooks: {}, scope: valueScope({ blocks: {}, edges: [], variables: {} }, null, false), workflowTitles: {} })
const never = () => false

/** One block, drawn by Sim's own card (vendor/sim): its name, its type tag in Sim's colour, its rows and handles. */
const BlockNode = memo(function BlockNode({ id, data }: NodeProps<Node<{ block: Block }>>) {
  const { block } = data
  const { runBlocks, selected, select, canEdit, edges, send, webhooks, scope, workflowTitles } = useContext(WorkflowContext)
  const config = getBlock(block.type)
  const state = runBlocks[id]
  const values = valuesOf(block)
  if (block.type === 'note')
    return <NoteBlockView name={block.name} content={text(values.content)} isEnabled={block.enabled !== false} isFocused={selected === id} hasRing={selected === id} ringStyles="ring-[1.5px] ring-[var(--text-secondary)]" onSelect={() => select(id)} canEdit={false} renderContentEditor={(p) => <pre className="whitespace-pre-wrap text-sm">{p.value}</pre>} />
  const rows = config ? visibleSubBlocks(config, values, false).filter((s) => !s.hideFromPreview).flatMap((s) => {
    // An App block's picks: a row each (Spreadsheet: Q3 deals).
    if (s.type === 'app-picks') return Object.entries(picksIn(values)).map(([f, p]) => <SubBlockRowView key={`pick-${f}`} title={p.title} displayValue={p.items.map((x) => x.label).join(', ')} />)
    // Sim's card: the Webhook URL row shows the block's URL; a secret shows as •••.
    const shown = s.useWebhookUrl ? (webhooks[id] ?? null) : s.password && display(s, values[s.id], values, scope, workflowTitles) ? '•••' : display(s, values[s.id], values, scope, workflowTitles)
    return shown ? [<SubBlockRowView key={s.id} title={s.title ?? s.id} displayValue={shown} />] : []
  }) : []
  const branches = block.type === 'condition' ? branchesOf(values.conditions).map((b) => ({ id: b.id, title: b.title, value: conditionInWords(b.value, scope) })) : []
  const routes = block.type === 'router_v2' ? branchesOf(values.routes).map((b) => ({ id: b.id, value: inWords(b.value || b.title, scope) })) : []
  const isTrigger = config?.category === 'triggers'
  const hasErrorEdge = edges.some((e) => e.source === id && e.sourceHandle === 'error')
  return (
    <>
    <WorkflowBlockView
      id={id}
      type={block.type}
      name={block.name}
      isEnabled={block.enabled !== false}
      isLocked={false}
      hasRing={selected === id || state?.status === 'failed' || state?.status === 'waiting'}
      ringStyles={selected === id ? 'ring-[1.5px] ring-[var(--text-secondary)]' : state?.status === 'failed' ? 'ring-[1.5px] ring-[var(--text-error)]' : state?.status === 'waiting' ? 'ring-[1.5px] ring-[var(--warning)] animate-ring-pulse' : ''}
      runPathStatus={state?.status === 'done' ? 'success' : state?.status === 'failed' ? 'error' : undefined}
      isRunning={state?.status === 'running'}
      isExecutionHighlighted={state?.status === 'running'}
      Icon={block.type === 'app' && typeof values.app === 'string' && values.app ? appLogo(values.app) : iconOf(block.type)}
      iconBgColor={config?.bgColor ?? 'var(--brand)'}
      typeLabel={config?.canvasPresentation?.typeLabel ?? config?.name}
      horizontalHandles
      shouldShowDefaultHandles={!isTrigger}
      hasContentBelowHeader={rows.length > 0 || branches.length > 0 || routes.length > 0 || !isTrigger}
      conditionRows={branches}
      routerRows={routes}
      routerContextValue={inWords(text(values.context), scope)}
      wouldCreateConnectionCycle={never}
      cursorConnectionsEnabled={canEdit}
      onSelect={() => select(id)}
      rows={rows}
      hasErrorConnection={hasErrorEdge}
      errorOutputEnabled={!!block.errorEnabled || hasErrorEdge}
      onToggleErrorOutput={!isTrigger && canEdit ? (on) => send([{ op: 'change_block', id, fields: { errorEnabled: on } }]) : undefined}
    />
    </>
  )
})

/** An edge, drawn by Sim's own edge: green or red after a run, by how its block ended. */
function BlockEdge(props: EdgeProps<SimEdge>) {
  const { runBlocks, running, selected } = useContext(WorkflowContext)
  const from = runBlocks[props.source]
  const to = runBlocks[props.target]
  const taken = !!from && !!to && to.status !== 'skipped'
  return <WorkflowEdgeView {...props} diffStatus={null} runStatus={taken ? (props.sourceHandleId === 'error' ? 'error' : 'success') : undefined} isPreviewRun={false} isWorkflowRunning={running} isTargetActive={to?.status === 'running'} isConnectedToSelection={selected === props.source || selected === props.target} />
}
const nodeTypes = { workflowBlock: BlockNode }
const edgeTypes = { workflowEdge: BlockEdge }

const ago = (t: number) => {
  const s = Math.max(1, Math.round((Date.now() - t) / 1000))
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`
}
const took = (a?: number, b?: number | null) => (a && b ? `${((b - a) / 1000).toFixed(1)}s` : '')
function Status({ status }: { status: string }) {
  if (status === 'running') return <LoaderCircle className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
  if (status === 'waiting' || status === 'paused') return <Pause className="size-3.5 shrink-0 text-amber-600" />
  if (status === 'done') return <CircleCheck className="size-3.5 shrink-0 text-emerald-600" />
  if (status === 'failed') return <CircleX className="size-3.5 shrink-0 text-red-600" />
  return <span className="size-3.5 shrink-0 rounded-full border border-dashed border-muted-foreground/50" />
}

// ---- the side panel's fields: one per Sim sub-block type ----

/** An option of a panel dropdown: its value, its words, an optional picture before them (an app's logo), and the heading it is listed under, if any. */
type PickOption = { id: string; label: string; icon?: React.ReactNode; group?: string }
/** Base UI keeps no item whose value is "", so an empty choice ("no event") travels under this name. */
const EMPTY = '\u0000empty'
/**
 * A panel dropdown, on the app's own Select (components/ui/select): the chosen option's words (or the
 * placeholder), cut to the field's width, and a list as wide as the field.
 */
function Pick({ value, options, onChange, placeholder = 'Select…', className }: { value: string; options: PickOption[]; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  const chosen = options.find((o) => o.id === value)
  return (
    <Select value={chosen ? chosen.id || EMPTY : null} onValueChange={(v) => v !== null && onChange(v === EMPTY ? '' : String(v))}>
      <SelectTrigger className={cn('w-full min-w-0 bg-background', className)}>
        <SelectValue className="min-w-0">{() => (chosen ? <span className="flex min-w-0 items-center gap-2">{chosen.icon}<span className="truncate">{chosen.label}</span></span> : <span className="truncate text-muted-foreground">{placeholder}</span>)}</SelectValue>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} className="max-h-72">
        {/* Options with a heading are listed under it, the headings in the order their first option comes. */}
        {[...new Set(options.map((o) => o.group))].map((group) => {
          const items = options.filter((o) => o.group === group).map((o) => (
            <SelectItem key={o.id || EMPTY} value={o.id || EMPTY}>
              {o.icon}
              <span className="truncate">{o.label}</span>
            </SelectItem>
          ))
          return group ? (
            <SelectGroup key={group}>
              <SelectLabel>{group}</SelectLabel>
              {items}
            </SelectGroup>
          ) : (
            <Fragment key="">{items}</Fragment>
          )
        })}
      </SelectContent>
    </Select>
  )
}
const Label = ({ children, required }: { children: React.ReactNode; required?: boolean }) => (
  <div className="mb-1 text-[13px] font-medium text-foreground">
    {children}
    {required && <span className="text-red-500"> *</span>}
  </div>
)

/** When the workflow was last fetched: fields with a value of their own read the saved one again after each fetch. */
const Revision = createContext(0)
/** A workflow variable's name: a tag reads it with spaces left out (<variable.minscore>), so spaces stay; what a tag cannot hold goes. */
const variableName = (name: string) => name.trim().replace(/[^a-zA-Z0-9_ -]/g, '')

/** Text people type, saved when they leave the field (or press Enter in a one-line one). */
function Saved({ value, onSave, multiline, placeholder, mono, rows, type }: { value: string; onSave: (v: string) => void; multiline?: boolean; placeholder?: string; mono?: boolean; rows?: number; type?: string }) {
  const [t, setT] = useState(value)
  const revision = useContext(Revision)
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  // The saved value, again after each fetch of the workflow (so a save the server refused goes back), unless being typed in.
  useEffect(() => {
    if (document.activeElement !== field.current) setT(value)
  }, [value, revision])
  const commit = () => t !== value && onSave(t)
  return multiline ? (
    <Textarea ref={field} value={t} rows={rows} placeholder={placeholder} onChange={(e) => setT(e.target.value)} onBlur={commit} className={cn('min-h-20 text-sm', mono && 'font-mono text-xs')} />
  ) : (
    <Input ref={field} type={type} value={t} placeholder={placeholder} onChange={(e) => setT(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} className={cn('h-8 text-sm', mono && 'font-mono text-xs')} />
  )
}

/** The App block's choices: Tool kit's apps (Composio), then its integrations under their groups, as Tool kit lists them. */
const APP_OPTIONS: PickOption[] = [
  ...Object.keys(CONNECT)
    .sort((a, b) => appName(a).localeCompare(appName(b)))
    .map((id) => ({ id, label: appName(id), group: 'Apps' })),
  ...INTEGRATION_GROUPS.flatMap((group) => INTEGRATIONS.filter((i) => i.group === group).map((i) => ({ id: i.id, label: i.name, group }))),
].map((o) => ({ ...o, icon: <img src={`/apps/${o.id}.svg`} alt="" className="size-4 shrink-0 rounded-sm" /> }))

/** What the server says of the App block's app; an integration's has its name in `integration`, no events and no pickers, and a `note` when it needs no connection. */
type AppOptions = { app: string; toolkit: string | null; integration?: string; note?: string; connected: boolean | null; events: Array<{ slug: string; name: string; description: string; config: { properties?: Record<string, { type?: string; description?: string; title?: string; items?: { type?: string } }>; required?: string[] }; payload: { properties?: Record<string, { type?: string; description?: string }> } }>; tools: Array<{ slug: string; name: string; description: string }>; pickers?: Record<string, { title: string; dependsOn: string[]; searchable: boolean; aliases: string[] }> }

/** The App block's own fields (from Composio): its event, if one, and the event's settings; all the app's tools go to an attached Agent. */
/**
 * Connect an App block's app from the block, as the Tool kit page does: an app of Composio's opens its sign-in and comes
 * back to this workflow; an integration opens the Tool kit's form for its details. It connects the viewer's own account.
 */
function ConnectApp({ app, itemId }: { app: string; itemId: string }) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [entry, setEntry] = useState<IntegrationEntry | null>(null)
  const connect = async () => {
    setBusy(true)
    try {
      if (INTEGRATION_BY_ID[app]) {
        const { integrations } = await api.get<{ integrations: IntegrationEntry[] }>('/integrations')
        setEntry(integrations.find((i) => i.id === app) ?? null)
        setBusy(false)
        return
      }
      const { url } = await api.post<{ url: string }>(`/toolkit/${app}/connect`, { back: window.location.pathname + window.location.search })
      window.location.assign(url)
    } catch (err) {
      toast.error((err as Error).message)
      setBusy(false)
    }
  }
  return (
    <>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void connect()}>{busy ? 'Opening…' : `Connect ${appName(app)}`}</Button>
      {entry && <ConnectDialog integration={entry} onClose={() => { setEntry(null); void queryClient.invalidateQueries({ queryKey: ['workflow-app', itemId, app] }) }} />}
    </>
  )
}

function AppField({ block, sub, values, change, page }: { block: Block; sub: SubBlockConfig; values: Record<string, unknown>; change: (id: string, v: unknown) => void; page: PageData }) {
  const app = typeof values.app === 'string' ? values.app : ''
  const integration = !!INTEGRATION_BY_ID[app]
  const { data, error, isLoading } = useQuery({ queryKey: ['workflow-app', page.itemId, app], queryFn: () => api.get<AppOptions>(`/items/${page.itemId}/workflow/app/${app}`), enabled: !!app, staleTime: 5 * 60_000 })
  if (sub.id === 'app')
    return (
      <div className="space-y-1.5">
        <Pick value={app} placeholder="Pick an app…" onChange={(v) => change('app', v)} options={APP_OPTIONS} />
        {app && isLoading && <p className="text-xs text-muted-foreground">Loading {appName(app)}{integration ? '' : ' from Composio'}…</p>}
        {app && error && <p className="text-xs text-red-600">{(error as Error).message}</p>}
        {app && data && (
          <>
            {data.note ? (
              <p className="text-xs text-muted-foreground">{data.note}</p>
            ) : (
              <p className={cn('text-xs', data.connected ? 'text-emerald-700' : 'text-amber-700')}>{data.connected ? `${appName(app)} is connected.` : `${appName(app)} is not connected for the person this workflow runs as.`}</p>
            )}
            {data.connected === false && <ConnectApp app={app} itemId={page.itemId} />}
            <p className="text-xs text-muted-foreground">Connect this block to an Agent: the Agent gets all {data.tools.length} {appName(app)} tools.</p>
            {integration && <p className="text-xs text-muted-foreground">It has no events: start the run with Start, its schedule or a webhook.</p>}
          </>
        )}
      </div>
    )
  if (sub.type === 'app-picks' && (!app || isLoading || error || !data)) return null
  if (!app) return <p className="text-xs text-muted-foreground">Pick the app first.</p>
  if (isLoading) return <p className="text-xs text-muted-foreground">Loading {appName(app)}{integration ? '' : ' from Composio'}…</p>
  if (error || !data) return <p className="text-xs text-red-600">{(error as Error)?.message ?? 'Could not load the app.'}</p>
  const event = data.events.find((e) => e.slug === values.event)
  if (sub.type === 'app-picks') {
    // The app's own things, picked by name from the person's account: the connected Agents work with them, event or no event, and the event uses them.
    const pickers = Object.entries(data.pickers ?? {})
    if (!pickers.length) return null
    const picks = picksIn(values)
    const setPick = (field: string, items: Choice[]) => {
      const next: Picks = { ...picks, [field]: { title: data.pickers![field].title, items } }
      // A pick that needs this one (a sheet of a spreadsheet) is cleared when this one changes.
      for (const [f, x] of pickers) if (x.dependsOn.includes(field)) delete next[f]
      change('picks', next)
    }
    return (
      <div className="space-y-3">
        {pickers.map(([field, x]) => {
          const deps = x.dependsOn.map((d) => ({ d, items: picks[d]?.items ?? [] }))
          const waiting = deps.find((d) => d.items.length !== 1)
          return (
            <div key={field}>
              <Label>{x.title}</Label>
              {waiting ? (
                <p className="text-xs text-muted-foreground">{waiting.items.length ? `Pick one ${data.pickers![waiting.d].title.toLowerCase()} to pick its ${x.title.toLowerCase()}.` : `Pick a ${data.pickers![waiting.d].title.toLowerCase()} first.`}</p>
              ) : (
                <AccountPick app={app} field={field} settings={Object.fromEntries(deps.map((d) => [d.d, d.items[0].id]))} searchable={x.searchable} value={picks[field]?.items ?? []} onChange={(items) => setPick(field, items)} itemId={page.itemId} />
              )}
            </div>
          )
        })}
        <p className="text-xs text-muted-foreground">The Agents this block is connected to work only with what is picked here, whether or not an event is set{event ? ', and the event uses it' : ''}. Nothing picked: they may use anything in the account.</p>
        {event &&
          pickers.flatMap(([field, x]) => {
            // An event setting that takes one value watches the first thing picked.
            const name = [field, ...x.aliases].find((n) => event.config.properties?.[n])
            const items = picks[field]?.items ?? []
            return name && event.config.properties?.[name]?.type !== 'array' && items.length > 1 ? [<p key={field} className="text-xs text-amber-700">The event watches one {x.title.toLowerCase()}: the first, {items[0].label}.</p>] : []
          })}
      </div>
    )
  }
  if (sub.type === 'app-event') {
    const state = page.appTriggers[block.id]
    const pick = (slug: string) => {
      const next = data.events.find((x) => x.slug === slug)
      change('event', slug)
      change('eventConfig', {})
      change('eventOutputs', Object.entries(next?.payload.properties ?? {}).map(([name, p]) => ({ name, type: p.type ?? 'json', description: p.description })))
    }
    return (
      <div className="space-y-1.5">
        <Pick value={text(values.event)} onChange={pick} options={[{ id: '', label: 'No event: tools only' }, ...data.events.map((x) => ({ id: x.slug, label: x.name }))]} />
        {event && <p className="text-xs text-muted-foreground">{event.description}</p>}
        {event && state && <p className={cn('text-xs', state.error ? 'text-red-600' : 'text-emerald-700')}>{state.error ? `Not switched on in Composio: ${state.error}` : 'Switched on in Composio: each event starts a run.'}</p>}
      </div>
    )
  }
  // app-event-config: the event's settings, from its JSON Schema
  if (!event) return <p className="text-xs text-muted-foreground">Pick an event first.</p>
  const config = (values.eventConfig && typeof values.eventConfig === 'object' && !Array.isArray(values.eventConfig) ? values.eventConfig : {}) as Record<string, unknown>
  const set = (k: string, v: unknown) => change('eventConfig', { ...config, [k]: v })
  // The settings the block's picks give (the spreadsheet, its sheet…) are picked on the block, above, not here.
  const covered = new Set(Object.entries(data.pickers ?? {}).flatMap(([f, x]) => [f, ...x.aliases]))
  const props = Object.entries(event.config.properties ?? {}).filter(([k]) => !covered.has(k))
  if (!props.length) return <p className="text-xs text-muted-foreground">{covered.size ? 'This event takes what is picked above.' : 'This event has no settings.'}</p>
  return (
    <div className="space-y-2">
      {props.map(([k, p]) => (
        <div key={k}>
          <Label required={event.config.required?.includes(k)}>{p.title ?? k}</Label>
          {p.type === 'boolean' ? (
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!config[k]} onChange={(e) => set(k, e.target.checked)} />{k}</label>
          ) : (
            <Saved value={Array.isArray(config[k]) ? (config[k] as unknown[]).join(', ') : text(config[k])} type={p.type === 'integer' || p.type === 'number' ? 'number' : undefined} placeholder={p.type === 'array' ? 'Comma-separated' : ''} onSave={(v) => set(k, p.type === 'array' ? v.split(',').map((x) => x.trim()).filter(Boolean) : p.type === 'integer' || p.type === 'number' ? (v === '' ? undefined : Number(v)) : v)} />
          )}
          {p.description && <p className="mt-1 text-xs text-muted-foreground">{p.description}</p>}
        </div>
      ))}
    </div>
  )
}

type Choice = { id: string; label: string }
type Picks = Record<string, { title: string; items: Choice[] }>
/** An App block's picks as stored: { [setting]: { title, items } }. */
function picksIn(values: Record<string, unknown>): Picks {
  const v = values.picks
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
  const out: Picks = {}
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    const r = x as { title?: unknown; items?: unknown }
    const items = Array.isArray(r?.items) ? (r.items as Choice[]).filter((i) => i && typeof i.id === 'string' && i.id) : []
    if (items.length) out[k] = { title: typeof r.title === 'string' ? r.title : k, items }
  }
  return out
}

/**
 * Some of an app's own things (spreadsheets, a channel, a base…), picked by name from the person's account and kept
 * with their ids (server app-pickers.ts). Several can be picked. What is typed in the search can be kept as it is,
 * for something the list does not show.
 */
function AccountPick({ app, field, settings, searchable, value, onChange, itemId }: { app: string; field: string; settings: Record<string, unknown>; searchable: boolean; value: Choice[]; onChange: (v: Choice[]) => void; itemId: string }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  // A searchable list asks the account again for what is typed (after a pause in typing); the others filter what they show.
  const [asked, setAsked] = useState('')
  useEffect(() => {
    if (!searchable) return
    const t = setTimeout(() => setAsked(q.trim()), 350)
    return () => clearTimeout(t)
  }, [q, searchable])
  const { data, error, isFetching } = useQuery({
    queryKey: ['workflow-app-choices', itemId, app, field, settings, asked],
    queryFn: () => api.get<{ choices: Choice[] }>(`/items/${itemId}/workflow/app/${app}/choices?field=${encodeURIComponent(field)}&settings=${encodeURIComponent(JSON.stringify(settings))}&q=${encodeURIComponent(asked)}`),
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  })
  const choices = data?.choices ?? []
  const has = (id: string) => value.some((x) => x.id === id)
  // A picked thing shows by the name the account gives it now, else the name kept with it.
  const named = value.map((x) => choices.find((c) => c.id === x.id)?.label ?? x.label)
  const shown = q.trim() ? choices.filter((c) => `${c.label} ${c.id}`.toLowerCase().includes(q.trim().toLowerCase())) : choices
  const toggle = (c: Choice) => onChange(has(c.id) ? value.filter((x) => x.id !== c.id) : [...value, c])
  return (
    <div className="space-y-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger render={<Button type="button" variant="outline" className="h-auto min-h-9 w-full min-w-0 justify-between bg-background py-1.5 text-left font-normal" />}>
          <span className={cn('min-w-0 whitespace-normal break-words', !value.length && 'text-muted-foreground')}>{value.length ? named.join(', ') : 'Pick…'}</span>
          <ChevronDown className="size-4 shrink-0 opacity-50" />
        </PopoverTrigger>
        <PopoverContent className="w-[var(--anchor-width)] min-w-64 p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput placeholder="Search…" value={q} onValueChange={setQ} />
            <CommandList>
              <CommandEmpty>{isFetching ? 'Loading from your account…' : error ? 'Could not list them. Type the name or id above and pick it.' : 'Nothing by that name.'}</CommandEmpty>
              {value.length > 0 && (
                <CommandGroup>
                  <CommandItem value="__clear" onSelect={() => onChange([])}><span className="text-muted-foreground">Clear</span></CommandItem>
                </CommandGroup>
              )}
              {shown.length > 0 && (
                <CommandGroup>
                  {shown.map((c) => (
                    <CommandItem key={c.id} value={c.id} onSelect={() => toggle(c)}>
                      <span className="flex size-4 shrink-0 items-center justify-center">{has(c.id) && <CircleCheck className="size-4" />}</span>
                      <span className="truncate">{c.label}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {q.trim() && !choices.some((c) => c.id === q.trim()) && !has(q.trim()) && (
                <CommandGroup>
                  <CommandItem value="__typed" onSelect={() => { toggle({ id: q.trim(), label: q.trim() }); setQ('') }}>Use “{q.trim()}” as typed</CommandItem>
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {!open && !isFetching && error && <p className="text-xs text-amber-700">{(error as Error).message}</p>}
    </div>
  )
}

/** Another app on an App block: its event goes (it was the old app's), and a block still named for its app takes the new app's name. */
function pickApp(all: Block[], b: Block, app: string): Op {
  const old = valuesOf(b).app
  const base = refName(b.name).replace(/\d+$/, '')
  const named = base === 'app' || (typeof old === 'string' && base === refName(appName(old)))
  const taken = new Set(all.filter((x) => x.id !== b.id).map((x) => refName(x.name)))
  let name = appName(app)
  for (let n = 2; taken.has(refName(name)); n++) name = `${appName(app)} ${n}`
  return { op: 'change_block', id: b.id, fields: { values: { app, picks: {}, event: '', eventConfig: {}, eventOutputs: [] }, ...(named && app ? { name } : {}) } }
}

/** Sim's toolbar order for triggers: Start, Schedule and Webhook Trigger first, then the rest by name. */
const TRIGGER_PRIORITY = ['Start', 'Schedule', 'Webhook Trigger']
function byTriggerOrder(a: { name: string }, b: { name: string }) {
  const ai = TRIGGER_PRIORITY.indexOf(a.name)
  const bi = TRIGGER_PRIORITY.indexOf(b.name)
  if (ai !== -1 && bi !== -1) return ai - bi
  if (ai !== -1) return -1
  if (bi !== -1) return 1
  return a.name.localeCompare(b.name)
}

/** A value shown, not edited (Sim's readOnly field), with Sim's copy button when it has one. */
function ShownValue({ value, placeholder, copy }: { value: string; placeholder?: string; copy?: boolean }) {
  return (
    <div className="flex gap-1.5">
      <Input readOnly value={value} placeholder={placeholder} className="h-8 font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
      {copy && (
        <Button variant="outline" size="icon-sm" className="size-8 shrink-0" aria-label="Copy" title="Copy" disabled={!value} onClick={() => { void navigator.clipboard.writeText(value); toast('Copied') }}>
          <Copy className="size-3.5" />
        </Button>
      )}
    </div>
  )
}

const rowBox = 'space-y-1.5 rounded-md border border-border p-2'
const Remove = ({ onClick, label }: { onClick: () => void; label: string }) => (
  <Button variant="ghost" size="icon-sm" aria-label={label} onClick={onClick}>
    <X className="size-3.5" />
  </Button>
)
/** Sim's input-format types, in words (the saved ids are Sim's). */
const FIELD_TYPES: Array<{ id: InputField['type']; label: string }> = [
  { id: 'string', label: 'Text' },
  { id: 'number', label: 'Number' },
  { id: 'boolean', label: 'Yes / no' },
  { id: 'object', label: 'Object' },
  { id: 'array', label: 'List' },
  { id: 'file[]', label: 'Files' },
]
const fieldTypeLabel = (t: string) => FIELD_TYPES.find((x) => x.id === t)?.label ?? t

/**
 * Sim's input-format (a Start's, a Webhook's or a Human form's inputs: name, type, default) and
 * response-format (a Response's or a Human's display fields: name, type, a value picked from earlier
 * blocks). An input's name is what later blocks read, so it keeps to letters, digits, _ and -.
 */
function FieldsInput({ value, onChange, kind }: { value: unknown; onChange: (v: InputField[]) => void; kind: 'inputs' | 'data' }) {
  const fields = fieldsOf(value)
  const set = (i: number, patch: Partial<InputField>) => onChange(fields.map((f, k) => (k === i ? { ...f, ...patch } : f)))
  return (
    <div className="space-y-2">
      {fields.map((f, i) => (
        <div key={f.id ?? i} className={rowBox}>
          <div className="flex gap-1.5">
            <Saved value={f.name} onSave={(name) => set(i, { name: kind === 'inputs' ? fieldName(name) : name.trim() })} placeholder={kind === 'inputs' ? 'Name, e.g. since' : 'Name'} />
            <Pick className="w-28 shrink-0" value={f.type} onChange={(t) => set(i, { type: t as InputField['type'] })} options={FIELD_TYPES} />
            <Remove label={`Remove ${f.name}`} onClick={() => onChange(fields.filter((_, k) => k !== i))} />
          </div>
          {kind === 'inputs' ? <Saved value={f.value ?? ''} onSave={(v) => set(i, { value: v })} placeholder="Default value (optional)" /> : <ValueText value={f.value ?? ''} onSave={(v) => set(i, { value: v })} placeholder="Value: type it, or pick one with { }" label={`${f.name || 'Field'} value`} />}
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={() => onChange([...fields, { id: crypto.randomUUID(), name: '', type: 'string', value: '' }])}><Plus className="size-3.5" />Add field</Button>
    </div>
  )
}

const EMPTY_RULE: Rule = { left: '', op: 'eq', right: '' }

/**
 * One test of a Condition, as rules: a value from an earlier block, how it compares, and with what
 * (typed, or another value). Saved as the expression the Condition runs. An expression the rules
 * cannot show (one written by hand or by an agent) is shown as it is, its values as chips.
 */
function RulesInput({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const revision = useContext(Revision)
  const scope = useContext(ValueScopeContext)
  const [state, setState] = useState<Rules>(() => codeToRules(value) ?? { join: 'and', rules: [EMPTY_RULE] })
  const [custom, setCustom] = useState(() => codeToRules(value) === null)
  // Saved elsewhere (another person, an agent): shown again.
  useEffect(() => {
    if (rulesToCode(state) === value.trim()) return
    const parsed = codeToRules(value)
    if (parsed) {
      setState(parsed)
      setCustom(false)
    } else setCustom(true)
  }, [value, revision]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = (next: Rules) => {
    setState(next)
    const code = rulesToCode(next)
    if (code !== value.trim()) onSave(code)
  }
  const setRule = (i: number, patch: Partial<Rule>) => save({ ...state, rules: state.rules.map((r, k) => (k === i ? { ...r, ...patch } : r)) })
  if (custom)
    return (
      <div className="space-y-1.5">
        <ValueText value={value} onSave={onSave} multiline mono label="Condition" />
        {scope.editable && (
          <p className="text-xs text-muted-foreground">
            Written as an expression.{' '}
            <button type="button" className="font-medium text-foreground underline-offset-2 hover:underline" onClick={() => { setState({ join: 'and', rules: [EMPTY_RULE] }); setCustom(false) }}>Build it with rules instead</button>
          </p>
        )}
      </div>
    )
  return (
    <div className="space-y-2">
      {state.rules.map((r, i) => {
        const type = scope.option(r.left)?.type
        const ids = opsFor(type)
        const ops = OPS.filter((o) => ids.includes(o.id) || o.id === r.op)
        const op = OPS.find((o) => o.id === r.op)
        return (
          <div key={i} className="space-y-1.5">
            {i > 0 && (
              <Pick className="h-7 w-24 text-xs" value={state.join} onChange={(join) => save({ ...state, join: join as Rules['join'] })} options={[{ id: 'and', label: 'and' }, { id: 'or', label: 'or' }]} />
            )}
            <div className="flex gap-1.5">
              <div className="min-w-0 flex-1">
                <ValuePick value={r.left} onChange={(left) => setRule(i, { left, op: r.left && opsFor(scope.option(left)?.type).includes(r.op) ? r.op : defaultOp(scope.option(left)?.type) })} />
              </div>
              {state.rules.length > 1 && <Remove label="Remove this rule" onClick={() => save({ ...state, rules: state.rules.filter((_, k) => k !== i) })} />}
            </div>
            {r.left && (
              <div className="flex gap-1.5">
                <Pick className={cn('shrink-0', op?.right ? 'w-36' : 'w-full')} value={r.op} onChange={(o) => setRule(i, { op: o as Rule['op'] })} options={ops.map((o) => ({ id: o.id, label: o.label }))} />
                {op?.right && (
                  <div className="min-w-0 flex-1">
                    <ValueText value={r.right} onSave={(right) => setRule(i, { right })} placeholder={type === 'number' ? 'A number' : 'Text'} label="Compare with" />
                  </div>
                )}
              </div>
            )}
          </div>
        )
      })}
      {scope.editable && state.rules.some((r) => r.left) && (
        <button type="button" className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground" onClick={() => save({ ...state, rules: [...state.rules, EMPTY_RULE] })}><Plus className="size-3" />Add rule</button>
      )}
    </div>
  )
}

/** Sim's condition-input: if, else if, else, in order; the first whose rules hold is taken. */
function ConditionsInput({ blockId, value, onChange }: { blockId: string; value: unknown; onChange: (v: Branch[]) => void }) {
  const branches = branchesOf(value)
  const isElse = (b: Branch) => b.title.trim().toLowerCase() === 'else'
  // The first is "if", an else stays "else", the others are "else if".
  const retitle = (list: Branch[]) => list.map((b, i) => ({ ...b, title: isElse(b) ? 'else' : i === 0 ? 'if' : 'else if' }))
  const set = (i: number, patch: Partial<Branch>) => onChange(branches.map((b, k) => (k === i ? { ...b, ...patch } : b)))
  const add = () => {
    const id = `${blockId}-else-if-${Date.now().toString(36)}`
    const at = branches.findIndex(isElse)
    const next = { id, title: 'else if', value: '' }
    onChange(retitle(at === -1 ? [...branches, next] : [...branches.slice(0, at), next, ...branches.slice(at)]))
  }
  return (
    <div className="space-y-2">
      {branches.map((b, i) => (
        <div key={b.id} className={rowBox}>
          <div className="flex min-h-6 items-center gap-1.5">
            <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{isElse(b) ? 'Else' : i === 0 ? 'If' : 'Else if'}</span>
            <span className="ml-auto" />
            {i > 0 && !isElse(b) && <Remove label="Remove this branch" onClick={() => onChange(retitle(branches.filter((_, k) => k !== i)))} />}
          </div>
          {isElse(b) ? <p className="text-xs text-muted-foreground">When nothing above holds.</p> : <RulesInput value={b.value} onSave={(v) => set(i, { value: v })} />}
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={add}><Plus className="size-3.5" />Add else if</Button>
    </div>
  )
}

/** Sim's router-input: routes, each a name and when to take it (values from earlier blocks as chips). */
function RoutesInput({ blockId, value, onChange }: { blockId: string; value: unknown; onChange: (v: Branch[]) => void }) {
  const branches = branchesOf(value)
  const set = (i: number, patch: Partial<Branch>) => onChange(branches.map((b, k) => (k === i ? { ...b, ...patch } : b)))
  return (
    <div className="space-y-2">
      {branches.map((b, i) => (
        <div key={b.id} className={rowBox}>
          <div className="flex items-center gap-1.5">
            <Saved value={b.title} onSave={(title) => set(i, { title })} placeholder="Route name" />
            {branches.length > 1 && <Remove label={`Remove ${b.title}`} onClick={() => onChange(branches.filter((_, k) => k !== i))} />}
          </div>
          <ValueText value={b.value} onSave={(v) => set(i, { value: v })} multiline placeholder="When to take this route" label={`When to take ${b.title}`} />
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={() => onChange([...branches, { id: `${blockId}-route-${Date.now().toString(36)}`, title: `route${branches.length + 1}`, value: '' }])}><Plus className="size-3.5" />Add route</Button>
    </div>
  )
}

/**
 * An Agent's Response Format as fields (workflow/schema-fields.ts), any depth: each field's name, its kind,
 * what it holds, whether it is required or may be empty, and what its kind has: choices for text and
 * numbers, a group's own fields, what a list's entries are. Saved as the JSON Schema the Agent sends,
 * written back key for key as it was, with only what was changed changed. "Edit as JSON" shows the whole schema.
 */
function AnswerFieldsInput({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const revision = useContext(Revision)
  const [shape, setShape] = useState<ResponseShape | null>(() => readResponseFormat(value))
  const [json, setJson] = useState(() => !hasFields(readResponseFormat(value)))
  // Saved elsewhere (another person, an agent): shown again.
  useEffect(() => {
    if (shape && sameValue(writeResponseFormat(shape), value ?? '')) return
    const next = readResponseFormat(value)
    setShape(next)
    if (!hasFields(next)) setJson(true)
  }, [value, revision]) // eslint-disable-line react-hooks/exhaustive-deps
  const save = (root: SchemaField) => {
    const next = { wrap: shape?.wrap ?? null, root }
    setShape(next)
    const v = writeResponseFormat(next)
    if (!sameValue(v, value ?? '')) onChange(v)
  }
  if (json || !shape || !hasFields(shape)) {
    const readable = readResponseFormat(value)
    return (
      <div className="space-y-1.5" data-format="json">
        <JsonSchemaText value={value} onSave={onChange} />
        {readable === null ? (
          <p className="text-xs text-red-600">This is not valid JSON, so the agent answers in text. Fix it or clear it.</p>
        ) : hasFields(readable) ? (
          <button type="button" className="text-xs font-medium text-muted-foreground hover:text-foreground" onClick={() => { setShape(readable); setJson(false) }}>Edit as fields</button>
        ) : (
          <p className="text-xs text-muted-foreground">An answer&apos;s format is a group of fields (&quot;type&quot;: &quot;object&quot; with &quot;properties&quot;): later blocks read each field.</p>
        )}
      </div>
    )
  }
  return (
    <div className="space-y-2" data-format="fields">
      <FieldList fields={shape.root.fields} onChange={(fields) => save({ ...shape.root, fields })} depth={0} />
      <div className="flex justify-end">
        <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setJson(true)}>Edit as JSON</button>
      </div>
    </div>
  )
}
const hasFields = (s: ResponseShape | null) => !!s && s.root.kind === 'object'

/** A Response Format as the editor shows its fields, to read (what a run was given); a format that is not a group of fields, as its JSON. */
function FormatFields({ value }: { value: unknown }) {
  const shape = readResponseFormat(value)
  if (!shape || shape.root.kind !== 'object') return <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px]">{typeof value === 'string' ? value : JSON.stringify(value, null, 2)}</pre>
  if (!shape.root.fields.length) return <span className="text-muted-foreground">No fields: the agent answers in text.</span>
  return <FieldListView fields={shape.root.fields} />
}
function FieldListView({ fields }: { fields: SchemaField[] }) {
  return (
    <div className="space-y-1.5">
      {fields.map((f, i) => (
        <FieldView key={i} field={f} />
      ))}
    </div>
  )
}
/** One field to read: its name, its kind (and whether it is optional or may be empty), what it holds, its choices, its other rules, what is inside it. */
function FieldView({ field: f, entry }: { field: SchemaField; entry?: boolean }) {
  const marks = [FIELD_KINDS.find((k) => k.id === f.kind)?.label, !entry && !f.required && f.kind !== 'json' ? 'optional' : null, f.nullable ? 'can be empty' : null].filter(Boolean).join(' · ')
  const other = f.kind === 'json' ? '' : restInWords(f.rest)
  return (
    <div className="rounded-md border border-border px-2 py-1.5" data-field-view={entry ? '[entry]' : f.name}>
      <div className="flex min-w-0 items-baseline gap-2">
        <span className="truncate font-medium">{entry ? 'Each entry' : f.name}</span>
        <span className="shrink-0 text-xs text-muted-foreground">{marks}</span>
      </div>
      {f.description && <div className="text-xs text-muted-foreground">{f.description}</div>}
      {!!f.choices?.length && (
        <div className="mt-1 flex flex-wrap gap-1">
          {f.choices.map((c, i) => (
            <span key={`${i}-${c}`} className="rounded-md bg-muted px-1.5 text-xs">{String(c)}</span>
          ))}
        </div>
      )}
      {other && <div className="text-xs text-muted-foreground">Also: {other}</div>}
      {f.kind === 'object' && f.fields.length > 0 && (
        <div className="mt-1.5 border-l-2 border-border pl-2">
          <FieldListView fields={f.fields} />
        </div>
      )}
      {f.kind === 'array' && f.item && (
        <div className="mt-1.5 border-l-2 border-border pl-2">
          <FieldView field={f.item} entry />
        </div>
      )}
      {f.kind === 'json' && <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px]">{JSON.stringify(f.json, null, 2)}</pre>}
    </div>
  )
}

/** The whole Response Format as JSON text: saved as typed when it is JSON (or empty), else not saved, with why. */
function JsonSchemaText({ value, onSave }: { value: unknown; onSave: (v: unknown) => void }) {
  return <JsonCodeInput value={value} onChange={onSave} placeholder='{ "type": "object", "properties": { … } }' rows={10} />
}

/** A JSON field's value as the text people edit: its JSON, laid out; nothing is empty. */
const jsonText = (v: unknown) => (v === undefined || v === null ? '' : JSON.stringify(v, null, 2))

/**
 * A JSON field written as JSON text (a Response's data, a webhook's reply, a Response Format): saved as its JSON
 * when the text reads as JSON (shared jsonFieldValue: a <tag> may stand where a value goes); text that does not
 * is not saved, and the reason is shown. `tags`: the field holds values from earlier blocks, shown as chips.
 */
function JsonCodeInput({ value, onChange, placeholder, label, rows = 6, tags = false }: { value: unknown; onChange: (v: unknown) => void; placeholder?: string; label?: string; rows?: number; tags?: boolean }) {
  const [error, setError] = useState('')
  const save = (t: string) => {
    const json = jsonFieldValue(t)
    if ('error' in json) {
      setError(`Not saved: this is not JSON (${json.error}).`)
      return
    }
    setError('')
    if (!sameValue(json.value, value ?? null)) onChange(json.value)
  }
  return (
    <>
      {tags ? <ValueText value={jsonText(value)} onSave={save} placeholder={placeholder} multiline mono label={label} /> : <Saved value={jsonText(value)} onSave={save} multiline mono rows={rows} placeholder={placeholder} />}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </>
  )
}

/** A group's fields, each a row, and a button to add one. */
function FieldList({ fields, onChange, depth }: { fields: SchemaField[]; onChange: (fields: SchemaField[]) => void; depth: number }) {
  const names = fields.map((f) => f.name).filter(Boolean)
  const twice = names.find((n, i) => names.indexOf(n) !== i)
  return (
    <div className="space-y-2">
      {fields.map((f, i) => (
        <FieldRow key={i} field={f} depth={depth} onChange={(next) => onChange(fields.map((x, k) => (k === i ? next : x)))} onRemove={() => onChange(fields.filter((_, k) => k !== i))} />
      ))}
      {twice && <p className="text-xs text-amber-700">Two fields are named “{twice}”: only the last is kept.</p>}
      <Button variant="outline" size="sm" onClick={() => onChange([...fields, newField()])}>
        <Plus className="size-3.5" />
        {depth ? 'Add a field inside' : 'Add field'}
      </Button>
    </div>
  )
}

/**
 * One field: its name (a list's entries have none), its kind, what it holds; then what its kind has; then
 * whatever else its schema states, kept as written; then Required and Can be empty.
 */
function FieldRow({ field: f, onChange, onRemove, depth, entry }: { field: SchemaField; onChange: (f: SchemaField) => void; onRemove?: () => void; depth: number; entry?: boolean }) {
  const other = f.kind === 'json' ? '' : restInWords(f.rest)
  return (
    <div className={rowBox} data-field={entry ? '[entry]' : f.name || '[new]'}>
      <div className="flex items-center gap-1.5">
        {entry ? <span className="shrink-0 text-xs text-muted-foreground">Each entry is</span> : <Saved value={f.name} onSave={(name) => onChange({ ...f, name: fieldName(name) })} placeholder="Name, e.g. score" />}
        <Pick className={entry ? 'flex-1' : 'w-36 shrink-0'} value={f.kind} onChange={(k) => onChange(withKind(f, k as FieldKind))} options={FIELD_KINDS} />
        {onRemove && <Remove label={`Remove ${f.name || 'field'}`} onClick={onRemove} />}
      </div>
      <Saved value={f.description ?? ''} onSave={(d) => onChange({ ...f, description: d.trim() ? d.trim() : undefined })} placeholder="What it holds (optional)" />
      {f.kind === 'json' && <FieldJson value={f.json} onChange={(json) => onChange({ ...f, json })} />}
      {(f.kind === 'string' || f.kind === 'number' || f.kind === 'integer') && <Choices field={f} onChange={(choices) => onChange({ ...f, choices })} />}
      {f.kind === 'object' && (
        <div className="border-l-2 border-border pl-2">
          <FieldList fields={f.fields} depth={depth + 1} onChange={(fields) => onChange({ ...f, fields })} />
        </div>
      )}
      {f.kind === 'array' && f.item && (
        <div className="border-l-2 border-border pl-2">
          <FieldRow field={f.item} depth={depth + 1} entry onChange={(item) => onChange({ ...f, item })} />
        </div>
      )}
      {other && <p className="text-xs text-muted-foreground">Also: {other}</p>}
      {f.kind !== 'json' && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {!entry && (
            <label className="flex items-center gap-1.5">
              <Checkbox checked={f.required} onCheckedChange={(v) => onChange({ ...f, required: !!v })} aria-label={`${f.name || 'Field'} is required`} />
              Required
            </label>
          )}
          <label className="flex items-center gap-1.5">
            <Checkbox checked={f.nullable} onCheckedChange={(v) => onChange({ ...f, nullable: !!v })} aria-label={`${f.name || 'Entry'} can be empty`} />
            Can be empty (null)
          </label>
        </div>
      )}
    </div>
  )
}

/** A field kept as its own JSON Schema (anyOf, $ref…): saved when it is JSON, else not, with why. */
function FieldJson({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const [error, setError] = useState('')
  return (
    <>
      <Saved
        value={value === undefined ? '' : JSON.stringify(value, null, 2)}
        multiline
        mono
        rows={4}
        placeholder='{ "anyOf": [ … ] }'
        onSave={(t) => {
          try {
            onChange(JSON.parse(t))
            setError('')
          } catch (e) {
            setError(`Not saved: this is not valid JSON (${(e as Error).message}).`)
          }
        }}
      />
      {error && <p className="text-xs text-red-600">{error}</p>}
    </>
  )
}

/** The only values a text or number field may take (its enum), as chips; none is any value. */
function Choices({ field: f, onChange }: { field: SchemaField; onChange: (choices: Array<string | number> | null) => void }) {
  const [t, setT] = useState('')
  const [error, setError] = useState('')
  const numbers = f.kind !== 'string'
  const add = () => {
    const v = t.trim()
    if (!v) return
    const c = numbers ? Number(v) : v
    if (numbers && (!Number.isFinite(c as number) || (f.kind === 'integer' && !Number.isInteger(c)))) {
      setError(f.kind === 'integer' ? `“${v}” is not a whole number.` : `“${v}” is not a number.`)
      return
    }
    setError('')
    setT('')
    if (!(f.choices ?? []).includes(c)) onChange([...(f.choices ?? []), c])
  }
  return (
    <div className="space-y-1">
      {!!f.choices?.length && (
        <div className="flex flex-wrap gap-1" data-choices>
          {f.choices.map((c, i) => (
            <span key={`${i}-${c}`} className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs text-foreground">
              {String(c)}
              <button type="button" aria-label={`Remove choice ${c}`} className="text-muted-foreground hover:text-foreground" onClick={() => { const next = f.choices!.filter((_, k) => k !== i); onChange(next.length ? next : null) }}>
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <Input
        value={t}
        onChange={(e) => setT(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            add()
          }
        }}
        onBlur={add}
        placeholder={f.choices?.length ? 'Add a choice, then Enter' : 'Only these values (optional): type one, then Enter'}
        aria-label={`Choices of ${f.name || 'the entries'}`}
        className="h-8 text-sm"
      />
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  )
}

type BodyRow = { name: string; type: 'string' | 'number' | 'boolean'; value: string }
/** A flat JSON object as rows (name, type, value); null when it holds more than text, numbers and yes / no. */
function bodyRows(v: unknown): BodyRow[] | null {
  if (v === undefined || v === null || (typeof v === 'string' && !v.trim())) return []
  const o = jsonObject(v)
  if (!o) return null
  const rows: BodyRow[] = []
  for (const [name, x] of Object.entries(o)) {
    if (typeof x === 'string') rows.push({ name, type: 'string', value: x })
    else if (typeof x === 'number') rows.push({ name, type: 'number', value: String(x) })
    else if (typeof x === 'boolean') rows.push({ name, type: 'boolean', value: String(x) })
    else return null
  }
  return rows
}
/** The reply body the rows make, as JSON; null for none. */
const rowsBody = (rows: BodyRow[]) => {
  const named = rows.filter((r) => r.name)
  return named.length ? Object.fromEntries(named.map((r) => [r.name, r.type === 'number' ? Number(r.value) || 0 : r.type === 'boolean' ? r.value === 'true' : r.value])) : null
}

/** A JSON body (the Webhook Trigger's reply) as rows; JSON only for what rows cannot hold. */
function BodyInput({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const revision = useContext(Revision)
  const [rows, setRows] = useState<BodyRow[]>(() => bodyRows(value) ?? [])
  const fits = bodyRows(value)
  useEffect(() => {
    if (sameValue(rowsBody(rows), value ?? null)) return
    const parsed = bodyRows(value)
    if (parsed) setRows(parsed)
  }, [value, revision]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!fits) return <JsonCodeInput value={value} onChange={onChange} />
  const save = (next: BodyRow[]) => {
    setRows(next)
    const v = rowsBody(next)
    if (!sameValue(v, value ?? null)) onChange(v)
  }
  const set = (i: number, patch: Partial<BodyRow>) => save(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)))
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className={rowBox}>
          <div className="flex gap-1.5">
            <Saved value={r.name} onSave={(name) => set(i, { name: name.trim() })} placeholder="Name" />
            <Pick className="w-28 shrink-0" value={r.type} onChange={(t) => set(i, { type: t as BodyRow['type'], value: t === 'boolean' ? 'true' : r.value })} options={FIELD_TYPES.filter((t) => ['string', 'number', 'boolean'].includes(t.id))} />
            <Remove label={`Remove ${r.name}`} onClick={() => save(rows.filter((_, k) => k !== i))} />
          </div>
          {r.type === 'boolean' ? (
            <Pick value={r.value} onChange={(v) => set(i, { value: v })} options={[{ id: 'true', label: 'Yes' }, { id: 'false', label: 'No' }]} />
          ) : (
            <Saved value={r.value} onSave={(v) => set(i, { value: v })} type={r.type === 'number' ? 'number' : undefined} placeholder="Value" />
          )}
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={() => save([...rows, { name: '', type: 'string', value: '' }])}><Plus className="size-3.5" />Add field</Button>
    </div>
  )
}

/** An Agent's Artifacts: the kinds of item it creates, and the items of the space it updates. */
function ArtifactsInput({ value, onChange, page }: { value: unknown; onChange: (v: ArtifactEntry[]) => void; page: PageData }) {
  const list = artifactsOf(value)
  const items = page.items
  const label = (a: ArtifactEntry) => {
    if (a.action === 'create') return { what: `New ${ARTIFACT_KINDS.find((k) => k.type === a.kind)?.label.toLowerCase() ?? a.kind}`, how: 'Creates it in this space' }
    const it = items.find((x) => x.id === a.itemId)
    return { what: it ? it.title : 'An item no longer in this space', how: it ? `Updates this ${it.type}` : a.itemId }
  }
  const taken = (a: ArtifactEntry) => list.some((x) => (x.action === 'create' && a.action === 'create' ? x.kind === a.kind : x.action === 'update' && a.action === 'update' && x.itemId === a.itemId))
  return (
    <div className="space-y-2">
      {list.map((a, i) => {
        const l = label(a)
        return (
          <div key={i} className={cn(rowBox, 'flex items-start gap-1.5')}>
            <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{l.what}</span><span className="block text-xs text-muted-foreground">{l.how}</span></span>
            <Remove label="Remove artifact" onClick={() => onChange(list.filter((_, k) => k !== i))} />
          </div>
        )
      })}
      <Pick value="" placeholder="Create a new…" onChange={(kind) => { if (kind && !taken({ action: 'create', kind })) onChange([...list, { action: 'create', kind }]) }} options={ARTIFACT_KINDS.map((k) => ({ id: k.type, label: k.label }))} />
      {items.length > 0 && (
        <Pick value="" placeholder="Update an item of this space…" onChange={(itemId) => { if (itemId && !taken({ action: 'update', itemId })) onChange([...list, { action: 'update', itemId }]) }} options={items.map((it) => ({ id: it.id, label: `${it.title} (${it.type})` }))} />
      )}
    </div>
  )
}

/** Sim's variable types, in words (the saved ids are Sim's). */
const VARIABLE_TYPE_LABEL: Record<string, string> = { plain: 'Text', number: 'Number', boolean: 'Yes / no', object: 'Object', array: 'List' }

/** Sim's Variables panel: the workflow's variables, the values every run starts with. */
function VariablesTab({ variables, canEdit, send }: { variables: WorkflowVariable[]; canEdit: boolean; send: (ops: Op[]) => void }) {
  const save = (list: WorkflowVariable[]) => send([{ op: 'set_variables', variables: list }])
  const setV = (i: number, patch: Partial<WorkflowVariable>) => save(variables.map((x, k) => (k === i ? { ...x, ...patch } : x)))
  return (
    <fieldset disabled={!canEdit} className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
      <p className="text-xs text-muted-foreground">Every run starts with these values. Any block can use them: they are listed with the values from earlier blocks. A Variables block changes them during a run.</p>
      {variables.map((w, i) => (
        <div key={w.id} className={rowBox}>
          <div className="flex gap-1.5">
            <Saved value={w.name} onSave={(name) => setV(i, { name: variableName(name) })} placeholder="Name" />
            <Pick className="w-28 shrink-0" value={w.type} onChange={(t) => setV(i, { type: t as VariableType })} options={VARIABLE_TYPES.map((t) => ({ id: t, label: VARIABLE_TYPE_LABEL[t] ?? t }))} />
            <Remove label={`Remove ${w.name}`} onClick={() => save(variables.filter((_, k) => k !== i))} />
          </div>
          <Saved value={text(w.value)} onSave={(value) => setV(i, { value })} placeholder="Value" />
        </div>
      ))}
      <Button variant="outline" size="sm" onClick={() => save([...variables, { id: `var-${Math.random().toString(36).slice(2, 10)}`, name: `variable${variables.length + 1}`, type: 'plain', value: '' }])}><Plus className="size-3.5" />Add variable</Button>
    </fieldset>
  )
}

/**
 * The VM tab (beside JSON): the computer each run of the workflow gets, shared by its Agents and deleted
 * when the run ends. Its size, whether it reaches the internet, and the workflow's files: kept in Data (the person's
 * files, for workflows in any space), picked there or uploaded here into Data, and copied into every run's computer
 * under files/ of the run's folder, and into the computer of a run going on now; added only while the server has a VM
 * service. Below, the computers of the runs going on now.
 */
function VmTab({ d, canEdit, send }: { d: WorkflowData; canEdit: boolean; send: (ops: Op[]) => void }) {
  const computer = d.computer ?? COMPUTER_DEFAULT
  const save = (patch: Partial<WorkflowComputer>) => send([{ op: 'set_computer', computer: { ...computer, ...patch } }])
  const [busy, setBusy] = useState(false)
  const [picking, setPicking] = useState(false)
  const [q, setQ] = useState('')
  const queryClient = useQueryClient()
  const data = useQuery({ queryKey: ['data'], queryFn: () => api.get<{ files: DataFile[] }>('/data'), enabled: canEdit })
  const given = new Set(computer.files.map((f) => f.id))
  const pickable = (data.data?.files ?? []).filter((f) => !given.has(f.id) && f.name.toLowerCase().includes(q.trim().toLowerCase()))
  const asFile = (f: DataFile): ComputerFile => ({ id: f.id, name: f.name, size: f.size, type: f.type, url: f.url })
  const running = d.vm?.running ?? []
  // Files are added only while this server has a VM service: with none, no run gets a computer to put them in.
  const live = !!d.vm?.provider
  return (
    <fieldset disabled={!canEdit} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
      <div className="space-y-1">
        <div className="flex items-center gap-1.5 text-sm font-medium"><Server className="size-3.5" />VM</div>
        <p className="text-xs text-muted-foreground">Each run of this workflow gets its own computer, shared by all its Agents: they read the files below there, run code and leave files for the next step. The computer is deleted when the run ends; the files stay in your Data.</p>
        {d.vm && !d.vm.provider && <p className="text-xs text-destructive">This server has no VM service now, so runs get no computer.</p>}
      </div>
      <div className="space-y-1.5">
        <div className="text-xs font-medium">Size</div>
        <Pick value={computer.size} onChange={(size) => save({ size: size as ComputerSize })} options={COMPUTER_SIZES.map((s) => ({ id: s.id, label: `${s.label} · ${s.cpus} CPU · ${s.memoryMb / 1024} GB memory` }))} />
      </div>
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-xs font-medium">Internet</div>
          <div className="text-xs text-muted-foreground">Agents can install packages and load web pages.</div>
        </div>
        <Switch checked={computer.internet} onCheckedChange={(on) => save({ internet: on })} aria-label="Internet" />
      </div>
      <div className="space-y-2">
        <div>
          <div className="text-xs font-medium">Files</div>
          <div className="text-xs text-muted-foreground">From your <Link to="/data" className="underline underline-offset-2 hover:text-foreground">Data</Link>, put in every run's computer, in files/ of the run's folder.</div>
        </div>
        {computer.files.map((f) => (
          <div key={f.id} className={cn(rowBox, 'flex items-center gap-1.5')}>
            <span className="min-w-0 flex-1 truncate text-sm" title={f.name}>{f.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{fileSize(f.size)}</span>
            <Remove label={`Remove ${f.name}`} onClick={() => save({ files: computer.files.filter((x) => x.id !== f.id) })} />
          </div>
        ))}
        {!live && <p className="text-xs text-muted-foreground">Files can be added once this server has a VM service.</p>}
        {live && <div className="flex flex-wrap gap-2">
          {/* Opened: Data as it is now (files may have been added on the Data page since). */}
          <Popover open={picking} onOpenChange={(o) => { setPicking(o); if (o) void data.refetch(); else setQ('') }}>
            <PopoverTrigger render={<Button type="button" variant="outline" size="sm" disabled={!canEdit} />}>
              <Database className="size-3.5" />Add from Data
            </PopoverTrigger>
            <PopoverContent className="w-72 p-0" align="start">
              <Command shouldFilter={false}>
                <CommandInput placeholder="Search your Data…" value={q} onValueChange={setQ} />
                <CommandList>
                  <CommandEmpty>{data.isPending ? 'Loading your Data…' : data.isError ? (data.error as Error).message : (data.data?.files.length ?? 0) > computer.files.length || q ? 'No file by that name.' : 'Every file in your Data is here. Upload more.'}</CommandEmpty>
                  {pickable.length > 0 && (
                    <CommandGroup>
                      {pickable.map((f) => (
                        <CommandItem key={f.id} value={f.id} onSelect={() => save({ files: [...computer.files, asFile(f)] })}>
                          <span className="min-w-0 flex-1 truncate">{f.name}</span>
                          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{fileSize(f.size)}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  )}
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          <label className={cn('inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-input px-3 text-sm hover:bg-muted', (busy || !canEdit) && 'pointer-events-none opacity-60')}>
            <Upload className="size-3.5" />{busy ? 'Uploading…' : 'Upload files'}
            <input type="file" multiple className="hidden" disabled={busy || !canEdit} onChange={async (e) => {
              const chosen = [...(e.target.files ?? [])]
              e.target.value = ''
              if (!chosen.length) return
              setBusy(true)
              try {
                // Into Data first (the person's, for any workflow), then into this workflow's computer.
                const added = await addToData(chosen)
                save({ files: [...computer.files, ...added.map(asFile)] })
              } catch (err) {
                toast.error((err as Error).message)
              } finally {
                setBusy(false)
                void queryClient.invalidateQueries({ queryKey: ['data'] })
              }
            }} />
          </label>
        </div>}
      </div>
      <div className="space-y-1.5">
        <div className="text-xs font-medium">Running now</div>
        {running.length ? running.map((r) => (
          <div key={r.runId} className={cn(rowBox, 'space-y-0.5')}>
            <div className="flex items-center gap-1.5 text-sm"><Status status="running" /><span className="truncate">{r.name}</span></div>
            <div className="text-xs text-muted-foreground">Run {r.runId} · {r.provider} · made {ago(r.createdAt)}{r.generation > 1 ? ` · made again ${r.generation - 1}×` : ''}</div>
          </div>
        )) : <p className="text-xs text-muted-foreground">No run has a computer now.</p>}
      </div>
    </fieldset>
  )
}

type Pause = { response?: { responseStructure?: Array<{ name: string; type: string; value: unknown }>; inputFormat?: Array<{ name: string; label?: string; type: string; description?: string; placeholder?: string; value?: unknown; required?: boolean }> } }

/** A run waiting at a Human block: its Display Data, and its Resume Form to fill in (each value sent with its field's type). */
function HumanForm({ pause, onResume }: { pause: Pause; onResume: (values: Record<string, unknown>) => void }) {
  const fields = pause.response?.inputFormat ?? []
  const [form, setForm] = useState<Record<string, unknown>>(() => Object.fromEntries(fields.map((f) => [f.name, f.value ?? (f.type === 'boolean' ? false : '')])))
  const typed = (f: (typeof fields)[number], v: unknown) => {
    if (f.type === 'number') return v === '' ? null : Number(v)
    if (f.type === 'object' || f.type === 'array') {
      try {
        return typeof v === 'string' && v.trim() ? JSON.parse(v) : v
      } catch {
        return v
      }
    }
    return v
  }
  return (
    <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-2 dark:bg-amber-950/30">
      <div className="text-sm font-medium">Waiting for you</div>
      {(pause.response?.responseStructure ?? []).map((r) => (
        <div key={r.name}>
          <div className="text-xs text-muted-foreground">{r.name}</div>
          <ValueBox value={r.value} className="max-h-60 overflow-auto" />
        </div>
      ))}
      {fields.map((f) => (
        <div key={f.name}>
          <Label required={f.required}>{f.label ?? f.name}</Label>
          {f.type === 'boolean' ? (
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!form[f.name]} onChange={(e) => setForm((x) => ({ ...x, [f.name]: e.target.checked }))} />{f.description ?? 'Yes'}</label>
          ) : (
            <Input type={f.type === 'number' ? 'number' : 'text'} value={text(form[f.name])} onChange={(e) => setForm((x) => ({ ...x, [f.name]: e.target.value }))} placeholder={f.placeholder ?? f.description ?? f.type} className="h-8 text-sm" />
          )}
        </div>
      ))}
      <Button size="sm" onClick={() => onResume(Object.fromEntries(fields.map((f) => [f.name, typed(f, form[f.name])])))}>Submit</Button>
    </div>
  )
}

/** What the page knows of the space for the fields that pick from it: its other workflows, its skills. */
type PageData = { workflows: WorkflowData['workflows']; skills: WorkflowData['skills']; items: NonNullable<WorkflowData['items']>; webhooks: Record<string, string>; appTriggers: Record<string, { trigger_id: string | null; error: string | null } | null>; spaceId: string; itemId: string; refresh: () => void }

/** Sim's skill-input: this space's own skills the agent may load, and a new one made here (Artifacts' built-in skills are internal: not shown). */
function SkillsInput({ value, onChange, page }: { value: unknown; onChange: (v: SkillChoice[]) => void; page: PageData }) {
  const list = skillsOf(value)
  const [making, setMaking] = useState(false)
  const [draft, setDraft] = useState({ name: '', description: '', content: '' })
  const left = page.skills.filter((s) => !s.builtin && !list.some((c) => c.skillId === s.id))
  return (
    <div className="space-y-2">
      {list.map((c) => {
        const s = page.skills.find((x) => x.id === c.skillId)
        return (
          <div key={c.skillId} className={cn(rowBox, 'flex items-start gap-1.5')}>
            <span className="min-w-0 flex-1"><span className="block font-mono text-xs font-medium">{s?.name ?? c.name ?? c.skillId}</span><span className="block text-xs text-muted-foreground">{s?.description ?? 'Not in this space any more'}</span></span>
            <Remove label="Remove skill" onClick={() => onChange(list.filter((x) => x.skillId !== c.skillId))} />
          </div>
        )
      })}
      {left.length > 0 && (
        <Pick value="" placeholder="Add a skill of this space…" onChange={(id) => { const s = page.skills.find((x) => x.id === id); if (s) onChange([...list, { skillId: s.id, name: s.name }]) }} options={left.map((s) => ({ id: s.id, label: s.name }))} />
      )}
      {making ? (
        <div className={rowBox}>
          <Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="name, e.g. lead-scoring-rubric" className="h-8 font-mono text-xs" />
          <Input value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="What it does and when to use it" className="h-8 text-sm" />
          <Textarea value={draft.content} onChange={(e) => setDraft({ ...draft, content: e.target.value })} placeholder="The instructions (Markdown), or paste a whole SKILL.md" className="min-h-28 font-mono text-xs" />
          <div className="flex gap-1.5">
            <Button size="sm" onClick={() => api.post<{ id: string; name: string }>(`/items/${page.itemId}/workflow/skills`, { ...(draft.name ? { name: draft.name } : {}), ...(draft.description ? { description: draft.description } : {}), content: draft.content }).then((s) => { onChange([...list, { skillId: s.id, name: s.name }]); setMaking(false); setDraft({ name: '', description: '', content: '' }); page.refresh() }).catch((err) => toast.error((err as Error).message))}>Save skill</Button>
            <Button size="sm" variant="ghost" onClick={() => setMaking(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <Button variant="outline" size="sm" onClick={() => setMaking(true)}><Plus className="size-3.5" />New skill</Button>
      )}
    </div>
  )
}

/** Sim's file-upload (basic) and its reference field (advanced): files of this space, or an earlier block's files. */
function FilesInput({ value, onChange, page }: { value: unknown; onChange: (v: unknown) => void; page: PageData }) {
  const files = Array.isArray(value) ? (value as FileRef[]) : []
  const [busy, setBusy] = useState(false)
  // An earlier block's files: picked from its values, as a chip; "Upload instead" goes back to files of this space.
  if (typeof value === 'string')
    return (
      <div className="space-y-1.5">
        <ValueText value={value} onSave={(v) => onChange(v.trim() ? v : [])} placeholder="Pick an earlier block's files with { }" label="Files" />
        <Button variant="ghost" size="sm" onClick={() => onChange([])}>Upload instead</Button>
      </div>
    )
  return (
    <div className="space-y-2">
      {files.map((f) => (
        <div key={f.id} className={cn(rowBox, 'flex items-center gap-1.5')}>
          <span className="min-w-0 flex-1 truncate text-sm">{f.name}</span>
          <span className="shrink-0 text-xs text-muted-foreground">{Math.max(1, Math.round(f.size / 1024))} KB</span>
          <Remove label={`Remove ${f.name}`} onClick={() => onChange(files.filter((x) => x.id !== f.id))} />
        </div>
      ))}
      <div className="flex flex-wrap gap-1.5">
        <label className={cn('inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-input px-3 text-sm hover:bg-muted', busy && 'opacity-60')}>
          <Plus className="size-3.5" />{busy ? 'Uploading…' : 'Upload'}
          <input type="file" multiple className="hidden" disabled={busy} onChange={async (e) => {
            const chosen = [...(e.target.files ?? [])]
            e.target.value = ''
            setBusy(true)
            try {
              const added: FileRef[] = []
              for (const file of chosen) {
                const form = new FormData()
                form.append('file', file)
                added.push(await api.post<FileRef>(`/spaces/${page.spaceId}/files`, form))
              }
              onChange([...files, ...added])
            } catch (err) {
              toast.error((err as Error).message)
            } finally {
              setBusy(false)
            }
          }} />
        </label>
        <Button variant="ghost" size="sm" onClick={() => onChange('')}>Use an earlier block's files</Button>
      </div>
    </div>
  )
}

/** Sim's model-fallback-list: the models tried, in order, when the block's own fails. */
function FallbacksInput({ value, onChange }: { value: unknown; onChange: (v: string[]) => void }) {
  const chosen = Array.isArray(value) ? (value as string[]) : []
  return (
    <div className="space-y-1">
      {FALLBACK_MODELS.map((m) => (
        <label key={m.id} className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={chosen.includes(m.id)} onChange={(e) => onChange(e.target.checked ? [...chosen, m.id] : chosen.filter((x) => x !== m.id))} />{m.label}
        </label>
      ))}
    </div>
  )
}

/** Sim's input-mapping: a value for each of the child workflow's Start inputs. */
function InputMapping({ value, onChange, inputs }: { value: unknown; onChange: (v: Record<string, unknown>) => void; inputs: Array<{ name: string; type: string }> }) {
  const map = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
  if (!inputs.length) return <p className="text-xs text-muted-foreground">The chosen workflow's Start block has no inputs.</p>
  return (
    <div className="space-y-1.5">
      {inputs.map((f) => (
        <div key={f.name}>
          <div className="mb-0.5 text-xs font-medium">{f.name} <span className="font-normal text-muted-foreground">{fieldTypeLabel(f.type).toLowerCase()}</span></div>
          <ValueText value={text(map[f.name])} onSave={(v) => onChange({ ...map, [f.name]: v })} placeholder="Type it, or pick one with { }" label={f.name} />
        </div>
      ))}
    </div>
  )
}

/** One field of the side panel, by its Sim type. */
function Field({ block, sub, values, change, variables, page }: { block: Block; sub: SubBlockConfig; values: Record<string, unknown>; change: (id: string, v: unknown) => void; variables: WorkflowVariable[]; page: PageData }) {
  const v = values[sub.id]
  const set = (x: unknown) => change(sub.id, x)
  if (block.type === 'app' && sub.id === 'app') return <AppField block={block} sub={sub} values={values} change={change} page={page} />
  switch (sub.type) {
    case 'short-input':
      // Sim's readOnly field with its copy button; the Webhook Trigger's shows the block's URL.
      if (sub.useWebhookUrl || sub.readOnly) return <ShownValue value={sub.useWebhookUrl ? (page.webhooks[block.id] ?? '') : text(v)} placeholder={sub.placeholder} copy={sub.showCopyButton} />
      // A setting that holds a value from an earlier block (an agent may write one): its chip.
      if (!sub.password && HAS_TAG.test(text(v))) return <ValueText value={text(v)} onSave={set} placeholder={sub.placeholder} label={sub.title} />
      return <Saved value={text(v)} onSave={set} placeholder={sub.placeholder} type={sub.password ? 'password' : undefined} />
    case 'app-event':
    case 'app-event-config':
    case 'app-picks':
      return <AppField block={block} sub={sub} values={values} change={change} page={page} />
    case 'text':
      // Sim's text field: the block's own words (a trigger's setup steps, as HTML), not a value.
      return <div className="space-y-1 text-xs leading-relaxed text-muted-foreground [&_strong]:font-medium [&_strong]:text-foreground" dangerouslySetInnerHTML={{ __html: String(sub.defaultValue ?? '') }} />
    case 'long-input':
      // A note is only words; every other long text (a task, a router's context, what is evaluated) can hold values.
      if (block.type === 'note') return <Saved value={text(v)} onSave={set} placeholder={sub.placeholder} multiline rows={sub.rows} />
      return <ValueText value={text(v)} onSave={set} placeholder={sub.placeholder} multiline label={sub.title} />
    case 'code':
      if (block.type === 'agent' && sub.id === 'responseFormat') return <AnswerFieldsInput value={v} onChange={set} />
      if (block.type === 'generic_webhook') return <BodyInput value={v} onChange={set} />
      // Other code fields: JSON (a Response's data) is edited as JSON and stored as it; other code as its text.
      if (sub.language === 'json') return <JsonCodeInput value={v} onChange={set} placeholder={sub.placeholder} label={sub.title} tags />
      return <ValueText value={text(v)} onSave={set} placeholder={sub.placeholder} multiline mono label={sub.title} />
    case 'time-input':
      return <Saved value={text(v)} onSave={set} type="time" />
    case 'dropdown':
    case 'combobox':
      return (
        <Pick value={text(v)} placeholder={sub.placeholder ?? 'Select…'} onChange={set} options={optionsOf(sub, values).map((o) => ({ id: o.id, label: o.label }))} />
      )
    case 'switch':
      return <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!v} onChange={(e) => set(e.target.checked)} />{sub.title}</label>
    case 'slider':
      return (
        <div className="flex items-center gap-2">
          <input type="range" className="flex-1" min={sub.min ?? 0} max={sub.max ?? 1} step={sub.step ?? 0.1} value={Number(v ?? sub.defaultValue ?? 0)} onChange={(e) => set(Number(e.target.value))} />
          <span className="w-8 text-right text-xs tabular-nums">{Number(v ?? sub.defaultValue ?? 0)}</span>
        </div>
      )
    case 'artifact-input':
      return <ArtifactsInput value={v} onChange={set} page={page} />
    case 'skill-input':
      return <SkillsInput value={v} onChange={set} page={page} />
    case 'file-upload':
      return <FilesInput value={v} onChange={set} page={page} />
    case 'model-fallback-list':
      return <FallbacksInput value={v} onChange={set} />
    case 'workflow-selector':
      return (
        <Pick value={text(v)} placeholder={page.workflows.length ? 'Choose a workflow…' : 'No other workflows in this space'} onChange={set} options={page.workflows.map((w) => ({ id: w.id, label: w.title }))} />
      )
    case 'input-mapping':
      return <InputMapping value={v} onChange={set} inputs={page.workflows.find((w) => w.id === values.workflowId)?.inputs ?? []} />
    case 'condition-input':
      return <ConditionsInput blockId={block.id} value={v} onChange={set} />
    case 'router-input':
      return <RoutesInput blockId={block.id} value={v} onChange={set} />
    case 'input-format':
      return <FieldsInput value={v} onChange={set} kind="inputs" />
    case 'response-format':
      return <FieldsInput value={v} onChange={set} kind="data" />
    case 'variables-input': {
      // Sim's variables-input: each row picks one of the workflow's variables and sets its value.
      const list = assignmentsOf(v)
      const setA = (i: number, patch: Record<string, unknown>) => set(list.map((a, k) => (k === i ? { ...a, ...patch } : a)))
      return (
        <div className="space-y-2">
          {list.map((a, i) => (
            <div key={a.id ?? i} className={rowBox}>
              <div className="flex gap-1.5">
                <Pick value={a.variableName} placeholder={variables.length ? 'Choose a variable…' : 'Add variables in the Variables tab'} onChange={(name) => { const w = variables.find((x) => x.name === name); setA(i, { variableName: name, variableId: w?.id, type: w?.type ?? 'plain' }) }} options={variables.map((w) => ({ id: w.name, label: `${w.name} (${VARIABLE_TYPE_LABEL[w.type] ?? w.type})` }))} />
                <Remove label="Remove" onClick={() => set(list.filter((_, k) => k !== i))} />
              </div>
              <ValueText value={a.value} onSave={(value) => setA(i, { value })} placeholder="New value: type it, or pick one with { }" label={`${a.variableName || 'Variable'} value`} />
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => set([...list, { id: crypto.randomUUID(), variableName: '', type: 'plain', value: '', isExisting: true }])}><Plus className="size-3.5" />Add assignment</Button>
        </div>
      )
    }
    case 'eval-input': {
      const list = metricsOf(v)
      const setM = (i: number, patch: Record<string, unknown>) => set(list.map((m, k) => (k === i ? { ...m, ...patch } : m)))
      return (
        <div className="space-y-2">
          {list.map((m, i) => (
            <div key={m.id ?? i} className={rowBox}>
              <div className="flex gap-1.5">
                <Saved value={m.name} onSave={(name) => setM(i, { name })} placeholder="Metric name" />
                <Remove label="Remove metric" onClick={() => set(list.filter((_, k) => k !== i))} />
              </div>
              <Saved value={m.description ?? ''} onSave={(description) => setM(i, { description })} placeholder="What it measures" />
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                Range <Saved value={String(m.range?.min ?? 0)} onSave={(x) => setM(i, { range: { ...m.range, min: Number(x) } })} /> to <Saved value={String(m.range?.max ?? 10)} onSave={(x) => setM(i, { range: { ...m.range, max: Number(x) } })} />
              </div>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => set([...list, { id: crypto.randomUUID(), name: '', description: '', range: { min: 0, max: 10 } }])}><Plus className="size-3.5" />Add metric</Button>
        </div>
      )
    }
    default:
      return null
  }
}

/** A block's fields by their titles, to name what it was given. */
function fieldTitles(config: ReturnType<typeof getBlock>): Record<string, string> {
  return Object.fromEntries((config?.subBlocks ?? []).filter((x) => x.title).map((x) => [x.id, x.title!]))
}
/** What a block was given, as people set it: only the fields they see (not hidden ones, nor those only agents set). */
function shownInput(config: ReturnType<typeof getBlock>, input: unknown): unknown {
  if (!config || !input || typeof input !== 'object' || Array.isArray(input)) return input
  const shown = new Set(config.subBlocks.filter((x) => !x.hidden && !x.agentOnly && x.type !== 'text').map((x) => x.id))
  return Object.fromEntries(Object.entries(input as Record<string, unknown>).filter(([k, v]) => shown.has(k) && v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)))
}

/** Who or what started a run, in words: "By hand", "Schedule", "Webhook", "Google Sheets event"… */
function startedBy(by: string) {
  const s = by.replace(/\s*\(by hand\)$/, '')
  const hand = by.endsWith('(by hand)')
  const words = s === 'schedule' ? 'Schedule' : s === 'webhook' ? 'Webhook' : s === 'rss' ? 'RSS feed' : /event$/.test(s) ? `${appName(s.replace(/ event$/, ''))} event` : s.replace(/^./, (c) => c.toUpperCase())
  return hand ? `${words} · by hand` : words
}
const RUN_WORDS: Record<WorkflowRun['status'], string> = { running: 'Running', paused: 'Waiting for a person', done: 'Done', failed: 'Failed' }

/** The workflow's runs, newest first: one opens to what it gave, block by block; the canvas shows the run that is open. */
function RunsTab({ d, shown, show }: { d: WorkflowData; shown: WorkflowRun | undefined; show: (id: string) => void }) {
  const [open, setOpen] = useState<string | null>(null)
  const run = open ? d.runs.find((r) => r.id === open) : undefined
  if (run) return <RunDetail d={d} run={run} back={() => setOpen(null)} />
  if (!d.runs.length) return <div className="p-4 text-sm text-muted-foreground">No runs yet. Press Run to start one.</div>
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-2">
      {d.runs.map((r) => (
        <button
          key={r.id}
          type="button"
          onClick={() => { show(r.id); setOpen(r.id) }}
          className={cn('flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted', shown?.id === r.id && 'bg-muted/60')}
        >
          <Status status={r.status} />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-1.5 text-sm">
              <span className="font-medium">{RUN_WORDS[r.status]}</span>
              <span className="text-xs text-muted-foreground" title={new Date(r.started_at).toLocaleString()}>{ago(r.started_at)}</span>
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {startedBy(r.started_by)}
              {r.only_block ? ` · only ${d.blocks[r.only_block]?.name ?? r.only_block}` : ''}
              {r.error ? ` · ${r.error}` : ''}
            </span>
          </span>
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{took(r.started_at, r.ended_at ?? undefined)}</span>
          <ChevronDown className="size-3.5 shrink-0 -rotate-90 text-muted-foreground" />
        </button>
      ))}
    </div>
  )
}

/** One run: how it went, its result, and each block in the order it ran, opened to what it gave. */
function RunDetail({ d, run, back }: { d: WorkflowData; run: WorkflowRun; back: () => void }) {
  const [openBlock, setOpenBlock] = useState<string | null>(null)
  const ran = Object.entries(run.blocks).filter(([, b]) => b.status !== 'skipped').sort(([, a], [, b]) => (a.started_at ?? Infinity) - (b.started_at ?? Infinity))
  const skipped = Object.entries(run.blocks).filter(([, b]) => b.status === 'skipped')
  // The result is what the block it came from gave (a Response block's data): that block's output, kept whole field by field.
  const from = run.result_block ? d.blocks[run.result_block] : undefined
  const given = run.result_block ? run.blocks[run.result_block]?.output : undefined
  const result = given ? (from?.type === 'response' ? given.data : given) : run.output
  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
      <button type="button" onClick={back} className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
        <ChevronDown className="size-3.5 rotate-90" />All runs
      </button>
      <div>
        <div className="flex items-center gap-2">
          <Status status={run.status} />
          <span className="text-sm font-medium">{RUN_WORDS[run.status]}</span>
          <span className="ml-auto text-xs text-muted-foreground tabular-nums">{took(run.started_at, run.ended_at ?? undefined)}</span>
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">{startedBy(run.started_by)} · {new Date(run.started_at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>
        {run.error && <p className="mt-2 rounded-md bg-red-50 px-2.5 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">{run.error}</p>}
      </div>
      {result !== null && result !== undefined && (
        <div>
          <Label>Result</Label>
          <ValueBox value={result} />
          {from && <p className="mt-1 text-xs text-muted-foreground">From {from.name}{from.type === 'response' ? ', which ended the run' : ', the last block to finish'}</p>}
        </div>
      )}
      <div>
        <Label>Blocks</Label>
        <div className="divide-y rounded-lg border">
          {ran.map(([id, b]) => {
            const block = d.blocks[id]
            const config = block && getBlock(block.type)
            const opened = openBlock === id
            return (
              <div key={id}>
                <button type="button" onClick={() => setOpenBlock(opened ? null : id)} className="flex w-full items-center gap-2 px-2.5 py-2 text-left hover:bg-muted/50">
                  {config ? <BlockGlyph icon={config.icon} color={config.bgColor} app={block.type === 'app' && typeof valuesOf(block).app === 'string' ? String(valuesOf(block).app) : undefined} size="sm" /> : <span className="size-4" />}
                  <span className="min-w-0 flex-1 truncate text-sm">{block?.name ?? id}</span>
                  <Status status={b.status} />
                  <span className="w-10 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{took(b.started_at, b.ended_at)}</span>
                  <ChevronDown className={cn('size-3.5 shrink-0 text-muted-foreground transition-transform', !opened && '-rotate-90')} />
                </button>
                {opened && (
                  <div className="space-y-2 px-2.5 pb-2.5">
                    {b.error && <p className="rounded-md bg-red-50 px-2.5 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">{b.error}</p>}
                    {b.output && Object.keys(b.output).length > 0 ? <ValueBox value={b.output} /> : !b.error && <p className="text-xs text-muted-foreground">{b.status === 'running' ? 'Still running.' : b.status === 'waiting' ? 'Waiting for a person: open the block to answer.' : 'It gave nothing.'}</p>}
                  </div>
                )}
              </div>
            )
          })}
        </div>
        {skipped.length > 0 && <p className="mt-1.5 text-xs text-muted-foreground">Not on the path taken: {skipped.map(([id]) => d.blocks[id]?.name ?? id).join(', ')}</p>}
      </div>
    </div>
  )
}

/**
 * A field's hint for people, where the block's own (shared with agents, who write tags) speaks of
 * tags or JSON: people pick values from a list and fill in rows instead.
 */
const PEOPLE_HINT: Record<string, string> = {
  'agent.responseFormat': 'The fields the agent answers with. Later blocks pick them from their list of values. No fields: the agent answers in text.',
  'agent.files': 'Pictures, PDFs and text files the agent reads with its task: upload them, or use files from an earlier block.',
  'human_in_the_loop.builderData': 'What the person sees while the run waits for them: a name and a value for each.',
  'variables.variables': "Each row gives one of the workflow's variables a new value for the rest of this run.",
  'response.builderData': 'The fields the workflow answers with: a name, a type and a value for each.',
  'response.data': 'The answer as JSON. Insert values from earlier blocks with { }.',
  'generic_webhook.responseBody': 'What the caller gets back. Leave it empty for no body.',
  'generic_webhook.inputFormat': 'The fields the webhook expects (optional): later blocks pick them from their list of values. Pick Files for file uploads.',
  'workflow_input.inputMapping': "A value for each input of the chosen workflow's Start block.",
}

/** The JSON tab: the workflow as the engine runs it (its saved JSON, as loaded), to read or copy whole. */
function JsonTab({ document }: { document: WorkflowData['document'] }) {
  const text = useMemo(() => JSON.stringify(document ?? null, null, 2), [document])
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <p className="min-w-0 flex-1 text-xs text-muted-foreground">The workflow as it is saved: the JSON the engine runs.</p>
        <Button variant="outline" size="sm" disabled={!document} onClick={() => { void navigator.clipboard.writeText(text); toast('Copied') }}><Copy className="size-3.5" /> Copy</Button>
      </div>
      {/* In the panel's own width: long lines wrap (a long string breaks anywhere) rather than widening it. */}
      <pre className="min-h-0 flex-1 overflow-y-auto p-3 font-mono text-[11px] leading-5 whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]">{text}</pre>
    </div>
  )
}

/** The panel beside the canvas, as Sim's: Editor (the selected block's fields) and Toolbar (the blocks to add), Variables, Runs, JSON and VM (the runs' computer). */
function Panel({ d, revision, block, run, showRun, canEdit, send, add, close, runOnly, runFrom, scheduleNext, itemId, spaceId }: { d: WorkflowData; revision: number; block: Block | undefined; run: WorkflowRun | undefined; showRun: (id: string) => void; canEdit: boolean; send: (ops: Op[]) => void; add: (type: string, values?: Record<string, unknown>) => void; close: () => void; runOnly: (id: string) => void; runFrom: (id: string) => void; scheduleNext: string | null; itemId: string; spaceId: string }) {
  const [tab, setTab] = useState<'editor' | 'toolbar' | 'variables' | 'runs' | 'json' | 'vm'>(block ? 'editor' : 'toolbar')
  const [advanced, setAdvanced] = useState(false)
  useEffect(() => setTab(block ? 'editor' : 'toolbar'), [block?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const config = block && getBlock(block.type)
  const values = block ? valuesOf(block) : {}
  const state = block && run?.blocks[block.id]
  const waiting = state?.status === 'waiting' && run ? (state.output as Pause | undefined) : undefined
  const variables = Object.values(d.variables ?? {})
  // What the block's fields can pick: the blocks connected before it and the workflow's variables.
  const scope = useMemo(() => (block ? valueScope(d, block.id, canEdit, revision) : null), [d, block, canEdit, revision])
  // The space's items (and its other workflows), for links in a run's values to show as their badges.
  const spaceItems = useMemo(() => new Map([...(d.items ?? []).map((i) => [i.id, { title: i.title, type: i.type }] as const), ...(d.workflows ?? []).map((w) => [w.id, { title: w.title, type: 'workflow' }] as const)]), [d.items, d.workflows])
  const queryClient = useQueryClient()
  const page: PageData = { workflows: d.workflows ?? [], skills: d.skills ?? [], items: d.items ?? [], webhooks: d.webhooks ?? {}, appTriggers: d.appTriggers ?? {}, spaceId, itemId, refresh: () => void queryClient.invalidateQueries({ queryKey: ['workflow', itemId] }) }
  return (
    <SpaceItems.Provider value={spaceItems}>
    <aside className="flex w-[360px] shrink-0 flex-col border-l border-border bg-background">
      {/* Six tabs and the close button fit the panel's width, a block selected and a run count included. */}
      <div className="flex items-center gap-1 border-b border-border px-1 py-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-0.5">
          {(['editor', 'toolbar', 'variables', 'runs', 'json', 'vm'] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={cn('flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-xs capitalize', tab === t ? 'bg-muted font-medium' : 'text-muted-foreground hover:text-foreground')}>
              {t === 'json' ? 'JSON' : t === 'vm' ? 'VM' : t}
              {t === 'runs' && d.runs.length > 0 && <span className="rounded-full bg-muted-foreground/15 px-1 text-[10px] leading-4 font-medium tabular-nums">{d.runs.length}</span>}
            </button>
          ))}
        </div>
        {block && <Button variant="ghost" size="icon-sm" className="shrink-0" aria-label="Close" onClick={close}><X className="size-3.5" /></Button>}
      </div>
      {tab === 'vm' ? (
        <VmTab d={d} canEdit={canEdit} send={send} />
      ) : tab === 'json' ? (
        <JsonTab document={d.document} />
      ) : tab === 'runs' ? (
        <RunsTab d={d} shown={run} show={showRun} />
      ) : tab === 'variables' ? (
        <VariablesTab variables={variables} canEdit={canEdit} send={send} />
      ) : tab === 'toolbar' ? (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
          {(['triggers', 'blocks'] as const).map((cat) => (
            <div key={cat}>
              <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">{cat === 'triggers' ? 'Triggers' : 'Blocks'}</div>
              <div className="space-y-1">
                {BLOCKS.filter((b) => b.category === cat && !b.hideFromToolbar && b.type !== 'app').sort(cat === 'triggers' ? byTriggerOrder : () => 0).map((b) => {
                  const taken = (b.type === 'start_trigger' || b.type === 'schedule') && Object.values(d.blocks).some((x) => x.type === b.type)
                  return (
                    <button key={b.type} type="button" disabled={!canEdit || taken} onClick={() => add(b.type)} className="group flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-muted disabled:cursor-default disabled:hover:bg-transparent">
                      <BlockGlyph icon={b.icon} color={b.bgColor} size="lg" className={cn(taken && 'opacity-50')} />
                      <span className={cn('min-w-0 flex-1', taken && 'opacity-60')}>
                        <span className="block text-sm font-medium">{b.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">{b.description}</span>
                      </span>
                      {taken && <span className="shrink-0 rounded-full border px-1.5 py-px text-[10.5px] font-medium text-muted-foreground">Added</span>}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
          <div>
            <div className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">Apps</div>
            <button type="button" disabled={!canEdit} onClick={() => add('app')} className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left hover:bg-muted disabled:opacity-50">
              <BlockGlyph icon={getBlock('app')!.icon} color={getBlock('app')!.bgColor} size="lg" />
              <span className="min-w-0">
                <span className="block text-sm font-medium">App</span>
                <span className="block truncate text-xs text-muted-foreground">{getBlock('app')!.description}</span>
              </span>
            </button>
          </div>
        </div>
      ) : !block || !config ? (
        <div className="p-4 text-sm text-muted-foreground">Select a block to edit it.</div>
      ) : (
        // Keyed by the block: each block's fields start from its own values, none carried over from the block shown before.
        <fieldset key={block.id} disabled={!canEdit} className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden p-3">
          <div className="flex items-center gap-2">
            <BlockGlyph icon={config.icon} color={config.bgColor} app={block.type === 'app' && typeof values.app === 'string' && values.app ? values.app : undefined} />
            <Saved value={block.name} onSave={(name) => send([{ op: 'change_block', id: block.id, fields: { name } }])} />
            {canEdit && config.category !== 'triggers' && block.type !== 'note' && <Button variant="ghost" size="icon-sm" title="Run this block" aria-label="Run this block" onClick={() => runOnly(block.id)}><Play className="size-3.5" /></Button>}
            {canEdit && config.category === 'triggers' && (block.type !== 'app' || appHasEvent(values)) && <Button variant="ghost" size="icon-sm" title="Run the workflow from here" aria-label="Run the workflow from here" onClick={() => runFrom(block.id)}><Play className="size-3.5" /></Button>}
            {canEdit && <Button variant="ghost" size="icon-sm" aria-label="Delete block" onClick={() => { close(); send([{ op: 'delete_block', id: block.id }]) }}><Trash2 className="size-3.5" /></Button>}
          </div>
          <p className="text-xs text-muted-foreground">{config.description}.</p>
          <ValueScopeContext.Provider value={scope!}>
            {visibleSubBlocks(config, values, advanced).map((sub) => {
              const hint = PEOPLE_HINT[`${block.type}.${sub.id}`] ?? sub.description
              return (
                <div key={sub.id}>
                  {sub.title && sub.type !== 'switch' && <Label required={isRequired(sub, values)}>{sub.title}</Label>}
                  {sub.type === 'schedule-info' ? (
                    <p className="text-sm text-muted-foreground">{scheduleNext ? `Next run: ${scheduleNext}` : 'Saved schedules show their next run here.'}</p>
                  ) : (
                    <Field block={block} sub={sub} values={values} variables={variables} page={page} change={(id, v) => send([block.type === 'app' && id === 'app' ? pickApp(Object.values(d.blocks), block, String(v)) : { op: 'change_block', id: block.id, fields: { values: { [id]: v } } }])} />
                  )}
                  {hint && sub.type !== 'schedule-info' && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
                </div>
              )
            })}
          </ValueScopeContext.Provider>
          {config.subBlocks.some((s) => s.mode === 'advanced') && (
            <button type="button" className="text-xs font-medium text-muted-foreground hover:text-foreground" onClick={() => setAdvanced((a) => !a)}>{advanced ? 'Hide advanced' : 'Show advanced'}</button>
          )}
          {waiting && run && <HumanForm key={run.id} pause={waiting} onResume={(values) => void api.post(`/items/${itemId}/workflow/resume`, { run_id: run.id, block_id: block.id, values }).catch((err) => toast.error((err as Error).message))} />}
          {state && !waiting && (
            <div>
              <Label>In the run shown</Label>
              <div className="mb-1.5 flex items-center gap-1.5 text-sm"><Status status={state.status} /><span className="capitalize">{state.status}</span><span className="text-xs text-muted-foreground">{took(state.started_at, state.ended_at)}</span></div>
              {state.error && <pre className="mb-1.5 whitespace-pre-wrap break-all rounded-md bg-red-50 p-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">{state.error}</pre>}
              {state.output && <><div className="mb-1 text-xs text-muted-foreground">What it gave</div><ValueBox value={state.output} className="mb-2" /></>}
              {state.input !== undefined && <><div className="mb-1 text-xs text-muted-foreground">What it was given (values filled in)</div><ValueBox value={shownInput(config, state.input)} labels={fieldTitles(config)} views={block.type === 'agent' ? { responseFormat: (v) => <FormatFields value={v} /> } : undefined} /></>}
            </div>
          )}
        </fieldset>
      )}
    </aside>
    </SpaceItems.Provider>
  )
}

function Canvas({ item, role, render, onReady, initialBlock, preview }: { item: Item; role: Role | null; render?: boolean; onReady?: () => void; initialBlock?: string; preview?: WorkflowData }) {
  const canEdit = atLeast(role, 'edit')
  const queryClient = useQueryClient()
  const key = useMemo(() => ['workflow', item.id], [item.id])
  const { data: fetched, dataUpdatedAt } = useQuery({ queryKey: key, queryFn: () => api.get<WorkflowData>(`/items/${item.id}/workflow`), enabled: !preview })
  // A template's workflow (the Templates page): given, not fetched, and only looked at.
  const d = preview ?? fetched
  // Edits sent and not yet answered: while any is, the workflow is fetched again only once they all are.
  const pending = useRef(0)
  const queue = useRef<Promise<void>>(Promise.resolve())
  useEffect(() => {
    if (!pending.current && !preview) void queryClient.invalidateQueries({ queryKey: key })
  }, [item.updated_at, queryClient, key, preview])
  /**
   * An edit: shown on the page at once (so the next edit builds on it, not on the workflow as last fetched),
   * sent after the edits made before it (so none overtakes another), and, once every edit sent is answered,
   * the workflow fetched again: what the server stored, or, for an edit it refused, what it had.
   */
  const send = useCallback(
    (ops: Op[]) => {
      void queryClient.cancelQueries({ queryKey: key })
      queryClient.setQueryData<WorkflowData>(key, (old) => (old ? applyLocally(old, ops) : old))
      pending.current++
      queue.current = queue.current
        .then(() => api.post(`/items/${item.id}/workflow/ops`, { ops }))
        .then(
          () => undefined,
          (err) => void toast.error((err as Error).message),
        )
        .finally(() => {
          if (--pending.current === 0) void queryClient.invalidateQueries({ queryKey: key })
        })
    },
    [item.id, queryClient, key],
  )

  const [selected, setSelected] = useState<string | null>(initialBlock ?? null)
  const [shownRun, setShownRun] = useState<string | null>(null)
  const run = d?.runs.find((r) => r.id === shownRun) ?? d?.runs[0]
  const active = d?.runs[0]?.status === 'running' || d?.runs[0]?.status === 'paused'
  const blocks = useMemo(() => Object.values(d?.blocks ?? {}), [d?.blocks])

  const built = useMemo(() => {
    const at = layout(blocks, d?.edges ?? [])
    return blocks.map((b): Node<{ block: Block }> => ({ id: b.id, type: 'workflowBlock', position: at.get(b.id)!, data: { block: b }, draggable: canEdit }))
  }, [blocks, d?.edges, canEdit])
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<{ block: Block }>>(built)
  useEffect(() => setNodes(built), [built, setNodes])
  const edges: Edge[] = useMemo(() => (d?.edges ?? []).map((e) => ({ id: e.id, source: e.source, target: e.target, sourceHandle: e.sourceHandle, targetHandle: 'target', type: 'workflowEdge', deletable: canEdit })), [d?.edges, canEdit])
  // The cards show values from other blocks in words: every block's, none red (the panel says which a block cannot read).
  const cardScope = useMemo(() => valueScope({ blocks: d?.blocks ?? {}, edges: d?.edges ?? [], variables: d?.variables ?? {} }, null, false), [d?.blocks, d?.edges, d?.variables])
  const workflowTitles = useMemo(() => Object.fromEntries((d?.workflows ?? []).map((w) => [w.id, w.title])), [d?.workflows])
  const ctx = useMemo<Ctx>(() => ({ runBlocks: run?.blocks ?? {}, running: !!active, selected, select: setSelected, canEdit, edges: d?.edges ?? [], send, webhooks: d?.webhooks ?? {}, scope: cardScope, workflowTitles }), [run, active, selected, canEdit, d?.edges, send, d?.webhooks, cardScope, workflowTitles])

  // For the server's screenshot (render_workflow): ready once the blocks are drawn and fitted in view.
  const drawn = nodes.length > 0
  const flow = useReactFlow()
  useEffect(() => {
    if (!onReady || !drawn) return
    // Every block in view (the cards are measured by then), then ready.
    const t = setTimeout(() => {
      void flow.fitView({ padding: 0.08, maxZoom: 1 })
      setTimeout(onReady, 500)
    }, 400)
    return () => clearTimeout(t)
  }, [onReady, drawn, flow])
  // A template's workflow: every block in view once drawn (fitView on the canvas runs before the blocks are there).
  useEffect(() => {
    if (!preview || !drawn) return
    const t = setTimeout(() => void flow.fitView({ padding: 0.12, maxZoom: 0.9 }), 300)
    return () => clearTimeout(t)
  }, [preview, drawn, flow])
  if (!d) return <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Loading…</div>
  const block = selected ? d.blocks[selected] : undefined
  /** Run by hand: the whole workflow (from Start, or its event trigger with a stand-in event), from one trigger, or one block alone. */
  const start = (o: { block?: string; trigger?: string } = {}) => api.post<WorkflowRun>(`/items/${item.id}/workflow/run`, o).then((r) => { setShownRun(r.id); return queryClient.invalidateQueries({ queryKey: key }) }).catch((err) => toast.error((err as Error).message))
  const add = (type: string, values?: Record<string, unknown>) => {
    const from = nodes.find((n) => n.id === selected)
    const id = `${type.replace(/_/g, '-')}-${Math.random().toString(36).slice(2, 8)}`
    const position = from ? { x: Math.round(from.position.x + CARD_W + 110), y: Math.round(from.position.y) } : { x: 40 + blocks.length * 30, y: 40 + blocks.length * 30 }
    const joins = from && getBlock(type)?.category !== 'triggers' && type !== 'note' && from.data.block.handles.includes('source')
    const name = type === 'app' && typeof values?.app === 'string' ? appName(values.app) : undefined
    send([{ op: 'add_block', block: { id, type, position, ...(values ? { values } : {}), ...(name ? { name } : {}) } }, ...(joins ? [{ op: 'add_edge' as const, edge: { source: from.id, target: id } }] : [])])
    setSelected(id)
  }
  const next = d.schedule && !d.schedule.paused ? new Date(d.schedule.next_run_at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit', month: 'short', day: 'numeric' }) : null
  // Run works from the Start block, or from an event trigger by hand (its newest event).
  const runnable = blocks.some((b) => b.type === 'start_trigger' || b.type === 'generic_webhook' || b.type === 'rss' || (b.type === 'app' && appHasEvent(valuesOf(b))))

  return (
    <WorkflowContext.Provider value={ctx}>
      <div className="flex h-full min-h-0">
        <div className="flex min-w-0 flex-1 flex-col">
          {/* The schedule, the last run and Run: in the space page's one row at the top (ItemBar). */}
          {!preview && <ItemBar itemId={item.id} className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-3">
            {d.schedule && (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {d.schedule.paused ? `Schedule paused${d.schedule.failures ? ` after ${d.schedule.failures} failed runs` : ''}` : `Next scheduled run ${next}`}
                {canEdit && <Button variant="ghost" size="sm" onClick={() => api.post(`/items/${item.id}/workflow/schedule`, { paused: !d.schedule!.paused }).then(() => queryClient.invalidateQueries({ queryKey: key })).catch((err) => toast.error((err as Error).message))}>{d.schedule.paused ? 'Resume' : 'Pause'}</Button>}
              </span>
            )}
            <div className="ml-auto flex items-center gap-2">
              {run && <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><Status status={run.status} />{run.status === 'running' ? 'Running' : run.status === 'paused' ? 'Waiting for a person' : `${run.status === 'done' ? 'Ran' : 'Failed'} ${ago(run.started_at)}`}</span>}
              {canEdit && (active
                ? <Button variant="outline" size="sm" onClick={() => api.post(`/items/${item.id}/workflow/stop`).catch((err) => toast.error((err as Error).message))}><Square className="size-3.5" />Stop</Button>
                : <Button size="sm" disabled={!runnable} title={runnable ? undefined : 'Add a Start block or an event to run it.'} onClick={() => start()}><Play className="size-3.5" />Run</Button>)}
            </div>
          </ItemBar>}
          <div className="sim-canvas relative min-h-0 flex-1 bg-[var(--bg)]">
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              onNodesChange={onNodesChange}
              onNodeDragStop={(_, n) => send([{ op: 'move', id: n.id, x: n.position.x, y: n.position.y }])}
              onNodeClick={(_, n) => !preview && setSelected(n.id)}
              onPaneClick={() => setSelected(null)}
              // An App with no event starts no run: its one edge goes into an Agent, which gets its tools.
              isValidConnection={(c) => { const from = d.blocks[c.source]; return !(from?.type === 'app' && !appHasEvent(valuesOf(from))) || d.blocks[c.target]?.type === 'agent' }}
              onConnect={(c: Connection) => { if (c.source && c.target && c.source !== c.target) send([{ op: 'add_edge', edge: { source: c.source, target: c.target, sourceHandle: normalizeCursorSourceHandleId(c.sourceHandle) ?? 'source' } }]) }}
              onEdgesDelete={(gone) => send(gone.map((e): Op => ({ op: 'delete_edge', id: e.id })))}
              onNodesDelete={(gone) => send(gone.map((n): Op => ({ op: 'delete_block', id: n.id })))}
              nodesConnectable={canEdit}
              deleteKeyCode={canEdit ? ['Backspace', 'Delete'] : null}
              connectionLineType={ConnectionLineType.SmoothStep}
              fitView
              fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
              minZoom={0.2}
              maxZoom={1.5}
              proOptions={{ hideAttribution: true }}
            >
              <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="var(--surface-6)" />
              <Controls showInteractive={false} />
            </ReactFlow>
          </div>
        </div>
        {!preview && (!render || block) && <Revision.Provider value={dataUpdatedAt}>
        <Panel d={d} revision={dataUpdatedAt} block={block} run={run} showRun={setShownRun} canEdit={canEdit} send={send} add={add} close={() => setSelected(null)} runOnly={(id) => void start({ block: id })} runFrom={(id) => void start({ trigger: id })} scheduleNext={next} itemId={item.id} spaceId={item.space_id} />
        </Revision.Provider>}
      </div>
    </WorkflowContext.Provider>
  )
}

/**
 * A workflow of Sim's blocks (shared/workflow-blocks), as Sim's editor shows one: the canvas with
 * Sim's own cards and edges (vendor/sim), and the panel beside it with an Editor tab (the selected
 * block's fields, drawn from its Sim definition) and a Toolbar tab (the blocks to add). Every change
 * is an operation the server applies and checks; a run is followed live, and a run waiting at a Human
 * block is answered in the panel.
 */
export function WorkflowView({ item, role, render, onReady, initialBlock }: { item: Item; role: Role | null; render?: boolean; onReady?: () => void; initialBlock?: string }) {
  return (
    <ReactFlowProvider>
      <Canvas item={item} role={role} render={render} onReady={onReady} initialBlock={initialBlock} />
    </ReactFlowProvider>
  )
}

/** A template's workflow, read-only: the canvas of the given workflow, with no panel, no runs and nothing to change. */
export function WorkflowPreview({ data }: { data: WorkflowData }) {
  const item = useMemo(() => ({ id: 'template-preview', space_id: '', updated_at: 0 }) as unknown as Item, [])
  return (
    <ReactFlowProvider>
      <Canvas item={item} role={null} preview={data} />
    </ReactFlowProvider>
  )
}
