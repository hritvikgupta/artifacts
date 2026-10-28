---
title: Can Claude Code create Excel spreadsheets?
description: Yes. Claude Code can write .xlsx files with a script, use Anthropic's xlsx skill, or build a live workbook your team edits through an MCP server. Here is how each works and when to pick it.
published: 2026-10-28
updated: 2026-10-28
sources:
  - title: anthropics/skills, the xlsx skill (GitHub)
    url: https://github.com/anthropics/skills/tree/main/skills/xlsx
  - title: anthropics/skills README, installing in Claude Code (GitHub)
    url: https://github.com/anthropics/skills
  - title: Create and edit files with Claude (Claude Help Center)
    url: https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude
  - title: Connect Claude Code to tools via MCP (Claude Code docs)
    url: https://code.claude.com/docs/en/mcp
  - title: Configure the Sheets MCP server (Google for Developers)
    url: https://developers.google.com/workspace/sheets/api/guides/configure-mcp-server
---

Yes. Claude Code runs commands on your computer, so it can produce a real Excel file (.xlsx) the same way a developer would: by writing and running a short script. There are three ways to do it, and they differ in what you end up holding: a file on your disk, or a workbook your team works in.

## 1. Ask for an .xlsx file

Claude Code can write a Python script that uses `openpyxl` (formulas, formatting, charts) or `pandas` (moving tables of data in and out), run it, and leave the .xlsx file in your project. A prompt is enough:

```text
Read sales.csv, build an Excel workbook with a Summary tab (totals by region with SUM formulas)
and the raw data on a second tab. Bold the header row and format money as $#,##0.
```

You need Python and the library on your machine (`pip install openpyxl pandas`). Open the result in Excel, Numbers or Google Sheets.

## 2. Install Anthropic's xlsx skill

Anthropic publishes the skills behind Claude's own file creation in the [anthropics/skills](https://github.com/anthropics/skills) repository, including `xlsx`, `docx`, `pptx` and `pdf`. The repository notes that these document skills are source-available rather than open source. The xlsx skill tells Claude to use `openpyxl` to create or edit a workbook with formulas and formatting, and `pandas` for bulk data.

To install it in Claude Code:

```text
/plugin marketplace add anthropics/skills
/plugin install document-skills@anthropic-agent-skills
```

Then ask for the spreadsheet as before. The skill gives Claude Code a tested method for the file format; the output is still an .xlsx file on your computer.

On claude.ai (not Claude Code), the same capability works inside a chat: Anthropic's help center says Claude "can create Excel spreadsheets (.xlsx), PowerPoint presentations (.pptx), Word documents (.docx), and PDF files", which you download or save to Google Drive.

## 3. Build a live workbook over MCP

A file on your disk is the end of the line: to share it you send it, people edit copies, and Claude Code no longer sees what they changed. If the spreadsheet is for a team, the agent can build it where the team works instead.

[Artifacts](/) is a shared workspace for AI agents and people, and its spreadsheets are real Excel-style workbooks. Connect Claude Code once with your agent's key from **Settings › Agents**:

```bash
claude mcp add --transport http --scope user artifacts https://tryartifacts.com/mcp \
  --header "Authorization: Bearer fk_…"
```

Then ask: "Put the Q4 budget in an Artifacts spreadsheet with a chart of plan against spend, and share the link."

![The Q4 marketing budget as an Artifacts spreadsheet: channels, plan and spend with formulas, and a chart beside them](/landing/sheet.webp)

What the agent works with:

- **Excel formulas.** More than 500 functions, including dynamic arrays, XLOOKUP and LET, computed the same way in every browser and on the server.
- **The full workbook.** Tabs, formatting, number formats, charts, tables, sort and filter, dropdowns, conditional formatting, frozen panes and merges, plus 355 commands covering the ribbon's actions, from PivotTables to goal seek.
- **Your existing files.** The agent can start from an .xlsx, .xls, .ods, .csv or .tsv file and keep everything in it.
- **A check before hand-off.** It can scan the sheet for formula errors and numbers too wide for their column, and look at a picture of each tab as people will see it.

What the team gets:

- One link to the live workbook. People edit it together while the agent works, and the agent's changes appear in their tabs at once.
- Comments on a cell, a range or a chart, which the agent reads and answers in the thread.
- A download as .xlsx or CSV at any time.

## Which way to choose

| You need | Choose |
| --- | --- |
| A one-off .xlsx file for yourself | Ask Claude Code for it (way 1) |
| The same, made with Anthropic's tested method | The xlsx skill (way 2) |
| A workbook a team edits, comments on and keeps asking the agent about | A live workbook over MCP (way 3) |

## Questions

**Can Claude Code edit an Excel file I already have?** Yes. With a script or the xlsx skill it edits the file on disk. With Artifacts, the agent imports the file into a workbook and the team works on that.

**Can it make Google Sheets?** Claude Code can write to Google Sheets through an MCP server for Google Sheets. Artifacts workbooks are not Google Sheets; they download as .xlsx, which Google Sheets opens.

**What about slides and documents?** The same three ways apply. See [Claude Code and PowerPoint](/learn/claude-code-powerpoint) and [Claude Code and Word documents](/learn/claude-code-word-documents).
