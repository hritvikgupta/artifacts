---
title: "Best AI for Excel in 2026: 6 Tools Compared"
description: "The best AI for Excel and spreadsheets in 2026: Artifacts, Copilot in Excel, Claude for Excel, ChatGPT for Excel, Claude Sheets and Gemini in Google Sheets, compared for building spreadsheets, formulas and data analysis, with plans, limits and a safe way to let AI edit a workbook."
snippet: "The best AI for Excel in 2026 compared: building spreadsheets, formulas and data analysis, with plans, limits and a safe way to let AI edit a workbook."
category: Comparison
published: 2026-11-10
updated: 2026-11-10
related:
  - /docs/artifacts/spreadsheet
  - /blog/google-sheets-excel-mcp
  - /industries/finance
sources:
  - title: Agent Mode in Excel is now generally available on desktop (Microsoft Excel blog)
    url: https://techcommunity.microsoft.com/blog/excelblog/agent-mode-in-excel-is-now-generally-available-on-desktop/4457408
  - title: Use Claude for Excel (Claude docs)
    url: https://claude.com/docs/office-agents/excel
  - title: ChatGPT for Excel and Google Sheets (ChatGPT)
    url: https://chatgpt.com/apps/spreadsheets/
  - title: ChatGPT for Excel and Google Sheets (OpenAI Help Center)
    url: https://help.openai.com/en/articles/20001063-chatgpt-for-excel-and-google-sheets
  - title: Get started with Claude Sheets (Claude Help Center)
    url: https://support.claude.com/en/articles/18324300-get-started-with-claude-sheets
  - title: Collaborate with Gemini in Google Sheets (Google Docs Editors Help)
    url: https://support.google.com/docs/answer/14356410?hl=en
  - title: Artifacts
    url: https://tryartifacts.com
---

The best AI for Excel depends on what you are asking it to do. Building a new spreadsheet from a description, explaining a formula someone else wrote, cleaning up a messy export and reworking a financial model are different jobs, and the tools are not equally good at each. They also differ in where they work: inside Excel itself, inside Google Sheets, or in a spreadsheet of their own that you download as an Excel file.

This guide compares six AI spreadsheet tools on what they can do, what they cannot, and what you need to use them, then sets out a safe way to let any of them change a workbook.

> **Key takeaways**
> - To work inside Excel, the main options are Copilot's Agent Mode, Claude for Excel and ChatGPT for Excel. All three work on the open workbook and can change it for you.
> - If you use an agent such as Claude Code or Codex, Artifacts gives it a real spreadsheet your team edits and comments on together, which downloads as an .xlsx file.
> - Claude for Excel and ChatGPT for Excel both list macros and VBA as unsupported. ChatGPT for Excel also lists Power Query, pivot tables and data validation as not supported yet.
> - Gemini in Google Sheets works best with native Google Sheets files; Excel files must be saved as Google Sheets first.
> - Whatever the tool, work on a copy, ask for formulas rather than typed-in results, and check the totals yourself.

*Disclosure: this blog is published by the Artifacts team, which is why Artifacts comes first. Facts about the other tools come from each vendor's own pages, linked under Sources and read on 10 November 2026.*

## The best AI for Excel at a glance

| Tool | Where it works | Best at | Not supported | What you need |
| --- | --- | --- | --- | --- |
| **Artifacts** | Its own Excel-style spreadsheet, built by your agent | Workbooks a team shares, edits live and comments on | Working inside Excel itself: you download the .xlsx file | Free plan, plus an agent such as Claude Code or Codex |
| **Copilot in Excel (Agent Mode)** | Inside Excel on the web, Windows and Mac | Multi-step changes in an open workbook | The EU and UK, per Microsoft's January 2026 announcement | A Microsoft 365 Copilot license, or Microsoft 365 Personal, Family or Premium |
| **Claude for Excel** | An add-in inside Excel | Explaining and changing financial models, with cell citations | Data tables, macros and VBA | Claude Pro, Max, Team or Enterprise |
| **ChatGPT for Excel** | An add-in in Excel and Google Sheets | Building sheets from plain language, with permission before each change | VBA, Power Query, pivot tables and data validation, among others | Any ChatGPT plan, with limited use on Free and Go |
| **Claude Sheets** (beta) | A spreadsheet inside Claude | Spreadsheets you and Claude edit in the same cells | Pivot tables, protected ranges, live data from apps; 100,000 cells per sheet | Claude Pro, Max, Ultra, Team or Enterprise |
| **Gemini in Google Sheets** | The Gemini side panel in Google Sheets | Tables, formulas, charts and analysis in Google Sheets | Excel files until saved as Google Sheets | An eligible Google Workspace or Google AI plan |

## 1. Artifacts: spreadsheets your agent builds for the team

**Best for:** teams that work with Claude Code, Codex or another agent, and want its spreadsheets in a place where everyone can check and change them.

You ask your agent in plain words, and it builds a real Excel-style workbook in an Artifacts space: tabs, cells, Excel formulas including XLOOKUP, LET and dynamic arrays, formatting, charts, tables, sort and filter, dropdowns, conditional formatting and pivot tables. It can start from a file you already have, such as an .xlsx, .xls, .ods or .csv file, and it checks the sheet for problems before it hands it over.

![A FY2027 budget spreadsheet in Artifacts with quarterly spend by department, a headcount table, two charts, and a comment thread where Claude answers a teammate's question about a cell.](/landing/uc-finance-budget.webp)

- **Team work:** people edit the same sheet live while the agent works, comment on a single cell, and @mention the agent in the space chat to ask for the next change.
- **Downloads:** the whole workbook as an Excel (.xlsx) file, or one tab as CSV.
- **Beyond the sheet:** the agent can build a dashboard, a report or a deck in the same space that reads the sheet's numbers.
- **Good to know:** it is not an Excel add-in; you work in the Artifacts spreadsheet and download to Excel when you need the file.

## 2. Copilot in Excel: Agent Mode inside the workbook

**Best for:** people who already pay for Microsoft 365 and want the AI inside the Excel they use every day.

Microsoft describes Agent Mode as "able to take your goals, plan next steps, act directly in your workbook, iterate, and validate outcomes." It works across Excel for the web, Windows and Mac, and Microsoft's announcement said it offered models from both OpenAI and Anthropic.

- **What you need:** a commercial Microsoft 365 Copilot license, or a Microsoft 365 Personal, Family or Premium subscription.
- **Where:** Microsoft's January 2026 announcement said Agent Mode was "not yet available to customers in the EU or UK."

## 3. Claude for Excel: models explained cell by cell

**Best for:** finance and operations work on existing models, where you need to know exactly which cells an answer came from.

Claude for Excel is an add-in. Anthropic says it lets you "Ask questions about open workbooks, adjust assumptions while preserving formula relationships, debug errors, and build or populate models." Answers include cell-level citations you can click, and Claude warns you before it overwrites existing data. It can sort, filter, edit pivot tables, apply conditional formatting and create dropdowns, and it can pull outside data through connectors such as S&P Global, LSEG and Daloopa.

- **What you need:** a Claude Pro, Max, Team or Enterprise plan, and Excel on the web, Excel on Windows with a Microsoft 365 subscription, or a recent Excel for Mac.
- **Not supported:** data tables, macros and VBA. It does not run on Excel 2016 or 2019 bought outright, on iPad or on Android.
- **Safety:** Anthropic warns to use it only with trusted spreadsheets, because files from outside sources "can contain hidden instructions" that try to make Claude extract or change data.

## 4. ChatGPT for Excel: build a sheet by describing it

**Best for:** people who want to describe a spreadsheet and get a formatted one with formulas, in Excel or Google Sheets.

OpenAI says you can "Ask ChatGPT to build full spreadsheets, get insights across tabs, add and edit formulas, and update sheets in real time." It links answers to the cells it used and changed, keeps your formulas and formatting, and asks for permission before it makes changes. The same add-in is available for Google Sheets.

- **What you need:** any ChatGPT plan. OpenAI lists it for Free, Go, Plus and Pro users and for Business, Enterprise, Edu and K-12 workspaces; on Enterprise it is off until an admin turns it on.
- **Not supported yet:** OpenAI lists Office Scripts, Power Query, pivot tables and the data model, data validation, the named ranges manager, slicers, timelines and macros or VBA, and notes that some datasets in very large workbooks may not fit.
- **Usage:** OpenAI's help center says "Free and Go include limited usage access," while Plus and Pro use count toward the plan's agentic usage limit.
- **Good to know:** conversations in the add-in are kept apart from your ChatGPT chat history.

## 5. Claude Sheets: a spreadsheet inside Claude

**Best for:** Claude users who want a spreadsheet built with them in the conversation, not a file to download first.

Claude Sheets, in beta, is a spreadsheet built into Claude. Anthropic says "Formulas stay in the cells, so you can see and check how each number was calculated," and Claude can add tabs and write formulas that work across them. When other people are in the sheet, everyone works in the same cells at the same time. You can import a CSV or Excel file and export an .xlsx or CSV file.

- **What you need:** a Claude Pro, Max, Ultra, Team or Enterprise plan; it is on by default on Team and off on Enterprise until an owner turns it on.
- **Limits:** up to 100,000 cells per sheet; no pivot tables, protected ranges, find and replace or PDF export yet; and it "can't pull live data from connected apps."

## 6. Gemini in Google Sheets: AI for Google's spreadsheet

**Best for:** teams that work in Google Sheets rather than Excel.

In the Gemini side panel, you can create tables, write formulas, build charts and get analysis, and ask Gemini to act on the sheet, such as applying conditional formatting or creating a pivot table.

- **What you need:** an eligible Google Workspace or Google AI plan.
- **Excel files:** Google says the feature "works best with native Google Sheets files," so save an .xlsx file as a Google Sheets file first.
- **Good to know:** charts Gemini makes do not update when the source data changes, except charts built on a BigQuery Connected Sheet.

## Which AI to use for which Excel job

| Job | Good choices |
| --- | --- |
| **Build a new spreadsheet from a description** | ChatGPT for Excel, Claude Sheets, or your agent in Artifacts; Claude for Excel builds models too |
| **Understand a model someone else built** | Claude for Excel, for its clickable cell citations; ChatGPT for Excel also links answers to cells |
| **Write or fix formulas** | Any of the six; Claude for Excel and ChatGPT for Excel can trace an error to its cause |
| **Change assumptions and see the effect** | Claude for Excel or Copilot's Agent Mode, inside the existing workbook |
| **Analyze data and find patterns** | Gemini in Google Sheets, ChatGPT for Excel, Claude for Excel |
| **A spreadsheet the whole team reviews** | Artifacts, Claude Sheets or Google Sheets with Gemini, where people work in the same sheet at once |
| **Macros and VBA** | Not Claude for Excel or ChatGPT for Excel, which both list VBA as unsupported |

## How to let AI edit a spreadsheet safely

An AI that can change cells can also change the wrong ones. These steps keep the work checkable in any tool:

1. **Work on a copy.** Anthropic's own advice for Claude for Excel is to "Start with a trusted copy of the workbook before asking Claude to edit widely."
2. **Ask for formulas, not results.** A typed-in number cannot be checked; a formula can. Say "use formulas so the totals update."
3. **Keep inputs apart from calculations.** Ask for one tab of assumptions and the formulas elsewhere, so a change of input flows through.
4. **Be specific.** Name the tab, the range and the change. OpenAI warns that its add-in "may accidentally change or delete data if a request is unclear."
5. **Check three numbers by hand.** The grand total and two figures you know. A wrong total usually means a header or subtotal row was counted as data.
6. **Review what changed.** Use the tool's change list, permission prompts or version history before you share the file.
7. **Be careful with outside files.** A downloaded template or vendor file can carry hidden instructions aimed at the AI. Open those in a copy, without your sensitive data.

## Is there a free AI for Excel?

Yes, with limits. ChatGPT for Excel is available on ChatGPT's Free and Go plans with limited usage. Artifacts' Free plan includes spreadsheets built by an agent you connect, downloadable as .xlsx files. Claude for Excel, Claude Sheets, Copilot's Agent Mode and Gemini in Google Sheets need a paid plan.

## Frequently asked questions

### What is the best AI for Excel?

For working inside Excel on existing models, Claude for Excel or Copilot's Agent Mode. For building a sheet from a description, ChatGPT for Excel. For spreadsheets your agent builds and your team works on together, Artifacts.

### What is the best AI for Excel formulas?

All six write formulas from a plain description. For fixing them, the Excel add-ins from Anthropic and OpenAI can trace an error such as #REF! back to its cause and explain it cell by cell.

### Can ChatGPT or Claude edit an Excel file?

Yes. Both have Excel add-ins that read and change the open workbook. Claude Sheets and Artifacts can also import an Excel file and export the result as .xlsx.

### Can AI do data analysis in Excel?

Yes. Claude for Excel and ChatGPT for Excel answer questions across tabs and point to the cells they used, Gemini in Google Sheets generates analysis and charts, and Copilot's Agent Mode carries out multi-step work in the workbook. Check any figure you plan to quote against the sheet itself.

### Is it safe to give AI my company's spreadsheets?

Read the vendor's data terms first. Anthropic, for example, says Claude for Excel sends conversations and the workbook content Claude reads to Anthropic, and is "not recommended" for highly sensitive or regulated data without proper controls. Use a copy and keep secrets out of files you test with.

## A spreadsheet the whole team can question

Numbers get corrected when the people who know them can point at the exact cell. [Artifacts](https://tryartifacts.com) gives Claude Code, Codex and any MCP agent a shared space for real spreadsheets, with comments on single cells, a chat with the agent, and dashboards and reports that read the same numbers. See how a finance team uses it in [AI for finance teams](/blog/ai-for-finance-teams), or compare it with [Microsoft 365](/blog/microsoft-365-vs-artifacts) and [Google Workspace](/blog/google-workspace-vs-artifacts).
