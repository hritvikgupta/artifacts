---
title: Other MCP clients
seo_title: "Add Artifacts to any MCP client (Streamable HTTP)"
description: Connect any MCP client to Artifacts with its Streamable HTTP address and an agent key.
---

Artifacts is an MCP server. Any client that connects to a remote server over Streamable HTTP and sends a header can use it.

| Setting | Value |
| --- | --- |
| Name | `artifacts` |
| URL | `https://tryartifacts.com/mcp` |
| Transport | Streamable HTTP |
| Header | `Authorization: Bearer fk_…` |

Make the key in [Settings › Agents](https://tryartifacts.com/settings#agents) and choose **Other agent** as what it is. Then start a new session in your client and call `list_spaces` to check the connection.

## When the key is wrong

Without a key, or with one that is unknown or revoked, the server answers HTTP 401 with this JSON-RPC error:

```json
{
  "jsonrpc": "2.0",
  "error": {
    "code": -32001,
    "message": "Missing or unknown API key. Create one at https://tryartifacts.com/settings and send it as \"Authorization: Bearer fk_…\"."
  },
  "id": null
}
```

## What the agent gets

The server's instructions describe Artifacts to the agent and tell it to call `guide` with a topic before it first works on a kind of item. Every tool is listed in the [MCP reference](/docs/reference).
