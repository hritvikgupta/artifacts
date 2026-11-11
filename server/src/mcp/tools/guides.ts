/** The guides: how each kind of item works and what good work looks like, read before the first one. */
import fs from 'node:fs'
import { z } from 'zod'
import { run, type ToolContext } from '../util.ts'
import { instructions as wordcraftInstructions } from '../../words/craft.ts'
import { instructions as gridcraftInstructions } from '../../sheets/grid.ts'
import { instructions as deckcraftInstructions } from '../../slides/craft.ts'

export const GUIDE_TOPICS = ['page-design', 'page-games', 'page-3d', 'page-simulations', 'page-art', 'design', 'sheets', 'docs', 'slides', 'maps', 'compare', 'dashboards', 'reports', 'forms', 'diagrams', 'timelines', 'databases', 'catalog', 'kanban', 'polls', 'calendar', 'media', 'scenes', 'weather', 'stocks', 'wikis', 'whiteboards', 'invoices', 'code', 'pages', 'pdfs', 'collaboration'] as const
const GUIDES = Object.fromEntries(GUIDE_TOPICS.map((t) => [t, fs.readFileSync(new URL(`../../guides/${t}.md`, import.meta.url), 'utf8')]))

// The document editor is WordCraft: its own instructions to agents, word for word, close the docs guide.
GUIDES.docs += `\n## WordCraft's own instructions\n\nWhat WordCraft itself tells an agent, word for word. Here its tools carry the \`doc_\` prefix and take the document's \`item_id\` (\`execute\` is \`doc_execute\`, \`batch\` is \`doc_batch\`, \`page_layout\` is \`doc_page_layout\`), and Artifacts keeps the file: for \`new_document\` and \`open_document\` use \`create_doc\`, for \`render_page\` use \`render_doc\`, for \`save\` use \`export_doc\`.\n\n${wordcraftInstructions}\n`

// The spreadsheet is GridCraft: its own instructions to agents, word for word, close the sheets guide.
GUIDES.sheets += `\n## GridCraft's own instructions\n\nWhat GridCraft itself tells an agent, word for word. Here its tools carry the \`sheet_\` prefix and take the sheet's \`item_id\` (\`write_range\` is \`sheet_write_range\`, \`execute_command\` is \`sheet_execute_command\`), and Artifacts keeps the file: for \`open_workbook\` use \`create_sheet\`, for \`save_workbook\` use \`export_sheet\`, for \`undo\` use \`sheet_undo\` (there is no redo).\n\n${gridcraftInstructions}\n`

// The slide editor is DeckCraft: its own instructions to agents, word for word, close the slides guide.
GUIDES.slides += `\n## DeckCraft's own instructions\n\nWhat DeckCraft itself tells an agent, word for word. Here its tools carry the \`slides_\` prefix and take the deck's \`item_id\` (\`run_command\` is \`slides_run_command\`, \`add_slide\` is \`slides_add_slide\`), and Artifacts keeps the file: for \`new_presentation\` and \`open_presentation\` use \`create_slides\`, for \`save_presentation\` and \`export\` use \`export_slides\`, for \`render_slide\` and \`screenshot\` use \`render_slides\`.\n\n${deckcraftInstructions}\n`

export function registerGuideTools({ server }: ToolContext) {
  server.registerTool(
    'guide',
    {
      description:
        'How one kind of Artifacts item works and how to make it professional: its tools, the right order of work, how to check your result, and craft rules. Read the topic once before you first work on that kind of item. Topics: design (landing pages, app screens, visuals), sheets, docs, slides, maps (places on a map), compare (options side by side), dashboards (dashboards from sheets), reports (free-form report pages: words, live numbers, charts and tables from sheets and databases, and the space\'s other items, in one published page), forms (forms and surveys), diagrams (flowcharts, architectures, org charts), timelines (roadmaps and schedules), databases (Airtable-style tables of records: CRMs, trackers, inventories), catalog (product catalogs: a shopping history, a wish list, gift ideas), kanban (Kanban boards: cards in columns from a database table or a spreadsheet), polls (a question people vote on; votes kept in a sheet or a database table), calendar (events on their days and times), media (videos, sounds and pictures reviewed with comments at a moment or a spot), scenes (interactive 3D scenes: objects, models, lights and motion people turn around and click), weather (weather maps: cities, states and countries with their real forecasts over heat maps of the next ten days), stocks (stock charts: stocks, ETFs, indexes and crypto with live prices, a chart and a table), wikis (Notion-style pages of blocks: handbooks, briefs, meeting notes and runbooks, with pages inside pages), whiteboards (an endless shared canvas: shapes, sticky notes, text, arrows, pen strokes, pictures you draw and sections, arranged with people live), invoices (bills a client pays, marked paid when the money arrives, listed in a sheet or database), code (files people read, edit and review), pages (working web pages and small apps), pdfs, collaboration (sharing, comments, versions).',
      inputSchema: { topic: z.enum(GUIDE_TOPICS) },
      annotations: { readOnlyHint: true },
    },
    run(({ topic }: { topic: (typeof GUIDE_TOPICS)[number] }) => GUIDES[topic]),
  )
}
