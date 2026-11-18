import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import dagre from '@dagrejs/dagre'
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  type Connection,
  Controls,
  type Edge,
  EdgeLabelRenderer,
  type EdgeProps,
  getSmoothStepPath,
  Handle,
  MarkerType,
  type Node,
  type NodeChange,
  type NodeProps,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { MessageSquare, Pencil, Plus, Trash2, Workflow, WandSparkles } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { api, atLeast, type DiagramData, type DiagramNode, type Item, type Role, type Thread } from '@/lib/api'
import { cn } from '@/lib/utils'
import { EdgeDialog, NodeDialog, type NodeForm, type Op, SHAPES, type Shape } from './diagram/DiagramDialogs'
import { ItemBar, useInItemRow, useItemAbout } from '@/components/space/ItemBar'

/** What a new comment would be on: a node. */
export type DiagramSelection = { id: string; label: string }

/** The smallest zoom the view opens a diagram at, so labels stay readable; past it people pan, or zoom out with the controls. */
const READABLE_ZOOM = 0.85

type ShapeData = { node: DiagramNode; comments: number; vertical: boolean; openComments: () => void }
type GroupData = { label: string }

const COLORS: Record<string, string> = {
  default: 'bg-background border-border text-foreground',
  blue: 'bg-blue-50 border-blue-300 text-blue-950',
  green: 'bg-emerald-50 border-emerald-300 text-emerald-950',
  amber: 'bg-amber-50 border-amber-300 text-amber-950',
  red: 'bg-rose-50 border-rose-300 text-rose-950',
  violet: 'bg-violet-50 border-violet-300 text-violet-950',
  gray: 'bg-muted border-border text-muted-foreground',
}
const FILL: Record<string, string> = { default: 'var(--background)', blue: '#eff6ff', green: '#ecfdf5', amber: '#fffbeb', red: '#fff1f2', violet: '#f5f3ff', gray: 'var(--muted)' }
const STROKE: Record<string, string> = { default: 'var(--border)', blue: '#93c5fd', green: '#6ee7b7', amber: '#fcd34d', red: '#fda4af', violet: '#c4b5fd', gray: 'var(--border)' }

/** The size a node is laid out at: its label's length decides the width of the boxes. */
function sizeOf(n: DiagramNode) {
  if (n.shape === 'diamond') return { w: 184, h: 108 }
  if (n.shape === 'circle') return { w: 116, h: 116 }
  const w = Math.min(260, Math.max(150, Math.max(n.label.length, (n.description?.length ?? 0) * 0.85) * 8 + 48))
  return { w: n.shape === 'cylinder' ? Math.max(w, 164) : w, h: (n.description ? 70 : 50) + (n.shape === 'cylinder' ? 18 : 0) }
}

/** Connection handles show (on hover) only for people who can edit. */
const EditableContext = createContext(false)

function Label({ node, center }: { node: DiagramNode; center?: boolean }) {
  return (
    <div className={cn('min-w-0', center && 'text-center')}>
      <p className="text-[14px] leading-snug font-medium">{node.label}</p>
      {node.description && <p className="mt-0.5 text-[12px] leading-snug opacity-70">{node.description}</p>}
    </div>
  )
}

const ShapeNode = memo(function ShapeNode({ data, selected }: NodeProps<Node<ShapeData>>) {
  const { node, comments, vertical } = data
  const color = node.color ?? 'default'
  const { w, h } = sizeOf(node)
  const ring = cn(selected && 'outline-2 outline-offset-2 outline-foreground/30', comments > 0 && 'outline-2 outline-offset-2 outline-amber-300')
  const editable = useContext(EditableContext)
  const handle = cn('!size-2.5 !border-background !bg-muted-foreground/70', editable ? 'opacity-0 transition-opacity group-hover:opacity-100' : '!opacity-0 !pointer-events-none')
  const handles = (
    <>
      <Handle type="target" position={vertical ? Position.Top : Position.Left} className={handle} />
      <Handle type="source" position={vertical ? Position.Bottom : Position.Right} className={handle} />
    </>
  )
  const badge = comments > 0 && (
    <button
      type="button"
      aria-label="Open the comments on this node"
      onClick={(e) => {
        e.stopPropagation()
        data.openComments()
      }}
      className="nodrag absolute -top-2 -right-2 inline-flex items-center gap-0.5 rounded-md bg-amber-100 px-1 py-px text-[10px] font-medium text-amber-900 shadow-sm"
    >
      <MessageSquare className="size-2.5" /> {comments}
    </button>
  )
  if (node.shape === 'diamond' || node.shape === 'cylinder') {
    return (
      <div className={cn('group relative grid place-items-center rounded-sm', ring)} style={{ width: w, height: h }}>
        <svg className="absolute inset-0" width={w} height={h} aria-hidden>
          {node.shape === 'diamond' ? (
            <polygon points={`${w / 2},1 ${w - 1},${h / 2} ${w / 2},${h - 1} 1,${h / 2}`} fill={FILL[color]} stroke={STROKE[color]} strokeWidth={1.5} />
          ) : (
            <>
              <path d={`M1,10 A${w / 2 - 1},9 0 0 1 ${w - 1},10 V${h - 10} A${w / 2 - 1},9 0 0 1 1,${h - 10} Z`} fill={FILL[color]} stroke={STROKE[color]} strokeWidth={1.5} />
              <path d={`M1,10 A${w / 2 - 1},9 0 0 0 ${w - 1},10`} fill="none" stroke={STROKE[color]} strokeWidth={1.5} />
            </>
          )}
        </svg>
        <div className={cn('relative px-6', node.shape === 'cylinder' && 'pt-3')} style={{ maxWidth: node.shape === 'diamond' ? w * 0.72 : w }}>
          <Label node={node} center />
        </div>
        {handles}
        {badge}
      </div>
    )
  }
  return (
    <div
      className={cn(
        'group relative flex items-center border px-4 shadow-[0_1px_2px_rgb(0_0_0/0.05)]',
        COLORS[color],
        node.shape === 'box' && 'rounded-sm',
        node.shape === 'rounded' && 'rounded-xl',
        node.shape === 'pill' && 'justify-center rounded-full',
        node.shape === 'circle' && 'justify-center rounded-full px-3',
        node.shape === 'note' && 'rounded-sm border-amber-200 bg-amber-50 text-amber-950',
        ring,
      )}
      style={{ width: w, height: h }}
    >
      <Label node={node} center={node.shape === 'pill' || node.shape === 'circle'} />
      {handles}
      {badge}
    </div>
  )
})

function GroupBox({ data }: NodeProps<Node<GroupData>>) {
  return (
    <div className="size-full rounded-2xl border border-dashed border-foreground/15 bg-muted/40">
      <span className="absolute top-2 left-3 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{data.label}</span>
    </div>
  )
}

const nodeTypes = { shape: ShapeNode, region: GroupBox }

/** Double-clicking an arrow's label opens its form, like double-clicking the arrow. */
const EdgeEditContext = createContext<((id: string) => void) | null>(null)

/**
 * An arrow with its label in React Flow's label layer, which is drawn above every line, so no other arrow
 * runs through the label's text.
 */
function LabelledEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, style, markerEnd, markerStart, label, selected }: EdgeProps) {
  const edit = useContext(EdgeEditContext)
  const [path, x, y] = getSmoothStepPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, borderRadius: 10 })
  return (
    <>
      <BaseEdge id={id} path={path} style={{ ...style, ...(selected ? { stroke: 'var(--foreground)' } : {}) }} markerEnd={markerEnd} markerStart={markerStart} interactionWidth={16} />
      {label && (
        <EdgeLabelRenderer>
          <div
            className={cn('nodrag nopan pointer-events-auto absolute rounded-md border bg-background px-1.5 py-0.5 text-[12px] leading-tight font-medium text-foreground shadow-[0_1px_1px_rgb(0_0_0/0.04)]', selected && 'border-foreground/40')}
            style={{ transform: `translate(-50%, -50%) translate(${x}px, ${y}px)` }}
            onDoubleClick={() => edit?.(id)}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}
const edgeTypes = { labelled: LabelledEdge }

/** dagre's layout for the nodes people have not placed; the ones they placed stay where they put them. */
function layout(d: DiagramData): Map<string, { x: number; y: number }> {
  const g = new dagre.graphlib.Graph({ compound: true, multigraph: true })
  g.setGraph({ rankdir: d.direction, nodesep: 40, ranksep: 60, marginx: 24, marginy: 24 })
  g.setDefaultEdgeLabel(() => ({}))
  for (const gr of d.groups ?? []) g.setNode(`group:${gr.id}`, {})
  for (const n of d.nodes) {
    const { w, h } = sizeOf(n)
    g.setNode(n.id, { width: w, height: h })
    if (n.group) g.setParent(n.id, `group:${n.group}`)
  }
  for (const e of d.edges) g.setEdge(e.from, e.to, e.label ? { width: e.label.length * 6 + 16, height: 18, labelpos: 'c' } : {}, e.id)
  dagre.layout(g)
  const at = new Map<string, { x: number; y: number }>()
  for (const n of d.nodes) {
    const { w, h } = sizeOf(n)
    const p = g.node(n.id) as { x: number; y: number } | undefined
    at.set(n.id, n.x !== undefined && n.y !== undefined ? { x: n.x, y: n.y } : { x: (p?.x ?? 0) - w / 2, y: (p?.y ?? 0) - h / 2 })
  }
  return at
}

/** A group's box: around its nodes where they are now, with room for its label. */
function groupBoxes(d: DiagramData, nodes: Array<Node<ShapeData>>): Array<Node<GroupData>> {
  return (d.groups ?? []).flatMap((gr) => {
    const members = nodes.filter((n) => n.data.node.group === gr.id)
    if (!members.length) return []
    const pad = 20
    const xs = members.flatMap((n) => [n.position.x, n.position.x + sizeOf(n.data.node).w])
    const ys = members.flatMap((n) => [n.position.y, n.position.y + sizeOf(n.data.node).h])
    const x = Math.min(...xs) - pad
    const y = Math.min(...ys) - pad - 18
    const width = Math.max(...xs) + pad - x
    const height = Math.max(...ys) + pad - y
    // A fixed size: React Flow shows a node once it knows its size, and these are never measured.
    return [{ id: `group:${gr.id}`, type: 'region', position: { x, y }, data: { label: gr.label }, width, height, style: { width, height }, draggable: false, selectable: false, connectable: false, zIndex: 0 }]
  })
}

/**
 * A diagram: nodes and edges drawn with React Flow and laid out by dagre, top to bottom or left to right;
 * groups are drawn behind their nodes. People with edit access add a node (Add, by what it is), edit a node or
 * an arrow (Edit, or double-click it), delete one (with Undo; Backspace too), drag nodes (the place is kept),
 * connect two by dragging from a handle, turn the direction, and "Tidy up" lays it all out again. Each is an
 * operation the server applies. Selecting a node is what a new comment is on.
 */
function DiagramCanvas({ item, role, threads, activeThreadId, onFocusThread, onSelection, render, onReady }: DiagramProps) {
  const d: DiagramData = useMemo(
    () => ({ direction: item.data.direction ?? 'TB', nodes: item.data.nodes ?? [], edges: item.data.edges ?? [], groups: item.data.groups ?? [], subtitle: item.data.subtitle }),
    [item.data.direction, item.data.nodes, item.data.edges, item.data.groups, item.data.subtitle],
  )
  const canEdit = atLeast(role, 'edit') && !render
  const vertical = d.direction === 'TB' || d.direction === 'BT'
  const flow = useReactFlow()

  const open = useMemo(() => {
    const by = new Map<string, Thread[]>()
    for (const t of threads) if (!t.resolved && t.anchor.kind === 'node') by.set(t.anchor.id, [...(by.get(t.anchor.id) ?? []), t])
    return by
  }, [threads])

  const built = useMemo(() => {
    const at = layout(d)
    return d.nodes.map((n): Node<ShapeData> => ({ id: n.id, type: 'shape', position: at.get(n.id)!, zIndex: 1, data: { node: n, comments: open.get(n.id)?.length ?? 0, vertical, openComments: () => open.get(n.id) && onFocusThread(open.get(n.id)![0].id) } }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d, open, vertical])
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<ShapeData>>(built)
  useEffect(() => setNodes(built), [built, setNodes])

  const edges: Edge[] = useMemo(
    () =>
      d.edges.map((e) => ({
        id: e.id,
        source: e.from,
        target: e.to,
        label: e.label,
        type: 'labelled',
        // Above the group regions (zIndex 0), below the nodes (zIndex 1, drawn after).
        zIndex: 1,
        style: { stroke: 'var(--muted-foreground)', strokeWidth: 1.5, ...(e.style === 'dashed' ? { strokeDasharray: '5 4' } : {}) },
        markerEnd: e.arrow === 'none' ? undefined : { type: MarkerType.ArrowClosed, width: 16, height: 16, color: 'var(--muted-foreground)' },
        markerStart: e.arrow === 'both' ? { type: MarkerType.ArrowClosed, width: 16, height: 16, color: 'var(--muted-foreground)' } : undefined,
        deletable: canEdit,
      })),
    [d.edges, canEdit],
  )

  const post = useCallback((ops: Op[]) => api.post(`/items/${item.id}/diagram/ops`, { ops }), [item.id])
  const send = useCallback((ops: Op[]) => post(ops).catch((err) => toast.error((err as Error).message)), [post])

  const [selected, setSelected] = useState<string | null>(null)
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null)
  const [nodeForm, setNodeForm] = useState<NodeForm | null>(null)
  const [edgeForm, setEdgeForm] = useState<string | null>(null)
  useEffect(() => {
    const n = d.nodes.find((x) => x.id === selected)
    onSelection(n ? { id: n.id, label: n.label } : null)
  }, [selected, d.nodes, onSelection])

  /** A new node of a shape; with a node selected it is joined from that one and, when nodes are placed by hand, set beside it. */
  function add(shape: Shape) {
    const from = nodes.find((n) => n.id === selected)
    const placed = d.nodes.some((n) => n.x !== undefined)
    const at = from && placed ? (vertical ? { x: Math.round(from.position.x), y: Math.round(from.position.y + sizeOf(from.data.node).h + 88) } : { x: Math.round(from.position.x + sizeOf(from.data.node).w + 96), y: Math.round(from.position.y) }) : undefined
    setNodeForm({ mode: 'new', shape, from: from?.id, at })
  }

  /** Deletes a node (with its arrows) or an arrow; Undo puts it back as it was. */
  function removeNode(id: string) {
    const n = d.nodes.find((x) => x.id === id)
    if (!n) return
    const arrows = d.edges.filter((e) => e.from === id || e.to === id)
    setNodeForm(null)
    setSelected(null)
    post([{ op: 'delete_node', id }])
      .then(() => toast(`Deleted “${n.label}”`, { action: { label: 'Undo', onClick: () => void send([{ op: 'add_node', node: { ...n } }, ...arrows.map((e): Op => ({ op: 'add_edge', edge: { ...e } }))]) } }))
      .catch((err) => toast.error((err as Error).message))
  }
  function removeEdge(id: string) {
    const e = d.edges.find((x) => x.id === id)
    if (!e) return
    setEdgeForm(null)
    setSelectedEdge(null)
    post([{ op: 'delete_edge', id }])
      .then(() => toast('Deleted the arrow', { action: { label: 'Undo', onClick: () => void send([{ op: 'add_edge', edge: { ...e } }]) } }))
      .catch((err) => toast.error((err as Error).message))
  }

  // The view fits the diagram when it opens, when nodes come or go, and when its box changes size (a panel
  // opening beside it), never zooming out past where labels stay readable.
  const box = useRef<HTMLDivElement>(null)
  // A diagram too big to show whole at a readable size opens at its start (the left end of a left-to-right
  // flow, the top of a top-to-bottom one), centred the other way, so people read on from there.
  const fit = useCallback(() => {
    const el = box.current
    const shapes = flow.getNodes().filter((n) => n.type === 'shape')
    if (!el || !shapes.length) return
    const b = flow.getNodesBounds(shapes)
    const pad = 40
    const whole = Math.min((el.clientWidth - pad * 2) / b.width, (el.clientHeight - pad * 2) / b.height, 1.1)
    if (render || whole >= READABLE_ZOOM) return void flow.fitView({ nodes: shapes, padding: 0.12, maxZoom: 1.1, minZoom: render ? 0.2 : READABLE_ZOOM, duration: render ? 0 : 200 })
    const z = READABLE_ZOOM
    // Along the flow: from its start. Across it: centred when it fits, else from its first edge too.
    const across = (size: number, room: number, at: number) => (size * z + pad * 2 <= room ? (room - size * z) / 2 - at * z : pad - at * z)
    const x = vertical ? across(b.width, el.clientWidth, b.x) : pad - b.x * z
    const y = vertical ? pad - b.y * z : across(b.height, el.clientHeight, b.y)
    void flow.setViewport({ x, y, zoom: z }, { duration: 200 })
  }, [flow, render, vertical])
  useEffect(() => {
    const el = box.current
    if (!el) return
    let last = ''
    const ro = new ResizeObserver(() => {
      const size = `${el.clientWidth}x${el.clientHeight}`
      if (size !== last && el.clientWidth > 0) {
        last = size
        requestAnimationFrame(() => fit())
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [fit])
  useEffect(() => {
    requestAnimationFrame(() => fit())
  }, [d.nodes.length, d.direction, fit])

  // Opening a node's comment in the panel selects it and brings it to the middle.
  useEffect(() => {
    const t = threads.find((x) => x.id === activeThreadId)
    if (t?.anchor.kind !== 'node') return
    const id = t.anchor.id
    setSelected(id)
    setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === id })))
    const n = nodes.find((x) => x.id === id)
    if (n) flow.setCenter(n.position.x + sizeOf(n.data.node).w / 2, n.position.y + sizeOf(n.data.node).h / 2, { zoom: Math.max(flow.getZoom(), 1), duration: 400 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThreadId])

  const all = useMemo(() => [...groupBoxes(d, nodes), ...nodes], [d, nodes])

  const dialogs = (
    <>
      <NodeDialog form={nodeForm} nodes={d.nodes} groups={d.groups} onClose={() => setNodeForm(null)} onSend={post} onDelete={removeNode} />
      <EdgeDialog id={edgeForm} edges={d.edges} nodes={d.nodes} onClose={() => setEdgeForm(null)} onSend={post} onDelete={removeEdge} />
    </>
  )
  const addMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="sm" />}>
        <Plus /> Add
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        {SHAPES.map((sh) => (
          <DropdownMenuItem key={sh.shape} onClick={() => add(sh.shape)} className="flex-col items-start gap-0">
            <span>{sh.name}</span>
            <span className="text-xs text-muted-foreground">{sh.hint}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  if (!d.nodes.length) {
    return (
      <div className="grid h-full place-items-center px-6 text-center">
        <div className="max-w-sm">
          <Workflow className="mx-auto size-8 text-cyan-600" />
          <h2 className="mt-3 font-semibold">This diagram is empty</h2>
          <p className="mt-1 text-sm text-muted-foreground">@mention an agent in the chat to draw it — a process, a system, an org chart — with a box for each part and arrows between them{canEdit ? ', or add the first box yourself' : ''}.</p>
          {canEdit && <div className="mt-4 flex justify-center">{addMenu}</div>}
        </div>
        {dialogs}
      </div>
    )
  }

  const chosenNode = d.nodes.find((n) => n.id === selected)
  const chosenEdge = d.edges.find((e) => e.id === selectedEdge)
  const chosen = chosenNode ? `“${chosenNode.label}”` : chosenEdge ? 'the arrow' : null
  // Under the space page's row: its controls go there, its description into the row's ⋯ menu.
  const inRow = useInItemRow(item.id)
  useItemAbout(item.id, d.subtitle)
  return (
    <EditableContext.Provider value={canEdit}>
    <EdgeEditContext.Provider value={canEdit ? setEdgeForm : null}>
      <div className={cn('flex flex-col bg-muted/20', render ? 'h-svh' : 'h-full min-h-0')}>
        <ItemBar itemId={item.id} className="flex shrink-0 items-center gap-3 border-b bg-background px-5 py-3">
          {!inRow && (
            <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground" title={d.subtitle}>
              {d.subtitle ?? `${d.nodes.length} nodes · ${d.edges.length} connections`}
            </p>
          )}
          {canEdit && (
            <div className="flex shrink-0 items-center gap-1.5">
              {addMenu}
              <Button
                size="sm"
                variant="outline"
                disabled={!chosen}
                title={chosen ? `Edit ${chosen}` : 'Select a box or an arrow to edit it'}
                onClick={() => (chosenNode ? setNodeForm({ mode: 'edit', id: chosenNode.id }) : chosenEdge && setEdgeForm(chosenEdge.id))}
              >
                <Pencil /> Edit
              </Button>
              <Button
                size="icon-sm"
                variant="outline"
                disabled={!chosen}
                aria-label={chosen ? `Delete ${chosen}` : 'Select a box or an arrow to delete it'}
                title={chosen ? `Delete ${chosen}` : 'Select a box or an arrow to delete it'}
                onClick={() => (chosenNode ? removeNode(chosenNode.id) : chosenEdge && removeEdge(chosenEdge.id))}
              >
                <Trash2 />
              </Button>
            </div>
          )}
          {canEdit && (
            <div className="flex shrink-0 rounded-lg bg-muted p-0.5" role="radiogroup" aria-label="Direction">
              {(
                [
                  ['TB', 'Top to bottom'],
                  ['LR', 'Left to right'],
                ] as const
              ).map(([dir, name]) => (
                <button
                  key={dir}
                  type="button"
                  role="radio"
                  aria-checked={(vertical ? 'TB' : 'LR') === dir}
                  onClick={() => (vertical ? 'TB' : 'LR') !== dir && send([{ op: 'direction', direction: dir }])}
                  className={cn('rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors', (vertical ? 'TB' : 'LR') === dir ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
          {canEdit && d.nodes.some((n) => n.x !== undefined) && (
            <Button size="sm" variant="outline" onClick={() => send([{ op: 'tidy' }])}>
              <WandSparkles /> Tidy up
            </Button>
          )}
        </ItemBar>
        <div ref={box} className="folio-diagram min-h-0 flex-1">
          <ReactFlow
            nodes={all}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={(changes) => onNodesChange(changes.filter((c) => !('id' in c) || !String(c.id).startsWith('group:')) as NodeChange<Node<ShapeData>>[])}
            onNodeDragStop={(_, __, dragged) => send(dragged.filter((n) => n.type === 'shape').map((n) => ({ op: 'move', id: n.id, x: n.position.x, y: n.position.y })))}
            onConnect={(c: Connection) => c.source && c.target && c.source !== c.target && send([{ op: 'add_edge', edge: { from: c.source, to: c.target } }])}
            // Backspace and Delete go through the same delete as the button, with Undo.
            onBeforeDelete={async ({ nodes: ns, edges: es }) => {
              const shape = ns.find((n) => n.type === 'shape')
              if (shape) removeNode(shape.id)
              else if (es[0]) removeEdge(es[0].id)
              return false
            }}
            onNodeDoubleClick={(_, n) => canEdit && n.type === 'shape' && setNodeForm({ mode: 'edit', id: n.id })}
            onEdgeDoubleClick={(_, e) => canEdit && setEdgeForm(e.id)}
            onSelectionChange={({ nodes: sel, edges: selEdges }) => {
              setSelected(sel.find((n) => n.type === 'shape')?.id ?? null)
              setSelectedEdge(sel.length ? null : (selEdges[0]?.id ?? null))
            }}
            zoomOnDoubleClick={false}
            nodesDraggable={canEdit}
            nodesConnectable={canEdit}
            edgesReconnectable={false}
            deleteKeyCode={canEdit ? ['Backspace', 'Delete'] : null}
            fitView
            fitViewOptions={{ padding: 0.12, maxZoom: 1.1, minZoom: render ? 0.2 : READABLE_ZOOM }}
            minZoom={0.2}
            attributionPosition="bottom-left"
            onInit={() => requestAnimationFrame(() => onReady?.())}
          >
            <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="var(--border)" />
            {!render && <Controls showInteractive={false} position="bottom-right" />}
          </ReactFlow>
        </div>
        {dialogs}
      </div>
    </EdgeEditContext.Provider>
    </EditableContext.Provider>
  )
}

type DiagramProps = {
  item: Item
  role: Role
  threads: Thread[]
  activeThreadId: string | null
  onFocusThread: (id: string) => void
  onSelection: (selection: DiagramSelection | null) => void
  /** Drawn for a screenshot: fitted to the window, nothing to drag. */
  render?: boolean
  onReady?: () => void
}

export function DiagramView(props: DiagramProps) {
  return (
    <ReactFlowProvider>
      <DiagramCanvas {...props} />
    </ReactFlowProvider>
  )
}
