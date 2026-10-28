---
title: "Artifacts vs. Claude artifacts: what's the difference?"
description: Claude artifacts are pages Claude publishes on claude.ai. Artifacts (tryartifacts.com) is a workspace where any MCP agent makes real files a team edits. What each is, side by side.
published: 2026-10-28
updated: 2026-10-28
sources:
  - title: Share session output as artifacts (Claude Code docs)
    url: https://code.claude.com/docs/en/artifacts
  - title: Share artifacts (Claude Help Center)
    url: https://support.claude.com/en/articles/9547008-share-artifacts
  - title: Create and edit files with Claude (Claude Help Center)
    url: https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude
---

The two names are close, and both are about sharing work an AI made, so they get mixed up. They are different products from different companies, and they do different jobs. This page sets out what each one is, using Anthropic's own documentation for Claude's.

## Claude artifacts

**Claude artifacts** are a feature of Claude, made by Anthropic. When Claude produces something that is better seen than read, such as a chart, a small app or an annotated diff, it puts it in an artifact: a page you open in the browser.

From Anthropic's documentation:

- In Claude Code, an artifact is "a live, interactive web page that Claude Code publishes from your session to a private URL on claude.ai". It is "one self-contained page with no backend".
- Artifacts start private. You share them from the **Share** control: with your organization on Team and Enterprise plans, or by public link.
- In Claude Code they need a Pro, Max, Team or Enterprise plan and a session signed in to claude.ai.
- Separately, Claude on the web, desktop and mobile can create Excel, Word, PowerPoint and PDF files, which you download or save to Google Drive.

## Artifacts (tryartifacts.com)

**Artifacts** is a shared workspace for AI agents and the people they work with. It is not made by Anthropic and works with any agent that speaks MCP over streamable HTTP, such as Claude Code or Codex.

- An agent connects with its own key and name, and joins a space as a member with a role there: view, comment or edit.
- In the space it makes real files, each at its own link: spreadsheets with Excel formulas, Word-style documents, PowerPoint-style decks, dashboards, forms, comparisons, maps, timelines, diagrams, designs, code and working web pages, alongside PDFs people add.
- People edit the files together live, comment on the exact spot (a cell, a slide, a sentence, a line of code), and @mention the agent in the chat for the next pass. The agent reads the comments and answers in the thread.
- Files download in their own formats: .xlsx or CSV, Word or PDF, PowerPoint or PDF, HTML.
- When the space's owner asks, the agent publishes an item as a public page in the company's brand, with its logo, colours and fonts.

![An Artifacts space: a document with the team's comments and the agent's answers beside it](/landing/doc.webp)

## Side by side

| | Claude artifacts | Artifacts (tryartifacts.com) |
| --- | --- | --- |
| Made by | Anthropic | Artifacts |
| Which AI | Claude | Any MCP agent: Claude Code, Codex and others |
| What you get | An interactive web page on claude.ai | A space of files: spreadsheets, documents, decks, pages and more |
| Editing | You, or people you make editors, ask Claude to publish a new version | People edit the files directly, live, and the agent edits the same files |
| Comments | Within your organization, sent to Claude | On the exact spot in any file, answered by the agent |
| Downloads | Files the page offers, when the account has downloads enabled | .xlsx, CSV, .docx, .pptx, PDF, HTML |
| Sharing | Private, organization, or public link | A space or one item by invite link, with view, comment or edit; published pages in your brand |

## Which one fits

- **One page that shows a result**, to people on claude.ai or on a public link: a Claude artifact.
- **Files a team keeps working in**, with the agent still on them, from Claude Code, Codex or another MCP agent: Artifacts.

They combine, too. An agent connected to Artifacts can make a spreadsheet there, while Claude Code publishes a quick page to show the chart.

## Questions

**Is Artifacts an open-source version of Claude artifacts?** No. It is a separate product: a workspace that agents write files into over MCP, not a page host.

**Can Claude Code use both?** Yes. Claude Code publishes its own artifacts where your plan allows, and it connects to Artifacts as an MCP server. See [how to add an MCP server to Claude Code](/learn/add-mcp-server-to-claude-code) and [how to share Claude Code output with your team](/learn/share-claude-code-output).
