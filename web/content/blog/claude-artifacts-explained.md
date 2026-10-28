---
title: "What Are Claude Artifacts? How to Create, Share and Publish Them"
description: "Claude artifacts explained: what they are, when Claude makes one, which plans can share them and with whom, publishing and unpublishing, storage limits, artifacts from Claude Code, and fixes when sharing is greyed out."
category: Explainer
published: 2026-10-28
updated: 2026-10-28
sources:
  - title: What are artifacts and how do I use them? (Claude Help Center)
    url: https://support.claude.com/en/articles/9487310-what-are-artifacts-and-how-do-i-use-them
  - title: Share artifacts (Claude Help Center)
    url: https://support.claude.com/en/articles/9547008-share-artifacts
  - title: Share session output as artifacts (Claude Code docs)
    url: https://code.claude.com/docs/en/artifacts
---

Artifacts are the things Claude makes for you that stand on their own: a document, a chart, a small web app, a diagram. Anthropic's help center puts it simply: "An artifact is anything Claude makes for you that you'd put in front of someone." They open beside the conversation, and you can edit them, come back to them and share them.

This guide explains when Claude creates an artifact, what you can do with one, and exactly who can see it when you share or publish it, which depends on your plan.

> **Key takeaways**
> - Claude creates an artifact for substantial, self-contained content you are likely to reuse, typically over 15 lines.
> - Every artifact is saved to the **Artifacts** tab in the Claude sidebar.
> - Sharing depends on the plan: Pro and Max can share by link or email; Team and Enterprise share inside the organization, and public links need an Owner to allow them.
> - Unpublishing a legacy published artifact is permanent: it cannot be published again, and its stored data is deleted.
> - Claude Code can publish artifacts too, from a terminal session, as live web pages on claude.ai.

## When Claude creates an artifact

According to the help center, Claude puts content in an artifact when it is:

- "significant and self-contained, typically over 15 lines";
- "something you're likely to want to edit, iterate on, or reuse outside the conversation";
- usable without the rest of the conversation; and
- something you are likely to refer back to.

If Claude answers in the chat and you wanted an artifact, ask for one directly ("put this in an artifact").

## What an artifact can contain

The help center says "Claude can make an artifact out of almost anything, including documents, code snippets, single-page websites," as well as images, diagrams, dashboards and small interactive tools.

Some artifacts call Claude themselves, so they work as small apps. People who use such an artifact sign in with their own Claude account, and their usage "counts against each person's own plan limits rather than yours."

Artifacts can also keep data between visits, in **personal storage** (each person keeps their own data) or **shared storage** (everyone sees and works with the same data). Storage is limited to 20 MB per artifact and holds text only.

## Plans and how to turn artifacts on

Artifacts are available on Free, Pro, Max, Team and Enterprise plans. They need code execution and file creation to be enabled: in **Settings › Capabilities** for individual accounts, or **Organization settings › Capabilities** on Team and Enterprise.

The help center also lists templates for Docs, Slides and Design, on by default on all plans, with Dashboards in beta on Pro, Max, Team and Enterprise. Template artifacts export to formats such as Word, PDF and PowerPoint, depending on the type.

## Find, edit and version artifacts

- **Find:** "Everything you make is saved to the Artifacts tab in your Claude sidebar," so you can open it from any conversation.
- **Edit:** ask Claude for changes, edit a template artifact directly, or highlight text in a document and choose **Edit with Claude**.
- **Try another direction:** edit an earlier message to create a new version of the chat, with its own artifacts, without losing the earlier ones.

## How to share an artifact

Artifacts start private. Nothing is shared until you share it, and what you can do depends on your plan:

| Plan | Sharing options |
| --- | --- |
| **Free** | Publish legacy artifacts made in a chat. New artifacts cannot be shared through the Share dialog. |
| **Pro and Max** | Share with anyone who has the link; invite specific people by email (beta); publish legacy artifacts. |
| **Team** | Share with everyone in the organization or with specific people; "Share & copy link" for legacy artifacts. |
| **Enterprise** | Everything on Team, plus sharing with groups. |

The Share dialog offers three access levels: **Can view**, **Commenter** and **Can edit**. Invitations to people outside your organization are capped at 50 per artifact, and pending invitations expire after 30 days.

### Do viewers need a Claude account?

The sharing article says that, in general, everyone needs a Claude account to open a shared artifact, even with the link. The exception is a legacy artifact published from a chat: anyone with that link can view and use it without an account, and is asked to sign up only for features that use Claude.

### Publishing legacy artifacts

On Free, Pro and Max, publishing a chat artifact adds it to the Artifacts list in your sidebar and gives a public link. You can also get an embed code and limit which websites may embed it.

Two things to know before you unpublish:

- **Unpublishing is permanent.** "You can't publish an artifact again after you unpublish it"; you would need a new artifact to share it again.
- **Stored data is deleted.** Unpublishing removes the personal and shared storage the artifact used.

### A warning for Team and Enterprise

When a legacy artifact is shared with "Share & copy link" on Team and Enterprise plans, viewers also get access to the attachments and files in that chat. Check the conversation for sensitive documents before sharing.

## Artifacts from Claude Code

Claude Code, Anthropic's terminal agent, publishes artifacts too: "a live, interactive web page that Claude Code publishes from your session to a private URL on claude.ai." You ask for one in plain language ("make an artifact that walks through this PR"), Claude Code prints the link, and the page updates in place each time Claude republishes it.

Claude Code artifacts need a Pro, Max, Team or Enterprise plan and a session signed in with `/login`; sessions using an API key or a cloud provider such as Amazon Bedrock cannot publish. Each one is a single self-contained page of up to 16 MiB with no backend. For a step-by-step guide, see [how to share Claude Code output with your team](/blog/share-claude-code-output).

## Troubleshooting

| Problem | What to check |
| --- | --- |
| Claude never makes an artifact | Turn on code execution and file creation in Settings › Capabilities, or ask for an artifact by name. |
| "Anyone with the link" is greyed out | On Team and Enterprise it is available only when an Owner has turned on **External sharing** or allowed that artifact individually. The help center's advice: "If it's grayed out, ask an Owner or Primary Owner." |
| Someone cannot open your link | They need a Claude account, unless it is a legacy artifact published from a chat. |
| You cannot republish an artifact | It was unpublished, which is permanent. Ask Claude to create a new artifact from the same content. |
| Claude Code writes an HTML file instead of a link | Artifacts are not available in that session: check the plan, the `/login` sign-in and the model provider. |

## Frequently asked questions

### Are published Claude artifacts public?

A legacy artifact published from a chat on Free, Pro or Max can be opened by anyone with the link. Artifacts shared through the Share dialog are visible to the people and groups you choose, and the help center says links for "anyone" require a Claude account to open. For artifacts published from Claude Code, the Claude Code documentation says a public link needs "no claude.ai sign-in", so the two pages differ; test the link in a private browser window.

### Who pays when someone uses an AI-powered artifact I shared?

The person using it. Usage counts against each person's own plan limits, and no API key is needed.

### Can I put a Claude artifact on my website?

Legacy published artifacts offer an embed code, and you can restrict which domains may embed it.

### Is Claude artifacts the same as Artifacts (tryartifacts.com)?

No. Claude artifacts are a feature of Anthropic's Claude. Artifacts at tryartifacts.com, which publishes this blog, is a separate product: a shared workspace where agents such as Claude Code and Codex create files over MCP.
