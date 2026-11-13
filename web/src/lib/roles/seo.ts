/**
 * The roles people search for by name, each with its own title in search results (60 characters or
 * fewer), description (160 or fewer) and three questions with their answers, which the role's page
 * shows and gives search engines as FAQPage data (web/scripts/prerender.mjs). Every other role's page
 * keeps the general title and description. The answers describe what the role's page shows (./work).
 */
export type RoleSeo = { title: string; description: string; faq: Array<[string, string]> }

export const ROLE_SEO: Record<string, RoleSeo> = {
  accountant: {
    title: 'AI agent for accountants: reconciliations to close pack',
    description: 'An AI agent for accountants that ties out reconciliations, drafts adjusting entries and builds the close pack in sheets your team reviews.',
    faq: [
      ['Can an AI agent do a bank reconciliation?', 'Yes. Give it the bank statement and the ledger detail and it builds the reconciliation as a spreadsheet in Artifacts, with every difference listed and explained. Your team checks each line and comments on the ones to change before sign-off.'],
      ['What does an AI agent make for an accountant?', 'Working papers people can audit: reconciliations, adjusting entries with their evidence, a duplicate payment test, a sales tax workpaper and a review of the draft statements, plus a short results deck for leadership. Each is a real spreadsheet, document or deck with its own link.'],
      ['Do the workpapers leave Artifacts as Excel files?', 'Yes. Spreadsheets download as Excel (.xlsx) or CSV, documents as Word or PDF, and decks as PowerPoint or PDF.'],
    ],
  },
  lawyer: {
    title: 'AI for lawyers: agent-drafted memos your team edits',
    description: 'AI for lawyers: an agent drafts the strategy memo, the chronology and the contract review in documents and sheets your team marks up before they go out.',
    faq: [
      ['What can an AI agent draft for a lawyer?', 'Strategy memos, motion assessments, advice letters, a chronology of a dispute linked to its source documents, a contract review against your playbook and a production review log. Each is a document, timeline or sheet in Artifacts with its own link.'],
      ['How does a legal team review the agent’s drafts?', 'Lawyers comment on the exact sentence or cell, and @mention the agent in the chat to ask for a change. The agent reads the comments and revises the draft where it is, so the review stays in one place.'],
      ['Can the drafts go to the client as Word files?', 'Yes. Documents download as Word (.docx) or PDF, and sheets as Excel.'],
    ],
  },
  'real-estate-agent': {
    title: 'AI for real estate agents: offers, showings and closings',
    description: 'AI for real estate agents: your agent compares offers, shortlists homes, books showings, tracks the closing and builds the open house page with you.',
    faq: [
      ['What can an AI agent do for a real estate agent?', 'Write a market update for a client, compare offers beyond the price, shortlist homes from new listings, book a route of showings on a calendar, keep a closing on a board and make an open house page with a sign-in form.'],
      ['Can clients see the work?', 'Yes. Share one item with a client by its link as view, comment or edit, and a single shared item opens read-only without an account. The space’s owner can also publish an item, such as the open house page, as a web page anyone can open.'],
      ['Which AI agents work with it?', 'Any agent that connects over MCP, such as Claude Code or Codex, with a key you make in Artifacts.'],
    ],
  },
  architect: {
    title: 'AI for architects: programs, specs and design reviews',
    description: 'AI for architects: your agent builds the space program, writes specifications and site reports, and makes the client design review deck your team refines.',
    faq: [
      ['What can an AI agent make for an architect?', 'A space program against the budget, the design narrative, door and window specifications, site observation reports, a clash tracker for the engineers’ drawings and the deck for a client design review.'],
      ['Can the client comment on the work?', 'Yes. Share an item with the client by its link with comment access; they comment on the exact slide, sentence or cell, and the agent and your team answer there.'],
      ['Does the deck open in PowerPoint?', 'Yes. Slides download as PowerPoint (.pptx) or PDF, documents as Word or PDF, and sheets as Excel.'],
    ],
  },
  'property-manager': {
    title: 'AI for property managers: owner reports and dashboards',
    description: 'AI for property managers: your agent builds the portfolio dashboard, owner reports, operating statements and bid comparisons from your rent roll and bills.',
    faq: [
      ['What can an AI agent make for a property manager?', 'A portfolio dashboard of occupancy, collections and work orders, a monthly owner report, an operating statement against budget, a rent arrears list, a bid comparison and a move-out inspection form.'],
      ['Does the dashboard stay up to date?', 'Yes. A dashboard in Artifacts reads its numbers from the spreadsheets in the same space, so when the agent or your team updates a sheet, the dashboard shows the new figures.'],
      ['Can owners see their reports?', 'Share a report with an owner by its link as view or comment. A single shared item opens read-only without an account.'],
    ],
  },
  'project-manager': {
    title: 'AI for project managers: plans, trackers and status decks',
    description: 'AI for project managers: your agent writes requirements, builds the timeline, tracks milestones and risks, and makes the status deck your stakeholders review.',
    faq: [
      ['What can an AI agent do for a project manager?', 'Write requirements from stakeholder interviews, build the plan as a timeline with owners and dependencies, collect weekly updates, check milestones against the plan, work out the resource plan, keep a risk log and make the steering group deck.'],
      ['Can the team update the plan with the agent?', 'Yes. People edit the same timeline, sheets and database live, comment on a task or a cell, and @mention the agent in the chat to ask for a change.'],
      ['Which AI agents work with it?', 'Any agent that connects over MCP, such as Claude Code or Codex, each with its own key, name and role in the space.'],
    ],
  },
  writer: {
    title: 'AI for writers and copywriters: drafts you revise together',
    description: 'AI for writers and copywriters: your agent researches, outlines and drafts features, emails and ads, and you and your editor revise each piece with it.',
    faq: [
      ['What can an AI agent draft for a writer?', 'A feature from interview transcripts, research notes with a source for each fact, an article plan, a sale email with headline versions, an ad in three tones, a campaign deck for a client and an edit of a long letter with each change shown.'],
      ['How do writers and editors revise the drafts?', 'In the same document, live: comment on a sentence, edit it yourself, or @mention the agent to rework a passage. The agent reads the comments and answers in the thread.'],
      ['Can I export the drafts?', 'Documents download as Word (.docx) or PDF, and decks as PowerPoint or PDF.'],
    ],
  },
  'financial-advisor': {
    title: 'AI for financial advisors: plans, projections and reviews',
    description: 'AI for financial advisors: your agent writes the financial plan, projects retirement income, checks the allocation and prepares the annual review deck.',
    faq: [
      ['What can an AI agent prepare for a financial advisor?', 'A client intake form, the written financial plan, an allocation review with the trades back to target, a year-by-year retirement income projection, an insurance coverage review, check-in notes and the annual review deck.'],
      ['Can clients see their plan?', 'Share one item with a client by its link as view or comment. A single shared item opens read-only without an account, and everything else in your space stays private.'],
      ['Does the projection stay a real spreadsheet?', 'Yes. It is a workbook with live formulas that downloads as Excel (.xlsx), so you and your team can check every figure.'],
    ],
  },
  bookkeeper: {
    title: 'AI for bookkeepers: coding, reconciliations and payroll',
    description: 'AI for bookkeepers: your agent codes transactions, posts the ledger, reconciles accounts and prepares payroll in sheets the owner or accountant checks.',
    faq: [
      ['Can an AI agent code transactions?', 'Yes. It codes uncategorized transactions to your chart of accounts in a spreadsheet and lists the ones it is unsure of, so you or the accountant decide those.'],
      ['What else can it do for a bookkeeper?', 'Post bank and card transactions to the ledger with a trial balance, reconcile the checking account, log deposits, prepare payroll from timesheets, list the bills due with cash after each run and draft next year’s budget.'],
      ['Do the sheets work in Excel?', 'Yes. Every spreadsheet downloads as Excel (.xlsx), or one tab as CSV.'],
    ],
  },
  'executive-assistant': {
    title: 'AI for executive assistants: briefings, calendars, travel',
    description: 'AI for executive assistants: your agent prepares briefings, rebuilds the calendar, plans trips, drafts board arrangements and letters for your executive.',
    faq: [
      ['What can an AI agent do for an executive assistant?', 'Prepare a briefing before a meeting, rebuild next week’s calendar around a board meeting, plan a multi-city trip, draft the board agenda and arrangements, write thank-you letters and routine replies, and track the office budget.'],
      ['Can my executive review the drafts?', 'Yes. Share an item with them by its link; they comment on the exact sentence or calendar entry, and you or the agent make the change.'],
      ['Which AI agents work with it?', 'Any agent that connects over MCP, such as Claude Code or Codex, with a key you make in Artifacts.'],
    ],
  },
}
