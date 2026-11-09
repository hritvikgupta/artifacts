import type { ReactNode } from 'react'
import { Copy } from 'lucide-react'
import { useSize } from '@/components/public/PublicPdf'
import { buttonVariants } from '@/components/ui/button'
import type { BrandView } from '@/lib/api'
import { cn } from '@/lib/utils'
import { BrandLogo, brandStyle, inkOn } from './brand'
import { PublicFrame } from './PublicFrame'

/** Draws `children` at `width` × `height` and scales it down to the box's width (looked at, not used). */
export function Scaled({ width, height, children, className }: { width: number; height: number; children: ReactNode; className?: string }) {
  const [box, size] = useSize<HTMLDivElement>()
  const scale = size.width ? size.width / width : 0
  return (
    <div ref={box} className={cn('relative w-full overflow-hidden', className)} style={{ height: height * scale || undefined, aspectRatio: scale ? undefined : `${width} / ${height}` }}>
      {scale > 0 && (
        <div inert className="pointer-events-none absolute top-0 left-0 origin-top-left select-none" style={{ width, height, transform: `scale(${scale})` }}>
          {children}
        </div>
      )}
    </div>
  )
}

/** The Q4 marketing budget from Folio's demo space (the landing page's sheet): each channel's plan and spend. */
const CHANNELS: Array<[name: string, short: string, plan: number, actual: number]> = [
  ['Paid search', 'Search', 22000, 21350],
  ['Events', 'Events', 12000, 13150],
  ['Content', 'Content', 8000, 7420],
  ['Partnerships', 'Partners', 6500, 6100],
  ['Community', 'Community', 4500, 4980],
  ['Design & brand', 'Design', 6000, 5730],
]
const money = (n: number) => `$${Math.abs(n).toLocaleString('en-US')}`
const AXIS = [0, 8000, 16000, 24000]
const TOP = AXIS[AXIS.length - 1]

/**
 * What a preview page holds: a published report in the brand, drawn with the page's tokens (its
 * surfaces, lines and text; the chart in the main and accent colours) and type as the published
 * page has it: its titles in the heading font, the figures and the rest in the body font.
 */
function ReportItem() {
  const plan = CHANNELS.reduce((n, c) => n + c[2], 0)
  const actual = CHANNELS.reduce((n, c) => n + c[3], 0)
  const over = CHANNELS.filter((c) => c[3] > c[2])
  const tiles = [
    { label: 'Spent in Q4', value: money(actual), note: `of a ${money(plan)} plan` },
    { label: 'Under plan', value: money(plan - actual), note: `${((actual / plan) * 100).toFixed(1)}% of the plan spent` },
    { label: 'Over plan', value: `${over.length} channels`, note: over.map((c) => c[0]).join(' and ') },
  ]
  const heading = { fontFamily: 'var(--brand-heading)' }
  return (
    <div className="flex h-full flex-col gap-4 px-8 py-6">
      <div className="grid shrink-0 grid-cols-3 gap-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-xl border bg-background px-5 py-3.5 shadow-xs">
            <div className="text-[12.5px] font-medium text-muted-foreground" style={heading}>{t.label}</div>
            <div className="mt-1 text-[26px] leading-tight font-semibold tracking-tight">{t.value}</div>
            <div className="mt-0.5 text-[12.5px] text-muted-foreground">{t.note}</div>
          </div>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[1.5fr_1fr] gap-4">
        <div className="flex min-h-0 flex-col rounded-xl border bg-background px-5 pt-4 pb-3 shadow-xs">
          <div className="flex items-baseline justify-between gap-4">
            <div className="text-[14px] font-semibold" style={heading}>Plan and spend by channel</div>
            <div className="flex items-center gap-3 text-[12px] text-muted-foreground">
              <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-(--chart-2)" /> Plan</span>
              <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-(--chart-1)" /> Spent</span>
            </div>
          </div>
          <div className="mt-3 flex min-h-0 flex-1 flex-col pl-10">
            <div className="relative min-h-0 flex-1">
              {AXIS.map((v) => (
                <div key={v} className={cn('absolute inset-x-0 border-t', v === 0 ? 'border-foreground/25' : 'border-dashed border-border')} style={{ bottom: `${(v / TOP) * 100}%` }}>
                  <span className="absolute -left-10 w-8 -translate-y-1/2 text-right text-[11px] text-muted-foreground tabular-nums">{v ? `$${v / 1000}K` : '$0'}</span>
                </div>
              ))}
              <div className="absolute inset-0 flex items-end justify-around">
                {CHANNELS.map(([name, , p, a]) => (
                  <div key={name} className="flex h-full items-end gap-[2px]">
                    <span className="w-4 rounded-t-[4px] bg-(--chart-2)" style={{ height: `${(p / TOP) * 100}%` }} />
                    <span className="w-4 rounded-t-[4px] bg-(--chart-1)" style={{ height: `${(a / TOP) * 100}%` }} />
                  </div>
                ))}
              </div>
            </div>
            <div className="flex h-6 shrink-0 items-end justify-around text-[11px] text-muted-foreground">
              {/* Each label centred under its pair of bars (34 px wide), running over both sides when longer. */}
              {CHANNELS.map(([name, short]) => <span key={name} className="flex w-[34px] justify-center whitespace-nowrap">{short}</span>)}
            </div>
          </div>
        </div>
        <div className="flex min-h-0 flex-col rounded-xl border bg-background px-5 pt-4 pb-2 shadow-xs">
          <div className="text-[14px] font-semibold" style={heading}>By channel</div>
          <table className="mt-2 w-full text-[12.5px]">
            <thead>
              <tr className="border-b text-left text-[11.5px] text-muted-foreground">
                <th className="py-1.5 font-medium">Channel</th>
                <th className="py-1.5 text-right font-medium">Spent</th>
                <th className="py-1.5 text-right font-medium">vs plan</th>
              </tr>
            </thead>
            <tbody>
              {CHANNELS.map(([name, , p, a]) => (
                <tr key={name} className="border-b last:border-b-0">
                  <td className="py-[5px]">{name}</td>
                  <td className="py-[5px] text-right tabular-nums">{money(a)}</td>
                  <td className={cn('py-[5px] text-right tabular-nums', a > p ? 'font-semibold' : 'text-muted-foreground')}>{a > p ? '+' : '−'}{money(a - p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

/** The launch brief from Folio's demo space (the landing page's document), with the brand's company as the one launching. */
const GOALS = ['50 teams onboarded by 31 December', '10 paying teams by the end of January', 'One reference customer in each of our three segments']
const TIMELINE = [
  ['18 Nov', 'Invite list final', 'Priya'],
  ['25 Nov', 'Launch deck and press kit', 'Maya'],
  ['2 Dec', 'Onboarding sessions booked', 'Theo'],
  ['4 Dec', 'Launch event', 'Everyone'],
]

/**
 * A published document: its page on the brand's page colour, white paper at reading width as
 * PublicPages shows it, written the way an agent writes in the space's brand (its name as a
 * letterhead, headings in its main colour, list marks in its accent). The text is in the body font
 * only: the document's PDF is drawn by WordCraft, which has Inter, Source Sans 3 and Source Serif 4
 * but not the display families, so the heading font shows on the page around it.
 */
export function BriefPaper({ view, className }: { view: BrandView; className?: string }) {
  const heading = { fontFamily: 'var(--brand-body)' }
  const h2 = 'mt-6 text-[20px] leading-tight font-semibold text-(--brand)'
  return (
    <article
      className={cn('w-[880px] bg-white px-24 pt-12 pb-16 text-[14.5px] leading-[1.65] text-[#1f2328]', className)}
      style={{ fontFamily: 'var(--brand-body)' }}
    >
      <div className="flex items-center justify-between border-b-2 border-(--brand) pb-3">
        {view.logo ? <BrandLogo brand={view} size="sm" /> : <span className="text-[15px] font-bold tracking-tight text-(--brand)">{view.name}</span>}
        <span className="text-[11px] font-medium tracking-[0.14em] text-[#6b7280] uppercase">Launch brief · Internal</span>
      </div>
      <h1 className="mt-8 text-[32px] leading-[1.15] font-bold tracking-tight" style={heading}>Q4 launch brief</h1>
      <p className="mt-2 text-[13.5px] text-[#4b5563]">
        <b className="font-semibold text-[#1f2328]">Launch:</b> 4 December · <b className="font-semibold text-[#1f2328]">Owner:</b> Maya Chen · <b className="font-semibold text-[#1f2328]">Status:</b> In review
      </p>
      <p className="mt-4">
        We open {view.name} to the first 50 teams on 4 December, with an evening event in San Francisco and onboarding sessions the week after. This brief is the one place for the plan: the budget, the deck and the research live in the same space.
      </p>
      <h2 className={h2} style={heading}>Goals</h2>
      <ul className="mt-2 list-disc space-y-0.5 pl-6 marker:text-(--brand-accent)">
        {GOALS.map((g) => <li key={g} className="pl-1">{g}</li>)}
      </ul>
      <h2 className={h2} style={heading}>Audience</h2>
      <p className="mt-2">Product teams of 10 to 200 people who already work with an AI agent every day, and who share its work in documents, spreadsheets and slides.</p>
      <h2 className={h2} style={heading}>Timeline</h2>
      <table className="mt-3 w-full border-collapse text-[13.5px]">
        <thead>
          <tr className="bg-[color-mix(in_oklab,var(--brand)_8%,white)] text-left">
            {['Week', 'What', 'Owner'].map((h) => <th key={h} className="border border-[#e5e7eb] px-3 py-1.5 font-semibold">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {TIMELINE.map((r) => (
            <tr key={r[0]}>{r.map((c) => <td key={c} className="border border-[#e5e7eb] px-3 py-1.5">{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </article>
  )
}

function BriefItem({ view }: { view: BrandView }) {
  return (
    <div className="h-full overflow-hidden bg-(--page) px-4 pt-8">
      <BriefPaper view={view} className="mx-auto min-h-full rounded-sm shadow-[0_1px_3px_rgb(0_0_0/0.08),0_8px_24px_-12px_rgb(0_0_0/0.25)]" />
    </div>
  )
}

const ITEMS = {
  report: { title: 'Q4 marketing budget', height: 680 },
  brief: { title: 'Launch brief', height: 760 },
}

/** A published page in `view`'s brand (its frame, as published pages draw it, around a sample item), scaled to fit; `actions` are the page's own (Make a copy by default). */
export function BrandPagePreview({ view, dark, item = 'report', title = ITEMS[item].title, actions, className }: { view: BrandView; dark: boolean; item?: keyof typeof ITEMS; title?: string; actions?: ReactNode; className?: string }) {
  return (
    <Scaled width={1080} height={ITEMS[item].height} className={className}>
      <PublicFrame
        brand={view}
        fallbackName={view.name}
        title={title}
        dark={dark}
        className="size-full"
        actions={
          actions ?? (
            <span className={buttonVariants({ size: 'sm', variant: 'outline' })}>
              <Copy /> Make a copy
            </span>
          )
        }
      >
        {item === 'brief' ? <BriefItem view={view} /> : <ReportItem />}
      </PublicFrame>
    </Scaled>
  )
}

const isHex = (c: string) => /^#[0-9a-f]{6}$/i.test(c)

/** The link-preview card Folio makes from the brand (as the server draws it, brandCard.ts), or the brand's own picture. */
export function ShareCardPreview({ view, title = 'Q4 marketing budget', kind = 'Dashboard', className }: { view: BrandView; title?: string; kind?: string; className?: string }) {
  if (view.share_image) return <img src={view.share_image} alt="" className={cn('aspect-[1200/630] w-full rounded-lg border object-cover', className)} />
  const ink = inkOn(isHex(view.color) ? view.color : '#111827')
  const logo = ink === '#ffffff' ? (view.logo_dark ?? view.logo) : view.logo
  const host = (() => {
    try {
      return view.website ? new URL(view.website.includes('://') ? view.website : `https://${view.website}`).host.replace(/^www\./, '') : ''
    } catch {
      return ''
    }
  })()
  return (
    <Scaled width={1200} height={630} className={cn('rounded-lg border', className)}>
      <div className="relative flex size-full flex-col px-20 py-[72px]" style={{ ...brandStyle(view), background: view.color, color: ink }}>
        {logo ? <img src={logo} alt="" className="h-14 max-w-[420px] object-contain object-left" /> : <div className="text-[40px] font-semibold" style={{ fontFamily: 'var(--brand-heading)' }}>{view.name || 'Your company'}</div>}
        <div className="mt-auto text-[22px] font-medium tracking-[0.08em] uppercase opacity-70">{kind}</div>
        <div className="mt-3.5 text-[68px] leading-[1.06] font-semibold tracking-tight" style={{ fontFamily: 'var(--brand-heading)' }}>{title}</div>
        <div className="mt-7 flex items-baseline gap-6 text-[26px] opacity-80">
          <span className="min-w-0 flex-1 truncate">{view.tagline}</span>
          {host && <span>{host}</span>}
        </div>
        <span className="absolute inset-x-0 bottom-0 h-3" style={{ background: view.accent || ink, opacity: view.accent ? 1 : 0.18 }} />
      </div>
    </Scaled>
  )
}
