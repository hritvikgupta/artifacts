export type Role = 'view' | 'comment' | 'edit' | 'owner'
export type ItemType = 'sheet' | 'doc' | 'pdf' | 'slides' | 'design' | 'map' | 'compare' | 'dashboard' | 'form' | 'diagram' | 'timeline' | 'code' | 'page' | 'database' | 'catalog' | 'kanban' | 'poll' | 'calendar' | 'media' | 'scene' | 'weather' | 'stock' | 'invoice' | 'wiki' | 'report' | 'whiteboard' | 'workflow'

export type User = { id: string; email: string; name: string; color: string }
/** The person signed in, with the notices (lib/notices.ts) they have closed. */
export type Me = User & { closed_notices: string[] }
export type Member = User & { role: Role; joined_at: number }
export type Space = {
  id: string
  title: string
  description: string
  owner_id: string
  owner_name: string
  created_by_agent: string | null
  share_token?: string
  share_role: Role
  /** The brand its public pages and shared links show. */
  brand_id: string | null
  /** Its icon: a Lucide icon's name, or none (its initial shows). */
  icon?: string | null
  created_at: number
  updated_at: number
}
export type SpaceSummary = Space & { role: Role | null; guest?: number; item_count: number; member_count: number }
export type Item = {
  id: string
  space_id: string
  type: ItemType
  title: string
  position: number
  /** A PDF's file; a map's subtitle and places; a comparison's criteria and options; a product catalog's products. */
  data: {
    /** A wiki page: the page it sits under. */
    parent?: string
    fileId?: string
    fileName?: string
    size?: number
    subtitle?: string
    places?: Place[]
    verdict?: string
    criteria?: Criterion[]
    options?: CompareOption[]
    tiles?: DashboardTile[]
    direction?: DiagramData['direction']
    nodes?: DiagramNode[]
    edges?: DiagramEdge[]
    groups?: DiagramGroup[]
    entries?: TimelineEntry[]
    dependencies?: TimelineDependency[]
    products?: Product[]
  }
  created_by: string
  created_by_agent: string | null
  created_at: number
  updated_at: number
  /** This person's role on the item: the space's, or more when the item was shared with them on its own. */
  role?: Role | null
  /** On the web at its public address (Publish). */
  published?: boolean
}
/** `artifact` is Folio's built-in agent, in every space. */
export type AgentKind = 'claude_code' | 'codex' | 'other' | 'artifact'
export type AgentStatus = 'working' | 'online' | 'active' | 'offline'
/** An agent in a space: its own role there, whose agent it is, and where it is now. */
export type SpaceAgent = {
  id: string
  name: string
  kind: AgentKind
  role: Role
  owner: { id: string; name: string; color: string }
  joined_at: number
  status: AgentStatus
}
/**
 * A space as one person sees it. `guest`: they are not in the space and were given only `items`
 * (each with their role on it); then `role` is null and there are no members or agents to see.
 */
export type SpaceDetail = { space: Space; role: Role | null; guest?: boolean; items: Item[]; members: Member[]; agents: SpaceAgent[] }
/** One item's own invite link, the access it gives, and the people who have only that item. */
export type ItemShare = { token: string; role: Role; members: Member[] }

export type ChatMention = { kind: 'user' | 'agent'; id: string; name: string }
export type ChatMessage = {
  id: string
  space_id: string
  author: { id: string; name: string; color: string; agent: string | null; agent_id: string | null; agent_kind: AgentKind | null }
  body: string
  mentions: ChatMention[]
  item_id: string | null
  /** A message of the person's own session with artifact (the Agent tab); `item_id` is then the item they had open. */
  session_id: string | null
  /** What the writer had selected in the item when they asked from the box over a selection. */
  anchor: ChatAnchor | null
  reply_to: string | null
  created_at: number
}
/** A tool the built-in agent called on a request, and whether it worked (null while it runs). */
/** A tool call (`ok` null while it runs), or with `say` what the agent said it is doing next. */
export type AgentStep = { tool: string; ok: boolean | null; say?: string }
export type InboxEntry = { message_id: string; agent_id: string; status: 'waiting' | 'working' | 'done' | 'failed'; note: string | null; updated_at: number; steps: AgentStep[] }
export type ChatPage = { messages: ChatMessage[]; inbox: InboxEntry[] }
/** Each document has its own chat; the space's own chat (no document) is ''. */
export const chatKey = (spaceId: string, itemId: string | null) => ['chat', spaceId, itemId ?? ''] as const
/** One of a person's sessions with artifact in a space (the Agent tab), only theirs. */
export type AgentSession = { id: string; title: string; created_at: number; updated_at: number }
export const sessionsKey = (spaceId: string) => ['sessions', spaceId] as const
export const sessionKey = (sessionId: string) => ['session', sessionId] as const

/** A place on a map, each field as the agent's search result gave it; no lat and lng, no pin. */
export type Place = {
  id: string
  title: string
  area?: string
  price?: string
  price_note?: string
  rating?: number
  reviews?: number
  meta?: string
  description?: string
  image?: string
  url?: string
  link_label?: string
  lat?: number
  lng?: number
  pick?: boolean
  why?: string
}

/** One row of a product's details table. */
export type ProductSpec = { label: string; value: string }
/** A review of a product elsewhere; `score` as the review gives it ("8/10", "Our pick"). */
export type ProductReview = { title: string; url: string; source?: string; score?: string; excerpt?: string; author?: string; date?: string }
/** A product that goes with it or instead of it; `relation` says which. */
export type RelatedProduct = { title: string; url: string; image?: string; price?: number; currency?: string; store?: string; rating?: number; rating_count?: number; relation?: string }
/** A page about a product worth keeping: the manual, the warranty. */
export type ProductLink = { label: string; url: string }
/** A product in a product catalog: bought or wanted, from any store; `images` the main one first. */
export type Product = {
  id: string
  title: string
  brand?: string
  store?: string
  url?: string
  images?: string[]
  price?: number
  list_price?: number
  currency?: string
  quantity?: number
  status?: string
  category?: string
  date?: string
  order_id?: string
  rating?: number
  rating_count?: number
  summary?: string
  features?: string[]
  specs?: ProductSpec[]
  reviews?: ProductReview[]
  related?: RelatedProduct[]
  links?: ProductLink[]
}

export type CriterionType = 'text' | 'number' | 'money' | 'percent' | 'rating' | 'yes_no'
/** A row of a comparison: what every option is compared on; `key` is its id in an option's values. */
export type Criterion = {
  key: string
  label: string
  type: CriterionType
  group?: string
  unit?: string
  currency?: string
  max?: number
  better?: 'higher' | 'lower'
  highlight?: boolean
  note?: string
}
/** One option's value on one criterion; null is "not found". */
export type CompareCell = { value: string | number | boolean | null; note?: string; source?: string; image?: string }
/** An option in a comparison, each value as the agent's sources gave it. */
export type CompareOption = {
  id: string
  title: string
  subtitle?: string
  badge?: string
  best_for?: string
  image?: string
  url?: string
  link_label?: string
  summary?: string
  pros?: string[]
  cons?: string[]
  pick?: boolean
  why?: string
  values: Record<string, CompareCell>
}

export type TileKind = 'number' | 'line' | 'bar' | 'area' | 'pie' | 'histogram' | 'boxplot' | 'scatter' | 'heatmap' | 'treemap' | 'sunburst' | 'sankey' | 'table' | 'text'
/** A tile on a dashboard's 12-column grid; its numbers come from `range` on the spreadsheet `sheet`. */
export type DashboardTile = {
  id: string
  kind: TileKind
  title: string
  note?: string
  sheet?: string
  range?: string
  compare_range?: string
  compare_label?: string
  better?: 'higher' | 'lower'
  trend_range?: string
  series_in?: 'columns' | 'rows'
  stacked?: boolean
  horizontal?: boolean
  bins?: number
  text?: string
  x: number
  y: number
  w: number
  h: number
}
export type ChartSeries = { name: string; values: Array<number | null>; text: string[] }
/** What a tile shows, read from its sheet just now. */
export type TileData =
  | { kind: 'number'; value: number | null; text: string; compare?: { value: number | null; text: string }; trend?: Array<number | null> }
  | { kind: 'chart'; categories: string[]; series: ChartSeries[] }
  | { kind: 'table'; header: string[]; rows: string[][]; numeric: boolean[] }
  | { kind: 'bins'; name: string; bins: Array<{ x0: number; x1: number; count: number }>; sample: string[] }
  | { kind: 'boxes'; boxes: TileBox[]; sample: string[] }
  | { kind: 'points'; x_name: string; y_name: string; groups: Array<{ name: string; points: TilePoint[] }> }
  | { kind: 'matrix'; x: string[]; y: string[]; cells: Array<[number, number, number | null, string]> }
  | { kind: 'tree'; nodes: TreeNode[]; sample: string[] }
  | { kind: 'flows'; nodes: string[]; links: Array<{ source: string; target: string; value: number; text: string }> }
  | { kind: 'text' }
/** A box of a box plot: whiskers at the last values within 1.5 × IQR, outliers past them. */
export type TileBox = { name: string; n: number; low: number; q1: number; median: number; q3: number; high: number; outliers: number[] }
export type TilePoint = { x: number; y: number; x_text: string; y_text: string; label?: string }
export type TreeNode = { name: string; value?: number; text?: string; children?: TreeNode[] }
export type ResolvedTile = DashboardTile & { data?: TileData; error?: string; problems?: string[] }
export type PaletteName = 'artifacts' | 'tableau10' | 'category10' | 'set2' | 'okabe-ito'
export type ScaleName = 'scheme' | 'blues' | 'greens' | 'viridis' | 'cividis'
/** How a dashboard looks (its Customize panel; agents set the same with create_dashboard and update_dashboard). */
export type DashboardLook = { palette?: PaletteName; scale?: ScaleName; font?: string; trends?: false; search?: true }
/** A dashboard as the page draws it: its tiles with their numbers, its look, the sheets it reads. */
export type DashboardInfo = { subtitle?: string; look: DashboardLook; font_href: string | null; sources: Array<{ id: string; title: string }>; tiles: ResolvedTile[] }

/** One source's data as a report's page gets it: a table (a sheet range or a database table), or another item's content. */
export type ReportSourceData =
  | { kind: 'sheet' | 'database'; from: string; range?: string; table?: string; columns: string[]; rows: unknown[][]; text: string[][]; records: Array<Record<string, unknown>>; total?: number | null; total_text?: string }
  | { kind: ItemType; from: string; content: unknown }
/** A report's data, as its page gets it in window.ARTIFACTS: each source by name, the ones that can't be read, and what each reads. */
export type ReportData = {
  read_at: string
  data: Record<string, ReportSourceData>
  errors: Record<string, string>
  sources: Record<string, { reads: string; title: string; url?: string; note?: string }>
}

export type FieldType = 'text' | 'long_text' | 'number' | 'checkbox' | 'select' | 'multi_select' | 'date' | 'url' | 'email' | 'phone' | 'file' | 'person' | 'link'
/** A field of a database table (the server's Field); the first one names each record. */
export type DbField = { id: string; name: string; type: FieldType; choices?: string[]; format?: 'plain' | 'currency' | 'percent'; currency?: string; decimals?: number; link?: string; width?: number }
export type DbTable = { id: string; name: string; fields: DbField[]; count: number }
export type DbPerson = { id: string; name: string; color: string }
export type DbFile = { id: string; name: string; size: number; type: string; url: string }
export type DbValue = string | number | boolean | string[] | DbFile[] | null
/** A record: its values by field id, and its page (notes under its fields, Markdown; read on its own, has_page says one is there). */
export type DbRecord = { id: string; values: Record<string, DbValue>; page: string | null; has_page?: boolean; created_by: string | null; created_at: number; updated_at: number }
/** A database's tables and the space's people (GET /items/:id/database). */
export type DatabaseInfo = { tables: DbTable[]; people: DbPerson[] }
/** One table's records, and the names of the records its links point at, by table. */
export type DbRecords = { table: string; records: DbRecord[]; links: Record<string, Array<{ id: string; label: string }>> }
/** A published database, whole. */
export type DatabaseSnapshot = { tables: Array<{ id: string; name: string; fields: DbField[]; records: DbRecord[] }>; people: DbPerson[] }

export type QuestionType = 'short_text' | 'long_text' | 'number' | 'email' | 'date' | 'single_choice' | 'multi_choice' | 'dropdown' | 'rating' | 'nps' | 'yes_no' | 'ranking' | 'matrix'
export type FormAnswer = string | number | boolean | string[] | Record<string, string> | null
/** A form as the browser draws it: SurveyJS JSON, the reader's own answers, how many people answered. */
/** How a form looks (the server's FormLook): pictures around it, its colour and font, or the space's brand. */
export type FormLook = { cover?: string; logo?: string; side?: string; side_text?: string; side_position?: 'top' | 'center' | 'bottom'; background?: string; color?: string; font?: string; brand?: boolean }
export type FormInfo = {
  survey: Record<string, unknown>
  look?: FormLook
  /** The look's font as a Google Fonts stylesheet. */
  font_href?: string | null
  /** The space's brand, when the look uses it and the space has one. */
  brand?: BrandView | null
  can_customize?: boolean
  mine: { data: Record<string, FormAnswer>; updated_at: number } | null
  /** How many answered (not given on public pages). */
  responses?: number
  closed: boolean
  anonymous: boolean
  sheet: string | null
  can_see_responses: boolean
  /** On a public page: false when it is opened through a shared link (sign in to answer). */
  can_answer?: boolean
}
/** Per question, what people answered (the server's summary). */
export type QuestionSummary = {
  name: string
  title: string
  type: QuestionType
  answered: number
  counts?: Record<string, number>
  other?: string[]
  average?: number | null
  min?: number | null
  max?: number | null
  nps?: number
  average_place?: Record<string, number | null>
  rows?: Record<string, Record<string, number>>
  texts?: string[]
}
export type FormResponses = {
  questions: Array<{ name: string; title: string; type: QuestionType }>
  summary: QuestionSummary[]
  responses: Array<{ id: string; who: string | null; at: number; data: Record<string, FormAnswer> }>
}

/** A node in a diagram; x and y only where people placed it (otherwise the layout places it). */
export type DiagramNode = {
  id: string
  label: string
  shape: 'box' | 'rounded' | 'pill' | 'diamond' | 'circle' | 'cylinder' | 'note'
  description?: string
  color?: 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'gray'
  group?: string
  x?: number
  y?: number
}
/** A workflow as its page reads it: Sim's blocks (shared/workflow-blocks), each with its outputs and handles, its edges, schedule and runs. */
export type WorkflowBlockView = import('@shared/workflow-blocks/index.ts').BlockState & { reference: string; outputs: Record<string, import('@shared/workflow-blocks/types.ts').OutputFieldDefinition>; handles: string[] }
export type WorkflowBlockRun = { status: 'running' | 'waiting' | 'done' | 'failed' | 'skipped'; started_at?: number; ended_at?: number; input?: unknown; output?: Record<string, unknown>; error?: string }
export type WorkflowRun = { id: string; status: 'running' | 'paused' | 'done' | 'failed'; started_by: string; only_block: string | null; input: Record<string, unknown>; blocks: Record<string, WorkflowBlockRun>; output: unknown; /** The block the result came from: a Response block (its data), or the last block to finish. */ result_block: string | null; error: string | null; started_at: number; ended_at: number | null }
export type WorkflowView = {
  description: string
  blocks: Record<string, WorkflowBlockView>
  edges: import('@shared/workflow-blocks/index.ts').EdgeState[]
  variables: Record<string, import('@shared/workflow-blocks/index.ts').WorkflowVariable>
  workflows: Array<{ id: string; title: string; inputs: Array<{ name: string; type: string }> }>
  skills: Array<{ id: string; name: string; description: string; builtin: boolean }>
  /** The space's items an Agent can update (its Artifacts). */
  items?: Array<{ id: string; title: string; type: string }>
  schedule: { cron: string; timezone: string; next_run_at: number; last_run_at: number | null; last_status: string | null; failures: number; paused: number } | null
  /** Each Webhook Trigger block's URL: block id → URL. */
  webhooks?: Record<string, string>
  /** Each App trigger block's state in Composio: switched on (its trigger id), or why not. */
  appTriggers?: Record<string, { trigger_id: string | null; error: string | null } | null>
  runs: WorkflowRun[]
  /** The workflow as the engine runs it: its saved JSON as loaded (description, blocks, edges, variables, who it runs as). The JSON tab shows it. */
  document?: import('@shared/workflow-blocks/index.ts').WorkflowState
  /** Its runs' computer (the VM tab): size, internet, and the files (from Data) put in every run's computer. */
  computer?: import('@shared/workflow-blocks/index.ts').WorkflowComputer
  /** Where runs' computers come from (`docker`, a VM service; null: runs get none), and the computers of its runs going on now. */
  vm?: { provider: string | null; running: Array<{ runId: string; name: string; provider: string; generation: number; createdAt: number }> }
}
/** A file in the person's Data (theirs, not a space's: a workflow in any of their spaces can use it), and the workflows whose runs get it. */
export type DataFile = { id: string; name: string; type: string; size: number; url: string; createdAt: number; usedBy: Array<{ id: string; title: string; spaceId: string }> }
export type DiagramEdge = { id: string; from: string; to: string; label?: string; style?: 'solid' | 'dashed'; arrow?: 'end' | 'both' | 'none' }
export type DiagramGroup = { id: string; label: string }
export type DiagramData = { subtitle?: string; direction: 'TB' | 'LR' | 'BT' | 'RL'; nodes: DiagramNode[]; edges: DiagramEdge[]; groups: DiagramGroup[] }

/** An entry on a timeline: a phase (spans its entries), a task (start to end, both days included) or a milestone (one day). */
export type TimelineEntry = {
  id: string
  title: string
  kind: 'phase' | 'task' | 'milestone'
  start: string
  end?: string
  phase?: string
  progress?: number
  status?: 'planned' | 'active' | 'done' | 'at_risk' | 'blocked'
  owner?: string
  note?: string
  url?: string
}
/** `to` starts after `from` finishes. */
export type TimelineDependency = { from: string; to: string }

export type PdfRect = { x: number; y: number; w: number; h: number }
/** An option of a poll (the server's PollOption). */
export type PollOption = { id: string; title: string; description?: string; image?: string; url?: string; added_by?: string }
export type PollVoter = { id: string; name: string; color: string }
/** Where a poll's votes are kept: a sheet's tab or a database's table. */
export type PollVotesIn = { kind: 'sheet' | 'database'; item_id: string; item_title: string; where: string }
/**
 * A poll as people see it (GET /items/:id/poll), counted from its votes: its settings, each option's votes and
 * voters (none when anonymous), the leaders, what this person picked, where the votes are, what is wrong there.
 */
export type PollResults = {
  description?: string
  multiple?: boolean
  max_choices?: number
  anonymous?: boolean
  open_options?: boolean
  closed?: boolean
  closes_at?: string
  open: boolean
  voters: number
  votes_cast: number
  options: Array<PollOption & { votes: number; voters?: PollVoter[] }>
  leaders: string[]
  mine: string[]
  votes_in: PollVotesIn | null
  problems: string[]
}
/** A published poll's counts (no names). */
export type PollCounts = { voters: number; votes: number; leaders: string[]; open: boolean; counts: Record<string, number> }

/** A Kanban board's card: a record of a database table or a row of a sheet; `key` is its connection and record (or row). */
export type KanbanCard = { key: string; source: string; ref: string; title: string; values: Array<{ field: string; name: string; kind: string; text: string; color?: string }> }
export type KanbanColumn = { name: string; cards: KanbanCard[] }
/** One connection of a board: a database table or a sheet's rows, and the field whose value is a card's column. */
export type KanbanSource = { id: string; kind: 'database' | 'sheet'; item_id: string; item_title: string; where: string; table?: string; tab?: string; range?: string; key?: string; group: string; title: string; fields: string[]; error?: string }
/** `group` is set on a public page (which says nothing of the board's sources): the field the columns come from. */
export type KanbanBoard = { description?: string; sources: KanbanSource[]; columns: KanbanColumn[]; problems: string[]; group?: string }
/** A card's whole record or row, as its panel shows it. */
export type KanbanCardField = { id: string; name: string; kind: string; text: string; value: string | number | boolean | null; choices?: string[]; editable: boolean }
export type KanbanCardDetails = { card: KanbanCard; column: string; source: { kind: 'database' | 'sheet'; item_id: string; item_title: string; where: string }; fields: KanbanCardField[] }
/** What a board can connect to: the space's databases and sheets. */
export type KanbanConnectable = {
  databases: Array<{ id: string; title: string; tables: Array<{ id: string; name: string; fields: Array<{ id: string; name: string; type: string }> }> }>
  sheets: Array<{ id: string; title: string; tabs: Array<{ name: string; header: string[] }> }>
}
/** A media item's data (the server's MediaData): its file or the YouTube/Vimeo video it plays, and its words. */
export type MediaData = {
  kind?: 'video' | 'audio' | 'image'
  file?: { url: string; name: string; mime: string; size: number }
  embed?: { provider: 'youtube' | 'vimeo'; url: string }
  description?: string
  duration?: number
  width?: number
  height?: number
  chapters?: Array<{ at: number; title: string }>
  transcript?: Array<{ at: number; end?: number; text: string; speaker?: string }>
}

/** An invoice: its number, who it is from and to, the days issued and due, price lines, and how to pay (invoices/invoice.ts). */
export type InvoiceLine = { id: string; item: string; description?: string; quantity: number; unit_price: number; unit?: string }
export type InvoiceParty = { company?: string; contact?: string; email?: string; address?: string }
export type InvoiceData = { number: string; from: InvoiceParty; client: InvoiceParty; issued: string; due: string; lines: InvoiceLine[]; currency: string; discount_percent?: number; tax_percent?: number; payment?: string; notes?: string }
export type InvoicePayment = { paid_on: string; amount: number; currency: string; note?: string | null; marked_by?: string | null }
/** Where a space lists its invoices (a sheet's tab or a database's table), or what is wrong with it. */
export type InvoiceListPlace = { kind: 'sheet' | 'database'; item_id: string; item_title: string; where: string; problem?: string }
export type InvoiceInfo = { data: InvoiceData; totals: { subtotal: number; discount: number; tax: number; total: number }; status: 'draft' | 'sent' | 'overdue' | 'paid'; overdue: boolean; payment: InvoicePayment | null; list: InvoiceListPlace | null; published: { published: boolean; slug: string | null; changed: boolean } }

export type CalendarColor = 'blue' | 'orange' | 'teal' | 'yellow' | 'pink' | 'green' | 'purple' | 'red'
/** A calendar's event, on its day ("2026-11-04") or at its time ("2026-11-04T14:30"); `end` is its last day, or its end time. */
export type CalendarEvent = { id: string; title: string; start: string; end?: string; all_day: boolean; location?: string; notes?: string; color?: CalendarColor }
export type CalendarView = 'month' | 'week' | 'list'
export type CalendarData = { view: CalendarView; events: CalendarEvent[] }

export type Vec3 = [number, number, number]
export type SceneShape = 'box' | 'sphere' | 'cylinder' | 'cone' | 'torus' | 'plane' | 'capsule' | 'text' | 'model' | 'light' | 'group'
/** An object in a 3D scene (the server's SceneObject): positions and sizes in meters, turns in degrees. */
export type SceneObject = {
  id: string
  parent?: string
  name: string
  shape: SceneShape
  position: Vec3
  rotation: Vec3
  scale: Vec3
  width?: number
  height?: number
  depth?: number
  radius?: number
  radius_top?: number
  tube?: number
  length?: number
  text?: string
  model?: string
  light?: 'point' | 'spot' | 'directional'
  intensity?: number
  target?: Vec3
  color?: string
  metalness?: number
  roughness?: number
  opacity?: number
  emissive?: string
  emissive_intensity?: number
  image?: string
  wireframe?: boolean
  motion?: 'spin' | 'float' | 'pulse'
  speed?: number
  axis?: 'x' | 'y' | 'z'
  label?: boolean
  notes?: string
  hidden?: boolean
}
export type SceneSavedView = { id: string; name: string; position: Vec3; target: Vec3 }
export type SceneData = {
  description?: string
  background: string
  ground: 'shadow' | 'grid' | 'none'
  lighting: 'studio' | 'daylight' | 'night' | 'none'
  camera: { position: Vec3; target: Vec3; fov: number }
  views: SceneSavedView[]
  objects: SceneObject[]
}

/** A connection as the Connect dialog sends it. */
export type KanbanSourceInput = { id?: string; database?: string; table?: string; sheet?: string; tab?: string; range?: string; group: string; title?: string; fields?: string[]; key?: string }

/** What a chat message sent from the box over a selection is about: what a comment can be on, or records ticked in a database table. */
export type ChatAnchor = Anchor | { kind: 'records'; table: string; ids: string[]; fields?: string[]; label: string }

export type Anchor =
  | { kind: 'text'; quote: string }
  /** A picture, chart, diagram, shape or text box in a document: what it is (`key`) and which of the same (`n`, from 1). */
  | { kind: 'figure'; key: string; n: number; label: string }
  | { kind: 'pdf'; page: number; quote: string; rects: PdfRect[] }
  /** A cell ("B4") or a range ("B4:D9") on a sheet's tab. */
  | { kind: 'cell'; tab: string; sheetId: string; cell: string }
  /** A chart, picture, shape or slicer on a sheet's tab. */
  | { kind: 'object'; tab: string; object: 'chart' | 'picture' | 'shape' | 'slicer'; id: number; label: string }
  | { kind: 'slide'; slide: number; slideId?: number; shape?: number; label?: string; quote?: string; from?: [number, number]; to?: [number, number]; cells?: { from: [number, number]; to: [number, number] } }
  | { kind: 'element'; board: string; path: string; label: string; html?: string }
  /** A place on a map, by its id; `label` is its title. */
  | { kind: 'place'; id: string; label: string }
  /** A ticker on a stock chart, by its id; `label` is its symbol and name. */
  | { kind: 'ticker'; id: string; label: string }
  /** An option in a comparison, or its value on one criterion (by key); `label` names it. */
  | { kind: 'option'; id: string; criterion?: string; label: string }
  /** A tile on a dashboard, by its id; `label` is its title. */
  | { kind: 'tile'; id: string; label: string }
  /** A record in a database, by its id; `label` is "Table › its first field". */
  | { kind: 'record'; id: string; label: string }
  /** A product in a product catalog, by its id; `label` is its title. */
  | { kind: 'product'; id: string; label: string }
  /** A card on a Kanban board, by its key; `label` is its title. */
  | { kind: 'card'; id: string; label: string }
  /** An event on a calendar, by its id; `label` is its title. */
  | { kind: 'event'; id: string; label: string }
  /** A price line of an invoice, by its id; `label` is its item. */
  | { kind: 'clause'; id: string; label: string }
  /** A block of a wiki page, by its id; `label` is its text. */
  | { kind: 'block'; id: string; label: string; quote?: string }
  /** A moment of a video or a sound, in seconds; `label` is it as people read it ("1:23"). */
  | { kind: 'moment'; at: number; label: string }
  /** A spot on a picture, 0–1 across and down from its top left. */
  | { kind: 'spot'; x: number; y: number; label: string }
  /** An object in a 3D scene, by its id, and the point on it the pin is at (in its own coordinates); `label` is its name. */
  | { kind: 'part'; id: string; at?: Vec3; label: string }
  /** A question on a form, by its name; `label` is its title. */
  | { kind: 'question'; name: string; label: string }
  /** A node in a diagram, by its id; `label` is its label. */
  | { kind: 'node'; id: string; ids?: string[]; label: string }
  /** An entry on a timeline, by its id; `label` is its title. */
  | { kind: 'entry'; id: string; label: string }
  /** Lines `from`–`to` (from 1) of a file in a code item or a page; `quote` is what they said then. */
  | { kind: 'lines'; path: string; from: number; to: number; quote: string }
export type Author = { id: string; name: string; color: string; agent: string | null }
export type Thread = {
  id: string
  item_id: string
  item_title: string
  item_type: ItemType
  anchor: Anchor
  resolved: boolean
  comments: Array<{ id: string; author: Author; body: string; created_at: number }>
}
export type BrandLink = { label: string; url: string }
/** The page's own colours, each #rrggbb or '' for Folio's. */
export type PaletteSet = { page: string; surface: string; text: string; muted: string; border: string }
export type Palette = { light: PaletteSet; dark: PaletteSet }
export type BrandHeader = { style: 'plain' | 'brand' | 'dark'; logo_size: 'sm' | 'md' | 'lg'; show_title: boolean; nav: BrandLink[]; cta: BrandLink | null }
export type BrandCover = { show: boolean; style: 'color' | 'image' }
export const SOCIAL_NETWORKS = ['linkedin', 'x', 'instagram', 'facebook', 'youtube', 'github', 'tiktok', 'threads', 'bluesky', 'dribbble', 'behance', 'medium'] as const
export type SocialNetwork = (typeof SOCIAL_NETWORKS)[number]
export type BrandSocial = { network: SocialNetwork; url: string }
/** A brand as public pages wear it: pictures as addresses, the fonts' stylesheet. */
export type BrandView = {
  id: string
  name: string
  website: string
  tagline: string
  logo: string | null
  logo_dark: string | null
  icon: string | null
  color: string
  accent: string
  theme: 'light' | 'dark' | 'auto'
  palette: Palette
  heading_font: string
  body_font: string
  font_href: string | null
  header: BrandHeader
  cover: BrandCover
  cover_image: string | null
  footer: string
  links: BrandLink[]
  email: string
  social: BrandSocial[]
  share_image: string | null
  updated_at: number
}
/** One of a person's brands (Settings › Brands). */
export type Brand = Omit<BrandView, BrandImageKind | 'font_href'> & {
  owner_id: string
  logo: string | null
  logo_dark: string | null
  icon: string | null
  cover_image: string | null
  share_image: string | null
  is_default: boolean
  created_at: number
  updated_at: number
  view: BrandView
}
export const BRAND_IMAGES = ['logo', 'logo_dark', 'icon', 'cover_image', 'share_image'] as const
export type BrandImageKind = (typeof BRAND_IMAGES)[number]
/** An item's publishing: its public address, its options, its space's brand and the owner's brands. */
export type PublishInfo = {
  published: boolean
  slug: string | null
  path: string | null
  published_at: number | null
  download: boolean
  copy: boolean
  /** Only the item on a padded page, without the brand's header and footer. */
  plain: boolean
  /** Edited since it was published: the public page still shows the published version. */
  changed: boolean
  /** A design: everything on its canvas, and which of it is chosen to publish. */
  frames: DesignFrame[] | null
  brand_id: string | null
  brands: Array<{ id: string; name: string; view: BrandView }>
}
/** A board on a design's canvas at one width: the board itself (frame 0) or one of its extra views. */
export type DesignFrame = {
  key: string
  path: string
  frame: number
  title: string
  width: number
  height: number
  kind: 'page' | 'screen' | 'component'
  component: boolean
  chosen?: boolean
}
/** What a public page shows first: the item, its brand, and what the page offers. */
export type PublicMeta = {
  via: 'publish' | 'link'
  link_role: Role | null
  item: Pick<Item, 'id' | 'type' | 'title' | 'updated_at' | 'created_by_agent' | 'data'>
  space: { id: string; title: string }
  owner_name: string
  brand: BrandView | null
  download: boolean
  copy: boolean
  plain: boolean
  viewer: { signed_in: boolean; name: string | null; open: string | null }
}
export type GoogleFont = { family: string; category: string; weights: string; italics: boolean }

export type ApiKey = {
  id: string
  name: string
  kind: AgentKind
  prefix: string
  created_at: number
  last_used_at: number | null
  space_count: number
  /** The spaces it was added to, which are all it sees, and its role in each. */
  spaces: Array<{ space_id: string; role: Role }>
  /** Its Folio helper is connected: ready for @mentions. */
  online: boolean
}
export const AGENT_KIND_LABEL: Record<AgentKind, string> = { claude_code: 'Claude Code', codex: 'Codex', other: 'Other agent', artifact: 'Built-in agent' }
export const AGENT_STATUS_LABEL: Record<AgentStatus, string> = {
  working: 'working on a request',
  online: 'online, ready for @mentions',
  active: 'working in this space',
  offline: 'offline',
}

export class ApiError extends Error {
  status: number
  /** The error response body (e.g. a design save's stale files). */
  data: unknown
  constructor(status: number, message: string, data?: unknown) {
    super(message)
    this.status = status
    this.data = data
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body && !isForm ? { 'content-type': 'application/json' } : undefined,
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? `Request failed (${res.status})`, data)
  return data as T
}

/** A file's bytes (a weather map's grids). */
async function binary(path: string): Promise<ArrayBuffer> {
  const res = await fetch(`/api${path}`, { credentials: 'same-origin' })
  if (!res.ok) throw new ApiError(res.status, ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Request failed (${res.status})`)
  return res.arrayBuffer()
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  getBinary: binary,
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, body),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  del: <T>(path: string) => request<T>('DELETE', path),
}

export const ROLE_LABEL: Record<Role, string> = { view: 'Can view', comment: 'Can comment', edit: 'Can edit', owner: 'Owner' }
/** The roles a space can give a person or an agent (it has one owner). */
export const SHARE_ROLES: Role[] = ['view', 'comment', 'edit']
const RANK: Record<Role, number> = { view: 0, comment: 1, edit: 2, owner: 3 }
export const atLeast = (role: Role | null | undefined, min: Role) => !!role && RANK[role] >= RANK[min]

/** A version of a code item's or a page's files: who made it, when, and the files it changed. */
export type CodeVersion = { version: number; message: string; by: string; agent: string | null; created_at: number; changed: string[] }
/** One file two versions differ in, as it was and as it is (null: it didn't exist). */
export type CodeChange = { path: string; before: string | null; after: string | null }
