/**
 * Artifacts' MCP server, in process, as the person the workflow runs as: its tools, its guide (the instructions every
 * outside agent gets when it connects), and a call of one of its tools.
 */
import type { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { type Actor } from '../../../auth.ts'

export type McpTool = { name: string; description?: string; inputSchema: Record<string, unknown>; annotations?: { readOnlyHint?: boolean } }

export class ArtifactsServer {
  /** Connects to the server as `actor`. */
  static async connect(actor: Actor): Promise<ArtifactsServer> {
    const [{ folioMcpServer }, { Client }, { InMemoryTransport }] = await Promise.all([import('../../../mcp/server.ts'), import('@modelcontextprotocol/sdk/client/index.js'), import('@modelcontextprotocol/sdk/inMemory.js')])
    const server = folioMcpServer(actor)
    const [serverSide, clientSide] = InMemoryTransport.createLinkedPair()
    await server.connect(serverSide)
    const client = new Client({ name: 'workflow', version: '1.0.0' })
    await client.connect(clientSide)
    const list = (await client.listTools()).tools as McpTool[]
    return new ArtifactsServer(client, list, client.getInstructions() ?? '')
  }

  private constructor(
    private readonly client: Client,
    /** Its tools. */
    readonly list: McpTool[],
    /** Its guide. */
    readonly guide: string,
  ) {}

  /** One of its tools' answer, as text: its text parts, else its structured content as JSON. Its error is thrown. */
  async call(name: string, args: Record<string, unknown>): Promise<string> {
    const r = (await this.client.callTool({ name, arguments: args })) as { content?: Array<{ type: string; text?: string }>; isError?: boolean; structuredContent?: unknown }
    const text = (r.content ?? []).filter((c) => c.type === 'text' && typeof c.text === 'string').map((c) => c.text).join('\n')
    if (r.isError) throw new Error(text || 'The tool reported an error.')
    return text || (r.structuredContent === undefined ? '' : JSON.stringify(r.structuredContent))
  }

  close(): Promise<void> {
    return this.client.close()
  }
}
