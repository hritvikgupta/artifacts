/** Kanban boards: cards in columns from the space's databases and spreadsheets — make one, read it, change it, see it. */
import { viewerOf } from '../../auth.ts'
import { z } from 'zod'
import { createKanbanItem, itemUrl } from '../../items.ts'
import { addCard, type Board, cleanSources, deleteCards, editCard, kanbanData, moveCard, renameColumn, resolveKanban, saveKanban, setColumns, type SourceInput } from '../../kanbans/kanban.ts'
import { renderView } from '../../render/view.ts'
import { type Item, requireItem, requireSpace, updateItem } from '../../spaces.ts'
import { expectKind, failure, PUBLIC_URL, run, type ToolContext, withImages } from '../util.ts'

const source = z
  .object({
    id: z.string().optional().describe('A short id for this connection (cards\' keys start with it); made when left out.'),
    database: z.string().optional().describe('A database item in this space: its records are the cards.'),
    table: z.string().optional().describe('With database: the table, by name or id (needed when it has more than one).'),
    sheet: z.string().optional().describe('Or a spreadsheet item in this space: its rows are the cards, under a header row.'),
    tab: z.string().optional().describe('With sheet: the tab (default the first).'),
    range: z.string().optional().describe('With sheet: the block, header row on top ("A1:F200", or "Tasks!A1:F200"). Left out, every row of the tab\'s used range, so rows added later show.'),
    group: z.string().describe('The field (a database\'s select, person or text field) or the sheet\'s column, by its header, whose value is the card\'s column: "Status", "Stage", "Owner".'),
    title: z.string().optional().describe('The field or column a card is titled by (default: the table\'s first field; the sheet\'s first column that is not group or key).'),
    fields: z.array(z.string()).max(8).optional().describe('Fields or columns shown on each card under its title, in order (default: up to three of the table\'s select, person, date, number and checkbox fields; the sheet\'s two columns after the title).'),
    key: z.string().optional().describe('With sheet: a column of unique ids (an "ID" column). Without one a card is known by its row number, so inserting rows above it moves its place and comments to another card.'),
  })
  .describe('One connection: a database table, or a spreadsheet block.')

const card = z.string().describe('A card\'s key from read_kanban.')

/** The board as an agent reads it: its connections, then each column with its cards. */
function view(item: Item, board: Board) {
  return {
    item_id: item.id,
    title: item.title,
    url: itemUrl(PUBLIC_URL, item),
    ...(board.description ? { description: board.description } : {}),
    sources: board.sources.map((s) => ({
      id: s.id,
      [s.kind]: { item_id: s.item_id, title: s.item_title, [s.kind === 'database' ? 'table' : 'cells']: s.where },
      group: s.group,
      title: s.title,
      fields: s.fields,
      ...(s.error ? { error: s.error } : {}),
    })),
    columns: board.columns.map((c) => ({
      column: c.name || '(no value)',
      count: c.cards.length,
      cards: c.cards.map((x) => ({ card: x.key, title: x.title, ...(x.values.length ? { values: Object.fromEntries(x.values.map((v) => [v.name, v.text])) } : {}) })),
    })),
    ...(board.problems.length ? { problems: board.problems } : {}),
  }
}

/** What to fix before people use it. */
function checks(board: Board): string[] {
  const out = [...board.problems]
  if (!board.sources.length) out.push('Not connected: give sources (a database table or a spreadsheet block).')
  const cards = board.columns.flatMap((c) => c.cards)
  const none = board.columns.find((c) => !c.name)
  if (none) out.push(`${none.cards.length} card${none.cards.length === 1 ? ' has' : 's have'} no value in the group field, so they sit in a column of their own; give them one.`)
  const untitled = cards.filter((c) => !c.title.trim()).length
  if (untitled) out.push(`${untitled} card${untitled === 1 ? ' has' : 's have'} no title.`)
  if (board.columns.filter((c) => c.name).length === 1) out.push('One column only: a board shows work moving between stages; group by a field with the stages.')
  return out
}

export function registerKanbanTools({ server, actor }: ToolContext) {
  server.registerTool(
    'create_kanban',
    {
      description:
        'Add a Kanban board to a space: cards in columns, as on Trello or Jira. It holds no cards of its own: connect it to a database table, a spreadsheet, or several of both (sources), and their records and rows are the cards, in columns by each one\'s group field. Moving a card writes its new column into that record or row, so the table, the sheet and the board agree; a change to the table or the sheet shows on the board. Make the database or sheet first (create_database, create_sheet). Read guide topic "kanban" first; check it with render_kanban.',
      inputSchema: {
        space_id: z.string(),
        title: z.string().describe('What the board tracks: "Hiring pipeline", "Sprint 14", "Content plan".'),
        description: z.string().optional().describe('One line under the title: what moves through it and who works it.'),
        sources: z.array(source).max(10).optional(),
        columns: z.array(z.string()).max(60).optional().describe('The columns in order, empty ones included ("Backlog", "In progress", "Review", "Done"). Left out: a select field\'s choices in their order, then every other value the cards have.'),
      },
    },
    run((a: { space_id: string; title: string; description?: string; sources?: SourceInput[]; columns?: string[] }) => {
      requireSpace(a.space_id, actor, 'edit')
      const item = createKanbanItem(a.space_id, actor, a.title, a)
      const board = resolveKanban(item)
      return { ...view(item, board), checks: checks(board) }
    }),
  )

  server.registerTool(
    'read_kanban',
    {
      description: 'A Kanban board as it is now: its connections (which table or sheet, which field makes the columns), then each column in order with its cards — each card\'s key (what update_kanban and comment take), title and the fields it shows.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    run(({ item_id }: { item_id: string }) => {
      const { item } = requireItem(item_id, actor)
      expectKind(item, 'kanban')
      return view(item, resolveKanban(item))
    }),
  )

  server.registerTool(
    'update_kanban',
    {
      description:
        'Change a Kanban board: its title and description; its connections (sources, a whole list: it replaces them); rename columns (on the board and in its tables and sheets: a select\'s choice, a text field\'s values, a sheet column\'s cells); its columns (a whole list in order: reorders them, adds empty ones, removes empty ones); move cards (to a column, before a card or last — this writes the column into the card\'s record or row); add cards (a record in the table or a row under the sheet\'s last, in a column); change a card\'s fields; delete cards (the record from the database, the row from the sheet — only when the person asked for it). Changes apply in that order. You can also change the database or sheet with their own tools: the board shows it.',
      inputSchema: {
        item_id: z.string(),
        title: z.string().optional(),
        description: z.string().optional(),
        sources: z.array(source).max(10).optional(),
        columns: z.array(z.string()).max(60).optional(),
        move_cards: z.array(z.object({ card, column: z.string().describe('The column\'s name; "" for no value.'), before: z.string().optional().describe('The key of the card it goes before; left out, last in the column.') })).max(100).optional(),
        add_cards: z
          .array(z.object({ column: z.string(), title: z.string(), values: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).optional().describe('Other fields, by name: { "Owner": "Dana", "Due": "2026-11-20" }.'), source: z.string().optional().describe('The connection\'s id, when the board has more than one.') }))
          .max(100)
          .optional(),
        change_cards: z.array(z.object({ card, values: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])).describe('Fields by name; null clears one.') })).max(100).optional(),
        rename_columns: z.array(z.object({ from: z.string(), to: z.string() })).max(60).optional().describe('Columns renamed: { "from": "Doing", "to": "In progress" }. A person field\'s columns are people and keep their names.'),
        delete_cards: z.array(card).max(100).optional().describe('Cards deleted with their record or row. Deleting can\'t be undone from the board; move a card to a "Won\'t do" or "Archived" column to keep it.'),
      },
    },
    run((a: {
      item_id: string
      title?: string
      description?: string
      sources?: SourceInput[]
      columns?: string[]
      move_cards?: Array<{ card: string; column: string; before?: string }>
      add_cards?: Array<{ column: string; title: string; values?: Record<string, unknown>; source?: string }>
      change_cards?: Array<{ card: string; values: Record<string, unknown> }>
      rename_columns?: Array<{ from: string; to: string }>
      delete_cards?: string[]
    }) => {
      const fresh = () => {
        const { item } = requireItem(a.item_id, actor, 'edit')
        expectKind(item, 'kanban')
        return item
      }
      let item = fresh()
      if (a.description !== undefined || a.sources) saveKanban(item, { ...kanbanData(item), ...(a.description !== undefined ? { description: a.description } : {}), ...(a.sources ? { sources: cleanSources(a.sources, item.space_id) } : {}) })
      for (const r of a.rename_columns ?? []) renameColumn(fresh(), actor, r.from, r.to)
      if (a.columns) setColumns(fresh(), a.columns)
      const added: string[] = []
      for (const m of a.move_cards ?? []) moveCard(fresh(), actor, m.card, m.column, m.before)
      for (const c of a.add_cards ?? []) added.push(addCard(fresh(), actor, c).card)
      for (const c of a.change_cards ?? []) editCard(fresh(), actor, c.card, c.values)
      const deleted = a.delete_cards?.length ? deleteCards(fresh(), actor, a.delete_cards).deleted : []
      if (a.title?.trim()) updateItem(a.item_id, { title: a.title })
      item = fresh()
      const board = resolveKanban(item)
      return { ...view(item, board), ...(added.length ? { added } : {}), ...(deleted.length ? { deleted } : {}), checks: checks(board) }
    }),
  )

  server.registerTool(
    'render_kanban',
    {
      description: 'See a Kanban board as people do: a screenshot of every column with its cards, plus checks (cards with no column or no title, a connection that broke) and errors the page hit.',
      inputSchema: { item_id: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ item_id }: { item_id: string }) => {
      try {
        const { item } = requireItem(item_id, actor)
        expectKind(item, 'kanban')
        const r = await renderView(item, viewerOf(actor), { width: 1280, height: 860, max: 2 })
        const board = resolveKanban(item)
        return withImages({ ...view(item, board), checks: checks(board), page_errors: r.page_errors }, r.images.map((img, i) => ({ caption: `${item.title}${i ? ` (part ${i + 1})` : ''}:`, jpeg: img.jpeg })))
      } catch (err) {
        return failure(err)
      }
    },
  )
}
