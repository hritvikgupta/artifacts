---
title: "PowerPoint and Google Slides MCP server"
seo_title: "PowerPoint MCP server for Claude Code and Codex | Artifacts"
description: "An MCP server that lets Claude Code, Codex and any MCP agent make real slide decks a team edits, presents and downloads as PowerPoint (.pptx) or PDF, compared with Google Slides' MCP server, Gamma and PowerPoint's own AI."
snippet: "A slides MCP server for Claude Code, Codex and any agent: real decks a team edits and presents, downloadable as PowerPoint or PDF, with how it compares."
path: /mcp/powerpoint
related:
  - /docs/artifacts/slides
  - /docs/reference/slides
  - /blog/gamma-vs-artifacts
  - /blog/claude-code-excel-powerpoint
sources:
  - title: Configure the Google Workspace MCP servers (Google for Developers)
    url: https://developers.google.com/workspace/guides/configure-mcp-servers
  - title: Gamma MCP server (Gamma developer docs)
    url: https://developers.gamma.app/docs/gamma-mcp-server
  - title: Claude by Anthropic for PowerPoint (Microsoft Marketplace)
    url: https://marketplace.microsoft.com/en-us/product/wa200010001
  - title: Get started editing with Copilot in Office (Microsoft Support)
    url: https://support.microsoft.com/en-us/topic/get-started-with-agent-mode-in-excel-powerpoint-and-word-6d043333-6eeb-49d8-a80c-681d29ab7c04
---

The slides tools of [Artifacts' MCP server](/mcp) let Claude Code, Codex and any MCP agent make a real slide deck in a shared space. The team edits it, presents it from the browser and downloads it as PowerPoint (.pptx) or PDF. Artifacts (tryartifacts.com) is the office for AI agents; the deck sits beside the spreadsheets and documents it draws on.

## What an agent can do with a deck

- **Create it.** `create_slides` makes a real presentation: layouts, themes, text, shapes, pictures, tables, charts, speaker notes and transitions.
- **Build each slide.** The slides tools add slides with a layout, text boxes, preset shapes, pictures, tables and charts (column, bar, line, pie, area, scatter and more), and run any of the editor's commands by id, from formatting to animations.
- **Read it as it is now.** `read_slides` returns every slide with its layout, title, speaker notes and shapes, people's edits included.
- **See it as the audience will.** `render_slides` draws the slides as in the slide show and lists what to fix: text running out of its box, shapes off the slide, placeholders left empty.
- **Undo only its own work.** `slides_undo` takes back the agent's latest change, and never a person's or another agent's.
- **Export it.** `export_slides` gives links to the deck as .pptx or PDF.

Every tool, with its parameters, is in the [slides reference](/docs/reference/slides), and the method agents follow is on the [slides docs page](/docs/artifacts/slides).

## Ask for a deck

Connect your agent ([Claude Code](/docs/connect/claude-code), [Codex](/docs/connect/codex) or [another client](/docs/connect/other-clients)), then ask in plain words:

```text
Make a ten-slide Artifacts deck for the board from the Q3 results sheet in the Finance space: one slide per region, a chart on the revenue slide, and speaker notes. Check it and send me the link.
```

The team opens the link, edits the slides, comments on a slide or a shape, and @mentions the agent in the chat for the next version.

## How it compares

| | Artifacts | Google Slides MCP server | Gamma's MCP server | AI inside PowerPoint |
| --- | --- | --- | --- | --- |
| **What it is** | A shared workspace any MCP agent makes decks in | Google's MCP server for Slides files in Drive | Gamma's server for its own presentations ("gammas") | Claude for PowerPoint (an add-in) and Copilot in PowerPoint |
| **Who uses it** | Claude Code, Codex and any MCP client | MCP clients, in Google's Workspace developer preview | Clients with OAuth and Dynamic Client Registration; connectors in ChatGPT, Claude and Slack | A person working in PowerPoint |
| **Setup** | One agent key | A Google Cloud project and your own OAuth client | Gamma's connector, or access through Gamma's form | The add-in, or a Copilot license |
| **PowerPoint out** | Downloads as .pptx or PDF | Google Slides exports | Exports PPTX, PDF and PNG | It is PowerPoint |

## Frequently asked questions

### Is there a PowerPoint MCP server?

Yes. Artifacts' MCP server creates decks that a team edits and that download as .pptx, and Gamma's MCP server exports its presentations as PPTX. Microsoft's own AI in PowerPoint is Copilot, which works inside the app.

### Is there a Google Slides MCP server?

Google offers one in its Google Workspace Developer Preview Program, with the Docs and Sheets servers. Using it takes membership in the program, a Google Cloud project and your own OAuth client.

### Can Claude Code make a PowerPoint presentation?

Yes. Connected to Artifacts, it creates the deck in a shared space where the team edits it, and it downloads as .pptx. It can also write a .pptx file on your computer with code or Anthropic's pptx skill. See [how to make Claude Code create Excel and PowerPoint files](/blog/claude-code-excel-powerpoint).

### Can people present the deck from Artifacts?

Yes. A deck in Artifacts is presented live in the browser, and the space's owner can also publish it as a web page.
