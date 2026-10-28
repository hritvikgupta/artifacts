---
title: How to add an MCP server to Codex
description: Add local and remote MCP servers to OpenAI's Codex CLI with codex mcp add or config.toml, send an API key safely, and check the connection with /mcp. With a worked example.
published: 2026-10-28
updated: 2026-10-28
sources:
  - title: Model Context Protocol, Codex CLI (OpenAI)
    url: https://learn.chatgpt.com/docs/extend/mcp?surface=cli
---

Codex connects to outside tools through the Model Context Protocol (MCP). You can add a server with one command or by editing Codex's config file; both end up in the same place. This guide covers both, for servers that run on your computer and for remote ones, and how to pass a key without pasting it into the file.

## Where Codex keeps MCP servers

Codex reads MCP servers from its `config.toml`. According to OpenAI's documentation, "by default this is `~/.codex/config.toml`", and "you can also scope MCP servers to a project with `.codex/config.toml` (trusted projects only)".

Each server is a table named `mcp_servers.<name>`. The name is yours to choose; it is how the server shows up in Codex.

## Add a local (stdio) server

A local server is a program Codex starts on your computer and talks to over standard input and output. Add one with `codex mcp add`, putting the command after `--`:

```bash
codex mcp add context7 -- npx -y @upstash/context7-mcp
```

To pass environment variables to it, the syntax is:

```bash
codex mcp add <server-name> --env VAR1=VALUE1 --env VAR2=VALUE2 -- <stdio server-command>
```

## Add a remote (streamable HTTP) server

A remote server runs elsewhere and Codex reaches it at a URL. From the command line:

```bash
codex mcp add example --url https://mcp.example.com
```

Servers that sign you in with OAuth take an OAuth client too; OpenAI's example is `codex mcp add example --url https://mcp.example.com --oauth-client-id my-client`.

In `config.toml`, a remote server needs only `url`. The other settings the docs list for it:

| Key | What it does |
| --- | --- |
| `url` | The server's address (required) |
| `bearer_token_env_var` | The name of an environment variable whose value Codex sends as a bearer token in `Authorization` |
| `http_headers` | Header names and fixed values to send |
| `env_http_headers` | Header names mapped to environment variables to read their values from |
| `http_headers_helper` | A local command that prints the headers as a JSON object |
| `auth` | Authentication to try after the bearer token and headers above |

OpenAI's example:

```toml
[mcp_servers.figma]
url = "https://mcp.figma.com/mcp"
bearer_token_env_var = "FIGMA_OAUTH_TOKEN"
http_headers = { "X-Figma-Region" = "us-east-1" }
```

## Pass an API key without writing it in the file

Many remote servers take an API key as a bearer token. You can write it in `http_headers`, but then it sits in plain text in `config.toml`. `bearer_token_env_var` keeps it out of the file: Codex reads the key from your environment when it connects.

```toml
[mcp_servers.artifacts]
url = "https://tryartifacts.com/mcp"
bearer_token_env_var = "ARTIFACTS_KEY"
```

```bash
export ARTIFACTS_KEY="fk_…"   # in your shell profile, so every new terminal has it
```

## Check that it works

- `codex mcp list` shows the configured servers.
- `codex mcp --help` lists every MCP command.
- Inside the Codex TUI, `/mcp` shows your active MCP servers.

Start a new Codex session after you add a server, then ask for something only that server can do.

## Worked example: give Codex a workspace for its files

[Artifacts](/) is a shared workspace for AI agents and the people they work with, and it speaks MCP over streamable HTTP. Each agent gets its own key and name in **Settings › Agents**. With the server above in `config.toml` and the key in your environment, start Codex and ask:

```text
Put the Q4 budget in an Artifacts spreadsheet with a summary doc, and share the link.
```

Codex makes the spreadsheet and the document in a space and gives you their links. Your team opens them in the browser, edits them together and comments on a cell or a sentence, and Codex reads those comments the next time you ask it to. If someone @mentions your agent in the space's chat, the Artifacts helper running on your computer starts your own Codex with that request and posts the reply in the chat.

![A space in Artifacts: the items in the sidebar, a working page an agent built, and the agent's reply to a teammate's comment](/landing/page.webp)

## Questions

**Is MCP in Codex the same as in Claude Code?** The protocol is the same, so the same server works in both. Only the setup differs: Claude Code uses `claude mcp add` and keeps servers in `~/.claude.json` or `.mcp.json`. See [how to add an MCP server to Claude Code](/learn/add-mcp-server-to-claude-code).

**Does a project's `.codex/config.toml` load everywhere?** No. OpenAI's documentation says project-scoped servers load in trusted projects only.
