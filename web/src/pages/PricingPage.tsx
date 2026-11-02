import { useEffect } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Check, Copy } from 'lucide-react'
import '@fontsource-variable/rethink-sans/wght.css'
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import { DotField } from '@/components/landing/DotField'
import { Band, copySetup, display, pill, Serif, SiteFooter, SiteHeader } from '@/components/landing/SiteChrome'
import { ItemIcon, TYPE_LABEL } from '@/components/space/ItemIcon'
import { buttonVariants } from '@/components/ui/button'
import type { ItemType } from '@/lib/api'
import { useMe } from '@/lib/auth'
import { cn } from '@/lib/utils'

/**
 * The plans. Free is open now; Starter and Team show as coming soon. Every plan has all the artifact types; each
 * paid plan lists what it adds to the one before it. The limits are the page's: the app does not enforce them yet.
 */
const plans = [
  {
    name: 'Free',
    price: 0,
    members: '1 member',
    artifacts: `All ${Object.keys(TYPE_LABEL).length} artifact types`,
    live: true,
    intro: 'Includes',
    features: [
      'Connect Claude Code, Codex or any MCP agent',
      'Live editing, comments and a chat in every space',
      'Share by link to view or comment',
      'Download as .xlsx, CSV, Word, PowerPoint, PDF or HTML',
    ],
  },
  {
    name: 'Starter',
    price: 10,
    members: '2 team members',
    artifacts: '50 artifacts a month',
    live: false,
    intro: 'Everything in Free, plus',
    features: [
      'Share by link to edit',
      'Publish pages with your logo, colours and fonts',
      'Version history for code and working pages',
    ],
  },
  {
    name: 'Team',
    price: 30,
    members: 'Up to 10 team members',
    artifacts: 'Unlimited artifacts',
    live: false,
    intro: 'Everything in Starter, plus',
    features: [
      'The built-in Artifacts agent in every chat, with web search',
      'Several brands, one for each client',
      'Full brand kit: header, footer, cover band and link preview',
    ],
  },
]

const types = Object.keys(TYPE_LABEL) as ItemType[]

export function PricingPage() {
  const signedIn = !!useMe().data
  const start = signedIn ? '/home' : '/signup'

  useEffect(() => {
    const previous = document.title
    document.title = 'Pricing | Artifacts'
    return () => {
      document.title = previous
    }
  }, [])

  return (
    <div className="min-h-svh bg-background text-foreground">
      <SiteHeader />

      <main>
        <Band className="relative overflow-hidden px-4 py-16 text-center sm:px-6 sm:py-24">
          <DotField className="absolute inset-0 opacity-60" />
          <div className={cn('relative mx-auto max-w-3xl', display)}>
            <h1 className="text-[2.6rem] leading-[1.05] font-normal tracking-[-0.035em] sm:text-[3.4rem]">
              <Serif>
                <em className="pr-[0.04em] italic">Pricing</em>
              </Serif>{' '}
              for your team and its agents
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-base text-muted-foreground">
              <span className="box-decoration-clone bg-background/90 px-1">Start on the Free plan today. Starter and Team are coming soon.</span>
            </p>
          </div>
        </Band>

        <Band className="grid lg:grid-cols-3">
          {plans.map((plan, i) => (
            <div key={plan.name} className={cn('flex flex-col px-6 py-10 sm:px-10 sm:py-14', i > 0 && 'border-t lg:border-t-0 lg:border-l')}>
              <div className="flex items-center gap-3">
                <h2 className={cn(display, 'text-[1.5rem] leading-none font-normal tracking-[-0.025em]')}>{plan.name}</h2>
                {!plan.live && (
                  <span className="rounded-full border border-[#3764e0]/30 bg-[#eef2fd] px-2.5 py-0.5 text-xs font-medium text-[#1d3fae]">Coming soon</span>
                )}
              </div>
              <p className={cn(display, 'mt-6 flex items-baseline gap-1.5')}>
                <span className="text-[3.25rem] leading-none tracking-[-0.04em]">${plan.price}</span>
                <span className="text-muted-foreground">/ month</span>
              </p>
              <p className="mt-3 text-[15px] font-medium">{plan.members}</p>
              <p className="text-[15px] font-medium">{plan.artifacts}</p>
              {plan.live ? (
                <Link to={start} className={cn(buttonVariants({ className: cn(pill, 'mt-8 w-full sm:w-auto sm:self-start') }))}>
                  {signedIn ? 'Open Artifacts' : 'Get started'} <ArrowRight />
                </Link>
              ) : (
                <span
                  aria-disabled="true"
                  className={cn(buttonVariants({ variant: 'outline', className: cn(pill, 'mt-8 w-full cursor-default text-muted-foreground hover:bg-transparent hover:text-muted-foreground sm:w-auto sm:self-start') }))}
                >
                  Coming soon
                </span>
              )}
              <p className="mt-10 border-t pt-6 text-sm text-muted-foreground">{plan.intro}</p>
              <ul className="mt-4 grid gap-3 text-[15px]">
                {plan.features.map((line) => (
                  <li key={line} className="flex gap-3">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#3764e0]" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </Band>

        <Band className="px-4 py-14 sm:px-6 sm:py-20 lg:px-12">
          <h2 className={cn(display, 'text-[1.75rem] leading-[1.12] font-normal tracking-[-0.03em] sm:text-[2.1rem]')}>
            All {types.length} artifact types, on{' '}
            <Serif>
              <em className="italic">every plan</em>
            </Serif>
          </h2>
          <ul className="mt-8 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-7">
            {types.map((type) => (
              <li key={type} className="flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm font-medium">
                <ItemIcon type={type} />
                {TYPE_LABEL[type]}
              </li>
            ))}
          </ul>
        </Band>

        <Band className="px-4 py-14 text-center sm:px-6 sm:py-20">
          <p className={cn(display, 'text-[1.5rem] leading-snug tracking-[-0.025em]')}>Start free today, and connect your agents.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <Link to={start} className={cn(buttonVariants({ size: 'lg', className: pill }))}>
              {signedIn ? 'Open Artifacts' : 'Get started'} <ArrowRight />
            </Link>
            <button
              type="button"
              onClick={copySetup}
              className={cn(buttonVariants({ size: 'lg', variant: 'outline', className: cn(pill, 'border-[#3764e0] text-[#3764e0] hover:bg-[#eef2fd] hover:text-[#1d3fae]') }))}
            >
              Setup for agents <Copy />
            </button>
          </div>
        </Band>
      </main>

      <SiteFooter />
    </div>
  )
}
