/**
 * artifact, Artifacts' built-in agent, on pi:
 *
 * - ArtifactAgent.ts       takes each request (a team chat's @mention, a private session's message) and runs it
 * - sessions/              its sessions: a team chat's (one per chat) and each person's own (the Agent tab)
 * - runtime/               pi: the harness (storage, compaction), the model, the request a conversation is on, the steps
 * - prompt/                what it is told: its system prompt, and each request with where it is
 * - tools/                 Artifacts' MCP tools and web search, as pi tools
 * - instructions.md, web.ts
 */
import { ArtifactAgent } from './ArtifactAgent.ts'

export { ArtifactAgent }
export { titleOf } from './sessions/ArtifactSessions.ts'

export function startArtifact(): void {
  ArtifactAgent.start()
}

export function stopArtifact(): Promise<void> {
  return ArtifactAgent.start().stop()
}
