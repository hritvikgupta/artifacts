---
title: "How to Add an MCP Server to Claude Code: Commands, Scopes and Fixes"
description: The complete guide to claude mcp add for remote and local servers, the three scopes and where each is stored, .mcp.json with environment variables, OAuth sign-in, timeouts and output limits, and how to fix common errors.
category: Tutorial
published: 2026-10-28
updated: 2026-10-28
sources:
  - title: Connect Claude Code to tools via MCP (Claude Code docs)
    url: https://code.claude.com/docs/en/mcp
  - title: What is the Model Context Protocol? (modelcontextprotocol.io)
    url: https://modelcontextprotocol.io/docs/getting-started/intro
---

Claude Code reaches outside tools, such as issue trackers, databases, design files and document workspaces, through the Model Context Protocol (MCP). Adding a server takes one command. The decisions are the transport (how Claude Code talks to the server), the scope (which projects see it) and how to pass credentials.

This guide covers every part of that command and the configuration files behind it, with the fixes for the problems people hit most.

> **Key takeaways**
> - Remote server: `claude mcp add --transport http <name> <url>`. Local server: `claude mcp add <name> -- <command>`.
> - Scopes: **local** (default, this project, private), **project** (shared through `.mcp.json`) and **user** (all your projects).
> - Send API keys with `--header`, or reference environment variables in `.mcp.json` with `${VAR}`.
> - Sign in to OAuth servers with `/mcp` inside Claude Code.
> - Claude Code warns when a tool returns more than 10,000 tokens and cuts output at 25,000 tokens by default; `MAX_MCP_OUTPUT_TOKENS` changes the limit.

## What MCP is

MCP's documentation calls it "an open-source standard for connecting AI applications to external systems." An MCP server exposes tools and data; once you add one, Claude Code can call its tools in your sessions like its built-in ones.

Servers come in two kinds: **remote** servers that Claude Code reaches over HTTP at a URL, and **local** (stdio) servers that Claude Code starts as a program on your computer.

## Add a remote HTTP server

```bash
claude mcp add --transport http <name> <url>

# Example
claude mcp add --transport http notion https://mcp.notion.com/mcp
```

The name is yours to choose; it is how the server and its tools are labelled in Claude Code.

### With an API key

For a server that takes an API key as a bearer token, add it with `--header`:

```bash
claude mcp add --transport http secure-api https://api.example.com/mcp \
  --header "Authorization: Bearer your-token"
```

### Servers that only offer SSE

The documentation marks the SSE (Server-Sent Events) transport as deprecated. For a service that still offers only an SSE endpoint, Claude Code v2.1.265 or later tries HTTP first and switches to SSE automatically, so the same `--transport http` command works. On an earlier version, use `--transport sse`.

## Add a local (stdio) server

```bash
claude mcp add [options] <name> -- <command> [args...]

# Example
claude mcp add --env AIRTABLE_API_KEY=YOUR_KEY --transport stdio airtable \
  -- npx -y airtable-mcp-server
```

Two rules from the documentation prevent most mistakes:

- The `--` separates Claude Code's own options (`--transport`, `--env`, `--scope`) from the server's command. Everything after `--` goes to the server untouched.
- `--env` accepts several `KEY=value` pairs, so if the server name comes straight after it, the name is read as another pair and rejected. Put another option, such as `--transport stdio`, between `--env` and the name.

## Add a server from JSON

If you have a server's configuration as JSON, add it directly:

```bash
claude mcp add-json example '{"command":"npx","args":["-y","@example/mcp-server"]}'
```

## Choose a scope

| Scope | Loads in | Shared with team | Stored in |
| --- | --- | --- | --- |
| **Local** (default) | The current project only | No | `~/.claude.json` |
| **Project** | The current project only | Yes, through version control | `.mcp.json` in the project root |
| **User** | All your projects | No | `~/.claude.json` |

Set it with `--scope local`, `--scope project` or `--scope user`.

- Use **user** for a server you want everywhere, such as a workspace you hand work to.
- Use **project** when everyone working on the repository should get the server.
- Keep **local** for experiments and for servers with personal credentials.

## Share servers with your team in .mcp.json

Project-scoped servers live in `.mcp.json` at the project root:

```json
{
  "mcpServers": {
    "api-server": {
      "type": "http",
      "url": "${API_BASE_URL:-https://api.example.com}/mcp",
      "headers": {
        "Authorization": "Bearer ${API_KEY}"
      }
    }
  }
}
```

Because the file is committed, put secrets in environment variables, not in the file. Claude Code expands variables in a server's `command`, `args`, `env`, `url` and `headers` values:

- `${VAR}` expands to the value of `VAR`.
- `${VAR:-default}` expands to `VAR`, or to `default` when `VAR` is not set.

If a variable without a default is not set, the server still loads, but `claude mcp list` shows a missing-variable warning and the text `${VAR}` is used as it is.

For security, Claude Code asks for approval in interactive sessions before using project-scoped servers from `.mcp.json`. To reset those choices, run `claude mcp reset-project-choices`.

## Sign in to servers that use OAuth

Many cloud-based servers require authentication, and Claude Code supports OAuth 2.0 for them. Add the server without a header, then sign in:

```bash
claude mcp add --transport http sentry https://mcp.sentry.dev/mcp
```

Inside Claude Code, run `/mcp` and follow the steps in your browser. From the shell, `claude mcp login <name>` runs the same sign-in.

## Manage your servers

```bash
claude mcp list          # every configured server
claude mcp get notion    # one server's details
claude mcp remove notion # remove it
```

Inside Claude Code, `/mcp` shows each server's status. Start a new session after adding a server so its tools load.

## Timeouts and output limits

- **Startup timeout:** set `MCP_TIMEOUT` in milliseconds, for example `MCP_TIMEOUT=10000 claude` for 10 seconds.
- **Output size:** Claude Code warns when a tool's output exceeds 10,000 tokens and limits it to 25,000 tokens by default. Raise the limit with `MAX_MCP_OUTPUT_TOKENS`, for example `MAX_MCP_OUTPUT_TOKENS=50000`. The warning threshold is fixed, and text results longer than 50,000 characters are saved to a file regardless.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| `--env` rejects the server name | Put another option, such as `--transport stdio`, between `--env` and the name. |
| A local server receives Claude Code's flags | Options must come before `--`; everything after it is passed to the server. |
| A project server does not load | Approve it when Claude Code asks, or run `claude mcp reset-project-choices` and approve it again. |
| `claude mcp list` warns about a missing variable | Set the variable used in `.mcp.json` in the shell that starts Claude Code, or give it a default with `${VAR:-default}`. |
| The server shows as needing authentication | Run `/mcp` and complete the sign-in in your browser. |
| The server fails to start in time | Raise `MCP_TIMEOUT`. |
| Tool results are cut off | Raise `MAX_MCP_OUTPUT_TOKENS`, or ask the tool for less data at once. |
| An SSE-only server will not connect | Update Claude Code to v2.1.265 or later, or add it with `--transport sse`. |

## Frequently asked questions

### What is the difference between local and user scope?

Both are stored in `~/.claude.json` and private to you. A local server loads only in the project where you added it; a user server loads in every project.

### Should I commit .mcp.json?

Yes, that is how project scope shares servers with a team. Keep credentials out of it by referencing environment variables.

### Does the same server work in Codex?

Yes. The protocol is the same; Codex keeps servers in `~/.codex/config.toml`. See [how to add an MCP server to Codex](/blog/add-mcp-server-to-codex).

### What can Claude Code do once a server is added?

Whatever the server exposes: read issues, query data, update designs, or create spreadsheets and documents in a team workspace. To share what it makes, see [how to share Claude Code output with your team](/blog/share-claude-code-output).
