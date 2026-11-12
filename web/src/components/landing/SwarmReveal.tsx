/**
 * The landing page's pictures, built by the swarm the way an agent's work is built in the app: a crew
 * of cursor agents frames each part of the picture in turn, sweeps it and lets it in.
 */
import { type RefObject, useLayoutEffect, useRef } from 'react'
import { buildWithSwarm, hideUntilBuilt, type SwarmPart } from '@/lib/agentSwarm'

/** A part of a screenshot, as fractions of its width and height, and the colour behind it there. */
export type Region = { label: string; x: number; y: number; w: number; h: number; bg: string }

type Prepared = { parts: SwarmPart[]; undo: () => void }

/**
 * While `active`, `root` is built by the swarm once a third of it is on screen. `prepare` hides what
 * will be built (before the page paints, so it never shows first) and names the parts; what it
 * changed is undone when the build ends or `active` turns off. Each time `active` turns on, it is
 * built again.
 */
export function useSwarmReveal(root: RefObject<HTMLElement | null>, active: boolean, ink: string, prepare: (root: HTMLElement) => Prepared) {
  const latest = useRef(prepare)
  latest.current = prepare
  useLayoutEffect(() => {
    const el = root.current
    if (!active || !el) return
    const { parts, undo } = latest.current(el)
    let stop: (() => void) | null = null
    let finished = false
    const finish = () => {
      if (finished) return
      finished = true
      seen.disconnect()
      undo()
    }
    const seen = new IntersectionObserver(
      (entries) => {
        if (stop || !entries.some((e) => e.intersectionRatio >= 0.33)) return
        stop = buildWithSwarm(el, parts, ink, finish, false)
      },
      { threshold: [0.33] },
    )
    seen.observe(el)
    return () => {
      seen.disconnect()
      stop?.()
      finish()
    }
  }, [root, active, ink])
}

/**
 * For a screenshot in `root`: each region is covered with its background colour, and a slice of the
 * screenshot over it is what the swarm builds.
 */
export function screenshotParts(src: string, regions: Region[]) {
  return (root: HTMLElement): Prepared => {
    const made: HTMLElement[] = []
    const layer = (r: Region, style: Partial<CSSStyleDeclaration>) => {
      const el = document.createElement('div')
      Object.assign(el.style, { position: 'absolute', left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`, pointerEvents: 'none' }, style)
      root.appendChild(el)
      made.push(el)
      return el
    }
    const parts = regions.map((r) => {
      layer(r, { background: r.bg })
      const slice = layer(r, {
        backgroundImage: `url(${src})`,
        backgroundSize: `${100 / r.w}% ${100 / r.h}%`,
        backgroundPosition: `${r.w < 1 ? (r.x / (1 - r.w)) * 100 : 0}% ${r.h < 1 ? (r.y / (1 - r.h)) * 100 : 0}%`,
      })
      hideUntilBuilt(slice)
      return { el: slice, label: r.label }
    })
    return { parts, undo: () => made.forEach((m) => m.remove()) }
  }
}
