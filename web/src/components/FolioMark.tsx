import { cn } from '@/lib/utils'

/** The orb's dots: a 7 × 7 grid inside a circle, each bigger the nearer it is to the light at the upper left. */
const DOTS = Array.from({ length: 49 }, (_, i) => [(i % 7) - 3, Math.floor(i / 7) - 3])
  .filter(([x, y]) => x * x + y * y <= 10)
  .map(([x, y]) => ({ cx: 16 + x * 3.3, cy: 16 + y * 3.3, r: Math.max(0.55, 1.35 * (1 - ((x + 1.5) ** 2 + (y + 1.5) ** 2) / 30) + 0.3) }))

/**
 * Folio's symbol: an artifact as a sphere drawn in Folio's blue dots, like the landing page's dot art. The same drawing is public/favicon.svg.
 */
export function FolioMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className={cn('size-7 shrink-0', className)}>
      {DOTS.map((d) => (
        <circle key={`${d.cx}-${d.cy}`} cx={d.cx} cy={d.cy} r={d.r} fill="#3764e0" />
      ))}
    </svg>
  )
}
