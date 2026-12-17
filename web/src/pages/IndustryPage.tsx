/**
 * An area of work's hub page (/industries/<slug>, @/lib/roles/industries): what AI agents make for its
 * teams, every role's page in it, requests from those pages, the kinds of artifacts they make (each
 * linking its docs page), real examples where the area has some, and the articles that fit.
 */
import { type ReactNode, useEffect } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { ArrowRight, ArrowUpRight, Copy } from 'lucide-react'
import blogTitles from 'virtual:blog-titles'
import '@fontsource-variable/rethink-sans/wght.css'
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import { RoleChip } from '@/components/landing/RolesPicker'
import { Band, copySetup, display, GITHUB_URL, pill, Serif, SiteFooter, SiteHeader } from '@/components/landing/SiteChrome'
import { ItemIcon, TYPE_LABEL } from '@/components/space/ItemIcon'
import { buttonVariants } from '@/components/ui/button'
import type { ItemType } from '@/lib/api'
import { useMe } from '@/lib/auth'
import { kindDocsPath } from '@/lib/kinds'
import { ENTITY_LINE } from '@/lib/site'
import { areaOf, INDUSTRIES } from '@/lib/roles/industries'
import { WORK } from '@/lib/roles/work'
import { STATIC_SITE } from '@/lib/static-site'
import { cn } from '@/lib/utils'
import { TEAMS } from '@/pages/examples-data'

/** The sections' headings and eyebrows, as on a role's page. */
const h2 = "font-['Rethink_Sans_Variable',ui-sans-serif,system-ui,sans-serif] text-[2rem] leading-[1.1] font-normal tracking-[-0.035em] sm:text-[2.6rem]"
function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="font-mono text-xs tracking-widest text-muted-foreground uppercase">{children}</p>
}

export function IndustryPage() {
  const { slug = '' } = useParams()
  const industry = INDUSTRIES.find((i) => i.slug === slug)
  const me = useMe()
  const start = me.data ? '/home' : '/signup'

  useEffect(() => {
    if (industry) document.title = industry.title
    window.scrollTo(0, 0)
  }, [industry])

  if (!industry) return <Navigate to="/roles" replace />
  const area = areaOf(industry)
  // Every request on the area's role pages, and the kinds they make, most made first.
  const requests = area.roles.flatMap((r) => [WORK[r.slug].sample, ...WORK[r.slug].asks].map((a) => ({ role: r, type: a.type, file: a.file })))
  const counts = new Map<ItemType, number>()
  for (const r of requests) counts.set(r.type, (counts.get(r.type) ?? 0) + 1)
  const kinds = [...counts].sort((a, b) => b[1] - a[1])
  // One request from each of the first six roles: the one each role's page opens on.
  const asks = area.roles.slice(0, 6).map((r) => ({ role: r, ...WORK[r.slug].sample }))
  const team = TEAMS.find((t) => t.id === industry.team)

  return (
    <div className="min-h-svh bg-background text-foreground">
      <SiteHeader />
      <main className={display}>
        <Band className="px-4 pt-12 pb-16 sm:px-6 lg:pt-16 lg:pb-24">
          <header data-industry={industry.slug} className="max-w-3xl">
            <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
              <Link to="/roles" className="hover:text-foreground">
                Roles
              </Link>
              <span className="px-2">/</span>
              <span>{area.name}</span>
            </nav>
            <h1 className="mt-6 font-['Instrument_Serif',ui-serif,Georgia,serif] text-[3.2rem] leading-[0.98] font-normal tracking-[-0.02em] text-balance sm:text-[4.4rem]">{industry.heading}</h1>
            <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-pretty text-zinc-600">{industry.intro}</p>
            <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-zinc-500">
              {ENTITY_LINE} Claude Code, Codex and any MCP agent make real files there, and your team edits them with it.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-2.5">
              {STATIC_SITE ? (
                <a href={GITHUB_URL} target="_blank" rel="noreferrer" className={cn(buttonVariants({ size: 'lg', className: pill }))}>
                  Star on GitHub <ArrowRight />
                </a>
              ) : (
                <Link to={start} className={cn(buttonVariants({ size: 'lg', className: pill }))}>
                  {me.data ? 'Open Artifacts' : 'Get started'} <ArrowRight />
                </Link>
              )}
              <button type="button" onClick={copySetup} className={cn(buttonVariants({ size: 'lg', variant: 'outline', className: pill }))}>
                Setup for agents <Copy />
              </button>
            </div>
          </header>
        </Band>

        <Band className="px-4 py-20 sm:px-6 lg:py-24">
          <Eyebrow>Roles</Eyebrow>
          <h2 className={cn('mt-4 max-w-3xl', h2)}>
            {area.roles.length} roles,{' '}
            <Serif>
              <em className="pr-[0.04em] italic">one page each</em>
            </Serif>
          </h2>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-zinc-600">Each role’s page shows what to ask the agent for, what it makes, and the role’s tasks it is for.</p>
          <div className="mt-10 flex flex-wrap gap-2.5">
            {area.roles.map((r) => (
              <RoleChip key={r.slug} slug={r.slug} name={r.name} />
            ))}
          </div>
        </Band>

        <Band className="px-4 py-20 sm:px-6 lg:py-24">
          <Eyebrow>Ask it for</Eyebrow>
          <h2 className={cn('mt-4 max-w-3xl', h2)}>
            What these teams ask{' '}
            <Serif>
              <em className="pr-[0.04em] italic">their agent</em>
            </Serif>{' '}
            for
          </h2>
          <ul className="mt-10 grid gap-3 md:grid-cols-2">
            {asks.map((a) => (
              <li key={a.role.slug} className="flex flex-col rounded-2xl bg-[#f6f6f3] p-6 sm:p-7">
                <p className="font-['Instrument_Serif',ui-serif,Georgia,serif] text-[1.45rem] leading-[1.28] tracking-[-0.005em] text-zinc-900">“{a.prompt}”</p>
                <p className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-6 text-[14px] text-zinc-600">
                  <ItemIcon type={a.type} className="size-4" />
                  <span>{a.file}</span>
                  <span className="text-zinc-400">·</span>
                  <Link to={`/roles/${a.role.slug}`} className="underline-offset-2 hover:text-foreground hover:underline">
                    {a.role.name}
                  </Link>
                </p>
              </li>
            ))}
          </ul>
        </Band>

        <Band className="px-4 py-20 sm:px-6 lg:py-24">
          <Eyebrow>What it makes</Eyebrow>
          <h2 className={cn('mt-4 max-w-3xl', h2)}>
            Real files,{' '}
            <Serif>
              <em className="pr-[0.04em] italic">not chat text</em>
            </Serif>
          </h2>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-zinc-600">
            The kinds of artifacts the {requests.length} requests on these roles’ pages make, most made first. Each opens its docs page: what it is, how an agent makes it and the files it downloads as.
          </p>
          <ul className="mt-10 flex flex-wrap gap-2.5">
            {kinds.map(([type, n]) => (
              <li key={type}>
                <a href={kindDocsPath(type)} className="inline-flex h-11 items-center gap-2.5 rounded-full border bg-background pr-4 pl-3.5 text-[15px] hover:border-zinc-500">
                  <ItemIcon type={type} className="size-4" />
                  {TYPE_LABEL[type]}
                  <span className="font-mono text-xs text-zinc-400">{n}</span>
                </a>
              </li>
            ))}
          </ul>
        </Band>

        {team && (
          <Band className="px-4 py-20 sm:px-6 lg:py-24">
            <Eyebrow>Examples</Eyebrow>
            <h2 className={cn('mt-4 max-w-3xl', h2)}>
              Made by agents,{' '}
              <Serif>
                <em className="pr-[0.04em] italic">published</em>
              </Serif>
            </h2>
            <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-zinc-600">{team.blurb} Real pages agents made through the MCP tools, for Northwind, a made-up company.</p>
            <ul className="mt-10 grid gap-3 md:grid-cols-2">
              {team.examples.map((e) => (
                <li key={e.slug}>
                  <a href={`/p/${e.slug}`} className="flex h-full flex-col rounded-2xl border bg-background p-6 hover:border-zinc-500">
                    <span className="flex items-center gap-2 text-[13px] text-zinc-500">
                      <ItemIcon type={e.type} className="size-4" /> {TYPE_LABEL[e.type]}
                    </span>
                    <span className="mt-3 flex items-center gap-1.5 text-[17px] font-medium">
                      {e.title} <ArrowUpRight className="size-4 text-zinc-400" />
                    </span>
                    <span className="mt-1 text-[15px] text-zinc-600">{e.line}</span>
                  </a>
                </li>
              ))}
            </ul>
          </Band>
        )}

        <Band className="px-4 py-16 sm:px-6">
          <h2 className="text-[1.15rem] tracking-[-0.02em]">Read more</h2>
          <ul className="mt-4 space-y-2">
            {industry.posts.map((post) => (
              <li key={post}>
                {/* The blog is pages of its own on the server, outside the app. */}
                <a href={`/blog/${post}`} className="text-[15px] text-zinc-700 underline underline-offset-4 hover:text-foreground">
                  {blogTitles[post]}
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-10 flex flex-wrap gap-x-6 gap-y-2">
            {INDUSTRIES.filter((i) => i.slug !== industry.slug).map((i) => (
              <Link key={i.slug} to={`/industries/${i.slug}`} className="text-sm text-muted-foreground hover:text-foreground">
                {areaOf(i).name}
              </Link>
            ))}
          </div>
        </Band>
      </main>
      <SiteFooter />
    </div>
  )
}
