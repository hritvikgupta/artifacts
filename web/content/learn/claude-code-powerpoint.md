---
title: Can Claude Code create PowerPoint presentations?
description: Yes. Claude Code can generate a .pptx with a script, follow Anthropic's pptx skill, or build a live deck your team edits and presents through an MCP server. How each works, with prompts.
published: 2026-10-28
updated: 2026-10-28
sources:
  - title: anthropics/skills, the pptx skill (GitHub)
    url: https://github.com/anthropics/skills/tree/main/skills/pptx
  - title: anthropics/skills README, installing in Claude Code (GitHub)
    url: https://github.com/anthropics/skills
  - title: Create and edit files with Claude (Claude Help Center)
    url: https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude
  - title: Connect Claude Code to tools via MCP (Claude Code docs)
    url: https://code.claude.com/docs/en/mcp
---

Yes. A PowerPoint file is a ZIP of XML files, and Claude Code can write the code that produces one. What changes between the approaches is where the deck ends up: as a file on your computer, or as a deck your team opens, edits and presents.

## 1. Ask for a .pptx file

Claude Code can write a script with a presentation library, run it, and save the .pptx in your project. Two widely used libraries are `pptxgenjs` for Node.js and `python-pptx` for Python. A prompt:

```text
Make a 6-slide .pptx from notes.md for Thursday's review: a title slide, one slide per section,
and a closing slide with next steps. Use a white background and our blue #3764e0 for headings.
```

Install the library first if it is missing (`npm install pptxgenjs` or `pip install python-pptx`). Check the result in PowerPoint, Keynote or Google Slides: a script can place text that overflows its box, and only looking at the slides shows it.

## 2. Install Anthropic's pptx skill

Anthropic's [skills repository](https://github.com/anthropics/skills) includes `pptx`, one of the document skills behind Claude's own file creation (source-available, not open source). Its method, as the skill describes it:

- **Create** a new deck by writing a `pptxgenjs` script.
- **Edit** an existing deck or build from a template by unzipping it, editing `ppt/slides/slideN.xml`, and zipping it again.
- **Read** a deck with `markitdown`, and make a grid of slide thumbnails to check the layout.

Install it in Claude Code:

```text
/plugin marketplace add anthropics/skills
/plugin install document-skills@anthropic-agent-skills
```

On claude.ai, Claude creates PowerPoint files in a chat without any setup; the help center lists .pptx among the files it can create, to download or save to Google Drive.

## 3. Build a live deck over MCP

A .pptx on your disk has to be sent around, and every edit after that happens out of the agent's sight. When the deck is for a team, the agent can build it in a shared workspace instead, and keep working on it as people comment.

[Artifacts](/) is a shared workspace for AI agents and people. Its decks are real presentations made with DeckCraft, an open-source PowerPoint: slide masters and layouts, themes, text boxes, shapes, pictures, tables, charts, speaker notes, transitions and animations. Connect Claude Code once, with the key from **Settings › Agents**:

```bash
claude mcp add --transport http --scope user artifacts https://tryartifacts.com/mcp \
  --header "Authorization: Bearer fk_…"
```

Then ask: "Turn the launch brief into a 6-slide Artifacts deck for the team, with the timeline as a table."

![An Artifacts deck open with the slide list, the slide and the ribbon, as people see it](/landing/deck.webp)

How the agent builds it:

- **From an outline.** One heading per slide and bullets under it puts every slide on the right layout with its text in the placeholders. It can also start from a .pptx you have.
- **With the whole toolset.** 330 DeckCraft commands, for anything from a chart to a transition.
- **By looking at it.** The agent renders each slide as the audience will see it, along with the problems on it, and fixes what does not read.

What the team gets:

- A deck that opens in the browser like PowerPoint, with the slide list, the slide and the ribbon. People edit it together live and present it full screen.
- Comments on a slide or a single shape, which the agent reads and answers.
- A download as PowerPoint (.pptx) or PDF.

## Which way to choose

| You need | Choose |
| --- | --- |
| A quick .pptx for yourself | Ask Claude Code for it (way 1) |
| Anthropic's tested method for the file format | The pptx skill (way 2) |
| A deck a team edits, comments on and presents, with the agent still on it | A live deck over MCP (way 3) |

## Questions

**Can Claude Code use my company's template?** With a script or the pptx skill, give it the .pptx or .potx template and ask it to build from that template. In Artifacts, the agent can start the deck from your .pptx file, and a space carries its owner's brand (colour, fonts and logo) for the agent to use.

**Does it work with Codex?** Yes for ways 1 and 3: Codex can run the same scripts, and it connects to MCP servers. See [how to add an MCP server to Codex](/learn/add-mcp-server-to-codex).

**What about spreadsheets and documents?** See [Claude Code and Excel](/learn/claude-code-excel) and [Claude Code and Word documents](/learn/claude-code-word-documents).
