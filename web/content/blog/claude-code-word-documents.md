---
title: How to Create Word Documents With Claude Code
description: Three ways Claude Code produces .docx files (pandoc, the docx library and python-docx), the formatting mistakes that break documents, how to edit existing files, tracked changes and comments, and how to check the result.
category: Guide
published: 2026-10-28
updated: 2026-10-28
sources:
  - title: anthropics/skills, the docx skill (GitHub)
    url: https://github.com/anthropics/skills/tree/main/skills/docx
  - title: anthropics/skills README (GitHub)
    url: https://github.com/anthropics/skills
  - title: python-docx documentation
    url: https://python-docx.readthedocs.io/en/latest/
  - title: Pandoc User's Guide
    url: https://pandoc.org/MANUAL.html
  - title: Create and edit files with Claude (Claude Help Center)
    url: https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude
---

Claude Code can create Word documents. A `.docx` file is a ZIP archive of XML, and Claude Code produces one by writing and running a short program, or by converting Markdown with a tool such as pandoc. The file opens in Word, Pages, LibreOffice and Google Docs.

Which route to take depends on how much control you need over the layout. This guide compares them, then covers the details that decide whether a generated document looks professional: page size, tables, lists, headers and the table of contents.

> **Key takeaways**
> - For a quick, well-structured document, have Claude Code write Markdown and convert it with pandoc, using a reference document for your styles.
> - For precise layout (tables with set widths, headers and footers, page numbers), have it write a script with the `docx` library for Node.js.
> - Generated documents default to A4 in `docx`; set US Letter explicitly if you need it.
> - To edit an existing document without losing formatting, edit its XML rather than regenerating it.
> - Convert the result to PDF and look at every page before sending it.

## Choose a method

| Method | Best for | Watch out for |
| --- | --- | --- |
| **Markdown + pandoc** | Reports and briefs with headings, lists, tables and links | Layout control is limited to the styles in a reference document |
| **`docx` library (Node.js)** | Documents with exact tables, headers, footers, page numbers, a table of contents | The library cannot open existing files; it only creates new ones |
| **`python-docx`** | Python projects, simple documents and edits | Check complex formatting on screen after generating |

## Method 1: Markdown and pandoc

This is the fastest route to a clean document. Ask Claude Code to write the content as Markdown and convert it:

```bash
pandoc brief.md -o brief.docx --reference-doc=company-template.docx
```

The pandoc manual describes `--reference-doc` as using "the specified file as a style reference in producing a docx or ODT file." Point it at a Word file that already has your fonts, heading styles and margins, and the generated document takes those styles.

## Method 2: The docx library

For documents where layout matters, Anthropic's docx skill writes a script with the `docx` package for Node.js. A prompt that gives Claude Code enough to work with:

```text
Write the Q4 launch plan as launch-plan.docx using the docx npm package: US Letter,
1-inch margins, a title, a one-paragraph summary, sections for goals, audience and timeline,
the timeline as a 3-column table, page numbers in the footer, and a table of contents.
```

The skill lists the mistakes that most often spoil these documents:

- **Page size defaults to A4.** For US Letter set `page: { size: { width: 12240, height: 15840 } }` (1,440 units to the inch).
- **Tables need two sets of widths:** `columnWidths` on the table and a `width` on every cell, both in DXA units, adding up to the table width. Percentage widths break in Google Docs.
- **Table shading:** use `ShadingType.CLEAR`; `SOLID` renders black.
- **Lists:** use a numbering configuration with bullet format, never a typed `•`.
- **Line breaks:** never use `\n`; make separate paragraphs.
- **Page breaks** must sit inside a paragraph.
- **Table of contents:** headings must use the built-in heading levels, or they will not appear in it.
- **Images** need their `type` set (`"png"`, `"jpg"`).

## Method 3: python-docx

If your project is in Python, `python-docx` creates and edits documents with paragraphs, tables, pictures and styles. Ask Claude Code to use the styles defined in a template document, so headings and body text match your house style, and check tables and spacing after generating.

## Editing an existing document

Regenerating a document someone has already formatted throws that formatting away. To change an existing `.docx`, the docx skill edits it in place:

1. Unzip the document (and remove any symlink entries, since a document from someone else is untrusted input).
2. Merge fragmented text runs. Word splits text into many small pieces, so a phrase you can see is often not a single string in the XML; the skill's `merge_runs.py` joins them without changing what the document shows.
3. Edit `word/document.xml` without reformatting it.
4. Zip it again and validate against the original.

Older `.doc` files have to be converted to `.docx` first, for example with LibreOffice.

### Tracked changes

If reviewers need to see what changed, every edit has to be marked as an insertion or a deletion, with an author and a date. The skill's validator can check, given the original and the author name, that no text was changed without being tracked, which is easy to do by accident and invisible once changes are accepted.

### Comments

A Word comment spans several connected files inside the document package. The skill uses a helper script that writes them and prints the markers to place around the text the comment refers to; until those markers are in place, the comment exists but is not shown.

## Check the result

Look at the document as it will print. The docx skill converts it to PDF with LibreOffice and then to page images:

```bash
soffice --headless --convert-to pdf launch-plan.docx
pdftoppm -jpeg -r 100 launch-plan.pdf page
```

Check for a heading stranded at the bottom of a page, a table split awkwardly, wrong page size and missing page numbers, then ask Claude Code to fix the script and regenerate.

## Use Anthropic's docx skill

The [anthropics/skills](https://github.com/anthropics/skills) repository includes the `docx` skill with `xlsx`, `pptx` and `pdf` (source-available, not open source). Install it in Claude Code:

```text
/plugin marketplace add anthropics/skills
/plugin install document-skills@anthropic-agent-skills
```

On Claude's web, desktop and mobile apps, Claude creates `.docx` files in a chat without any setup, to download or save to Google Drive.

## Troubleshooting

| Problem | Cause and fix |
| --- | --- |
| The page is the wrong size | `docx` defaults to A4. Set the page size explicitly. |
| A table cell is solid black | Shading used `SOLID`. Use `ShadingType.CLEAR`. |
| Table columns look wrong in Google Docs | Widths were set as percentages. Use DXA widths on the table and every cell. |
| The table of contents is empty | Headings use custom styles. Use the built-in heading levels. |
| Find-and-replace misses text that is clearly there | The text is split across several runs in the XML. Merge runs first. |

## Frequently asked questions

### Can Claude Code fill in a Word template?

Yes. Give it the template and the content, and ask it to edit the template's XML (or use pandoc with the template as the reference document) rather than building a new file, so the template's layout stays.

### Can it produce a PDF as well?

Yes. Converting the finished `.docx` with LibreOffice (`soffice --headless --convert-to pdf`) gives a PDF of the same layout.

### Can Claude Code read a Word file I send it?

Yes. The docx skill reads documents with `pandoc -t markdown`, which turns the content into Markdown that Claude Code can summarise or rewrite.

### What about spreadsheets and slides?

See [Claude Code and Excel](/blog/claude-code-excel) and [how to create PowerPoint presentations with Claude Code](/blog/claude-code-powerpoint).
