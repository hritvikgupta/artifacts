/**
 * "artifact", Artifacts' own agent, on pi (pi-durable), running in Artifacts' server.
 *
 * It answers two kinds of request, each in its session (sessions/):
 * - an @mention in a team chat (a document's, or the space's own): that chat's session, one per chat for everyone in it;
 * - a message in a person's private session (the Agent tab): that session, theirs only.
 *
 * A request runs in its session's pi conversation with the asker's access in that space (agents.ts builtInActor), with
 * Artifacts' tools and web search, round after round until it is done; its steps show under the request as it takes them
 * (runtime/Steps.ts), and its answer is posted as its reply. The requests of one session run one at a time, in order.
 * pi compacts a session as it grows (runtime/ArtifactHarness.ts), and picks up a request the server stopped during.
 */
import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context'
import { builtInActor, clearActivity, type Mention, pendingMentions, setBuiltInRunner, setInboxStatus } from '../agents.ts'
import { chatSince, getMessage, postMessage, sessionSince } from '../chat.ts'
import { ARTIFACT_AGENT_ID } from '../db.ts'
import { helperConnected } from '../presence.ts'
import { ChatTurn } from './prompt/ChatTurn.ts'
import { SystemPrompt } from './prompt/SystemPrompt.ts'
import { ArtifactHarness } from './runtime/ArtifactHarness.ts'
import { ArtifactModel } from './runtime/ArtifactModel.ts'
import { Steps } from './runtime/Steps.ts'
import { ArtifactSession } from './sessions/ArtifactSession.ts'
import { ArtifactSessions } from './sessions/ArtifactSessions.ts'
import { ArtifactTools } from './tools/ArtifactTools.ts'
import { WebSearchTool } from './tools/WebSearchTool.ts'

/** One request stops at this. */
const TIME_LIMIT_MS = 15 * 60_000

export class ArtifactAgent {
  private static current: ArtifactAgent | undefined

  /** Starts it with the server: it is in every space from then on. */
  static start(): ArtifactAgent {
    ArtifactAgent.current ??= new ArtifactAgent()
    return ArtifactAgent.current
  }

  /** The agent, once its harness is open. */
  static async ready(): Promise<ArtifactAgent> {
    const agent = ArtifactAgent.start()
    await agent.opened
    return agent
  }

  private readonly steps = new Steps()
  private readonly queues = new Map<string, Promise<void>>()
  /** The requests taken, so one handed in twice (new, and again as pending at start) runs once. */
  private readonly taken = new Set<string>()
  private readonly opened: Promise<void>
  /** Stopped with the server: what it was working on stays as it is, for pi to go on with at the next start. */
  private stopped = false
  private harness!: ArtifactHarness
  private tools!: ArtifactTools
  sessions!: ArtifactSessions

  private constructor() {
    helperConnected(ARTIFACT_AGENT_ID)
    setBuiltInRunner((m) => this.take(m))
    this.opened = this.open()
    this.opened.catch((err) => console.error('[artifact] could not start:', err))
  }

  private async open() {
    this.tools = await ArtifactTools.load()
    this.harness = await ArtifactHarness.open({
      models: await ArtifactModel.models(),
      sections: [SystemPrompt],
      tools: [...this.tools.tools(), WebSearchTool],
      hooks: this.steps.hooks(),
    })
    this.sessions = new ArtifactSessions(this.harness)
    this.harness.resume()
    // What it was asked and had not finished when the server last stopped: pi goes on with it.
    for (const m of pendingMentions(ARTIFACT_AGENT_ID, getMessage)) this.take(m)
  }

  /** Stops with the server: pi keeps a running request and goes on with it at the next start. */
  async stop(): Promise<void> {
    this.stopped = true
    if (ArtifactAgent.current === this) ArtifactAgent.current = undefined
    await this.opened.catch(() => {})
    await this.harness?.close().catch(() => {})
  }

  /** A request, after the ones before it in its session. */
  private take(m: Mention) {
    if (this.taken.has(m.message.id)) return
    this.taken.add(m.message.id)
    const key = m.message.session_id ? `session:${m.message.session_id}` : `team:${m.space.id}:${m.message.item_id ?? ''}`
    const next = (this.queues.get(key) ?? Promise.resolve())
      .then(() => this.turn(m))
      .catch((err) => {
        if (this.stopped) return
        console.error('[artifact]', err)
        setInboxStatus(ARTIFACT_AGENT_ID, m.message.id, 'failed', `it stopped: ${(err as Error).message}`.slice(0, 400))
      })
      .finally(() => this.taken.delete(m.message.id))
    this.queues.set(key, next)
    void next.then(() => {
      if (this.queues.get(key) === next) this.queues.delete(key)
    })
  }

  private async turn(m: Mention) {
    await this.opened
    if (this.stopped) return
    const messageId = m.message.id
    const fail = (why: string) => setInboxStatus(ARTIFACT_AGENT_ID, messageId, 'failed', why.slice(0, 400))
    setInboxStatus(ARTIFACT_AGENT_ID, messageId, 'working')
    if (!builtInActor(messageId)) return fail('the request is no longer valid')

    const sessionId = m.message.session_id ?? null
    const row = sessionId ? this.sessions.get(sessionId) : await this.sessions.team(m.space.id, m.message.item_id ?? '')
    if (!row) return fail('its session is gone')
    // Everything said since it last read (its own replies are in its turns already), up to the request.
    const said = (sessionId ? sessionSince(sessionId, row.read_until, m.message.created_at) : chatSince(m.space.id, m.message.item_id, row.read_until, m.message.created_at)).filter(
      (x) => x.author.agent_id !== ARTIFACT_AGENT_ID,
    )
    const input = sessionId ? ChatTurn.session(m, said) : ChatTurn.team(m, said)

    const session = new ArtifactSession(this.harness, await this.harness.conversation(row.conversation_id))
    const conversationId = session.conversation.id
    this.steps.start(conversationId, { spaceId: m.space.id, messageId, sessionId })
    let late = false
    const timer = setTimeout(() => {
      late = true
      void session.conversation.abort(BACKGROUND_CONTEXT)
    }, TIME_LIMIT_MS)
    let answer = ''
    let failure: string | undefined
    try {
      const submission = await session.send(input, messageId)
      this.sessions.read(row.id, m.message.created_at)
      answer = await session.answer(submission)
    } catch (err) {
      failure = late ? `it took longer than ${TIME_LIMIT_MS / 60_000} minutes` : (err as Error).message
    } finally {
      clearTimeout(timer)
      this.steps.end(conversationId)
      clearActivity(messageId)
      await this.tools.release(messageId)
    }

    if (this.stopped) return
    // Posted as the asker's request, checked again: they may have lost access meanwhile.
    const asker = builtInActor(messageId)
    if (!asker || !getMessage(messageId)) return fail('the request is no longer valid')
    if (failure) return fail(failure)
    postMessage(asker, m.space.id, { body: answer.slice(0, 8000), reply_to: messageId })
    if (sessionId) this.sessions.touch(sessionId)
    setInboxStatus(ARTIFACT_AGENT_ID, messageId, 'done')
  }
}
