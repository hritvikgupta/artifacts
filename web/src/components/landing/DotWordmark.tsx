import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'
import { BLUE } from './theme'

const WORD = 'Artifacts'

/**
 * The name in dots for the footer: the word set in Inter at the width of the box, sampled on a grid;
 * dots wholly inside the letters are solid ink, those on their edges are rings, and the dot of the i is
 * blue. Dots near the pointer turn blue too. Drawn on the page's white, over its field of blue dots.
 */
export function DotWordmark({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    let dots: Array<{ x: number; y: number; ring: boolean; accent: boolean }> = []
    let w = 0
    let h = 0
    let dpr = 1
    let pitch = 8
    const pointer = { x: -1e4, y: -1e4 }

    function build() {
      const font = (size: number) => `800 ${size}px 'Inter Variable', ui-sans-serif, system-ui, sans-serif`
      const mask = document.createElement('canvas')
      mask.width = Math.round(w)
      mask.height = Math.round(h)
      // A canvas leaving the page (as the app moves to another page) measures 0 by 0: nothing to lay out.
      if (!mask.width || !mask.height) return
      const m = mask.getContext('2d', { willReadFrequently: true })!
      m.font = font(100)
      const at100 = m.measureText(WORD)
      const size = Math.min((100 * w * 0.94) / at100.width, (100 * h * 0.92) / (at100.actualBoundingBoxAscent + at100.actualBoundingBoxDescent))
      m.font = font(size)
      const metrics = m.measureText(WORD)
      const left = (w - metrics.width) / 2
      const baseline = (h + metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2
      m.fillStyle = '#000'
      m.fillText(WORD, left, baseline)
      // Where the i's dot is: above the x-height, between the start and end of the i.
      const iFrom = left + m.measureText(WORD.slice(0, WORD.indexOf('i'))).width
      const iTo = left + m.measureText(WORD.slice(0, WORD.indexOf('i') + 1)).width
      const xHeight = m.measureText('x').actualBoundingBoxAscent
      const data = m.getImageData(0, 0, mask.width, mask.height).data
      const coverage = (x: number, y: number) => {
        let sum = 0
        let n = 0
        for (const dy of [-pitch / 4, 0, pitch / 4])
          for (const dx of [-pitch / 4, 0, pitch / 4]) {
            const px = Math.round(x + dx)
            const py = Math.round(y + dy)
            if (px < 0 || py < 0 || px >= mask.width || py >= mask.height) continue
            sum += data[(py * mask.width + px) * 4 + 3] / 255
            n++
          }
        return n ? sum / n : 0
      }
      pitch = Math.max(6, Math.round(w / 170))
      dots = []
      for (let y = pitch / 2; y < h; y += pitch)
        for (let x = pitch / 2; x < w; x += pitch) {
          const c = coverage(x, y)
          if (c < 0.2) continue
          dots.push({ x, y, ring: c < 0.75, accent: x > iFrom && x < iTo && y < baseline - xHeight - pitch * 0.5 })
        }
    }

    function draw() {
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx!.clearRect(0, 0, w, h)
      const solid = { ink: new Path2D(), blue: new Path2D() }
      const ring = { ink: new Path2D(), blue: new Path2D() }
      for (const d of dots) {
        const near = Math.hypot(d.x - pointer.x, d.y - pointer.y) < 110
        const tone = d.accent || near ? 'blue' : 'ink'
        const r = pitch * (d.ring ? 0.3 : 0.36)
        const path = d.ring ? ring[tone] : solid[tone]
        path.moveTo(d.x + r, d.y)
        path.arc(d.x, d.y, r, 0, Math.PI * 2)
      }
      ctx!.fillStyle = '#18181b'
      ctx!.fill(solid.ink)
      ctx!.fillStyle = BLUE
      ctx!.fill(solid.blue)
      ctx!.lineWidth = 1
      ctx!.strokeStyle = '#71717a'
      ctx!.stroke(ring.ink)
      ctx!.strokeStyle = BLUE
      ctx!.stroke(ring.blue)
    }

    async function resize() {
      const rect = canvas!.getBoundingClientRect()
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = rect.width
      h = rect.height
      canvas!.width = Math.round(w * dpr)
      canvas!.height = Math.round(h * dpr)
      await document.fonts.load("800 100px 'Inter Variable'").catch(() => {})
      build()
      draw()
    }
    let queued = false
    const onPointer = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      pointer.x = e.clientX - rect.left
      pointer.y = e.clientY - rect.top
      if (queued) return
      queued = true
      requestAnimationFrame(() => {
        queued = false
        draw()
      })
    }
    const ro = new ResizeObserver(() => void resize())
    ro.observe(canvas)
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) window.addEventListener('pointermove', onPointer, { passive: true })
    return () => {
      ro.disconnect()
      window.removeEventListener('pointermove', onPointer)
    }
  }, [])

  return <canvas ref={ref} role="img" aria-label="Artifacts" className={cn('block w-full', className)} />
}
