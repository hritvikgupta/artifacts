/**
 * artifact, Artifacts' built-in agent on pi (server/src/artifact), with a scripted model (pi-ai's faux provider) and a
 * data folder of its own (its own folio.db and artifact-agent.sqlite): no network, no key, no model call.
 * - A team chat's @mention: the chat's own session; the request says where it is (the space, the chat's item) and who
 *   asks; the tools run with the asker's access; its steps show in the chat; its answer is posted as the reply.
 * - The next @mention in that chat goes on in the same session (the earlier turn is in its context); another chat has
 *   its own session.
 * - A private session (the Agent tab): every message goes to artifact without an @; the request says the item open;
 *   nothing of it goes into the team chat or on the space's channel but a notice; only its owner has it; a new
 *   session starts with nothing of another.
 * - pi compacts a session that grows past its model's window: the next request carries the summary, not the old turns.
 * - A request the server stopped during is finished after the next start, and answered once.
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'artifact-agent-'))
process.env.ARTIFACTS_DATA_DIR = dir
const { createModels } = await import('@earendil-works/pi-ai')
const { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } = await import('@earendil-works/pi-ai/providers/faux')
const { ArtifactModel } = await import('../../server/src/artifact/runtime/ArtifactModel.ts')
const { ArtifactAgent } = await import('../../server/src/artifact/index.ts')
const { ARTIFACT_AGENT_ID, db } = await import('../../server/src/db.ts')
const { createItem, createSpace } = await import('../../server/src/spaces.ts')
const { listMessages, postMessage, sessionMessages } = await import('../../server/src/chat.ts')
const { inboxFor } = await import('../../server/src/agents.ts')
const { setBroadcaster } = await import('../../server/src/events.ts')

type Answer = ReturnType<typeof fauxAssistantMessage>
/** A message as pi sends it: the system prompt and the tools come as a `system` message's sections and toolsAdded. */
type Sent = { role: string; content?: unknown; sections?: Record<string, string>; toolsAdded?: Array<{ name: string }> }
type Asked = { messages: Sent[] }

// ---- the scripted model ----

/** Every request the model was sent, oldest first. */
const asked: Asked[] = []
/** How the model answers the next request. */
let brain: (request: Asked, signal: AbortSignal | undefined) => Answer | Promise<Answer> = () => fauxAssistantMessage('ok')
const faux = fauxProvider({ models: [{ id: 'faux-big', contextWindow: 1_000_000, maxTokens: 4096 }, { id: 'faux-small', contextWindow: 10_000, maxTokens: 1024 }] })
faux.setResponses(
  Array.from({ length: 400 }, () => (context: unknown, options: { signal?: AbortSignal } | undefined) => {
    const request = JSON.parse(JSON.stringify(context)) as Asked
    asked.push(request)
    return brain(request, options?.signal)
  }) as never,
)
const models = createModels()
models.setProvider(faux.provider)
// faux-small is compacted once a session passes 4,000 tokens, keeping about the newest 1,000.
const compaction = { enabled: true, modelOverrides: { 'faux/faux-small': { reserveTokens: 6_000, keepRecentTokens: 1_000, backgroundTokens: 0 } } }
const useModel = (modelId: string) => ArtifactModel.use({ models, ref: { provider: 'faux', modelId }, compaction })
useModel('faux-big')

const text = (content: unknown): string => (typeof content === 'string' ? content : Array.isArray(content) ? content.map((p: { type: string; text?: string }) => (p.type === 'text' ? (p.text ?? '') : '')).join('') : '')
/** The request's whole conversation, as text. */
const all = (r: Asked) => r.messages.map((m) => text(m.content)).join('\n')
const lastUser = (r: Asked) => text([...r.messages].reverse().find((m) => m.role === 'user')?.content)
/** The system prompt it was sent, and the tools it was offered. */
const systemOf = (r: Asked) => r.messages.flatMap((m) => Object.values(m.sections ?? {})).join('\n')
const toolsOf = (r: Asked) => r.messages.flatMap((m) => m.toolsAdded ?? []).map((t) => t.name)
/** pi's summary requests (compaction), and artifact's own. */
const isSummary = (r: Asked) => !systemOf(r).includes('You are **artifact**')
const work = () => asked.filter((r) => !isSummary(r))
const summaries = () => asked.filter(isSummary)

// ---- what the space's channel carried ----

const channel: Array<{ name: string; event: { type: string; [k: string]: unknown }; raw: string }> = []
setBroadcaster((name, payload) => channel.push({ name, event: JSON.parse(payload), raw: payload }))

// ---- people, a space, an item ----

function person(name: string) {
  const id = `u_${name.toLowerCase()}_${Math.random().toString(36).slice(2, 8)}`
  db.prepare('INSERT INTO users (id, email, name, password_hash, color, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, `${id}@test.local`, name, '!', '#888888', Date.now())
  return { user: { id, email: `${id}@test.local`, name, color: '#888888' }, agent: null }
}
const ann = person('Ann')
const bob = person('Bob')
const space = createSpace(ann, 'Launch plan space')
db.prepare('INSERT INTO members (space_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)').run(space.id, bob.user.id, 'edit', Date.now())
const item = createItem(space.id, 'doc', 'Launch plan', ann)
const mention = [{ kind: 'agent' as const, id: ARTIFACT_AGENT_ID }]

/** Waits until artifact is done with a request (or gave up), and gives its status and reply. */
async function answered(messageId: string, ms = 30_000) {
  const end = Date.now() + ms
  for (;;) {
    const row = db.prepare('SELECT status, note FROM agent_inbox WHERE message_id = ? AND agent_id = ?').get(messageId, ARTIFACT_AGENT_ID) as { status: string; note: string | null } | undefined
    if (row && (row.status === 'done' || row.status === 'failed')) {
      const replies = db.prepare('SELECT id, body, session_id, item_id FROM messages WHERE reply_to = ?').all(messageId) as Array<{ id: string; body: string; session_id: string | null; item_id: string | null }>
      return { ...row, replies }
    }
    if (Date.now() > end) throw new Error(`artifact is still ${row?.status ?? 'not started'} on ${messageId}`)
    await new Promise((r) => setTimeout(r, 40))
  }
}
const teamSessions = () => db.prepare("SELECT * FROM artifact_sessions WHERE kind = 'team' AND space_id = ? ORDER BY created_at").all(space.id) as Array<{ chat: string; conversation_id: number }>

let agent: Awaited<ReturnType<typeof ArtifactAgent.ready>>
before(async () => {
  agent = await ArtifactAgent.ready()
})
after(async () => {
  await ArtifactAgent.start().stop()
  ArtifactModel.use(undefined)
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('artifact on pi', () => {
  test("a team chat's @mention: the chat's session, where it is, the asker's access, its steps, its reply", async () => {
    brain = (r) =>
      r.messages.at(-1)?.role === 'user'
        ? fauxAssistantMessage([fauxText('Looking at your spaces first.'), fauxToolCall('list_spaces', {})], { stopReason: 'toolUse' })
        : fauxAssistantMessage('There is one space: **Launch plan space**.')
    const from = asked.length
    const request = postMessage(ann, space.id, { body: '@artifact which spaces do I have?', mentions: mention, item_id: item.id })
    const done = await answered(request.id)
    assert.equal(done.status, 'done', done.note ?? '')
    assert.deepEqual(done.replies.map((r) => [r.body, r.item_id, r.session_id]), [['There is one space: **Launch plan space**.', item.id, null]])
    assert.ok(listMessages(space.id, item.id).some((m) => m.id === done.replies[0].id), 'the reply is in the chat')

    const [first, second] = asked.slice(from)
    // Where it is and who asks.
    const turn = lastUser(first)
    assert.ok(turn.includes(`space_id ${space.id}`) && turn.includes(`item_id ${item.id}`) && turn.includes('the chat of "Launch plan"'), turn)
    assert.ok(turn.includes('Ann (owner access) @mentioned you'), turn)
    assert.ok(systemOf(first).includes('You are **artifact**') && systemOf(first).includes('Artifacts, as its tools describe it'), 'its system prompt')
    const tools = toolsOf(first)
    assert.ok(tools.includes('list_spaces') && tools.includes('web_search') && tools.includes('create_workflow') && !tools.includes('send_chat'), tools.join(', '))
    // The tool ran as Ann: it lists her space.
    assert.ok(all(second).includes('Launch plan space'), all(second))
    // Its steps showed in the chat as it took them.
    const steps = channel.filter((c) => c.event.type === 'activity' && c.event.messageId === request.id).map((c) => c.event.steps as Array<{ tool: string; ok: boolean | null; say?: string }>)
    assert.deepEqual(steps.at(-1), [{ tool: '', ok: true, say: 'Looking at your spaces first.' }, { tool: 'list_spaces', ok: true }])
    assert.deepEqual(teamSessions().map((s) => s.chat), [item.id])
  })

  test('the next @mention in that chat goes on in the same session; another chat has its own', async () => {
    brain = () => fauxAssistantMessage('Second answer.')
    const from = asked.length
    const request = postMessage(bob, space.id, { body: '@artifact and now?', mentions: mention, item_id: item.id })
    assert.equal((await answered(request.id)).status, 'done')
    const r = asked[from]
    assert.ok(all(r).includes('which spaces do I have?') && all(r).includes('There is one space'), 'the earlier turn is in its context')
    assert.ok(lastUser(r).includes('Bob (edit access) @mentioned you'), lastUser(r))
    assert.equal(teamSessions().length, 1)

    const elsewhere = postMessage(ann, space.id, { body: '@artifact hello from the space chat', mentions: mention })
    assert.equal((await answered(elsewhere.id)).status, 'done')
    const r2 = asked.at(-1)!
    assert.ok(!all(r2).includes('which spaces do I have?'), 'the space chat is another session')
    assert.ok(lastUser(r2).includes("the space's own chat"), lastUser(r2))
    assert.deepEqual(teamSessions().map((s) => s.chat), [item.id, ''])
  })

  test('a private session: no @ needed, the item open, only its owner has it, nothing on the channel but a notice', async () => {
    brain = () => fauxAssistantMessage('PRIVATE-ANSWER')
    const session = await agent.sessions.open(space.id, ann.user.id, 'Workflow help')
    const sentAt = channel.length
    const request = postMessage(ann, space.id, { body: 'PRIVATE-ASK make a workflow for this', item_id: item.id, session_id: session.id })
    assert.deepEqual(request.mentions.map((m) => m.id), [ARTIFACT_AGENT_ID], 'it goes to artifact without an @')
    const done = await answered(request.id)
    assert.equal(done.status, 'done', done.note ?? '')
    assert.deepEqual(done.replies.map((r) => [r.body, r.session_id]), [['PRIVATE-ANSWER', session.id]])

    const turn = lastUser(asked.at(-1)!)
    assert.ok(turn.includes('in their private session with you') && turn.includes(`has "Launch plan" (doc, item_id ${item.id}`), turn)
    // Not in the team chat; in the session.
    assert.ok(!listMessages(space.id, item.id).some((m) => m.body.includes('PRIVATE')))
    assert.deepEqual(sessionMessages(session.id).map((m) => m.body), ['PRIVATE-ASK make a workflow for this', 'PRIVATE-ANSWER'])
    // The space's channel carried only notices of the session.
    const carried = channel.slice(sentAt).filter((c) => c.name === `space.${space.id}`)
    assert.ok(carried.length > 0 && carried.every((c) => !c.raw.includes('PRIVATE')), JSON.stringify(carried.map((c) => c.event)))
    assert.ok(carried.some((c) => c.event.type === 'session' && c.event.sessionId === session.id))
    // Only Ann has it.
    assert.deepEqual(agent.sessions.mine(space.id, ann.user.id).map((s) => s.id), [session.id])
    assert.deepEqual(agent.sessions.mine(space.id, bob.user.id), [])
    assert.equal(agent.sessions.own(session.id, space.id, bob.user.id), null)
    assert.ok(!inboxFor(space.id, bob.user.id, session.id).length && !inboxFor(space.id, bob.user.id).some((e) => e.message_id === request.id))
    assert.ok(inboxFor(space.id, ann.user.id, session.id).some((e) => e.message_id === request.id))

    // A new session starts with nothing of another.
    const fresh = await agent.sessions.open(space.id, ann.user.id, 'Another')
    const again = postMessage(ann, space.id, { body: 'a new start', session_id: fresh.id })
    assert.equal((await answered(again.id)).status, 'done')
    assert.ok(!all(asked.at(-1)!).includes('PRIVATE-ASK'))
    assert.ok(lastUser(asked.at(-1)!).includes('has no item open'))
  })

  test('pi compacts a session that grows past its window: the next request has the summary, not the old turns', async () => {
    useModel('faux-small')
    try {
      brain = (r) => fauxAssistantMessage(isSummary(r) ? 'SUMMARY-OF-THE-OLD-PART' : 'noted')
      const session = await agent.sessions.open(space.id, ann.user.id, 'Long one')
      const filler = (n: number) => `OLD-${n} ${'lorem ipsum dolor sit amet '.repeat(140)}`
      for (let n = 1; n <= 6; n++) {
        const request = postMessage(ann, space.id, { body: filler(n), session_id: session.id })
        const done = await answered(request.id)
        assert.equal(done.status, 'done', done.note ?? '')
      }
      assert.ok(summaries().length >= 1, 'pi asked for a summary')
      const last = work().at(-1)!
      assert.ok(all(last).includes('SUMMARY-OF-THE-OLD-PART'), 'the summary is in the context')
      assert.ok(!all(last).includes('OLD-1 '), 'the oldest turn is not')
      assert.ok(all(last).includes('OLD-6 '), 'the newest is')
    } finally {
      useModel('faux-big')
    }
  })

  test('a request the server stopped during is finished after the next start, answered once', async () => {
    let started!: () => void
    const waiting = new Promise<void>((r) => (started = r))
    brain = (_r, signal) =>
      new Promise<Answer>((resolve) => {
        started()
        // It answers only once the server stops (the request is cut off), so pi has to send it again.
        signal?.addEventListener('abort', () => resolve(fauxAssistantMessage('cut off')))
      })
    const request = postMessage(ann, space.id, { body: '@artifact a slow one', mentions: mention, item_id: item.id })
    await waiting
    await agent.stop()
    assert.equal((db.prepare('SELECT status FROM agent_inbox WHERE message_id = ?').get(request.id) as { status: string }).status, 'working', 'left for the next start')

    brain = () => fauxAssistantMessage('Answered after the restart.')
    agent = await ArtifactAgent.ready()
    const done = await answered(request.id)
    assert.equal(done.status, 'done', done.note ?? '')
    assert.deepEqual(done.replies.map((r) => r.body), ['Answered after the restart.'])
    assert.ok(lastUser(asked.at(-1)!).includes('a slow one'), 'the same request, sent again')
  })
})
