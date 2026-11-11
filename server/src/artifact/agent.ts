/**
 * "artifact", Folio's own agent, in every chat: an agent loop on the Vercel AI SDK, running in
 * Folio's server, the way Redline's project agent runs (~/oqoqo/server/src/runtime/ask).
 *
 * Each chat it is @mentioned in (a document's, or the space's own) is one session. A turn hands it
 * everything said in that chat since it last spoke, after its own earlier turns kept verbatim (the
 * SDK's messages, tool calls and results included), so "now make that darker" means what it should.
 * It works with all of Folio's tools and web search, step after step, until it is done; its steps
 * show under the request as it takes them, and its final message is posted as its reply. When the
 * session nears the model's context window, the older part is compacted into notes.
 *
 * Each turn runs with the asker's access (at most edit), through the mention's task key.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import {
  type FilePart,
  type JSONSchema7,
  type ModelMessage,
  type StepResult,
  type StopCondition,
  type ToolSet,
  dynamicTool,
  generateText,
  jsonSchema,
  pruneMessages,
  stepCountIs,
  streamText,
} from 'ai'
import { type Mention, type Step, actorFromTask, clearActivity, setActivity, setBuiltInRunner, setInboxStatus } from '../agents.ts'
import type { Actor } from '../auth.ts'
import { type ChatMessage, chatSince, getMessage, postMessage } from '../chat.ts'
import { ARTIFACT_AGENT_ID, DATA_DIR, db, now } from '../db.ts'
import { INSTRUCTIONS as FOLIO_INSTRUCTIONS, folioMcpServer } from '../mcp/server.ts'
import { PUBLIC_URL } from '../mcp/util.ts'
import { helperConnected } from '../presence.ts'
import { selectionForPrompt } from '../selection.ts'
import { webSearch } from './web.ts'

const MODEL = 'tencent/hy4'
// Tencent HY4 through OpenRouter. The key is read on each request (server/.env.local), not when this file loads.
const openrouter = createOpenAICompatible({
  name: 'openrouter',
  baseURL: 'https://openrouter.ai/api/v1',
  includeUsage: true,
  fetch: (url, init) => {
    const key = process.env.OPENROUTER_API_KEY
    if (!key) throw new Error('OPENROUTER_API_KEY is not set in server/.env.local')
    const headers = new Headers(init?.headers)
    headers.set('authorization', `Bearer ${key}`)
    return fetch(url, { ...init, headers })
  },
})

/**
 * The model's context window is 1,048,576 tokens (OpenRouter's listing for it). A session is
 * compacted when its context passes COMPACT_AT, before it fills (ARTIFACT_COMPACT_AT overrides it);
 * the newest KEEP_TOKENS or so stay word for word.
 */
const COMPACT_AT = Number(process.env.ARTIFACT_COMPACT_AT) || 900_000
const KEEP_TOKENS = 100_000
/** One turn stops at these. */
const MAX_STEPS = 60
const MAX_STEP_OUTPUT_TOKENS = 32_000
const MAX_TURN_OUTPUT_TOKENS = 200_000
const TIME_LIMIT_MS = 15 * 60_000

const SYSTEM = `${fs.readFileSync(path.join(import.meta.dirname, 'instructions.md'), 'utf8')}\n## Artifacts, as its tools describe it\n\n${FOLIO_INSTRUCTIONS}`

// ---- the session: one per chat ----

type Session = { messages: ModelMessage[]; read_until: number; tokens: number; compactions: number }

function loadSession(spaceId: string, chat: string): Session {
  const row = db
    .prepare('SELECT messages, read_until, tokens, compactions FROM agent_sessions WHERE agent_id = ? AND space_id = ? AND chat = ?')
    .get(ARTIFACT_AGENT_ID, spaceId, chat) as (Omit<Session, 'messages'> & { messages: string }) | undefined
  return row ? { ...row, messages: JSON.parse(row.messages) as ModelMessage[] } : { messages: [], read_until: 0, tokens: 0, compactions: 0 }
}

function saveSession(spaceId: string, chat: string, s: Session) {
  db.prepare(
    `INSERT INTO agent_sessions (agent_id, space_id, chat, messages, read_until, tokens, compactions, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (agent_id, space_id, chat) DO UPDATE SET messages = excluded.messages, read_until = excluded.read_until, tokens = excluded.tokens,
       compactions = excluded.compactions, updated_at = excluded.updated_at`,
  ).run(ARTIFACT_AGENT_ID, spaceId, chat, JSON.stringify(s.messages), s.read_until, s.tokens, s.compactions, now())
}

/** What a session keeps of a turn: not the model's reasoning (that stays in the run's record) nor pictures (a note says one was shown). */
function forKeeping(messages: ModelMessage[]): ModelMessage[] {
  return pruneMessages({ messages, reasoning: 'all', emptyMessages: 'remove' }).map((m) =>
    m.role === 'user' && Array.isArray(m.content)
      ? { ...m, content: m.content.map((p) => (p.type === 'text' ? p : { type: 'text' as const, text: '(a picture was shown here)' })) }
      : m,
  )
}

/** Turns in one chat run one after another: each reads what the one before it did. */
const queues = new Map<string, Promise<void>>()
function enqueue(key: string, job: () => Promise<void>) {
  const next = (queues.get(key) ?? Promise.resolve()).then(job).catch((err) => console.error('[artifact]', err))
  queues.set(key, next)
  void next.then(() => {
    if (queues.get(key) === next) queues.delete(key)
  })
}

// ---- compaction ----

const roughTokens = (m: ModelMessage) => Math.ceil(JSON.stringify(m.content).length / 4)
const clip = (v: unknown, n: number) => {
  const s = typeof v === 'string' ? v : (JSON.stringify(v) ?? '')
  return s.length > n ? `${s.slice(0, n)}… (${s.length - n} more characters)` : s
}

/** Messages as plain text for the summary: who said what, each tool call and what it returned. */
function transcript(messages: ModelMessage[]) {
  const lines: string[] = []
  for (const m of messages) {
    const parts = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : (m.content as Array<Record<string, unknown>>)
    for (const p of parts) {
      if (p.type === 'text') lines.push(`${m.role === 'user' ? 'CHAT' : 'ARTIFACT'}: ${clip(p.text, 6000)}`)
      else if (p.type === 'tool-call') lines.push(`ARTIFACT CALLED ${String(p.toolName)}: ${clip(p.input, 2000)}`)
      else if (p.type === 'tool-result') lines.push(`RESULT OF ${String(p.toolName)}: ${clip((p.output as { value?: unknown })?.value ?? p.output, 2000)}`)
      else if (p.type === 'file' || p.type === 'image') lines.push('(a picture)')
    }
  }
  const text = lines.join('\n')
  // The summary call has the same window: keep the start (any earlier notes) and the newest part.
  return text.length > 2_800_000 ? `${text.slice(0, 200_000)}\n…\n${text.slice(-2_600_000)}` : text
}

const COMPACT_PROMPT = `You keep the working memory of artifact, the built-in agent of Artifacts, in one chat of a shared workspace. The conversation below is getting too long for its context, so you write the notes it will continue from instead of the conversation itself.

Write what it needs to carry on, as notes under these headings:
- People and requests: who is in the chat, what each asked, and what is still open or unfinished.
- What artifact did: each item it made or changed (title, item_id, Artifacts address) and what changed; comments it left.
- Facts it found: with their sources (titles and URLs) and when they were read.
- Decisions and preferences people stated.
- Anything that went wrong and what it learned about the tools.

Keep ids, titles, URLs, numbers, names and quotes exact. Leave out greetings, and tool output that no longer matters. If the conversation starts with earlier notes, fold them in.`

/**
 * The older part of a conversation as notes; the newest part (about KEEP_TOKENS) stays word for
 * word, starting at a user or assistant message so no tool result is cut from its call.
 */
async function compact(messages: ModelMessage[]): Promise<ModelMessage[]> {
  let keepFrom = -1
  let kept = 0
  for (let i = messages.length - 1; i >= 1; i--) {
    kept += roughTokens(messages[i])
    if (messages[i].role !== 'tool' && (keepFrom === -1 || kept <= KEEP_TOKENS)) keepFrom = i
    if (kept > KEEP_TOKENS && keepFrom !== -1) break
  }
  if (keepFrom <= 0) return messages
  const { text } = await generateText({ model: openrouter(MODEL), instructions: COMPACT_PROMPT, prompt: transcript(messages.slice(0, keepFrom)), maxOutputTokens: 16_000 })
  return [{ role: 'user', content: `Notes on this chat so far (the older part of the conversation, compacted):\n\n${text.trim()}` }, ...messages.slice(keepFrom)]
}

// ---- Folio's tools ----

type McpContent = { type: string; text?: string; data?: string; mimeType?: string }

/** An MCP tool's result for the model: its text (an error is thrown, so the model sees it as one); its pictures follow in the next message. */
function mcpOutput(result: { content?: unknown; isError?: unknown; structuredContent?: unknown }, toolCallId: string, pictures: Map<string, FilePart[]>) {
  const content = (Array.isArray(result.content) ? result.content : []) as McpContent[]
  const text = content.filter((c) => c.type === 'text' && typeof c.text === 'string').map((c) => c.text).join('\n')
  if (result.isError) throw new Error(text || 'The tool reported an error.')
  const shown = content.filter((c) => c.type === 'image' && c.data && c.mimeType).map((c): FilePart => ({ type: 'file', data: c.data!, mediaType: c.mimeType! }))
  if (shown.length) pictures.set(toolCallId, shown)
  const body = text || (result.structuredContent === undefined ? '' : JSON.stringify(result.structuredContent))
  return shown.length ? `${body}\n\n(${shown.length === 1 ? 'Its picture follows' : `Its ${shown.length} pictures follow`} in the next message.)` : body
}

/** All of Folio's MCP tools, in process, as this turn's asker. */
async function folioTools(actor: Actor, pictures: Map<string, FilePart[]>) {
  const server = folioMcpServer(actor)
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair()
  await server.connect(serverSide)
  const client = new Client({ name: 'artifact', version: '1.0.0' })
  await client.connect(clientSide)
  const tools: ToolSet = {}
  for (const t of (await client.listTools()).tools) {
    // Folio posts artifact's final message as its reply; it does not post in the chat itself.
    if (t.name === 'send_chat') continue
    tools[t.name] = dynamicTool({
      description: t.description ?? t.name,
      inputSchema: jsonSchema(t.inputSchema as JSONSchema7),
      execute: async (input, { toolCallId }) =>
        mcpOutput((await client.callTool({ name: t.name, arguments: input as Record<string, unknown> })) as Parameters<typeof mcpOutput>[0], toolCallId, pictures),
      toModelOutput: ({ output }) => ({ type: 'text', value: String(output) }),
    })
  }
  return { tools, close: () => client.close() }
}

// ---- one turn ----

const stamp = (t: number) => `${new Date(t).toISOString().slice(0, 16).replace('T', ' ')} UTC`

/** The new user message of a turn: what was said in the chat since artifact last read it, ending with the request. */
function chatTurn(m: Mention, said: ChatMessage[]) {
  const where = m.item
    ? `the chat of "${m.item.title}" (${m.item.type}, item_id ${m.item.id}, ${PUBLIC_URL}/s/${m.space.id}/${m.item.id})`
    : `the space's own chat (not about one document)`
  const lines = [`In ${where}, in the Artifacts space "${m.space.title}" (space_id ${m.space.id}, ${PUBLIC_URL}/s/${m.space.id}), since you last read it, oldest first:`, '']
  for (const x of said) {
    lines.push(`[${stamp(x.created_at)}] ${x.author.agent ? `${x.author.agent} (${x.author.name}'s agent)` : x.author.name}: ${x.body}`)
    if (x.selection && x.id !== m.message.id) lines.push(`  (sent with this selected: ${x.selection.summary})`)
  }
  const role = m.from.role === 'owner' ? 'edit' : m.from.role
  lines.push('', `${m.from.name} (${m.from.role} access) @mentioned you in the last message: work on it now. You can do only what ${m.from.name} may do here (${role}).`)
  if (m.item) {
    lines.push(
      '',
      `This was asked in the chat of "${m.item.title}" (item_id ${m.item.id}): that item is what the request is about. Change, restyle, reformat or convert it in place with its item_id, so ${m.from.name} watches it change. Do not make another item for it: create a new one only when the request asks for a new, separate or second item or a copy by name.`,
    )
  }
  if (m.selection && m.item) lines.push('', `${m.from.name} sent it with this selected in "${m.item.title}"; that is what "this" or "it" in the request means: ${selectionForPrompt(m.selection)}`)
  return lines.join('\n')
}

/** The run, kept for reading later: the model's reasoning, each tool call and its result, the answer. */
function keepRecord(messageId: string, steps: Array<StepResult<ToolSet>>, shown: Map<number, number>, answer: string, compacted: number, error?: string) {
  const dir = path.join(DATA_DIR, 'artifact-runs')
  fs.mkdirSync(dir, { recursive: true })
  const record = {
    model: MODEL,
    answer,
    error,
    compacted,
    steps: steps.map((s, i) => ({
      reasoning: s.reasoningText,
      text: s.text,
      calls: s.toolCalls.map((c) => ({ id: c.toolCallId, tool: c.toolName, input: c.input })),
      results: s.content.flatMap((p): Array<{ id: string; output?: string; error?: string }> =>
        p.type === 'tool-result' ? [{ id: p.toolCallId, output: clip(p.output, 4000) }] : p.type === 'tool-error' ? [{ id: p.toolCallId, error: clip(p.error instanceof Error ? p.error.message : p.error, 4000) }] : [],
      ),
      pictures_shown: shown.get(i + 1) ?? 0,
      usage: s.usage,
    })),
  }
  fs.writeFileSync(path.join(dir, `${messageId}.json`), JSON.stringify(record, null, 1))
}

/** One @mention: the agent works in the chat's session until it is done, and its final message is posted as the reply. */
async function turn(m: Mention) {
  const messageId = m.message.id
  const chat = m.message.item_id ?? ''
  const fail = (why: string) => setInboxStatus(ARTIFACT_AGENT_ID, messageId, 'failed', why.slice(0, 400))
  setInboxStatus(ARTIFACT_AGENT_ID, messageId, 'working')
  const actor = actorFromTask(m.task_key)
  if (!actor) return fail('the request is no longer valid')

  const session = loadSession(m.space.id, chat)
  if (session.tokens >= COMPACT_AT) {
    session.messages = await compact(session.messages)
    session.compactions++
    session.tokens = 0
    saveSession(m.space.id, chat, session)
  }
  // Everything said in this chat since it last read it, up to the request (its own replies are in its turns already).
  const said = chatSince(m.space.id, m.message.item_id, session.read_until, m.message.created_at).filter((x) => x.author.agent_id !== ARTIFACT_AGENT_ID)
  const input: ModelMessage[] = [...session.messages, { role: 'user', content: chatTurn(m, said) }]

  const pictures = new Map<string, FilePart[]>()
  const shown = new Map<number, number>()
  const folio = await folioTools(actor, pictures)
  const tools: ToolSet = { ...folio.tools, web_search: webSearch }
  const steps: Array<StepResult<ToolSet>> = []
  const live: Step[] = []
  // What the SDK carries from step to step: `base` (the input, or what a step replaced it with)
  // plus what the steps since then produced; `folded` counts the turn's own messages inside `base`.
  let base = input
  let folded = 0
  let compacted = 0
  let answer = ''
  let produced: ModelMessage[] = []
  let failure: string | undefined
  const outputBudget: StopCondition<ToolSet> = ({ steps: done }) => done.reduce((n, s) => n + (s.usage.outputTokens ?? 0), 0) >= MAX_TURN_OUTPUT_TOKENS

  try {
    const result = streamText({
      model: openrouter(MODEL),
      instructions: SYSTEM,
      messages: input,
      tools,
      maxOutputTokens: MAX_STEP_OUTPUT_TOKENS,
      stopWhen: [stepCountIs(MAX_STEPS), outputBudget],
      abortSignal: AbortSignal.timeout(TIME_LIMIT_MS),
      prepareStep: async ({ steps: done, messages }) => {
        let next = messages
        // Pictures (renders, captures) go to the model as pictures, in a message after the tool results.
        const latest = done.at(-1)?.toolResults.flatMap((r) => pictures.get(r.toolCallId) ?? []) ?? []
        if (latest.length) {
          shown.set(done.length, latest.length)
          next = [...next, { role: 'user', content: [{ type: 'text', text: 'The pictures your tools just returned:' }, ...latest] }]
        }
        if ((done.at(-1)?.usage.inputTokens ?? 0) >= COMPACT_AT) {
          next = await compact(next)
          compacted++
          console.log(`[artifact] ${messageId}: compacted the session at step ${done.length}`)
        }
        if (next === messages) return {}
        folded += messages.length - base.length
        base = next
        return { messages: next }
      },
      onStepFinish: (step) => {
        steps.push(step)
        console.log(`[artifact] ${messageId} step ${steps.length}: ${step.toolCalls.map((c) => c.toolName).join(', ') || 'answer'} (${step.usage.inputTokens ?? '?'} in, ${step.usage.outputTokens ?? '?'} out)`)
      },
    })
    // Every tool call shows under the request as it happens, then whether it worked.
    // What it says before a round of tool calls ("The outline is in; now the introduction.") shows
    // too, above those calls. The words of its last step are its answer, posted as the reply.
    let saying = ''
    for await (const part of result.fullStream) {
      if (part.type === 'text-delta') {
        saying += part.text
        continue
      }
      if (part.type === 'tool-call') {
        if (saying.trim()) live.push({ tool: '', ok: true, say: saying.trim().slice(0, 600) })
        saying = ''
        live.push({ tool: part.toolName, ok: null })
      }
      else if (part.type === 'tool-result' || part.type === 'tool-error') {
        const step = live.findLast((s) => s.tool === part.toolName && s.ok === null)
        if (step) step.ok = part.type === 'tool-result'
      } else if (part.type === 'error') throw part.error
      else continue
      setActivity(m.space.id, messageId, ARTIFACT_AGENT_ID, [...live])
    }
    answer = (await result.text).trim()
    produced = await result.responseMessages
    if (!answer) failure = steps.length >= MAX_STEPS ? `it took ${MAX_STEPS} steps without finishing` : 'it finished without saying anything'
  } catch (err) {
    failure = `it stopped: ${(err as Error).message}`
  } finally {
    clearActivity(messageId)
    await folio.close().catch(() => {})
  }
  keepRecord(messageId, steps, shown, answer, compacted, failure)

  // The session keeps the turn when it got anywhere (the work it did is real); a turn that failed
  // outright leaves it as it was, and the request is read again with whatever comes next.
  if (produced.length) {
    const last = steps.at(-1)?.usage
    saveSession(m.space.id, chat, {
      messages: forKeeping([...base, ...produced.slice(folded)]),
      read_until: m.message.created_at,
      tokens: (last?.inputTokens ?? 0) + (last?.outputTokens ?? 0),
      compactions: session.compactions + compacted,
    })
  }

  // Posted as the mention's key, checked again: the asker may have lost access meanwhile.
  const asker = actorFromTask(m.task_key)
  if (!asker || !getMessage(messageId)) return fail('the request is no longer valid')
  if (!answer) return fail(failure ?? 'it gave no answer')
  postMessage(asker, m.space.id, { body: answer.slice(0, 8000), reply_to: messageId })
  setInboxStatus(ARTIFACT_AGENT_ID, messageId, 'done')
}

/** Mentions it was on when Folio last stopped: their turn ended with Folio, so they are marked failed. */
function closeLeftOver() {
  const left = db.prepare("SELECT message_id FROM agent_inbox WHERE agent_id = ? AND status IN ('waiting', 'working')").all(ARTIFACT_AGENT_ID) as Array<{ message_id: string }>
  for (const r of left) setInboxStatus(ARTIFACT_AGENT_ID, r.message_id, 'failed', 'Artifacts restarted while artifact was working on this. Ask again.')
}

/** The built-in agent is always there: Folio itself runs it for each @mention, one turn at a time per chat. */
export function startArtifact() {
  helperConnected(ARTIFACT_AGENT_ID)
  closeLeftOver()
  setBuiltInRunner((m) => {
    enqueue(`${m.space.id}:${m.message.item_id ?? ''}`, () =>
      turn(m).catch((err) => {
        console.error('[artifact]', err)
        setInboxStatus(ARTIFACT_AGENT_ID, m.message.id, 'failed', `it stopped: ${(err as Error).message}`.slice(0, 400))
      }),
    )
  })
}
