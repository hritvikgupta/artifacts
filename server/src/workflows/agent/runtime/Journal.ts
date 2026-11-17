/**
 * An Agent run's journal: one per Agent block per workflow run, in folio.db's pi_ tables under its key
 * (`<run id>/<block id>`), through AgentRun's RunStorage (journal-storage.ts). Everything the Agent does is in it as pi
 * records it: its task, each model response, each tool call's intent before it runs and its result, the record it
 * submitted, its usage. It stays after the run, as its log: its later runs read it with past_runs (tools/PastRunsTool.ts).
 */
import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context'
import type { EntryRecord } from '@earendil-works/pi-durable'
import { JournalConnection } from './JournalConnection.ts'
import { RunStorage } from './journal-storage.ts'

export class Journal {
  /** The key of an Agent block's journal in a workflow run. */
  static key(runId: string, blockId: string): string {
    return `${runId}/${blockId}`
  }

  /** An Agent block's journal in a workflow run. */
  static of(runId: string, blockId: string): Journal {
    return new Journal(Journal.key(runId, blockId))
  }

  /** Every entry of a conversation in `storage`, oldest first. */
  static async entries(storage: RunStorage, conversationId: number): Promise<EntryRecord[]> {
    const out: EntryRecord[] = []
    for (let cursor: unknown; ; ) {
      const page = await storage.scanEntries({ conversationId: conversationId as never, order: 'ascending' } as never, 500, cursor as never, BACKGROUND_CONTEXT)
      out.push(...page.items)
      if (page.next === undefined) return out
      cursor = page.next
    }
  }

  /** The text of a pi message's content: its text parts, joined. */
  static textOf(content: unknown): string {
    return typeof content === 'string' ? content : Array.isArray(content) ? content.map((p) => (p && typeof p === 'object' && (p as { type?: string }).type === 'text' ? String((p as { text?: unknown }).text ?? '') : '')).join('') : ''
  }

  constructor(readonly key: string) {}

  /** Whether it holds anything (its block ran on pi in that run). */
  async exists(): Promise<boolean> {
    return !!(await JournalConnection.shared().get<{ n: number }>('SELECT 1 AS n FROM pi_metadata WHERE run_id = ?', this.key))
  }

  /**
   * How far it has got: its entries (its task, each model answer, each tool call's result). It grows only when the
   * Agent's work moves on; opening the journal again after a restart adds none.
   */
  async entryCount(): Promise<number> {
    return (await JournalConnection.shared().get<{ n: number }>('SELECT COUNT(*) AS n FROM pi_entries WHERE run_id = ?', this.key))?.n ?? 0
  }

  /**
   * Its log, for past_runs: each attempt (try and model) in order, with its task, what the model said and thought, each
   * tool call with its arguments and what came back, the nudges, and the record it submitted.
   */
  async transcript(): Promise<string> {
    const storage = await RunStorage.open(JournalConnection.shared(), this.key)
    try {
      const lines: string[] = []
      const json = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v ?? null))
      const time = (at: unknown) => (typeof at === 'number' && at > 0 ? new Date(at).toISOString() : '')
      // The node index (AgentRun's NodeIndex, `agentrun.nodes`): each attempt's conversation by its session.
      const sessions = await storage.scanDocuments({ scope: { kind: 'session' }, at: 'current', kind: 'agentrun.nodes' }, 1000, undefined, BACKGROUND_CONTEXT)
      // The attempts' conversations, oldest first, each under its session (try and model).
      const named = new Map<number, string>()
      for (const d of sessions.items) {
        const stored = await storage.document(d.id, 'current', BACKGROUND_CONTEXT)
        const conversation = (stored as unknown as { value?: { conversation?: number | null } } | undefined)?.value?.conversation
        if (typeof conversation === 'number') named.set(conversation, String((d as { key?: unknown }).key ?? ''))
      }
      const conversations = (await storage.scanConversations({} as never, 1000, undefined, BACKGROUND_CONTEXT)).items.filter((c) => named.has(Number(c.id)))
      for (const c of conversations) {
        const session = named.get(Number(c.id))!
        const [, model = ''] = /^try-\d+\/(.+)$/.exec(session) ?? []
        lines.push(`\n## ${session.replace(/\/.*/, '').replace('try-', 'Try ')} on ${model}`)
        for (const e of await Journal.entries(storage, Number(c.id))) {
          const message = (e as { model?: Array<Record<string, unknown>> }).model?.[0]
          if (!message) continue
          const at = time(message.timestamp)
          if (e.kind === 'pi.user') lines.push(`\n[user${at ? ` ${at}` : ''}]\n${Journal.textOf(message.content)}`)
          else if (e.kind === 'pi.assistant') {
            for (const part of (message.content as Array<Record<string, unknown>>) ?? []) {
              if (part.type === 'thinking' && part.thinking) lines.push(`[reasoning]\n${part.thinking}`)
              else if (part.type === 'text' && part.text) lines.push(`[assistant${at ? ` ${at}` : ''}]\n${part.text}`)
              else if (part.type === 'toolCall') lines.push(`[tool call] ${part.name} (${part.id}) ${json(part.arguments)}`)
            }
            if (message.stopReason === 'error' || message.stopReason === 'aborted') lines.push(`[model ${message.stopReason}] ${String(message.errorMessage ?? '')}`)
          } else if (e.kind === 'pi.tool-result') lines.push(`[tool ${message.isError ? 'error' : 'result'}] ${message.toolName} (${message.toolCallId}): ${Journal.textOf(message.content)}`)
        }
      }
      return lines.join('\n').trim()
    } finally {
      await storage.close(BACKGROUND_CONTEXT)
    }
  }
}
