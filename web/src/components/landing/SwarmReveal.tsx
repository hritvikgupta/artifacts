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
 * While `active`, `root` is built by the swarm each time a third of it comes on screen: once it has
 * left the screen entirely, it is hidden again, so scrolling back plays the build again. `prepare`
 * hides what will be built (before the page paints, so it never shows first) and names the parts;
 * what it changed is undone when a build ends or `active` turns off. Picking a tab builds it again too.
 */
export function useSwarmReveal(root: RefObject<HTMLElement | null>, active: boolean, ink: string, prepare: (root: HTMLElement) => Prepared) {
  const latest = useRef(prepare)
  latest.current = prepare
  useLayoutEffect(() => {
    const el = root.current
    if (!active || !el) return
    // One round: hidden and waiting, then built while on screen, then shown as it is.
    let round: { parts: SwarmPart[]; undo: () => void; stop: (() => void) | null; over: boolean } | null = null
    const ready = () => {
      const { parts, undo } = latest.current(el)
      round = { parts, undo, stop: null, over: false }
    }
    const end = (r: NonNullable<typeof round>) => {
      if (r.over) return
      r.over = true
      r.undo()
    }
    ready()
    const seen = new IntersectionObserver(
      (entries) => {
        const e = entries[entries.length - 1]
        if (!e) return
        if (!e.isIntersecting) {
          // Gone from the screen after it was built (or while it was being built): hide it again for next time.
          if (round && (round.stop || round.over)) {
            const r = round
            r.stop?.()
            end(r)
            ready()
          }
          return
        }
        if (round && !round.stop && !round.over && e.intersectionRatio >= 0.33) {
          const r = round
          r.stop = buildWithSwarm(el, r.parts, ink, () => end(r), false)
        }
      },
      { threshold: [0, 0.33] },
    )
    seen.observe(el)
    return () => {
      seen.disconnect()
      if (round) {
        round.stop?.()
        end(round)
      }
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
