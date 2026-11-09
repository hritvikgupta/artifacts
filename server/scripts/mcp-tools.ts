/**
 * Every MCP tool Artifacts gives an agent, group by group, with the server's instructions and every
 * guide as the guide tool returns it, as JSON on stdout: the docs' MCP reference and the pages on
 * each kind of artifact (web/scripts/docs.mjs) are written from it on each build, so they list what
 * the server registers and say what its tools and guides say.
 *
 * Run it with ARTIFACTS_DATA_DIR set to an empty folder and PUBLIC_URL to the site's address: the
 * tools register without reading any data, and their descriptions name the real site.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { Actor } from '../src/auth.ts'
import { INSTRUCTIONS, TOOL_GROUPS } from '../src/mcp/server.ts'

// An agent on its own key, as Claude Code or Codex connects; registering a tool reads nothing of it.
const actor = { user: { id: 'docs', email: 'docs@invalid', name: 'Docs', color: '#000000' }, agent: 'docs', agentId: 'docs' } as Actor

const groups = []
const guides: Record<string, string> = {}
for (const [group, register] of Object.entries(TOOL_GROUPS)) {
  const server = new McpServer({ name: 'artifacts', version: '0' })
  register({ server, actor })
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair()
  await server.connect(serverSide)
  const client = new Client({ name: 'docs', version: '0' })
  await client.connect(clientSide)
  const { tools } = await client.listTools()
  groups.push({ group, tools: tools.map((t) => ({ name: t.name, description: t.description ?? '', input: t.inputSchema })) })
  // Each guide, as the guide tool returns it to an agent, for the docs' page on that kind of item.
  const guide = tools.find((t) => t.name === 'guide')
  const topics = (guide?.inputSchema.properties?.topic as { enum?: string[] } | undefined)?.enum ?? []
  for (const topic of topics) {
    const result = (await client.callTool({ name: 'guide', arguments: { topic } })) as { content: Array<{ type: string; text?: string }> }
    guides[topic] = result.content.map((c) => c.text ?? '').join('')
  }
  await client.close()
}

// Some modules keep timers running once loaded: stop once the list is written (a pipe takes it in
// parts, so not before).
process.stdout.write(JSON.stringify({ instructions: INSTRUCTIONS, groups, guides }), () => process.exit(0))
