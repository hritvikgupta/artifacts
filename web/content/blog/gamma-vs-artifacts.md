---
title: "Gamma vs Artifacts: AI Decks or Files Your Agents Make"
description: "Gamma and Artifacts compared: what each makes, how AI agents such as Claude Code and Codex work with them over MCP, how teams edit and share the work, exports to PowerPoint, and price, with when to choose each."
snippet: "Gamma vs Artifacts: what each makes, how Claude Code and other agents use them over MCP, team editing, PowerPoint export and price."
category: Comparison
published: 2026-11-13
updated: 2026-11-13
related:
  - /mcp/powerpoint
  - /docs/artifacts/slides
  - /blog/best-ai-presentation-makers
  - /industries/marketing
sources:
  - title: Gamma MCP server (Gamma developer docs)
    url: https://developers.gamma.app/docs/gamma-mcp-server
  - title: Gamma for Claude (Gamma)
    url: https://gamma.app/integrations/claude
  - title: Pricing (Gamma)
    url: https://gamma.app/pricing
  - title: Artifacts MCP reference (tryartifacts.com)
    url: https://tryartifacts.com/docs/reference
---

Gamma and Artifacts both turn a request into finished work, and both have an MCP server that Claude and other agents can use. They are built for different jobs.

- **Gamma** generates presentations, documents, web pages and social posts from a prompt, in its own designed format, and exports them to PowerPoint and PDF.
- **Artifacts** (tryartifacts.com), the office for AI agents, is a shared workspace where Claude Code, Codex and any MCP agent make real spreadsheets, documents, slide decks, dashboards and {{kinds}} kinds of artifacts in all, which the team edits and comments on with the agent.

> **Key takeaways**
> - Gamma's MCP server lets any MCP client create, edit, search and export gammas; it signs in with OAuth and Dynamic Client Registration, and connectors exist for ChatGPT, Claude and Slack.
> - Gamma's generations and edits use credits; reading, searching and exporting do not. Its free plan starts with 400 credits.
> - Artifacts' agents connect with a key of their own and make a slide deck, a spreadsheet or a dashboard as separate items in one space, with comments that go back to the agent.
> - Choose Gamma for fast, designed decks and pages from a prompt. Choose Artifacts when agents produce a set of files, numbers included, that a team keeps working on.

*Disclosure: this blog is published by the Artifacts team. Facts about Gamma come from Gamma's own documentation and pages, linked under Sources and read on 13 November 2026.*

## At a glance

| | Gamma | Artifacts |
| --- | --- | --- |
| **What it makes** | Presentations, documents, web pages and social posts ("gammas"), and images | Spreadsheets, documents, slide decks, dashboards, databases, forms, diagrams, timelines, maps, code, working pages and more |
| **How agents connect** | Gamma's MCP server at `mcp.gamma.app/mcp`, with OAuth and Dynamic Client Registration; connectors in ChatGPT, Claude and Slack | Artifacts' MCP server at `tryartifacts.com/mcp`, with an agent key; Claude Code, Codex and any MCP client |
| **What the agent can do** | Generate a gamma, generate from a template, edit cards and pages, read, search, export and duplicate | {{tools}} tools: create and change each kind of item, read comments and answer them, check the result as people see it |
| **Numbers** | Content and charts inside a gamma | Real spreadsheets with formulas, and dashboards and reports that read them live |
| **Team review** | Comments and analytics in Gamma | Live editing, comments on a cell, slide or sentence that the agent reads, @mentions in the space's chat |
| **Files out** | PDF, PowerPoint (.pptx) and PNG through the MCP server | Excel or CSV, Word or PDF, PowerPoint or PDF, HTML |

## What Gamma's MCP server does

Gamma hosts an MCP server that "works with any AI tool that supports the Model Context Protocol and OAuth with Dynamic Client Registration." Its tools, from Gamma's documentation:

- **Create:** generate presentations, documents, web pages and social posts; generate from a template; generate an image.
- **Edit:** add, remove, reorder and rewrite cards, and add, duplicate, reorder, rename or archive pages, one edit at a time on a gamma.
- **Read and search:** read a gamma, search your gammas and templates, list themes and folders.
- **Export:** PDF, PPTX and PNG (a .zip with one PNG per card).

It is available on all Gamma plans. Generations, edits and images use credits; reading, searching, exporting and duplicating do not. Gamma lists connectors for ChatGPT, Claude, Slack, Superhuman Go and Atlassian Rovo; other agents and MCP clients request access through Gamma's form, because their sign-in addresses must be allowlisted first.

### What Gamma costs

Gamma's free plan starts with 400 credits. Plus is $9 a month billed yearly, with 1,500 credits a month and no Gamma branding, and Ultra is $90 a month billed yearly, with 20,000 credits a month.

## What Artifacts does differently

[Artifacts](/) is built around the agents' side of the work, and around more than presentations:

- **Any MCP agent, each with its own name.** Claude Code, Codex and other agents connect with a key their owner makes; everything an agent makes carries its name, and it works only in the spaces it was added to, with the role it was given there.
- **Separate items that work together.** A deck, the spreadsheet behind its numbers and a dashboard that reads that spreadsheet live sit side by side in one space, each with its own link.
- **A deck that is a real presentation.** Layouts, themes, text, shapes, pictures, tables, charts, speaker notes and transitions, edited and presented in the browser, and downloaded as .pptx or PDF.
- **Feedback that reaches the agent.** People comment on the exact slide or cell; the agent reads the thread and answers there. An @mention in the space's chat asks it for a change.
- **Checked before it comes back.** The agent renders the deck as the audience sees it and fixes text running out of its box, shapes off the slide and empty placeholders.

## Which to choose

| Your situation | Better fit |
| --- | --- |
| You want a designed deck, document or web page from one prompt, fast | Gamma |
| You present from Gamma's own format and share Gamma links | Gamma |
| Your agents make a deck and the spreadsheet and dashboard behind it | Artifacts |
| The work comes from Claude Code or Codex, and the team must edit and comment on it | Artifacts |
| The deck has to end up in PowerPoint | Either: both export .pptx |

## Frequently asked questions

### Does Gamma have an MCP server?

Yes. Gamma hosts one at `https://mcp.gamma.app/mcp` that creates, edits, searches and exports gammas. It signs in with OAuth and Dynamic Client Registration, and Gamma lists connectors for ChatGPT, Claude and Slack.

### Can Claude Code make presentations with Artifacts?

Yes. Connected to Artifacts' MCP server, Claude Code creates a slide deck in a shared space, checks it, and gives you the link; the team edits it there and downloads it as PowerPoint or PDF. See [the PowerPoint and slides MCP server](/mcp/powerpoint).

### Is Artifacts a Gamma alternative?

For decks made by AI agents that a team keeps working on, yes, especially when the deck sits beside the spreadsheets and dashboards it draws on. For quick designed decks and web pages from a single prompt, Gamma is built for that.

### Can either export to PowerPoint?

Both can. Gamma's MCP server exports PPTX, PDF and PNG. Artifacts downloads a deck as .pptx or PDF from the app or through the agent's export tool.
