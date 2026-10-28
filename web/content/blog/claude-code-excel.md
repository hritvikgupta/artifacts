---
title: "Can Claude Code Create Excel Spreadsheets? A Practical Guide"
description: Yes. Here is how Claude Code builds real .xlsx files with openpyxl and pandas, why formulas need recalculating, which Excel functions to avoid, and how to edit an existing workbook safely.
category: Guide
published: 2026-10-28
updated: 2026-10-28
sources:
  - title: anthropics/skills, the xlsx skill (GitHub)
    url: https://github.com/anthropics/skills/tree/main/skills/xlsx
  - title: anthropics/skills README (GitHub)
    url: https://github.com/anthropics/skills
  - title: Create and edit files with Claude (Claude Help Center)
    url: https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude
  - title: Charts, openpyxl documentation
    url: https://openpyxl.readthedocs.io/en/stable/charts/introduction.html
  - title: Configure the Sheets MCP server (Google for Developers)
    url: https://developers.google.com/workspace/sheets/api/guides/configure-mcp-server
---

Yes, Claude Code can create Excel spreadsheets. It runs commands on your computer, so it builds a real `.xlsx` file the same way a developer would: it writes a short script with a spreadsheet library, runs it and saves the workbook in your project. The result opens in Excel, Numbers, LibreOffice or Google Sheets.

Getting a workbook that is correct, not just one that opens, takes a few extra steps. This guide covers the setup, a prompt that works, and the problems that most often break generated spreadsheets.

> **Key takeaways**
> - Claude Code writes `.xlsx` files with Python libraries: `openpyxl` for formulas and formatting, `pandas` for moving data in bulk.
> - Ask for formulas, not typed-in results, so the sheet still works when inputs change.
> - `openpyxl` saves formulas without their computed values, so recalculate the file (for example with LibreOffice) before checking the numbers.
> - Newer functions such as `XLOOKUP` and `FILTER` are risky in generated files; `INDEX` and `MATCH` are safer.
> - Anthropic's xlsx skill packages these rules; install it as a Claude Code plugin.

## What you need

- **Claude Code**, running in the folder where the workbook should go.
- **Python 3** with the libraries installed: `pip install openpyxl pandas`.
- **LibreOffice** (optional but recommended) to recalculate formulas and check for errors without opening Excel.

## Step 1: Ask for the workbook, with the structure spelled out

Claude Code follows a specific request much better than a vague one. Name the tabs, the columns, the formulas and the formats:

```text
Read sales.csv and build sales-q4.xlsx with two tabs:
- "Summary": one row per region with total revenue (SUMIFS over the Data tab), a total row,
  money formatted as $#,##0, header row bold and frozen.
- "Data": the raw rows from the CSV.
Use formulas for every calculated cell, not typed-in numbers.
```

Claude Code then writes a script, runs it and tells you where the file is. Ask it to keep the script in the project if you will regenerate the workbook later.

## Step 2: Insist on formulas, not results

The most common quality problem in generated spreadsheets is a total typed in as a number. It looks right until someone changes an input. Anthropic's xlsx skill states the rule plainly: write `sheet['B10'] = '=SUM(B2:B9)'`, "not the Python-computed total. The sheet must recalculate when its inputs change."

The same skill recommends keeping every assumption, such as a growth rate or a price, in its own labelled cell and pointing formulas at it (`=B5*(1+$B$6)`, never `=B5*1.05`).

## Step 3: Recalculate before you trust the numbers

`openpyxl` writes formulas as text and does not calculate them. In the skill's words, it "writes formulas as strings with no cached values. Until you recalculate, every formula cell reads back as `None` to anything reading cached values — `pandas`, `load_workbook(data_only=True)`, and most previewers."

That is why a freshly generated workbook can show empty cells in a file preview, and why Claude Code cannot check its own totals by reading the file back. The fix is to recalculate the workbook, for example with LibreOffice running headless, and then read the values. The xlsx skill includes a `recalc.py` script that does this and reports any formula errors by cell.

A clean recalculation proves the formulas evaluate, not that they are right. The skill's advice: "Write 2–3 formulas first and check they pull the values you expect, before building out a grid."

## Step 4: Choose functions that survive

Generated files are written as raw XML, which affects some functions:

| Function | What to do |
| --- | --- |
| `SUMIFS`, `INDEX`, `MATCH`, `IFERROR`, `SUMPRODUCT` | Safe: Excel 2007-era functions need no special handling. |
| `TEXTJOIN`, `CONCAT`, `IFS`, `SWITCH`, `MAXIFS`, `MINIFS` | Work, but must be written with the `_xlfn.` prefix (for example `_xlfn.TEXTJOIN`) when the file is written with openpyxl. Written bare, they show `#NAME?`. |
| `XLOOKUP`, `XMATCH`, `SORT`, `FILTER`, `UNIQUE`, `SEQUENCE` | The skill says never to use them in openpyxl-written files: they are spilling array functions, and the file has no spill metadata. Use `INDEX`/`MATCH`, and sort or filter the data in Python first. |

## Step 5: Format it like a professional workbook

Ask for formatting explicitly; Claude Code will not guess your conventions. A short checklist:

- Bold, frozen header row; one number format per column.
- Money as `$#,##0` with negatives in brackets, percentages stored as fractions (`0.15` shows as 15.0%).
- Years as text, so they never display as `2,026`.
- Column widths wide enough that no number shows as `####`.

For financial models, the xlsx skill uses a common colour convention: blue text for hardcoded inputs, black for formulas, green for links to another sheet, and yellow fill for key assumptions.

## Editing an existing workbook safely

Editing is riskier than creating, because a script can silently destroy what was there. The xlsx skill lists the traps:

- **Reading a workbook takes two passes.** Loading with `data_only=True` gives the values but drops the formulas; the default load gives formulas without values.
- **Never save a workbook loaded with `data_only=True`.** It has no formulas left, so saving replaces every formula with a fixed number.
- **Macros:** an `.xlsm` file loses its macros unless it is loaded with `keep_vba=True`.
- **Merged cells:** only the top-left cell of a merged range can be written.
- **Sheet names with spaces** must be quoted in formulas: `='Assumptions Inputs'!$B$5`.
- **Match the file's conventions.** Write only in the input cells, and leave existing formulas untouched.

Ask Claude Code to make a copy first (`budget-edited.xlsx`) so the original stays intact while you check the result.

## Use Anthropic's xlsx skill

Anthropic publishes the skills behind Claude's own file creation in the [anthropics/skills](https://github.com/anthropics/skills) repository, including `xlsx`, `docx`, `pptx` and `pdf`. The repository notes that these document skills are source-available, not open source. Install them in Claude Code as a plugin:

```text
/plugin marketplace add anthropics/skills
/plugin install document-skills@anthropic-agent-skills
```

After installing, ask for spreadsheets as before. The skill gives Claude Code the method above, including the recalculation script.

## Other ways to get a spreadsheet from Claude

- **Claude on the web, desktop or mobile.** Anthropic's help center says Claude "can create Excel spreadsheets (.xlsx), PowerPoint presentations (.pptx), Word documents (.docx), and PDF files," which you download or save to Google Drive.
- **Google Sheets.** Google documents a Sheets MCP server and how to connect MCP clients to it, for working with sheets in your Google account.
- **A shared workspace.** If several people will edit the workbook and keep asking the agent for changes, have the agent create it in a workspace your team uses over MCP, instead of passing `.xlsx` files around.

## Troubleshooting

| Problem | Cause and fix |
| --- | --- |
| Formula cells look empty in a preview | The file has no calculated values yet. Recalculate it (Step 3). |
| `#NAME?` in a cell | A function needs the `_xlfn.` prefix, or is not supported in generated files (Step 4). |
| Totals are wrong but there are no errors | A range is off by a row. Check two or three formulas against the data by hand. |
| Macros disappeared | The `.xlsm` was saved without `keep_vba=True`. Restore the original and redo the edit. |
| Numbers stored as text | The values were written as strings. Ask Claude Code to write numbers as numbers and set a number format. |

## Frequently asked questions

### Can Claude Code open and analyse an Excel file I already have?

Yes. Ask it to read the file with `pandas` or `openpyxl` and summarise it. To see formulas and values together, it needs to load the workbook twice, as described above.

### Can Claude Code make charts in Excel?

Yes. `openpyxl` has a charts module that adds native Excel charts. Ask for the chart type, the data range and a title, and check the result in Excel, because a chart pointing at the wrong range still looks plausible.

### Does Codex work the same way?

Codex can also run Python scripts on your computer, so the same libraries and checks apply.

### What about slides and documents?

See [how to create PowerPoint presentations with Claude Code](/blog/claude-code-powerpoint) and [how to create Word documents with Claude Code](/blog/claude-code-word-documents).
