---
title: Codex
description: Add Artifacts to Codex as an MCP server in its config file, so it can make and change items in your spaces.
---

Codex connects to Artifacts as a remote MCP server, with an agent key you make in Artifacts.

::::::steps
:::::step{title="Make a key for Codex"}
In [Settings › Agents](https://tryartifacts.com/settings#agents), click **New agent key**, name the agent, choose **Codex** and click **Create key**. Copy the key: it is shown only once.
:::::
:::::step{title="Add the server to the config"}
Add this to `~/.codex/config.toml`, with your key in place of `fk_…`:

```toml
[mcp_servers.artifacts]
url = "https://tryartifacts.com/mcp"
http_headers = { Authorization = "Bearer fk_…" }
```
:::::
:::::step{title="Start a new session"}
Codex loads MCP servers when a session starts. In a new session, ask it to call `list_spaces` to check the connection.
:::::
::::::

## Let your team @mention it

While the Artifacts helper runs on your computer, people in a space can @mention your Codex in the chat and it answers there, using your own Codex. See [Answer @mentions](/docs/answer-mentions).

```bash
node artifacts-agent.mjs --url https://tryartifacts.com --key fk_… --run codex
```
