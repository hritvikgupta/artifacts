/** The guides: how each kind of item works and what good work looks like, read before the first one. */
import fs from 'node:fs'
import { z } from 'zod'
import { designSystemList, findEntry, templateGuide, templateList } from '../../code/library.ts'
import { INTEGRATIONS } from '../../../../shared/integrations.ts'
import { run, type ToolContext, withoutEngineName } from '../util.ts'
import { themeList } from '../../reports/theme.ts'
import { instructions as wordcraftInstructions } from '../../words/craft.ts'
import { instructions as gridcraftInstructions } from '../../sheets/grid.ts'
import { instructions as deckcraftInstructions } from '../../slides/craft.ts'

export const GUIDE_TOPICS = ['prototype', 'website', 'page-design', 'page-games', 'page-3d', 'page-simulations', 'page-art', 'design', 'sheets', 'docs', 'slides', 'maps', 'compare', 'dashboards', 'reports', 'forms', 'diagrams', 'timelines', 'databases', 'catalog', 'kanban', 'polls', 'calendar', 'media', 'scenes', 'weather', 'stocks', 'wikis', 'whiteboards', 'invoices', 'workflows', 'workflow-blocks', 'code', 'pages', 'pdfs', 'collaboration'] as const
// A guide's front matter (its name, and where its text came from) is for people keeping the files, not for the agent.
const GUIDES = Object.fromEntries(GUIDE_TOPICS.map((t) => [t, fs.readFileSync(new URL(`../../guides/${t}.md`, import.meta.url), 'utf8').replace(/^---\n[\s\S]*?\n---\n+/, '')]))

// The document editor is WordCraft: its own instructions to agents, word for word, close the docs guide.
GUIDES.docs += `\n## WordCraft's own instructions\n\nWhat WordCraft itself tells an agent, word for word. Here its tools carry the \`doc_\` prefix and take the document's \`item_id\` (\`execute\` is \`doc_execute\`, \`batch\` is \`doc_batch\`, \`page_layout\` is \`doc_page_layout\`), and Artifacts keeps the file: for \`new_document\` and \`open_document\` use \`create_doc\`, for \`render_page\` use \`render_doc\`, for \`save\` use \`export_doc\`.\n\n${wordcraftInstructions}\n`

// The spreadsheet is GridCraft: its own instructions to agents, word for word, close the sheets guide,
// naming it "the spreadsheet engine" as everything else Artifacts shows does (withoutEngineName).
GUIDES.sheets += `\n## The spreadsheet engine's own instructions\n\nWhat the spreadsheet engine itself tells an agent, word for word. Here its tools carry the \`sheet_\` prefix and take the sheet's \`item_id\` (\`write_range\` is \`sheet_write_range\`, \`execute_command\` is \`sheet_execute_command\`), and Artifacts keeps the file: for \`open_workbook\` use \`create_sheet\`, for \`save_workbook\` use \`export_sheet\`, for \`undo\` use \`sheet_undo\` (there is no redo).\n\n${gridcraftInstructions}\n`
GUIDES.sheets = withoutEngineName(GUIDES.sheets)

// The slide editor is DeckCraft: its own instructions to agents, word for word, close the slides guide.
GUIDES.slides += `\n## DeckCraft's own instructions\n\nWhat DeckCraft itself tells an agent, word for word. Here its tools carry the \`slides_\` prefix and take the deck's \`item_id\` (\`run_command\` is \`slides_run_command\`, \`add_slide\` is \`slides_add_slide\`), and Artifacts keeps the file: for \`new_presentation\` and \`open_presentation\` use \`create_slides\`, for \`save_presentation\` and \`export\` use \`export_slides\`, for \`render_slide\` and \`screenshot\` use \`render_slides\`.\n\n${deckcraftInstructions}\n`

// The report guide ends with the themes there are.
GUIDES.reports += `\n## Themes\n\n${themeList()}\n`

// A prototype and a website start from a template: each of their guides ends with the templates there
// are (read from their folders), and each template has a guide of its own, by its id.
const TEMPLATED = { prototype: 'prototype', website: 'website' } as const
const withTemplates = (topic: keyof typeof TEMPLATED) =>
  `${GUIDES[topic]}\n## Templates\n\nEach has its own guide: \`guide\` with its id as the topic.\n\n${templateList(TEMPLATED[topic])}\n`

const designSystems = () =>
  `# Design systems\n\nA prototype or a website always wears one of these. (A report does not: it has its own standard look and themes, guide topic "reports".) Each is the look of the product it is named after: its colors, type, spacing and component shapes, as tokens. Pick for this subject and its reader, by the feel the work needs, not by the industry; two pieces on different subjects should not look alike: a clinical or finance app wants a quiet, precise system; a consumer brand a warmer or bolder one. Do not search for one by mood: choose from this list.\n\nPick one, then read it whole: \`read_library\` with its id and \`paths: ["tokens.css"]\` (its DESIGN.md, the voice and component rules, comes with it). Paste the whole \`:root\` block of its tokens.css into the page as it is, and take every color, font, radius and space from those tokens. The space's brand (\`get_space\`) is for work that speaks as that organisation (its own product, site, results or plans): there the brand replaces the accent color and the font families in those tokens, and nothing else. Work on any other subject keeps the design system's own color and typefaces. Tell the person in one sentence which one you picked.\n\n${designSystemList()}\n`

// Each integration's guide (Sim's page for it, guides/integrations/<id>.md), by "integrations/<id>".
const INTEGRATION_GUIDES = Object.fromEntries(INTEGRATIONS.map((i) => [i.id, fs.readFileSync(new URL(`../../guides/integrations/${i.id}.md`, import.meta.url), 'utf8').replace(/^---\n[\s\S]*?\n---\n+/, '')]))
const integrationsGuide = () =>
  `# Integrations\n\nOutside services Artifacts runs itself with details the person saved in Tool kit (integration_list, integration_tool_schemas, integration_run). Each has its own guide: topic "integrations/<id>".\n\n${INTEGRATIONS.map((i) => `- ${i.id}: ${i.name}. ${i.description}${i.fields.length ? '' : ' Needs no connection.'}`).join('\n')}\n`
function guideFor(topic: string): string {
  if (topic === 'design-systems') return designSystems()
  if (topic === 'integrations') return integrationsGuide()
  if (topic.startsWith('integrations/') && Object.hasOwn(INTEGRATION_GUIDES, topic.slice('integrations/'.length))) return INTEGRATION_GUIDES[topic.slice('integrations/'.length)]
  if (Object.hasOwn(TEMPLATED, topic)) return withTemplates(topic as keyof typeof TEMPLATED)
  if (Object.hasOwn(GUIDES, topic)) return GUIDES[topic]
  if (/^(prototype|website)\//.test(topic)) return templateGuide(findEntry(topic))
  throw new Error(`There is no guide "${topic}". Topics: ${GUIDE_TOPICS.join(', ')}, design-systems, integrations, integrations/<id>; and a template's id (prototype/…, website/…) for that template's guide.`)
}

export function registerGuideTools({ server }: ToolContext) {
  server.registerTool(
    'guide',
    {
      description:
        'How one kind of Artifacts item works and how to make it professional: its tools, the right order of work, how to check your result, and craft rules. Read the topic once before you first work on that kind of item. Topics: design (landing pages, app screens, visuals), sheets, docs, slides, maps (places on a map), compare (options side by side), dashboards (dashboards from sheets), reports (documents people read and share: briefings, explainers, specs, proposals, reviews, on Artifacts\'s standard report look with themes, with headline numbers, charts, diagrams and pictures, and the live data of the space\'s sheets and databases when they show numbers), forms (forms and surveys), diagrams (flowcharts, architectures, org charts), timelines (roadmaps and schedules), databases (Airtable-style tables of records: CRMs, trackers, inventories), catalog (product catalogs: a shopping history, a wish list, gift ideas), kanban (Kanban boards: cards in columns from a database table or a spreadsheet), polls (a question people vote on; votes kept in a sheet or a database table), calendar (events on their days and times), media (videos, sounds and pictures reviewed with comments at a moment or a spot), scenes (interactive 3D scenes: objects, models, lights and motion people turn around and click), weather (weather maps: cities, states and countries with their real forecasts over heat maps of the next ten days), stocks (stock charts: stocks, ETFs, indexes and crypto with live prices, a chart and a table), wikis (Notion-style pages of blocks: handbooks, briefs, meeting notes and runbooks, with pages inside pages), whiteboards (an endless shared canvas: shapes, sticky notes, text, arrows, pen strokes, pictures you draw and sections, arranged with people live), workflows (blocks that run on a trigger or a schedule, passing typed output from one to the next: how to build, connect, test and run them), workflow-blocks (each workflow block\'s fields and outputs, with JSON examples: Agent, Condition, Router, Response, Human and the rest), invoices (bills a client pays, marked paid when the money arrives, listed in a sheet or database), code (files people read, edit and review), prototype (product and app prototypes that work end to end, from a template), website (landing pages, sites, pricing, docs, articles, from a template), pages (other working pages: calculators, quizzes, trackers, small tools), pdfs, collaboration (sharing, comments, versions).',
      inputSchema: { topic: z.string().describe(`One of: ${GUIDE_TOPICS.join(', ')}, design-systems (the looks a prototype or website can wear, by category), integrations (the integration_ tools' services), integrations/<id> (one integration's tools, e.g. integrations/postgresql). Or a template's id (prototype/mobile-app, website/saas-landing) for that template's own guide.`) },
      annotations: { readOnlyHint: true },
    },
    run(({ topic }: { topic: string }) => guideFor(topic.trim())),
  )
}
