/**
 * Artifacts' MCP tools (every kind of item, the space, comments, workflows…) as artifact's pi tools, in process: the
 * same server outside agents connect to (mcp/server.ts). Each call runs as the asker of the request its conversation is
 * on (TurnDoc), with their access in that space (agents.ts builtInActor), on one in-process connection per request,
 * closed when the request is done.
 *
 * A tool's text is its answer to the model, its pictures (renders, captures) come with it as images, and its error is an
 * error result. `send_chat` is left out: artifact's final words are posted as its reply.
 */
import type { Context } from '@earendil-works/chord/context'
import type { ImageContent, TextContent } from '@earendil-works/pi-ai'
import { defineTool, type ToolExecutionApi, type ToolRegistration } from '@earendil-works/pi-durable'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { builtInActor } from '../../agents.ts'
import type { Actor, User } from '../../auth.ts'
import { ARTIFACT_AGENT_ID, ARTIFACT_OWNER_ID, db } from '../../db.ts'
import { folioMcpServer } from '../../mcp/server.ts'
import { TurnDoc } from '../runtime/TurnDoc.ts'

type McpTool = { name: string; description?: string; inputSchema: Record<string, unknown> }
type McpContent = { type: string; text?: string; data?: string; mimeType?: string }

/** Answers as long as a document's text: pi's default (50 KB) would cut a doc or a sheet the agent reads. */
const OUTPUT_LIMITS = { maxBytes: 1_000_000, maxLines: 100_000 }

export class ArtifactTools {
  /** One connection per request, as its asker, by the request's message id. */
  private readonly connections = new Map<string, Promise<Client>>()

  private constructor(private readonly list: McpTool[]) {}

  /** The server's tools, listed once (they are the same for every caller; what each may do is checked on each call). */
  static async load(): Promise<ArtifactTools> {
    const owner = db.prepare('SELECT id, email, name, color FROM users WHERE id = ?').get(ARTIFACT_OWNER_ID) as User
    const client = await ArtifactTools.connect({ user: owner, agent: 'artifact', agentId: ARTIFACT_AGENT_ID })
    try {
      const { tools } = await client.listTools()
      return new ArtifactTools((tools as McpTool[]).filter((t) => t.name !== 'send_chat'))
    } finally {
      await client.close()
    }
  }

  /** As pi tools. */
  tools(): ToolRegistration[] {
    return this.list.map((t) =>
      defineTool({
        name: t.name,
        description: t.description ?? t.name,
        parameters: t.inputSchema,
        outputLimits: OUTPUT_LIMITS,
        execute: async (args, api, context) => {
          const client = await this.connection(await ArtifactTools.request(api, context))
          const result = (await client.callTool({ name: t.name, arguments: args as Record<string, unknown> })) as { content?: McpContent[]; isError?: boolean; structuredContent?: unknown }
          return { output: ArtifactTools.output(result), isError: !!result.isError }
        },
      }),
    )
  }

  /** The request is done: its connection closes. */
  async release(messageId: string): Promise<void> {
    const connection = this.connections.get(messageId)
    this.connections.delete(messageId)
    if (connection) await (await connection.catch(() => null))?.close().catch(() => {})
  }

  /** The message id of the request the calling conversation is on. */
  private static async request(api: ToolExecutionApi, context: Context): Promise<string> {
    const turn = await api.snapshot(TurnDoc, api.conversationId, context)
    if (!turn?.message_id) throw new Error('No request is being worked on in this session.')
    return turn.message_id
  }

  private connection(messageId: string): Promise<Client> {
    let connection = this.connections.get(messageId)
    if (!connection) {
      const actor = builtInActor(messageId)
      if (!actor) throw new Error('The request is no longer valid: it was deleted, or its asker no longer has access to the space.')
      connection = ArtifactTools.connect(actor)
      connection.catch(() => this.connections.delete(messageId))
      this.connections.set(messageId, connection)
    }
    return connection
  }

  private static async connect(actor: Actor): Promise<Client> {
    const server = folioMcpServer(actor)
    const [serverSide, clientSide] = InMemoryTransport.createLinkedPair()
    await server.connect(serverSide)
    const client = new Client({ name: 'artifact', version: '1.0.0' })
    await client.connect(clientSide)
    return client
  }

  /** An MCP answer as the model gets it: its text (else its structured content as JSON), then its pictures. */
  private static output(result: { content?: McpContent[]; structuredContent?: unknown }): Array<TextContent | ImageContent> {
    const content = Array.isArray(result.content) ? result.content : []
    const text = content.filter((c) => c.type === 'text' && typeof c.text === 'string').map((c) => c.text).join('\n')
    const body = text || (result.structuredContent === undefined ? '' : JSON.stringify(result.structuredContent))
    const pictures = content.filter((c) => c.type === 'image' && c.data && c.mimeType).map((c): ImageContent => ({ type: 'image', data: c.data!, mimeType: c.mimeType! }))
    return [{ type: 'text', text: body || '(no text)' }, ...pictures]
  }
}
