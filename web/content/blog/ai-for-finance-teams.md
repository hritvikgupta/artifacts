---
title: "AI for Finance Teams: Build a Budget and Runway Dashboard"
description: "How a finance team can use an AI agent to build a budget spreadsheet and a cash runway dashboard that reads it, with the runway formula, what to ask the agent, and what to check before the numbers reach the board."
snippet: "Use an AI agent to build a budget spreadsheet and a cash runway dashboard: the runway formula, what to ask, and what to check first."
category: Use case
published: 2026-11-05
updated: 2026-11-05
related:
  - /docs/artifacts/dashboard
  - /docs/artifacts/spreadsheet
  - /industries/finance
  - /roles/financial-analyst
---

Most finance teams already know what they want from AI: less time rebuilding the same budget, and fewer versions of it in email. The useful version of "AI for finance" is not a chatbot that describes your numbers. It is an agent that builds the spreadsheet, keeps a dashboard tied to it, and answers questions about a figure where the figure sits.

This article walks through one worked example: a yearly budget and a cash runway dashboard. The screenshots were made in [Artifacts](https://tryartifacts.com) with sample data for a made-up company.

> **Key takeaways**
> - Keep one source of truth. The budget lives in a spreadsheet, and the dashboard reads from it instead of holding its own copy.
> - Runway is cash on hand divided by monthly net burn. Always state which month's burn you used.
> - Ask the agent for formulas, not typed-in results, so a person can trace every number.
> - Check totals, signs and dates yourself before anything reaches the board.

## What you are building

Two things that stay connected:

- **A budget spreadsheet.** Spending by department and quarter, last year's forecast beside it, the change, each department's share, and a headcount table.
- **A cash and runway dashboard.** Cash on hand, net burn, runway and revenue at the top, with charts and the budget table below.

The connection is the point. When someone changes a budget line, the dashboard should change with it. If the dashboard is a separate file, the two will disagree within a week.

## Step 1: Build the budget in a real spreadsheet

Give the agent your raw figures: last year's actuals, department plans and headcount. Ask for one tab per subject and live formulas throughout, so the totals, the change and the share all recalculate.

![A budget spreadsheet by department and quarter, with last year's forecast, the change and each department's share, a headcount table and two charts. A teammate asks in a comment whether the board can see it as a chart, and the agent answers.](/landing/uc-finance-budget.webp)

In this example the FY2027 budget totals $4,131,000: $962,000 in Q1, rising to $1,105,000 in Q4. A teammate asked on that exact cell whether the board could see it as a chart. The agent replied in the same thread and added a stacked chart by quarter beside the table.

**What to ask the agent:**

> Build a FY2027 budget from these department plans, by quarter. Add last year's forecast, the change in percent and each department's share of the total. Use formulas for every total. Add a headcount table with budget per head and two charts.

## Step 2: Add the runway dashboard

Runway answers one question: how many months can the company keep going at the current rate?

**Runway = cash on hand ÷ monthly net burn**

Net burn is what you spend in a month minus what you take in. In the example, cash on hand at the end of October is $4,617,000 and October's net burn is $136,000:

$4,617,000 ÷ $136,000 = **33.9 months**

![A cash and runway dashboard showing cash on hand of $4,617,000, net burn of $136,000, runway of 33.9 months and revenue of $169,000, with a chart of revenue against spend, the budget by department, and a comment thread on the runway figure.](/landing/uc-finance-cash.webp)

**What to ask the agent:**

> Make a cash and runway dashboard from the Cash tab. Show cash on hand, net burn, runway in months and revenue for the latest month, each against the month before. Add a line chart of revenue against spend and the budget table.

## Step 3: Let people question a number where it sits

The most useful comment in this example is a question about the runway figure: does it include next year's budget?

The answer changes how the number should be read. It does not. Runway here is October's cash divided by October's net burn. The FY2027 budget spends about $16,000 a month more than October did, so if revenue stays flat, net burn rises to about $152,000 and runway drops to about 30.4 months.

A question like that usually arrives in a meeting, and the answer gets lost. When it sits on the tile, the next reader sees it too.

## What to check before you trust the numbers

An agent can build a clean sheet with a wrong number in it. Check these every time:

- **Formulas, not values.** Click a total. If it holds a typed number, the sheet will not update.
- **Totals that tie out.** Quarters should add up to the year, and departments should add up to the total.
- **Signs.** Burn is easy to flip. A positive net burn means cash is going down.
- **The date behind each figure.** "Cash on hand" needs a month beside it.
- **The basis of any forecast.** A runway based on one month is a snapshot, not a plan. Say so on the dashboard.
- **Who sees what.** Salaries and individual pay do not belong in a file shared with the whole company.

## Which approach fits your team

| Your situation | What works |
|---|---|
| One person, one model, nobody else edits it | A spreadsheet on your own computer is enough |
| Several people edit the budget | A shared spreadsheet with comments on cells |
| Leaders want a view, not the sheet | A dashboard that reads the sheet |
| Numbers live in an accounting system or a warehouse | Connect a tool built for that data, and keep the plan in a sheet |
| The board needs a file | Download the sheet as .xlsx, or send a link to a published page |

For other tools that build dashboards, from Power BI to Claude Dashboards, see [the best AI dashboard generators](/blog/ai-dashboard-generator).

## Frequently asked questions

### Can AI replace a finance analyst?

No. An agent is fast at building and rebuilding, but a person still decides the assumptions and answers for the number. Use it to remove assembly work, and keep the review.

### What is a good cash runway?

There is no single right number. It depends on how quickly the company can raise money or reach break-even. What matters more is that everyone reads the same figure and knows how it was worked out.

### Should runway use last month's burn or an average?

One month is simple but swings with one-off payments. A three-month average is steadier. Pick one, write it on the dashboard, and keep it the same from month to month.

### How do I stop the dashboard and the spreadsheet from drifting apart?

Do not copy numbers between them. Have the dashboard read the spreadsheet directly, so there is only one place to change a figure.

### Is it safe to give financial data to an AI agent?

That depends on your agent and your company's rules. Check what your AI provider does with your data, limit which files the agent can reach, and keep the most sensitive data out of it.

## Try it with your own numbers

[Artifacts](https://tryartifacts.com) gives your agent a shared space for this kind of work. Claude Code, Codex or any other agent that connects over MCP can make the spreadsheet and the dashboard, and your team edits, comments and asks for changes on the same link. See also [how an AI agent workspace works](/blog/ai-agent-workspace).
