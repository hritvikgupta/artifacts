import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { FolioMark } from '@/components/FolioMark'
import { DotField } from '@/components/landing/DotField'
import { DotWordmark } from '@/components/landing/DotWordmark'
import { buttonVariants } from '@/components/ui/button'
import { useMe } from '@/lib/auth'
import { ENTITY_LINE } from '@/lib/site'
import { cn } from '@/lib/utils'

/** Rethink Sans, the typeface of the hero and the navbar (as Context.dev sets its own). */
export const display = "font-['Rethink_Sans_Variable',ui-sans-serif,system-ui,sans-serif]"
/** The navbar's and hero's buttons: pills. */
export const pill = 'h-10 rounded-full px-5 text-[15px] font-medium'

/** A full-width band with the page's column lines. */
export function Band({ id, className, hidden, children }: { id?: string; className?: string; hidden?: boolean; children: ReactNode }) {
  return (
    <section id={id} hidden={hidden} className="scroll-mt-14 border-b">
      <div className={cn('mx-auto max-w-7xl xl:border-x', className)}>{children}</div>
    </section>
  )
}

/** A phrase of a heading in Instrument Serif, set tight and a touch larger so its capitals line up with the sans. */
export function Serif({ children }: { children: ReactNode }) {
  return <span className="font-['Instrument_Serif',ui-serif,Georgia,serif] text-[1.1em] tracking-[-0.025em]">{children}</span>
}

/** The site's pages outside the app (landing, pricing): the landing page's sections are on /, so their links name it. */
const NAV: Array<[string, string]> = [
  ['/#flow', 'How it works'],
  ['/#product', 'Product'],
  ['/#use-cases', 'Use cases'],
  ['/examples', 'Examples'],
  ['/templates', 'Templates'],
  ['/pricing', 'Pricing'],
  ['/#faq', 'FAQ'],
  ['/docs', 'Docs'],
  ['/blog', 'Blog'],
]

export function SiteHeader() {
  const signedIn = !!useMe().data
  return (
    <header className={cn('sticky top-0 z-50 border-b border-black/[0.06] bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/75', display)}>
      <div className="mx-auto grid h-14 max-w-7xl grid-cols-[1fr_auto_1fr] items-center px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2 justify-self-start text-[17px] font-medium tracking-tight" aria-label="Artifacts home">
          <FolioMark />
          Artifacts
        </Link>
        <nav className="hidden items-center gap-1 text-[13.5px] font-medium text-zinc-700 lg:flex" aria-label="Main">
          {NAV.map(([href, label]) => (
            <a key={href} href={href} className="rounded-full px-3 py-1.5 transition-colors hover:bg-zinc-100 hover:text-zinc-950 xl:px-3.5">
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
  )
}

export function SiteFooter() {
  return (
    <footer className="overflow-hidden bg-background text-sm text-muted-foreground">
      <div className="relative mx-auto max-w-7xl xl:border-x">
        {/* The column lines meet the rule under the small print in a dot, as on the page above. */}
        <span className="absolute -left-[4.5px] top-[calc(4rem-4px)] hidden size-2 rounded-full bg-zinc-300 xl:block" />
        <span className="absolute -right-[4.5px] top-[calc(4rem-4px)] hidden size-2 rounded-full bg-zinc-300 xl:block" />
        <div className="flex min-h-16 items-center gap-6 border-b px-4 py-3 whitespace-nowrap sm:px-6">
          <span>© 2026 Artifacts</span>
          <span className="hidden flex-1 text-center md:block">{ENTITY_LINE}</span>
          <nav className="ml-auto flex flex-wrap items-center justify-end gap-x-5 gap-y-1 md:ml-0" aria-label="Footer">
            <a href="mailto:hritvik@tryartifacts.com" className="hover:text-foreground">hritvik@tryartifacts.com</a>
            <a href="/pricing" className="hover:text-foreground">Pricing</a>
            {/* Pages of their own on the server, outside the app. */}
            <a href="/docs" className="hover:text-foreground">Docs</a>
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
  )
}

/** "Setup for agents": copies a prompt any agent can follow to connect itself. */
export async function copySetup() {
  await navigator.clipboard.writeText(agentSetupPrompt(location.origin))
  toast.success('Setup prompt copied', { description: 'Paste it into Claude Code, Codex or any MCP agent. It connects itself and asks you for its key.' })
}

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
