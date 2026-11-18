import { createContext, type ReactNode, useContext, useEffect } from 'react'
import { createPortal } from 'react-dom'

/**
 * The open item's row at the top of its pane (the space page gives it): which item is open (`itemId`), where its own
 * controls go (`slot`), and what it says about itself (`setAbout`: its description, which the row keeps in its ⋯ menu,
 * not in the row). Only the open item uses it: an item shown inside another (a database or a board in a wiki page)
 * keeps its own controls where they are.
 */
export type ItemRow = { itemId: string; slot: HTMLElement | null; setAbout: (about: string | null) => void }
const ItemRowContext = createContext<ItemRow | null>(null)
export const ItemRowProvider = ItemRowContext.Provider

/** The row, when `itemId` is the open item and the row is there. */
function useRowOf(itemId: string): ItemRow | null {
  const row = useContext(ItemRowContext)
  return row && row.itemId === itemId && row.slot ? row : null
}

/** Whether this item is the one open under the space page's row (its controls and description go there). */
export function useInItemRow(itemId: string): boolean {
  return !!useRowOf(itemId)
}

/** The open item's description, for the row's ⋯ menu (an item drawn on its own, or inside another, shows it as before). */
export function useItemAbout(itemId: string, about: string | null | undefined) {
  const row = useRowOf(itemId)
  const text = about?.trim() || null
  useEffect(() => {
    if (!row) return
    row.setAbout(text)
    return () => row.setAbout(null)
  }, [row, text])
}

/**
 * An item's own controls (its views, add, filter…): for the open item, in the one row at the top of the space page,
 * beside its name, as an artifact's are in Claude. Anywhere else (an item drawn on its own for an agent's picture, or
 * shown inside another item), its own row, `className`, as before.
 */
export function ItemBar({ itemId, className, children }: { itemId: string; className: string; children: ReactNode }) {
  const row = useRowOf(itemId)
  if (row?.slot) return createPortal(children, row.slot)
  return <div className={className}>{children}</div>
}
