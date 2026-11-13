/**
 * One role's page: an artifact an agent made for the role (the kind the role's work is mostly made of:
 * a sheet, a document, a report, a deck or a dashboard) and the request that made it, six more requests
 * and what each makes, the role's tasks as O*NET lists them (marking those the work is for), and the
 * apps it will connect to. Each kind an agent makes links to its docs page, the role links up to its
 * area's industry page and that page's articles, and the roles people search for by name have their
 * own title and three questions (@/lib/roles/seo).
 */
import { type ReactNode, useEffect } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import blogTitles from 'virtual:blog-titles'
import { ArrowRight, ArrowUpRight, Copy, Plus } from 'lucide-react'
import '@fontsource-variable/rethink-sans/wght.css'
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import { RoleSample } from '@/components/landing/RoleSample'
import { RoleChip } from '@/components/landing/RolesPicker'
import { Band, copySetup, display, pill, Serif, SiteFooter, SiteHeader } from '@/components/landing/SiteChrome'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { ItemIcon, TYPE_LABEL } from '@/components/space/ItemIcon'
import { buttonVariants } from '@/components/ui/button'
import { useMe } from '@/lib/auth'
import { kindDocsPath } from '@/lib/kinds'
import { ALSO_CALLED, ROLES } from '@/lib/roles'
import { APPS, EVERYONE } from '@/lib/roles/apps'
import { industryOf } from '@/lib/roles/industries'
import { ROLE_SEO } from '@/lib/roles/seo'
import ONET from '@/lib/roles/onet.json'
import { WORK } from '@/lib/roles/work'
import { cn } from '@/lib/utils'

type OnetRole = { occupation: string; description: string; taskCount: number; shown: number[]; tasks: Record<string, string>; apps: string[] }
const onet = ONET as { version: string; roles: Record<string, OnetRole> }

/** "financial analysts" as a title: "Financial Analysts" (abbreviations such as HR stay as they are). */
const titleCase = (words: string) => words.replace(/\b([a-z])([a-z-]*)/g, (word, first: string, rest: string) => (word === 'and' ? word : first.toUpperCase() + rest))
/** The page's title (the role's own, when people search for it by name); the build puts it in the static page too (web/scripts/prerender.mjs). */
const roleTitle = (slug: string, plural: string) => ROLE_SEO[slug]?.title ?? `AI for ${titleCase(plural)} | Artifacts`

/** The sections' headings and eyebrows, as on the landing page. */
const h2 = "font-['Rethink_Sans_Variable',ui-sans-serif,system-ui,sans-serif] text-[2rem] leading-[1.1] font-normal tracking-[-0.035em] sm:text-[2.6rem]"
function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="font-mono text-xs tracking-widest text-muted-foreground uppercase">{children}</p>
}

/** The request that made the artifact, as it was sent in the space's chat. */
function AskCard({ prompt, space, className }: { prompt: string; space: string; className?: string }) {
  return (
    <div className={cn('rounded-2xl border bg-white p-5 shadow-[0_1px_2px_rgb(0_0_0/0.05),0_24px_48px_-20px_rgb(0_0_0/0.3)]', className)}>
      <p className="text-[15px] leading-relaxed text-zinc-800">
        <span className="mr-1 rounded-[4px] bg-[#ede9fe] px-1 text-[#6d28d9]">@Claude</span>
        {prompt}
      </p>
      <div className="mt-4 flex items-center gap-2 text-[13px]">
        <span className="grid size-8 place-items-center rounded-full text-zinc-500" aria-hidden>
          <Plus className="size-4" />
        </span>
        <span className="inline-flex items-center gap-2 rounded-full bg-zinc-100 px-3 py-1.5 text-zinc-700">
          <span className="grid size-4 place-items-center rounded-[4px] bg-orange-500 text-[10px] font-semibold text-white">{space[0]}</span>
          {space}
        </span>
        <span className="ml-auto rounded-full bg-zinc-900 px-4 py-1.5 font-medium text-white">Send</span>
      </div>
    </div>
  )
}

export function RolePage() {
  const { slug = '' } = useParams()
  const role = ROLES.find((r) => r.slug === slug)
  const me = useMe()
  const start = me.data ? '/home' : '/signup'

  useEffect(() => {
    if (role) document.title = roleTitle(role.slug, role.plural)
    window.scrollTo(0, 0)
  }, [role])

  if (!role) return <Navigate to="/roles" replace />
  const work = WORK[role.slug]
  const facts = onet.roles[role.slug]
  const also = ALSO_CALLED[role.slug] ?? []
  const made = new Map([{ type: work.sample.type, file: work.sample.file, task: work.sample.task }, ...work.asks].map((a) => [a.task, a]))
  const others = role.category.roles.filter((r) => r.slug !== role.slug)
  // The space the request was sent in: the area's first words ("Finance and accounting" is Finance).
  const space = role.category.name.split(/,| and /)[0]
  const apps = [...facts.apps, ...EVERYONE]
  const industry = industryOf(role.category.id)
  const faq = ROLE_SEO[role.slug]?.faq ?? []

  return (
    <div className="min-h-svh bg-background text-foreground">
      <SiteHeader />
      <main className={display}>
        <Band className="grid gap-12 px-4 pt-12 pb-16 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-10 lg:pt-16 lg:pb-24">
          <header data-role={role.slug}>
            <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
              <Link to="/roles" className="hover:text-foreground">
                Roles
              </Link>
              <span className="px-2">/</span>
              <Link to={`/industries/${industry.slug}`} className="hover:text-foreground">
                {role.category.name}
              </Link>
            </nav>
            <h1 className="mt-6 font-['Instrument_Serif',ui-serif,Georgia,serif] text-[3.2rem] leading-[0.98] font-normal tracking-[-0.02em] text-balance sm:text-[4.4rem]">
              AI for <span className="block">{role.plural}</span>
            </h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-pretty text-zinc-600">{work.lede}</p>
            <div className="mt-8 flex flex-wrap items-center gap-2.5">
              <Link to={start} className={cn(buttonVariants({ size: 'lg', className: pill }))}>
                {me.data ? 'Open Artifacts' : 'Get started'} <ArrowRight />
              </Link>
              <button type="button" onClick={copySetup} className={cn(buttonVariants({ size: 'lg', variant: 'outline', className: pill }))}>
                Setup for agents <Copy />
              </button>
            </div>
          </header>
          <div className="relative min-w-0 lg:pb-20">
            <RoleSample sample={work.sample} />
            <AskCard prompt={work.sample.prompt} space={space} className="relative z-10 mx-3 -mt-6 sm:mx-8 lg:absolute lg:right-[-1rem] lg:bottom-0 lg:mx-0 lg:mt-0 lg:w-[26rem]" />
          </div>
        </Band>

        <Band className="px-4 py-20 sm:px-6 lg:py-24">
          <Eyebrow>Ask it for</Eyebrow>
          <h2 className={cn('mt-4 max-w-3xl', h2)}>
            What {role.plural} ask{' '}
            <Serif>
              <em className="pr-[0.04em] italic">their agent</em>
            </Serif>{' '}
            for
          </h2>
          <ul className="mt-10 grid gap-3 md:grid-cols-2">
            {work.asks.map((a) => (
              <li key={a.file} className="flex flex-col rounded-2xl bg-[#f6f6f3] p-6 sm:p-7">
                <p className="font-['Instrument_Serif',ui-serif,Georgia,serif] text-[1.45rem] leading-[1.28] tracking-[-0.005em] text-zinc-900">“{a.text}”</p>
                <p className="mt-auto flex items-center gap-2 pt-6 text-[14px] text-zinc-600">
                  <ItemIcon type={a.type} className="size-4" />
                  <span className="truncate">{a.file}</span>
                  <span className="text-zinc-400">·</span>
                  <a href={kindDocsPath(a.type)} className="shrink-0 text-zinc-500 underline-offset-2 hover:text-foreground hover:underline">
                    {TYPE_LABEL[a.type]}
                  </a>
                </p>
              </li>
            ))}
          </ul>
        </Band>

        <Band className="grid gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] lg:gap-16 lg:py-24">
          <div className="lg:sticky lg:top-24 lg:self-start">
            <Eyebrow>The work</Eyebrow>
            <h2 className={cn('mt-4', h2)}>
              Task by{' '}
              <Serif>
                <em className="pr-[0.04em] italic">task</em>
              </Serif>
            </h2>
            <p className="mt-5 text-[15px] leading-relaxed text-pretty text-zinc-600">{facts.description}</p>
            {also.length > 0 && <p className="mt-3 text-sm leading-relaxed text-muted-foreground">Also called {also.join(', ')}.</p>}
            <p className="mt-5 text-sm leading-relaxed text-muted-foreground">
              {work.tasks ? 'Tasks of the role' : 'The role’s most important tasks'}, as the U.S. Department of Labor’s O*NET lists them for {facts.occupation}. A file beside a task is what the agent makes for it, above.
            </p>
            <a href={`https://www.onetonline.org/link/summary/${role.code}`} className="mt-4 inline-flex items-center gap-1 text-sm font-medium hover:underline">
              All {facts.taskCount} tasks on O*NET OnLine <ArrowUpRight className="size-3.5" />
            </a>
          </div>
          <ol className="divide-y border-y">
            {facts.shown.map((id, i) => {
              const m = made.get(id)
              return (
                <li key={id} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-3 py-5">
                  <span className="pt-0.5 font-mono text-xs text-zinc-400">{String(i + 1).padStart(2, '0')}</span>
                  <div>
                    <p className="text-[16px] leading-relaxed text-zinc-800">{facts.tasks[id]}</p>
                    {m && (
                      <p className="mt-2.5 inline-flex max-w-full items-center gap-2 rounded-lg border bg-background px-2.5 py-1 text-[13px] text-zinc-700">
                        <ItemIcon type={m.type} className="size-3.5" />
                        <span className="truncate">{m.file}</span>
                      </p>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
        </Band>

        <Band className="px-4 py-20 sm:px-6 lg:py-24">
          <div className="flex flex-wrap items-center gap-3">
            <Eyebrow>Connections</Eyebrow>
            <span className="rounded-full bg-[#eef2fd] px-2.5 py-0.5 text-xs font-medium text-[#1d3fae]">Coming soon</span>
          </div>
          <h2 className={cn('mt-4 max-w-3xl', h2)}>
            Connected to the apps{' '}
            <Serif>
              <em className="pr-[0.04em] italic">you already use</em>
            </Serif>
          </h2>
          <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-zinc-600">
            Your agent will read from these and put what it makes in Artifacts. The first ones are the software O*NET lists for {facts.occupation}.
          </p>
          <ul className="mt-10 flex flex-wrap gap-2.5">
            {apps.map((id) => (
              <li key={id} className="inline-flex h-11 items-center gap-2.5 rounded-full border bg-background pr-4 pl-3.5 text-[15px]">
                <img src={`/apps/${id}.svg`} alt="" width={20} height={20} loading="lazy" className="size-5 object-contain" />
                {APPS[id].name}
              </li>
            ))}
            <li className="inline-flex h-11 items-center gap-2 rounded-full border border-dashed border-zinc-300 px-4 text-[15px] text-zinc-500">
              <Plus className="size-4" /> Custom connectors
            </li>
          </ul>
        </Band>

        {faq.length > 0 && (
          <Band id="faq" className="grid gap-10 px-4 py-20 sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] lg:gap-16 lg:py-24">
            <div>
              <Eyebrow>FAQ</Eyebrow>
              <h2 className={cn('mt-4', h2)}>
                <Serif>
                  <em className="pr-[0.04em] italic">Questions,</em>
                </Serif>{' '}
                answered
              </h2>
            </div>
            <Accordion className="w-auto border-t">
              {faq.map(([q, a]) => (
                <AccordionItem key={q} value={q}>
                  <AccordionTrigger className="py-3.5 text-[15px]">{q}</AccordionTrigger>
                  {/* Closed answers stay in the page (hidden until found), so search engines and the browser's find read them. */}
                  <AccordionContent hiddenUntilFound className="text-[15px] leading-relaxed text-muted-foreground">{a}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </Band>
        )}

        <Band className="px-4 py-16 sm:px-6">
          <h2 className="text-[1.15rem] tracking-[-0.02em]">More in {role.category.name.toLowerCase()}</h2>
          <div className="mt-5 flex flex-wrap gap-2.5">
            {others.map((r) => (
              <RoleChip key={r.slug} slug={r.slug} name={r.name} />
            ))}
          </div>
          <div className="mt-7 flex flex-wrap gap-x-6 gap-y-2">
            <Link to={`/industries/${industry.slug}`} className="inline-flex items-center gap-1.5 text-[15px] font-medium hover:underline">
              {industry.heading} <ArrowRight className="size-4" />
            </Link>
            <Link to="/roles" className="inline-flex items-center gap-1.5 text-[15px] font-medium hover:underline">
              See all {ROLES.length} roles <ArrowRight className="size-4" />
            </Link>
          </div>
          <div className="mt-10">
            <h2 className="text-[1.15rem] tracking-[-0.02em]">Read more</h2>
            <ul className="mt-4 space-y-2">
              {industry.posts.map((slug) => (
                <li key={slug}>
                  {/* The blog is pages of its own on the server, outside the app. */}
                  <a href={`/blog/${slug}`} className="text-[15px] text-zinc-700 underline underline-offset-4 hover:text-foreground">
                    {blogTitles[slug]}
                  </a>
                </li>
              ))}
            </ul>
          </div>
          <p className="mt-12 border-t pt-6 text-xs leading-relaxed text-muted-foreground">
            This page includes information from the{' '}
            <a href="https://www.onetcenter.org/database.html" className="underline underline-offset-2 hover:text-foreground">
              O*NET {onet.version} Database
            </a>{' '}
            by the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA). Used under the{' '}
            <a href="https://creativecommons.org/licenses/by/4.0/" className="underline underline-offset-2 hover:text-foreground">
              CC BY 4.0
            </a>{' '}
            license. O*NET® is a trademark of USDOL/ETA. Artifacts has modified all or some of this information: it chose the tasks, titles and software shown, and wrote the rest of the page. USDOL/ETA has not approved, endorsed, or tested these modifications. The companies, people and figures in the examples are made up.
          </p>
        </Band>
      </main>
      <SiteFooter />
    </div>
  )
}
