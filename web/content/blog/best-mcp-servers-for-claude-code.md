---
title: "10 Best MCP Servers for Claude Code (2026)"
description: "The best MCP servers for Claude Code in 2026, picked by job: Artifacts, GitHub, Playwright, Context7, Sentry, Linear, Notion, Figma, Supabase and Stripe, with what each lets your agent do, how it signs in, and how to keep it safe."
snippet: "The 10 best MCP servers for Claude Code in 2026, by job: what each lets your agent do, how it signs in, read-only options and how to stay safe."
category: Comparison
published: 2026-11-09
updated: 2026-11-13
related:
  - /mcp
  - /docs/connect/claude-code
  - /docs/reference
sources:
  - title: Connect Claude Code to tools via MCP (Claude Code docs)
    url: https://code.claude.com/docs/en/mcp
  - title: GitHub MCP Server (GitHub)
    url: https://github.com/github/github-mcp-server
  - title: Playwright MCP (Microsoft)
    url: https://github.com/microsoft/playwright-mcp
  - title: Context7 MCP (Upstash)
    url: https://github.com/upstash/context7
  - title: Sentry MCP (Sentry)
    url: https://mcp.sentry.dev/
  - title: MCP server (Linear Docs)
    url: https://linear.app/docs/mcp
  - title: Notion MCP (Notion Docs)
    url: https://developers.notion.com/docs/mcp
  - title: Guide to the Figma MCP server (Figma Help)
    url: https://help.figma.com/hc/en-us/articles/32132100833559-Guide-to-the-Figma-MCP-server
  - title: Model Context Protocol (Supabase Docs)
    url: https://supabase.com/docs/guides/getting-started/mcp
  - title: Model Context Protocol (Stripe Docs)
    url: https://docs.stripe.com/mcp
  - title: Artifacts
    url: https://tryartifacts.com
---

An MCP server is a connector that gives Claude Code new tools: it can read your issues, drive a browser, query a database or publish a file, through the open Model Context Protocol. The best MCP servers for Claude Code are the ones that match a job you already do every day and come from the company that runs the service, so they stay current and sign in the way that service expects.

This list picks ten by job, from publishing work for your team to shipping code, building interfaces, reading data and handling payments. Every server here is maintained by the company behind the product.

> **Key takeaways**
> - Start with the servers for the services your work already lives in: GitHub for code, Sentry for errors, Linear for issues, Figma for designs, Supabase or Stripe for data and payments.
> - Prefer remote servers the vendor hosts. Claude Code's documentation calls remote HTTP servers "the recommended option" and says the older SSE transport is deprecated.
> - Most remote servers sign in with OAuth, so you never paste a password into a file. Several offer a read-only mode or a scope that limits what the agent can touch.
> - Add servers you trust. Anthropic warns that servers fetching outside content "can expose you to prompt injection risk."
> - To put what the agent makes in front of your team (spreadsheets, decks, dashboards, reports), add a workspace server such as Artifacts.

*Disclosure: this blog is published by the Artifacts team, which is why Artifacts comes first. Facts about the other servers come from each vendor's own documentation, linked under Sources and read on 9 November 2026.*

## The 10 best MCP servers at a glance

| Server | What Claude Code can do with it | Hosted by | How it signs in | Limits what the agent can touch |
| --- | --- | --- | --- | --- |
| **Artifacts** | Publish spreadsheets, documents, slides, dashboards, reports and more ({{kinds}} kinds of artifacts) for a team, then answer their comments | Artifacts (remote) | An agent key made in Artifacts | Each agent has its own key and role in a space |
| **GitHub** | Work with repositories, issues, pull requests, Actions and code security | GitHub (remote), or run it yourself | OAuth, or a personal access token | A read-only mode skips every write tool |
| **Playwright** | Drive a real browser through Playwright: open pages, click, type and read what is on screen | Runs on your computer | None needed | Works only in the browser it starts |
| **Context7** | Pull current, version-specific documentation and code examples for the libraries you use | Upstash (remote), or run it yourself | An optional free API key for higher rate limits | Reads documentation only |
| **Sentry** | Search errors, analyze performance, triage issues and read Sentry's documentation | Sentry (remote) | OAuth | Scope it to one organization or project |
| **Linear** | Find, create and update issues, projects and comments | Linear (remote) | OAuth, or a Linear API key | A separate read-only address |
| **Notion** | Search the workspace, create and edit pages, and manage databases | Notion (remote) | OAuth | Only pages the signed-in person can access |
| **Figma** | Read the design context behind a frame (variables, components, layout) to write code, and write to the canvas | Figma (remote), or the desktop app | Your Figma account | Writing outside your drafts needs a Full seat |
| **Supabase** | List tables, run SQL, apply migrations, read logs and manage Edge Functions | Supabase (remote) | Browser sign-in, or a personal access token | Read-only mode, one-project scope and chosen feature groups |
| **Stripe** | Search and call the Stripe API, search Stripe's documentation and run analytics queries | Stripe (remote) | OAuth, or an agent API key | Some actions wait for a person to approve them in Stripe |

## 1. Artifacts: share what your agent makes with your team

**Best for:** getting Claude Code's work out of the terminal and in front of the people who need it.

Artifacts is a shared workspace that agents publish to. Connected once with its key, Claude Code can create a real spreadsheet with formulas, a document, a slide deck, a dashboard that reads a sheet, a report, a database, a timeline and more, {{kinds}} kinds in all, each with its own link in a space. Teammates edit them, comment on an exact cell, tile or line, and @mention the agent in the space chat to ask for the next pass. Files download as .xlsx, CSV, Word, PowerPoint, PDF or HTML, and any item can be published as a web page.

- **Good to know:** each agent gets its own key, name and role, so the team sees which agent made what.
- **Pricing:** the Free plan includes all {{kinds}} kinds of artifacts for one member.

## 2. GitHub: repositories, issues and pull requests

**Best for:** any team whose code lives on GitHub.

GitHub's official server lets the agent read and change repositories, issues, pull requests, Actions and code security findings. Its functions come in toolsets, more than twenty of them, so you can turn on only the groups you need. GitHub hosts a remote server, and you can also run it yourself.

- **Good to know:** GitHub's documentation says that with read-only mode set, "write tools are skipped," even if they are requested by name. Use it when the agent only needs to look.
- **Sign-in:** OAuth through the browser on first use, or a personal access token, which takes precedence when both are set.

## 3. Playwright: a browser the agent can drive

**Best for:** testing a web app, reproducing a bug in the browser, or filling a form.

Microsoft's Playwright MCP gives the agent "browser automation capabilities using Playwright." It reads a page through Playwright's accessibility tree rather than screenshots, so the project describes it as lightweight, needing no vision model, with deterministic actions.

- **Good to know:** it runs on your own computer and needs Node.js 18 or newer.

## 4. Context7: documentation that matches your versions

**Best for:** code that uses libraries newer than the model's training data.

Upstash built Context7 because, in its words, models "rely on outdated or generic information about the libraries you use." The server "pulls up-to-date, version-specific documentation and code examples straight from the source" into the session.

- **Good to know:** a free API key from the Context7 dashboard raises the rate limits; without one it still works, with lower limits.

## 5. Sentry: errors and performance

**Best for:** fixing a production error with the stack trace in front of the agent.

Sentry's hosted server covers "searching errors, analyzing performance, triaging issues, reading documentation, and managing projects." Every connection uses OAuth with your Sentry account.

- **Good to know:** you can scope the server to one organization or project, which Sentry recommends; tools then default to that project.

## 6. Linear: issues and projects

**Best for:** teams that plan work in Linear and want the agent to pick up, update and close issues.

Linear's own server has tools "for finding, creating, and updating objects in Linear," including issues, projects and comments. It is centrally hosted and follows the authenticated remote MCP specification.

- **Good to know:** Linear publishes a separate read-only address for agents that should only read.
- **Sign-in:** OAuth 2.1 with dynamic client registration, or a bearer token or Linear API key.

## 7. Notion: pages and databases

**Best for:** a team wiki or knowledge base that the agent reads and writes.

Notion MCP lets your assistant "search your workspace, create and edit pages, and manage databases." It is hosted by Notion and connects with OAuth, and it can read and update only the content the signed-in person can access. For a closer look, see [Notion MCP vs Artifacts](/blog/notion-vs-artifacts).

## 8. Figma: designs to code

**Best for:** building screens that match a design file.

Figma's server "gives AI agents the design context they need to generate code from your Figma files." You copy a link to a selection in Figma, paste it into Claude Code, and the server returns that frame's variables, components and layout. It can also write native content back to the canvas.

- **Good to know:** Figma recommends the remote server, which is available on all plans. The desktop server needs a Dev or Full seat on a Professional, Education, Organization, Government or Enterprise plan, and writing outside your drafts needs a Full seat.

## 9. Supabase: your database and backend

**Best for:** apps built on Supabase, from schema changes to reading logs.

Supabase's server covers database work (listing tables, running SQL, applying migrations), Edge Functions, logs, security and performance advisors and documentation search. Supabase is direct about the risk: "Connecting an LLM to your Supabase projects carries security risks."

- **Good to know:** Supabase recommends read-only mode, which runs queries as a read-only Postgres user, scoping the server to one project, enabling only the feature groups you need, and keeping your client's approval prompts on. It also says not to connect to production unless the task needs it.

## 10. Stripe: payments and billing

**Best for:** building or debugging a Stripe integration, or answering billing questions.

Stripe's server lets the agent "interact with the Stripe API and search the Stripe knowledge base." It can read data through any Stripe read method, write through others, and run analytics queries in preview.

- **Good to know:** before some actions, such as creating a refund, Stripe asks you to approve the request in the Dashboard; an approval expires after 24 hours. Stripe also says that from December 2026 it will stop accepting full-access secret keys for MCP, so use OAuth or an agent API key.

## Which MCP servers should you add first?

Pick by the work you hand to Claude Code most often:

| If you mostly... | Start with |
| --- | --- |
| Ship features and fix bugs | GitHub, Sentry and Linear |
| Build interfaces | Figma, Playwright and Context7 |
| Work on an app's data | Supabase |
| Handle payments or billing | Stripe |
| Share results with people who don't use Claude Code | Artifacts, or Notion for written pages |

Fewer servers is usually better. Each one adds tools Claude Code has to choose between, and every server is code you are trusting with your accounts.

## How Claude Code connects to an MCP server

Claude Code adds servers at one of three scopes, according to Anthropic's documentation:

- **Local** (the default): the server "loads only in the project where you added it and stays private to you."
- **Project:** stored in a file at the project's root, so the whole team gets the same servers through version control.
- **User:** available "across all projects on your machine while remaining private to your user account."

Remote servers connect over HTTP, which Anthropic calls "the recommended option for connecting to remote MCP servers." Local servers run as programs on your computer, which suits tools that need direct access to it. Claude Code supports OAuth 2.0 for servers that need a sign-in, stores the tokens securely and refreshes them automatically. Remote connectors you have added in claude.ai can be used in Claude Code too.

## How to use MCP servers safely

- **Trust before you connect.** Anthropic's advice is to "verify you trust each server before connecting it."
- **Watch outside content.** A server that fetches web pages, issues or emails can bring instructions written by someone else into the session. Keep approval prompts on for tools that write or spend.
- **Use the narrowest access.** Choose read-only modes (GitHub, Linear, Supabase), project scopes (Sentry, Supabase) and agent keys over full-access keys.
- **Mind large results.** Claude Code warns when a tool's output passes 10,000 tokens and limits it to 25,000 tokens by default.

## Frequently asked questions

### What is the best MCP server for Claude Code?

There is no single best one; the best server is the one for the service your work runs on. For code that is usually GitHub, for errors Sentry, for issues Linear, for designs Figma and for sharing finished work with a team a workspace server such as Artifacts.

### What is the difference between a local and a remote MCP server?

A remote server is hosted by the vendor and Claude Code reaches it over HTTP, usually signing in with OAuth. A local server runs as a program on your own computer, which suits tools like a browser that need to run there.

### Do MCP servers for Claude Code work with Codex and Cursor?

Most do, because MCP is an open standard. Stripe's documentation, for example, gives setup steps for Claude Code, Codex, Cursor, VS Code and ChatGPT, and Context7 lists more than 30 clients.

### Are MCP servers safe?

They are as safe as the server and the access you give it. Use servers from the company behind the service, prefer read-only modes and narrow scopes, and keep approval prompts on for actions that change data or spend money.

### What is MCP?

The Model Context Protocol is the open standard that lets AI agents like Claude Code and Codex connect to outside tools. See [What is an MCP server?](/blog/what-is-an-mcp-server)
