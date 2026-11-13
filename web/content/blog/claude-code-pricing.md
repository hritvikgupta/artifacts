---
title: "Claude Code Pricing (2026): Plans, Usage Limits and API Costs"
seo_title: "Claude Code Pricing (2026): Plans, Limits, API Costs"
description: "How much Claude Code costs in November 2026: what the Pro, Max, Ultra, Team and Enterprise plans include, how the 5-hour and weekly limits work, what pay-as-you-go API use costs per model, what companies spend per developer, and how to lower your usage."
snippet: "Claude Code pricing in 2026: Pro, Max, Ultra, Team and Enterprise plans, usage limits, API prices per model, typical spend per developer, and ways to use less."
category: Explainer
published: 2026-11-10
updated: 2026-11-10
related:
  - /docs/connect/claude-code
  - /blog/claude-code-agent-teams
sources:
  - title: Plans and pricing (Claude)
    url: https://claude.com/pricing
  - title: Pricing (Claude Platform docs)
    url: https://platform.claude.com/docs/en/about-claude/pricing
  - title: Manage costs effectively (Claude Code docs)
    url: https://code.claude.com/docs/en/costs
  - title: Claude Code overview (Claude Code docs)
    url: https://code.claude.com/docs/en/overview
  - title: Usage credits for paid Claude plans (Claude Help Center)
    url: https://support.claude.com/en/articles/12429409-extra-usage-for-paid-claude-plans
---

Claude Code is not sold on its own. You get it with a paid Claude plan, from Pro at $20 a month up to Ultra at $200, or you pay for what you use through the Claude API. Which is cheaper depends on how many hours a week you code with it and which models you use.

This guide sets out what each plan includes, how the usage limits work, what the API charges per model, and what companies actually spend per developer. Prices are in US dollars and come from Anthropic's pricing page and documentation, read on 10 November 2026. Anthropic changes plans often, so check its pricing page before you buy.

> **Key takeaways**
> - Claude Code comes with the Pro, Max, Ultra, Team and Enterprise plans. The Free plan does not include it.
> - Pro costs $20 a month ($17 a month billed yearly). Max costs $100 for five times Pro's usage; Ultra costs $200 for ten times Pro's weekly usage, with no 5-hour limit for verified accounts.
> - Plans limit usage every 5 hours and every week. Usage credits let you keep working past a limit, billed separately.
> - On the API you pay per token. Sonnet 5.5 costs $2 per million input tokens and $10 per million output tokens.
> - Anthropic reports an average of about $13 per developer per active day across enterprise deployments, and $150 to $250 per developer per month.

## Claude Code pricing at a glance

| Plan | Price | Claude Code | Usage |
| --- | --- | --- | --- |
| **Free** | $0 | Not included | Limited usage of Claude chat |
| **Pro** | $20 a month, or $17 a month billed yearly ($200 up front) | Included | More usage than Free, every 5 hours and every week |
| **Max** | $100 a month | Included | 5x Pro usage, every 5 hours and every week; $100 a month in API credits |
| **Ultra** | $200 a month | Included | 10x Pro usage every week, no 5-hour limit for verified accounts; $200 a month in API credits |
| **Team, Standard seat** | $25 a seat a month, or $20 billed yearly | Included | More usage than Pro |
| **Team, Premium seat** | $125 a seat a month, or $100 billed yearly | Included | 5x the usage of a Standard seat |
| **Enterprise** | $20 a seat a month billed yearly, 20-seat minimum, plus usage at API rates | Included | Usage billed at API rates, with spend limits set by admins |
| **API (Claude Console)** | Pay per token | Included | No plan limit; billed per million tokens by model |

Team plans run from 2 to 150 seats and let you mix Standard and Premium seats. Team also includes up to $500 a month in pooled API credits.

## What each plan is good for

**Pro ($20 a month)** suits someone who uses Claude Code for part of the day: a few focused sessions, bug fixes and small features. It is also the cheapest way to try Claude Code on real work. Fable, Anthropic's top model, is available on Pro only through usage credits.

**Max ($100 a month)** suits someone who works in Claude Code most of the day, or runs several sessions at once. It gives five times Pro's usage, includes Fable for up to half of the weekly limit, and adds priority access at busy times.

**Ultra ($200 a month)** suits the longest-running work, such as agents that run for hours. It drops the 5-hour limit for verified accounts and gives ten times Pro's weekly usage.

**Team** suits companies that want central billing, single sign-on and admin controls. Standard seats cover lighter users; Premium seats give heavy coders five times as much. The Claude Code documentation advises budgeting more for a coding seat than a chat seat, because "one debugging session can consume more than a day of chat."

**Enterprise** charges a seat price plus usage at API rates, so cost follows actual use, with spend limits at the organization, group and member level.

**The API** suits automation, such as Claude Code running in a build pipeline, and teams that want to pay only for what they use. It is also how companies run Claude Code through Amazon Bedrock, Google Cloud or Microsoft Foundry, where the cloud provider bills per token.

## How the usage limits work

Paid plans measure usage in two windows: a rolling 5-hour window and a weekly window. On Team and Enterprise plans, Anthropic's documentation says a member's allowance is shared across Claude chat, Claude Code and Cowork. How fast you reach a limit depends on the model you choose, how long your conversations run and how large your files are.

When you reach a limit, you have three options:

- **Wait for the reset.** Claude Code shows when the window resets, and can continue an interrupted task automatically once it does.
- **Use usage credits.** Turn them on in your Claude settings to keep working past the limit, with a monthly spend limit you choose. On Team and Enterprise plans, admins turn them on and set the limits.
- **Switch model.** When the message names one model family, such as Opus, moving to a different family keeps you working. A session or weekly limit applies to every model, so switching does not help there.

## Claude Code API pricing per model

On the API, and on Enterprise usage, you pay for each million tokens Claude reads (input) and writes (output). Reading from the prompt cache is much cheaper, and Claude Code uses the cache automatically for repeated content such as the conversation so far.

| Model | Input, per million tokens | Output, per million tokens | Cache reads, per million tokens |
| --- | --- | --- | --- |
| **Claude Fable 5.2** | $8 | $40 | $0.20 |
| **Claude Fable 5.1** | $10 | $50 | $0.25 |
| **Claude Opus 5.5** | $4 | $20 | $0.20 |
| **Claude Sonnet 5.5** | $2 | $10 | $0.10 |
| **Claude Haiku 5.5**, prompts up to 100,000 tokens | $0.10 | $0.50 | $0.01 |
| **Claude Haiku 5.5**, prompts over 100,000 tokens | $0.50 | $2.50 | $0.05 |

Writing to the cache costs a little more than plain input: for Sonnet 5.5, $2.50 per million tokens for the 5-minute cache and $4 for the 1-hour cache. Anthropic also notes that its newer models use a tokenizer that produces about 30% more tokens for the same text than older models did, which matters when you compare older cost estimates.

## How much Claude Code costs per developer

Anthropic publishes figures from enterprise deployments: "the average cost is around $13 per developer per active day and $150-250 per developer per month, with costs remaining below $30 per active day for 90% of users."

Those numbers explain the choice between a plan and the API:

- **Light use** fits comfortably inside Pro at $20 a month.
- **A full-time developer** at the average enterprise spend of $150 to $250 a month on the API costs about the same as a Max or Ultra plan, so the plan wins if you stay within its limits.
- **Automation and pipelines** fit the API, since they run without anyone at a keyboard and should be measured per token.

Anthropic's advice is to start a small pilot group, track its usage, and set budgets from that baseline before a wider rollout.

## Is Claude Code free?

No. The Free plan does not include Claude Code, and the desktop app's Code tab needs a paid subscription. The cheapest way in is Pro at $20 a month, or the API, where a short session can cost cents.

## How to lower your Claude Code costs

Anthropic's documentation lists the habits that matter most. All of them work on any plan:

- **Start fresh between unrelated tasks.** Claude Code sends the whole conversation with each request, so a session left open all day makes even a one-line question expensive.
- **Match the model to the job.** The documentation says Sonnet handles most coding tasks well and costs less than Opus; keep Opus for hard design decisions and long reasoning.
- **Keep the standing instructions short.** The project instructions file is read at the start of every session. Anthropic suggests keeping it under 200 lines and moving long, task-specific procedures into skills, which load only when used. See [what Claude skills are](/blog/claude-skills).
- **Turn off tools you are not using.** Unused MCP servers and plugins add to every request.
- **Be specific.** "Add input validation to the login function" costs far less than "improve this codebase," which sends Claude reading everything.
- **Plan before big changes.** Plan mode has Claude propose an approach for your approval first, which avoids paying twice for work in the wrong direction.
- **Watch the usage screen.** On subscription plans it shows what counts against your limits, attributed to skills, subagents, plugins and MCP servers, with suggested fixes.
- **Be careful with agent teams.** Running several Claude Code agents at once multiplies usage; Anthropic estimates agent teams use about seven times the tokens of a standard session when teammates run in plan mode.

## How Claude Code pricing compares

Cursor now prices differently from Claude Code. New Cursor customers buy one of the X Subscription plans, which bundle Grok, Cursor and X and run from $8 to $200 a month. Claude models in Cursor are not part of those plans' included usage: from Premium up, they are paid at API list price from prepaid credit. For the details, see [Claude Code vs Cursor](/blog/claude-code-vs-cursor), and for OpenAI's agent, [Claude Code vs Codex](/blog/claude-code-vs-codex).

## Frequently asked questions

### Is Claude Code included in Claude Pro?

Yes. Pro includes Claude Code in the terminal, the editor extensions, the desktop app and the web, within Pro's usage limits.

### What is the difference between Claude Max and Ultra for Claude Code?

Max costs $100 a month and gives five times Pro's usage, limited every 5 hours and every week. Ultra costs $200 a month, gives ten times Pro's weekly usage, and has no 5-hour limit for verified accounts. Ultra also comes with $200 a month in API credits instead of $100.

### Is Claude Code cheaper on the API or on a plan?

For a person who uses it most days, a plan is usually cheaper, since Anthropic's average enterprise spend of $150 to $250 a month per developer is close to the Max and Ultra prices. For occasional use or automation, the API can cost less because you pay only for tokens used.

### Do Team plans include Claude Code?

Yes, on both Standard and Premium seats. Premium seats give five times the usage of Standard seats, which suits developers who use Claude Code all day.

### What happens when I hit my Claude Code limit?

Claude Code tells you when the limit resets. You can wait, continue with usage credits if they are turned on, or, if the message names one model family, switch to another model.

## Where the code's work lands

![A small program open in Artifacts, with the file list on the left and a comment thread on one line where Claude answers a teammate's question.](/landing/code.webp)

Whatever plan you choose, Claude Code's output often needs a team: a spreadsheet of results, a report, a deck for the review. [Artifacts](https://tryartifacts.com) is a free shared space that Claude Code reaches over MCP, where its spreadsheets, documents, slides and code open as real files that people comment on and change together. See [how to share Claude Code output with your team](/blog/share-claude-code-output).
