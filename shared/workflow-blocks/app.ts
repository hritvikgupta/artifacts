/**
 * The App block: one block for every app a person connects in Tool kit (Gmail, Excel, HubSpot…), run
 * by Composio. In it one picks the app, and, if wanted, one of the app's events. It joins the workflow by
 * one ordinary edge:
 *
 * - Into an Agent, the edge gives that Agent the app: all its tools, through the same four composio_ tools
 *   an outside agent uses (list the apps, search their tools, read a tool's schema, run it), limited to the
 *   apps connected to it. An Agent with no App block connected has no apps.
 * - With an event picked (e.g. Gmail "New Gmail Message"), the event also starts the workflow here, and its
 *   fields are the block's output, handed along the same edge. On save the event is switched on in Composio
 *   for the person's connection (server/src/workflows/apps.ts); Composio sends each event and a run starts.
 *   Without an event the block is not a step of a run: its edge only gives an Agent its tools.
 *
 * An integration (shared/integrations.ts: a database, Pinecone, Wikipedia…) is picked here too: into an Agent its edge
 * gives the three integration_ tools over that integration (no events).
 *
 * Sim's counterpart is one block per integration (apps/sim/blocks/blocks/<service>.ts) with its trigger
 * mode, and integrations added to an Agent's tool list; Artifacts has one App block for all of them.
 */
import { INTEGRATIONS } from '../integrations.ts'
import { CONNECT } from '../toolkits.ts'
import type { BlockConfig } from './types.ts'

export const AppBlock: BlockConfig = {
  type: 'app',
  name: 'App',
  description: 'An app or integration from Tool kit: connected to an Agent it gives its tools; with an event picked it starts the workflow',
  longDescription: 'Use an app the person has connected in Tool kit (Gmail, Google Sheets, Slack, HubSpot…), or an integration (a database such as PostgreSQL, a data warehouse such as Snowflake, an AWS service such as S3, Pinecone, Call any API, Wikipedia…). Connected to an Agent, it gives the Agent all of its tools. An app can also have an event picked: the event then starts the workflow and is the block’s output. An integration has no events.',
  bestPractices: `
  - Connect it to an Agent with one edge. For an app, the Agent finds and runs its tools with composio_search_tools and composio_execute_tool; for an integration, with integration_list, integration_tool_schemas and integration_run.
  - Without an event, its edges go only into Agents. With an event, the run starts here and the event reaches the next blocks; an Agent reads its fields by itself, others by tags such as <gmail.subject>.
  - The app or integration must be connected in Tool kit by the person the workflow runs as (Wikipedia, arXiv and DuckDuckGo need no connection).
  `,
  category: 'triggers',
  bgColor: '#0F172A',
  icon: 'AppIcon',
  triggerAllowed: true,
  canvasPresentation: { defaultTitle: 'App' },
  subBlocks: [
    { id: 'app', title: 'App', type: 'dropdown', required: true, options: () => [...Object.keys(CONNECT).map((id) => ({ id, label: id })), ...INTEGRATIONS.map((i) => ({ id: i.id, label: i.name }))] },
    // The app's own things picked by name from the person's account (a spreadsheet and its sheet, a channel, a
    // base…), kept with their ids: { [setting]: { title, items: [{ id, label }] } }. The Agents it is connected to
    // work with these, event or no event, and the event's matching settings take them (server app-pickers.ts).
    { id: 'picks', type: 'app-picks', defaultValue: {} },
    // An integration has no events: the field is not shown for one.
    { id: 'event', title: 'Event', type: 'app-event', description: 'An event of this app that starts the workflow. Leave it empty to use the app only as tools.', condition: { field: 'app', value: INTEGRATIONS.map((i) => i.id), not: true } },
    { id: 'eventConfig', title: 'Event settings', type: 'app-event-config', condition: { field: 'event', value: [''], not: true } },
    // The chosen event's fields (from Composio, written when the event is picked): the block's outputs.
    { id: 'eventOutputs', type: 'app-event-config', hidden: true },
  ],
  outputs: {},
}

/** An App block's event fields as stored: [{ name, type, description }]. */
export type AppEventField = { name: string; type: string; description?: string }

/** True when the App block has an event picked: it then also starts the workflow. */
export const appHasEvent = (values: Record<string, unknown>) => typeof values.event === 'string' && values.event !== ''
