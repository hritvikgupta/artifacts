---
title: "What Are Claude Skills? How to Use, Create and Share Them"
description: "Claude Skills explained: what a skill is, how Claude decides to load one, where skills work (Claude apps, Claude Code, the API), how to create, upload and share your own, how skills differ from MCP, Projects and subagents, and which other AI tools read the same format."
snippet: "Claude Skills explained: what a skill is, how Claude loads it, how to create, upload and share one, and how skills differ from MCP, Projects and subagents."
category: Explainer
published: 2026-11-10
updated: 2026-11-10
related:
  - /docs/artifact-types
  - /docs/connect/claude-code
sources:
  - title: What are skills? (Claude Help Center)
    url: https://support.claude.com/en/articles/12512176-what-are-skills
  - title: Use skills in Claude (Claude Help Center)
    url: https://support.claude.com/en/articles/12512180-using-skills-in-claude
  - title: Agent Skills overview (Claude Platform docs)
    url: https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview
  - title: Extend Claude with skills (Claude Code docs)
    url: https://code.claude.com/docs/en/skills
  - title: "Skills explained: How Skills compares to prompts, Projects, MCP, and subagents (Claude blog)"
    url: https://claude.com/blog/skills-explained
  - title: Agent Skills overview (agentskills.io)
    url: https://agentskills.io
  - title: Build skills (ChatGPT and Codex docs)
    url: https://learn.chatgpt.com/docs/build-skills
  - title: Agent Skills (Cursor docs)
    url: https://cursor.com/docs/context/skills
  - title: About agent skills (GitHub Copilot docs)
    url: https://docs.github.com/en/copilot/concepts/agents/about-agent-skills
---

A Claude skill is a folder of instructions, and optionally scripts and reference files, that teaches Claude how to do one kind of task your way. Anthropic's help center puts it in one line: "Skills are folders of instructions, scripts, and resources that Claude loads dynamically."

Skills solve a familiar problem. You explain your brand rules, your report format or your review checklist in one chat, and the next chat starts from zero. A skill writes that explanation down once, and Claude reads it whenever a task calls for it. This guide covers what a skill is made of, how Claude decides to use one, how to make and share your own, and how skills differ from Projects, MCP and subagents. Product facts come from Anthropic's own pages, listed under Sources and read on 10 November 2026.

> **Key takeaways**
> - A skill is a folder with one required file, SKILL.md, that holds a name, a description and instructions. Scripts, templates and reference files are optional.
> - Claude reads only each skill's name and description until a task matches it, so installing many skills costs almost nothing.
> - Skills work in the Claude apps, Claude Code and the API, but a skill added in one place is not copied to the others.
> - Skills give Claude a method; MCP gives Claude access to other systems. Most real workflows use both.
> - The format is an open standard. ChatGPT, Codex, Cursor and GitHub Copilot read the same kind of folder.

## What a Claude skill is made of

At its core, a skill is a folder that contains a file named SKILL.md. That file starts with two required fields:

- **Name:** a short label in lowercase letters, numbers and hyphens, up to 64 characters. It cannot contain the words "anthropic" or "claude."
- **Description:** what the skill does and when to use it, up to 1,024 characters in Anthropic's developer documentation. Claude matches your request against this text, so it decides whether the skill is ever used.

Below those fields come the instructions: the steps, rules and examples Claude should follow. The folder can also hold extra material:

- **More instructions** in separate files, read only when the main file points to them.
- **Scripts** that Claude runs for steps that must come out the same every time, such as checking a form or converting a file.
- **Resources** such as templates, a database schema, a style guide or worked examples.

## How Claude decides to use a skill

Anthropic calls the loading model progressive disclosure: Claude reads a skill in stages, and only as far as the task needs.

| Stage | When it loads | What it costs | What it contains |
| --- | --- | --- | --- |
| **1. Metadata** | Always, at the start | About 100 tokens per skill | The name and description |
| **2. Instructions** | When a request matches the description | Under 5,000 tokens | The body of SKILL.md |
| **3. Resources and scripts** | Only when the instructions call for them | Nothing until used | Extra files are read; scripts run and only their output is read |

Two practical consequences follow. First, you can keep dozens of skills installed without crowding Claude's context, because each one costs a line until it is needed. Second, a vague description is the most common reason a skill is never used. "Formats reports" will rarely trigger; "Formats monthly finance reports: use when the user asks for a month-end summary, a variance table or a board update" will.

## Where Claude skills work

Skills run in three places, and each has its own way to add them.

| Where | Built-in skills | Your own skills | Who can use them |
| --- | --- | --- | --- |
| **Claude apps** (web and desktop) | Yes: PowerPoint, Excel, Word and PDF | Upload a ZIP file in Customize, then Skills | You; on Team and Enterprise, shared colleagues, groups or the whole organization |
| **Claude Code** | No document skills; the Claude API skill is bundled | Save the skill folder for yourself, for a project, in a plugin or through managed settings | You, everyone working in that project, or everyone the plugin or settings reach |
| **Claude API** | Yes: PowerPoint, Excel, Word and PDF | Upload through the Skills API | Everyone in the workspace |

Anthropic's documentation is explicit that custom skills do not sync between these places. A skill uploaded to the Claude app has to be uploaded to the API separately, and Claude Code skills are files on your computer, separate from both.

The runtime differs too. In Claude Code, a skill has the same network access as any other program on your computer. On the API, skills run in a sandbox with no network access and no way to install new packages. In the Claude apps, network access depends on your settings and your admin's.

## How to use skills in Claude

Skills are available on the Free, Pro, Max, Ultra, Team and Enterprise plans, and they need code execution turned on.

1. **Turn on code execution.** In Settings, then Capabilities, make sure "Code execution and file creation" is on.
2. **Open your skills.** Click Customize and choose Skills.
3. **Switch skills on or off.** Toggle the ones you want Claude to consider.
4. **Ask normally.** Claude picks a skill when your request matches its description. If it does not, check that the skill is on and name the task more plainly.

On Team and Enterprise plans, an owner controls skills for the organization, and can provision skills that appear in every member's list automatically.

## How to create and upload a custom skill

1. **Pick one repeatable task.** "Write our weekly status update" makes a good skill. "Help with marketing" does not, because no single procedure fits it.
2. **Write the description first.** Say what the skill produces and the words a person would use when they need it.
3. **Write the instructions as steps.** Include your rules, the format of the output, and one or two short examples of a good result.
4. **Add files only where they earn their place.** A template, a glossary or a checker script belongs in the folder. Long background reading usually does not.
5. **Package the folder as a ZIP file.** The folder itself should be inside the ZIP, with SKILL.md in it.
6. **Upload it.** In Customize, then Skills, click the plus button, choose "Create skill," then "Upload a skill," and pick the ZIP file. The skill appears in your list, where you can switch it on or off.
7. **Test it with real requests.** Try three phrasings a colleague would use. If Claude misses one, add those words to the description.

## How to use skills in Claude Code

Claude Code follows the same format and adds a few controls of its own. You can run a skill directly by typing a slash and its name, or let Claude load it when your request matches. A skill can also be limited so that only you can start it, which suits steps with side effects such as a deployment, or so that only Claude can load it, which suits background knowledge.

Where you save a skill decides who gets it: in your home folder for every project on your machine, in a repository so everyone who works there gets it, or in a plugin or managed settings to reach a whole team. The Claude Code documentation also suggests moving long, task-specific sections out of the CLAUDE.md file and into skills, since a skill's body loads only when it is used. See [what an MCP server is](/blog/what-is-an-mcp-server) for the other half of extending Claude Code.

## How to share a Claude skill

On Team and Enterprise plans, sharing happens from your skills list:

- **With people:** open the three-dot menu next to a skill you made and choose Share. You can share with specific colleagues, and on Enterprise with groups. Shared skills are view-only for the people you share with.
- **With the whole organization:** choose "Publish to org" to submit the skill to your organization's library. Depending on your organization's settings, this may need review.
- **Through a repository:** for Claude Code, committing a skill to the project shares it with everyone who works in that repository.

## Skills vs prompts, Projects, MCP and subagents

Anthropic's own comparison, published on 5 March 2026, sets the five side by side:

| | Skills | Prompts | Projects | Subagents | MCP |
| --- | --- | --- | --- | --- | --- |
| **What it provides** | Procedural knowledge | Moment-to-moment instructions | Background knowledge | Task delegation | Tool connectivity |
| **Persistence** | Across conversations | Single conversation | Within project | Across sessions | Continuous connection |
| **When it loads** | Dynamically, as needed | Each turn | Always in project | When invoked | Always available |
| **Can include code** | Yes | No | No | Yes | Yes |
| **Best for** | Specialized expertise | Quick requests | Centralized context | Specialized tasks | Data access |

In plain terms:

- **A Project** holds the documents and context for one body of work, loaded every time you chat in it.
- **MCP** connects Claude to other systems, such as a ticket tracker, a database or a shared workspace, so it can read and act there.
- **A subagent** is a separate helper with its own context that takes a task and reports back.
- **A skill** is the method: how to do a kind of task well, whichever project, tool or agent is involved.

They combine. An MCP connection lets Claude read your sales data; a skill tells it how your team lays out a quarterly review from that data. For a longer side-by-side of the Claude features, see [Claude Projects vs Artifacts vs Skills](/blog/claude-projects-vs-artifacts-vs-skills).

## Skills in other AI tools

Anthropic released the skill format as an open standard, published at agentskills.io, and several other agents read it:

- **ChatGPT and Codex:** OpenAI's documentation says "Skills build on the open agent skills standard," and describes a skill as "a directory with a SKILL.md file plus optional scripts and references."
- **Cursor:** Cursor's documentation calls Agent Skills "an open standard for extending AI agents with specialized capabilities," and loads them from project and personal skill folders.
- **GitHub Copilot:** GitHub's documentation says "The Agent Skills specification is an open standard," and Copilot reads project skills from several folders, including the one Claude Code uses.

That means a well-written skill is portable. A team that uses Claude Code and Codex side by side can keep one set of skills in the repository.

## Security: treat a skill like software

A skill can tell Claude to run code and call tools, so Anthropic advises using skills only from trusted sources: ones you wrote or got from Anthropic. Its documentation warns that a malicious skill could lead to data leaks or unauthorized system access, and that skills which fetch content from outside URLs carry extra risk, because the fetched content can change.

Before installing a skill someone else wrote, read every file in it, including the scripts. Enterprise organizations can also turn on skill scanning, which checks uploaded skills and plugins for malicious content.

## Ideas for your first skills

- **A brand skill** with your colors, fonts, tone and a good and bad example, for decks and documents.
- **A report skill** for a recurring report: the sections, the numbers it must include, and where they come from.
- **A review checklist** for contracts, pull requests or campaign copy.
- **An extraction skill** that turns invoices or forms into one standard table, with a script that checks the totals.

## Frequently asked questions

### Are Claude skills free?

Anthropic's help center lists skills on every plan, including Free, with code execution turned on. Its developer documentation lists uploading your own skills in the Claude apps on the Pro, Max, Ultra, Team and Enterprise plans.

### What is the difference between Claude skills and MCP?

MCP connects Claude to tools and data in other systems. A skill teaches Claude a procedure. A skill can tell Claude how to use an MCP connection well, so the two work together rather than replacing each other.

### Can I use Claude skills in ChatGPT, Codex or Cursor?

Yes, as long as the skill does not depend on something only Claude offers. ChatGPT, Codex, Cursor and GitHub Copilot all read skills in the same open format.

### Do skills use up my usage?

A little. Each installed skill adds its name and description, about 100 tokens, to every conversation. Its instructions are read only when a task uses it, and then count like any other text Claude reads.

### Where can I find ready-made skills?

Anthropic publishes open-source skills in its skills repository on GitHub, and the Skills section under Customize lists the skills available to you. Read any skill from another source before you install it.

### Why is Claude not using my skill?

Check that the skill is switched on and that code execution is on. Then rewrite the description so it names the task in the words people actually use, and test again.

## Where the work goes next

![A launch brief open in Artifacts as a Word-style document, with two comment threads beside it where Claude answers a teammate's questions.](/landing/doc.webp)

A skill makes an agent's work consistent; the team still needs somewhere to read, check and change it. [Artifacts](https://tryartifacts.com) gives Claude Code, Codex and any agent that connects over MCP a shared space for real documents, spreadsheets, slides and dashboards, where people comment on the exact line or cell and ask the agent for the next change.
