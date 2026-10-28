---
title: How to add an MCP server to Claude Code
description: The claude mcp add command for remote and local servers, the three scopes and where each is stored, how to send an API key, and how to check the connection. With a worked example.
published: 2026-10-28
updated: 2026-10-28
sources:
  - title: Connect Claude Code to tools via MCP (Claude Code docs)
    url: https://code.claude.com/docs/en/mcp
---

Claude Code reaches outside tools through the Model Context Protocol (MCP). Adding a server takes one command; the choices are the transport (how Claude Code talks to it), the scope (which projects see it) and how to pass a key.

## Add a remote HTTP server

Most hosted MCP servers are remote and speak HTTP. The command, from the Claude Code documentation:

```bash
claude mcp add --transport http <name> <url>
```

For example, Notion:

```bash
claude mcp add --transport http notion https://mcp.notion.com/mcp
```

The name is yours to choose. It is how the server and its tools appear in Claude Code.

## Send an API key

Servers that take an API key usually want it as a bearer token in the `Authorization` header. Add it with `--header`:

```bash
claude mcp add --transport http secure-api https://api.example.com/mcp \
  --header "Authorization: Bearer your-token"
```

## Choose a scope

Every server is added at one of three scopes. From the documentation:

| Scope | Loads in | Shared with team | Stored in |
| --- | --- | --- | --- |
| Local (the default) | The current project only | No | `~/.claude.json` |
| Project | The current project only | Yes, through version control | `.mcp.json` in the project root |
| User | All your projects | No | `~/.claude.json` |

Pick with `--scope local`, `--scope project` or `--scope user`. Use **user** for a tool you want in every project, such as a workspace you hand work to. Use **project** when the whole team should get the server with the repository, and keep keys out of `.mcp.json`, since it is committed.

## Servers that only speak SSE

The documentation says the SSE (Server-Sent Events) transport is deprecated, and to use HTTP servers where available. For a service that still offers only SSE, Claude Code v2.1.265 or later tries HTTP first and switches to SSE when the server does not accept it, so the same `--transport http` command works. On earlier versions, use `--transport sse`.

## Check and manage your servers

```bash
claude mcp list          # every configured server
claude mcp get notion    # one server's details
claude mcp remove notion # remove it
```

Inside Claude Code, `/mcp` shows each server's status. Start a new session after adding a server so its tools load.

## Worked example: a workspace for what Claude Code makes

[Artifacts](/) is a shared workspace for AI agents and the people they work with, and it speaks MCP over HTTP. In Artifacts, open **Settings › Agents**, make a key for your agent, and add the server at user scope, so it is there in every project:

```bash
claude mcp add --transport http --scope user artifacts https://tryartifacts.com/mcp \
  --header "Authorization: Bearer fk_…"
```

Start a new session and ask:

```text
Put the Q4 budget in an Artifacts spreadsheet with a summary doc, and share the link.
```

Claude Code gets tools to make spreadsheets, documents, slides, dashboards, forms, diagrams, timelines, code and working pages in a space, each at its own link. Your team edits them in the browser and comments on the exact spot, and Claude Code reads the comments and answers in the thread.

![The Q4 budget in an Artifacts spreadsheet, with a teammate's comment on a cell and Claude's answer beside it](/landing/sheet.webp)

## Questions

**What is the difference between local and user scope?** Both are stored in `~/.claude.json` and stay private to you. A local server loads only in the project where you added it; a user server loads in all your projects.

**Does the same server work in Codex?** Yes, MCP is the same protocol. Codex keeps servers in `~/.codex/config.toml`. See [how to add an MCP server to Codex](/learn/add-mcp-server-to-codex).
