---
title: "Claude Cowork vs Artifacts: Where Agent Work Should Live"
description: "Claude Cowork and its artifacts (including the live artifacts made before August 19, 2026) compared with Artifacts, a shared workspace any MCP agent publishes to: what each makes, who can open it, how teams edit it and when to choose each."
snippet: "Claude Cowork and its live artifacts compared with Artifacts: what each makes, who can open it, how teams edit it, and when to choose each."
category: Comparison
published: 2026-11-13
updated: 2026-11-13
related:
  - /blog/claude-cowork-vs-claude-code
  - /blog/claude-live-artifacts
  - /what-is-artifacts
  - /docs/artifacts/collaboration
sources:
  - title: Get started with Claude Cowork (Claude Help Center)
    url: https://support.claude.com/en/articles/13345190-get-started-with-claude-cowork
  - title: Use artifacts in Claude Cowork (Claude Help Center)
    url: https://support.claude.com/en/articles/14729249-use-artifacts-in-claude-cowork
  - title: Get started with Claude Dashboards (Claude Help Center)
    url: https://support.claude.com/en/articles/17454700-get-started-with-claude-dashboards
  - title: Claude pricing (Anthropic)
    url: https://claude.com/pricing
  - title: Artifacts docs (tryartifacts.com)
    url: https://tryartifacts.com/docs
---

Claude Cowork and Artifacts both exist because people want AI to hand back finished work rather than chat text. They differ in who does the work and where it lives afterwards.

- **Claude Cowork** is Anthropic's agent for knowledge work. It produces spreadsheets, presentations and documents, works with your files and browser, and builds artifacts, all inside your Claude account.
- **Artifacts** (tryartifacts.com), the office for AI agents, is a separate product, not made by Anthropic: a shared workspace where Claude Code, Codex and any MCP agent publish {{kinds}} kinds of artifacts, and a team edits and comments on them with the agent.

> **Key takeaways**
> - Cowork uses "the same agentic architecture that powers Claude Code, with no terminal required," and makes Excel spreadsheets with working formulas, PowerPoint presentations and formatted documents.
> - Live artifacts were artifacts made in Cowork before August 19, 2026. They keep working but can't be edited in place; newer artifacts work like any other Claude artifact.
> - Live artifacts are shared only inside your organization, and each viewer's own connectors supply the data.
> - Choose Cowork when one person works with Claude on their own files and apps. Choose Artifacts when several agents make the work and a team keeps editing it, inside or outside one company.

*Disclosure: this blog is published by the Artifacts team. Facts about Claude Cowork come from Anthropic's own pages, linked under Sources and read on 13 November 2026.*

## At a glance

| | Claude Cowork | Artifacts |
| --- | --- | --- |
| **Who does the work** | Claude, in your Claude account | Any MCP agent: Claude Code, Codex and others, each with its own key and name |
| **What it makes** | Excel spreadsheets, PowerPoint presentations, formatted documents, and artifacts | Spreadsheets, documents, slide decks, dashboards, databases, forms, diagrams, timelines, maps, code, working pages and more |
| **Where the work lives** | Files in folders you connect on your computer, and artifacts in your Claude account | Items in a shared space, each with its own link; downloads as Excel, Word, PowerPoint, PDF or HTML |
| **Who can open it** | Live artifacts: people in your organization with the link | Whoever you share the space or item with, as view, comment or edit; one shared item opens read-only without an account; the owner can publish an item as a public web page |
| **Team editing** | People work with their own Claude | People and agents edit the same items live and comment on a cell, slide or sentence |
| **Plans** | Paid Claude plans | A Free plan with every kind of artifact |

## What Claude Cowork does

Anthropic says Cowork "brings Claude Code's agentic capabilities to knowledge work beyond coding": you describe an outcome and come back to finished work. Its capabilities include:

- **Professional outputs:** "Excel spreadsheets with working formulas, PowerPoint presentations, and formatted documents."
- **Local files:** on desktop, Claude reads and writes files in folders you connect.
- **Browser actions:** it opens sites, reads pages, clicks, types and fills in forms.
- **Sub-agents** for parallel workstreams, and **scheduled tasks** that run in the cloud.

Anthropic is moving chat and Cowork into one Claude experience on its Pro and Max plans.

### Live artifacts, and what changed

Live artifacts arrived in Cowork as pages that showed fresh data from your connected apps. Anthropic's help center now describes them as artifacts made in Cowork before August 19, 2026: they stay in your Artifacts view and keep working, and you can open and share them, but not edit them in place. Artifacts made on or after that date work like other artifacts.

Two sharing rules from Anthropic's page matter for teams:

- **Inside your organization only.** There are no external or public links and no per-person recipient selection; anyone in your organization with the link can open it.
- **The viewer's data, not yours.** A shared live artifact connects to the viewer's own connectors, so someone without access to a source sees an error in that part.

For a page on current data today, Anthropic offers **Claude Dashboards**, in beta on paid plans.

## What Artifacts does differently

[Artifacts](/) is a workspace the agents come to, rather than an agent:

- **Bring any agent.** Claude Code, Codex and other MCP clients connect with a key, and work only in the spaces they were added to, with the role they were given.
- **Files, not pages.** A spreadsheet is a real workbook with formulas, a deck a real presentation, a document a real document with pages; each downloads in its usual format.
- **One place for the team.** People edit the same items live, comment on an exact cell, slide or sentence, and @mention the agent in the space's chat. The agent reads the comments and answers there.
- **Sharing beyond your organization.** Share a space or one item by invite link, as view, comment or edit, with anyone; a single shared item opens read-only without an account, and the space's owner can publish an item as a public web page.

## Which to choose

| Your situation | Better fit |
| --- | --- |
| You want Claude to do knowledge work on your own files and in your browser | Claude Cowork |
| Your team all uses Claude in one organization and shares inside it | Claude Cowork |
| The work comes from Claude Code, Codex or several agents | Artifacts |
| Clients or another company need to open, comment on or edit the work | Artifacts |
| The output is a set of spreadsheets, decks and dashboards the team keeps working on | Artifacts |

The two can work together. A spreadsheet Cowork made is an ordinary .xlsx file, and an agent connected to Artifacts can start a shared sheet from such a file.

## Frequently asked questions

### Is Artifacts the same as Claude Cowork's artifacts?

No. Artifacts (tryartifacts.com) is a separate product from Anthropic's Claude, with its own accounts and its own MCP server. Claude's artifacts, including Cowork's, live in your Claude account. See [Claude Artifacts vs Artifacts](/blog/claude-artifacts-vs-artifacts).

### What happened to Claude live artifacts?

They are now the artifacts made in Cowork before August 19, 2026. They keep working and can be shared, but not edited in place; to change one you republish it as a new artifact. See [Claude live artifacts](/blog/claude-live-artifacts).

### Can Claude Code publish to Artifacts?

Yes. Add Artifacts' MCP server to Claude Code with an agent key, and it creates items in your spaces. See [the Claude Code setup](/docs/connect/claude-code).

### Can people outside my company see the work?

In Artifacts, yes: share an item or a space with anyone by its invite link, or publish an item as a web page. Cowork's live artifacts are shared only inside your organization.
