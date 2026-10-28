---
title: How to Create PowerPoint Presentations With Claude Code
description: Claude Code can build real .pptx decks with pptxgenjs or python-pptx. A step-by-step guide with a working prompt, the settings that corrupt files, how to use your template, and how to check every slide.
category: Guide
published: 2026-10-28
updated: 2026-10-28
sources:
  - title: anthropics/skills, the pptx skill (GitHub)
    url: https://github.com/anthropics/skills/tree/main/skills/pptx
  - title: anthropics/skills README (GitHub)
    url: https://github.com/anthropics/skills
  - title: PptxGenJS documentation
    url: https://gitbrent.github.io/PptxGenJS/
  - title: Create and edit files with Claude (Claude Help Center)
    url: https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude
---

Claude Code can create PowerPoint presentations. A `.pptx` file is a ZIP archive of XML files, and Claude Code writes and runs the code that produces one, with a library such as `pptxgenjs` for Node.js or `python-pptx` for Python. The deck opens in PowerPoint, Keynote and Google Slides.

The hard part is not getting a file; it is getting slides that look finished and open without errors. This guide walks through the process and the specific settings that break generated decks.

> **Key takeaways**
> - For a new deck, ask Claude Code for a `pptxgenjs` script; for a deck based on your template, have it edit the template's XML.
> - Set the slide size before adding slides: the `pptxgenjs` default is 10" × 5.625".
> - A few options silently corrupt files, such as `#` in colour codes and negative shadow offsets.
> - Always look at the rendered slides; a script can place text off the slide without any error.
> - Anthropic's pptx skill bundles these rules and a validation script.

## What you need

- **Claude Code**, in the folder where the deck should go.
- **Node.js** with `pptxgenjs` (`npm install pptxgenjs`), or Python with `python-pptx`.
- **LibreOffice** (optional) to convert the deck to PDF or images so you and Claude Code can check every slide.

## Step 1: Write the storyline before the slides

A deck reads well when each slide carries one idea. Give Claude Code the content and the shape you want:

```text
Make a 7-slide deck, q4-review.pptx, from notes.md for Thursday's leadership review.
Slide 1: title. Slides 2-6: one point each, a headline that states the point, a chart
or table where the notes have numbers. Slide 7: next steps.
16:9, white background, headings in #1E2761, one accent colour.
Put the talking points in the speaker notes, not on the slides.
```

## Step 2: Let Claude Code generate the deck

Claude Code writes a script, runs it and saves the `.pptx`. Anthropic's pptx skill uses `pptxgenjs` for new decks. Its list of pitfalls is worth checking any generated script against, because several of them break the file without an error message:

| Pitfall | What to do |
| --- | --- |
| Slide size | Set `pres.layout` before adding slides. The default is `LAYOUT_16x9`, 10" × 5.625"; `LAYOUT_WIDE` is 13.3" × 7.5". Shapes placed past the edge are kept but not visible. |
| Colours | Write hex colours without `#` and with six digits (`"FF0000"`). `"#FF0000"` or an eight-digit value corrupts the file. |
| Shadows | Shadow `offset` must be zero or more; a negative offset corrupts the file. |
| Reused options | `pptxgenjs` changes option objects in place, so build a fresh options object for every shape. |
| Bullets | Use `bullet: true`, never a typed `•` character, which renders double bullets. |
| Letter spacing | `letterSpacing` is ignored; the option is `charSpacing`. |
| Speaker notes | Use `slide.addNotes("...")`, not a text box on the slide. |
| Stacked charts | On a stacked bar or column chart, data labels set to `outEnd` corrupt the file; use `ctr`, `inEnd` or `inBase`. |

## Step 3: Use native charts and tables

Charts made with `addChart()` stay editable in PowerPoint: people can change the data later. The skill advises keeping charts native and only using images for chart types PowerPoint cannot draw, such as Sankey diagrams. It also notes that default charts "render bare" (no title, no data labels), so ask for a title, value labels and your colours.

## Step 4: Check every slide

A script can produce a deck that opens fine and still has text overflowing its box or a shape off the slide. Convert the deck and look at it:

```bash
soffice --headless --convert-to pdf q4-review.pptx
```

Ask Claude Code to convert the PDF pages to images and review each one for overflow, overlaps and empty slides, then fix the script and regenerate. The pptx skill includes a `validate.py` script that checks the file's structure and names the fix for known chart and slide faults.

## Building from your company template

When the deck has to follow a corporate template, generating from scratch is the wrong approach. The pptx skill edits the template instead:

1. Unzip the template and pick the layouts to use (the skill's `thumbnail.py` draws a labelled grid of every slide).
2. Do structural work first: add, delete and reorder slides before editing any text.
3. Edit the text in `ppt/slides/slideN.xml`, keeping one paragraph per bullet so the template's formatting applies.
4. Zip the folder again from inside it, then validate against the original template.

If you prefer Python, the skill lists three things `python-pptx` will not do: duplicate a slide, keep formatting when you assign `text_frame.text` (assign `run.text` instead), or read the SVG and EMF artwork many templates use.

## Make the slides look designed

Generated decks often default to a title and bullets on white. The pptx skill's design guidance pushes against that: pick one dominant colour with one or two supporting tones and a sharp accent, repeat one visual motif across slides, and give each slide a visual element (a chart, an image, an icon or a large number with a short label).

## Use Anthropic's pptx skill

The [anthropics/skills](https://github.com/anthropics/skills) repository includes the `pptx` skill alongside `xlsx`, `docx` and `pdf` (source-available, not open source). Install them in Claude Code:

```text
/plugin marketplace add anthropics/skills
/plugin install document-skills@anthropic-agent-skills
```

On Claude's web, desktop and mobile apps, Claude creates `.pptx` files in a chat without any setup, to download or save to Google Drive.

## Troubleshooting

| Problem | Cause and fix |
| --- | --- |
| PowerPoint says the file needs repair | Check colour codes for `#`, negative shadow offsets and stacked-chart label positions, then run the validator. |
| Content missing from slides | Shapes were placed outside a 10" × 5.625" slide. Set the layout first. |
| Double bullet points | A `•` was typed into the text. Use `bullet: true`. |
| Formatting lost after editing a template with python-pptx | `text_frame.text` was assigned. Assign `run.text` on existing runs. |
| Chart cannot be edited | It was inserted as an image. Recreate it with `addChart()`. |

## Frequently asked questions

### Can Claude Code edit a deck I already have?

Yes. For small text changes, it can edit the slide XML directly; for structural changes, follow the template steps above so the formatting survives. Work on a copy of the file.

### Can it add speaker notes?

Yes, with `slide.addNotes()` in `pptxgenjs`. Ask for notes explicitly, and say how long they should be.

### Can it make Google Slides?

Google Slides opens `.pptx` files, so a generated deck can be uploaded and converted. Check every slide after converting.

### What about spreadsheets and documents?

See [Claude Code and Excel](/blog/claude-code-excel) and [how to create Word documents with Claude Code](/blog/claude-code-word-documents). To share the finished deck with a team, see [how to share Claude Code output](/blog/share-claude-code-output).
