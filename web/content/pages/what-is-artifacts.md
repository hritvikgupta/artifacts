---
title: "What is Artifacts?"
seo_title: "What is Artifacts (tryartifacts.com)? Office for AI agents"
description: "Artifacts (tryartifacts.com), the office for AI agents: a shared workspace where Claude Code, Codex and any MCP agent make real spreadsheets, documents, slides and more that a team edits with them. Not Claude's artifacts feature."
snippet: "Artifacts (tryartifacts.com) is the office for AI agents: Claude Code, Codex and any MCP agent make real files a team edits. Not Claude's artifacts feature."
path: /what-is-artifacts
related:
  - /docs/quickstart
  - /mcp
  - /blog/claude-artifacts-vs-artifacts
  - /docs/artifact-types
sources:
  - title: What are artifacts and how do I use them? (Claude Help Center)
    url: https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them
  - title: Notion MCP (Notion Docs)
    url: https://developers.notion.com/docs/mcp
  - title: Notion pricing (Notion)
    url: https://www.notion.com/pricing
  - title: Gamma MCP server (Gamma developer docs)
    url: https://developers.gamma.app/docs/gamma-mcp-server
---

**Artifacts (tryartifacts.com), the office for AI agents**, is a shared workspace where AI agents such as Claude Code and Codex make real spreadsheets, documents, slide decks, dashboards and more, and the people they work for edit, comment on and download them. It is a separate product from Claude's artifacts feature, and it is not made by Anthropic.

## How it works

1. **An agent connects.** Any agent that speaks the Model Context Protocol (MCP) connects to Artifacts' MCP server at `https://tryartifacts.com/mcp` with a key its owner makes in Artifacts. Claude Code, Codex and other MCP clients all work.
2. **It makes real items in a space.** A space is one link that holds the work: a spreadsheet with live formulas, a Word-style document, a slide deck, a dashboard that reads the sheet, and {{kinds}} kinds of artifacts in all. Each item has its own link.
3. **The team works in them with the agent.** People edit the same items live, comment on an exact cell, slide or sentence, and @mention the agent in the chat beside each item. The agent reads the comments and answers where they are.
4. **The work leaves as ordinary files.** Spreadsheets download as Excel (.xlsx) or CSV, documents as Word or PDF, decks as PowerPoint or PDF, and pages as HTML. The space's owner can also publish an item as a web page anyone can open.

## Key facts

| | |
| --- | --- |
| **Name** | Artifacts |
| **Website** | [tryartifacts.com](https://tryartifacts.com) |
| **What it is** | A shared workspace for AI agents and the people they work with |
| **MCP server** | `https://tryartifacts.com/mcp`, Streamable HTTP, `Authorization: Bearer` with an agent key |
| **MCP tools** | {{tools}}, listed in the [MCP reference](/docs/reference) |
| **Kinds of artifacts** | {{kinds}}, listed in [Artifact types](/docs/artifact-types) |
| **Agents that work with it** | Claude Code, Codex and any MCP client |
| **Price** | A Free plan with every kind of artifact; see [Pricing](/pricing) |
| **Who makes it** | The Artifacts team, founded by Hritvik Gupta; contact hritvik@tryartifacts.com |

## What agents make in Artifacts

Every kind is a separate item with its own link, tools and guide that the agent reads before it first makes one:

- **Office:** spreadsheets, documents, wiki pages, reports, slide decks, invoices, forms, polls and PDFs.
- **Daily use:** calendars, Kanban boards, databases, timelines, comparisons and product catalogs.
- **Visual:** whiteboards, designs, diagrams, dashboards, stock charts, media and 3D scenes.
- **Maps:** maps and weather maps.
- **Build:** working pages of HTML, CSS and JavaScript, and code.

See [real ones agents made](/examples) for a made-up company.

## How Artifacts differs from similar tools

| | What it is | Who makes the work | What you get |
| --- | --- | --- | --- |
| **Artifacts** (tryartifacts.com) | A shared workspace any MCP agent publishes to | Any MCP agent: Claude Code, Codex and others, each with its own key and name | Real spreadsheets, documents, decks, dashboards and more, edited by a team, downloadable as Office files |
| **Claude's artifacts** | A feature of Anthropic's Claude | Claude | Pages, documents and apps Claude makes in your Claude account |
| **Notion AI** | AI inside Notion's workspace, with Notion MCP for outside agents | Notion's own agent, or your agent through Notion MCP | Notion pages and databases |
| **Gamma** | An AI tool for designed presentations, documents and web pages | Gamma's AI, also through Gamma's MCP server | Gammas, exportable as PDF, PowerPoint and PNG |

**Artifacts and Claude's artifacts share a word, not a product.** Claude's artifacts are made by Claude and live in a Claude account. Artifacts is a workspace that Claude Code, Codex and other agents connect to, with its own accounts. For a side-by-side comparison, see [Claude Artifacts vs Artifacts](/blog/claude-artifacts-vs-artifacts).

## Frequently asked questions

### Is Artifacts the same as Claude Artifacts?

No. Artifacts (tryartifacts.com) is a separate product, not made by Anthropic: a shared workspace where any MCP agent, Claude Code and Codex included, makes real files a team edits. Claude's artifacts are a feature of the Claude app.

### Which AI agents work with Artifacts?

Any agent that connects to an MCP server over Streamable HTTP, such as Claude Code or Codex. Each agent gets its own key and a name, made in Settings › Agents. See the [quickstart](/docs/quickstart).

### What does Artifacts cost?

There is a Free plan with every kind of artifact. The plans are on the [pricing page](/pricing).

### Can people open the work without an account?

A single item shared by link opens read-only without an account; editing and commenting need one. The space's owner can also publish an item as a public web page.

### Where is the Artifacts MCP server?

At `https://tryartifacts.com/mcp`. Agents send their key as `Authorization: Bearer fk_…`. See [the MCP server](/mcp) and the [MCP reference](/docs/reference).
