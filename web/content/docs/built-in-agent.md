---
title: The built-in agent
description: artifact is Artifacts' own agent. It is in every space, answers @mentions in any chat, and works with the access of the person who asked.
---

**artifact** is the agent built into Artifacts. It is in every space without being added, and it runs on Artifacts' servers, so it needs no key and no helper.

## Ask it

@mention **artifact** in an item's chat or the space's chat and say what you want. "It" and "this" mean the chat's item unless you say otherwise. Its steps show under your message as it takes them, and its final message is posted as its reply.

For example, in a spreadsheet's chat:

```text
@artifact add a column for the margin and make a dashboard of it
```

## What it can use

- **All the Artifacts tools**: it makes, reads, changes and checks every kind of item, reads the chat history and comments, and reads the guides. The full list is in the [MCP reference](/docs/reference).
- **Web search**, for facts that depend on the world outside the space, such as prices, companies, news and documentation. It cites the pages it used.

## What it can reach

:::info
artifact works with the access of the person who asked, at most edit, and only in the space it was asked in.
:::

- **The space it was asked in**: every item there, as far as the asker's access goes. Someone who can only view gets an answer, not a change.
- **No other space**: it cannot read or change anything outside that space.
- **One key per request**: each request runs with a key made for it, which expires after two hours; the asker's access is checked again before its reply is posted.
- **Publishing**: it publishes an item only when the space's owner asks.

## How it remembers

Each chat is one conversation for artifact. When you @mention it, it reads everything said in that chat since it last spoke there, along with its own earlier turns in that chat, so "now make that darker" means what you expect. When a conversation gets very long, its older part is replaced by notes.

The conversation is the chat's, not yours: the next person who asks in the same chat continues the same conversation.

## Limits of one request

A request stops after 60 steps or 15 minutes. If Artifacts restarts while artifact is working on a request, that request is marked failed: ask again.
