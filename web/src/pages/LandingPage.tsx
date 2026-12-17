import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Copy, LayoutGrid, LoaderCircle, MessagesSquare, Play } from 'lucide-react'
import '@fontsource-variable/rethink-sans/wght.css'
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import '@fontsource/bebas-neue/400.css'
import '@fontsource/dm-mono/400.css'
import { type Region, screenshotParts, useSwarmReveal } from '@/components/landing/SwarmReveal'
import { BrandShowcase } from '@/components/landing/BrandShowcase'
import { HandNote } from '@/components/landing/HandNote'
import { RolesPicker } from '@/components/landing/RolesPicker'
import { copySetup, GITHUB_URL, SiteFooter, SiteHeader } from '@/components/landing/SiteChrome'
import { AskArt, BuildArt, ShareStepArt, TalkArt } from '@/components/landing/FlowArt'
import { body, btnDark, btnLight, card, frame, h2, h3, h3Small, label, lede, mono, shotFrame, tabOff, tabOn } from '@/components/landing/theme'
import { CommentArt, ConnectArt, CreateArt, FilesArt, MembersArt, MentionArt, PresenceArt, ShareArt, TeamArt } from '@/components/landing/FeatureArt'
import { AgentAvatar } from '@/components/space/AgentAvatar'
import { ItemIcon } from '@/components/space/ItemIcon'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { LandingNotice } from '@/components/NoticeCard'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import type { ItemType } from '@/lib/api'
import { hideUntilBuilt } from '@/lib/agentSwarm'
import { useMe } from '@/lib/auth'
import { ROLES } from '@/lib/roles'
import { ENTITY_LINE, HOME_TITLE } from '@/lib/site'
import { STATIC_SITE } from '@/lib/static-site'
import { cn } from '@/lib/utils'

/** A section of the page: white, in the page's column, with room above and below (no rules between sections). */
function Section({ id, hidden, className, children }: { id?: string; hidden?: boolean; className?: string; children: ReactNode }) {
  return (
    <section id={id} hidden={hidden} className="scroll-mt-14 bg-white text-black">
      <div className={cn('mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-24', className)}>{children}</div>
    </section>
  )
}

/** A section's heading on the left with its words under it, and a button on the right of the last line on a wide screen. */
function SectionHead({ title, text, action }: { title: ReactNode; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
      <div className="max-w-[50rem]">
        <h2 className={h2}>{title}</h2>
        {text && <p className={cn(lede, 'mt-5 max-w-[38rem] md:mt-6')}>{text}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap gap-5 pl-0.5">{action}</div>}
    </div>
  )
}

/**
 * The teammates on the hero's sheet: where each one's cursor points (fractions of the picture), their colours as the
 * app gives them, and the two places it drifts to and back. Near the right edge the name sits on the arrow's left on
 * a phone, so it stays in the picture.
 */
const heroCursors = [
  { name: 'Theo Park', color: '#2563eb', x: 0.75, y: 0.21, to: [['-20px', '10px'], ['12px', '-4px']], time: '9s', delay: '-2s', end: false },
  { name: 'Priya Shah', color: '#7c3aed', x: 0.83, y: 0.47, to: [['-16px', '-12px'], ['10px', '8px']], time: '11s', delay: '-6s', end: true },
  { name: 'Alex Rivera', color: '#16a34a', x: 0.56, y: 0.75, to: [['24px', '-10px'], ['-10px', '14px']], time: '10s', delay: '-4s', end: false },
]

/** The hero's picture: Maya's view of the Q4 budget sheet with the team's chat open, and her teammates' cursors over it. */
function HeroShot() {
  return (
    <div className="relative">
      <img
        src="/landing/hero-app.webp"
        alt="Artifacts with the Q4 launch space open: the team's chat, where Theo, Maya, Alex and Priya talk about the budget and ask the agent which lines are over plan, beside the Q4 budget spreadsheet with its budget table, spend by month and two charts; Theo, Priya and Alex have it open"
        width={2880}
        height={1800}
        fetchPriority="high"
        decoding="async"
        className="block h-auto w-full"
      />
      {heroCursors.map((c) => (
        <div
          key={c.name}
          aria-hidden
          className="landing-anim pointer-events-none absolute"
          style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%`, animation: `landing-cursor ${c.time} ease-in-out ${c.delay} infinite`, '--cx1': c.to[0][0], '--cy1': c.to[0][1], '--cx2': c.to[1][0], '--cy2': c.to[1][1] } as CSSProperties}
        >
          <svg viewBox="0 0 16 20" className="block h-4 w-[13px] drop-shadow-[0_1px_1.5px_rgb(0_0_0/0.3)] sm:h-5 sm:w-4">
            <path d="M1.5 1.5v15.2l4.1-3.9 2.8 6.2 2.7-1.2-2.7-6.1h5.8z" fill={c.color} stroke="white" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
          <span className={cn('absolute top-3.5 rounded-full px-1.5 py-px text-[10px] font-medium whitespace-nowrap text-white shadow-[0_1px_2px_rgb(0_0_0/0.2)] sm:top-[18px] sm:left-3.5 sm:px-2 sm:py-0.5 sm:text-[12.5px]', c.end ? 'right-1 sm:right-auto' : 'left-2.5')} style={{ background: c.color }}>
            {c.name}
          </span>
        </div>
      ))}
    </div>
  )
}

/**
 * Artifacts' agent (the app's robot face, in the brand's blues) on the hero's frame: animated WebPs with a see-through
 * ground that play once, made in HyperFrames, each with a still of its last frame for people who turn motion off.
 * - 1280 px and wider (the hero's layout is fixed there): it climbs onto the frame's top edge, waves and leans on it,
 *   hops up, strolls right and jumps onto the "Get started" button, where it waves (~/artifacts-ad/videos/agent-walk:
 *   1184 × 540 shown at half size, from 640 px into the frame and 250 px above it; the frame's edge at 500 of 540).
 * - Narrower: it only climbs up and leans on the edge, at the frame's right (~/artifacts-ad/videos/agent-wave: the
 *   frame's edge at 620 of 800, so the picture's top sits 77.5% of its height above the frame).
 */
function AgentClimb() {
  return (
    <picture aria-hidden className="pointer-events-none absolute -top-[100px] right-[4%] z-10 block aspect-square h-[130px] sm:-top-[140px] sm:h-[180px] xl:right-auto xl:-top-[250px] xl:left-[640px] xl:aspect-auto xl:h-[270px] xl:w-[592px]">
      <source srcSet="/landing/agent-walk-last.webp" media="(min-width: 1280px) and (prefers-reduced-motion: reduce)" />
      <source srcSet="/landing/agent-walk.webp" media="(min-width: 1280px)" />
      <source srcSet="/landing/agent-wave-last.webp" media="(prefers-reduced-motion: reduce)" />
      <img src="/landing/agent-wave.webp" alt="" width={480} height={480} className="block size-full" />
    </picture>
  )
}

/** Screenshots of the real app (a demo space), in /public/landing. */
function Shot({ src, alt, width, height, className, eager }: { src: string; alt: string; width: number; height: number; className?: string; eager?: boolean }) {
  return (
    <div className={cn('overflow-hidden', shotFrame, className)}>
      <img src={`/landing/${src}`} alt={alt} width={width} height={height} loading={eager ? 'eager' : 'lazy'} decoding="async" className="block h-auto w-full" />
    </div>
  )
}

type Shot = { src: string; width: number; height: number; alt: string }
/** A kind of artifact: its screenshot, the parts of it the swarm builds, and the swarm's colour (the app's, where it has one). */
type Kind = { type: ItemType; label: string; shot: Shot; ink: string; regions: Region[] }
/** A screenshot from the demo space, at 2× (a few older ones, `x2` false, at 1×). */
const shot = (src: string, alt: string, x2 = true) => ({ src, alt, width: x2 ? 2880 : 1440, height: x2 ? 1800 : 900 })

const kinds: Kind[] = [
  {
    type: 'doc',
    label: 'Docs',
    shot: shot('doc.webp', 'An Artifacts document beside its team chat, where the team asks its agent to turn the timeline into a table and which goals they track'),
    ink: '#1b3dff',
    regions: [
      { label: 'Heading', x: 0.5139, y: 0.2667, w: 0.1236, h: 0.04, bg: '#ffffff' },
      { label: 'Details', x: 0.5139, y: 0.3156, w: 0.2847, h: 0.0256, bg: '#ffffff' },
      { label: 'Paragraph', x: 0.5139, y: 0.3522, w: 0.4347, h: 0.0833, bg: '#ffffff' },
      { label: 'Goals', x: 0.5139, y: 0.4478, w: 0.2875, h: 0.1222, bg: '#ffffff' },
      { label: 'Audience', x: 0.5139, y: 0.5844, w: 0.4153, h: 0.0933, bg: '#ffffff' },
      { label: 'Timeline', x: 0.5139, y: 0.6911, w: 0.4389, h: 0.24, bg: '#ffffff' },
    ],
  },
  {
    type: 'sheet',
    label: 'Sheets',
    shot: shot('sheet.webp', 'An Artifacts spreadsheet with a budget table and charts beside its team chat, where the team asks its agent which lines are over plan'),
    ink: '#129a4b',
    regions: [
      { label: 'Q4 budget', x: 0.4417, y: 0.1478, w: 0.4653, h: 0.1778, bg: '#ffffff' },
      { label: 'Spend by month', x: 0.4417, y: 0.3478, w: 0.3931, h: 0.2, bg: '#ffffff' },
      { label: 'Q4 plan vs actual', x: 0.4417, y: 0.57, w: 0.2431, h: 0.3222, bg: '#ffffff' },
      { label: 'Q4 spend by month', x: 0.6903, y: 0.57, w: 0.2583, h: 0.3222, bg: '#ffffff' },
    ],
  },
  {
    type: 'database',
    label: 'Databases',
    shot: shot('database.webp', 'A database of launch teams in a grid, one team open in a side panel with its fields and notes, beside its team chat, where the agent moves that team’s session and lists the paying teams'),
    ink: '#0c8599',
    regions: [
      { label: 'Teams', x: 0.5444, y: 0.0889, w: 0.2299, h: 0.34, bg: '#ffffff' },
      { label: 'New teams', x: 0.5444, y: 0.4289, w: 0.2299, h: 0.3756, bg: '#ffffff' },
    ],
  },
  {
    type: 'slides',
    label: 'Slides',
    shot: shot('deck.webp', 'An Artifacts slide deck with a budget table on a slide, beside its team chat, where the agent made that slide from the budget sheet'),
    ink: '#d9541e',
    regions: [
      { label: 'Title', x: 0.6278, y: 0.3467, w: 0.2, h: 0.0422, bg: '#ffffff' },
      { label: 'Text', x: 0.6278, y: 0.4044, w: 0.1479, h: 0.0356, bg: '#ffffff' },
      { label: 'Table', x: 0.7875, y: 0.4022, w: 0.1715, h: 0.1322, bg: '#ffffff' },
    ],
  },
  {
    type: 'pdf',
    label: 'PDFs',
    shot: shot('pdf.webp', 'A research paper open in Artifacts beside its team chat, where the agent summarises it and explains multi-head attention'),
    ink: '#3764e0',
    regions: [
      { label: 'Title', x: 0.5319, y: 0.1811, w: 0.3576, h: 0.16, bg: '#ffffff' },
      { label: 'Authors', x: 0.5382, y: 0.41, w: 0.3472, h: 0.1833, bg: '#ffffff' },
      { label: 'Abstract', x: 0.5597, y: 0.6267, w: 0.3056, h: 0.28, bg: '#ffffff' },
    ],
  },
  {
    type: 'whiteboard',
    label: 'Whiteboards',
    shot: shot('whiteboard.webp', 'A launch whiteboard: how a team gets in as a flow, launch day as a timeline, the teams by stage as bars, beside its team chat, where the agent made the board'),
    ink: '#7048e8',
    regions: [
      { label: 'Title', x: 0.4528, y: 0.28, w: 0.2708, h: 0.0811, bg: '#ffffff' },
      { label: 'The goal', x: 0.8069, y: 0.28, w: 0.1611, h: 0.0589, bg: '#ffffff' },
      { label: 'How a team gets in', x: 0.4528, y: 0.37, w: 0.2514, h: 0.2589, bg: '#ffffff' },
      { label: 'Launch day', x: 0.7118, y: 0.37, w: 0.2576, h: 0.2589, bg: '#ffffff' },
      { label: 'Launch teams, by stage', x: 0.4528, y: 0.6356, w: 0.5167, h: 0.1933, bg: '#ffffff' },
    ],
  },
]

/** The "100+ more" tab: more kinds, each a card the swarm builds in turn. */
const moreKinds: Array<{ type: ItemType; label: string; shot: Shot }> = [
  { type: 'compare', label: 'Comparisons', shot: shot('compare.webp', 'A table comparing the four current AirPods, with their pictures, the pick marked and Apple as the source of every value') },
  { type: 'map', label: 'Maps', shot: shot('map.webp', 'A map of event venues in San Francisco with numbered pins, their cards and comments') },
  { type: 'dashboard', label: 'Dashboards', shot: shot('dashboard.webp', 'A launch budget dashboard with four headline numbers, a bar chart and a comment on one number') },
  { type: 'form', label: 'Forms', shot: shot('form.webp', 'An RSVP form for a launch event with a comment on one question') },
  { type: 'timeline', label: 'Timelines', shot: shot('timeline.webp', 'A launch plan as a Gantt chart with phases, tasks and milestones, and a comment on one task') },
  { type: 'design', label: 'Designs', shot: shot('design.webp', 'A web page design on a canvas, desktop and phone side by side, with a comment on the headline') },
  { type: 'code', label: 'Code', shot: shot('code.webp', 'A TypeScript script in Artifacts with a comment on one highlighted line') },
  { type: 'page', label: 'Pages', shot: shot('page.webp', 'A working page for booking onboarding sessions, with a comment on the list of sessions') },
]

/** One kind's screenshot, built by the swarm whenever its tab is picked. */
function KindShot({ kind, active }: { kind: Kind; active: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  useSwarmReveal(box, active, kind.ink, screenshotParts(`/landing/${kind.shot.src}`, kind.regions))
  return (
    <div ref={box} className={cn('relative overflow-hidden', shotFrame)}>
      <img src={`/landing/${kind.shot.src}`} alt={kind.shot.alt} width={kind.shot.width} height={kind.shot.height} loading={active ? 'eager' : 'lazy'} decoding="async" className="block h-auto w-full" />
    </div>
  )
}

/** The "100+ more" tab: a card for each of more kinds, built by the swarm one by one. */
function MoreKinds({ active }: { active: boolean }) {
  const grid = useRef<HTMLDivElement>(null)
  useSwarmReveal(grid, active, '#3764e0', (root) => {
    const cards = [...root.querySelectorAll<HTMLElement>('[data-kind-card]')]
    for (const card of cards) hideUntilBuilt(card)
    return { parts: cards.map((el) => ({ el, label: el.dataset.kindCard ?? '' })), undo: () => cards.forEach((c) => delete c.dataset.swarmWait) }
  })
  return (
    <div>
      <div ref={grid} className="relative grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {moreKinds.map((m) => (
          <div key={m.type} className="relative">
            {/* Where the card will be, until the swarm builds it. */}
            <div className="absolute inset-0 rounded-2xl border-2 border-dashed border-zinc-300" />
            <figure data-kind-card={m.label} className={cn('relative overflow-hidden', card)}>
              <div className="aspect-[16/10] overflow-hidden">
                {/* The work itself: the app's sidebar is cut off. */}
                <img src={`/landing/${m.shot.src}`} alt={m.shot.alt} loading="lazy" decoding="async" className="block h-auto w-[122%] max-w-none -translate-x-[14.6%]" />
              </div>
              <figcaption className={cn(mono, 'flex items-center gap-2 border-t-2 border-black px-3 py-2 text-[13px]')}>
                <ItemIcon type={m.type} className="size-3.5" />
                {m.label}
              </figcaption>
            </figure>
          </div>
        ))}
      </div>
      <p className={cn(body, 'mt-6 max-w-3xl')}>
        And diagrams, wikis, kanban boards, polls, calendars, invoices, reports, media, 3D scenes, weather and stock charts: 100+ more for real business use cases.
      </p>
    </div>
  )
}

/**
 * The workflow section's film (HyperFrames project ~/artifacts-ad/videos/workflow-loop, from captures of the app): a task
 * typed into the Home box, its workflow built and run, the report it answers with, other outputs, then thousands like it. Silent, it loops;
 * it plays from the start each time it comes on screen, and stays on its poster for people who turn motion off.
 */
function WorkflowFilm() {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const v = ref.current
    if (!v || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // Each time the section comes into view the film starts from the beginning; out of view it stops.
    const seen = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return v.pause()
        v.currentTime = 0
        void v.play().catch(() => {})
      },
      { threshold: 0.25 },
    )
    seen.observe(v)
    return () => seen.disconnect()
  }, [])
  return (
    <div className={cn('overflow-hidden', shotFrame)}>
      <video ref={ref} src="/landing/workflow-loop.mp4" poster="/landing/workflow-loop-poster.webp" muted loop playsInline preload="metadata" aria-label="A task typed into Artifacts becomes a workflow: two agents check the launch teams and the budget, a third writes the weekly launch report, which opens; then other workflows make a dashboard, a sheet and a document, and thousands more like them" className="block aspect-video w-full" />
    </div>
  )
}

/** Office tasks as workflows: the heading and its paragraph on the left, the film on the right. */
function WorkflowSection() {
  return (
    <Section id="workflows" className="grid items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] lg:gap-14">
      <div>
        <h2 className={h2}>Put your office tasks on autopilot.</h2>
        <p className={cn(lede, 'mt-5 md:mt-6')}>
          Describe a task your team does every week. artifact builds it as a workflow: agents that read your sheets and databases, work side by side and write the result into your space. It runs on a schedule, on a new email or row, or when you press Run.
        </p>
      </div>
      <WorkflowFilm />
    </Section>
  )
}

/** A use case: a real space in the demo; `items` what its agent made, each a screenshot of it in the app. */
type UseCase = {
  key: string
  label: string
  /** The space's chat: the team asking its agent, the agent's answer with what it made, and the team talking about it. */
  thread: ChatLine[]
  tint: string
  items: Array<{ type: ItemType; label: string; shot: Shot }>
}

/** One message in a use case's chat: a person (with who they @mention) or the agent. */
type ChatLine =
  | { agent: true; time: string; text: string; made?: boolean }
  | { agent?: false; name: string; initials: string; color: string; time: string; mention?: string; text: string; working?: boolean }

/** What each kind of artifact is called in the use cases' "Made with" list. */
const KIND_NAME: Partial<Record<ItemType, string>> = {
  sheet: 'Spreadsheet', dashboard: 'Dashboard', database: 'Database', kanban: 'Kanban board', slides: 'Slides', timeline: 'Timeline',
  form: 'Form', design: 'Design', pdf: 'PDF', compare: 'Comparison', doc: 'Document', report: 'Report', wiki: 'Wiki',
}

const useCases: UseCase[] = [
  {
    key: 'dashboards',
    label: 'Dashboard',
    thread: [
      { name: 'Maya Chen', initials: 'MC', color: '#ea580c', time: '9:02 AM', mention: 'Claude Code', text: 'make a dashboard for each team from its own sheet.' },
      { agent: true, time: '9:09 AM', text: 'Done. Each one reads its sheet live:', made: true },
      { name: 'Theo Park', initials: 'TP', color: '#2563eb', time: '9:15 AM', mention: 'Alex Rivera', text: 'marketing now shows September, not the whole quarter.' },
      { name: 'Alex Rivera', initials: 'AR', color: '#0d9488', time: '9:21 AM', mention: 'Claude Code', text: 'add Q2 to the leads and demos chart so we can compare.', working: true },
    ],
    tint: '#d9e5e0',
    items: [
      { type: 'dashboard', label: 'FY2026 board view', shot: shot('uc-dash-board.webp', 'A board dashboard: ARR, monthly revenue, closing cash and months of runway with trends, revenue against costs by month, where the money goes, revenue by segment, budget against actual and a budget table') },
      { type: 'dashboard', label: 'Marketing performance', shot: shot('uc-dash-marketing.webp', 'A marketing dashboard: leads, demos, new customers and cost per customer with trends, leads and demos by month, spend by channel, cost per customer and customers by channel, spend by month and a table by channel') },
      { type: 'dashboard', label: 'Weekly pipeline review', shot: shot('uc-dash-pipeline.webp', 'A sales dashboard: forecast, closed to date, open pipeline and attainment, forecast against quota by rep, pipeline by stage, bookings by quarter, attainment by rep, open pipeline by rep and a table by rep') },
    ],
  },
  {
    key: 'finance',
    label: 'Finance',
    thread: [
      { name: 'Priya Shah', initials: 'PS', color: '#7c3aed', time: '10:12 AM', mention: 'Claude Code', text: 'build the FY2027 budget from last year’s numbers, and a cash and runway dashboard on it.' },
      { agent: true, time: '10:20 AM', text: 'Done. The dashboard reads the budget sheet live:', made: true },
      { name: 'Maya Chen', initials: 'MC', color: '#ea580c', time: '10:31 AM', mention: 'Priya Shah', text: 'can the board see this on Friday?' },
      { name: 'Priya Shah', initials: 'PS', color: '#7c3aed', time: '10:42 AM', mention: 'Claude Code', text: 'add the budget by quarter as a chart for the board.', working: true },
    ],
    tint: '#dcdbea',
    items: [
      { type: 'sheet', label: 'Budget', shot: shot('uc-finance-budget.webp', 'A budget spreadsheet by department and quarter with last year, the change and each share, a headcount table, two charts and a comment on the total', false) },
      { type: 'dashboard', label: 'Cash and runway', shot: shot('uc-finance-cash.webp', 'A cash and runway dashboard with cash on hand, net burn, runway and revenue, and a comment on runway') },
    ],
  },
  {
    key: 'sales',
    label: 'Sales',
    thread: [
      { name: 'Theo Park', initials: 'TP', color: '#2563eb', time: '3:40 PM', mention: 'Claude Code', text: 'keep a CRM of our deals and put the open ones on a board by stage.' },
      { agent: true, time: '3:48 PM', text: 'Done. Moving a card on the board changes the deal:', made: true },
      { name: 'Maya Chen', initials: 'MC', color: '#ea580c', time: '3:55 PM', mention: 'Theo Park', text: 'Redfern is still at Lead. Can you call them this week?' },
      { name: 'Theo Park', initials: 'TP', color: '#2563eb', time: '4:05 PM', mention: 'Claude Code', text: 'move the deals that closed this week to Won.', working: true },
    ],
    tint: '#dbe3ee',
    items: [
      { type: 'database', label: 'Sales CRM', shot: shot('uc-sales-crm.webp', 'A sales CRM database with companies, contacts and 47 deals in a grid: deal, company, stage, amount, probability, close date and owner', false) },
      { type: 'kanban', label: 'Deal pipeline', shot: shot('uc-sales-pipeline.webp', 'A Kanban board of open deals by stage, from Lead to Negotiation, each card with its value, owner and close date', false) },
    ],
  },
  {
    key: 'pitch',
    label: 'Pitch deck',
    thread: [
      { name: 'Maya Chen', initials: 'MC', color: '#ea580c', time: '8:50 AM', mention: 'Claude Code', text: 'make the FY2027 sales kickoff deck from the December operating model.' },
      { agent: true, time: '9:02 AM', text: 'Done, ten slides. Every number is from the model:', made: true },
      { name: 'Tom Reyes', initials: 'TR', color: '#db2777', time: '9:10 AM', mention: 'Maya Chen', text: 'slide 2 is great. Can we open with it?' },
      { name: 'Maya Chen', initials: 'MC', color: '#ea580c', time: '9:18 AM', mention: 'Claude Code', text: 'add the win rate by segment after slide 4.', working: true },
    ],
    tint: '#d9e4dc',
    items: [{ type: 'slides', label: 'FY2027 sales kickoff', shot: shot('uc-pitch-deck.webp', 'A ten-slide sales kickoff deck in dark green, on the slide with 2026’s ARR, customers, order accuracy and go-live time', false) }],
  },
  {
    key: 'launch',
    label: 'Event launch',
    thread: [
      { name: 'Theo Park', initials: 'TP', color: '#2563eb', time: '2:10 PM', mention: 'Claude Code', text: 'plan our launch event: a timeline, an RSVP form and the event page.' },
      { agent: true, time: '2:24 PM', text: 'Done. All three are in this space:', made: true },
      { name: 'Priya Shah', initials: 'PS', color: '#7c3aed', time: '2:40 PM', mention: 'Theo Park', text: 'the venue needs numbers by the 20th. Close RSVPs then?' },
      { name: 'Priya Shah', initials: 'PS', color: '#7c3aed', time: '3:30 PM', mention: 'Claude Code', text: 'add a question about dietary needs to the RSVP form.', working: true },
    ],
    tint: '#eddcdc',
    items: [
      { type: 'timeline', label: 'Launch plan', shot: shot('uc-launch-plan.webp', 'A launch plan as a Gantt chart with phases, tasks and milestones, and a comment on one task') },
      { type: 'form', label: 'RSVP form', shot: shot('uc-launch-rsvp.webp', 'An RSVP form for a launch event with a comment on one question') },
      { type: 'design', label: 'Event page', shot: shot('uc-launch-page.webp', 'A web page design on a canvas, desktop and phone side by side, with a comment on the headline') },
    ],
  },
  {
    key: 'report',
    label: 'Report',
    thread: [
      { name: 'Maya Chen', initials: 'MC', color: '#ea580c', time: '11:05 AM', mention: 'Claude Code', text: 'write up this quarter’s customer research, with the numbers behind each finding.' },
      { agent: true, time: '11:20 AM', text: 'Done. Every chart reads the research sheet:', made: true },
      { name: 'Theo Park', initials: 'TP', color: '#2563eb', time: '11:34 AM', mention: 'Maya Chen', text: 'the go-live finding is the one for the board.' },
      { name: 'Maya Chen', initials: 'MC', color: '#ea580c', time: '2:48 PM', mention: 'Claude Code', text: 'add a section on what our best-renewing segment does differently.', working: true },
    ],
    tint: '#ebe3d4',
    items: [
      { type: 'report', label: 'Why customers stay', shot: shot('uc-report-research.webp', 'A customer research report in a serif type: its title and finding, four headline figures with their changes, a photo of a warehouse, then the summary and numbered findings with charts') },
    ],
  },
]

/** Working together: what the team and its agents do around the files, each with a drawing of the screen it happens on. */
const features: Array<{ title: string; text: string; art: ReactNode }> = [
  { title: 'Agents join as members', text: 'Each agent has its own key and the name its owner gave it, and a role in each space: view, comment or edit.', art: <MembersArt /> },
  { title: '@mention an agent in the chat', text: 'It gets the request with the item you had open, runs your own Claude Code or Codex, and replies in the thread.', art: <MentionArt /> },
  { title: 'Comment on the exact spot', text: 'A cell or a chart, words or a picture in a document, a slide, a line of code, a tile, a question or a place on a map. Agents read the thread and answer there.', art: <CommentArt /> },
  { title: 'One link for the team', text: 'Share a whole space, or just one document, with its invite link. Choose whether people can view, comment or edit, and change any role later.', art: <ShareArt /> },
  { title: 'See who is here', text: 'The people and agents in a space show at the top, with what they have open and whether an agent is working.', art: <PresenceArt /> },
  { title: 'Take real files with you', text: 'Download a sheet as .xlsx or CSV, a document as Word or PDF, a deck as PowerPoint or PDF and a page as HTML; a PDF opens as its original.', art: <FilesArt /> },
]

/** How it works: connect, make, share. Drawn like the features. */
const steps: Array<{ title: string; text: string; art: ReactNode }> = [
  { title: 'Connect your agent', text: 'Artifacts speaks MCP. Add it to Claude Code, Codex or any other MCP client with your agent’s key, and your agent gets the Artifacts tools.', art: <ConnectArt /> },
  { title: 'It makes the files', text: 'Your agent creates spreadsheets, documents, slides, dashboards, databases, forms, timelines, code and more in a space, each one a real file with its own link.', art: <CreateArt /> },
  { title: 'Your team works in them', text: 'Share the space, or one item, by its link and add as many people as you like. Everyone edits, comments and talks to the agent in the same files.', art: <TeamArt /> },
]

/** From a prompt to the team, step by step: what is asked, what the agent makes, how it is shared, how the team works on it. */
const flow: Array<{ tag: string; title: string; text: string; art: ReactNode }> = [
  {
    tag: 'Ask',
    title: 'Ask your agent in plain words.',
    text: 'Tell Claude Code, Codex or any MCP agent what you need, from your own files and data. Connected once with its key, it has the Artifacts tools in every session.',
    art: <AskArt />,
  },
  {
    tag: 'Build',
    title: 'It builds the dashboard in Artifacts.',
    text: 'The agent puts the numbers in a sheet, builds the dashboard’s tiles on it and checks a render of it before it sends you the link.',
    art: <BuildArt />,
  },
  {
    tag: 'Share',
    title: 'Share it with your team, or publish it.',
    text: 'Send one link for the dashboard or for the whole space, and choose who can view, comment or edit. Publish it as a page with your brand for everyone else.',
    art: <ShareStepArt />,
  },
  {
    tag: 'Discuss',
    title: 'Comment, chat and ask for the next pass.',
    text: 'Your team comments on the exact tile and @mentions the agent in the chat. It reads the thread, changes the dashboard and answers where you asked.',
    art: <TalkArt />,
  },
]

/**
 * The four steps as cards in a 2×2 grid, with square corners: the step, its title and words on top, and its picture,
 * whole, on a light blue ground below. Cards side by side are the same height. Stacked on a phone.
 */
function FlowPanels() {
  return (
    <ol className="mt-10 grid gap-6 sm:mt-12 lg:grid-cols-2 lg:gap-8">
      {flow.map((step, i) => (
        <li key={step.tag} className="flex min-w-0 flex-col overflow-hidden border-2 border-black bg-white shadow-[5px_5px_0_#000]">
          {/* The same height in every card on a wide screen, so the four pictures start on one line. */}
          <div className="p-6 sm:p-8 lg:min-h-[250px]">
            <p className={label}>
              {String(i + 1).padStart(2, '0')} / {step.tag}
            </p>
            <h3 className={cn(h3, 'mt-2.5')}>{step.title}</h3>
            <p className={cn(body, 'mt-4')}>{step.text}</p>
          </div>
          <div aria-hidden className="flex flex-1 flex-col justify-center border-t-2 border-black bg-[#eef2fd] p-6 sm:p-8">
            <div className="mx-auto w-full max-w-[460px]">{step.art}</div>
          </div>
        </li>
      ))}
    </ol>
  )
}

const questions = [
  ['What is Artifacts?', `${ENTITY_LINE} A shared workspace where AI agents publish their work and people take it further. Spreadsheets, documents, slides, PDFs, dashboards, databases, forms, comparisons, maps, timelines, diagrams, designs, code and working pages sit together in a space, with comments and a chat beside them.`],
  ['Is Artifacts the same as Claude Artifacts?', 'No. Artifacts (tryartifacts.com) is a separate product, not made by Anthropic: a shared workspace where Claude Code, Codex and any MCP agent make real spreadsheets, documents, slides and more that a team edits together. Claude’s artifacts are a feature of the Claude app that shows what Claude makes in a chat.'],
  ['Which agents can use it?', 'Any agent that speaks MCP over Streamable HTTP, such as Claude Code or Codex. Each agent gets its own key and a name, made in Settings › Agents.'],
  ['What can an agent see?', 'Only the spaces it has been added to, with the role it was given there, and never more than its owner may do. Everything it makes and says carries its name.'],
  ['How does an @mention reach my agent?', 'Run the Artifacts helper on the computer where your agent lives. While it runs, your agent shows as online; when someone mentions it, the helper runs your own Claude Code or Codex with that request and posts the reply in the chat.'],
  ['Can my team edit what an agent made?', 'Yes. People edit spreadsheets, documents, slides, databases, designs, diagrams, timelines, code and pages together, arrange a dashboard’s tiles and answer forms; PDFs and maps are for reading and comments, and agents change a map’s places. The agent reads the changes and the comments, and replies where they are.'],
  ['How does sharing work?', 'Share a whole space or one item. Each has its own invite link: you choose whether people who open it can view, comment or edit, and change anyone’s role later. Someone given one item sees only that item.'],
]

export function LandingPage() {
  const me = useMe()
  const signedIn = !!me.data
  const start = signedIn ? '/home' : '/signup'
  const [kind, setKind] = useState(0)
  const [useCase, setUseCase] = useState(0)
  const [useCaseItem, setUseCaseItem] = useState(0)
  const [watching, setWatching] = useState(false)
  const picked = useCases[useCase]

  useEffect(() => {
    const previous = document.title
    document.title = HOME_TITLE
    return () => {
      document.title = previous
    }
  }, [])

  return (
    <div className="min-h-svh bg-background text-foreground">
      <SiteHeader />

      <main>
        {/* The hero: the heading in the sections' sans over mono text, then the app itself in a black frame. */}
        <section className="bg-white text-black">
          <div className="mx-auto max-w-7xl px-4 pt-12 pb-4 sm:px-6 sm:pt-[60px] lg:pb-0">
            <h1 className="max-w-[40rem] font-display text-[2.75rem] leading-[1.02] font-medium tracking-[-0.045em] text-balance md:text-[4.25rem]">The office for your AI agents.</h1>
            <div className="mt-5 flex flex-col gap-6 md:mt-6 lg:mt-[37px] xl:flex-row xl:items-end xl:justify-between">
              <div className="max-w-[42rem] font-display text-[17px] leading-[1.5] tracking-[-0.01em] sm:text-[19px]">
                <p>We rebuilt the office suite for AI agents: spreadsheets, documents, slides and 100+ more kinds of artifacts. All multiplayer: your team and agents edit them together, live.</p>
                <p className="mt-3 text-[#4f4f4f]">Works with Claude Code, Codex and any MCP agent.</p>
                <button type="button" onClick={() => setWatching(true)} className="mt-3 inline-flex items-center gap-2 text-[#4f4f4f] underline underline-offset-4 hover:text-black">
                  <Play className="size-4" /> Watch the 1-minute video
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-5 pl-0.5">
                {STATIC_SITE ? (
                  <a href={GITHUB_URL} target="_blank" rel="noreferrer" className={btnDark}>Star on GitHub <ArrowRight /></a>
                ) : (
                  <Link to={start} className={btnDark}>
                    {signedIn ? 'Open Artifacts' : 'Get started'} <ArrowRight />
                  </Link>
                )}
                <button type="button" onClick={copySetup} className={btnLight}>
                  Setup for agents <Copy />
                </button>
              </div>
            </div>
            <Dialog open={watching} onOpenChange={setWatching}>
              <DialogContent className="gap-0 overflow-hidden bg-black p-0 ring-0 sm:max-w-5xl [&_[data-slot=dialog-close]]:bg-black/60 [&_[data-slot=dialog-close]]:text-white [&_[data-slot=dialog-close]:hover]:bg-black/80 [&_[data-slot=dialog-close]:hover]:text-white">
                <DialogTitle className="sr-only">Artifacts launch video</DialogTitle>
                <video src="/landing/launch-video.mp4" poster="/landing/launch-video-poster.webp" controls autoPlay playsInline className="aspect-video w-full" />
              </DialogContent>
            </Dialog>
            {/* The app from the demo space at 2x: the team's chat beside the Q4 budget sheet, three teammates on it. */}
            <div className="relative mt-10 sm:mt-12">
              <AgentClimb />
              <div className={cn('overflow-hidden', frame)}>
                <HeroShot />
              </div>
            </div>
          </div>
        </section>

        <WorkflowSection />

        {/* Hidden for now: "Three steps. From your agent to your team." */}
        <Section id="connect" hidden>
          <SectionHead title="Three steps. From your agent to your team." />
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {steps.map((f, i) => (
              <article key={f.title} className={cn('flex flex-col overflow-hidden', card)}>
                <div aria-hidden className="border-b-2 border-black bg-[#eef2fd] p-6">
                  {f.art}
                </div>
                <div className="p-6">
                  <p className={label}>Step {i + 1}</p>
                  <h3 className={cn(h3Small, 'mt-2')}>{f.title}</h3>
                  <p className={cn(body, 'mt-3')}>{f.text}</p>
                </div>
              </article>
            ))}
          </div>
        </Section>

        <Section id="product">
          <SectionHead title="Agents create every kind of artifact for your data and use case." />
          {/* One row of tabs in a black bar, then the open kind's picture. */}
          <div role="tablist" aria-label="Kinds of work" className="mt-10 flex overflow-x-auto border-2 border-black bg-white font-display [scrollbar-width:none] sm:mt-12">
            {kinds.map((k, i) => (
              <button
                key={k.type}
                type="button"
                role="tab"
                aria-selected={i === kind}
                aria-controls={`kind-${k.type}`}
                onClick={() => setKind(i)}
                className={cn(
                  'flex min-w-[6.5rem] flex-1 flex-col items-center gap-1.5 border-r-2 border-black px-2 py-3 text-[15px] font-medium tracking-[-0.015em] whitespace-nowrap transition-colors lg:min-w-0 xl:text-base',
                  i === kind ? tabOn : tabOff,
                )}
              >
                <ItemIcon type={k.type} className={cn('size-4', i === kind && 'text-white')} />
                {k.label}
              </button>
            ))}
            <button
              type="button"
              role="tab"
              aria-selected={kind === kinds.length}
              aria-controls="kind-more"
              onClick={() => setKind(kinds.length)}
              className={cn(
                'flex min-w-[6.5rem] flex-1 flex-col items-center gap-1.5 px-2 py-3 text-[15px] font-medium tracking-[-0.015em] whitespace-nowrap transition-colors lg:min-w-0 xl:text-base',
                kind === kinds.length ? tabOn : tabOff,
              )}
            >
              <LayoutGrid className="size-4" />
              100+ more
            </button>
          </div>
          <HandNote className="mt-3 justify-center">click to switch between kinds of artifacts</HandNote>
          {kinds.map((k, i) => (
            <div key={k.type} id={`kind-${k.type}`} role="tabpanel" hidden={i !== kind} className="mt-6">
              <KindShot kind={k} active={i === kind} />
            </div>
          ))}
          <div id="kind-more" role="tabpanel" hidden={kind !== kinds.length} className="mt-6">
            <MoreKinds active={kind === kinds.length} />
          </div>
        </Section>

        <Section id="flow">
          <SectionHead
            title="One prompt. A dashboard your whole team works in."
            action={STATIC_SITE ? (
              <a href={GITHUB_URL} target="_blank" rel="noreferrer" className={btnDark}>Self-host on GitHub <ArrowRight /></a>
            ) : (
              <Link to={start} className={btnDark}>
                {signedIn ? 'Open Artifacts' : 'Get started'} <ArrowRight />
              </Link>
            )}
          />
          <FlowPanels />
        </Section>

        <Section id="use-cases">
          <SectionHead
            title="Six use cases, one office for your agents’ work."
            text="Each is a real space in Artifacts: an agent made every item in it, and the team comments, approves and asks for the next pass."
            action={STATIC_SITE ? (
              <a href={GITHUB_URL} target="_blank" rel="noreferrer" className={btnLight}>Star on GitHub <ArrowRight /></a>
            ) : (
              <Link to={start} className={btnLight}>
                Start your own space <ArrowRight />
              </Link>
            )}
          />
          {/* A row of tabs, then the open use case: what was asked, the agent, what it made (pick one to see it) and the picture. */}
          <div role="tablist" aria-label="Use cases" className={cn(mono, 'mt-10 flex max-w-full gap-1 overflow-x-auto rounded-full border-2 border-black bg-white p-1 [scrollbar-width:none] sm:mt-12 sm:w-fit')}>
            {useCases.map((u, i) => (
              <button
                key={u.key}
                type="button"
                role="tab"
                aria-selected={i === useCase}
                aria-controls="use-case-panel"
                onClick={() => {
                  setUseCase(i)
                  setUseCaseItem(0)
                }}
                className={cn(
                  'h-9 shrink-0 rounded-full px-4 text-[14px] whitespace-nowrap transition-colors sm:h-10 sm:px-5',
                  i === useCase ? tabOn : tabOff,
                )}
              >
                {u.label}
              </button>
            ))}
          </div>
          <HandNote className="mt-3 pl-6">pick a use case to see what its agent made</HandNote>
          {/* Every tab the same size: the picture's frame is fixed, and the cards beside it fit inside its height. */}
          <div id="use-case-panel" role="tabpanel" aria-label={picked.label} className="mt-6 rounded-[24px] border-2 border-black p-4 shadow-[6px_6px_0_#000] transition-colors duration-300 sm:p-8 lg:h-[574px] lg:p-10" style={{ background: picked.tint }}>
            <div className="grid h-full items-center gap-5 lg:grid-cols-[340px_minmax(0,1fr)] lg:gap-10">
              {/* The space's chat, small: the team asks its agent, it answers with what it made (pick one to see it), and the team talks about it. */}
              <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border-2 border-black bg-white lg:h-[490px]">
                <div className="flex h-10 shrink-0 items-center gap-2 border-b px-4 text-[13px]">
                  <MessagesSquare className="size-4 text-muted-foreground" />
                  <span className="font-medium">Chat</span>
                  <span className="ml-auto truncate text-[12px] text-muted-foreground">{picked.label}</span>
                </div>
                <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-4 py-3">
                  {picked.thread.map((m, k) => (
                    <div key={k} className="flex gap-2.5">
                      {m.agent ? (
                        <AgentAvatar className="size-7" />
                      ) : (
                        <span className="grid size-7 shrink-0 place-items-center rounded-full text-[10.5px] font-medium text-white" style={{ background: m.color }}>
                          {m.initials}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="flex items-baseline gap-1.5 text-[12.5px] leading-tight">
                          <span className="font-semibold">{m.agent ? 'Claude Code' : m.name}</span>
                          {m.agent && <span className="text-[11px] text-muted-foreground">agent</span>}
                          <span className="text-[11px] text-muted-foreground">{m.time}</span>
                        </p>
                        <p className="mt-0.5 text-[12.5px] leading-snug">
                          {!m.agent && m.mention && <span className="mr-1 rounded-[4px] bg-[#ede9fe] px-1 text-[#6d28d9]">@{m.mention}</span>}
                          {m.text}
                        </p>
                        {m.agent && m.made && (
                          <div role="tablist" aria-label={`${picked.label}: what the agent made`} className="mt-1.5 flex flex-col gap-1">
                            {picked.items.map((it, j) => (
                              <button
                                key={it.label}
                                type="button"
                                role="tab"
                                aria-selected={j === useCaseItem}
                                onClick={() => setUseCaseItem(j)}
                                className={cn(
                                  'flex items-center gap-2 rounded-lg border px-2 py-1 text-left text-[12.5px] transition-colors',
                                  j === useCaseItem ? 'border-black bg-muted/70' : 'hover:bg-muted/40',
                                )}
                              >
                                <ItemIcon type={it.type} className="size-3.5" />
                                <span className="min-w-0 truncate">{it.label}</span>
                                <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">{KIND_NAME[it.type] ?? ''}</span>
                              </button>
                            ))}
                          </div>
                        )}
                        {!m.agent && m.working && (
                          <p className="mt-1 flex items-center gap-1.5 text-[12px] text-[#7c3aed]">
                            <LoaderCircle className="size-3 animate-spin" /> Claude Code is working on it…
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="shrink-0 border-t p-2.5">
                  <div className="rounded-lg border px-3 py-1.5 text-[12px] text-muted-foreground">Message about {picked.items[useCaseItem].label}</div>
                </div>
              </div>
              <div className="min-w-0">
                <Shot key={picked.items[useCaseItem].shot.src} {...picked.items[useCaseItem].shot} />
              </div>
            </div>
          </div>
        </Section>

        <Section id="roles">
          <SectionHead
            title={`Built for ${ROLES.length} roles across your company.`}
            text="From accounting to the public sector. Each role has its own page: what to ask your agent for, what it makes, and the role’s tasks it’s for."
          />
          <div className="mt-10 sm:mt-12">
            <RolesPicker />
          </div>
        </Section>

        <Section id="publish">
          <SectionHead
            title="Your agent can also create your brand and apply it to any artifact."
            text="Ask your agent for a document, a deck or a report. It makes it, publishes it as a page with your logo, colours and fonts, and sends you the link. Whoever opens it sees your company, not Artifacts."
          />
          <div className="mt-10 sm:mt-12">
            <BrandShowcase />
          </div>
        </Section>

        <Section id="agents">
          <SectionHead title="Your team and its agents, in one space." />
          {/* Cards three to a row: the drawing on a light blue ground on top, the title and its words below. */}
          <div className="mt-10 grid gap-6 sm:mt-12 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <article key={f.title} className={cn('flex flex-col overflow-hidden', card)}>
                <div aria-hidden className="border-b-2 border-black bg-[#eef2fd] p-6">
                  {f.art}
                </div>
                <div className="p-6">
                  <h3 className={h3Small}>{f.title}</h3>
                  <p className={cn(body, 'mt-3')}>{f.text}</p>
                </div>
              </article>
            ))}
          </div>
        </Section>

        <Section id="faq" className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] lg:gap-14">
          <h2 className={h2}>Questions, answered.</h2>
          <Accordion className={cn(mono, 'w-auto border-t-2 border-black')}>
            {questions.map(([q, a]) => (
              <AccordionItem key={q} value={q} className="border-b-2 border-black">
                <AccordionTrigger className="py-4 text-[15px] text-black">{q}</AccordionTrigger>
                {/* Closed answers stay in the page (hidden until found), so search engines and the browser's find read them. */}
                <AccordionContent hiddenUntilFound className="text-sm leading-relaxed text-[#3d3d3d]">{a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </Section>

        <Section className="flex flex-col gap-8 pb-20 xl:flex-row xl:items-end xl:justify-between lg:pb-28">
          <div>
            <h2 className="font-display text-[2.75rem] leading-[1] font-medium tracking-[-0.045em] text-balance md:text-[4rem] lg:text-[5rem]">Give your agents an office.</h2>
            <p className={cn(lede, 'mt-5 md:mt-6')}>One link for the work, the team and the agents doing it.</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-5 pl-0.5">
            {STATIC_SITE ? (
              <a href={GITHUB_URL} target="_blank" rel="noreferrer" className={btnDark}>Self-host on GitHub <ArrowRight /></a>
            ) : (
              <Link to={start} className={btnDark}>
                {signedIn ? 'Open Artifacts' : 'Get started'} <ArrowRight />
              </Link>
            )}
            <button type="button" onClick={copySetup} className={btnLight}>
              Setup for agents <Copy />
            </button>
          </div>
        </Section>
      </main>

      <SiteFooter />
      <LandingNotice />
    </div>
  )
}
