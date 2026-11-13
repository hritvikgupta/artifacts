/**
 * An agent's change shown being built: a crew of cursor agents drags out a frame round each thing
 * the agent added or changed, sweeps it and types its text in, then leaves. The effect is
 * agent-swarm-effect by Zade (MIT, https://github.com/zadescoxp/agent-swarm-effect), the same one
 * the document, sheet and slides editors draw in their own canvases.
 *
 * Each kind of item has its colour, so people can tell at a glance where an agent is working.
 */
import { type RefObject, useEffect, useRef } from 'react'
import { createSwarm, type SwarmController } from 'agent-swarm-effect/vanilla'

export const SWARM_INK = {
  whiteboard: '#7048e8',
  wiki: '#c2255c',
  database: '#0c8599',
  kanban: '#e67700',
  page: '#1971c2',
  report: '#1c7ed6',
} as const

let runs = 0

/** An agent wrote these records of a database (by id): the pages showing them build them. */
export type AgentWrote = { itemId: string; records: string[] }
const AGENT_WROTE = 'artifacts:agent-wrote'

export function announceAgentWrote(wrote: AgentWrote) {
  window.dispatchEvent(new CustomEvent<AgentWrote>(AGENT_WROTE, { detail: wrote }))
}

/**
 * Builds, with the swarm, what an agent's change to one of `itemIds` wrote, once this page shows
 * it: `find` gives the element showing a record inside `root` (none when it is not on screen),
 * `label` what its frame is called.
 */
export function useAgentWrote(itemIds: string[], root: RefObject<HTMLElement | null>, find: (root: HTMLElement, record: string) => HTMLElement | null, label: (el: HTMLElement) => string, ink: string) {
  const latest = useRef({ itemIds, find, label })
  latest.current = { itemIds, find, label }
  useEffect(() => {
    const stops: Array<() => void> = []
    const timers: number[] = []
    const build = (records: string[], tries: number) => {
      const host = root.current
      if (!host) return
      const { find, label } = latest.current
      const found = records.flatMap((r) => {
        const el = find(host, r)
        return el ? [el] : []
      })
      // The page reads the change again first: wait for what it wrote to be shown.
      if (found.length < records.length && tries < 12) {
        timers.push(window.setTimeout(() => build(records, tries + 1), 150))
        return
      }
      if (!found.length) return
      stops.push(buildWithSwarm(host, found.map((el) => ({ el, label: label(el) })), ink))
    }
    const on = (e: Event) => {
      const wrote = (e as CustomEvent<AgentWrote>).detail
      if (!latest.current.itemIds.includes(wrote.itemId)) return
      timers.push(window.setTimeout(() => build(wrote.records, 0), 300))
    }
    window.addEventListener(AGENT_WROTE, on)
    return () => {
      window.removeEventListener(AGENT_WROTE, on)
      for (const t of timers) clearTimeout(t)
      for (const stop of stops) stop()
    }
  }, [root, ink])
}

/** The part of `el` that can be seen: its box, cut by every scrolling or clipping box round it and by the window. */
function seenBox(el: HTMLElement) {
  const r = el.getBoundingClientRect()
  const box = { left: Math.max(0, r.left), top: Math.max(0, r.top), right: Math.min(window.innerWidth, r.right), bottom: Math.min(window.innerHeight, r.bottom) }
  for (let p = el.parentElement; p; p = p.parentElement) {
    const look = getComputedStyle(p)
    if (look.overflowX === 'visible' && look.overflowY === 'visible') continue
    const c = p.getBoundingClientRect()
    box.left = Math.max(box.left, c.left)
    box.top = Math.max(box.top, c.top)
    box.right = Math.min(box.right, c.right)
    box.bottom = Math.min(box.bottom, c.bottom)
  }
  return box
}

type Box = ReturnType<typeof seenBox>
const within = (r: DOMRect, box: Box) => r.top >= box.top && r.bottom <= box.bottom && r.right > box.left && r.left < box.right

/**
 * The swarm draws on one canvas over the whole window. It is cut to the item being built, so its
 * cursors come and go at the item's edge and never cross the sidebar, the header or the chat.
 */
const building: HTMLElement[] = []
let cutting = 0
function cut() {
  const canvas = document.querySelector<HTMLElement>('.agent-swarm-canvas')
  const root = building[building.length - 1]
  if (!root) {
    cutting = 0
    if (canvas) canvas.style.clipPath = ''
    return
  }
  if (canvas) {
    const box = seenBox(root)
    canvas.style.clipPath = `inset(${box.top}px ${Math.max(0, window.innerWidth - box.right)}px ${Math.max(0, window.innerHeight - box.bottom)}px ${box.left}px)`
  }
  cutting = requestAnimationFrame(cut)
}

const WAIT_STYLE = 'artifacts-swarm-wait'
function waitStyle() {
  if (document.getElementById(WAIT_STYLE)) return
  const style = document.createElement('style')
  style.id = WAIT_STYLE
  style.textContent = '[data-swarm-wait]{opacity:0}'
  document.head.appendChild(style)
}

/** Hides an element the swarm will build until its turn comes ([`buildWithSwarm`] shows it). */
export function hideUntilBuilt(el: HTMLElement) {
  waitStyle()
  el.dataset.swarmWait = ''
}

/** One thing the swarm builds: `built` runs once its frame is drawn and its text typed to the end. */
export type SwarmPart = { el: HTMLElement; label: string; built?: () => void }

/**
 * Builds `parts` (elements inside `root`, in the order given) with the swarm, each framed and
 * labelled with its `label`. A part is started when the frame of the one before it is drawn, as
 * the swarm itself paces a crew. The page follows the agent: a part out of sight waits for the
 * ones on screen to be finished, then the page moves to it and building goes on from there, so
 * nothing is built out of sight (`follow: false` when the caller has already brought every part
 * into view). The marks it adds are removed once the last part is built, or when the returned
 * function is called (the page went away); then `done` runs.
 */
export function buildWithSwarm(root: HTMLElement, parts: SwarmPart[], ink: string, done?: () => void, follow = true): () => void {
  const shown = parts.filter((p) => p.el.isConnected && root.contains(p.el))
  if (!shown.length) {
    done?.()
    return () => {}
  }
  waitStyle()
  for (const { el } of shown) el.dataset.swarmWait = ''
  const swarms = new Set<SwarmController>()
  const watches = new Set<MutationObserver>()
  const timers: number[] = []
  let frame = 0
  let at = 0
  let live = 0
  let over = false
  building.push(root)
  const end = () => {
    if (over) return
    over = true
    cancelAnimationFrame(frame)
    for (const t of timers) clearTimeout(t)
    for (const watch of watches) watch.disconnect()
    for (const { el } of shown) {
      delete el.dataset.swarmWait
      delete el.dataset.swarmRun
      delete el.dataset.swarmLabel
    }
    for (const swarm of swarms) swarm.destroy()
    swarms.clear()
    building.splice(building.lastIndexOf(root), 1)
    done?.()
  }
  const start = ({ el, label, built }: SwarmPart) => {
    if (over) return
    const run = String(++runs)
    el.dataset.swarmRun = run
    el.dataset.swarmLabel = label
    live++
    // Its frame is drawn: the next part is started while this one is typed.
    let handed = false
    const hand = () => {
      handed = true
      watch.disconnect()
      watches.delete(watch)
      next()
    }
    const watch = new MutationObserver(() => {
      if (!handed && el.dataset.swarmState && el.dataset.swarmState !== 'pending') hand()
    })
    watch.observe(el, { attributes: true, attributeFilter: ['data-swarm-state'] })
    watches.add(watch)
    const swarm = createSwarm(root, {
      selector: `[data-swarm-run="${run}"]`,
      trigger: 'mount',
      speed: 1.4,
      theme: { ink, paper: '#ffffff', accent: ink },
      onComplete: () => {
        if (over) return
        live--
        built?.()
        // Its cursors leave before it is let go.
        timers.push(
          window.setTimeout(() => {
            if (over) return
            swarm.destroy()
            swarms.delete(swarm)
            if (at >= shown.length && !swarms.size) end()
          }, 400),
        )
        if (!handed) hand()
        else if (!live) next()
      },
    })
    swarms.add(swarm)
    delete el.dataset.swarmWait
    if (!cutting) cut()
  }
  const next = () => {
    if (over || at >= shown.length) return
    const part = shown[at]
    if (!part.el.isConnected) {
      at++
      part.built?.()
      return next()
    }
    if (!follow || within(part.el.getBoundingClientRect(), seenBox(root))) {
      at++
      return start(part)
    }
    // Out of sight: the parts on screen are finished first, then the page goes to it.
    if (live) return
    at++
    const margin = part.el.style.scrollMargin
    part.el.style.scrollMargin = '56px'
    part.el.scrollIntoView({ block: 'start', inline: 'nearest' })
    part.el.style.scrollMargin = margin
    frame = requestAnimationFrame(() => start(part))
  }
  next()
  return end
}
