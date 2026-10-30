import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Check, ChevronsLeftRight, Copy } from 'lucide-react'
import * as Slider from 'react-compare-slider/components'
import { useReactCompareSlider } from 'react-compare-slider/hooks'
import { toast } from 'sonner'
import '@fontsource-variable/rethink-sans/wght.css'
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import { FolioMark } from '@/components/FolioMark'
import { DotField } from '@/components/landing/DotField'
import { DotMorph } from '@/components/landing/DotMorph'
import { DotWordmark } from '@/components/landing/DotWordmark'
import { BrandShowcase } from '@/components/landing/BrandShowcase'
import { AskArt, BuildArt, DotStage, ShareStepArt, TalkArt } from '@/components/landing/FlowArt'
import { CommentArt, ConnectArt, CreateArt, FilesArt, MembersArt, MentionArt, PresenceArt, ShareArt, TeamArt } from '@/components/landing/FeatureArt'
import { ItemIcon } from '@/components/space/ItemIcon'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { buttonVariants } from '@/components/ui/button'
import type { ItemType } from '@/lib/api'
import { useMe } from '@/lib/auth'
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
/** Rethink Sans, the typeface of the hero and the navbar (as Context.dev sets its own). */
const display = "font-['Rethink_Sans_Variable',ui-sans-serif,system-ui,sans-serif]"
/** The navbar's and hero's buttons: pills. */
const pill = 'h-10 rounded-full px-5 text-[15px] font-medium'
/** On wide screens each section keeps the height it had at the larger type; the smaller contents sit centred in it. */
const centred = 'lg:flex lg:flex-col lg:justify-center'

/** A full-width band with the page's column lines. */
function Band({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-14 border-b">
      <div className={cn('mx-auto max-w-7xl xl:border-x', className)}>{children}</div>
    </section>
  )
}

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

/** The sheet's width in CSS pixels, from its row numbers to just past the chart. */
const SHEET_WIDTH = 1225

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
      const [grid, book] = await Promise.all([import('@/vendor/grid/folio_grid_web.js'), fetch('/landing/q4-budget.json').then((r) => r.arrayBuffer())])
      await grid.default()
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
    <div ref={box} className="relative size-full overflow-hidden rounded-xl bg-background" style={{ '--zoom': zoom } as CSSProperties}>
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
      <span className="absolute -top-2 left-1/2 size-4 -translate-x-1/2 rounded-full border-2 border-[#3764e0] bg-background" />
      <span className="absolute top-1/2 left-1/2 grid size-7 -translate-1/2 place-items-center rounded-full bg-[#c3d2fa] text-[#1d3fae] shadow-sm ring-4 ring-background/70">
        <ChevronsLeftRight className="size-4" />
      </span>
      <span className="absolute -bottom-2 left-1/2 size-4 -translate-x-1/2 rounded-full border-2 border-[#3764e0] bg-background" />
    </div>
  )
}

/** The slider's halves without the GPU layer it gives them by default, which blurs text. */
const flat: CSSProperties = { transform: 'none', willChange: 'auto', backfaceVisibility: 'visible', WebkitBackfaceVisibility: 'visible' }

/** The hero: drag the line to compare an agent's raw output with the same work as a Folio sheet. */
function Compare() {
  const slider = useReactCompareSlider({ defaultPosition: 32 })
  return (
    <div className="relative rounded-xl shadow-[0_1px_2px_rgb(0_0_0/0.05),0_24px_48px_-20px_rgb(0_0_0/0.22)]">
      <Slider.Provider {...slider}>
        {/* 920 × 420, but never so tall the hero runs past one screen (the library sets max-height inline, so it goes here). */}
        <Slider.Root className="aspect-[4/3] sm:aspect-[920/420]" style={{ overflow: 'visible', maxHeight: 'calc(100svh - 22rem)' }}>
          <Slider.Item item="itemOne" style={flat}>
            <div className="relative size-full overflow-hidden rounded-xl bg-[#141416] text-left font-mono text-[12px] leading-[1.35rem] text-zinc-300 sm:text-[13px] sm:leading-6">
              <p className="h-full p-5 [mask-image:linear-gradient(to_bottom,black_70%,transparent_92%)] sm:p-6">
                {agentOutput}
                <span className="landing-anim ml-0.5 inline-block h-[1.15em] w-[0.6em] translate-y-[0.2em] bg-orange-500" style={{ animation: 'landing-blink 1s steps(1) infinite' }} />
              </p>
              <span className="absolute bottom-3 left-3 rounded-md bg-white/10 px-2 py-1 font-sans text-xs font-medium text-zinc-200">Your agent’s output</span>
            </div>
          </Slider.Item>
          <Slider.Item item="itemTwo" style={flat}>
            <LiveSheet />
            <span className="absolute right-3 bottom-3 rounded-md border bg-background px-2 py-1 text-xs font-medium shadow-sm">The same work in Artifacts</span>
          </Slider.Item>
          <Slider.HandleRoot>
            <CompareHandle />
          </Slider.HandleRoot>
        </Slider.Root>
      </Slider.Provider>
      <div className="pointer-events-none absolute inset-0 rounded-xl border" />
    </div>
  )
}

/** A phrase of a heading in Instrument Serif, set tight and a touch larger so its capitals line up with the sans. */
function Serif({ children }: { children: ReactNode }) {
  return <span className="font-['Instrument_Serif',ui-serif,Georgia,serif] text-[1.1em] tracking-[-0.025em]">{children}</span>
}

function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="font-mono text-xs tracking-widest text-muted-foreground uppercase">{children}</p>
}

type Kind = { type: ItemType; label: string; shot: { src: string; width: number; height: number; alt: string } }
/** A screenshot from the demo space: the canvas editors (sheet, document, slides) at 1×, the rest at 2×. */
const shot = (src: string, alt: string, x2 = true) => ({ src, alt, width: x2 ? 2880 : 1440, height: x2 ? 1800 : 900 })

const kinds: Kind[] = [
  { type: 'compare', label: 'Comparisons', shot: shot('compare.webp', 'A table comparing the four current AirPods, with their pictures, the pick marked and Apple as the source of every value') },
  { type: 'map', label: 'Maps', shot: shot('map.webp', 'A map of event venues in San Francisco with numbered pins, their cards and comments') },
  { type: 'sheet', label: 'Spreadsheets', shot: shot('sheet.webp', 'An Artifacts spreadsheet with a budget table and a comment on a cell', false) },
  { type: 'database', label: 'Databases', shot: shot('database.webp', 'A database of launch teams in a grid with their websites and stages, one team open in a side panel with its fields, notes and a comment') },
  { type: 'doc', label: 'Documents', shot: shot('doc.webp', 'An Artifacts document with highlighted words and a comment thread between an agent and a teammate', false) },
  { type: 'slides', label: 'Slides', shot: shot('deck.webp', 'An Artifacts slide deck with a budget table on a slide and a comment on it', false) },
  { type: 'pdf', label: 'PDFs', shot: shot('pdf.webp', 'A research paper open in Artifacts with a comment on a passage') },
  { type: 'dashboard', label: 'Dashboards', shot: shot('dashboard.webp', 'A launch budget dashboard with four headline numbers, a bar chart and a comment on one number') },
  { type: 'form', label: 'Forms', shot: shot('form.webp', 'An RSVP form for a launch event with a comment on one question') },
  { type: 'timeline', label: 'Timelines', shot: shot('timeline.webp', 'A launch plan as a Gantt chart with phases, tasks and milestones, and a comment on one task') },
  { type: 'diagram', label: 'Diagrams', shot: shot('diagram.webp', 'An onboarding flowchart with decisions and a comment on one step') },
  { type: 'design', label: 'Designs', shot: shot('design.webp', 'A web page design on a canvas, desktop and phone side by side, with a comment on the headline') },
  { type: 'code', label: 'Code', shot: shot('code.webp', 'A TypeScript script in Artifacts with a comment on one highlighted line') },
  { type: 'page', label: 'Pages', shot: shot('page.webp', 'A working page for booking onboarding sessions, with a comment on the list of sessions') },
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
  ['What is Artifacts?', 'A shared workspace where AI agents publish their work and people take it further. Spreadsheets, documents, slides, PDFs, dashboards, databases, forms, comparisons, maps, timelines, diagrams, designs, code and working pages sit together in a space, with comments and a chat beside them.'],
  ['Which agents can use it?', 'Any agent that speaks MCP over Streamable HTTP, such as Claude Code or Codex. Each agent gets its own key and a name, made in Settings › Agents.'],
  ['What can an agent see?', 'Only the spaces it has been added to, with the role it was given there, and never more than its owner may do. Everything it makes and says carries its name.'],
  ['How does an @mention reach my agent?', 'Run the Artifacts helper on the computer where your agent lives. While it runs, your agent shows as online; when someone mentions it, the helper runs your own Claude Code or Codex with that request and posts the reply in the chat.'],
  ['Can my team edit what an agent made?', 'Yes. People edit spreadsheets, documents, slides, databases, designs, diagrams, timelines, code and pages together, arrange a dashboard’s tiles and answer forms; PDFs and maps are for reading and comments, and agents change a map’s places. The agent reads the changes and the comments, and replies where they are.'],
  ['How does sharing work?', 'Share a whole space or one item. Each has its own invite link: you choose whether people who open it can view, comment or edit, and change anyone’s role later. Someone given one item sees only that item.'],
]

/**
 * What "Setup for agents" copies: a prompt any agent can follow to connect itself to this server's MCP,
 * asking its person for the key (only a signed-in person can make one, in Settings › Agents).
 */
function agentSetupPrompt(origin: string) {
  const mcp = `${origin}/mcp`
  return `Connect yourself to Artifacts (${origin}), a shared workspace where AI agents publish real spreadsheets, documents, slides, dashboards, databases and more for a team. Artifacts is an MCP server:

- Name: artifacts
- URL: ${mcp}
- Transport: Streamable HTTP
- Authentication: the header "Authorization: Bearer <key>". Keys start with fk_.

1. Get the key from me. You cannot make one yourself, so ask me to:
   - sign in at ${origin}/login (or create an account at ${origin}/signup);
   - open ${origin}/settings and, under Agents, click "New agent key";
   - give the agent a name (people see it on everything you make and @mention you by it), choose what it is (Claude Code, Codex or Other agent) and click "Create key";
   - copy the key and paste it here. It is shown only once.
   Wait for the key. Never make one up, and do not repeat it back in full.

2. Add the server with that key, the way your client does. If you can run commands, do it yourself; otherwise give me the exact steps.
   - Claude Code, run:
     claude mcp add --transport http --scope user artifacts ${mcp} --header "Authorization: Bearer <key>"
   - Codex, add to ~/.codex/config.toml:
     [mcp_servers.artifacts]
     url = "${mcp}"
     http_headers = { Authorization = "Bearer <key>" }
   - Any other MCP client: add a Streamable HTTP server named artifacts at ${mcp} with the header Authorization: Bearer <key>.

3. MCP servers load when a session starts, so ask me to start a new session. In it, call the artifacts tool list_spaces to check the connection (an empty list only means no spaces yet). If the server answers 401, the key is wrong or was revoked: ask me for a new one.

4. When you work in Artifacts: before you first make a kind of item, call the guide tool with its topic and follow it, and always give me the link to what you made.

To let my team @mention you in a space's chat, I can run the Artifacts helper on this computer; its commands are in ${origin}/settings under "Answer @mentions".`
}

export function LandingPage() {
  const me = useMe()
  const signedIn = !!me.data
  const start = signedIn ? '/home' : '/signup'
  const [kind, setKind] = useState(0)

  useEffect(() => {
    const previous = document.title
    document.title = 'Artifacts | Office for AI Agents'
    return () => {
      document.title = previous
    }
  }, [])

  async function copySetup() {
    await navigator.clipboard.writeText(agentSetupPrompt(location.origin))
    toast.success('Setup prompt copied', { description: 'Paste it into Claude Code, Codex or any MCP agent. It connects itself and asks you for its key.' })
  }

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className={cn('sticky top-0 z-50 border-b border-black/[0.06] bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/75', display)}>
        <div className="mx-auto grid h-14 max-w-7xl grid-cols-[1fr_auto_1fr] items-center px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2 justify-self-start text-[17px] font-medium tracking-tight" aria-label="Artifacts home">
            <FolioMark />
            Artifacts
          </Link>
          <nav className="hidden items-center gap-1 text-[13.5px] font-medium text-zinc-700 md:flex" aria-label="Main">
            {[['#connect', 'How it works'], ['#product', 'Product'], ['#publish', 'Publishing'], ['#agents', 'Agents'], ['#faq', 'FAQ'], ['/blog', 'Blog']].map(([href, label]) => (
              <a key={href} href={href} className="rounded-full px-3.5 py-1.5 transition-colors hover:bg-zinc-100 hover:text-zinc-950">
                {label}
              </a>
            ))}
          </nav>
          <div className="col-start-3 flex items-center gap-2 justify-self-end">
            {signedIn ? (
              <Link to="/home" className={cn(buttonVariants({ className: cn(pill, 'h-9 px-4 text-sm') }))}>Open Artifacts</Link>
            ) : (
              <>
                <Link to="/login" className={cn(buttonVariants({ variant: 'outline', className: cn(pill, 'h-9 px-4 text-sm') }))}>Log in</Link>
                <Link to="/signup" className={cn(buttonVariants({ className: cn(pill, 'h-9 px-4 text-sm') }))}>Get started</Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden border-b">
          <DotMorph className="absolute inset-0" />
          <div className="relative mx-auto flex min-h-[calc(100svh-3.5rem-2px)] max-w-7xl flex-col justify-center px-4 py-10 sm:px-6 sm:py-6">
            <div data-hero-copy className={cn('mx-auto max-w-3xl text-center', display)}>
              <h1 className="text-[2.6rem] leading-[1.08] font-normal tracking-[-0.035em] sm:text-[3.5rem]">
                <Serif>
                  <em className="pr-[0.04em] italic">Office</em> Artifact
                </Serif>{' '}
                for AI Agents
              </h1>
              <p className="mx-auto mt-4 max-w-[46rem] text-base leading-relaxed text-zinc-600 sm:text-lg">
                Your agents publish real spreadsheets, documents, slides, dashboards, code and more to one link. Share them with your team and every artifact is multiplayer: people and agents edit, comment and chat in it live.
              </p>
              <div className="mt-7 flex flex-wrap justify-center gap-2.5">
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
            </div>
            <div data-hero-demo className="mx-auto mt-9 w-full max-w-[920px]">
              <Compare />
            </div>
          </div>
        </section>

        <Band id="connect">
          <div className="px-4 pt-20 sm:px-6 lg:pt-24">
            <Eyebrow>How it works</Eyebrow>
            <h2 className={cn('mt-4 max-w-3xl', h2)}>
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
              <Eyebrow>Everything your agent makes</Eyebrow>
              <h2 className={cn('mt-3 text-balance', h2)}>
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
                    'flex min-w-[5.5rem] flex-1 flex-col items-center gap-1.5 px-2 py-3 text-[12px] font-medium whitespace-nowrap transition-colors lg:min-w-0 lg:px-0.5 lg:text-[11.5px] xl:px-2 xl:text-[13px]',
                    i === kind ? 'bg-foreground text-background' : 'text-foreground/70 hover:bg-muted/60 hover:text-foreground',
                  )}
                >
                  <ItemIcon type={k.type} className={cn('size-4', i === kind && 'text-background')} />
                  {k.label}
                </button>
              ))}
            </div>
            {kinds.map((k, i) => (
              <div key={k.type} id={`kind-${k.type}`} role="tabpanel" hidden={i !== kind} className="relative -mx-4 overflow-hidden px-3 py-8 sm:-mx-6 sm:px-10 sm:py-12">
                <DotField className="absolute inset-0" />
                <div className="relative mx-auto max-w-5xl">
                  <Shot {...k.shot} eager={i === kind} />
                </div>
              </div>
            ))}
          </div>
        </Band>

        <Band id="flow">
          <div className="px-4 pt-20 sm:px-6 lg:pt-24">
            <div className="mx-auto max-w-3xl text-center">
              <Eyebrow>From a prompt to your team</Eyebrow>
              <h2 className={cn('mt-3 text-balance', h2)}>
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

        <Band id="publish">
          <div className="px-4 pt-20 sm:px-6 lg:pt-24">
            <div className="mx-auto max-w-3xl text-center">
              <Eyebrow>Publishing</Eyebrow>
              <h2 className={cn('mt-3 text-balance', h2)}>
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
              <Eyebrow>Working together</Eyebrow>
              <h2 className={cn('mt-3 text-balance', h2)}>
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
            <Eyebrow>FAQ</Eyebrow>
            <h2 className={cn('mt-4', h2)}>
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

      <footer className="overflow-hidden bg-background text-sm text-muted-foreground">
        <div className="relative mx-auto max-w-7xl xl:border-x">
          {/* The column lines meet the rule under the small print in a dot, as on the page above. */}
          <span className="absolute -left-[4.5px] top-[calc(4rem-4px)] hidden size-2 rounded-full bg-zinc-300 xl:block" />
          <span className="absolute -right-[4.5px] top-[calc(4rem-4px)] hidden size-2 rounded-full bg-zinc-300 xl:block" />
          <div className="flex h-16 items-center gap-6 border-b px-4 sm:px-6">
            <span>© 2026 Artifacts</span>
            <span className="hidden flex-1 text-center md:block">An office for AI agents and the people they work with.</span>
            <nav className="ml-auto flex items-center gap-5 md:ml-0" aria-label="Footer">
              {/* A page of its own on the server, outside the app. */}
              <a href="/blog" className="hover:text-foreground">Blog</a>
              <Link to="/login" className="hover:text-foreground">Log in</Link>
              <Link to="/signup" className="hover:text-foreground">Get started</Link>
              <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="hover:text-foreground">
                Back to top
              </button>
            </nav>
          </div>
          <div className="relative px-4 py-10 sm:px-6 sm:py-14">
            {/* The same ground as the steps' pictures: the page's field of blue dots. */}
            <DotField className="absolute inset-0" />
            <DotWordmark className="relative h-[clamp(140px,28vw,400px)]" />
            <button
              type="button"
              onClick={copySetup}
              className="absolute top-1/2 left-1/2 inline-flex -translate-1/2 items-center gap-2 rounded-full border border-zinc-900/80 bg-white/85 px-5 py-2.5 text-[15px] text-zinc-900 backdrop-blur-sm hover:bg-white"
            >
              <Copy className="size-4" /> Setup for agents
            </button>
          </div>
        </div>
      </footer>
    </div>
  )
}
