/**
 * The roles, to find yours: a search box over every role (and the titles O*NET says its people go by),
 * the areas of work down the side with their counts, and the open area's roles as links to their pages.
 */
import { useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, ChevronRight, Search } from 'lucide-react'
import { display } from '@/components/landing/SiteChrome'
import { CATEGORIES, ROLES, searchRoles } from '@/lib/roles'
import { cn } from '@/lib/utils'

/** One role as a link to its page. */
export function RoleChip({ slug, name, className }: { slug: string; name: string; className?: string }) {
  return (
    <Link
      to={`/roles/${slug}`}
      className={cn(
        'inline-flex items-center gap-2 rounded-xl border border-zinc-300/80 bg-background py-2 pr-3 pl-4 text-[15px] shadow-[0_1px_0_rgb(0_0_0/0.04)] transition-colors hover:border-zinc-500 hover:bg-zinc-50',
        className,
      )}
    >
      {name}
      <ChevronRight className="size-3.5 text-zinc-500" />
    </Link>
  )
}

/** The search box both the landing page and /roles use. */
export function RoleSearch({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex h-12 items-center gap-3 rounded-full border border-zinc-300 bg-background px-5 shadow-[0_1px_0_rgb(0_0_0/0.03)] focus-within:border-zinc-500">
      <Search className="size-4 shrink-0 text-zinc-500" />
      <span className="sr-only">Search roles</span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search your job title (e.g., controller)"
        className="min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-zinc-500"
      />
    </label>
  )
}

export function RolesPicker() {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(CATEGORIES[0].id)
  const found = searchRoles(query)
  const searching = query.trim().length > 0
  const area = CATEGORIES.find((c) => c.id === open) ?? CATEGORIES[0]

  return (
    <div className={display}>
      <RoleSearch value={query} onChange={setQuery} />
      <div className="mt-8 grid gap-6 lg:mt-10 lg:grid-cols-[minmax(0,330px)_minmax(0,1fr)] lg:gap-10">
        {/* The areas: a column on a wide screen, a row to scroll on a phone. */}
        <div role="tablist" aria-label="Areas of work" className="-mx-4 flex gap-1 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0">
          {CATEGORIES.map((c) => {
            const active = !searching && c.id === area.id
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setQuery('')
                  setOpen(c.id)
                }}
                className={cn(
                  'flex shrink-0 items-baseline gap-2 rounded-full px-3.5 py-2 text-left text-[15px] whitespace-nowrap transition-colors lg:rounded-none lg:px-0 lg:py-2.5 lg:whitespace-normal',
                  active ? 'bg-foreground text-background lg:bg-transparent lg:text-foreground' : 'text-zinc-600 hover:text-foreground',
                )}
              >
                <span aria-hidden className={cn('hidden size-1.5 shrink-0 -translate-y-[3px] rounded-full bg-foreground lg:block', !active && 'invisible')} />
                <span>{c.name}</span>
                <span className={cn('font-mono text-xs', active ? 'text-background/70 lg:text-zinc-500' : 'text-zinc-400')}>{c.roles.length}</span>
              </button>
            )
          })}
        </div>
        <div role="tabpanel" aria-label={searching ? 'Matching roles' : area.name} className="min-w-0">
          <div className="flex flex-wrap gap-2.5">
            {(searching ? found : area.roles).map((role) => (
              <RoleChip key={role.slug} slug={role.slug} name={role.name} />
            ))}
          </div>
          {searching && !found.length && <p className="text-[15px] text-zinc-600">No role matches “{query.trim()}”. See every role below.</p>}
          <Link to="/roles" className="mt-6 inline-flex items-center gap-1.5 text-[15px] font-medium hover:underline">
            See all {ROLES.length} roles <ArrowRight className="size-4" />
          </Link>
        </div>
      </div>
    </div>
  )
}
