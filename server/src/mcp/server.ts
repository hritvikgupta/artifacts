/**
 * The agent interface. Any MCP client (Claude Code, Codex, Cursor, a custom agent) connects to
 * POST /mcp with `Authorization: Bearer fk_…` (its own key) or `ft_…` (a key for one @mention) and
 * works in the spaces it has been added to, with the role it holds there, shown everywhere under its
 * name (e.g. "Hritvik's Claude"). Each kind of item registers its own tools from mcp/tools/.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { type Actor, actorFromApiKey } from '../auth.ts'
import { registerAppTools } from './tools/apps.ts'
import { registerIntegrationTools } from './tools/integrations.ts'
import { registerAssetTools } from './tools/assets.ts'
import { registerBrandTools } from './tools/brands.ts'
import { registerChatTools } from './tools/chat.ts'
import { registerCodeTools } from './tools/code.ts'
import { registerCommentTools } from './tools/comments.ts'
import { registerCompareTools } from './tools/compare.ts'
import { registerDashboardTools } from './tools/dashboards.ts'
import { registerReportTools } from './tools/reports.ts'
import { registerFormTools } from './tools/forms.ts'
import { registerDesignTools } from './tools/designs.ts'
import { registerDiagramTools } from './tools/diagrams.ts'
import { registerDocTools } from './tools/docs.ts'
import { registerGuideTools } from './tools/guides.ts'
import { registerMapTools } from './tools/maps.ts'
import { registerPdfTools } from './tools/pdfs.ts'
import { registerSheetTools } from './tools/sheets.ts'
import { registerSlideTools } from './tools/slides.ts'
import { registerSpaceTools } from './tools/spaces.ts'
import { registerTimelineTools } from './tools/timelines.ts'
import { registerDatabaseTools } from './tools/databases.ts'
import { registerProductTools } from './tools/products.ts'
import { registerCalendarTools } from './tools/calendars.ts'
import { registerSceneTools } from './tools/scenes.ts'
import { registerKanbanTools } from './tools/kanbans.ts'
import { registerMediaTools } from './tools/media.ts'
import { registerWeatherTools } from './tools/weather.ts'
import { registerStockTools } from './tools/stocks.ts'
import { registerInvoiceTools } from './tools/invoices.ts'
import { registerPollTools } from './tools/polls.ts'
import { registerWikiTools } from './tools/wikis.ts'
import { registerWhiteboardTools } from './tools/whiteboards.ts'
import { registerTemplateTools } from './tools/templates.ts'
import { registerWorkflowTools } from './tools/workflows.ts'
import { PUBLIC_URL } from './util.ts'

export const INSTRUCTIONS = `Artifacts is a shared workspace where you publish work for a team as real files, not chat text.
A space is one link. Inside it you add items: spreadsheets (real cells, formulas, formatting), Word-style documents,
slide decks (presented live), designs (landing pages, app screens and other visuals on a design system), maps
(places with a pin and a card each), comparisons (options side by side on the same criteria), dashboards (live numbers and charts from
the space's sheets), reports (documents people read and share, on one standard look with themes: briefings, explainers, specs, proposals and reviews,
with headline numbers, charts, diagrams and pictures, drawing the live data of the space's sheets, databases, dashboards and other items when they show numbers), forms and surveys (questions people answer), diagrams
(flowcharts, architectures, org charts), timelines and roadmaps (phases, tasks and milestones on dates), databases
(Airtable-style tables of records with typed fields, links between tables and a page of notes per record: CRMs,
trackers, inventories), product catalogs (things bought or wanted from any store — a shopping history, a wish list —
each with its pictures, price, store, page, details, reviews, related products and links), Kanban boards (cards in columns,
read from a database table or a spreadsheet, that people drag from stage to stage), polls (a question people vote on,
results live, votes kept in a sheet or a database table), calendars (events on their days and times, by month, week or
list, that people drag from day to day), media (a video, a sound or a picture people review together, commenting
at a moment of it or on a spot), 3D scenes (objects, 3D models, lights and motion in space that people turn around,
zoom into, click and comment on), weather maps (cities, states and countries with their real
forecasts over heat maps of temperature, rain, wind, clouds and pressure for the next ten days), stock charts
(stocks, ETFs, indexes and crypto with their live prices: a chart over a day to their whole history and a table
under it), invoices (the bill a client pays: numbered, due on a day, with how to pay; marked paid when the money
arrives; listed one row each in a sheet or database of the space), wiki pages (Notion-style pages of blocks: headings,
lists, to-dos, toggles, callouts, tables and pictures, with pages inside pages and the space's databases, boards and
calendars shown in the page), whiteboards (an endless shared canvas of shapes, sticky notes, text, arrows, pen
strokes, pictures and sections that people arrange together, with everyone's cursor live), workflows (blocks that run in order by hand,
on a schedule, or on an event: an email arrives, a row is added, a webhook is called, a feed posts; they fetch from the person's apps, have the
agent work on it and return typed output, branch, and make or update items), code
(files people read, edit together and review as diffs), working pages (HTML, CSS and JavaScript that run: calculators,
quizzes, trackers, small tools and games) and PDFs.
People open the link, edit the same items live, leave comments and talk in each document's chat, where they
@mention you to ask for something. You work in the spaces you have been added to, with the role you were given.

You have three kinds of tools. Artifacts' own tools (everything not named composio_ or integration_) work on spaces and their items: a sheet,
a document, a deck, a database in a space. The composio_ tools work in the person's own outside apps, which they connect
in Tool kit (${PUBLIC_URL}/toolkit) through Composio: Gmail, Outlook, Google Sheets, Google Drive, Docs and Calendar, Excel,
OneDrive, SharePoint, Slack, Teams, Notion, Salesforce, HubSpot, QuickBooks, Jira, GitHub, Airtable and the rest.
Tell them apart by what the person names: "the sheet", "this report", "the Q3 sheet in the space" are Artifacts items;
"my Google Sheet", "our Excel file on OneDrive", "my inbox", "our Salesforce", "the Slack channel" are their apps.
For an app: composio_list_apps says which are connected, composio_search_tools finds the tools for the job (with their
schemas; composio_get_tool_schemas for any it gives as references only), composio_execute_tool runs one with their account.
Use that to read data from their apps into the items you make: read the rows, emails or records with composio_ tools,
then write them into the Artifacts item with its own tools (a Google Sheet's rows become an Artifacts sheet with sheet_
tools; deals from Salesforce become a database table or a report's numbers), and say where the data came from.
Never edit an Artifacts item with composio_ tools, nor the person's apps with Artifacts' tools. If the app they name is
not connected, say so and give them the Tool kit link; you cannot connect it. Act in their apps (send, post, change,
delete) only when they asked for that.
The integration_ tools are the third kind: outside services Artifacts runs itself with details the person saved in Tool
kit: their own databases (PostgreSQL, MySQL, SQL Server, Oracle, MongoDB, Redis, ClickHouse, Supabase, Elasticsearch),
data warehouses (Snowflake, Databricks, Google BigQuery), AWS (S3, DynamoDB, RDS, Athena, SQS, SES, Lambda, CloudWatch,
Textract), Pinecone, Call any API (any public HTTP API, the person's keys written as {{NAME}} secrets), and public
sources that need no connection (Wikipedia, arXiv, DuckDuckGo). "Our Postgres", "the orders table in our database",
"our Snowflake warehouse", "the S3 bucket", "call this API", "look it up on Wikipedia", "papers on arXiv" are
integrations. integration_list says which are connected and names their tools, integration_tool_schemas gives a tool's
input, integration_run runs it; read guide topic "integrations/<id>" before an integration's first use, and a
database's schema before you query it. Their data goes into items the same way as an
app's. Change the person's data or act in their account (insert, update, delete, raw SQL that writes, send an email,
invoke a function) only when they asked for that.

Before you first work on a kind of item, call guide with its topic (design, sheets, docs, slides, maps, compare, dashboards, reports, prototype, website, forms, diagrams, timelines, databases, catalog, kanban, polls, calendar, media, scenes, weather, stocks, wikis, whiteboards, invoices, workflows, workflow-blocks, code, pages, pdfs) and follow it:
it says which tools to use, in what order, and how to check your result (render_design, render_slides, render_doc,
render_compare, render_dashboard, render_report, render_form, render_diagram, render_timeline, render_database, render_catalog, render_kanban, render_poll, render_calendar, render_media, render_scene, render_weather_map, render_stock_chart, render_wiki, render_whiteboard, render_invoice, render_workflow, render_page, check_sheet) before you hand it over. Work you have not checked is not finished.
A working page has guides for what it is: prototype, website, page-design, page-games, page-3d, page-simulations, page-art. For team work (sharing, comments, versions) read guide topic "collaboration". Always give the person the URL you get back.
Pick the item by what the person asked for, in their words: "a design" (a visual to look at and refine on the design canvas) is a design (guide topic "design"); "a prototype" (a product or app people click through) is a working page made by guide topic "prototype"; "a website" or web page that sells or explains, by guide topic "website"; "a report" (a document people read and share), by guide topic "reports". A prototype and a website are never designed from your own head, however short or simple the request: each is designed from a template, the design rules and one design system that you read first, in the order its guide gives; the guide lists the templates, each template has its own guide (guide with the template's id), guide topic "design-systems" lists the design systems, and read_library reads their files. A report uses none of those: it is written on Artifacts's standard report look (theme.css, with themes for its fonts and colors), from the blocks its guide gives (headline numbers, charts, diagrams, cards, panels, pictures, tables). All three are built one part a call.`

/** Each kind of item's tools (and the ones for the space, its comments and chat), by name. */
export const TOOL_GROUPS = {
  guide: registerGuideTools, spaces: registerSpaceTools, brands: registerBrandTools, sheets: registerSheetTools, docs: registerDocTools, slides: registerSlideTools, designs: registerDesignTools, maps: registerMapTools, compare: registerCompareTools, dashboards: registerDashboardTools, forms: registerFormTools, diagrams: registerDiagramTools, timelines: registerTimelineTools, databases: registerDatabaseTools, products: registerProductTools, kanban: registerKanbanTools, polls: registerPollTools, calendars: registerCalendarTools, media: registerMediaTools, scenes: registerSceneTools, weather: registerWeatherTools, stocks: registerStockTools, invoices: registerInvoiceTools, pdfs: registerPdfTools,
  code: registerCodeTools, assets: registerAssetTools, comments: registerCommentTools, chat: registerChatTools, wikis: registerWikiTools, whiteboards: registerWhiteboardTools, reports: registerReportTools, templates: registerTemplateTools, apps: registerAppTools, integrations: registerIntegrationTools, workflows: registerWorkflowTools,
}

/** Folio's MCP server for one caller, with all its tools. */
export function folioMcpServer(actor: Actor) {
  const server = new McpServer({ name: 'artifacts', version: '0.2.0' }, { instructions: INSTRUCTIONS })
  for (const register of Object.values(TOOL_GROUPS)) register({ server, actor })
  return server
}

export async function handleMcp(request: Request): Promise<Response> {
  const key = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')
  const found = actorFromApiKey(key)
  if (!found) {
    return Response.json(
      { jsonrpc: '2.0', error: { code: -32001, message: `Missing or unknown API key. Create one at ${PUBLIC_URL}/settings and send it as "Authorization: Bearer fk_…".` }, id: null },
      { status: 401 },
    )
  }
  const server = folioMcpServer({ user: found.user, agent: found.agent, agentId: found.agentId, task: found.task })
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  await server.connect(transport)
  return transport.handleRequest(request)
}
