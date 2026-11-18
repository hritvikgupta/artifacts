/**
 * artifact on pi: one pi-durable Harness for all of its sessions, on its own SQLite file (data/artifact-agent.sqlite),
 * with one extension, `artifact`: its system prompt, its tools, and the hooks that show its steps.
 *
 * Each session is one pi conversation (ownerless), on Inkling 2 Small (ArtifactModel). pi keeps everything in the file
 * as it happens: a turn the server stopped during is picked up again when it starts (`resume`), and a conversation that
 * grows near the model's window is compacted by pi itself (ArtifactModel.compaction). One request takes at most 60 tool
 * rounds.
 */
import path from 'node:path'
import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context'
import type { MutableModels } from '@earendil-works/pi-ai'
import { type Conversation, type ConversationId, createRegistry, defineExtension, Harness, type HookRegistration, type PromptSection, type ToolRegistration } from '@earendil-works/pi-durable'
import { openNodeSqliteStorage } from '@earendil-works/pi-durable/storage/sqlite/node'
import { DATA_DIR } from '../../db.ts'
import { ArtifactModel } from './ArtifactModel.ts'

const MAX_TURNS = 60
export const STORAGE_FILE = path.join(DATA_DIR, 'artifact-agent.sqlite')

export class ArtifactHarness {
  private constructor(private readonly harness: Harness) {}

  static async open(parts: { models: MutableModels; sections: PromptSection[]; tools: ToolRegistration[]; hooks: HookRegistration[] }): Promise<ArtifactHarness> {
    const registry = createRegistry()
    registry.install(defineExtension({ name: 'artifact', sections: parts.sections, tools: parts.tools, hooks: parts.hooks }))
    const storage = await openNodeSqliteStorage(STORAGE_FILE)
    const harness = await Harness.open(
      storage,
      {
        models: parts.models,
        registry,
        // Requests go out as Artifacts' own, without pi's attribution headers.
        identity: { attribution: null },
        settings: () => ({ compaction: ArtifactModel.compaction() }),
        onReport: (report) => console.error(`[artifact] pi ${report.kind}:`, (report as { error?: unknown }).error),
      },
      BACKGROUND_CONTEXT,
    )
    return new ArtifactHarness(harness)
  }

  /** Goes on with what the server stopped during. */
  resume(): void {
    this.harness.resume()
  }

  /** A new session's conversation. */
  create(): Promise<Conversation> {
    return this.harness.createConversation({ ownership: { kind: 'ownerless' }, agent: { model: ArtifactModel.ref(), maxTurns: MAX_TURNS } }, BACKGROUND_CONTEXT)
  }

  async conversation(id: ConversationId): Promise<Conversation> {
    const conversation = await this.harness.conversation(id, BACKGROUND_CONTEXT)
    if (!conversation) throw new Error(`pi has no conversation ${id}`)
    return conversation
  }

  submission(id: Parameters<Harness['submission']>[0]) {
    return this.harness.submission(id, BACKGROUND_CONTEXT)
  }

  close(): Promise<void> {
    return this.harness.close(BACKGROUND_CONTEXT)
  }
}
