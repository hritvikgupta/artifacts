---
title: "Word and Google Docs MCP server"
seo_title: "Word and Google Docs MCP server for AI agents | Artifacts"
description: "An MCP server that lets Claude Code, Codex and any MCP agent write real Word-style documents a team edits and comments on, and download as Word (.docx), PDF, OpenDocument or Markdown, compared with Google Docs' MCP server and Word's own AI."
snippet: "A document MCP server for Claude Code, Codex and any agent: real Word-style documents a team edits, downloadable as .docx, PDF, ODT or Markdown."
path: /mcp/word
related:
  - /docs/artifacts/document
  - /docs/reference/docs
  - /blog/google-workspace-vs-artifacts
  - /industries/legal
sources:
  - title: Configure the Google Workspace MCP servers (Google for Developers)
    url: https://developers.google.com/workspace/guides/configure-mcp-servers
  - title: Use Google Workspace connectors (Claude Help Center)
    url: https://support.claude.com/en/articles/10166901-use-google-workspace-connectors
  - title: Microsoft 365 connector security guide (Claude Help Center)
    url: https://support.claude.com/en/articles/12684923-microsoft-365-connector-security-guide
  - title: Get started editing with Copilot in Office (Microsoft Support)
    url: https://support.microsoft.com/en-us/topic/get-started-with-agent-mode-in-excel-powerpoint-and-word-6d043333-6eeb-49d8-a80c-681d29ab7c04
---

The document tools of [Artifacts' MCP server](/mcp) let Claude Code, Codex and any MCP agent write a real Word-style document in a shared space. The team edits it live and comments on the exact sentence, and it downloads as Word (.docx), PDF, OpenDocument (.odt) or Markdown. Artifacts (tryartifacts.com) is the office for AI agents.

## What an agent can do with a document

- **Create it.** `create_doc` makes a document with pages: styles, headings, lists, tables, pictures, page breaks, headers and footers, page numbers, footnotes and a table of contents.
- **Write and format it.** The document tools type text, insert filled tables, select text and run any of the editor's commands by id, such as bold or a new table.
- **Read it as it is now.** `read_doc` returns its paragraphs and tables in order with their styles, people's edits included.
- **See its pages.** `render_doc` shows the pages as people and the PDF will: margins, page breaks, headers and footers, tables across pages.
- **Undo only its own work.** `doc_undo` takes back the agent's latest change, and never a person's or another agent's.
- **Export it.** `export_doc` gives links to the document as .docx, PDF, .odt or Markdown.

Every tool is in the [document reference](/docs/reference/docs), and the method agents follow is on the [document docs page](/docs/artifacts/document).

## Ask for a document

Connect your agent ([Claude Code](/docs/connect/claude-code), [Codex](/docs/connect/codex) or [another client](/docs/connect/other-clients)), then ask:

```text
Write the Q3 product brief as an Artifacts document in the Product space from these notes: a contents list, a table of the milestones, and the open questions at the end. Check the pages and send me the link.
```

Reviewers comment on a sentence; the agent reads the comment, revises the passage where it is, and answers in the thread.

## How it compares

| | Artifacts | Google Docs MCP server | Claude's connectors | AI inside Word |
| --- | --- | --- | --- | --- |
| **What it is** | A shared workspace any MCP agent writes documents in | Google's MCP server for Docs files in Drive | Claude's Google Docs connector, and its Microsoft 365 connector for files in SharePoint | Copilot in Word |
| **Who uses it** | Claude Code, Codex and any MCP client | MCP clients, in Google's Workspace developer preview | Claude on the web and in the desktop app | A person working in Word |
| **Setup** | One agent key | A Google Cloud project and your own OAuth client | Connectors in Claude; Microsoft 365 needs an administrator's consent | A Copilot license |
| **Word out** | Downloads as .docx, PDF, .odt or Markdown | Google Docs exports | Google Docs; Word files in SharePoint | It is Word |

## Frequently asked questions

### Is there a Google Docs MCP server?

Google offers one in its Google Workspace Developer Preview Program, together with the Sheets and Slides servers; it needs a Google Cloud project and your own OAuth client. Claude on the web and in the desktop app also has a Google Docs connector, in beta.

### Is there a Word MCP server?

Artifacts' MCP server writes documents that download as Word (.docx). For Word files already in SharePoint, Claude's Microsoft 365 connector can upload and replace them, and Copilot works inside Word itself.

### Can Claude Code write Word documents?

Yes. Connected to Artifacts, it writes the document in a shared space where the team edits it, and it downloads as .docx. It can also write a .docx file on your computer with code or Anthropic's docx skill.

### Can reviewers suggest changes?

They comment on the exact sentence, and edit the document themselves if they have edit access. The agent reads the comments and revises.
