/**
 * The landing page's feature pictures, drawn in dots like the hero: Folio's screens (the members of a
 * space, the chat, a commented cell, the invite link, who is here, downloads) as dot-matrix SVG, with
 * labels in Doto, a dot-matrix typeface, and a little motion (typing, a link flowing, an arrow dropping)
 * that stops for people who ask for less. Their words are the app's and the demo space's.
 */
import type { CSSProperties, ReactNode } from 'react'
import '@fontsource-variable/doto'
import { brandStyle, inkOn, useBrandFonts } from '@/components/brand/brand'
import { BriefPaper, Scaled } from '@/components/brand/BrandPreview'
import type { BrandView } from '@/lib/api'
import { cn } from '@/lib/utils'
import { BLUE, BLUE_DEEP, BLUE_SOFT, BLUE_TINT } from './theme'

const INK = '#27272a'
const SOFT = BLUE_SOFT
const GREY = '#71717a'
const AGENT = BLUE_DEEP
const STEP = 4.6

/** A looping animation from index.css, starting `delay` seconds in. */
const anim = (name: string, seconds: number, delay = 0): CSSProperties => ({ animation: `${name} ${seconds}s ease-in-out ${delay}s infinite both` })

type Pt = [number, number]

function line(x1: number, y1: number, x2: number, y2: number, step = STEP): Pt[] {
  const n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / step))
  return Array.from({ length: n + 1 }, (_, i) => [x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n] as Pt)
}

/** A rectangle's outline in dots. */
function box(x: number, y: number, w: number, h: number, step = STEP): Pt[] {
  return [...line(x, y, x + w, y, step), ...line(x, y + h, x + w, y + h, step), ...line(x, y + step, x, y + h - step, step), ...line(x + w, y + step, x + w, y + h - step, step)]
}

/** A filled rectangle of dots. */
function fill(x: number, y: number, w: number, h: number, step = STEP): Pt[] {
  const pts: Pt[] = []
  for (let j = 0; j * step <= h; j++) for (let i = 0; i * step <= w; i++) pts.push([x + i * step, y + j * step])
  return pts
}

/** A filled circle of dots. */
function disc(cx: number, cy: number, r: number, step = 3.2): Pt[] {
  const pts: Pt[] = []
  for (let y = -r; y <= r; y += step) for (let x = -r; x <= r; x += step) if (x * x + y * y <= r * r) pts.push([cx + x, cy + y])
  return pts
}

/** A small picture from rows of characters: '#' is a dot. */
function bitmap(rows: string[], x: number, y: number, step = STEP): Pt[] {
  return rows.flatMap((row, j) => [...row].flatMap((c, i) => (c === '#' ? [[x + i * step, y + j * step] as Pt] : [])))
}

function Dots({ pts, color = BLUE, r = 1.5, style }: { pts: Pt[]; color?: string; r?: number; style?: CSSProperties }) {
  const d = pts.map(([x, y]) => `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`).join('')
  return <path fill={color} d={d} className="landing-anim" style={style} />
}

/** Dots that light up one after another along their order, like something travelling through them. */
function Flow({ pts, color = BLUE, r = 1.6, seconds = 1.6 }: { pts: Pt[]; color?: string; r?: number; seconds?: number }) {
  return (
    <>
      {pts.map((p, i) => (
        <Dots key={i} pts={[p]} color={color} r={r} style={anim('landing-dot-pulse', seconds, (i / pts.length) * seconds)} />
      ))}
    </>
  )
}

/** An outline of solid dots with a fainter row inside it, the way the cards draw their boxes. */
function Frame({ x, y, w, h, color = BLUE }: { x: number; y: number; w: number; h: number; color?: string }) {
  return (
    <>
      <rect x={x} y={y} width={w} height={h} fill="#fff" />
      <Dots pts={box(x, y, w, h)} color={color} />
      <Dots pts={box(x + 4.2, y + 4.2, w - 8.4, h - 8.4, 4.2)} color={SOFT} r={1} />
    </>
  )
}

function Label({ x, y, children, size = 11, color = INK, anchor }: { x: number; y: number; children: ReactNode; size?: number; color?: string; anchor?: 'start' | 'middle' | 'end' }) {
  return (
    <text x={x} y={y} fontFamily="'Doto Variable', ui-monospace, monospace" fontWeight={900} fontSize={size} fill={color} textAnchor={anchor}>
      {children}
    </text>
  )
}

/** The panel every picture sits in: a light rim, a band of small rings, white inside. */
function Panel({ children }: { children: ReactNode }) {
  const rings: Pt[] = []
  for (let i = 0; i <= 32; i++)
    for (let j = 0; j <= 20; j++) if (i < 3 || i > 29 || j < 2 || j > 18) rings.push([24 + i * 11, 20 + j * 11])
  return (
    <svg viewBox="0 0 400 260" className="block h-auto w-full">
      <rect x="4" y="4" width="392" height="252" rx="12" fill="#fff" stroke={BLUE_TINT} strokeWidth="8" />
      <g fill="none" stroke="#d9e2fc" strokeWidth="1">
        {rings.map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r={3.4} />
        ))}
      </g>
      {children}
    </svg>
  )
}

const PERSON = ['...###...', '..#####..', '..#####..', '..#####..', '...###...', '.........', '.#######.', '#########', '#########']
const ROBOT = ['....#....', '....#....', '#########', '#.......#', '#.##.##.#', '#.##.##.#', '#.......#', '#..###..#', '#########']
const TAIL = ['#######', '#####..', '####...', '###....', '##.....', '#......']
const FILE = ['#######...', '#.....##..', '#.....#.#.', '#.....####', '#........#', '#.######.#', '#........#', '#.######.#', '#........#', '#.####...#', '#........#', '##########']
const ARROW = ['...#...', '...#...', '...#...', '...#...', '#..#..#', '.#.#.#.', '..###..', '...#...']

/** Agents join as members: a person and an agent, side by side in the same space. */
export function MembersArt() {
  const member = (x: number, who: string, kind: string, points: string[], agent = false) => (
    <>
      <Frame x={x} y={56} w={116} h={148} />
      <Dots pts={bitmap(agent ? ROBOT : PERSON, x + 12, 70, 3.6)} color={agent ? AGENT : BLUE} />
      <Label x={x + 52} y={84} size={12.5}>{who}</Label>
      <Label x={x + 52} y={98} size={9.5} color={GREY}>{kind}</Label>
      {points.map((p, i) => (
        <Label key={p} x={x + 14} y={136 + i * 20} size={10}>• {p}</Label>
      ))}
    </>
  )
  return (
    <Panel>
      <Flow pts={line(186, 112, 214, 112, 4.6)} />
      {member(66, 'Maya', 'Person', ['Owner', 'Q4 launch'])}
      {member(218, 'Claude', 'Agent', ['Can edit', 'Claude Code', 'Online'], true)}
    </Panel>
  )
}

/** @mention an agent: a request in the chat, and the agent at work on it. */
export function MentionArt() {
  return (
    <Panel>
      <Frame x={72} y={56} w={256} h={104} />
      <Dots pts={bitmap(TAIL, 92, 164, 4.6)} />
      <Label x={92} y={88} size={13}>
        <tspan fill={BLUE}>@Claude</tspan> chart plan
      </Label>
      <Label x={92} y={108} size={13}>vs actual in the</Label>
      <Label x={92} y={128} size={13}>Q4 budget?</Label>
      <Flow pts={[[288, 146], [298, 146], [308, 146]]} r={1.9} seconds={1.2} />
      <Dots pts={bitmap(ROBOT, 296, 172, 3.4)} color={AGENT} style={anim('landing-dot-pulse', 1.8)} />
      <Label x={286} y={196} size={10} color={AGENT} anchor="end">working on it…</Label>
    </Panel>
  )
}

/** Comment on the exact spot: a cell in the Q4 budget with Theo's question on it. */
export function CommentArt() {
  const cols = [62, 142, 214]
  const rows = [52, 76, 102, 128, 154, 180]
  const cells = [
    ['Channel', 'Q4 actual'],
    ['Paid search', '$21,350'],
    ['Events', '$13,150'],
    ['Content', '$7,420'],
    ['Community', '$4,980'],
  ]
  return (
    <Panel>
      {rows.map((y) => <Dots key={y} pts={line(62, y, 214, y, 4.2)} color={SOFT} r={1.1} />)}
      {cols.map((x) => <Dots key={x} pts={line(x, 52, x, 180, 4.2)} color={SOFT} r={1.1} />)}
      <Dots pts={fill(145, 105, 66, 20, 4.2)} color={SOFT} r={1.4} style={anim('landing-dot-pulse', 2.4)} />
      <Dots pts={box(142, 102, 72, 26, 4.2)} color={BLUE_DEEP} />
      {cells.map((r, j) =>
        r.map((c, i) => (
          <Label key={`${j}-${i}`} x={i ? 208 : 68} y={rows[j] + 17} size={10} color={j ? INK : GREY} anchor={i ? 'end' : 'start'}>
            {c}
          </Label>
        )),
      )}
      <Flow pts={line(218, 115, 230, 115, 4)} />
      <Frame x={232} y={88} w={106} h={72} />
      <Label x={242} y={108} size={10} color={GREY}>Theo Park</Label>
      <Label x={242} y={126} size={10.5}>Is that the</Label>
      <Label x={242} y={142} size={10.5}>venue deposit?</Label>
    </Panel>
  )
}

/** One link for the team: the space's invite link and the role people get by it. */
export function ShareArt() {
  return (
    <Panel>
      <Frame x={66} y={58} w={268} h={34} />
      <Dots pts={disc(82, 75, 3, 2.4)} color={SOFT} r={1} />
      <Label x={92} y={79} size={11}>…/s/q4-launch?invite=…</Label>
      <Frame x={262} y={63} w={66} h={24} />
      <Label x={295} y={79} size={9.5} anchor="middle">Copy link</Label>
      <Label x={66} y={126} size={10.5} color={GREY}>Anyone with the link</Label>
      <Frame x={226} y={110} w={108} h={24} />
      <Label x={280} y={126} size={9.5} anchor="middle">can comment ▾</Label>
      {[68, 104, 140].map((x, i) => (
        <Dots key={x} pts={bitmap(PERSON, x, 160, 3.4)} style={anim('landing-dot-join', 4.5, i * 0.6)} />
      ))}
      <Label x={180} y={180} size={10.5}>join from the link</Label>
    </Panel>
  )
}

/** See who is here: the people and agents in a space, and where each of them is. */
export function PresenceArt() {
  const row = (y: number, who: string, where: string, agent = false) => (
    <>
      <Dots pts={bitmap(agent ? ROBOT : PERSON, 70, y - 14, 3)} color={agent ? AGENT : BLUE} r={1.2} style={agent ? anim('landing-dot-pulse', 1.8) : undefined} />
      <Label x={104} y={y - 4} size={11.5}>{who}</Label>
      <Label x={104} y={y + 10} size={9.5} color={agent ? AGENT : GREY}>{where}</Label>
    </>
  )
  return (
    <Panel>
      <Frame x={66} y={50} w={268} h={30} />
      <Dots pts={bitmap(['#####', '#.#.#', '#####', '#.#.#', '#####'], 78, 59, 3)} r={1.1} />
      <Label x={100} y={70} size={11}>Q4 budget</Label>
      <Dots pts={bitmap(PERSON, 284, 57, 2)} color={BLUE} r={0.9} />
      <Dots pts={bitmap(ROBOT, 306, 57, 2)} color={AGENT} r={0.9} />
      {row(112, 'Theo Park', 'on Q4 budget')}
      {row(150, 'Maya Chen', 'on Launch brief')}
      {row(188, 'Claude', 'working on a request', true)}
    </Panel>
  )
}

/** Take real files with you: a sheet's, a document's and a deck's downloads. */
export function FilesArt() {
  const files: Array<[number, string]> = [[88, '.xlsx'], [178, '.docx'], [268, '.pptx']]
  return (
    <Panel>
      {files.map(([x, ext]) => (
        <g key={ext}>
          <Dots pts={bitmap(FILE, x - 18, 56, 4)} />
          <Label x={x} y={128} size={11.5} anchor="middle">{ext}</Label>
        </g>
      ))}
      <Dots pts={bitmap(ARROW, 191, 140, 3.2)} color={BLUE_DEEP} style={anim('landing-dot-drop', 1.8)} />
      <Dots pts={[...line(108, 196, 292, 196, 4.6), ...line(108, 184, 108, 192, 4), ...line(292, 184, 292, 192, 4)]} />
    </Panel>
  )
}

const LETTER_F = ['#####', '#....', '#....', '####.', '#....', '#....', '#....']
const MINI: Record<string, string[]> = {
  Sheet: ['#########', '#..#..#.#', '#########', '#..#..#.#', '#########', '#..#..#.#', '#########'],
  Doc: ['######..', '#....##.', '#....###', '#......#', '#.####.#', '#......#', '#.####.#', '########'],
  Slides: ['##########', '#........#', '#.#####..#', '#........#', '#.###..#.#', '#.....##.#', '##########'],
  Map: ['.#####.', '##...##', '##...##', '.#####.', '..###..', '...#...', '...#...'],
  Chart: ['#........', '#.....##.', '#..##.##.', '#..##.##.', '##.##.##.', '#########'],
}

/** Step 1, connect your agent: Claude, Codex or any agent, joined to Folio over MCP. */
export function ConnectArt() {
  const agents = ['Claude', 'Codex', 'Any agent']
  return (
    <Panel>
      {agents.map((name, i) => {
        const y = 54 + i * 56
        return (
          <g key={name}>
            <Flow pts={line(176, y + 18, 240, 130, 5)} seconds={2} />
            <Frame x={66} y={y} w={108} h={38} />
            <Dots pts={bitmap(ROBOT, 76, y + 8, 2.6)} color={AGENT} r={1.1} />
            <Label x={104} y={y + 24} size={11}>{name}</Label>
          </g>
        )
      })}
      <Frame x={244} y={82} w={90} h={96} />
      <Dots pts={bitmap(LETTER_F, 279, 98, 4)} r={1.6} />
      <Label x={289} y={148} size={12.5} anchor="middle">Artifacts</Label>
      <Label x={289} y={164} size={9.5} color={GREY} anchor="middle">MCP</Label>
    </Panel>
  )
}

/** Step 2, it makes the files: the agent, and the files it makes. */
export function CreateArt() {
  const files: Array<[string, string, string]> = [['Sheet', 'Q4 budget', 'Sheet'], ['Doc', 'Launch brief', 'Doc'], ['Slides', 'Launch deck', 'Slides'], ['Map', 'Venues', 'Map']]
  return (
    <Panel>
      <Frame x={60} y={92} w={84} h={76} />
      <Dots pts={bitmap(ROBOT, 87, 102, 3.4)} color={AGENT} r={1.3} />
      <Label x={102} y={154} size={11} anchor="middle">Claude</Label>
      {files.map(([icon, title, kind], i) => {
        const y = 48 + i * 42
        const art = MINI[icon]
        return (
          <g key={title}>
            <Dots pts={line(148, 130, 176, y + 17, 5)} r={1.6} />
            <Frame x={180} y={y} w={160} h={34} />
            <Dots pts={bitmap(art, 190, y + 17 - (art.length * 2.6) / 2, 2.6)} r={1} />
            <Label x={220} y={y + 21} size={10}>{title}</Label>
            <Label x={333} y={y + 21} size={8.5} color={GREY} anchor="end">{kind}</Label>
          </g>
        )
      })}
    </Panel>
  )
}

/** Step 3, the team joins: people and the agent around one shared space. */
export function TeamArt() {
  const who: Array<[string, number, number, boolean]> = [['Maya', 58, 62, false], ['Theo', 58, 162, false], ['Priya', 250, 62, false], ['Claude', 250, 162, true]]
  return (
    <Panel>
      {who.map(([name, x, y, agent]) => {
        const left = x < 200
        return (
          <g key={name}>
            <Dots pts={line(left ? x + 96 : x - 4, y + 18, left ? 160 : 240, 130, 4.6)} r={1.6} />
            <Frame x={x} y={y} w={92} h={36} />
            <Dots pts={bitmap(agent ? ROBOT : PERSON, x + 9, y + 7, 2.4)} color={agent ? AGENT : BLUE} r={1} />
            <Label x={x + 38} y={y + 23} size={10.5}>{name}</Label>
          </g>
        )
      })}
      <Frame x={164} y={82} w={72} h={96} />
      <Dots pts={bitmap(MINI.Doc, 187, 96, 3.2)} r={1.2} />
      <Label x={200} y={144} size={10} anchor="middle">Q4 launch</Label>
      <Label x={200} y={160} size={9} color={GREY} anchor="middle">4 members</Label>
    </Panel>
  )
}

/**
 * Publishing in your brand: a published page whose frame (header, cover band, the paper's edge,
 * footer) is drawn in dots and whose paper is the launch brief itself, all in the brand the panel
 * beside it sets. Drawn at the size of a published page and scaled to fit.
 */
export function BrandArt({ view, dark, download, copy }: { view: BrandView; dark: boolean; download: boolean; copy: boolean }) {
  useBrandFonts(view.font_href)
  const W = 1080
  const H = 760
  const HEAD = 64
  const p = view.palette[dark ? 'dark' : 'light']
  const soft = dark ? p.border : SOFT
  const font = `'${view.heading_font}', ui-sans-serif, system-ui, sans-serif`
  const band = view.header.style === 'brand' ? view.color : view.header.style === 'dark' ? '#18181b' : null
  const ink = band ? inkOn(band) : p.text
  const quiet = band ? inkOn(band) : p.muted
  const onCover = inkOn(view.color)
  const cardTop = HEAD + (view.cover.show ? 104 : 0) + 32
  const cardBottom = H - 56
  // A coloured band: the colour with a light grain of dots, so its words stay readable.
  const grain = (y: number, h: number, color: string) => (
    <>
      <rect x={0} y={y} width={W} height={h} fill={color} />
      <Dots pts={fill(6, y + 6, W - 12, h - 12, 8)} color={inkOn(color)} r={1.4} style={{ opacity: 0.2 }} />
    </>
  )
  const button = (x: number, w: number, text: string, color: string) => (
    <>
      <Dots pts={box(x, 18, w, 28, 5)} color={color} r={1.4} />
      <Label x={x + w / 2} y={37} size={13} color={color} anchor="middle">{text}</Label>
    </>
  )
  return (
    <Scaled width={W} height={H}>
      <div className={cn(dark && 'dark', 'relative size-full')} style={brandStyle(view, dark)}>
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full">
          <rect width={W} height={H} fill={p.page} />
          {band ? grain(0, HEAD, band) : <Dots pts={line(6, HEAD, W - 6, HEAD, 6)} color={soft} r={1.5} />}
          <text x={28} y={41} fontFamily={font} fontWeight={600} fontSize={22} fill={ink}>{view.name}</text>
          {view.header.nav.map((n, i) => (
            <Label key={n.label} x={176 + i * 86} y={38} size={14} color={quiet}>{n.label}</Label>
          ))}
          {download && <Label x={copy ? 754 : 902} y={38} size={13} color={quiet} anchor="end">↓ Download</Label>}
          {copy && button(768, 136, 'Make a copy', ink)}
          {view.header.cta && button(916, 136, view.header.cta.label, band ? ink : view.color)}

          {view.cover.show && (
            <>
              {grain(HEAD, 104, view.color)}
              <text x={48} y={HEAD + 52} fontFamily={font} fontWeight={700} fontSize={34} fill={onCover}>Launch brief</text>
              <Label x={48} y={HEAD + 80} size={15} color={onCover}>{view.tagline}</Label>
            </>
          )}

          <rect x={100} y={cardTop} width={880} height={cardBottom - cardTop} fill="#fff" />
          <Dots pts={box(106, cardTop + 6, 868, cardBottom - cardTop - 12, 6)} color={SOFT} r={1.1} />

          <Dots pts={line(6, H - 44, W - 6, H - 44, 6)} color={soft} r={1.5} />
          <Label x={28} y={H - 17} size={12} color={p.muted}>{view.footer}</Label>
          {view.social.map((s, i) => (
            <Dots key={s.network} pts={fill(780 + i * 20, H - 28, 10, 10, 3.3)} color={p.muted} r={1.1} />
          ))}
          <Dots pts={disc(858, H - 23, 5, 3)} color={BLUE} r={1.1} />
          <Label x={W - 28} y={H - 17} size={12} color={p.muted} anchor="end">Published with Artifacts</Label>
          <Dots pts={box(3, 3, W - 6, H - 6, 6)} color={soft} r={1.5} />
        </svg>
        <div className="absolute overflow-hidden" style={{ left: 110, top: cardTop + 10, width: 860, height: cardBottom - cardTop - 20 }}>
          <BriefPaper view={view} className="w-full px-22 pt-8" />
        </div>
      </div>
    </Scaled>
  )
}
