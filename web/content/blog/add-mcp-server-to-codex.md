---
title: How to Add an MCP Server to Codex (CLI and config.toml)
description: Add local and remote MCP servers to OpenAI's Codex CLI with codex mcp add or config.toml. Every setting explained, how to pass API keys safely, OAuth login, timeouts, and how to fix a server that won't start.
category: Tutorial
published: 2026-10-28
updated: 2026-10-28
sources:
  - title: Model Context Protocol, Codex CLI (OpenAI)
    url: https://learn.chatgpt.com/docs/extend/mcp?surface=cli
  - title: What is the Model Context Protocol? (modelcontextprotocol.io)
    url: https://modelcontextprotocol.io/docs/getting-started/intro
---

Codex, OpenAI's coding agent for the terminal, connects to outside tools and data through the Model Context Protocol (MCP). You can add a server with one command or by editing Codex's configuration file; both end up in the same place.

This guide covers both methods, for servers that run on your computer and for remote ones, and every setting OpenAI documents for them.

> **Key takeaways**
> - Codex reads MCP servers from `~/.codex/config.toml`, or from `.codex/config.toml` in a trusted project.
> - Add a local server with `codex mcp add <name> -- <command>` and a remote one with `codex mcp add <name> --url <url>`.
> - Keep API keys out of the file with `bearer_token_env_var` or `env_http_headers`.
> - A server must start within 10 seconds and each tool call must finish within 60 seconds by default; both limits can be raised.
> - Check servers with `codex mcp list`, and inside Codex with `/mcp`.

## What an MCP server gives Codex

The protocol's documentation describes MCP as "an open-source standard for connecting AI applications to external systems", and compares it to a USB-C port for AI applications. A server exposes tools (actions Codex can call) and data. Once a server is added, Codex can use its tools in any session, the same way it uses its built-in ones.

There are two kinds of server:

- **Local (stdio)** servers are programs Codex starts on your computer and talks to through standard input and output.
- **Remote (streamable HTTP)** servers run elsewhere, and Codex reaches them at a URL.

## Where Codex keeps MCP servers

According to OpenAI's documentation, the configuration file is `~/.codex/config.toml` by default, and "you can also scope MCP servers to a project with `.codex/config.toml` (trusted projects only)."

Each server is a table named `mcp_servers.<name>`. The name is yours to choose; it is how the server appears in Codex.

## Add a local (stdio) server

### With the command line

Put the command that starts the server after `--`:

```bash
codex mcp add context7 -- npx -y @upstash/context7-mcp
```

To set environment variables for the server:

```bash
codex mcp add <server-name> --env VAR1=VALUE1 --env VAR2=VALUE2 -- <stdio server-command>
```

### In config.toml

```toml
[mcp_servers.context7]
command = "npx"
args = ["-y", "@upstash/context7-mcp"]
env_vars = ["LOCAL_TOKEN"]

[mcp_servers.context7.env]
MY_ENV_VAR = "MY_ENV_VALUE"
```

| Key | Meaning |
| --- | --- |
| `command` | The command that starts the server (required). |
| `args` | Arguments to pass to it. |
| `env` | Environment variables to set for the server. |
| `env_vars` | Variables from your environment to allow and forward to the server. |
| `cwd` | The working directory to start the server from. |

## Add a remote (streamable HTTP) server

### With the command line

```bash
codex mcp add example --url https://mcp.example.com
```

For a server that signs you in with OAuth and needs a client ID, OpenAI's example adds `--oauth-client-id my-client`.

### In config.toml

A remote server needs only `url`. OpenAI's example:

```toml
[mcp_servers.figma]
url = "https://mcp.figma.com/mcp"
bearer_token_env_var = "FIGMA_OAUTH_TOKEN"
http_headers = { "X-Figma-Region" = "us-east-1" }
```

| Key | Meaning |
| --- | --- |
| `url` | The server's address (required). |
| `bearer_token_env_var` | The name of an environment variable whose value is sent as a bearer token in the `Authorization` header. |
| `http_headers` | Header names and fixed values. |
| `env_http_headers` | Header names mapped to environment variables that hold their values. |
| `http_headers_helper` | A local command that prints the headers as a JSON object. |
| `auth` | Authentication to try after the bearer token and headers above. |

## Pass API keys without writing them in the file

Many remote servers take an API key as a bearer token. Writing it into `http_headers` works, but leaves the key in plain text in `config.toml`. With `bearer_token_env_var`, Codex reads the key from your environment when it connects:

```toml
[mcp_servers.my-server]
url = "https://mcp.example.com/mcp"
bearer_token_env_var = "MY_SERVER_KEY"
```

```bash
export MY_SERVER_KEY="..."   # in your shell profile, so every new terminal has it
```

For a key the server expects in a different header, use `env_http_headers` to map that header to an environment variable. If the configuration lives in a project that is committed to version control, keep keys out of it entirely.

## Sign in with OAuth

For a server that supports OAuth, run:

```bash
codex mcp login <server-name>
```

This runs the server's OAuth sign-in. Two settings help on remote machines and locked-down networks: `mcp_oauth_callback_port` fixes the port Codex listens on for the sign-in callback (or set `mcp_servers.<server-name>.oauth.callback_port` for one server), and `mcp_oauth_callback_url` sets the callback address. To choose which OAuth scopes to request, set `mcp_servers.<server-name>.scopes`.

## Settings for every server

| Key | Meaning | Default |
| --- | --- | --- |
| `startup_timeout_sec` | How long the server has to start | 10 seconds |
| `tool_timeout_sec` | How long a tool call may run | 60 seconds |
| `enabled` | Set `false` to switch a server off without deleting it | — |
| `required` | Set `true` to make Codex fail at startup if this server cannot start | — |
| `enabled_tools` | Allow list of the server's tools | — |
| `disabled_tools` | Deny list, applied after `enabled_tools` | — |

`enabled_tools` and `disabled_tools` are useful for servers with many tools: expose only the ones Codex needs, or block the ones that write or delete.

## Check that it works

```bash
codex mcp list      # every configured server
codex mcp --help    # every MCP command
```

Inside the Codex TUI, `/mcp` shows the active servers. Start a new session after adding a server, then ask for something only that server can do.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| The server does not appear in a project | Project-scoped servers in `.codex/config.toml` load only in trusted projects. |
| The server times out at startup | The server took longer than `startup_timeout_sec` (10 seconds by default) to start, for example while a package downloads on first run. Raise the limit. |
| A long tool call fails | Raise `tool_timeout_sec` for that server. |
| Requests are rejected as unauthorized | The environment variable named in `bearer_token_env_var` is not set in the shell that started Codex. Export it and restart Codex. |
| A tool is missing | Check `enabled_tools` and `disabled_tools`, and that the server is not set to `enabled = false`. |
| You want Codex to stop if a server is down | Set `required = true` on that server. |

## Frequently asked questions

### Is an MCP server for Codex the same as one for Claude Code?

Yes. MCP is one protocol, so a server works in both; only the setup differs. Claude Code uses `claude mcp add` and stores servers in `~/.claude.json` or a project's `.mcp.json`. See [how to add an MCP server to Claude Code](/blog/add-mcp-server-to-claude-code).

### How do I remove a server?

Delete its `[mcp_servers.<name>]` table from `config.toml`, or set `enabled = false` to keep the settings but switch it off. `codex mcp --help` lists the commands your version supports.

### Can I use different servers in different projects?

Yes. Put servers that every project needs in `~/.codex/config.toml`, and project-specific ones in that project's `.codex/config.toml`, which loads when the project is trusted.

### What can Codex do with MCP servers?

Anything the server exposes as tools: query a database, read issues, update a design file, or create documents and spreadsheets in a team workspace. To share what Codex makes with your team, see [how to share agent output](/blog/share-claude-code-output).
