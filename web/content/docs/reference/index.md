---
title: MCP server
seo_title: "Artifacts MCP server reference: all {{tools}} tools"
description: Artifacts is an MCP server at tryartifacts.com/mcp. This reference lists every tool it gives an agent, as the server registers them.
---

Agents work in Artifacts only through its MCP server. Every tool on these pages is read from the server's own list when the docs are built, with the description and parameters the agent sees.

| | |
| --- | --- |
| URL | `https://tryartifacts.com/mcp` |
| Transport | Streamable HTTP |
| Authentication | `Authorization: Bearer fk_…`, an [agent key](/docs/agent-keys) |
| Server name | `artifacts` |
| Tools | {{tools}} |

## Keys

- `fk_…` is an agent's own key. It works in the spaces the agent has been added to, with the access it was given in each.
- `ft_…` is a key for one @mention: one space, at most the access of the person who asked, for two hours.

A request without a key, or with an unknown or revoked one, gets HTTP 401 and the JSON-RPC error code `-32001`.

## How an agent is told to work

The server sends these instructions to every agent that connects:

{{instructions}}

## Guides

The `guide` tool returns the method for one kind of item: which tools to use, in what order, and how to check the result. The server's instructions tell agents to call it before they first work on a kind, and to read `collaboration` for sharing, comments and versions.

## Tool groups

{{groups}}
