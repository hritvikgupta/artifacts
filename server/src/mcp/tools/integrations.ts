/**
 * Integrations: outside services a person connects in Tool kit with their own details, run by Artifacts itself
 * (shared/integrations.ts, server/src/integrations/): their databases (PostgreSQL, MySQL, SQL Server, Oracle, MongoDB,
 * Redis, ClickHouse, Supabase, Elasticsearch), data warehouses (Snowflake, Databricks, BigQuery), AWS (S3, DynamoDB,
 * RDS, Athena, SQS, SES, Lambda, CloudWatch, Textract), Pinecone, Call any API, and public sources needing no
 * connection (Wikipedia, arXiv, DuckDuckGo). Every tool here is named integration_, beside the composio_ tools of the
 * apps Composio signs in to. An agent lists them, reads a tool's schema and runs it with the person's saved connection,
 * which it never sees. Whose: see appsOwner.
 */
import { z } from 'zod'
import { INTEGRATIONS } from '../../../../shared/integrations.ts'
import { connectionIdOf, needsConnection, runTool, toolList, toolSchema } from '../../integrations/run.ts'
import { IntegrationStore } from '../../integrations/store.ts'
import { requireSpace } from '../../spaces.ts'
import { appsOwner } from '../../toolkit.ts'
import { PUBLIC_URL, run, type ToolContext } from '../util.ts'

const TOOL_KIT = `${PUBLIC_URL}/toolkit`

/** The integrations as an agent reads them: each, whether it is connected, and its tools in a line each. */
export function integrationsForAgent(userId: string, only?: string[]) {
  return INTEGRATIONS.filter((i) => !only || only.includes(i.id)).map((i) => ({
    integration: i.id,
    name: i.name,
    description: i.description,
    connected: !i.fields.length ? 'needs no connection' : IntegrationStore.get(userId, connectionIdOf(i)) ? true : needsConnection(i) ? false : 'runs without one',
    guide: `integrations/${i.id}`,
    tools: toolList([i.id]).map((t) => `${t.tool}: ${t.description}`),
    ...(i.id === 'http' ? { secrets: Object.keys((IntegrationStore.get(userId, i.id)?.values.secrets as Record<string, string> | undefined) ?? {}).map((n) => `{{${n}}}`) } : {}),
  }))
}

/**
 * An integration as an App block uses it (shared/workflow-blocks/app.ts): whether the person the workflow runs as can
 * use it (connected, or needing no connection, which `note` then says), and its tools. It has no events and no picks:
 * connected to an Agent, it gives that Agent the integration_ tools over it.
 */
export function integrationAsApp(userId: string | null, id: string) {
  const i = INTEGRATIONS.find((x) => x.id === id)
  if (!i) throw new Error(`"${id}" is not an integration.`)
  const c = userId ? integrationsForAgent(userId, [id])[0].connected : null
  const note = c === 'needs no connection' ? `${i.name} needs no connection.` : c === 'runs without one' ? `${i.name} runs without a connection; what is saved for it in Tool kit is used.` : undefined
  return {
    app: id,
    integration: i.name,
    connected: c === null ? null : c !== false,
    ...(note ? { note } : {}),
    guide: `integrations/${id}`,
    tools: toolList([id]).map((t) => ({ slug: t.tool, name: t.name, description: t.description })),
  }
}

export function registerIntegrationTools({ server, actor }: ToolContext) {
  const owner = () => {
    const id = appsOwner(actor)
    if (!id) throw new Error("This request came from someone other than your owner: an agent uses its owner's integrations only on its owner's own requests.")
    return id
  }

  server.registerTool(
    'integration_list',
    {
      description: `The person's integrations: outside services Artifacts runs itself with the details they saved in Tool kit (${TOOL_KIT}): their databases (PostgreSQL, MySQL, Microsoft SQL Server, Oracle, MongoDB, Redis, ClickHouse, Supabase, Elasticsearch), data warehouses (Snowflake, Databricks, Google BigQuery), AWS (S3, DynamoDB, RDS, Athena, SQS, SES, Lambda, CloudWatch, Textract), Pinecone, Call any API (any public HTTP API, with the person's keys as {{NAME}} secrets), and public sources that need no connection (Wikipedia, arXiv, DuckDuckGo). For each: whether it is connected, its guide topic, and its tools in a line each. Then integration_tool_schemas for a tool's input, and integration_run to run it. These are not the apps of the composio_ tools (Gmail, Sheets, Slack…). They connect an integration themselves in Tool kit; you cannot.`,
      inputSchema: { integrations: z.array(z.string()).optional().describe(`Only these (${INTEGRATIONS.map((i) => i.id).join(', ')}); all when left out.`) },
      annotations: { readOnlyHint: true },
    },
    run(async ({ integrations }: { integrations?: string[] }) => ({ integrations: integrationsForAgent(owner(), integrations), connect_at: TOOL_KIT })),
  )

  server.registerTool(
    'integration_tool_schemas',
    {
      description: "The input schemas of integration tools by id (as integration_list names them, e.g. postgresql_query, wikipedia_search): each param, its type, whether it is required and what it means. The connection's own details (host, login, key) are not among them: integration_run adds them.",
      inputSchema: { tools: z.array(z.string()).min(1).max(20).describe('Tool ids, e.g. postgresql_introspect.') },
      annotations: { readOnlyHint: true },
    },
    run(async ({ tools }: { tools: string[] }) => ({ tools: tools.map((id) => ({ tool: id, ...toolSchema(id) })) })),
  )

  server.registerTool(
    'integration_run',
    {
      description: `Runs one integration tool with the person's saved connection and answers its output. Read the integration's guide (guide topic "integrations/<id>") once before its first use, and a database's schema (its _introspect tool) before writing a query. A tool that writes (insert, update, delete, execute, set, send, invoke, a DROP) changes the person's own data or acts in their account: run one only when they asked for that. A file input is an Artifacts file (its URL …/api/uploads/<id>, or id); a file a tool returns (an S3 object, a Supabase download, a Databricks chart) is kept in space_id when given, and its url comes back. For Call any API, write the person's secrets as {{NAME}} (integration_list names them): their values are put in when the request is sent.`,
      inputSchema: {
        tool: z.string().describe('The tool id, e.g. postgresql_query.'),
        arguments: z.record(z.string(), z.unknown()).optional().describe('Its input, as integration_tool_schemas gives it.'),
        space_id: z.string().optional().describe('The space to keep a file the tool returns in (you need edit access there).'),
      },
    },
    run(async ({ tool, arguments: args, space_id }: { tool: string; arguments?: Record<string, unknown>; space_id?: string }) => {
      if (space_id) requireSpace(space_id, actor, 'edit')
      return runTool(owner(), tool, args ?? {}, { spaceId: space_id })
    }),
  )
}

