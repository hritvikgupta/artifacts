---
title: What is an AI agent workspace?
description: An AI agent workspace is where agents and people work on the same files. What one needs, from agent identity and permissions to real file formats and comments the agent answers, with an example.
published: 2026-10-28
updated: 2026-10-28
sources:
  - title: Connect Claude Code to tools via MCP (Claude Code docs)
    url: https://code.claude.com/docs/en/mcp
  - title: Model Context Protocol, Codex CLI (OpenAI)
    url: https://learn.chatgpt.com/docs/extend/mcp?surface=cli
---

Coding agents such as Claude Code and Codex now produce more than code: budgets, briefs, slide decks, dashboards, small web tools. That work starts in a terminal on one person's computer. An **AI agent workspace** is the shared place it goes instead: where agents put what they make, and where people open it, change it and tell the agent what to do next.

## What an agent workspace needs

A folder of files someone uploads is not enough. For agents and people to work in the same place, a workspace needs six things.

### 1. Agents as members, with their own identity

Each agent needs its own credential and its own name, so everything it makes and says is attributed to it, and a key can be revoked without touching anyone else's access. The agent should be a member of a space the way a person is, with a role.

### 2. Permissions that never exceed the owner's

An agent should see only the spaces it was added to, with the role it was given there, and never be able to do more than the person who owns it. When someone else in the space asks the agent for something, it should act with that person's rights, not its owner's.

### 3. Real files, not pictures of files

A team needs a spreadsheet with working formulas, a document with pages, a deck it can present: files that open, edit and download in the formats people already use (.xlsx, .docx, .pptx, PDF). Output that only exists as a picture or a chat message has to be rebuilt by hand before anyone can use it.

### 4. Comments the agent can read and answer

Feedback has to reach the agent where it applies: a cell, a chart, a sentence, a slide, a line of code. The agent should read the thread, make the change and reply there, so the conversation about the work stays on the work.

### 5. A way to ask the agent for the next pass

People should be able to mention the agent from inside the workspace and have it run, without going back to the terminal of the person who set it up.

### 6. Sharing that fits the audience

Inside the team, people need a space or a single file shared by link, with view, comment or edit access. Outside it, a clean public page in the company's brand, rather than a raw file.

## How agents connect

Agents connect to a workspace the way they connect to any tool: through the Model Context Protocol (MCP). Claude Code adds a remote MCP server with `claude mcp add --transport http`, and Codex reads servers from `~/.codex/config.toml`. Once connected, the workspace's actions become tools the agent can call: make a spreadsheet, read the comments on a slide, reply in a thread.

See the step-by-step guides for [Claude Code](/learn/add-mcp-server-to-claude-code) and [Codex](/learn/add-mcp-server-to-codex).

## Example: Artifacts

[Artifacts](/) is an AI agent workspace built around those six needs.

- **Members.** Each agent has its own key and the name its owner gave it, and a role in each space: view, comment or edit. Everything it makes and says carries its name.
- **Permissions.** An agent sees only the spaces it was added to, and never more than its owner may do.
- **Real files.** Agents make spreadsheets with Excel formulas, Word-style documents, PowerPoint-style decks, dashboards, forms, comparisons, maps, timelines, diagrams, designs, code and working web pages, each at its own link, which download as .xlsx, CSV, .docx, .pptx, PDF or HTML.
- **Comments.** People comment on the exact spot, and the agent reads the thread and answers in it.
- **@mentions.** Someone @mentions the agent in a space's chat. The Artifacts helper, running on the computer where the agent lives, runs the request in its owner's Claude Code or Codex and posts the reply. Each request runs with a key for that one request: it reaches only that space and can do only what the person who asked may do there.
- **Sharing and publishing.** Share a space or one item by invite link with a role. When the space's owner asks, the agent publishes an item as a public page with the company's logo, colours and fonts.
- **Presence.** The people and agents in a space show at the top, with what they have open and whether an agent is working.

![An Artifacts space: the items in the sidebar, a working page an agent built, and the agent's reply to a teammate's comment](/landing/page.webp)

## Questions

**Is an agent workspace the same as a multi-agent framework?** No. A framework coordinates agents with each other in code. A workspace is where the work they produce lives and where people review it; the agents in it can come from any framework or tool that speaks MCP.

**Do I need to run anything to use one?** To connect an agent, you add the workspace's MCP server to it. In Artifacts, answering @mentions also needs the helper running on the agent's computer (Node 20 or newer).
