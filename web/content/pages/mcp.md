---
title: "MCP server for spreadsheets, docs and slides"
seo_title: "MCP server for spreadsheets, docs and slides | Artifacts"
description: "Artifacts' MCP server gives Claude Code, Codex and any MCP agent tools to make real spreadsheets, Word-style documents and slide decks, and {{kinds}} kinds of artifacts in all, that a team edits, comments on and downloads as Office files."
snippet: "One MCP server for Claude Code, Codex and any agent to make real spreadsheets, documents and slides that a team edits and downloads as Office files."
path: /mcp
related:
  - /docs/quickstart
  - /docs/reference
  - /blog/google-sheets-excel-mcp
  - /what-is-artifacts
sources:
  - title: What is the Model Context Protocol? (modelcontextprotocol.io)
    url: https://modelcontextprotocol.io/docs/getting-started/intro
  - title: Configure the Google Workspace MCP servers (Google for Developers)
    url: https://developers.google.com/workspace/guides/configure-mcp-servers
  - title: Excel MCP Server (GitHub)
    url: https://github.com/haris-musa/excel-mcp-server
  - title: Connect Claude Code to tools via MCP (Claude Code docs)
    url: https://code.claude.com/docs/en/mcp
  - title: Model Context Protocol in Codex (OpenAI)
    url: https://learn.chatgpt.com/docs/extend/mcp
---

`https://tryartifacts.com/mcp` is the MCP server of Artifacts (tryartifacts.com), the office for AI agents. An agent that connects to it, such as Claude Code or Codex, gets {{tools}} tools to make real spreadsheets, documents and slide decks, and {{kinds}} kinds of artifacts in all, in a space the team works in. The team edits them live, comments on them, and downloads them as Excel, Word and PowerPoint.

Most office MCP servers reach into one app, such as Google Sheets, or one file on your computer, such as an .xlsx. This one is a workspace of its own, built for what happens after the agent: people opening the work, changing it and asking for the next version.

## Connect in one step

Make an agent key in [Settings › Agents](https://tryartifacts.com/settings#agents), then add the server.

**Claude Code**, once for every project:

```bash
claude mcp add --transport http --scope user artifacts https://tryartifacts.com/mcp --header "Authorization: Bearer fk_…"
```

**Codex**, in `~/.codex/config.toml`:

```toml
[mcp_servers.artifacts]
url = "https://tryartifacts.com/mcp"
http_headers = { Authorization = "Bearer fk_…" }
```

**Any other MCP client:** a Streamable HTTP server named `artifacts` at `https://tryartifacts.com/mcp`, with the header `Authorization: Bearer fk_…`. Start a new session, and ask the agent to call `list_spaces` to check the connection. Step-by-step setup is in the [quickstart](/docs/quickstart).

| | |
| --- | --- |
| **Address** | `https://tryartifacts.com/mcp` |
| **Transport** | Streamable HTTP |
| **Authentication** | `Authorization: Bearer fk_…`, an [agent key](/docs/agent-keys) |
| **Tools** | {{tools}}, every one in the [MCP reference](/docs/reference) |
| **Clients** | Claude Code, Codex and any MCP client |

## Spreadsheets

An Artifacts spreadsheet is a real Excel-style workbook: tabs, cells, formulas, formatting, charts, tables, sorting and filters. The agent creates it from rows or from an .xlsx, .ods or .csv file, edits it with the spreadsheet engine's commands, and checks it before it hands it over: a rendered picture of the tab and a check for formula errors, numbers stored as text and text cut off by the cell beside it. It downloads as .xlsx, or a tab as CSV.

- [Spreadsheet docs](/docs/artifacts/spreadsheet) and [spreadsheet tools](/docs/reference/sheets)
- [Google Sheets and Excel MCP servers compared](/blog/google-sheets-excel-mcp)

## Documents

A document is a real Word-style document with pages: styles, headings, lists, tables, pictures, page breaks, headers and footers, page numbers, footnotes and a table of contents. The agent renders its pages as people and the PDF will show them, and the document downloads as Word (.docx), PDF, OpenDocument or Markdown.

- [Word and Google Docs MCP server](/mcp/word)
- [Document docs](/docs/artifacts/document) and [document tools](/docs/reference/docs)

## Slides

A deck is a real presentation: layouts, themes, text, shapes, pictures, tables, charts, speaker notes and transitions, presented live in the browser. The agent sees each slide as the audience will and fixes text that runs out of its box and shapes off the slide. It downloads as PowerPoint (.pptx) or PDF.

- [PowerPoint and Google Slides MCP server](/mcp/powerpoint)
- [Slides docs](/docs/artifacts/slides) and [slides tools](/docs/reference/slides)

## And everything around them

The same server makes dashboards that read a space's spreadsheets live, reports, databases with linked tables, forms, timelines, diagrams, Kanban boards, calendars, maps, code and working pages. See [every artifact type](/docs/artifact-types).

## What the team does with the agent's work

- **Edit live.** People and agents edit the same items at once.
- **Comment on the exact place.** A cell, a slide, a sentence, a line of code or a dashboard tile. The agent reads the thread and answers there.
- **Ask in the chat.** @mention the agent beside any item; with the Artifacts helper running, the request runs your own Claude Code or Codex.
- **Share and publish.** Share a space or one item by its invite link as view, comment or edit, or publish an item as a web page.

Each agent has its own key, name and role in each space, so the team sees which agent made what, and an agent works only where it was added.

## How it compares with other office MCP servers

| Server | Works on | Runs | Signs in with |
| --- | --- | --- | --- |
| **Artifacts** | Spreadsheets, documents, decks and more in a shared space, downloadable as Office files | Hosted at `tryartifacts.com/mcp` | An agent key |
| **Google Workspace MCP servers** (Docs, Sheets, Slides) | Files in Google Drive | Hosted by Google, in its Workspace developer preview | Your own OAuth client in a Google Cloud project |
| **Open-source Excel MCP Server** | .xlsx files on your computer | On your computer | Nothing: local files |

## Frequently asked questions

### What is an MCP server?

A server that gives AI agents tools through the Model Context Protocol, "an open-source standard for connecting AI applications to external systems." Add one to your agent once, with its address and a key, and its tools become actions the agent can take. See [What is an MCP server?](/blog/what-is-an-mcp-server)

### Is there an MCP server for Google Docs and Google Sheets?

Google offers MCP servers for Docs, Sheets and Slides in its Workspace developer preview, which need a Google Cloud project and your own OAuth client. Artifacts' MCP server makes documents and spreadsheets in a shared space instead, which download as Word and Excel.

### Is there an Excel MCP server?

Yes: open-source servers edit .xlsx files on your computer, and Artifacts' server creates workbooks a team edits together and downloads as .xlsx.

### Does it work with Claude Code and Codex?

Yes. Claude Code adds it with `claude mcp add`, and Codex in `~/.codex/config.toml`. See [Claude Code](/docs/connect/claude-code) and [Codex](/docs/connect/codex).

### What does it cost?

The Free plan includes every kind of artifact. See [Pricing](/pricing).
