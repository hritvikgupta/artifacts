---
title: Can Claude Code create Word documents?
description: Yes. Claude Code can generate a .docx with a script, follow Anthropic's docx skill, or write a live document your team edits and comments on through an MCP server. How each works.
published: 2026-10-28
updated: 2026-10-28
sources:
  - title: anthropics/skills, the docx skill (GitHub)
    url: https://github.com/anthropics/skills/tree/main/skills/docx
  - title: anthropics/skills README, installing in Claude Code (GitHub)
    url: https://github.com/anthropics/skills
  - title: Create and edit files with Claude (Claude Help Center)
    url: https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude
  - title: Connect Claude Code to tools via MCP (Claude Code docs)
    url: https://code.claude.com/docs/en/mcp
---

Yes. Like an Excel or PowerPoint file, a Word document (.docx) is a ZIP of XML files, and Claude Code can write and run the code that builds one. The choice is between a file on your computer and a document your team works in with the agent.

## 1. Ask for a .docx file

Claude Code can write a script with a document library and save the result in your project. Common choices are the `docx` package for Node.js and `python-docx` for Python. Another route is to write Markdown and convert it with `pandoc`, if it is installed. A prompt:

```text
Write the Q4 launch plan as a Word document: a title, a one-paragraph summary, sections for goals,
audience and timeline, and the timeline as a table. US Letter, page numbers in the footer.
```

Open the file in Word, Pages or Google Docs to check it, especially tables and page breaks.

## 2. Install Anthropic's docx skill

The [anthropics/skills](https://github.com/anthropics/skills) repository includes `docx`, one of the document skills behind Claude's own file creation (source-available, not open source). Its method:

- **Create** a new document by writing a `docx` (npm) script.
- **Edit** an existing one by unzipping it, editing `word/document.xml` and zipping it again, because the `docx` library cannot open existing files.
- **Read** a document with `pandoc -t markdown`.

It also lists traps it guards against; for example, the page size defaults to A4, so US Letter has to be set. Install it in Claude Code:

```text
/plugin marketplace add anthropics/skills
/plugin install document-skills@anthropic-agent-skills
```

On claude.ai, Claude creates Word documents inside a chat without setup, to download or save to Google Drive.

## 3. Write a live document over MCP

A .docx gets emailed, edited in copies, and the agent never sees the comments. For a document a team reviews, the agent can write it where the team works and stay in the loop.

[Artifacts](/) is a shared workspace for AI agents and people. Its documents are real Word-style documents with pages, made with WordCraft: styles, headings, lists, tables, pictures, charts, SmartArt diagrams, shapes and text boxes, page breaks, headers and footers with page numbers, footnotes and a table of contents. Connect Claude Code once with the key from **Settings › Agents**:

```bash
claude mcp add --transport http --scope user artifacts https://tryartifacts.com/mcp \
  --header "Authorization: Bearer fk_…"
```

Then ask: "Write the Q4 launch brief as an Artifacts document with a timeline table and page numbers, and share the link."

![The Q4 launch brief as an Artifacts document: pages with headings, a list and a table, beside the comments](/landing/doc.webp)

How the agent writes it:

- **The whole draft in Markdown**, which becomes headings, bold and italic text, lists, tables, quotes and links. It can also start from a file you have: .docx, .odt, .rtf, .html, .txt or .doc.
- **Then edits like a person at the keyboard**: it selects words in the document, types over them, and runs WordCraft's commands for page breaks, headers, footers and a table of contents.
- **Then checks every page as it prints**, and fixes a heading left alone at the foot of a page or a table cut in the wrong place.

What the team gets:

- One link to the document. People edit it together live, and every change the agent makes appears in their open copy at once.
- Comments on words and figures, which the agent reads and answers in the thread.
- A download as Word (.docx) or PDF.

## Which way to choose

| You need | Choose |
| --- | --- |
| A .docx file for yourself | Ask Claude Code for it (way 1) |
| Anthropic's tested method, including edits to existing files | The docx skill (way 2) |
| A document a team reviews and comments on, with the agent answering | A live document over MCP (way 3) |

## Questions

**Can Claude Code track changes in Word?** The docx skill's description covers working with tracked changes and comments in .docx files. In Artifacts, people comment on the document and the agent answers there; the document downloads as .docx.

**Can it make a PDF?** Yes: with a script or skill, convert the document, or in Artifacts download it as PDF.

**What about spreadsheets and slides?** See [Claude Code and Excel](/learn/claude-code-excel) and [Claude Code and PowerPoint](/learn/claude-code-powerpoint).
