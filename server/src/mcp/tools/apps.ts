/**
 * Composio: the apps a person connects in Tool kit (Gmail, Google Sheets, Slack, Salesforce, …
 * server/src/toolkit.ts). Every tool here is named composio_, so an agent never mistakes the
 * person's own apps (their Google Sheets, their inbox) for Artifacts' items (a sheet in a space).
 * An agent lists the apps, searches for the tool for a job, reads its schema and executes it with
 * the person's connection. Whose apps: see appsOwner.
 */
import { z } from 'zod'
import { appsForAgent, appsOwner, executeTool, searchTools, toolSchemas } from '../../toolkit.ts'
import { PUBLIC_URL, run, type ToolContext } from '../util.ts'

const TOOL_KIT = `${PUBLIC_URL}/toolkit`

/** What Composio's own answers may name that is not offered here. */
const ONLY_THESE =
  "Composio's guidance may name its own COMPOSIO_ tools (the workbench, bash, managing connections): they are not offered here. Run each step with composio_execute_tool; the person connects apps in Tool kit."

export function registerAppTools({ server, actor }: ToolContext) {
  /** The person whose apps these calls use; an error says why there is none. */
  const owner = () => {
    if (!process.env.COMPOSIO_API_KEY) throw new Error('Connected apps are not set up on this Artifacts server.')
    const id = appsOwner(actor)
    if (!id) throw new Error("This request came from someone other than your owner: an agent uses its owner's connected apps only on its owner's own requests.")
    return id
  }

  server.registerTool(
    'composio_list_apps',
    {
      description: `The person's own outside apps, through Composio: every app they can connect in Tool kit (${TOOL_KIT}), with its toolkit slug and whether they have connected it. A connected app's tools work in their own account: their mail, their Google Drive and Sheets, their CRM, their calendar. They connect an app themselves in Tool kit; you cannot.`,
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    run(async () => ({ apps: await appsForAgent(owner()), connect_at: TOOL_KIT })),
  )

  server.registerTool(
    'composio_search_tools',
    {
      description: `Find the tools of the person's own outside apps (through Composio) for a job, in plain words ("read the rows of my Google Sheet Q3 budget", "find unread emails from last week", "add a contact to HubSpot"): for each job, the tools to use first and related ones, a plan, their input schemas (or a reference for composio_get_tool_schemas), and which of those apps are connected. Then composio_execute_tool with a returned tool slug. Use the slugs it returns; never make one up. ${ONLY_THESE}`,
      inputSchema: {
        jobs: z.array(z.string().min(3).max(300)).min(1).max(7).describe('What you need to do in the outside apps, one job per entry, each in plain words.'),
      },
      annotations: { readOnlyHint: true },
    },
    run(async ({ jobs }: { jobs: string[] }) => searchTools(owner(), jobs, TOOL_KIT)),
  )

  server.registerTool(
    'composio_get_tool_schemas',
    {
      description: 'The full input schemas of Composio tools whose slugs composio_search_tools returned, when it gave a reference instead of the schema. Not-found slugs come back with close matches.',
      inputSchema: {
        tools: z.array(z.string().min(3).max(120)).min(1).max(20).describe('Tool slugs as composio_search_tools returned them, e.g. GOOGLESHEETS_BATCH_GET.'),
      },
      annotations: { readOnlyHint: true },
    },
    run(async ({ tools }: { tools: string[] }) => toolSchemas(owner(), tools)),
  )

  server.registerTool(
    'composio_execute_tool',
    {
      description:
        "Execute one tool of the person's connected outside apps (through Composio) with their own account, and get what it returned: read their Google Sheet's rows, their emails, their CRM records; or act in the app. Acting is real: an email sent is sent. Do what the person asked, and ask before an action they did not ask for. The tool slug and arguments come from composio_search_tools or composio_get_tool_schemas.",
      inputSchema: {
        tool: z.string().min(3).max(120).describe('The Composio tool slug, e.g. GOOGLESHEETS_BATCH_GET or GMAIL_FETCH_EMAILS, as composio_search_tools returned it.'),
        arguments: z.record(z.string(), z.unknown()).default({}).describe("The tool's arguments, matching its input schema."),
      },
    },
    run(async ({ tool, arguments: args }: { tool: string; arguments: Record<string, unknown> }) => executeTool(owner(), tool, args, TOOL_KIT)),
  )
}
