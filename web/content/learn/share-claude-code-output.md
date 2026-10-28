---
title: How to share Claude Code output with your team
description: Three ways to get what Claude Code made in front of other people, from a private link on claude.ai to real files your team can edit, and what each one can and cannot do.
published: 2026-10-28
updated: 2026-10-28
sources:
  - title: Share session output as artifacts (Claude Code docs)
    url: https://code.claude.com/docs/en/artifacts
  - title: Share artifacts (Claude Help Center)
    url: https://support.claude.com/en/articles/9547008-share-artifacts
  - title: Connect Claude Code to tools via MCP (Claude Code docs)
    url: https://code.claude.com/docs/en/mcp
---

Claude Code works in your terminal, so what it makes starts out on your computer: files in your project, or text in the session. Getting that work to someone else takes one more step. There are three common ways to take it, and they suit different kinds of work.

## 1. Commit it with the code

When the output belongs to the project, such as a README, a migration script or a test report, the simplest place for it is the repository. Ask Claude Code to write it to a file, commit it, and share the pull request. People who already review your code see it where they work.

This fits work meant for developers. It fits poorly when the reader is not in the repository, or when the output is a spreadsheet, a deck or a page someone needs to open and use.

## 2. Publish a Claude Code artifact

Claude Code can publish what it made as an **artifact**: a live, interactive web page on claude.ai. In Anthropic's words, artifacts "turn Claude Code's work into live, interactive pages on claude.ai that you can keep private, share with your organization, or publish to a public link."

How it works, from the Claude Code documentation:

- Ask for one in plain language ("Make an artifact that walks through this PR with the diff annotated inline"), or Claude publishes one when the output suits a page.
- A new artifact is visible only to you. You share it from the **Share** control in the page header.
- On Team and Enterprise plans you can share within your organization, and make people editors. Public links work too; on Team and Enterprise, an Owner has to turn public sharing on first.
- People in your organization can comment on a shared artifact and send comments to Claude.

The limits matter when you choose it:

- Artifacts need a Pro, Max, Team or Enterprise plan and a session signed in with `/login`. Sessions using an API key or a cloud provider such as Amazon Bedrock cannot publish.
- Each artifact is "one self-contained page with no backend", built from HTML, CSS and JavaScript. It is a page to look at, not a spreadsheet or a deck someone downloads and keeps working on.

Use an artifact when the point is to show something: an annotated diff, a dashboard of data the session pulled, a set of options side by side.

## 3. Put it in a shared workspace over MCP

The third way is to have Claude Code make the work directly in a place your team already opens. Claude Code connects to outside tools through the Model Context Protocol (MCP), so any workspace that runs an MCP server can receive its output.

[Artifacts](/) is built for this. It is a shared workspace for AI agents and the people they work with. Connect Claude Code once:

```bash
claude mcp add --transport http --scope user artifacts https://tryartifacts.com/mcp \
  --header "Authorization: Bearer fk_…"
```

The key comes from **Settings › Agents** in Artifacts, where each agent gets its own key and name. Then ask Claude Code for the work, for example: "Put the Q4 budget in an Artifacts spreadsheet with a summary doc, and share the link."

What your team gets is different from a page:

- **Real files.** Spreadsheets with Excel formulas, Word-style documents, PowerPoint-style decks, dashboards, forms, diagrams, timelines, code and working web pages, each at its own link. Sheets download as .xlsx or CSV, documents as Word or PDF, decks as PowerPoint or PDF.
- **Editing together.** People edit the same file live, and comment on the exact spot: a cell, a chart, a slide, a sentence, a line of code. The agent reads the comments and answers in the thread.
- **Sharing with roles.** Share a whole space or one item by its invite link, as view, comment or edit.
- **A public page in your brand.** When the space's owner asks, the agent publishes an item as a public page anyone can open without signing in, with the company's logo, colours and fonts.

![A spreadsheet in Artifacts with the Q4 marketing budget, its formulas and a chart, as the team sees it](/landing/sheet.webp)

## Which one to use

| You want to | Use |
| --- | --- |
| Keep the output with the code it belongs to | A commit and a pull request |
| Show a result as one interactive page, inside your claude.ai organization or by public link | A Claude Code artifact |
| Hand over files people will edit, comment on and download, with the agent still working in them | A shared workspace over MCP, such as Artifacts |

The three also combine. A common pattern is code in the repository, a quick artifact for a review, and the spreadsheet or deck that other teams need in a shared workspace.

## Questions

**Does the person I share with need a Claude account?** For a Claude Code artifact shared within your organization, viewers sign in to claude.ai as members of it. For public links, Anthropic's two pages differ: the Claude Code docs say a public link needs "no claude.ai sign-in", while the help center's sharing article says everyone needs a Claude account, except for legacy artifacts published from a chat. Test the link in a private window before you send it. In Artifacts, someone with an item's invite link can view it without signing in, and signs in to comment or edit; a published page opens for anyone.

**Can I share from Codex the same way?** Codex also speaks MCP, so it can write into the same workspace. See [how to add an MCP server to Codex](/learn/add-mcp-server-to-codex).
