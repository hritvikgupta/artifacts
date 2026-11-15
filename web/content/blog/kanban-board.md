---
title: "What Is a Kanban Board? Columns, WIP Limits and an Example"
seo_title: "What Is a Kanban Board? Columns, WIP Limits, Example"
description: "What a kanban board is, where it comes from, its parts (cards, columns, start and finish points, WIP limits and policies), the four flow measures from the Kanban Guide, how to set one up in six steps, how it differs from a Scrum board, and a worked example of a team's content board."
snippet: "What a kanban board is, its parts and WIP limits, the four flow measures, how to set one up, and a worked example."
category: Explainer
published: 2026-11-15
updated: 2026-11-15
related:
  - /docs/artifacts/kanban
  - /docs/artifacts/database
  - /blog/product-launch-plan
  - /blog/ai-crm-sales-pipeline
sources:
  - title: The Kanban Guide, May 2025 (Kanban Guides)
    url: https://kanbanguides.org/english/
  - title: Toyota Production System (Toyota virtual plant tour)
    url: https://global.toyota/en/company/plant-tours/production-system/index.html
  - title: The 2020 Scrum Guide (Scrum Guides)
    url: https://scrumguides.org/scrum-guide.html
---

A **kanban board** shows a team's work as cards moving across columns, one column for each stage the work goes through. Anyone can see at a glance what is waiting, what is in progress, what is stuck and what is done.

The Kanban Guide defines Kanban as "a strategy for optimizing the flow of value through a process," and puts the board at its center: "The visualization of a DoW is a Kanban board," where the DoW (Definition of Workflow) is the team's own description of how work moves. This article explains the parts of a board, the limits that make it work, the measures that show whether it does, and a worked example. The screenshot was made in [Artifacts](https://tryartifacts.com) with sample data.

> **Key takeaways**
> - A kanban board is cards (pieces of work) in columns (the stages they pass through), from the point where work starts to the point where it is finished.
> - Work-in-progress (WIP) limits cap how many cards a column may hold, so the team finishes work before starting more.
> - The Kanban Guide names four measures of flow: WIP, throughput, work item age and cycle time.
> - Unlike Scrum, Kanban has no fixed-length sprints: new work is pulled in when there is room.

## Where the kanban board comes from

The word comes from Toyota's production system. Toyota's pull system, in which each step takes parts from the step before it only as needed, "is facilitated by Kanban card," and Toyota's assembly plants use kanban cards with their suppliers "to ensure that the required quantity arrives when needed."

Teams outside manufacturing borrowed the idea: one card per piece of work, moved by hand from stage to stage, with a limit on how much can be under way at once.

## The parts of a kanban board

| Part | What it is | Example |
| --- | --- | --- |
| **Cards** | One piece of work each, with what someone needs to know at a glance | "Launch email to the waitlist", owner, due date |
| **Columns** | The stages work passes through, left to right | Writing, Review, Scheduled |
| **Start and finish points** | Where the team commits to a piece of work, and where it counts as done | Work starts when it leaves Ideas; it finishes at Published |
| **WIP limits** | The most cards a column (or the whole board) may hold | 3 in Writing, 2 in Review |
| **Policies** | The written rules for moving a card on | "Moves to Review when the draft is complete" |
| **Swimlanes (optional)** | Rows that split the board by team, client or priority | One row per product |

The Kanban Guide asks for the same things in its Definition of Workflow: the work items, the points where they start and finish, the states in between, how WIP will be controlled, explicit policies for moving items through each state, and a service level expectation: a forecast of how long a piece of work should take, based on past cycle times.

## WIP limits: the rule that makes the board work

The Kanban Guide defines WIP as "the number of work items started but not finished." A board without limits fills up with half-done work: everyone is busy, and little reaches Done.

A WIP limit caps it. When Writing holds three cards and its limit is three, nobody starts a fourth piece; they help finish one, or review one, so a card moves on and makes room. The limit turns "start more" into "finish first."

Set the first limits close to what the team holds today, then lower them while work keeps flowing. If a column sits full and the one after it sits empty, that is the bottleneck to fix.

## The four flow measures

The Kanban Guide names four measures every Kanban system tracks:

| Measure | The Kanban Guide's definition | What it tells you |
| --- | --- | --- |
| **WIP** | "The number of work items started but not finished." | How much is under way at once |
| **Throughput** | "The number of work items finished per unit of time." | How much the team finishes each week |
| **Work item age** | "The elapsed time between when a work item started and the current date." | Which cards are getting stuck now |
| **Cycle time** | "The elapsed time between when a work item started and when a work item finished." | How long work takes, start to finish |

Work item age is the one to check daily: a card much older than the others in its column is the one to talk about at the next stand-up.

## How to set up a kanban board in six steps

1. **Decide what a card is.** One piece of work that one person can finish: an article, a feature, a support request. Split anything bigger.
2. **Map the stages.** Write down the steps work really goes through today, and make each one a column, in order. Three to seven columns is plenty.
3. **Mark where work starts and finishes.** A backlog or ideas column before the start point; a done column at the end.
4. **Write the policies.** For each column, what must be true for a card to move on.
5. **Set WIP limits.** Start near today's numbers and write them where everyone sees them.
6. **Review it weekly.** Look at the oldest cards and at the column that is always full, and change one thing at a time.

## A worked example: a team's launch content board

A three-person marketing team uses this board for everything it writes for a product launch.

![A kanban board titled Launch content board with five columns: Ideas with three cards, Writing with three, Review with two, Scheduled with two and Published with three. Each card shows its title, its owner with an avatar, a due date and a type such as Blog post, Email or Press. The line above the board reads "Launch content from idea to published. Limits: 3 in Writing, 2 in Review; pull new work only when a piece moves on."](/articles/kanban-board.webp)

What makes it work:

- **Ideas sits before the start point.** Nothing in Ideas is promised yet; a card is committed when someone pulls it into Writing.
- **The limits are written on the board.** Writing holds three and Review two, both at their limits, so the next step is to finish a draft or a review, not to start a fourth piece.
- **Each card carries three things.** Owner, due date and type: enough to decide without opening it.
- **Published keeps the finished work.** Cards leave the active columns but stay on the board, which is the record of what the team shipped.

In Artifacts, the cards are records in a database table, and moving a card changes its stage in that table, so the board and the table always agree.

**What to ask the agent:**

> Make a kanban board for our launch content. Columns: Ideas, Writing, Review, Scheduled, Published. Here are the pieces, with owner, due date and type: [the list]. Show owner, due date and type on each card, and put our limits (3 in Writing, 2 in Review) in the board's description.

## Kanban board vs Scrum board

| | Kanban board | Scrum board |
| --- | --- | --- |
| **Rhythm** | Continuous: work is pulled in when there is room under the limits | Sprints, which the Scrum Guide calls "fixed length events of one month or less" |
| **What is on it** | All the work in the workflow, from start to finish | The sprint backlog: the items chosen for this sprint and the plan to deliver them |
| **What limits the work** | WIP limits on columns | What the team commits to for the sprint |
| **When it resets** | It does not; cards flow through | Each sprint: "A new Sprint starts immediately after the conclusion of the previous Sprint." |

The two can be combined: a Scrum team can run its sprint on a board with columns and WIP limits.

## Frequently asked questions

### What columns should a kanban board have?

The stages your work really goes through, in order. A common start is To do, In progress, Review and Done. Add a column only for a stage where work actually waits.

### What is a WIP limit?

The most cards a column, or the whole board, may hold at once. When a column is at its limit, the team finishes work there before starting more.

### What is the difference between Kanban and Scrum?

Scrum works in fixed-length sprints of one month or less; Kanban has no sprints and limits the work in progress instead. The two can be combined.

### Can a kanban board be digital?

Yes. A digital board works the same way as cards on a wall, and lets people who work in different places, and the AI agents they work with, move the same cards.

### How many cards should be in progress?

As few as keeps everyone working. Start at what the team holds today and lower the limits until work flows without waiting.

## Run your board with your agent

The board above reads its cards from a database table, so the table and the board always match, and anyone in the space can move a card or comment on it. If you work with Claude Code or Codex, [Artifacts](https://tryartifacts.com) lets the agent set up boards like it, add cards and move them as the work changes, in a space your team shares.
