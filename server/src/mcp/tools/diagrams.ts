/** Diagrams: nodes and edges laid out for people — make one, read it, change it, see it. */
import { viewerOf } from '../../auth.ts'
import { z } from 'zod'
import { addEdges, addGroups, addNodes, changeEdge, changeNode, COLORS, type DiagramData, diagramData, DIRECTIONS, removeEdges, removeGroups, removeNodes, saveDiagram, SHAPES, tidy } from '../../diagrams/diagram.ts'
import { createDiagramItem, itemUrl } from '../../items.ts'
import { renderView } from '../../render/view.ts'
import { requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const nodeFields = {
  label: z.string().describe('Two to four words: "Payment service", "Approve refund?".'),
  shape: z.enum(SHAPES).optional().describe('rounded (a step or service, default), box (a system or thing), pill (start or end), diamond (a decision), cylinder (a database), circle (an event or person), note (an aside).'),
  description: z.string().optional().describe('A short line under the label: "Postgres 16", "within 2 days".'),
  color: z.enum(COLORS).optional().describe('Only to mean something, the same color for the same meaning.'),
  group: z.string().optional().describe('The group it sits in, by group id.'),
}
const node = z.object({ id: z.string().optional().describe('Short and stable: lowercase letters, digits, _ and - ("api", "orders-db"). Made from the label when left out.'), ...nodeFields })
const nodeChange = z.object({ id: z.string().describe('The node to change, by id.'), ...nodeFields, label: z.string().optional(), shape: z.enum([...SHAPES, '']).optional(), color: z.enum([...COLORS, '']).optional() })
/** Nodes and edges in a few fields each: the ids an agent uses next. */
const listed = (d: DiagramData) => ({ nodes: d.nodes.map((n) => ({ id: n.id, label: n.label, shape: n.shape, ...(n.group ? { group: n.group } : {}) })), edges: d.edges.map((e) => `${e.id}: ${e.from} → ${e.to}${e.label ? ` (${e.label})` : ''}`) })
const edgeFields = {
  from: z.string().describe('A node id.'),
  to: z.string().describe('A node id.'),
  label: z.string().optional().describe('When the arrow is not obvious: "Yes", "on failure", "nightly".'),
  style: z.enum(['solid', 'dashed']).optional().describe('dashed: optional or asynchronous.'),
  arrow: z.enum(['end', 'both', 'none']).optional().describe('Default end (one-way).'),
}
const edge = z.object(edgeFields)
const edgeChange = z.object({ id: z.string().describe('The edge to change, by the id read_diagram gives.'), ...edgeFields, from: z.string().optional(), to: z.string().optional(), style: z.enum(['solid', 'dashed', '']).optional(), arrow: z.enum(['end', 'both', 'none', '']).optional() })
const group = z.object({ id: z.string().optional(), label: z.string().describe('"Frontend", "AWS", "Finance team".') })

/** Facts about a diagram worth fixing before people read it. */
function checks(d: DiagramData): string[] {
  const out: string[] = []
  if (!d.nodes.length) out.push('It has no nodes yet.')
  const linked = new Set(d.edges.flatMap((e) => [e.from, e.to]))
  const alone = d.nodes.filter((n) => !linked.has(n.id) && n.shape !== 'note')
  if (alone.length && d.nodes.length > 1) out.push(`Not connected to anything: ${alone.map((n) => n.label).join(', ')}.`)
  for (const n of d.nodes.filter((x) => x.shape === 'diamond')) {
    const outs = d.edges.filter((e) => e.from === n.id)
    if (outs.length < 2) out.push(`Decision "${n.label}" has ${outs.length} way${outs.length === 1 ? '' : 's'} out; a decision has two or more.`)
    else if (outs.some((e) => !e.label)) out.push(`Decision "${n.label}": label every way out with its answer ("Yes", "No").`)
  }
  const long = d.nodes.filter((n) => n.label.length > 32)
  if (long.length) out.push(`Long labels (put detail in description): ${long.map((n) => `"${n.label}"`).join(', ')}.`)
  const seen = new Map<string, number>()
  for (const n of d.nodes) seen.set(n.label.toLowerCase(), (seen.get(n.label.toLowerCase()) ?? 0) + 1)
  const dup = [...seen].filter(([, k]) => k > 1).map(([l]) => l)
  if (dup.length) out.push(`The same label on several nodes: ${dup.join(', ')}.`)
  const pairs = new Map<string, number>()
  for (const e of d.edges) pairs.set(`${e.from} → ${e.to}`, (pairs.get(`${e.from} → ${e.to}`) ?? 0) + 1)
  const twice = [...pairs].filter(([, k]) => k > 1).map(([p]) => p)
  if (twice.length) out.push(`The same connection more than once: ${twice.join(', ')}. One edge each, with a label if it needs one.`)
  const placed = d.nodes.filter((n) => n.x !== undefined).length
  if (placed && placed < d.nodes.length) out.push(`${placed} of ${d.nodes.length} nodes are placed by hand and the rest by the layout, so they can overlap. Keep it, or tidy: true to lay out all of them again.`)
  if (d.nodes.length > 40) out.push(`${d.nodes.length} nodes; past about 30 a diagram stops reading at a glance. Split it.`)
  for (const g of d.groups) if (!d.nodes.some((n) => n.group === g.id)) out.push(`Group "${g.label}" has no nodes.`)
  return out
}

export function registerDiagramTools({ server, actor }: ToolContext) {

  server.registerTool(
    'create_diagram',
    {
      description:
        'Make a diagram in a space: nodes and the edges between them — flowcharts, processes, system architecture, data flows, org charts, user journeys — with groups drawn around related nodes. Artifacts lays it out top to bottom or left to right so nothing overlaps; people drag, rename, connect and comment on nodes. ' +
        'Give the nodes (id, label, shape), then the edges (from, to, label). Read guide topic "diagrams" first; check it with render_diagram.',
      inputSchema: {
        space_id: z.string(),
        title: z.string(),
        subtitle: z.string().optional().describe('One line: what it shows.'),
        direction: z.enum(DIRECTIONS).optional().describe('TB top to bottom (default: processes, hierarchies), LR left to right (pipelines, architectures).'),
        nodes: z.array(node).max(120),
        edges: z.array(edge).max(240),
        groups: z.array(group).optional(),
      },
    },
    run((a: { space_id: string; title: string; subtitle?: string; direction?: string; nodes: Array<Record<string, unknown>>; edges: Array<Record<string, unknown>>; groups?: Array<Record<string, unknown>> }) => {
      requireSpace(a.space_id, actor, 'edit')
      const item = createDiagramItem(a.space_id, actor, a.title, a)
      const d = diagramData(item)
      return { item_id: item.id, url: itemUrl(PUBLIC_URL, item), ...listed(d), checks: checks(d) }
    }),
  )

  server.registerTool(
    'read_diagram',
    {
      description: 'A diagram as it is now, people\'s edits included: direction, groups, nodes (with x and y where people placed them) and edges with their ids (what update_diagram takes).',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'diagram')
      const d = diagramData(item)
      return { item_id: item.id, title: item.title, url: itemUrl(PUBLIC_URL, item), ...d, checks: checks(d) }
    }),
  )

  server.registerTool(
    'update_diagram',
    {
      description:
        'Change a diagram. Any of: title, subtitle, direction; add_groups, remove_groups (their nodes stay, outside any group); add_nodes; change_nodes (by id: the fields you give replace those fields, "" clears one — description, color, group; shape back to rounded); remove_nodes (with their edges); add_edges; change_edges (by id); remove_edges (ids); tidy (true: drop where people placed nodes and lay it all out again). Applied in that order, all or nothing; read_diagram first for the ids — people may have changed it.',
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        subtitle: z.string().optional(),
        direction: z.enum(DIRECTIONS).optional(),
        add_groups: z.array(group).optional(),
        remove_groups: z.array(z.string()).optional(),
        add_nodes: z.array(node).optional(),
        change_nodes: z.array(nodeChange).optional(),
        remove_nodes: z.array(z.string()).optional(),
        add_edges: z.array(edge).optional(),
        change_edges: z.array(edgeChange).optional(),
        remove_edges: z.array(z.string()).optional(),
        tidy: z.boolean().optional(),
      },
    },
    run((a: {
      item_id: string; title?: string; subtitle?: string; direction?: DiagramData['direction']
      add_groups?: Array<Record<string, unknown>>; remove_groups?: string[]
      add_nodes?: Array<Record<string, unknown>>; change_nodes?: Array<Record<string, unknown> & { id: string }>; remove_nodes?: string[]
      add_edges?: Array<Record<string, unknown>>; change_edges?: Array<Record<string, unknown> & { id: string }>; remove_edges?: string[]
      tidy?: boolean
    }) => {
      const { item } = requireItem(a.item_id, actor, 'edit')
      expectKind(item, 'diagram')
      const old = diagramData(item)
      let d = old
      if (a.direction) d = { ...d, direction: a.direction }
      if (a.subtitle !== undefined) d = { ...d, subtitle: a.subtitle }
      if (a.add_groups) d = addGroups(d, a.add_groups)
      if (a.remove_groups?.length) d = removeGroups(d, a.remove_groups)
      if (a.add_nodes) d = addNodes(d, a.add_nodes)
      for (const c of a.change_nodes ?? []) d = changeNode(d, c.id, c)
      if (a.remove_nodes?.length) d = removeNodes(d, a.remove_nodes)
      if (a.add_edges) d = addEdges(d, a.add_edges)
      for (const c of a.change_edges ?? []) d = changeEdge(d, c.id, c)
      if (a.remove_edges?.length) d = removeEdges(d, a.remove_edges)
      if (a.tidy) d = tidy(d)
      saveDiagram(item, d)
      if (a.title?.trim()) updateItem(item.id, { title: a.title })
      const had = { nodes: new Set(old.nodes.map((n) => n.id)), edges: new Set(old.edges.map((e) => e.id)), groups: new Set(old.groups.map((g) => g.id)) }
      return {
        ok: true,
        url: itemUrl(PUBLIC_URL, item),
        ...listed(d),
        added: { nodes: d.nodes.filter((n) => !had.nodes.has(n.id)).map((n) => n.id), edges: d.edges.filter((e) => !had.edges.has(e.id)).map((e) => e.id), groups: d.groups.filter((g) => !had.groups.has(g.id)).map((g) => g.id) },
        checks: checks(d),
      }
    }),
  )

  server.registerTool(
    'render_diagram',
    {
      description: 'See a diagram as people do: a screenshot of the whole diagram fitted to the view, plus checks — nodes not connected, decisions without labelled answers, long or repeated labels, empty groups — and errors the page hit.',
      inputSchema: { item_id: z.string(), wide: z.boolean().optional().describe('A wider view (1920 px) for large left-to-right diagrams.') },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id, wide }: { item_id: string; wide?: boolean }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'diagram')
        const r = await renderView(item, viewerOf(actor), { width: wide ? 1920 : 1280, height: wide ? 1080 : 860, max: 1 })
        const d = diagramData(item)
        return withImages({ url: itemUrl(PUBLIC_URL, item), nodes: d.nodes.length, edges: d.edges.length, checks: checks(d), page_errors: r.page_errors }, r.images.map((img) => ({ caption: 'The diagram:', jpeg: img.jpeg })))
      } catch (err) {
        return failure(err)
      }
    },
  )

}
