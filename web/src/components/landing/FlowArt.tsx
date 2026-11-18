/**
 * The landing page's four steps from a prompt to a team: the request typed in Claude Code, the agent
 * building the dashboard in Artifacts, the share dialog, and the comments and chat around it. Each is a
 * picture of the screen it happens on, in the app's words and the demo space's Q4 budget, one window each with square
 * corners. Only the first moves: the request is typed once, when it comes into view; the others are still.
 */
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react'
import { ChevronDown, Copy, CornerDownRight, LayoutDashboard, Link2, MessageSquare, MessagesSquare, Sparkles, X } from 'lucide-react'
import { AgentAvatar } from '@/components/space/AgentAvatar'
import { ItemIcon } from '@/components/space/ItemIcon'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'
import { DotField } from './DotField'
import { BLUE, BLUE_SOFT } from './theme'

/**
 * Whether a picture has come into view: 'idle' until it is near (so the page's static copy and people
 * who ask for less motion see it whole), 'armed' just before it shows, 'play' once it is in view.
 */
type Stage = 'idle' | 'armed' | 'play'

function useStage<T extends Element>() {
  const ref = useRef<T>(null)
  const [stage, setStage] = useState<Stage>('idle')
  useEffect(() => {
    const el = ref.current
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const near = new IntersectionObserver(([e]) => e.isIntersecting && setStage((s) => (s === 'idle' ? 'armed' : s)), { rootMargin: '0px 0px 40% 0px' })
    const seen = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        setStage('play')
        near.disconnect()
        seen.disconnect()
      },
      { threshold: 0.5 },
    )
    near.observe(el)
    seen.observe(el)
    return () => {
      near.disconnect()
      seen.disconnect()
    }
  }, [])
  return [ref, stage] as const
}

/** The picture's ground: the page's own field of blue dots (as in the hero), with the picture's cards on top. */
export function DotStage({ children }: { children: ReactNode }) {
  return (
    <div className="relative grid min-w-0 grid-cols-1 place-items-center bg-white px-4 py-10 sm:px-12 sm:py-14 lg:aspect-square lg:px-[9%] lg:py-10">
      <DotField className="absolute inset-0" />
      <div className="relative flex w-full max-w-[460px] flex-col gap-2.5">{children}</div>
    </div>
  )
}

/** A window: white, the landing page's black outline, square corners. */
function Card({ className, style, children }: { className?: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <div className={cn('min-w-0 border-2 border-black bg-white text-[12.5px] text-zinc-900', className)} style={style}>
      {children}
    </div>
  )
}

const prompt = 'Build a dashboard of the Q4 marketing budget in budget.xlsx: spend against plan by channel. Put it in Artifacts and share it with the team.'

/** Claude Code's colours in a dark terminal: its text, the dimmed lines, the rules around the prompt, its cursor. */
const TERM = { bg: '#262626', text: '#e8e8e8', dim: '#8c8c8c', rule: '#5c5c5c', cursor: '#d4d4d4', done: '#4eba65' }

/** A terminal running Claude Code. */
function Terminal({ className, style, children }: { className?: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <Card className={cn('space-y-3 px-4 py-3.5 font-mono text-[11.5px] leading-[1.15rem]', className)} style={{ background: TERM.bg, color: TERM.text, ...style }}>
      {children}
    </Card>
  )
}

/** What Claude says: a dot, then its words. */
function Said({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) {
  return (
    <p className={cn('flex gap-2', className)} style={style}>
      <span>●</span>
      <span className="min-w-0">{children}</span>
    </p>
  )
}

/** 01 Ask: the request typed at Claude Code's prompt, a letter at a time. */
export function AskArt() {
  const [ref, stage] = useStage<HTMLDivElement>()
  const [typed, setTyped] = useState(prompt.length)
  useEffect(() => {
    if (stage === 'armed') setTyped(0)
    if (stage !== 'play') return
    setTyped(0)
    const timer = setInterval(() => setTyped((n) => (n >= prompt.length ? n : n + 1)), 32)
    return () => clearInterval(timer)
  }, [stage])
  return (
    <div ref={ref}>
      <Terminal>
        <div className="space-y-1">
          <p className="pl-4" style={{ color: TERM.dim }}>
            Read <b className="font-semibold">1</b> file
          </p>
          <Said>budget.xlsx is the Q4 marketing budget: six channels, plan and actual. Events and Community are over plan.</Said>
        </div>
        <div className="pt-2">
          <p className="sr-only">{prompt}</p>
          <p aria-hidden className="flex min-h-[4.6rem] gap-2 border-y py-1.5 sm:min-h-[3.45rem]" style={{ borderColor: TERM.rule }}>
            <span className="font-semibold">❯</span>
            <span className="min-w-0">
              {prompt.slice(0, typed)}
              <span className="landing-anim inline-block h-[1.1em] w-[0.6em] translate-y-[0.2em]" style={{ background: TERM.cursor, animation: 'landing-blink 1s steps(1) infinite' }} />
            </span>
          </p>
          <p className="mt-1.5 pl-1" style={{ color: TERM.dim }}>
            ? for shortcuts
          </p>
        </div>
      </Terminal>
    </div>
  )
}

/** The Q4 budget by channel, as in the demo space's sheet. */
const channels: Array<[string, number, number]> = [
  ['Paid search', 21350, 22000],
  ['Events', 13150, 12000],
  ['Content', 7420, 8000],
  ['Partnerships', 6100, 6500],
  ['Design and brand', 5730, 6000],
  ['Community', 4980, 4500],
]

/** The agent's calls to Artifacts that made the dashboard, as Claude Code prints each tool and its result. */
const calls: Array<[string, string]> = [
  ['create_sheet', 'Sheet made: 6 channels, plan and actual'],
  ['create_dashboard', "Dashboard made: 4 tiles on 'Budget'!A1:C7"],
  ['render_dashboard', 'Rendered; every tile is readable'],
]

/** 02 Build: the dashboard the agent made, whole, with its calls to Artifacts under it. */
export function BuildArt() {
  return (
    <Card>
      <div className="flex items-center gap-1.5 border-b px-3.5 py-2.5 text-[12.5px] font-medium">
        <LayoutDashboard className="size-3.5 text-teal-600" /> Q4 marketing budget
      </div>
      <div className="p-3.5">
        <div className="grid grid-cols-3 gap-1.5">
          {[
            ['Spent', '$58,730'],
            ['Plan', '$59,000'],
            ['Of plan', '99.5%'],
          ].map(([name, value]) => (
            <div key={name} className="border px-2.5 py-2">
              <p className="text-[10.5px] text-zinc-500">{name}</p>
              <p className="mt-0.5 text-[15px] font-semibold tracking-tight tabular-nums">{value}</p>
            </div>
          ))}
        </div>
        <div className="mt-1.5 border px-2.5 py-2">
          <div className="flex items-center justify-between text-[10.5px] text-zinc-500">
            <span>Spend against plan</span>
            <span className="flex items-center gap-2.5">
              <span className="flex items-center gap-1"><span className="size-1.5" style={{ background: BLUE }} />Actual</span>
              <span className="flex items-center gap-1"><span className="size-1.5" style={{ background: BLUE_SOFT }} />Plan</span>
            </span>
          </div>
          <div className="mt-2 space-y-1.5">
            {channels.map(([name, actual, plan]) => (
              <div key={name} className="grid grid-cols-[5.5rem_1fr] items-center gap-2 text-[10.5px]">
                <span className="truncate text-zinc-600">{name}</span>
                <div className="space-y-px">
                  <div className="h-1.5" style={{ width: `${(actual / 22000) * 100}%`, background: BLUE }} />
                  <div className="h-1.5" style={{ width: `${(plan / 22000) * 100}%`, background: BLUE_SOFT }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="space-y-1 border-t-2 border-black px-3.5 py-2.5 font-mono text-[10.5px] leading-4" style={{ background: TERM.bg, color: TERM.text }}>
        {calls.map(([tool, result]) => (
          <p key={tool} className="flex gap-2">
            <span style={{ color: TERM.done }}>●</span>
            <span className="min-w-0">
              <b className="font-semibold">{tool}</b> <span style={{ color: TERM.dim }}>⎿ {result}</span>
            </span>
          </p>
        ))}
      </div>
    </Card>
  )
}

/** A role picker, drawn closed. */
function Role({ children }: { children: ReactNode }) {
  return (
    <span className="flex w-[7.4rem] shrink-0 items-center justify-between border px-2 py-1 text-[11.5px]">
      {children}
      <ChevronDown className="size-3 text-zinc-400" />
    </span>
  )
}

/** 03 Share: the share dialog for the dashboard, whole: the link, the people, and its page on the web. */
export function ShareStepArt() {
  return (
    <Card>
      <div className="flex items-start justify-between px-4 pt-3.5">
        <div>
          <p className="text-[14px] font-semibold">Share</p>
          <p className="mt-0.5 text-[12px] text-zinc-500">Q4 marketing budget</p>
        </div>
        <X className="size-3.5 text-zinc-400" />
      </div>
      <div className="mt-3 flex gap-4 border-b px-4 text-[12px]">
        <span className="border-b-2 border-zinc-900 pb-1.5 font-medium">This dashboard</span>
        <span className="pb-1.5 text-zinc-500">Whole space</span>
      </div>
      <div className="space-y-2.5 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
            <Link2 className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12.5px] font-medium">Anyone with the link</p>
            <p className="truncate text-[11px] text-zinc-500">Signs in and gets only this dashboard.</p>
          </div>
          <Role>Can comment</Role>
        </div>
        <p className="pt-1 text-[11px] font-medium text-zinc-500">People with only this dashboard · 2</p>
        {[
          ['TP', 'Theo Park', 'theo@northwind.co', THEO, 'Can edit'],
          ['AL', 'Ana López', 'ana@northwind.co', ANA, 'Can comment'],
        ].map(([initials, name, email, color, role]) => (
          <div key={name} className="flex items-center gap-2.5">
            <PersonFace initials={initials} color={color} chat />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-medium">{name}</p>
              <p className="truncate text-[11px] text-zinc-500">{email}</p>
            </div>
            <Role>{role}</Role>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2.5 border-t px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-medium">Published</p>
          <p className="truncate text-[11px] text-zinc-500">tryartifacts.com/p/q4-marketing-budget</p>
        </div>
        <span className="flex h-4 w-7 shrink-0 items-center justify-end rounded-full p-0.5" style={{ background: BLUE }}>
          <span className="size-3 rounded-full bg-white" />
        </span>
      </div>
      <div className="flex items-center justify-between border-t bg-muted/40 px-4 py-2.5">
        <span className="flex items-center gap-1.5 border px-2.5 py-1 text-[11.5px] font-medium">
          <Copy className="size-3" /> Copy link
        </span>
        <span className="bg-zinc-900 px-3 py-1 text-[11.5px] font-medium text-white">Done</span>
      </div>
    </Card>
  )
}

/** Member colours, as the server gave them to the demo space's people (auth.ts). */
const THEO = '#2563eb'
const MAYA = '#ea580c'
const ANA = '#16a34a'

/** A person's face in a comment (size-6) or the chat (size-8), as the app draws it. */
function PersonFace({ initials, color, chat }: { initials: string; color: string; chat?: boolean }) {
  return (
    <Avatar className={chat ? 'size-8' : 'size-6'}>
      <AvatarFallback className={chat ? 'text-[11px] font-medium' : 'text-[10px] font-medium'} style={{ background: color, color: 'white' }}>
        {initials}
      </AvatarFallback>
    </Avatar>
  )
}

/** One message in the Team chat, as ChatPanel draws it: the face, what it answers, the name and time, the words. */
function TeamLine({ face, who, sub, when, quote, children }: { face: ReactNode; who: string; sub?: string; when: string; quote?: [string, string]; children: ReactNode }) {
  return (
    <div className="mt-2 flex gap-2.5 px-1.5 py-1 first:mt-0">
      <div className="w-8 shrink-0">{face}</div>
      <div className="min-w-0 flex-1">
        {quote && (
          <div className="mb-0.5 flex min-w-0 items-center gap-1 text-[12px] text-ink-3">
            <CornerDownRight className="size-3 shrink-0" />
            <span className="shrink-0 font-medium">{quote[0]}</span>
            <span className="truncate">{quote[1]}</span>
          </div>
        )}
        <div className="flex items-baseline gap-1.5">
          <span className="text-[13px] font-medium text-ink">{who}</span>
          {sub && <span className="text-[11.5px] text-ink-3">{sub}</span>}
          <span className="text-[11px] text-ink-3 tabular-nums">{when}</span>
        </div>
        <div className="text-[13px] leading-[1.625] break-words text-ink">{children}</div>
      </div>
    </div>
  )
}

/** An @mention in a message (MessageBody): violet for an agent. */
function Mention({ children }: { children: ReactNode }) {
  return <span className="rounded bg-violet-100 px-0.5 font-medium text-violet-800">{children}</span>
}

/**
 * 04 Discuss: the Team chat about the dashboard, a small copy of the app's (SidePanel's tabs, ChatPanel's messages,
 * ChatComposer's box): Theo posts the invoice, Maya @mentions Claude, and Claude answers her with the dashboard.
 */
export function TalkArt() {
  return (
    <Card className="bui bg-surface text-ink">
      <div className="flex items-center gap-4 border-b bg-muted/20 px-3">
        <span className="flex h-11 items-center gap-1.5 px-1 text-[13px] font-medium text-muted-foreground [&>svg]:size-4">
          <Sparkles /> Agent
        </span>
        <span className="relative flex h-11 items-center gap-1.5 px-1 text-[13px] font-medium text-foreground after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full after:bg-foreground [&>svg]:size-4">
          <MessagesSquare /> Team
        </span>
        <span className="flex h-11 items-center gap-1.5 px-1 text-[13px] font-medium text-muted-foreground [&>svg]:size-4">
          <MessageSquare /> Comments <span className="rounded-full bg-muted px-1.5 text-[11px] leading-4 tabular-nums">1</span>
        </span>
        <X className="ml-auto size-3.5 text-muted-foreground" />
      </div>
      <div className="px-3 pt-2 pb-1">
        <div className="mb-2 flex items-center gap-3 text-[11px] font-medium text-ink-3">
          <span className="h-px flex-1 bg-line" />
          Today
          <span className="h-px flex-1 bg-line" />
        </div>
        <TeamLine face={<PersonFace initials="TP" color={THEO} chat />} who="Theo Park" when="2:04 PM">
          Venue invoice came in: the $1,000 deposit is in Events.
        </TeamLine>
        <TeamLine face={<PersonFace initials="MC" color={MAYA} chat />} who="Maya Chen" when="2:06 PM">
          <Mention>@Claude</Mention> which lines are over plan, and by how much?
        </TeamLine>
        <TeamLine face={<AgentAvatar className="size-8" />} who="Claude" sub="Maya Chen’s agent" when="2:07 PM" quote={['Maya Chen', '@Claude which lines are over plan, and by how much?']}>
          Two, in{' '}
          <span className="mx-px inline-flex max-w-full items-center gap-1 rounded-md border bg-background px-1.5 align-[-3px] text-[13px] leading-5 font-medium text-foreground">
            <ItemIcon type="dashboard" className="size-3.5 shrink-0" />
            <span className="truncate">Q4 marketing budget</span>
          </span>
          : Events is $1,150 over and Community $480 over. I put the deposit on the Events tile as a note.
        </TeamLine>
      </div>
      {/* The message box, as ChatComposer draws it with nothing typed. */}
      <div className="px-3 pt-1 pb-3">
        <div className="flex flex-col gap-2 rounded-control border border-line bg-field p-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.035)]">
          <p className="truncate text-[13px] text-ink-3">Message the team about Q4 marketing budget</p>
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[11.5px] text-ink-3">@ to mention · Shift+Enter for a new line</span>
            <span className="flex size-7 shrink-0 items-center justify-center rounded-[8px]" style={{ background: 'var(--line-strong)', color: 'var(--ink-2)' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>
            </span>
          </div>
        </div>
      </div>
    </Card>
  )
}
