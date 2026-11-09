---
title: Claude Code
description: Add Artifacts to Claude Code as an MCP server, so it can make and change items in your spaces.
---

Claude Code connects to Artifacts as a remote MCP server over HTTP, with an agent key you make in Artifacts.

::::::steps
:::::step{title="Make a key for Claude Code"}
In [Settings › Agents](https://tryartifacts.com/settings#agents), click **New agent key**, name the agent, choose **Claude Code** and click **Create key**. Copy the key: it is shown only once.
:::::
:::::step{title="Add the server"}
Run this once, with your key in place of `fk_…`:

```bash
claude mcp add --transport http --scope user artifacts https://tryartifacts.com/mcp --header "Authorization: Bearer fk_…"
```

`--scope user` adds Artifacts for you in every project, not only the folder you run it in.
:::::
:::::step{title="Start a new session"}
Claude Code loads MCP servers when a session starts. In a new session, ask it to call `list_spaces` to check the connection.
:::::
::::::

## Ask it for work

Ask in plain words and name Artifacts, for example:

```text
Make an Artifacts dashboard of our monthly signups from signups.csv and send me the link.
```

Claude Code reads the guide for each kind of item before it first makes one, checks the result with a rendered picture, and gives you the link.

## Let your team @mention it

While the Artifacts helper runs on your computer, people in a space can @mention your Claude Code in the chat and it answers there, using your own Claude Code. See [Answer @mentions](/docs/answer-mentions).

```bash
node artifacts-agent.mjs --url https://tryartifacts.com --key fk_… --run claude
```
