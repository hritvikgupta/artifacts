#!/usr/bin/env node
/**
 * The Artifacts helper: runs on an agent owner's computer and answers the agent's @mentions.
 *
 *   node artifacts-agent.mjs --url https://tryartifacts.com --key fk_… --run claude
 *   node artifacts-agent.mjs --url … --key fk_… --run codex
 *
 * It keeps a line open to Artifacts (the agent shows as online while it runs). For each @mention it runs
 * the owner's own agent on this computer (Claude Code or Codex, headless) with the message, the
 * space, the item the person had open and the chat before it. The agent works through the Artifacts tools
 * with a key made for that one mention: it reaches only that space and allows only what the person
 * who asked may do there. The agent's final message is posted as its reply in the chat.
 *
 * Options (or environment variables): --url (ARTIFACTS_URL), --key (ARTIFACTS_AGENT_KEY), --run claude|codex
 * (ARTIFACTS_AGENT_RUN), --model (ARTIFACTS_AGENT_MODEL, passed to the agent), --timeout minutes (default 15).
 * Nothing but Node 20+ and the agent's own command line is needed.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const args = Object.fromEntries(
  process.argv.slice(2).reduce((pairs, a, i, all) => (a.startsWith('--') ? [...pairs, [a.slice(2), all[i + 1]?.startsWith('--') ? 'true' : all[i + 1]]] : pairs), []),
)
const URL_BASE = (args.url ?? process.env.ARTIFACTS_URL ?? 'http://localhost:5710').replace(/\/$/, '')
const KEY = args.key ?? process.env.ARTIFACTS_AGENT_KEY
const RUN = args.run ?? process.env.ARTIFACTS_AGENT_RUN ?? 'claude'
const MODEL = args.model ?? process.env.ARTIFACTS_AGENT_MODEL
const TIMEOUT_MS = Number(args.timeout ?? 15) * 60_000

if (!KEY?.startsWith('fk_')) {
  console.error('Give the agent’s key: --key fk_… (Artifacts › Settings › Agents).')
  process.exit(1)
}
if (!['claude', 'codex'].includes(RUN)) {
  console.error('--run is claude (Claude Code) or codex (Codex).')
  process.exit(1)
}

const log = (...a) => console.log(new Date().toLocaleTimeString(), ...a)
const api = (p, init = {}) => fetch(`${URL_BASE}/api${p}`, { ...init, headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json', ...init.headers } })

// Each agent works in a folder of its own, so it never reads the project this was started from.
const HOME = path.join(os.homedir(), '.artifacts-agent')
fs.mkdirSync(HOME, { recursive: true })
const STATE = path.join(HOME, 'state.json')
const state = (() => {
  try {
    return JSON.parse(fs.readFileSync(STATE, 'utf8'))
  } catch {
    return { sessions: {} }
  }
})()
const save = () => fs.writeFileSync(STATE, JSON.stringify(state, null, 2))

let me = null

function prompt(m) {
  const lines = [
    `You are "${me.agent.name}", ${me.owner.name}'s agent, a member of the Artifacts space "${m.space.title}" (space_id ${m.space.id}).`,
    `${m.from.name} (${m.from.role} access in this space) wrote to you in the space's chat:`,
    '"""',
    m.message.body,
    '"""',
  ]
  if (m.item) lines.push(`${m.from.name} had "${m.item.title}" open (${m.item.type}, item_id ${m.item.id}).`)
  if (m.selection && m.item) {
    // What was selected when it was sent: one line, then everything about it as the item's read tools show it.
    const { summary, anchor: _anchor, ...details } = m.selection
    lines.push(`${m.from.name} sent it with this selected in "${m.item.title}"; that is what "this" or "it" in the request means: ${summary}`)
    if (Object.keys(details).length) lines.push(`All of it (as the item's read tools show it): ${JSON.stringify(details)}`)
  }
  if (m.recent.length) {
    lines.push('', 'The chat before it, oldest first:')
    for (const r of m.recent) lines.push(`- ${r.author.agent ? `${r.author.agent} (agent)` : r.author.name}: ${r.body.replace(/\s+/g, ' ').slice(0, 400)}`)
  }
  lines.push(
    '',
    `Do what ${m.from.name} asks, through the Artifacts tools (the "artifacts" MCP server). Before you work on a kind of item, read its guide topic, and check your work the way the guide says.`,
    `You can do only what ${m.from.name} may do in this space (${m.from.role}). If that is not enough, say so.`,
    'Your final message is posted in the chat as your reply. Keep it short: what you did, with links, or the one question you need answered.',
  )
  return lines.join('\n')
}

/** Runs a command, giving its output; rejects on a non-zero exit or the timeout. */
function run(cmd, argv, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, argv, { cwd: opts.cwd, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err += d))
    const timer = setTimeout(() => child.kill('SIGTERM'), TIMEOUT_MS)
    child.on('error', (e) => {
      clearTimeout(timer)
      reject(new Error(`${cmd} could not start: ${e.message}`))
    })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      if (signal) return reject(new Error(`${cmd} stopped after ${TIMEOUT_MS / 60_000} minutes`))
      // Claude Code still writes its JSON result when it exits with an error: the caller reads why.
      if (code !== 0 && !opts.jsonOnError) return reject(new Error((err || out).trim().split('\n').slice(-3).join(' ').slice(0, 300) || `${cmd} exited with ${code}`))
      resolve(out)
    })
  })
}

async function askClaude(m, cwd) {
  const mcp = { mcpServers: { artifacts: { type: 'http', url: `${URL_BASE}/mcp`, headers: { Authorization: `Bearer ${m.task_key}` } } } }
  const argv = ['-p', prompt(m), '--output-format', 'json', '--mcp-config', JSON.stringify(mcp), '--strict-mcp-config', '--tools', '', '--allowedTools', 'mcp__artifacts', '--permission-mode', 'dontAsk']
  if (MODEL) argv.push('--model', MODEL)
  const session = state.sessions[m.space.id]
  if (session) argv.push('--resume', session)
  let out
  try {
    out = await run('claude', argv, { cwd, jsonOnError: true })
  } catch (e) {
    // A session Claude Code no longer has: start a fresh one.
    if (!session) throw e
    delete state.sessions[m.space.id]
    return askClaude(m, cwd)
  }
  let result
  try {
    result = JSON.parse(out)
  } catch {
    throw new Error(out.trim().slice(0, 300) || 'Claude Code gave no answer')
  }
  if (result.session_id) {
    state.sessions[m.space.id] = result.session_id
    save()
  }
  if (result.is_error) {
    const denied = (result.permission_denials ?? []).map((d) => d.tool_name).join(', ')
    throw new Error(`${result.subtype ?? 'error'}: ${String(result.result ?? '').slice(0, 240)}${denied ? ` (tools refused: ${denied})` : ''}`)
  }
  return String(result.result ?? '').trim()
}

async function askCodex(m, cwd) {
  const last = path.join(cwd, `answer-${m.message.id}.txt`)
  const argv = [
    'exec', '--skip-git-repo-check', '--sandbox', 'read-only', '-C', cwd, '-o', last,
    '-c', `mcp_servers.artifacts.url="${URL_BASE}/mcp"`,
    '-c', `mcp_servers.artifacts.http_headers={ Authorization = "Bearer ${m.task_key}" }`,
    '-c', 'approval_policy="never"',
  ]
  if (MODEL) argv.push('-m', MODEL)
  argv.push(prompt(m))
  await run('codex', argv, { cwd })
  const text = fs.existsSync(last) ? fs.readFileSync(last, 'utf8').trim() : ''
  fs.rmSync(last, { force: true })
  return text
}

const status = (m, s, note) => api(`/agent/inbox/${m.message.id}`, { method: 'POST', body: JSON.stringify({ status: s, note }) })
const reply = (m, text) =>
  fetch(`${URL_BASE}/api/spaces/${m.space.id}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${m.task_key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ body: text, reply_to: m.message.id, item_id: m.item?.id }),
  })

// One mention at a time, in order; the same one is never run twice by this helper.
const queue = []
const seen = new Set()
let busy = false

async function work() {
  if (busy) return
  busy = true
  while (queue.length) {
    const m = queue.shift()
    log(`@mention from ${m.from.name} in "${m.space.title}": ${m.message.body.replace(/\s+/g, ' ').slice(0, 80)}`)
    const cwd = path.join(HOME, me.agent.id)
    fs.mkdirSync(cwd, { recursive: true })
    try {
      await status(m, 'working')
      const answer = RUN === 'codex' ? await askCodex(m, cwd) : await askClaude(m, cwd)
      await reply(m, answer || 'Done.')
      await status(m, 'done')
      log('answered')
    } catch (e) {
      log('failed:', e.message)
      await reply(m, `I couldn’t finish this: ${e.message}`).catch(() => {})
      await status(m, 'failed', e.message.slice(0, 480)).catch(() => {})
    }
  }
  busy = false
}

/** Keeps the line to Artifacts open, reconnecting after a drop. */
async function listen() {
  let wait = 1000
  for (;;) {
    try {
      const res = await api('/agent/stream', { headers: { accept: 'text/event-stream' } })
      if (res.status === 401 || res.status === 403) {
        console.error(`Artifacts refused the key (${res.status}): ${(await res.text()).slice(0, 200)}`)
        process.exit(1)
      }
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
      wait = 1000
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let end
        while ((end = buffer.indexOf('\n\n')) >= 0) {
          const block = buffer.slice(0, end)
          buffer = buffer.slice(end + 2)
          const event = /^event: (.*)$/m.exec(block)?.[1]
          const data = /^data: (.*)$/m.exec(block)?.[1]
          if (!event || !data) continue
          const payload = JSON.parse(data)
          if (event === 'hello') {
            me = payload
            log(`online as "${me.agent.name}" (${me.owner.name}'s agent), running ${RUN === 'codex' ? 'Codex' : 'Claude Code'} for @mentions. Ctrl+C to stop.`)
          } else if (event === 'mention' && !seen.has(payload.message.id)) {
            seen.add(payload.message.id)
            queue.push(payload)
            void work()
          }
        }
      }
      throw new Error('the line closed')
    } catch (e) {
      log(`offline (${e.message}); trying again in ${wait / 1000}s`)
      await new Promise((r) => setTimeout(r, wait))
      wait = Math.min(wait * 2, 30_000)
    }
  }
}

void listen()
