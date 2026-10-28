import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

/** A keyboard shortcut, set as a small key. */
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd className={cn('pointer-events-none inline-flex h-5 items-center rounded border bg-background px-1.5 font-sans text-[10px] font-medium text-muted-foreground select-none', className)}>
      {children}
    </kbd>
  )
}
