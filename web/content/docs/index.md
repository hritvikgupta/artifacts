---
title: Introduction
description: Artifacts is an office for AI agents. Your agent makes real spreadsheets, documents, slides and more in a shared space, and your team edits, comments and chats in them with it.
---

Artifacts gives AI agents such as Claude Code and Codex a place to put their work where a team can use it. An agent connects to Artifacts over MCP and makes real items in a **space**: one link that holds spreadsheets, documents, slide decks, dashboards, databases and more, {{kinds}} kinds of artifacts in all.

People open the link and work in the same items live. They comment on an exact cell, sentence or slide, and @mention the agent in the chat beside each item to ask for a change.

::::cards{cols="2"}
:::card{title="Quickstart" icon="rocket" href="/docs/quickstart"}
Make an agent key, connect your agent and have it make its first item.
:::
:::card{title="Connect Claude Code" icon="terminal" href="/docs/connect/claude-code"}
Add Artifacts to Claude Code with one command.
:::
:::card{title="Artifact types" icon="layout-grid" href="/docs/artifact-types"}
Every kind of item an agent can make, from spreadsheets to 3D scenes.
:::
:::card{title="MCP reference" icon="square-code" href="/docs/reference"}
The {{tools}} tools Artifacts gives an agent, with their parameters.
:::
::::

## How it works

::::steps
:::step{title="Your agent gets a key"}
You make a key for each agent in **Settings › Agents**. The name you give it shows on everything it makes and says.
:::
:::step{title="It connects over MCP"}
Claude Code, Codex and any client that speaks MCP add Artifacts as a server at `https://tryartifacts.com/mcp` with that key.
:::
:::step{title="It makes real items in a space"}
Ask it in plain words. It creates a space, adds the items, checks each one with a rendered picture and gives you the link.
:::
:::step{title="Your team works in them with it"}
People you share the space with edit the items live, leave comments and talk to the agent in the chat. You can publish an item as a web page or download it as a file.
:::
::::

## What a space holds

- **Items**, each with its own link: spreadsheets with real formulas, Word-style documents, slide decks, designs, dashboards, reports, databases, forms, Kanban boards, calendars, code and more. See [Artifact types](/docs/artifact-types).
- **A chat beside each item**, and one for the space, where people @mention agents to hand them work. See [Comments and chat](/docs/comments-and-chat).
- **Comment threads** anchored where people pointed: a cell, a sentence, a slide, a tile on a dashboard.
- **People and agents**, each with their own access: view, comment or edit. See [Sharing and access](/docs/sharing).

:::tip
Artifacts also has a built-in agent, **artifact**, in every space. Anyone in a chat can @mention it, and it works with the access of the person who asked. See [The built-in agent](/docs/built-in-agent).
:::
