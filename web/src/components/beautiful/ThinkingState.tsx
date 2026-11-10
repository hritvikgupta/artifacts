import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { SHIMMER } from './LoadingState'

/* ─────────────────────────────────────────────────────────
 * Beautiful UI — THINKING: expandable agent trace.
 *
 *   Steps      step list with spinner → muted checks
 *   Reasoning  prose reasoning that expands, then settles
 *
 * As in the library, the trace is open while the agent works, settles closed, and remains expandable. Here the rows and the
 * working state come from the chat (the library's demo runs a scripted sequence), and a step can also have failed.
 * ───────────────────────────────────────────────────────── */

export type TraceRow = { id: string; primary: string; secondary?: string; state?: 'running' | 'done' | 'error' | 'waiting' }

export default function ThinkingState({
  variant,
  working,
  rows,
  active,
  done,
  icon,
  keepOpen,
}: {
  variant: 'Steps' | 'Reasoning'
  /** the agent is on this trace now */
  working: boolean
  rows: TraceRow[]
  /** header while working, and once settled */
  active: string
  done: string
  /** override the header glyph (defaults to the sparkle) */
  icon?: ReactNode
  /** stay open after settling (a step failed) */
  keepOpen?: boolean
}) {
  const [manualExpanded, setManualExpanded] = useState<boolean | null>(null)
  const autoExpanded = working || !!keepOpen
  const expanded = (manualExpanded ?? autoExpanded) && rows.length > 0
  const traceRef = useRef<HTMLDivElement>(null)
  const [lineHeight, setLineHeight] = useState(0)
  const size = rows.map((r) => r.primary.length).join()
  useLayoutEffect(() => {
    if (traceRef.current) setLineHeight(traceRef.current.offsetHeight)
  }, [size, expanded, variant])

  return (
    <div className="flex w-full flex-col">
      {/* header — shared across variants */}
      <button
        type="button"
        aria-expanded={expanded}
        disabled={!rows.length}
        onClick={() => setManualExpanded((current) => !(current ?? autoExpanded))}
        className="-mx-1.5 flex w-fit items-center gap-2 rounded-control px-1.5 py-1 transition-colors duration-100 enabled:hover:bg-hover-2"
      >
        {icon ? (
          <span className="flex shrink-0 transition-colors duration-200" style={{ color: working ? 'var(--ink-2)' : 'var(--ink-3)' }}>
            {icon}
          </span>
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill={working ? 'var(--ink-2)' : 'var(--ink-3)'}>
            <path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z" />
          </svg>
        )}
        <span role="status" className="contents">
          {working ? (
            <span className="bg-clip-text text-[13px] font-medium whitespace-nowrap text-transparent" style={SHIMMER}>
              {active}
            </span>
          ) : (
            <span className="text-[13px] font-medium whitespace-nowrap text-ink-2" style={{ animation: 'fade-in 350ms ease-out both' }}>
              {done}
            </span>
          )}
        </span>
        {rows.length > 0 && (
          <svg
            width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
            className="transition-transform duration-300"
            style={{ transform: expanded ? 'rotate(180deg)' : 'rotate(0)' }}
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        )}
      </button>

      {/* expandable trace */}
      <div
        className="grid transition-[grid-template-rows,opacity] duration-400"
        style={{ gridTemplateRows: expanded ? '1fr' : '0fr', opacity: expanded ? 1 : 0, transitionTimingFunction: 'cubic-bezier(0.23, 1, 0.32, 1)' }}
      >
        <div className="overflow-hidden">
          <div className="relative mt-1 ml-[5px] pl-4">
            <span
              aria-hidden
              className="absolute left-[3px] w-px bg-line"
              style={{ top: -8, height: lineHeight ? lineHeight - 2 : 0, transition: 'height 500ms cubic-bezier(0.23,1,0.32,1)' }}
            />
            <div ref={traceRef} className="flex flex-col gap-1 py-1">
              {rows.map((row) => (
                <div key={row.id} className="flex min-h-7 w-full items-center gap-2 rounded-[6px] px-1.5 py-0.5 text-left" style={{ animation: 'fade-up 320ms cubic-bezier(0.23,1,0.32,1) both' }}>
                  {variant === 'Steps' &&
                    (row.state === 'running' ? (
                      <span className="size-3 shrink-0 rounded-full border-[1.5px] border-line-strong border-t-ink-2" style={{ animation: 'spin 700ms linear infinite' }} />
                    ) : row.state === 'waiting' ? (
                      <span className="size-3 shrink-0 rounded-full shadow-[inset_0_0_0_1.5px_var(--line-strong)]" />
                    ) : row.state === 'error' ? (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--red)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                        <path d="M18 6L6 18M6 6l12 12" />
                      </svg>
                    ) : (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                        <path d="M20 6L9 17l-5-5" />
                      </svg>
                    ))}
                  <span className={`min-w-0 text-[12.5px] ${variant === 'Reasoning' ? 'whitespace-pre-wrap leading-relaxed text-ink-2' : `truncate font-medium ${row.state === 'error' ? 'text-red' : 'text-ink'}`}`}>
                    {row.primary}
                  </span>
                  {row.secondary && <span className="shrink-0 text-[11.5px] text-ink-3">{row.secondary}</span>}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
