import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Check, ChevronsLeftRight, Copy, LayoutGrid, LoaderCircle, MessagesSquare, Play } from 'lucide-react'
import * as Slider from 'react-compare-slider/components'
import { useReactCompareSlider } from 'react-compare-slider/hooks'
import '@fontsource-variable/rethink-sans/wght.css'
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import { DotField } from '@/components/landing/DotField'
import { type Region, screenshotParts, useSwarmReveal } from '@/components/landing/SwarmReveal'
import { DotMorph } from '@/components/landing/DotMorph'
import { BrandShowcase } from '@/components/landing/BrandShowcase'
import { RolesPicker } from '@/components/landing/RolesPicker'
import { Band, copySetup, display, pill, Serif, SiteFooter, SiteHeader } from '@/components/landing/SiteChrome'
import { AskArt, BuildArt, DotStage, ShareStepArt, TalkArt } from '@/components/landing/FlowArt'
import { CommentArt, ConnectArt, CreateArt, FilesArt, MembersArt, MentionArt, PresenceArt, ShareArt, TeamArt } from '@/components/landing/FeatureArt'
import { AgentAvatar } from '@/components/space/AgentAvatar'
import { ItemIcon } from '@/components/space/ItemIcon'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { buttonVariants } from '@/components/ui/button'
import { LandingNotice } from '@/components/NoticeCard'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import type { ItemType } from '@/lib/api'
import { hideUntilBuilt } from '@/lib/agentSwarm'
import { addSheetFonts, fetchSheetFonts } from '@/lib/sheetFonts'
import { useMe } from '@/lib/auth'
import { ROLES } from '@/lib/roles'
import { ENTITY_LINE, HOME_TITLE } from '@/lib/site'
import { cn } from '@/lib/utils'

/** Every two-column section splits here (words left, picture right), so its line runs straight down the page. */
const split = 'lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]'

/** Type and button sizes the sections share: a step smaller than the space they sit in, so they read zoomed out. */
const h2 = "font-['Rethink_Sans_Variable',ui-sans-serif,system-ui,sans-serif] text-[2rem] leading-[1.1] font-normal tracking-[-0.035em] sm:text-[2.6rem]"
/** The cards' titles, in the headings' sans. */
const h3 = "font-['Rethink_Sans_Variable',ui-sans-serif,system-ui,sans-serif] text-[1.35rem] leading-snug font-normal tracking-[-0.025em]"
const cta = 'h-9 px-3.5 text-sm'
/** The four steps' titles: between the sections' headings and the cards' titles. */
const h3Step = "font-['Rethink_Sans_Variable',ui-sans-serif,system-ui,sans-serif] text-[1.75rem] leading-[1.12] font-normal tracking-[-0.03em] sm:text-[2.1rem]"
/** On wide screens each section keeps the height it had at the larger type; the smaller contents sit centred in it. */
const centred = 'lg:flex lg:flex-col lg:justify-center'

/** Screenshots of the real app (a demo space), in /public/landing. */
function Shot({ src, alt, width, height, className, eager }: { src: string; alt: string; width: number; height: number; className?: string; eager?: boolean }) {
  return (
    <div className={cn('overflow-hidden rounded-xl border bg-background shadow-[0_1px_2px_rgb(0_0_0/0.05),0_24px_48px_-20px_rgb(0_0_0/0.22)]', className)}>
      <img src={`/landing/${src}`} alt={alt} width={width} height={height} loading={eager ? 'eager' : 'lazy'} decoding="async" className="block h-auto w-full" />
    </div>
  )
}

/** What an agent prints in its terminal: the same numbers as the Q4 budget sheet on the other side. */
const agentOutput =
  'Here is the Q4 marketing budget by channel, plan against actual. Paid search spent $21,350 of a $22,000 plan, $650 under (97.0% of plan); in Q3 it spent $18,400. Events spent $13,150 of $12,000, $1,150 over (109.6%), most of it the $1,000 venue deposit for 4 December; Q3 was $9,600. Content spent $7,420 of $8,000, $580 under (92.8%); Q3 was $6,200. Partnerships spent $6,100 of $6,500, $400 under (93.8%); Q3 was $4,800. Community spent $4,980 of $4,500, $480 over (110.7%); Q3 was $3,100. Design and brand spent $5,730 of $6,000, $270 under (95.5%); Q3 was $5,400. In total Q4 spent $58,730 of the $59,000 plan, $270 under (99.5%), against $47,500 in Q3. Two lines are over plan, Events and Community; everything else is under. I’ve put it in an Artifacts sheet with a variance column and a chart of plan against actual, and shared the link with the team.'

/** GridCraft's WebAssembly with its fonts, started once per page however often the hero mounts. */
let gridModule: Promise<typeof import('@/vendor/grid/folio_grid_web.js')> | null = null
const loadGrid = () =>
  (gridModule ??= Promise.all([import('@/vendor/grid/folio_grid_web.js'), fetchSheetFonts()]).then(async ([grid]) => {
    await grid.default()
    await addSheetFonts((role, bytes) => grid.GridSheet.addFont(role, bytes))
    return grid
  }))

/** The sheet's width in CSS pixels, from its row numbers to just past the chart (GridCraft's quiet look draws a sheet pixel as a CSS pixel). */
const SHEET_WIDTH = 1540

/**
 * The Q4 budget from the demo space, drawn by the same GridCraft engine as a sheet in Folio, read-only.
 * On wider screens it is zoomed so the table and its chart fill the frame's width; on phones, the table.
 * The engine sizes its canvas by layout, not by the transform, so it stays sharp. Its WebAssembly loads
 * after the page has drawn.
 */
function LiveSheet() {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [zoom, setZoom] = useState(0.8)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  useEffect(() => {
    let disposed = false
    let sheet: { destroy: () => void } | null = null
    void (async () => {
      const [grid, book] = await Promise.all([loadGrid(), fetch('/landing/q4-budget.json').then((r) => r.arrayBuffer())])
      if (disposed || !canvas.current) return
      const s = new grid.GridSheet()
      sheet = s
      s.setReadOnly(true)
      await s.start(canvas.current)
      if (disposed) return
      s.load(new Uint8Array(book))
      setState('ready')
    })().catch(() => !disposed && setState('failed'))
    return () => {
      disposed = true
      sheet?.destroy()
    }
  }, [])
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setZoom(el.clientWidth < 600 ? 0.55 : el.clientWidth / SHEET_WIDTH))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={box} className="relative size-full overflow-hidden bg-white" style={{ '--zoom': zoom } as CSSProperties}>
      {/* Only to look at: inert, so the engine can't take the keyboard from the page. */}
      <div inert className="pointer-events-none absolute top-0 left-0 h-[calc(100%/var(--zoom))] w-[calc(100%/var(--zoom))] origin-top-left scale-(--zoom)">
        <canvas ref={canvas} tabIndex={-1} aria-hidden className="block size-full" />
      </div>
      {state !== 'ready' && (
        <div className="absolute inset-0 grid place-items-center bg-background text-sm text-muted-foreground">
          {state === 'loading' ? 'Opening the Q4 budget…' : 'The spreadsheet could not load here.'}
        </div>
      )}
    </div>
  )
}

/** The divider: a line with a ring at each end and a grip in the middle. */
function CompareHandle() {
  return (
    <div className="pointer-events-auto relative h-full w-0.5 cursor-ew-resize bg-[#3764e0]">
      <span className="absolute top-1.5 left-1/2 size-4 -translate-x-1/2 rounded-full border-2 border-[#3764e0] bg-background" />
      <span className="absolute top-1/2 left-1/2 grid size-7 -translate-1/2 place-items-center rounded-full bg-[#c3d2fa] text-[#1d3fae] shadow-sm ring-4 ring-background/70">
        <ChevronsLeftRight className="size-4" />
      </span>
      <span className="absolute bottom-1.5 left-1/2 size-4 -translate-x-1/2 rounded-full border-2 border-[#3764e0] bg-background" />
    </div>
  )
}

/** The slider's halves without the GPU layer it gives them by default, which blurs text. */
const flat: CSSProperties = { transform: 'none', willChange: 'auto', backfaceVisibility: 'visible', WebkitBackfaceVisibility: 'visible' }

/**
 * The hero's picture, in a card with the file's name: drag the line to compare an agent's raw output
 * with the same work as an Artifacts sheet (the real engine, read-only).
 */
function HeroSheet() {
  const slider = useReactCompareSlider({ defaultPosition: 32 })
  return (
    <figure className="overflow-hidden rounded-2xl border bg-white text-left shadow-[0_1px_2px_rgb(0_0_0/0.04),0_28px_56px_-28px_rgb(0_0_0/0.25)]">
      <Slider.Provider {...slider}>
        <Slider.Root className="aspect-[4/3] sm:aspect-[980/450]" style={{ minHeight: '18rem' }}>
          <Slider.Item item="itemOne" style={flat}>
            <div className="relative size-full overflow-hidden bg-[#141416] text-left font-mono text-[12px] leading-[1.35rem] text-zinc-300 sm:text-[13px] sm:leading-6">
              <p className="h-full p-5 [mask-image:linear-gradient(to_bottom,black_70%,transparent_92%)] sm:p-6">
                {agentOutput}
                <span className="landing-anim ml-0.5 inline-block h-[1.15em] w-[0.6em] translate-y-[0.2em] bg-orange-500" style={{ animation: 'landing-blink 1s steps(1) infinite' }} />
              </p>
              <span className="absolute bottom-3 left-3 rounded-md bg-white/10 px-2 py-1 font-sans text-xs font-medium text-zinc-200">Your agent’s output</span>
            </div>
          </Slider.Item>
          <Slider.Item item="itemTwo" style={flat}>
            {/* The Artifacts side has the file's name over the sheet; the terminal has none. */}
            <div className="flex size-full flex-col">
              <figcaption className="flex h-12 shrink-0 items-center justify-end gap-2.5 border-b bg-white px-4 text-[15px] text-foreground sm:px-5">
                <ItemIcon type="sheet" className="size-4" />
                <span className="truncate">Q4 marketing budget</span>
              </figcaption>
              <div className="relative min-h-0 flex-1">
                <LiveSheet />
              </div>
            </div>
            <span className="absolute right-3 bottom-3 rounded-md border bg-background px-2 py-1 text-xs font-medium shadow-sm">The same work in Artifacts</span>
          </Slider.Item>
          <Slider.HandleRoot>
            <CompareHandle />
          </Slider.HandleRoot>
        </Slider.Root>
      </Slider.Provider>
    </figure>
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
    label: 'Documents',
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
    label: 'Spreadsheets',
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
  const frame = useRef<HTMLDivElement>(null)
  useSwarmReveal(frame, active, kind.ink, screenshotParts(`/landing/${kind.shot.src}`, kind.regions))
  return (
    <div ref={frame} className="relative overflow-hidden rounded-xl border bg-background shadow-[0_1px_2px_rgb(0_0_0/0.05),0_24px_48px_-20px_rgb(0_0_0/0.22)]">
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
            <div className="absolute inset-0 rounded-xl border border-dashed border-zinc-300" />
            <figure data-kind-card={m.label} className="relative overflow-hidden rounded-xl border bg-background shadow-[0_1px_2px_rgb(0_0_0/0.05),0_12px_28px_-14px_rgb(0_0_0/0.2)]">
              <div className="aspect-[16/10] overflow-hidden">
                {/* The work itself: the app's sidebar is cut off. */}
                <img src={`/landing/${m.shot.src}`} alt={m.shot.alt} loading="lazy" decoding="async" className="block h-auto w-[122%] max-w-none -translate-x-[14.6%]" />
              </div>
              <figcaption className="flex items-center gap-2 border-t px-3 py-2 text-[13px] font-medium">
                <ItemIcon type={m.type} className="size-3.5" />
                {m.label}
              </figcaption>
            </figure>
          </div>
        ))}
      </div>
      <p className="mx-auto mt-6 max-w-2xl text-center text-[15px] text-pretty text-muted-foreground">
        And diagrams, wikis, kanban boards, polls, calendars, invoices, reports, media, 3D scenes, weather and stock charts: 100+ more for real business use cases.
      </p>
    </div>
  )
}

/**
 * The workflow section's film (HyperFrames project ~/artifacts-ad/videos/workflow-loop, from captures of the app): a task
 * typed into the Home box, its workflow built and run, the report it answers with, other outputs, then thousands like it. Silent, it loops;
 * it plays while on screen, and stays on its poster for people who turn motion off.
 */
function WorkflowFilm() {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const v = ref.current
    if (!v || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const seen = new IntersectionObserver(([e]) => (e?.isIntersecting ? void v.play().catch(() => {}) : v.pause()), { threshold: 0.25 })
    seen.observe(v)
    return () => seen.disconnect()
  }, [])
  return (
    <div className="overflow-hidden rounded-xl border bg-background shadow-[0_1px_2px_rgb(0_0_0/0.05),0_24px_48px_-20px_rgb(0_0_0/0.22)]">
      <video ref={ref} src="/landing/workflow-loop.mp4" poster="/landing/workflow-loop-poster.webp" muted loop playsInline preload="metadata" aria-label="A task typed into Artifacts becomes a workflow: two agents check the launch teams and the budget, a third writes the weekly launch report, which opens; then other workflows make a dashboard, a sheet and a document, and thousands more like them" className="block aspect-video w-full" />
    </div>
  )
}

/** Office tasks as workflows: the heading and its paragraph on the left, the film on the right. */
function WorkflowSection() {
  return (
    <Band id="workflows" className={cn('grid', split)}>
      <div className={cn('px-4 pt-20 sm:px-6 lg:border-r lg:py-24 lg:pr-10', centred)}>
        <h2 className={cn('text-balance', h2)}>
          Put your office tasks on{' '}
          <Serif>
            <em className="pr-[0.04em] italic">autopilot.</em>
          </Serif>
        </h2>
        <p className="mt-5 text-[15px] leading-relaxed text-pretty text-muted-foreground">
          Describe a task your team does every week. artifact builds it as a workflow: agents that read your sheets and databases, work side by side and write the result into your space. It runs on a schedule, on a new email or row, or when you press Run.
        </p>
      </div>
      <div className="relative overflow-hidden px-3 py-8 sm:px-8 sm:py-12 lg:flex lg:items-center lg:py-16">
        <DotField className="absolute inset-0" />
        <div className="relative w-full">
          <WorkflowFilm />
        </div>
      </div>
    </Band>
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
const flow: Array<{ tag: string; title: ReactNode; text: string; points: string[]; art: ReactNode }> = [
  {
    tag: 'Ask',
    title: (
      <>
        Ask your agent in{' '}
        <Serif>
          <em className="pr-[0.04em] italic">plain</em>
        </Serif>{' '}
        words.
      </>
    ),
    text: 'Tell Claude Code, Codex or any MCP agent what you need, from your own files and data. Connected once with its key, it has the Artifacts tools in every session.',
    points: ['Claude Code, Codex or any MCP client', 'Your files, your data, your words', 'Connect once with your agent’s key'],
    art: <AskArt />,
  },
  {
    tag: 'Build',
    title: (
      <>
        It builds the dashboard{' '}
        <Serif>
          <em className="pr-[0.04em] italic">in</em>
        </Serif>{' '}
        Artifacts.
      </>
    ),
    text: 'The agent puts the numbers in a sheet, builds the dashboard’s tiles on it and checks a render of it before it sends you the link.',
    points: ['A real sheet holds the numbers', 'Headline numbers, charts and tables as tiles', 'Checked before it reaches you'],
    art: <BuildArt />,
  },
  {
    tag: 'Share',
    title: (
      <>
        Share it with your team, or{' '}
        <Serif>
          <em className="pr-[0.04em] italic">publish</em>
        </Serif>{' '}
        it.
      </>
    ),
    text: 'Send one link for the dashboard or for the whole space, and choose who can view, comment or edit. Publish it as a page with your brand for everyone else.',
    points: ['One invite link, per item or per space', 'View, comment or edit, person by person', 'Publish as a page with your brand'],
    art: <ShareStepArt />,
  },
  {
    tag: 'Discuss',
    title: (
      <>
        Comment, chat and ask for the{' '}
        <Serif>
          <em className="pr-[0.04em] italic">next</em>
        </Serif>{' '}
        pass.
      </>
    ),
    text: 'Your team comments on the exact tile and @mentions the agent in the chat. It reads the thread, changes the dashboard and answers where you asked.',
    points: ['Comment on a tile, a cell or a line', '@mention the agent in the chat', 'Changes show live for everyone'],
    art: <TalkArt />,
  },
]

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
        <section className="relative overflow-hidden border-b">
          <DotMorph className="absolute inset-0" />
          <div className="relative mx-auto flex min-h-[calc(100svh-3.5rem-2px)] max-w-7xl flex-col justify-center px-4 py-10 sm:px-6 sm:py-6">
            <div data-hero-copy className="mx-auto max-w-3xl text-center">
              <h1 className="font-['Instrument_Serif',ui-serif,Georgia,serif] text-[3.1rem] leading-[1.02] font-normal tracking-[-0.02em] sm:text-[4.6rem]">The office for your AI agents.</h1>
              <p className={cn('mx-auto mt-4 max-w-[40rem] text-base leading-relaxed text-zinc-600 sm:text-[17px]', display)}>
                We rebuilt the office suite for AI agents: spreadsheets, documents, slides and 100+ more kinds of artifacts. All multiplayer: your team and agents edit them together, live.
              </p>
              <p className={cn('mx-auto mt-2.5 max-w-[46rem] text-sm text-zinc-500 sm:text-[15px]', display)}>Works with Claude Code, Codex and any MCP agent.</p>
              <div className={cn('mt-6 flex flex-wrap items-center justify-center gap-2.5', display)}>
                <Link to={start} className={cn(buttonVariants({ size: 'lg', className: pill }))}>
                  {signedIn ? 'Open Artifacts' : 'Get started'} <ArrowRight />
                </Link>
                <button type="button" onClick={copySetup} className={cn(buttonVariants({ size: 'lg', variant: 'outline', className: pill }))}>
                  Setup for agents <Copy />
                </button>
                <button type="button" onClick={() => setWatching(true)} className="inline-flex h-10 items-center gap-1.5 px-2 text-[15px] text-zinc-500 underline-offset-4 hover:text-foreground hover:underline">
                  <Play className="size-4" /> Watch the 1-minute video
                </button>
              </div>
              <Dialog open={watching} onOpenChange={setWatching}>
                <DialogContent className="gap-0 overflow-hidden bg-black p-0 ring-0 sm:max-w-5xl [&_[data-slot=dialog-close]]:bg-black/60 [&_[data-slot=dialog-close]]:text-white [&_[data-slot=dialog-close]:hover]:bg-black/80 [&_[data-slot=dialog-close]:hover]:text-white">
                  <DialogTitle className="sr-only">Artifacts launch video</DialogTitle>
                  <video src="/landing/launch-video.mp4" poster="/landing/launch-video-poster.webp" controls autoPlay playsInline className="aspect-video w-full" />
                </DialogContent>
              </Dialog>
            </div>
            {/* Narrower on a short screen, so the whole split view shows with the words above it. */}
            <div data-hero-demo className="mx-auto mt-6 w-full" style={{ maxWidth: 'min(980px, calc((100svh - 27rem) * 980 / 450))' }}>
              <HeroSheet />
            </div>
          </div>
        </section>

        <WorkflowSection />

        {/* Hidden for now: "Three steps. From your agent to your team." */}
        <Band id="connect" hidden>
          <div className="px-4 pt-20 sm:px-6 lg:pt-24">
            <h2 className={cn('max-w-3xl', h2)}>
              <Serif>
                <em className="pr-[0.04em] italic">Three</em> steps.
              </Serif>{' '}
              <span className="text-muted-foreground">From your agent to your team.</span>
            </h2>
          </div>
          <div className="grid gap-3 px-4 pt-12 pb-20 sm:px-6 md:grid-cols-3 lg:pb-24">
            {steps.map((f, i) => (
              <div key={f.title} className="min-w-0 rounded-[18px] bg-[#eef2fd] p-1.5">
                <article className="flex h-full flex-col rounded-xl border border-[#dfe6fb] bg-background p-6 lg:p-7">
                  <p className="font-mono text-xs tracking-widest text-[#3764e0] uppercase">Step {i + 1}</p>
                  <h3 className={cn('mt-2', h3)}>{f.title}</h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
                  <div className="mt-auto pt-8" aria-hidden>
                    {f.art}
                  </div>
                </article>
              </div>
            ))}
          </div>
        </Band>

        <Band id="product">
          <div className="px-4 pt-20 sm:px-6 lg:pt-24">
            <div className="mx-auto max-w-3xl text-center">
              <h2 className={cn('text-balance', h2)}>
                Agents create{' '}
                <Serif>
                  <em className="pr-[0.04em] italic">every</em>
                </Serif>{' '}
                kind of artifact for your data and use case.
              </h2>
            </div>
            {/* One row of tabs from edge to edge of the section, split by the page's own lines. */}
            <div role="tablist" aria-label="Kinds of work" className="-mx-4 mt-10 flex divide-x overflow-x-auto border-y [scrollbar-width:none] sm:-mx-6">
              {kinds.map((k, i) => (
                <button
                  key={k.type}
                  type="button"
                  role="tab"
                  aria-selected={i === kind}
                  aria-controls={`kind-${k.type}`}
                  onClick={() => setKind(i)}
                  className={cn(
                    'flex min-w-[6.5rem] flex-1 flex-col items-center gap-1.5 px-2 py-3 text-[12px] font-medium whitespace-nowrap transition-colors lg:min-w-0 xl:text-[13px]',
                    i === kind ? 'bg-foreground text-background' : 'text-foreground/70 hover:bg-muted/60 hover:text-foreground',
                  )}
                >
                  <ItemIcon type={k.type} className={cn('size-4', i === kind && 'text-background')} />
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
                  'flex min-w-[6.5rem] flex-1 flex-col items-center gap-1.5 px-2 py-3 text-[12px] font-medium whitespace-nowrap transition-colors lg:min-w-0 xl:text-[13px]',
                  kind === kinds.length ? 'bg-foreground text-background' : 'text-foreground/70 hover:bg-muted/60 hover:text-foreground',
                )}
              >
                <LayoutGrid className="size-4" />
                100+ more
              </button>
            </div>
            {kinds.map((k, i) => (
              <div key={k.type} id={`kind-${k.type}`} role="tabpanel" hidden={i !== kind} className="relative -mx-4 overflow-hidden px-3 py-8 sm:-mx-6 sm:px-10 sm:py-12">
                <DotField className="absolute inset-0" />
                <div className="relative mx-auto max-w-5xl">
                  <KindShot kind={k} active={i === kind} />
                </div>
              </div>
            ))}
            <div id="kind-more" role="tabpanel" hidden={kind !== kinds.length} className="relative -mx-4 overflow-hidden px-3 py-8 sm:-mx-6 sm:px-10 sm:py-12">
              <DotField className="absolute inset-0" />
              <div className="relative mx-auto max-w-5xl">
                <MoreKinds active={kind === kinds.length} />
              </div>
            </div>
          </div>
        </Band>

        <Band id="flow">
          <div className="px-4 pt-20 sm:px-6 lg:pt-24">
            <div className="mx-auto max-w-3xl text-center">
              <h2 className={cn('text-balance', h2)}>
                One prompt. A dashboard your{' '}
                <Serif>
                  <em className="pr-[0.04em] italic">whole</em>
                </Serif>{' '}
                team works in.
              </h2>
            </div>
          </div>
          {/* Each step a dashed box, words beside the picture; its number sits outside it on alternate sides, joined by a line to the box above. */}
          <ol className="space-y-16 px-4 pt-14 pb-20 sm:px-6 lg:pb-24">
            {flow.map((step, i) => {
              const left = i % 2 === 0
              const number = String(i + 1).padStart(2, '0')
              return (
                <li key={step.tag} className={cn('relative', left ? 'lg:pl-28' : 'lg:pr-28')}>
                  <div aria-hidden className={cn('absolute inset-y-0 hidden w-28 lg:block', left ? 'left-0' : 'right-0')}>
                    {i > 0 && <span className="absolute -top-16 bottom-1/2 left-1/2 w-px -translate-x-1/2 bg-zinc-300" />}
                    <span className={cn('absolute top-1/2 h-px bg-zinc-300', left ? 'right-0 left-1/2' : 'right-1/2 left-0')} />
                    <span className="absolute top-1/2 left-1/2 -translate-1/2 bg-zinc-950 px-3.5 py-2 font-mono text-sm text-white">{number}</span>
                  </div>
                  <div className="grid items-center gap-8 border border-dashed border-zinc-300 p-4 sm:p-6 lg:grid-cols-2 lg:gap-10 lg:p-7">
                    <div className="min-w-0 lg:pl-5">
                      <p className="flex items-center gap-2">
                        <span className="bg-zinc-950 px-2 py-1 font-mono text-xs text-white lg:hidden">{number}</span>
                        <span className="bg-zinc-100 px-2.5 py-1 text-sm">{step.tag}</span>
                      </p>
                      <h3 className={cn('mt-5', h3Step)}>{step.title}</h3>
                      <p className="mt-4 text-[15px] leading-relaxed text-pretty text-muted-foreground">{step.text}</p>
                      <ul className="mt-7 space-y-2.5">
                        {step.points.map((p) => (
                          <li key={p} className="flex items-center gap-3 border border-dashed border-zinc-300 bg-zinc-50 px-4 py-3 text-[15px]">
                            <Check className="size-4 shrink-0" />
                            {p}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <DotStage>{step.art}</DotStage>
                  </div>
                </li>
              )
            })}
          </ol>
        </Band>

        <Band id="use-cases">
          <div className="px-4 pt-20 sm:px-6 lg:pt-24">
            <div className="mx-auto max-w-3xl text-center">
              <h2 className={cn('text-balance', h2)}>
                Six use cases,{' '}
                <Serif>
                  <em className="pr-[0.04em] italic">one</em>
                </Serif>{' '}
                office for your agents’ work.
              </h2>
              <p className="mx-auto mt-5 max-w-2xl text-[15px] leading-relaxed text-pretty text-muted-foreground">
                Each is a real space in Artifacts: an agent made every item in it, and the team comments, approves and asks for the next pass.
              </p>
            </div>
          </div>
          {/* A row of tabs, then the open use case: what was asked, the agent, what it made (pick one to see it) and the picture. */}
          <div className="px-4 pt-10 pb-20 sm:px-6 lg:pb-24">
            <div className="flex justify-center">
              <div role="tablist" aria-label="Use cases" className="flex max-w-full gap-1 overflow-x-auto rounded-2xl bg-[#f1f1ef] p-1.5 [scrollbar-width:none]">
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
                      'h-10 shrink-0 rounded-xl px-4 text-[14px] whitespace-nowrap transition-colors sm:h-11 sm:px-5 sm:text-[15px]',
                      display,
                      i === useCase ? 'bg-white text-foreground shadow-[0_1px_2px_rgb(0_0_0/0.08),0_1px_6px_rgb(0_0_0/0.04)]' : 'text-foreground/60 hover:text-foreground',
                    )}
                  >
                    {u.label}
                  </button>
                ))}
              </div>
            </div>
            {/* Every tab the same size: the picture's frame is fixed, and the cards beside it fit inside its height. */}
            <div id="use-case-panel" role="tabpanel" aria-label={picked.label} className="mt-6 rounded-[28px] p-4 transition-colors duration-300 sm:p-8 lg:h-[570px] lg:p-10" style={{ background: picked.tint }}>
              <div className="grid h-full items-center gap-5 lg:grid-cols-[340px_minmax(0,1fr)] lg:gap-10">
                {/* The space's chat, small: the team asks its agent, it answers with what it made (pick one to see it), and the team talks about it. */}
                <div className={cn('flex min-w-0 flex-col overflow-hidden rounded-2xl bg-white shadow-[0_1px_2px_rgb(0_0_0/0.06),0_16px_36px_-18px_rgb(0_0_0/0.3)] lg:h-[490px]', display)}>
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
                                    j === useCaseItem ? 'border-foreground/30 bg-muted/70' : 'hover:bg-muted/40',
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
            <div className="mt-6 flex justify-center">
              <Link to={start} className={cn('inline-flex items-center gap-1.5 text-[15px] font-medium hover:underline', display)}>
                Start your own space <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
        </Band>

        <Band id="roles">
          <div className="px-4 pt-20 sm:px-6 lg:pt-24">
            <div className="max-w-3xl">
              <h2 className={cn('text-balance', h2)}>
                Built for{' '}
                <Serif>
                  <em className="pr-[0.04em] italic">{ROLES.length}</em>
                </Serif>{' '}
                roles across your company.
              </h2>
              <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-pretty text-muted-foreground">
                <span className="font-medium text-foreground">From accounting to the public sector.</span> Each role has its own page: what to ask your agent for, what it makes, and the role’s tasks it’s for.
              </p>
            </div>
          </div>
          <div className="px-4 pt-10 pb-20 sm:px-6 lg:pb-24">
            <RolesPicker />
          </div>
        </Band>

        <Band id="publish">
          <div className="px-4 pt-20 sm:px-6 lg:pt-24">
            <div className="mx-auto max-w-3xl text-center">
              <h2 className={cn('text-balance', h2)}>
                Your agent can also create your{' '}
                <Serif>
                  <em className="pr-[0.04em] italic">brand</em>
                </Serif>{' '}
                and apply it to any artifact.
              </h2>
              <p className="mx-auto mt-5 max-w-2xl text-[15px] leading-relaxed text-pretty text-muted-foreground">
                Ask your agent for a document, a deck or a report. It makes it, publishes it as a page with your logo, colours and fonts, and sends you the link. Whoever opens it sees your company, not Artifacts.
              </p>
            </div>
          </div>
          <div className="relative mt-12 overflow-hidden border-t px-3 py-8 sm:px-10 sm:py-10">
            <DotField className="absolute inset-0" />
            <div className="relative mx-auto max-w-6xl">
              <BrandShowcase />
            </div>
          </div>
        </Band>

        <Band id="agents">
          <div className="px-4 pt-20 sm:px-6 lg:pt-24">
            <div className="mx-auto max-w-3xl text-center">
              <h2 className={cn('text-balance', h2)}>
                Your team and its agents, in{' '}
                <Serif>
                  <em className="pr-[0.04em] italic">one</em> space.
                </Serif>
              </h2>
            </div>
          </div>
          {/* Cards three to a row: the title and one line on top, the drawing in its panel below. */}
          <div className="grid gap-3 px-4 pt-12 pb-20 sm:grid-cols-2 sm:px-6 lg:grid-cols-3 lg:pb-24">
            {features.map((f) => (
              <div key={f.title} className="rounded-[18px] bg-[#eef2fd] p-1.5">
                <article className="flex h-full flex-col rounded-xl border border-[#dfe6fb] bg-background p-6 lg:p-7">
                  <h3 className={h3}>{f.title}</h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
                  <div className="mt-auto pt-8" aria-hidden>
                    {f.art}
                  </div>
                </article>
              </div>
            ))}
          </div>
        </Band>

        <Band id="faq" className={cn('grid lg:min-h-[538px]', split)}>
          <div className={cn('px-4 pt-20 sm:px-6 lg:border-r lg:py-24', centred)}>
            <h2 className={cn(h2)}>
              <Serif>
                <em className="pr-[0.04em] italic">Questions,</em>
              </Serif>{' '}
              answered.
            </h2>
          </div>
          <Accordion className="mx-4 mt-10 mb-20 w-auto border-t sm:mx-6 lg:mx-12 lg:my-24 lg:self-center">
            {questions.map(([q, a]) => (
              <AccordionItem key={q} value={q}>
                <AccordionTrigger className="py-3.5 text-sm">{q}</AccordionTrigger>
                {/* Closed answers stay in the page (hidden until found), so search engines and the browser's find read them. */}
                <AccordionContent hiddenUntilFound className="text-sm leading-relaxed text-muted-foreground">{a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </Band>

        <Band className="relative overflow-hidden">
          <DotField className="absolute inset-0" />
          <div className={cn('relative px-4 py-24 text-center sm:px-6 lg:min-h-[383px]', centred)}>
            <h2 className={cn(h2, 'sm:text-[3rem]')}>
              Give your agents an{' '}
              <Serif>
                <em className="pr-[0.04em] italic">office.</em>
              </Serif>
            </h2>
            <p className="mx-auto mt-5 max-w-xl text-base font-medium">
              <span className="box-decoration-clone bg-background/90 px-2">One link for the work, the team and the agents doing it.</span>
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-2.5">
              <Link to={start} className={cn(buttonVariants({ size: 'lg', className: cta }))}>
                {signedIn ? 'Open Artifacts' : 'Get started'} <ArrowRight />
              </Link>
              <button type="button" onClick={copySetup} className={cn(buttonVariants({ size: 'lg', variant: 'outline', className: cta }))}>
                Setup for agents <Copy />
              </button>
            </div>
          </div>
        </Band>
      </main>

      <SiteFooter />
      <LandingNotice />
    </div>
  )
}
