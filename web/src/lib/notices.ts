import { TYPE_LABEL } from './kinds'

/**
 * The notices the corner card (NoticeCard) shows. On the landing page: an article on why agents'
 * work belongs in a shared workspace. In the app: the getting-started guide for someone new, and for
 * everyone else the newest update they have not closed. A new update goes at the top of UPDATES
 * with an id of its own; closed notices are kept per person on the server.
 */
export type Notice = {
  /** Stable: a closed notice stays closed by this id. */
  id: string
  /** The line over the headline: "From the blog", "Getting started", "What's new". */
  label: string
  /** The day it came out, YYYY-MM-DD. */
  date?: string
  title: string
  /** A picture in web/public (or the blog's covers), and what it shows. */
  image: string
  imageAlt: string
  /** Numbered steps under the headline. */
  steps?: string[]
  /** The button: a page on the site (`/blog/…`) or in the app (`/settings…`). */
  action: { label: string; href: string }
}

/** The landing page's card: the blog's explainer of why agent work goes in a shared workspace. */
export const LANDING_NOTICE: Notice = {
  id: 'blog-ai-agent-workspace',
  label: 'From the blog',
  date: '2026-10-28',
  title: 'What Is an AI Agent Workspace? Definition and Checklist',
  image: '/blog/covers/ai-agent-workspace.png',
  imageAlt: 'The article’s cover: its title beside the Artifacts dot mark',
  action: { label: 'Read the article', href: '/blog/ai-agent-workspace' },
}

/** Shown once to someone new, in the app, until they close it or follow it. */
export const GUIDE: Notice = {
  id: 'guide',
  label: 'Getting started',
  title: 'How to use Artifacts',
  image: '/landing/notice-guide.webp',
  imageAlt: 'A dashboard in Artifacts with a teammate’s comment on its revenue chart',
  steps: [
    'Connect Claude Code, Codex or any MCP agent on the Agents page.',
    `Ask your agent for the work: a spreadsheet, document, deck or any of the ${Object.keys(TYPE_LABEL).length} artifact types, in a space.`,
    'Share the space. Your team edits, comments and @mentions the agent in the same work.',
  ],
  action: { label: 'Connect your agent', href: '/settings#agents' },
}

/** Updates for everyone in the app, newest first. */
export const UPDATES: Notice[] = []
