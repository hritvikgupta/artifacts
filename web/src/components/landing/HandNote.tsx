/**
 * A handwritten note on the landing page, with a curved arrow up to the control it is about (as seline.com
 * annotates its tabs): words in Caveat, the arrow drawn in the same grey. Decoration only: screen readers skip it.
 */
import type { ReactNode } from 'react'
import '@fontsource/caveat/500.css'
import { cn } from '@/lib/utils'

export function HandNote({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p aria-hidden className={cn('pointer-events-none flex items-end gap-1.5 font-hand text-[21px] leading-none text-[#8b8580] select-none sm:text-[23px]', className)}>
      {/* The arrow: from the words' left, a curve up to a head pointing at the control above. */}
      <svg viewBox="0 0 44 40" className="mb-0.5 h-9 w-10 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M40 31c-11 5.5-24 4-28-6.5C9.6 18 10.3 11 12 5" />
        <path d="M6.5 10.5 12 4.5l5 6.5" />
      </svg>
      <span className="pb-0.5">{children}</span>
    </p>
  )
}
