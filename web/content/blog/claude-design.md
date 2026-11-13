---
title: "What Is Claude Design? Features, Pricing and How to Use It (2026)"
seo_title: "What Is Claude Design? Features and Pricing (2026)"
description: "Claude Design explained: what it makes, where to find it in Claude, Claude Code and the mobile apps, how design systems work, what it costs on each plan, how to export and share, its limits, and what changes when the standalone site closes on December 14, 2026."
snippet: "Claude Design explained: what it makes, where to find it, design systems, pricing by plan, exports, limits, and the December 14 move from claude.ai/design."
category: Explainer
published: 2026-11-13
updated: 2026-11-13
related:
  - /docs/artifacts/design
  - /roles/graphic-designer
sources:
  - title: Get started with Claude Design (Claude Help Center)
    url: https://support.claude.com/en/articles/14604416-get-started-with-claude-design
  - title: Set up your design system in Claude Design (Claude Help Center)
    url: https://support.claude.com/en/articles/14604397-set-up-your-design-system-in-claude-design
  - title: Move from standalone Claude Design to Claude (Claude Help Center)
    url: https://support.claude.com/en/articles/17440474-move-from-standalone-claude-design-to-claude
  - title: Claude Design (Claude)
    url: https://claude.com/product/design
  - title: Plans and pricing (Claude)
    url: https://claude.com/pricing
  - title: Introducing Claude Design by Anthropic Labs (Anthropic)
    url: https://www.anthropic.com/news/claude-design-anthropic-labs
---

Claude Design is Anthropic's tool for making visual work by describing it: a mockup, a clickable prototype, a one-pager, a slide deck. You talk to Claude on one side of the screen and the design appears on a canvas on the other, where you can refine it in words, with comments, or by dragging things into place.

It started as a separate site at claude.ai/design. It now lives inside Claude itself, and the separate site closes on **December 14, 2026**. This guide covers what Claude Design makes, where to find it, how design systems keep it on brand, what it costs, and what it cannot do yet. Every fact comes from Anthropic's own pages, listed under Sources and read on 13 November 2026.

> **Key takeaways**
> - Claude Design makes designs, interactive prototypes, one-pagers, slides and documents from a conversation, on a canvas beside the chat.
> - It is included on **every Claude plan, including Free**, and draws on the same usage limits as the rest of Claude.
> - A **design system** (your colors, type and components) can be built from a codebase, files or brand assets, and every new project then uses it.
> - Exports include PDF, PPTX, Google Slides, standalone HTML and a .zip, plus a handoff to Claude Code.
> - It has **no version history yet**, and editing by several people at once may not work reliably.

## What Claude Design makes

Anthropic describes Claude Design as something that "pairs a conversation with a canvas." In practice it covers four kinds of work:

- **Mockups and visuals:** screens, assets and one-pagers, for example turning a proposal into a one-page summary for a prospect.
- **Interactive prototypes:** clickable flows you can try before anything is built, so a team can test an idea before it becomes a ticket.
- **Slides and documents:** decks and pages you can export to PowerPoint, PDF or HTML.
- **A start on software:** a design can be handed to Claude Code, or to partner tools such as Lovable and Replit, to become a working application.

The product page frames the result as "a first version, on brand" that you then refine, rather than a finished file.

## Where to find Claude Design

There is no separate Claude Design login any more. You reach it from your normal Claude account, in several places:

| Where | How you start a design |
| --- | --- |
| **A conversation in Claude** | Ask for a design, or choose Output > Design in the message box |
| **The Artifacts tab** | Pick the Design template |
| **Claude Code** | Use the design command to create, edit, import, export or build designs, and the design-sync command to bring in a design system from code |
| **iOS and Android apps** | Ask for designs, check back later, view them full screen and edit them; changing who a design is shared with needs the web or desktop app |
| **claude.ai/design** | The original standalone site, open until December 14, 2026 |

## How it works, step by step

Anthropic's getting-started guide lays out the same seven steps for every project:

1. **Start a design** from a conversation or the Artifacts tab.
2. **Attach a design system**, or import one, so the output uses your colors, type and components.
3. **Add context:** screenshots, wireframes, existing assets, a slide deck, documents or a linked codebase.
4. **Describe what you want.** The guide suggests covering the goal, the layout, the content and the audience. Claude may ask clarifying questions first.
5. **Review the result** on the canvas.
6. **Refine it** in one of three ways: in the chat for broad or structural changes, with **inline comments** for changes to one component, or by **editing the canvas directly** to drag, resize and align elements.
7. **Export or share.**

## Design systems: how Claude Design stays on brand

A design system is the set of colors, type, components and layout rules your team's work shares. Claude Design can build one for you and apply it to every new project.

- **What it can learn from:** codebases and component libraries, slide decks and documents, and brand assets such as logos, palettes and typography specs. One source is enough to start; more sources usually give a better result.
- **What it extracts:** color palettes, typography (families, sizes and weights), reusable components such as buttons and cards, and layout patterns such as spacing and grids.
- **How it is applied:** once you publish a design system, new projects in your organization use it instead of the default. Design systems also appear as artifacts that Claude can use in any chat, including in Claude Code.
- **From code:** if your design system already exists as React components, the design-sync command in Claude Code reads the tokens and components directly.
- **For teams:** on Team and Enterprise plans the setup happens once and everyone's work picks it up. Enterprise admins can limit who publishes design systems and set the default.

Design systems are labelled beta. Anthropic's advice when the first result misses your brand is to upload more or different assets and try again.

## How much Claude Design costs

Claude Design has no price of its own. Anthropic's pricing page lists "Claude Design, Slides, Docs" on the Free plan, and every paid plan includes what Free has.

| Plan | Price (US) | Usage |
| --- | --- | --- |
| **Free** | $0 | Limited usage every 5 hours and every week |
| **Pro** | $20 a month, or $17 a month billed yearly ($200 up front) | More usage than Free |
| **Max** | $100 a month | 5 times Pro usage |
| **Ultra** | $200 a month | No 5-hour limit for verified accounts; 10 times Pro usage each week |
| **Team, standard seat** | $25 per seat a month, or $20 billed yearly (2 to 150 seats) | More usage than Pro |
| **Team, premium seat** | $125 per seat a month, or $100 billed yearly | 5 times a standard seat |

What matters more than the price is **usage**. Claude Design draws on the same shared limits as the rest of Claude, including Claude Code. Anthropic notes that large codebases and many rounds of changes use more, and that "larger requests, like a full deck or design, use more of your limit." When you reach a limit, Claude Design is unavailable until it resets, unless your account has usage credits turned on. The separate weekly allowance Claude Design used to have has been retired.

On **Enterprise**, Claude Design is turned on by default from October 15, 2026; an owner can turn it on earlier in the organization's settings.

## Exporting and sharing

- **Files:** a .zip of the project, PDF, PPTX, Google Slides and standalone HTML.
- **Other tools:** integrations including Adobe products, Canva, Miro, Vercel, Netlify and Wix.
- **Code:** a handoff to a local coding agent or to Claude Code on the web, so the design becomes software without starting over.
- **Sharing:** designs are private by default. You choose who can open one and whether they can view, comment or edit.

## What Claude Design cannot do yet

Anthropic's own guide lists these limits:

- **No version history yet.** Export a copy before a large change if you may want to go back.
- **Editing together is basic.** Several people editing at the same time may not work reliably.
- **Comments can go missing on the page.** They still show in the comments view; if they vanish, paste the feedback into the chat.
- **Very large repositories** can make the browser lag.
- **Canvas tools need a pointer.** Adding text layers, artboards, shapes or notes requires a mouse or trackpad.
- **A design system is only as good as its source.**

## The move from claude.ai/design

If you used the standalone site, these dates and rules apply:

- **December 14, 2026:** claude.ai/design closes. After that it is read-only, you cannot start projects there, and public links to its projects stop working.
- **Design systems:** one move brings every design system in your organization into Claude. The originals stay where they were.
- **Projects:** moving them is rolling out gradually to paid plans, and only a project's owner can move it. Once moved, the standalone copy becomes read-only.
- **Chats and comments do not move.** Save anything you need from them before the site closes.

## Frequently asked questions

**Is Claude Design free?**
Yes, it is included on the Free plan. Free usage is limited every 5 hours and every week, and a full design uses more of that limit than a chat message.

**Can I use Claude Design in Claude Code?**
Yes. The design command creates, edits, imports and exports designs from Claude Code, and design-sync brings in a design system from your codebase.

**Does Claude Design work on mobile?**
Partly. The iOS and Android apps let you ask for designs, view them full screen and edit them. Changing sharing settings needs the web or desktop app.

**Does Claude Design replace Figma?**
Not for the same job. Claude Design gives you a first version from a description; Figma is built for precise, long-lived design files. Our comparison, [Claude Design vs Figma](/blog/claude-design-vs-figma), covers the difference.

**What happens to my old Claude Design projects?**
Move the ones you want to keep into Claude before December 14, 2026, or download them. Chats and comments stay behind.

## Where the work goes next

A design is often the start of something a team keeps working on: a landing page, a prototype people click through, a report. If your team builds with Claude Code or Codex and wants that work in a shared place where people comment and edit live, [Artifacts](https://tryartifacts.com) gives the agent a space to build prototypes, websites and reports from design templates, with every change visible as it happens.
