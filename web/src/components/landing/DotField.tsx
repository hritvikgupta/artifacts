import { useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'

const GRID_LEVELS = 5

/**
 * A field of blue dots on a canvas: a grid that a slow wave and the pointer brighten. Drawn at the
 * screen's pixel density; it stops while off screen, and stays still for people who ask for less motion.
 */
export function DotField({ className, pitch = 20 }: { className?: string; pitch?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let w = 0
    let h = 0
    let dpr = 1
    let frame = 0
    let last = 0
    let visible = false
    const pointer = { x: -1e4, y: -1e4 }

    function draw(now: number) {
      if (!ctx || !w || !h) return
      const t = still ? 0 : now / 1000
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      // The grid: brighter where the wave passes and around the pointer, in a few steps.
      const grid = Array.from({ length: GRID_LEVELS }, () => new Path2D())
      for (let y = pitch / 2; y < h; y += pitch) {
        for (let x = pitch / 2; x < w; x += pitch) {
          const wave = (0.5 + 0.5 * Math.sin(x * 0.011 + y * 0.007 - t * 0.8)) ** 6
          const glow = Math.max(0, 1 - Math.hypot(x - pointer.x, y - pointer.y) / 160)
          const level = Math.round(Math.min(1, wave * 0.55 + glow) * (GRID_LEVELS - 1))
          const r = 0.9 + level * 0.32
          grid[level].moveTo(x + r, y)
          grid[level].arc(x, y, r, 0, Math.PI * 2)
        }
      }
      grid.forEach((p, level) => {
        ctx.fillStyle = `rgba(55, 100, 224, ${0.16 + level * 0.16})`
        ctx.fill(p)
      })
    }

    function loop(now: number) {
      frame = 0
      if (!visible || still) return
      // About 30 frames a second is plenty for a slow wave.
      if (now - last > 32) {
        last = now
        draw(now)
      }
      frame = requestAnimationFrame(loop)
    }
    const start = () => {
      if (!frame && visible && !still) frame = requestAnimationFrame(loop)
    }

    function resize() {
      const rect = canvas!.getBoundingClientRect()
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = rect.width
      h = rect.height
      canvas!.width = Math.round(w * dpr)
      canvas!.height = Math.round(h * dpr)
      draw(performance.now())
    }

    const onPointer = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      pointer.x = e.clientX - rect.left
      pointer.y = e.clientY - rect.top
    }
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      start()
    })
    io.observe(canvas)
    if (!still) window.addEventListener('pointermove', onPointer, { passive: true })
    return () => {
      ro.disconnect()
      io.disconnect()
      window.removeEventListener('pointermove', onPointer)
      cancelAnimationFrame(frame)
    }
  }, [pitch])

  return <canvas ref={ref} aria-hidden className={cn('pointer-events-none block size-full', className)} />
}
