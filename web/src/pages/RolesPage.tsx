/** Every role, by area of work, with a search over them; each opens the role's own page. */
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { ArrowRight } from 'lucide-react'
import { RoleChip, RoleSearch } from '@/components/landing/RolesPicker'
import { display, Serif, SiteFooter, SiteHeader } from '@/components/landing/SiteChrome'
import { CATEGORIES, ROLES, searchRoles } from '@/lib/roles'
import { industryOf } from '@/lib/roles/industries'
import { cn } from '@/lib/utils'

/** The page's title; the build puts it in the static page too (web/scripts/prerender.mjs). */
const rolesTitle = () => `${ROLES.length} Roles and What AI Agents Make for Them | Artifacts`

export function RolesPage() {
  const [query, setQuery] = useState('')
  const found = searchRoles(query)
  const searching = query.trim().length > 0

  const { hash } = useLocation()

  useEffect(() => {
    document.title = rolesTitle()
  }, [])
  // An area's link from a role's page (/roles#finance) opens at that area; otherwise at the top.
  useEffect(() => {
    const area = hash ? document.getElementById(decodeURIComponent(hash.slice(1))) : null
    if (area) area.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [hash])

  return (
    <div className="min-h-svh bg-background text-foreground">
      <SiteHeader />
      <main className={cn('mx-auto max-w-7xl px-4 pb-20 sm:px-6', display)}>
        <section className="mx-auto max-w-3xl pt-16 pb-8 text-center lg:pt-20">
          <h1 className="text-balance text-4xl font-medium tracking-tight sm:text-5xl">
            {ROLES.length} roles,{' '}
            <Serif>
              <em className="pr-[0.04em] italic">covered</em>
            </Serif>
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-pretty text-muted-foreground">
            {CATEGORIES.length} areas of work, from accounting to the public sector. Each role’s page shows what to ask your agent for, what it makes, and the role’s tasks it’s for.
          </p>
        </section>
        <div className="mx-auto max-w-3xl">
          <RoleSearch value={query} onChange={setQuery} />
        </div>

        {searching ? (
          <section aria-label="Matching roles" className="mx-auto mt-10 max-w-5xl">
            <div className="flex flex-wrap gap-2.5">
              {found.map((role) => (
                <RoleChip key={role.slug} slug={role.slug} name={role.name} />
              ))}
            </div>
            {!found.length && <p className="text-[15px] text-zinc-600">No role matches “{query.trim()}”.</p>}
          </section>
        ) : (
          <div className="mx-auto mt-6 max-w-5xl divide-y">
            {CATEGORIES.map((c) => (
              <section key={c.id} id={c.id} aria-labelledby={`area-${c.id}`} className="scroll-mt-20 py-10">
                <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                  <h2 id={`area-${c.id}`} className="flex items-baseline gap-2.5 text-[1.35rem] tracking-[-0.02em]">
                    {c.name}
                    <span className="font-mono text-xs text-zinc-400">{c.roles.length}</span>
                  </h2>
                  <Link to={`/industries/${industryOf(c.id).slug}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-600 hover:text-foreground hover:underline">
                    {industryOf(c.id).heading} <ArrowRight className="size-3.5" />
                  </Link>
                </div>
                <div className="mt-5 flex flex-wrap gap-2.5">
                  {c.roles.map((role) => (
                    <RoleChip key={role.slug} slug={role.slug} name={role.name} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
        <p className="mx-auto mt-6 max-w-5xl border-t pt-6 text-xs leading-relaxed text-muted-foreground">
          Each role is an occupation in the{' '}
          <a href="https://www.onetcenter.org/database.html" className="underline underline-offset-2 hover:text-foreground">
            O*NET 31.0 Database
          </a>{' '}
          by the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA), used under the{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/" className="underline underline-offset-2 hover:text-foreground">
            CC BY 4.0
          </a>{' '}
          license; the titles search covers come from it too. O*NET® is a trademark of USDOL/ETA.
        </p>
      </main>
      <SiteFooter />
    </div>
  )
}
