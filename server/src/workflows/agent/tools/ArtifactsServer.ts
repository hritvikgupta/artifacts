/**
 * Artifacts' MCP server, in process, as the person the workflow runs as: its tools, its guide (the instructions every
 * outside agent gets when it connects), and a call of one of its tools.
 */
import type { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { type Actor } from '../../../auth.ts'
import type { ToolImage } from './ToolAnswer.ts'

export type McpTool = { name: string; description?: string; inputSchema: Record<string, unknown>; annotations?: { readOnlyHint?: boolean } }

/**
 * How long one tool call may take. The MCP SDK's own default is 60 seconds (DEFAULT_REQUEST_TIMEOUT_MSEC), which cuts a
 * long call (a render, a big sheet) with "MCP error -32001: Request timed out".
 */
const CALL_TIMEOUT_MS = 10 * 60_000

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

  /**
   * One of its tools' answer: its text (its text parts, else its structured content as JSON) and its pictures (the
   * screenshots render tools show, withImages in mcp/util.ts). Its error is thrown.
   */
  async call(name: string, args: Record<string, unknown>): Promise<{ text: string; images: ToolImage[] }> {
    const r = (await this.client.callTool({ name, arguments: args }, undefined, { timeout: CALL_TIMEOUT_MS })) as {
      content?: Array<{ type: string; text?: string; data?: string; mimeType?: string }>
      isError?: boolean
      structuredContent?: unknown
    }
    const text = (r.content ?? []).filter((c) => c.type === 'text' && typeof c.text === 'string').map((c) => c.text).join('\n')
    if (r.isError) throw new Error(text || 'The tool reported an error.')
    const images = (r.content ?? []).flatMap((c) => (c.type === 'image' && typeof c.data === 'string' && typeof c.mimeType === 'string' ? [{ data: c.data, mimeType: c.mimeType }] : []))
    return { text: text || (r.structuredContent === undefined ? '' : JSON.stringify(r.structuredContent)), images }
  }

  close(): Promise<void> {
    return this.client.close()
  }
}
