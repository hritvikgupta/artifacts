/** What every page inside the app shell can ask of it, and what a space page tells it. */
import { createContext, useContext } from 'react'
import type { Presence } from '@/hooks/useSpaceChannel'
import type { Thread } from '@/lib/api'

export type ShellApi = {
  /** Opens the New space dialog. */
  newSpace: () => void
  /** Opens search. */
  search: () => void
}

export const ShellContext = createContext<ShellApi>({ newSpace: () => {}, search: () => {} })
export const useShell = () => useContext(ShellContext)

/** The space on screen: who is in it and its comments, for the sidebar's tree. */
export type OpenSpace = { id: string; itemId: string | null; people: Presence[]; threads: Thread[] }

/** Whether a key press happened while someone types: in a field, an editor or the spreadsheet. */
export function typingIn(target: EventTarget | null) {
  const el = target as HTMLElement | null
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'CANVAS'].includes(el.tagName))
}
