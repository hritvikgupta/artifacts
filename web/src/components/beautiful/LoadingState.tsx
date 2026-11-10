import { useEffect, useState } from 'react'

/* ─────────────────────────────────────────────────────────
 * Beautiful UI — LOADING STATE: pixel-grid loader for long-running work ("Drive": square cells, a chevron wavefront driving
 * right), paired with a shimmering label and a live elapsed timer in mono tabular figures.
 * Here the timer counts from when the work really started (since), not from when the loader appeared.
 * ───────────────────────────────────────────────────────── */

const chevron = Array.from({ length: 9 }, (_, i) => {
  const r = Math.floor(i / 3), c = i % 3
  return (c + Math.abs(r - 1)) * 90
})

function LoaderGrid({ delays, dur, round }: { delays: (number | null)[]; dur: number; round: boolean }) {
  return (
    <span aria-hidden className="grid shrink-0 grid-cols-[repeat(3,4px)] gap-[1.5px]">
      {delays.map((delay, index) => (
        <span
          key={index}
          className={`size-[4px] bg-ink ${round ? 'rounded-full' : 'rounded-[1px]'}`}
          style={{ opacity: delay === null ? 0.07 : 0.15, animation: delay === null ? 'none' : `pixel-on ${dur}ms ease-in-out ${delay}ms infinite` }}
        />
      ))}
    </span>
  )
}

function useElapsed(since?: string) {
  const start = useState(() => (since ? Date.parse(since) : Date.now()))[0]
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(t)
  }, [])
  const total = Math.max(0, (now - start) / 1000)
  if (total < 60) return `${total.toFixed(1)}s`
  return `${Math.floor(total / 60)}m ${(total % 60).toFixed(1)}s`
}

export const SHIMMER = {
  backgroundImage: 'linear-gradient(90deg, var(--ink-3) 35%, var(--ink) 50%, var(--ink-3) 65%)',
  backgroundSize: '200% 100%',
  animation: 'shimmer-text 1.4s linear infinite',
}

export default function LoadingState({ label, since }: { label: string; since?: string }) {
  const elapsed = useElapsed(since)
  return (
    <div role="status" className="flex w-fit items-center gap-2.5">
      <LoaderGrid delays={chevron} dur={650} round={false} />
      <span className="bg-clip-text text-[13px] font-medium text-transparent" style={SHIMMER}>
        {label}
      </span>
      <span className="font-mono text-[12px] text-ink-3 tabular-nums">{elapsed}</span>
    </div>
  )
}
