/**
 * The / menu of a wiki page: one tight line per block in the app's own look. BlockNote's own menu
 * gives each block two lines and a shortcut. What a block is stays as the line's tooltip.
 */
import { Fragment, useEffect, useRef } from 'react'
import type { DefaultReactSuggestionItem, SuggestionMenuProps } from '@blocknote/react'

export function SlashMenu({ items, selectedIndex, onItemClick }: SuggestionMenuProps<DefaultReactSuggestionItem>) {
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [selectedIndex])

  return (
    // The outer box takes the height BlockNote leaves on screen; the list stays short of it.
    <div className="flex max-h-[inherit] w-60 overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10">
      <div ref={list} id="bn-suggestion-menu" role="listbox" data-wiki-slash className="bn-suggestion-menu max-h-80 min-h-0 w-full overflow-x-hidden overflow-y-auto p-1">
        {items.map((item, i) => (
          <Fragment key={`${item.group}-${item.title}`}>
            {item.group !== items[i - 1]?.group && <div className="px-2 pt-2 pb-1 text-[11px] font-medium text-muted-foreground first:pt-1">{item.group}</div>}
            <div
              id={`bn-suggestion-menu-item-${i}`}
              role="option"
              aria-selected={i === selectedIndex}
              title={item.subtext}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onItemClick?.(item)}
              className="flex h-7.5 cursor-pointer items-center gap-2 rounded-md px-2 text-[13px] hover:bg-accent aria-selected:bg-accent aria-selected:text-accent-foreground"
            >
              <span className="flex size-4 shrink-0 items-center justify-center text-[13px] text-muted-foreground">{item.icon}</span>
              <span className="min-w-0 truncate">{item.title}</span>
            </div>
          </Fragment>
        ))}
        {!items.length && <p className="px-2 py-1.5 text-[13px] text-muted-foreground">No results</p>}
      </div>
    </div>
  )
}
