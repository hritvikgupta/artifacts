/**
 * A hub page for each area of work in ./list.ts, at /industries/<slug>: what AI agents make for the
 * area's teams in Artifacts, every role's page in it, real examples and the articles that fit. The
 * roles, the kinds their agents make and the requests come from ./list.ts and ./work; the words here
 * are the page's own: its title in search results (60 characters or fewer), its description (160 or
 * fewer), its heading and its opening paragraph.
 */
import { CATEGORIES, type Category } from './list.ts'

export type Industry = {
  /** The page's address: /industries/<slug>. */
  slug: string
  /** The area of work in ./list.ts it covers. */
  area: string
  /** The page's title in search results. */
  title: string
  description: string
  /** The page's heading. */
  heading: string
  intro: string
  /** The /examples team whose pages fit the area, if one does (web/src/pages/examples-data.ts). */
  team?: string
  /** One or two blog articles for the area, by slug. */
  posts: string[]
}

export const INDUSTRIES: Industry[] = [
  {
    slug: 'finance',
    area: 'finance',
    title: 'Claude for finance: AI agents for finance teams',
    description: 'What Claude Code, Codex and other AI agents make for finance and accounting teams in Artifacts: models, close packs, reports and board decks.',
    heading: 'AI agents for finance teams',
    intro: 'Finance work is mostly spreadsheets and the documents built on them. In Artifacts your agent builds the model as a real workbook with live formulas, the dashboard and the board deck read from it, and the team checks every cell, comments on it and asks the agent for the next version.',
    team: 'finance',
    posts: ['ai-for-finance-teams', 'best-ai-for-excel'],
  },
  {
    slug: 'legal',
    area: 'legal',
    title: 'Claude for legal teams: AI agents for law and compliance',
    description: 'What Claude Code, Codex and other AI agents draft for lawyers, paralegals and compliance teams in Artifacts: memos, trackers and filings your team edits.',
    heading: 'AI agents for legal and compliance teams',
    intro: 'Legal work is drafted, reviewed and redrafted. In Artifacts your agent writes the memo, the clause comparison or the compliance tracker as a real document or sheet, and lawyers comment on the exact sentence; the agent reads the comment and revises in place, and the result downloads as Word.',
    posts: ['microsoft-365-vs-artifacts', 'google-workspace-vs-artifacts'],
  },
  {
    slug: 'sales',
    area: 'sales',
    title: 'AI agents for sales: pipelines, CRMs and QBR decks',
    description: 'What AI agents such as Claude Code and Codex make for sales and customer teams in Artifacts: CRMs, pipeline boards, account plans and QBR decks.',
    heading: 'AI agents for sales teams',
    intro: 'Sales teams live in the pipeline. In Artifacts your agent builds the CRM as a linked database, the pipeline as a board people drag deals across, and the account plan and the QBR deck from the same records, in one space the whole team works in.',
    team: 'sales',
    posts: ['ai-crm-sales-pipeline', 'quarterly-business-review'],
  },
  {
    slug: 'marketing',
    area: 'marketing',
    title: 'AI agents for marketing: briefs, plans and reports',
    description: 'What AI agents such as Claude Code and Codex make for marketing and communications teams in Artifacts: briefs, launch plans, calendars, designs and reports.',
    heading: 'AI agents for marketing teams',
    intro: 'A campaign is many pieces that have to agree: the brief, the plan, the calendar, the page and the report afterwards. In Artifacts your agent makes each as its own item in one space, and the team reviews them together, down to a comment on one line of copy.',
    team: 'marketing',
    posts: ['product-launch-plan', 'best-ai-presentation-makers'],
  },
  {
    slug: 'operations',
    area: 'operations',
    title: 'AI agents for operations and supply chain teams',
    description: 'What AI agents such as Claude Code and Codex make for operations, supply chain and project teams in Artifacts: trackers, plans, dashboards and reports.',
    heading: 'AI agents for operations and supply chain',
    intro: 'Operations runs on trackers that change every day. In Artifacts your agent builds the supplier scorecard, the capacity plan or the project timeline from your data, puts a live dashboard on top, and updates them when the numbers move or a teammate asks in the chat.',
    posts: ['ai-dashboard-generator', 'customer-onboarding-plan'],
  },
  {
    slug: 'hr-and-admin',
    area: 'people',
    title: 'AI in HR: agents for HR and admin teams',
    description: 'What AI agents such as Claude Code and Codex make for HR, people and administration teams in Artifacts: handbooks, pay reviews, schedules and forms.',
    heading: 'AI agents for HR and admin teams',
    intro: 'People teams write policies, run reviews and keep schedules for everyone else. In Artifacts your agent drafts the handbook, builds the pay review sheet, sets up the onboarding form and keeps the calendar, and each person sees only the items shared with them.',
    posts: ['team-offsite-planning', 'notion-vs-artifacts'],
  },
  {
    slug: 'technology',
    area: 'technology',
    title: 'AI agents for technology and data teams',
    description: 'What Claude Code, Codex and other AI agents make for data, engineering and IT teams in Artifacts: analyses, specs, diagrams and code reviews.',
    heading: 'AI agents for technology and data teams',
    intro: 'Engineers and analysts already run agents such as Claude Code and Codex. Artifacts is where that work goes when people outside the repository need it: the analysis as a report with live charts, the spec as a document, the architecture as a diagram, and the code as files the team reviews as diffs.',
    team: 'product',
    posts: ['share-claude-code-output', 'what-is-an-mcp-server'],
  },
  {
    slug: 'real-estate',
    area: 'built',
    title: 'AI agents for real estate, construction and engineering',
    description: 'What AI agents such as Claude Code and Codex make for real estate, construction and engineering teams in Artifacts: listings, schedules, estimates and reports.',
    heading: 'AI agents for real estate, construction and engineering',
    intro: 'Property and project work mixes numbers, schedules and documents for clients. In Artifacts your agent writes the market analysis, builds the cost estimate as a sheet, lays out the schedule as a timeline and drafts the client report, and the team edits them together before they go out.',
    posts: ['ai-report-generator', 'business-proposal-template'],
  },
  {
    slug: 'healthcare',
    area: 'health',
    title: 'AI agents for healthcare and life sciences teams',
    description: 'What AI agents such as Claude Code and Codex make for healthcare and life sciences teams in Artifacts: study trackers, analyses, protocols and reports.',
    heading: 'AI agents for healthcare and life sciences',
    intro: 'Clinical and research teams work from protocols, data and reports that others must check. In Artifacts your agent builds the study tracker, writes up the analysis and drafts the report, and reviewers comment on the exact cell or sentence before anything is final.',
    posts: ['ai-literature-review', 'ai-report-generator'],
  },
  {
    slug: 'public-sector',
    area: 'public',
    title: 'AI for education, nonprofits and the public sector',
    description: 'What AI agents such as Claude Code and Codex make for schools, nonprofits and public agencies in Artifacts: grant proposals, policy briefs and program reports.',
    heading: 'AI agents for education, nonprofits and the public sector',
    intro: 'Schools, nonprofits and agencies write for funders, boards and the public. In Artifacts your agent drafts the grant proposal, the policy brief or the program report from your data, and colleagues review it together; a finished piece can be published as a web page anyone can open.',
    posts: ['ai-literature-review', 'business-proposal-template'],
  },
]

/** The hub page for an area of work. */
export const industryOf = (area: string): Industry => {
  const found = INDUSTRIES.find((i) => i.area === area)
  if (!found) throw new Error(`No industry page covers the area "${area}"`)
  return found
}

/** The area of work a hub page covers. */
export const areaOf = (industry: Industry): Category => {
  const found = CATEGORIES.find((c) => c.id === industry.area)
  if (!found) throw new Error(`The industry page ${industry.slug} names the area "${industry.area}", which ./list.ts does not have`)
  return found
}
