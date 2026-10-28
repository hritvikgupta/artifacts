/**
 * Where agents are, for the bubbles at the top of a space: connected through the Folio helper
 * (online, ready for @mentions), working on a mention in a space, or recently calling tools in a
 * space (an agent in a session of its own). Kept in memory; every change is announced on the
 * spaces concerned, so open pages update at once.
 */
import { db } from './db.ts'
import { emitSpace } from './events.ts'

export type AgentStatus = 'working' | 'online' | 'active' | 'offline'

/** How long a tool call keeps an agent shown as here. */
const ACTIVE_MS = 90_000

type State = { helpers: number; working: Set<string>; active: Map<string, number> }
const agents = new Map<string, State>()

const state = (agentId: string) => {
  let s = agents.get(agentId)
  if (!s) agents.set(agentId, (s = { helpers: 0, working: new Set(), active: new Map() }))
  return s
}

const spacesOf = (agentId: string) =>
  (db.prepare('SELECT space_id FROM agent_members WHERE agent_id = ?').all(agentId) as Array<{ space_id: string }>).map((r) => r.space_id)

const announce = (spaceIds: string[]) => {
  for (const id of spaceIds) emitSpace(id, { type: 'agents' })
}

export function helperConnected(agentId: string) {
  if (++state(agentId).helpers === 1) announce(spacesOf(agentId))
}

export function helperDisconnected(agentId: string) {
  const s = state(agentId)
  s.helpers = Math.max(0, s.helpers - 1)
  if (s.helpers === 0) {
    const was = [...s.working]
    s.working.clear()
    announce([...new Set([...spacesOf(agentId), ...was])])
  }
}

/** An agent used a tool in this space. */
export function touched(agentId: string, spaceId: string) {
  const s = state(agentId)
  const fresh = !s.active.has(spaceId)
  s.active.set(spaceId, Date.now())
  if (fresh && s.helpers === 0 && !s.working.has(spaceId)) announce([spaceId])
}

/** The helper started or finished work on a mention in this space. */
export function setWorking(agentId: string, spaceId: string, on: boolean) {
  const s = state(agentId)
  if (on === s.working.has(spaceId)) return
  if (on) s.working.add(spaceId)
  else s.working.delete(spaceId)
  announce([spaceId])
}

export function isOnline(agentId: string) {
  return (agents.get(agentId)?.helpers ?? 0) > 0
}

export function statusIn(agentId: string, spaceId: string): AgentStatus {
  const s = agents.get(agentId)
  if (!s) return 'offline'
  if (s.working.has(spaceId)) return 'working'
  if (s.helpers > 0) return 'online'
  const at = s.active.get(spaceId)
  return at && Date.now() - at < ACTIVE_MS ? 'active' : 'offline'
}

// Recently active agents fade out after a quiet spell.
setInterval(() => {
  const cutoff = Date.now() - ACTIVE_MS
  for (const s of agents.values()) {
    for (const [spaceId, at] of s.active) {
      if (at >= cutoff) continue
      s.active.delete(spaceId)
      if (s.helpers === 0 && !s.working.has(spaceId)) announce([spaceId])
    }
  }
}, 15_000).unref()
