/**
 * Diagrams: boxes and arrows — flowcharts, processes, system architecture, org charts, user journeys.
 * Nodes and edges live in the item's data; the browser lays them out (dagre) unless people placed them.
 * People move, rename, connect and delete on the canvas through small operations applied here, so an
 * agent's change and a person's never overwrite each other's whole diagram.
 */
import { HTTPException } from 'hono/http-exception'
import { nanoid } from 'nanoid'
import { type Item, setItemData } from '../spaces.ts'

export const SHAPES = ['box', 'rounded', 'pill', 'diamond', 'circle', 'cylinder', 'note'] as const
export const COLORS = ['default', 'blue', 'green', 'amber', 'red', 'violet', 'gray'] as const
export const DIRECTIONS = ['TB', 'LR', 'BT', 'RL'] as const

export type DiagramNode = {
  /** Its id, what edges and comments name: lowercase letters, digits, _ and - ("api", "user-db"). */
  id: string
  label: string
  shape: (typeof SHAPES)[number]
  /** A line under the label: "Postgres 16", "2 days". */
  description?: string
  color?: (typeof COLORS)[number]
  /** The group it is drawn inside, by group id. */
  group?: string
  /** Where people placed it; without, the layout places it. */
  x?: number
  y?: number
}
export type DiagramEdge = { id: string; from: string; to: string; label?: string; style?: 'solid' | 'dashed'; arrow?: 'end' | 'both' | 'none' }
export type DiagramGroup = { id: string; label: string }
export type DiagramData = { subtitle?: string; direction: (typeof DIRECTIONS)[number]; nodes: DiagramNode[]; edges: DiagramEdge[]; groups: DiagramGroup[] }

export const MAX_NODES = 120
export const MAX_EDGES = 240
const ID = /^[a-z0-9][a-z0-9_-]{0,39}$/
const bad = (message: string) => new HTTPException(400, { message })
const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : undefined)
const compact = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T
export const idFrom = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'node'

export function cleanNode(raw: Record<string, unknown>): DiagramNode {
  const label = str(raw.label, 80)
  if (!label) throw bad('Every node needs a label.')
  const id = str(raw.id, 40) ?? idFrom(label)
  if (!ID.test(id)) throw bad(`Node id "${id}" must be lowercase letters, digits, _ and -.`)
  const shape = (raw.shape ?? 'rounded') as DiagramNode['shape']
  if (!SHAPES.includes(shape)) throw bad(`Node "${label}" has shape "${String(raw.shape)}"; use one of ${SHAPES.join(', ')}.`)
  const color = raw.color === undefined ? undefined : (raw.color as DiagramNode['color'])
  if (color !== undefined && !COLORS.includes(color)) throw bad(`Node "${label}" has color "${String(raw.color)}"; use one of ${COLORS.join(', ')}.`)
  const x = num(raw.x)
  const y = num(raw.y)
  return compact({
    id,
    label,
    shape,
    description: str(raw.description, 160),
    color: color === 'default' ? undefined : color,
    group: str(raw.group, 40),
    ...(x !== undefined && y !== undefined ? { x, y } : {}),
  })
}

export function cleanEdge(raw: Record<string, unknown>, id = typeof raw.id === 'string' && raw.id ? raw.id : `e_${nanoid(8)}`): DiagramEdge {
  const from = str(raw.from, 40)
  const to = str(raw.to, 40)
  if (!from || !to) throw bad('Every edge needs from and to (node ids).')
  if (raw.style !== undefined && raw.style !== 'solid' && raw.style !== 'dashed') throw bad(`Edge ${from} → ${to} has style "${String(raw.style)}"; use solid or dashed.`)
  if (raw.arrow !== undefined && raw.arrow !== 'end' && raw.arrow !== 'both' && raw.arrow !== 'none') throw bad(`Edge ${from} → ${to} has arrow "${String(raw.arrow)}"; use end, both or none.`)
  const style = raw.style === 'dashed' ? 'dashed' : undefined
  const arrow = raw.arrow === 'both' || raw.arrow === 'none' ? raw.arrow : undefined
  return compact({ id, from, to, label: str(raw.label, 60), style, arrow })
}

export function cleanGroup(raw: Record<string, unknown>): DiagramGroup {
  const label = str(raw.label, 60)
  if (!label) throw bad('Every group needs a label.')
  const id = str(raw.id, 40) ?? idFrom(label)
  if (!ID.test(id)) throw bad(`Group id "${id}" must be lowercase letters, digits, _ and -.`)
  return { id, label }
}

/** The whole diagram holds together: unique ids, edges between nodes that exist, groups that exist. */
export function checkDiagram(d: DiagramData) {
  if (d.nodes.length > MAX_NODES) throw bad(`A diagram holds up to ${MAX_NODES} nodes; split it into several diagrams.`)
  if (d.edges.length > MAX_EDGES) throw bad(`A diagram holds up to ${MAX_EDGES} edges.`)
  const nodes = new Set<string>()
  for (const n of d.nodes) {
    if (nodes.has(n.id)) throw bad(`Two nodes have the id "${n.id}".`)
    nodes.add(n.id)
  }
  const groups = new Set(d.groups.map((g) => g.id))
  if (groups.size !== d.groups.length) throw bad('Two groups have the same id.')
  for (const n of d.nodes) if (n.group && !groups.has(n.group)) throw bad(`Node "${n.label}" is in group "${n.group}", which is not one of the groups: ${[...groups].join(', ') || 'none'}.`)
  const edges = new Set<string>()
  for (const e of d.edges) {
    for (const end of [e.from, e.to]) if (!nodes.has(end)) throw bad(`An edge goes ${e.from} → ${e.to}, but there is no node "${end}". The nodes are: ${[...nodes].slice(0, 30).join(', ')}.`)
    if (e.from === e.to) throw bad(`An edge goes from "${e.from}" to itself.`)
    if (edges.has(e.id)) throw bad(`Two edges have the id "${e.id}".`)
    edges.add(e.id)
  }
}

export function diagramData(item: Item): DiagramData {
  const d = item.data as Partial<DiagramData>
  return {
    subtitle: typeof d.subtitle === 'string' ? d.subtitle : undefined,
    direction: DIRECTIONS.includes(d.direction as DiagramData['direction']) ? d.direction! : 'TB',
    nodes: Array.isArray(d.nodes) ? d.nodes : [],
    edges: Array.isArray(d.edges) ? d.edges : [],
    groups: Array.isArray(d.groups) ? d.groups : [],
  }
}

export function saveDiagram(item: Item, d: DiagramData) {
  checkDiagram(d)
  setItemData(item.id, compact({ subtitle: d.subtitle?.slice(0, 300) || undefined, direction: d.direction, nodes: d.nodes, edges: d.edges, groups: d.groups.length ? d.groups : undefined }))
}

export function findNode(d: DiagramData, ref: string | number): DiagramNode {
  const n = typeof ref === 'number' ? d.nodes[ref - 1] : d.nodes.find((x) => x.id === ref)
  if (!n) throw bad(`No node ${ref} in this diagram. read_diagram lists them by id.`)
  return n
}

/** An id for a new node or group: from its label, made unique among `taken` ("api", "api-2"); a given id is kept as is. */
export function freeId(taken: string[], label: string, want?: string): string {
  const base = want ?? idFrom(label)
  if (want || !taken.includes(base)) return base
  let n = 2
  while (taken.includes(`${base.slice(0, 36)}-${n}`)) n++
  return `${base.slice(0, 36)}-${n}`
}

const fieldsOf = (old: object, fields: Record<string, unknown>) => {
  const merged: Record<string, unknown> = { ...old }
  for (const [k, v] of Object.entries(fields)) if (k !== 'id') merged[k] = v === '' || v === null ? undefined : v
  return merged
}

/** New nodes after the others; ids left out are made from the labels. */
export function addNodes(d: DiagramData, raws: Array<Record<string, unknown>>): DiagramData {
  const nodes = [...d.nodes]
  for (const raw of raws) nodes.push(cleanNode({ ...raw, id: freeId(nodes.map((n) => n.id), String(raw.label ?? ''), typeof raw.id === 'string' && raw.id ? raw.id : undefined) }))
  return { ...d, nodes }
}

/** One node changed: the fields given replace its own, "" (or null) clears one (shape and color back to the default, group to none). */
export function changeNode(d: DiagramData, id: string, fields: Record<string, unknown>): DiagramData {
  const old = findNode(d, id)
  const next = cleanNode(fieldsOf(old, fields))
  return { ...d, nodes: d.nodes.map((n) => (n.id === old.id ? next : n)) }
}

/** Nodes taken off, with every edge to or from them. */
export function removeNodes(d: DiagramData, ids: string[]): DiagramData {
  for (const id of ids) findNode(d, id)
  const gone = new Set(ids)
  return { ...d, nodes: d.nodes.filter((n) => !gone.has(n.id)), edges: d.edges.filter((e) => !gone.has(e.from) && !gone.has(e.to)) }
}

export function findEdge(d: DiagramData, id: string): DiagramEdge {
  const e = d.edges.find((x) => x.id === id)
  if (!e) throw bad(`No edge ${id} in this diagram. read_diagram lists the edges with their ids.`)
  return e
}

export function addEdges(d: DiagramData, raws: Array<Record<string, unknown>>): DiagramData {
  return { ...d, edges: [...d.edges, ...raws.map((e) => cleanEdge(e))] }
}

export function changeEdge(d: DiagramData, id: string, fields: Record<string, unknown>): DiagramData {
  const old = findEdge(d, id)
  const next = cleanEdge(fieldsOf(old, fields), old.id)
  return { ...d, edges: d.edges.map((e) => (e.id === old.id ? next : e)) }
}

export function removeEdges(d: DiagramData, ids: string[]): DiagramData {
  for (const id of ids) findEdge(d, id)
  return { ...d, edges: d.edges.filter((e) => !ids.includes(e.id)) }
}

export function addGroups(d: DiagramData, raws: Array<Record<string, unknown>>): DiagramData {
  const groups = [...d.groups]
  for (const raw of raws) groups.push(cleanGroup({ ...raw, id: freeId(groups.map((g) => g.id), String(raw.label ?? ''), typeof raw.id === 'string' && raw.id ? raw.id : undefined) }))
  return { ...d, groups }
}

/** Groups taken off; their nodes stay, outside any group. */
export function removeGroups(d: DiagramData, ids: string[]): DiagramData {
  for (const id of ids) if (!d.groups.some((g) => g.id === id)) throw bad(`No group ${id} in this diagram. The groups are: ${d.groups.map((g) => g.id).join(', ') || 'none'}.`)
  return { ...d, groups: d.groups.filter((g) => !ids.includes(g.id)), nodes: d.nodes.map((n) => (n.group && ids.includes(n.group) ? compact({ ...n, group: undefined }) : n)) }
}

/** Back to the automatic layout: every placed position is dropped. */
export const tidy = (d: DiagramData): DiagramData => ({ ...d, nodes: d.nodes.map(({ x: _x, y: _y, ...n }) => n) })

/** What people do on the canvas and in the node and edge forms, applied to the diagram as it is now. */
export type Op =
  | { op: 'move'; id: string; x: number; y: number }
  | { op: 'add_node'; node: Record<string, unknown> }
  | { op: 'change_node'; id: string; fields: Record<string, unknown> }
  | { op: 'delete_node'; id: string }
  | { op: 'add_edge'; edge: Record<string, unknown> }
  | { op: 'change_edge'; id: string; fields: Record<string, unknown> }
  | { op: 'delete_edge'; id: string }
  | { op: 'add_group'; group: Record<string, unknown> }
  | { op: 'direction'; direction: DiagramData['direction'] }
  | { op: 'tidy' }

export function applyOps(d: DiagramData, ops: Op[]): DiagramData {
  let next = d
  for (const o of ops) {
    if (o.op === 'move') next = { ...next, nodes: next.nodes.map((n) => (n.id === o.id ? { ...n, x: Math.round(o.x), y: Math.round(o.y) } : n)) }
    else if (o.op === 'add_node') next = addNodes(next, [o.node])
    else if (o.op === 'change_node') next = changeNode(next, o.id, o.fields)
    else if (o.op === 'delete_node') next = removeNodes(next, [o.id])
    else if (o.op === 'add_edge') next = addEdges(next, [o.edge])
    else if (o.op === 'change_edge') next = changeEdge(next, o.id, o.fields)
    else if (o.op === 'delete_edge') next = removeEdges(next, [o.id])
    else if (o.op === 'add_group') next = addGroups(next, [o.group])
    else if (o.op === 'direction') next = { ...next, direction: o.direction }
    else next = tidy(next)
  }
  return next
}
