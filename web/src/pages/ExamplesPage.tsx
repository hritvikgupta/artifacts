/** Examples: a card for each real published page, by use case. A card opens the page itself. */
import { useEffect, useState } from 'react'
import { display, Serif, SiteFooter, SiteHeader } from '@/components/landing/SiteChrome'
import { ItemIcon, TYPE_LABEL } from '@/components/space/ItemIcon'
import { cn } from '@/lib/utils'
import { BESIDE_DASHBOARD, COLOR, TEAMS } from '@/pages/examples-data'

type Card = (typeof TEAMS)[number]['examples'][number] & { team: string }

/** The All view: these sit straight after the dashboard, in this order. */
function inAllOrder(cards: Card[]) {
  const moved = BESIDE_DASHBOARD.flatMap((slug) => cards.filter((c) => c.slug === slug))
  const rest = cards.filter((c) => !BESIDE_DASHBOARD.includes(c.slug))
  rest.splice(rest.findIndex((c) => c.type === 'dashboard') + 1, 0, ...moved)
  return rest
}

export function ExamplesPage() {
  const [team, setTeam] = useState('all')
  const chosen = TEAMS.filter((t) => team === 'all' || t.id === team).flatMap((t) => t.examples.map((e) => ({ ...e, team: t.name })))
  const cards = team === 'all' ? inAllOrder(chosen) : chosen

  useEffect(() => {
    // The same title the build gives the page (web/scripts/prerender.mjs).
    document.title = `Examples: ${TEAMS.flatMap((t) => t.examples).length} Real Pages Made by AI Agents | Artifacts`
  }, [])

  return (
    <div className="min-h-svh bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 pb-20 sm:px-6">
        <section className="mx-auto max-w-3xl pt-16 pb-8 text-center lg:pt-20">
          <h1 className={cn('text-balance text-4xl font-medium tracking-tight sm:text-5xl', display)}>
            Real work, <Serif><em className="pr-[0.04em] italic">published</em></Serif>
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-pretty text-muted-foreground">
            Every card opens a real page published with Artifacts. Northwind is a made-up company.
          </p>
        </section>

        <div className="mb-8 flex flex-wrap justify-center gap-1.5">
          {[{ id: 'all', name: 'All' }, ...TEAMS].map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={t.id === team}
              onClick={() => setTeam(t.id)}
              className={cn('rounded-full px-4 py-1.5 text-sm font-medium transition-colors', t.id === team ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted hover:text-foreground')}
            >
              {t.name}
            </button>
          ))}
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((c) => (
            <a key={c.slug} href={`/p/${c.slug}`} className="group flex flex-col overflow-hidden border bg-background transition-shadow hover:shadow-lg">
              <img src={`/examples/${c.slug}.jpg`} alt={`The ${c.title} page`} loading="lazy" className="aspect-[8/5] w-full border-b object-cover object-top" />
              <div className="flex gap-3 p-5">
                <span className="mt-1 shrink-0"><ItemIcon type={c.type} className={COLOR[c.type]} /></span>
                <span className="min-w-0">
                  <span className={cn('block text-xs font-semibold tracking-wide uppercase', COLOR[c.type])}>{c.team} · {TYPE_LABEL[c.type]}</span>
                  <span className="mt-1 block text-lg leading-snug font-semibold tracking-tight">{c.title}</span>
                </span>
              </div>
            </a>
          ))}
        </div>
      </main>
      <SiteFooter />
    </div>
  )
}
