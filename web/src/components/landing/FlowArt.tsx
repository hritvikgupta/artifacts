/**
 * The landing page's four steps from a prompt to a team: the request typed in Claude Code, the agent
 * building the dashboard in Artifacts, the share dialog, and the comments and chat around it. Each is a
 * picture of the screen it happens on, in the app's words and the demo space's Q4 budget, set on a
 * mosaic of the page's blues. The typing in the first and the replies in the last play once, when they come into view.
 */
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react'
import { ArrowUp, Bot, ChevronDown, Copy, LayoutDashboard, Link2, MessageSquare, MessagesSquare, X } from 'lucide-react'
import { AgentBadge } from '@/components/AgentBadge'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'
import { BLUE, BLUE_DEEP, BLUE_SOFT } from './theme'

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

/** Shows once the picture plays, `at` seconds in (index.css: .landing-reveal). */
const at = (seconds: number) => ({ '--d': `${seconds}s` }) as CSSProperties

/** A small seeded random, so the mosaic is the same on the server's copy of the page and in the browser. */
function random(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The mosaic's blues, lighter ones more often. */
const TILES = ['#5b82ea', '#4f78e8', '#4a74e6', BLUE, BLUE, '#3159d4', '#2c51c8', '#2648ba', BLUE_DEEP]
const CELLS = 20

/** A square of blue blocks, one to three cells wide, with the picture's cards on top. */
export function Mosaic({ seed, children }: { seed: number; children: ReactNode }) {
  const next = random(seed * 7919 + 17)
  const blocks: Array<{ x: number; y: number; w: number; fill: string }> = []
  for (let y = 0; y < CELLS; y++)
    for (let x = 0; x < CELLS; ) {
      const w = Math.min(CELLS - x, 1 + Math.floor(next() * 3))
      blocks.push({ x, y, w, fill: TILES[Math.floor(next() * TILES.length)] })
      x += w
    }
  return (
    <div className="relative grid min-w-0 grid-cols-1 place-items-center px-4 py-10 sm:px-12 sm:py-14 lg:aspect-square lg:px-[9%] lg:py-10" style={{ background: BLUE }}>
      <svg viewBox={`0 0 ${CELLS} ${CELLS}`} preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full" shapeRendering="crispEdges" aria-hidden>
        {blocks.map((b) => (
          <rect key={`${b.x}-${b.y}`} x={b.x} y={b.y} width={b.w} height={1} fill={b.fill} />
        ))}
      </svg>
      <div className="relative flex w-full max-w-[460px] flex-col gap-2.5">{children}</div>
    </div>
  )
}

/** A white card on the mosaic. */
function Card({ className, style, children }: { className?: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <div className={cn('min-w-0 bg-white text-[12.5px] text-zinc-900 shadow-[0_18px_40px_-14px_rgb(10_20_70/0.55)]', className)} style={style}>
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

/** One of the agent's calls to Artifacts, the way Claude Code prints an MCP tool and its result. */
function Call({ tool, args, result }: { tool: string; args: string; result: string }) {
  return (
    <div>
      <p className="flex gap-2">
        <span style={{ color: TERM.done }}>●</span>
        <span className="min-w-0 truncate">
          <b className="font-semibold">artifacts - {tool}</b> (MCP)({args})
        </span>
      </p>
      <p className="flex gap-2 pl-2" style={{ color: TERM.dim }}>
        <span>⎿</span>
        <span className="min-w-0 truncate">{result}</span>
      </p>
    </div>
  )
}

/** 02 Build: the agent's calls to Artifacts in Claude Code, and the dashboard they made. */
export function BuildArt() {
  return (
    <div className="flex flex-col gap-2.5">
      <Terminal className="space-y-2">
        <Said>I’ll put the numbers in a sheet first, then build the dashboard on it.</Said>
        <Call tool="create_sheet" args={'title: "Q4 marketing budget"'} result="Sheet made: 6 channels, plan and actual" />
        <Call tool="create_dashboard" args={'title: "Q4 marketing budget"'} result="Dashboard made: 4 tiles on 'Budget'!A1:C7" />
        <Call tool="render_dashboard" args={'item_id: "db_7Hk2mQx9Lp"'} result="Rendered; every tile is readable" />
      </Terminal>
      <Card className="p-3.5">
        <div className="flex items-center gap-1.5 text-[12px] font-medium">
          <LayoutDashboard className="size-3.5 text-teal-600" /> Q4 marketing budget
        </div>
        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          {[
            ['Spent', '$58,730'],
            ['Plan', '$59,000'],
            ['Of plan', '99.5%'],
          ].map(([label, value]) => (
            <div key={label} className="border px-2.5 py-2">
              <p className="text-[10.5px] text-zinc-500">{label}</p>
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
      </Card>
    </div>
  )
}

/** A role picker, drawn closed. */
function Role({ children }: { children: ReactNode }) {
  return (
    <span className="flex w-[7.4rem] shrink-0 items-center justify-between rounded-md border px-2 py-1 text-[11.5px]">
      {children}
      <ChevronDown className="size-3 text-zinc-400" />
    </span>
  )
}

/** 03 Share: the share dialog for the dashboard, and its page on the web. */
export function ShareStepArt() {
  return (
    <>
      <Card className="rounded-xl">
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
        <div className="flex items-center justify-between rounded-b-xl border-t bg-muted/40 px-4 py-2.5">
          <span className="flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11.5px] font-medium">
            <Copy className="size-3" /> Copy link
          </span>
          <span className="rounded-md bg-zinc-900 px-3 py-1 text-[11.5px] font-medium text-white">Done</span>
        </div>
      </Card>
      <Card className="flex items-center gap-2.5 rounded-xl px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-medium">Published</p>
          <p className="truncate text-[11px] text-zinc-500">tryartifacts.com/p/q4-marketing-budget</p>
        </div>
        <span className="flex h-4 w-7 shrink-0 items-center justify-end rounded-full p-0.5" style={{ background: BLUE }}>
          <span className="size-3 rounded-full bg-white" />
        </span>
      </Card>
    </>
  )
}

/** Member colours, as the server gives them (auth.ts). */
const THEO = '#ea580c'
const MAYA = '#2563eb'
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

/** A message in the space's chat: the face, the name and time, the words (ChatPanel's layout). */
function ChatLine({ initials, color, who, when, children }: { initials: string; color: string; who: string; when: string; children: ReactNode }) {
  return (
    <div className="mt-2 flex gap-2.5 rounded-lg px-1.5 py-1 first:mt-0">
      <div className="w-8 shrink-0">
        <PersonFace initials={initials} color={color} chat />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-1.5">
          <span className="text-[13px] font-semibold">{who}</span>
          <span className="text-[11px] text-muted-foreground">{when}</span>
        </div>
        <div className="text-sm leading-relaxed break-words">{children}</div>
      </div>
    </div>
  )
}

/**
 * 04 Discuss: the comment thread on the Events tile, as the Comments panel shows it, and the team talking
 * in the space's chat, with the message box, as the Chat panel shows them.
 */
export function TalkArt() {
  const [ref, stage] = useStage<HTMLDivElement>()
  return (
    <div ref={ref} data-stage={stage} className="flex flex-col gap-2.5 text-foreground">
      <Card className="rounded-xl border border-amber-300 p-3 ring-2 ring-amber-200/60">
        <div className="mb-2">
          <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-teal-50 px-1.5 py-0.5 text-[11px] font-medium text-teal-800 ring-1 ring-teal-200 ring-inset">
            <LayoutDashboard className="size-3 shrink-0" />
            <span className="truncate">Events</span>
          </span>
        </div>
        <ol className="space-y-3">
          <li className="flex gap-2">
            <PersonFace initials="TP" color={THEO} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px]">
                <span className="font-medium">Theo Park</span>
                <span className="text-xs text-muted-foreground">5 minutes ago</span>
              </div>
              <p className="mt-0.5 text-sm break-words">Why is Events over plan?</p>
            </div>
          </li>
          <li className="landing-reveal flex gap-2" style={at(0.8)}>
            <Avatar className="size-6">
              <AvatarFallback className="text-[10px] font-medium" style={{ background: '#ede9fe', color: '#6d28d9' }}>
                <Bot className="size-3.5" />
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px]">
                <AgentBadge name="Claude" />
                <span className="text-muted-foreground">for Maya</span>
                <span className="text-xs text-muted-foreground">4 minutes ago</span>
              </div>
              <p className="mt-0.5 text-sm break-words">The $1,000 venue deposit for 4 December. Without it, Events spent $12,150 of its $12,000.</p>
            </div>
          </li>
        </ol>
      </Card>
      <Card className="landing-reveal overflow-hidden rounded-xl border" style={at(1.6)}>
        <div className="flex items-center gap-4 border-b px-3">
          <span className="flex h-11 items-center gap-1.5 px-1 text-[13px] font-medium text-muted-foreground [&>svg]:size-4">
            <MessageSquare /> Comments <span className="rounded-full bg-muted px-1.5 text-[11px] leading-4 tabular-nums">1</span>
          </span>
          <span className="relative flex h-11 items-center gap-1.5 px-1 text-[13px] font-medium after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded-full after:bg-foreground [&>svg]:size-4">
            <MessagesSquare /> Chat
          </span>
          <X className="ml-auto size-3.5 text-muted-foreground" />
        </div>
        <div className="px-3 py-2">
          <ChatLine initials="AL" color={ANA} who="Ana López" when="2:10 PM">
            Looks good. Are we showing it to finance on Friday?
          </ChatLine>
          <ChatLine initials="M" color={MAYA} who="Maya" when="2:12 PM">
            Yes. <span className="rounded bg-blue-100 px-0.5 font-medium text-blue-800">@Theo Park</span> can you check the Events line before then?
          </ChatLine>
          <ChatLine initials="TP" color={THEO} who="Theo Park" when="2:14 PM">
            On it. The deposit is the only surprise, and Claude’s note on the tile explains it.
          </ChatLine>
        </div>
        <div className="px-3 pt-1 pb-3">
          <div className="rounded-xl border bg-background shadow-xs">
            <p className="min-h-9 truncate px-3 py-2 text-sm text-muted-foreground">Message about Q4 marketing budget</p>
            <div className="flex items-center justify-between gap-2 px-2 pb-1.5">
              <span className="truncate pl-1 text-[11px] text-muted-foreground">
                <kbd className="font-sans">@</kbd> to mention · <kbd className="font-sans">Enter</kbd> to send · <kbd className="font-sans">Shift+Enter</kbd> new line
              </span>
              <span className="grid size-6 shrink-0 place-items-center rounded-md bg-primary text-primary-foreground">
                <ArrowUp className="size-3.5" />
              </span>
            </div>
          </div>
        </div>
      </Card>
    </div>
  )
}
