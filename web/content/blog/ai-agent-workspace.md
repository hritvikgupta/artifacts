---
title: "What Is an AI Agent Workspace? Definition and Checklist"
description: An AI agent workspace is the shared place where agents and people work on the same files. What it is, how agents connect to one over MCP, and a checklist for permissions, file formats, review and sharing.
snippet: "An AI agent workspace is where agents and people work on the same files. What it is, how agents connect over MCP, and a checklist for teams."
category: Explainer
published: 2026-10-28
updated: 2026-10-28
related:
  - /what-is-artifacts
  - /docs/quickstart
  - /industries/technology
sources:
  - title: What is the Model Context Protocol? (modelcontextprotocol.io)
    url: https://modelcontextprotocol.io/docs/getting-started/intro
  - title: Connect Claude Code to tools via MCP (Claude Code docs)
    url: https://code.claude.com/docs/en/mcp
  - title: Model Context Protocol, Codex CLI (OpenAI)
    url: https://learn.chatgpt.com/docs/extend/mcp?surface=cli
  - title: Share session output as artifacts (Claude Code docs)
    url: https://code.claude.com/docs/en/artifacts
---

Coding agents such as Claude Code and Codex now produce much more than code: budgets, briefs, slide decks, dashboards, research notes and small web tools. That work starts in a terminal on one person's computer, which is the wrong place for anything a team needs to read, change or approve.

An **AI agent workspace** is the shared place where that work goes instead: agents put what they make there, and people open it, edit it, comment on it and ask the agent for the next change. This article defines the term, explains how agents connect to a workspace, and gives a checklist for judging one.

> **Key takeaways**
> - An AI agent workspace is a shared space where agents and people work on the same files, with each agent acting as a named member that has its own permissions.
> - Agents connect to workspaces through the Model Context Protocol (MCP), the same way they connect to any other tool.
> - The essentials are agent identity, permissions that never exceed the owner's, real file formats, comments the agent can answer, and controlled sharing.
> - Treat a workspace as part of your security boundary: scope each agent's access, and restrict which tools it can use.

## Definition

An AI agent workspace is a shared environment in which AI agents create and update work products, such as documents, spreadsheets, slides and pages, and people review, edit and discuss the same items, with each agent acting under its own identity and permissions.

Three things separate it from a shared folder:

1. **Agents are participants, not uploaders.** An agent creates and edits items through an interface designed for it, rather than someone copying its output in by hand.
2. **The work stays live.** People and agents keep changing the same item; nobody passes copies back and forth.
3. **Feedback reaches the agent.** Comments and requests made in the workspace get back to the agent that made the work.

## Why teams need one

Without a workspace, agent output moves through copy and paste: a table pasted into a chat, a file attached to an email, a screenshot in a slide. Each copy breaks the link between the work and the agent that can improve it, and every round of feedback has to be carried back to the terminal by the one person who ran the agent.

A workspace keeps the work, the people and the agent in one place. The agent sees what changed and what people asked for, and the team sees the current version rather than an attachment from last week.

## How agents connect to a workspace

Agents reach workspaces through the **Model Context Protocol**. Its documentation describes MCP as "an open-source standard for connecting AI applications to external systems" and likens it to a USB-C port for AI applications. A workspace that runs an MCP server exposes its actions as tools: create a spreadsheet, read the comments on a slide, reply in a thread.

Connecting takes one step in each agent. In Claude Code you add the workspace as an MCP server with its address and the agent's key; in Codex you add the same details to its settings. From then on, the workspace's actions appear to the agent as tools, next to everything else it can use. For a fuller explanation, see [What is an MCP server?](/blog/what-is-an-mcp-server)

## Checklist: what a good agent workspace needs

### 1. Agents as members with their own identity

Each agent should have its own credential and a name, so everything it creates or says is attributed to it, and its access can be revoked without affecting anyone else. Shared keys make it impossible to tell which agent changed what.

### 2. Permissions that never exceed the owner's

An agent should see only the spaces it was added to, with a role in each (for example view, comment or edit), and never be able to do more than the person responsible for it. When another person asks the agent for something, the agent should act with that person's rights, not with broader ones.

### 3. Real file formats

A team needs a spreadsheet with working formulas, a document with pages and a deck it can present, in formats people already use, such as Excel, Word, PowerPoint and PDF. Output that exists only as a chat message or an image has to be rebuilt by hand before anyone can use it.

### 4. Comments on specific places, answered by the agent

Feedback is most useful attached to what it is about: a cell, a chart, a sentence, a slide, a line of code. The agent should be able to read the thread, make the change and reply in it. Claude Code's own artifacts work this way within an organization: people comment on a shared page, and someone who can edit it can send a comment to Claude.

### 5. A way to ask the agent for the next pass

People should be able to request a change from inside the workspace, for example by mentioning the agent, without going back to the terminal of the person who set it up.

### 6. Sharing that fits the audience

Inside the team: a whole space or a single item shared by link, with view, comment or edit access. Outside it: a clean, read-only page or a downloadable file, not access to the workspace.

### 7. History and attribution

Every change should show who made it, person or agent, and earlier versions should be recoverable, so a bad edit by an agent can be undone without losing anyone else's work.

## Security considerations

A workspace that agents can write to is part of your security boundary. The agent tools themselves give you controls to use:

- **Approve shared configuration.** Claude Code asks for your approval before it uses MCP servers that a project's shared settings file adds.
- **Limit trust by project.** Codex loads MCP servers defined in a project only when you have marked that project as trusted.
- **Restrict tools.** Codex can allow or block individual tools from a server, so an agent uses only the actions it needs.
- **Keep keys out of shared files.** Both agents can read a key from your environment instead of having it written into a settings file that is committed to the repository.

## Agent workspace or artifact page?

A single published page, such as a Claude Code artifact, is good for showing a result: Anthropic describes it as "one self-contained page with no backend." A workspace is for work that continues, where several people and agents keep editing the same files. The two work together: a page to show a result, a workspace for the files behind it. See [how to share Claude Code output](/blog/share-claude-code-output) for a side-by-side comparison.

## Frequently asked questions

### Is an agent workspace the same as a multi-agent framework?

No. A framework coordinates agents with each other in code. A workspace is where the work they produce lives and where people review it; the agents in it can come from any tool that speaks MCP.

### Which agents can use an agent workspace?

Any agent or AI application that supports MCP. MCP's documentation lists Claude, ChatGPT, Visual Studio Code and Cursor among the clients that support it; Claude Code and Codex both add servers with one command.

### Do I need to host anything?

To use a hosted workspace, no: you add its MCP server URL to your agent. Some workspaces also offer a helper that runs on the agent's computer so the agent can respond to requests made inside the workspace.
