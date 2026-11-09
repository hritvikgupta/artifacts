import { TYPE_LABEL } from '../lib/kinds.ts'

/**
 * The plans. Free is open now; Starter and Team show as coming soon. Every plan has all the artifact types; each
 * paid plan lists what it adds to the one before it. The limits are the page's: the app does not enforce them yet.
 */
export const PLANS = [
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
