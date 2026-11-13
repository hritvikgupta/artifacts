---
title: "AI CRM: Run Your Sales Pipeline With an AI Agent"
description: "What an AI CRM is, and how a small sales team can have an agent keep its deals current, run a pipeline board and build the pipeline review deck, with a worked example, stage definitions and what to check."
snippet: "What an AI CRM is and how a small sales team can have an agent keep deals current, run the pipeline board and build the review deck."
category: Use case
published: 2026-11-05
updated: 2026-11-05
related:
  - /docs/artifacts/database
  - /docs/artifacts/kanban
  - /industries/sales
  - /roles/sales-manager
sources:
  - title: What are the Stages of a Sales Pipeline? (Salesforce)
    url: https://www.salesforce.com/sales/pipeline/stages/
  - title: Make Sales Pipeline Review Meetings Productive (Salesforce)
    url: https://www.salesforce.com/blog/sales/sales-pipeline-review/
  - title: Sales pipeline stages (HubSpot)
    url: https://blog.hubspot.com/sales/sales-pipeline-stages-visual-guide
---

A CRM only works if someone keeps it current, and that is the part salespeople avoid. An **AI CRM** changes who does the typing: an agent records the deal, updates the stage and writes the next step, so people spend their time on the customer.

This article shows one worked example for a small team: a deal database, a pipeline board and the review deck, all built on the same data. The screenshots were made in [Artifacts](https://tryartifacts.com) with sample data for made-up companies.

> **Key takeaways**
> - An AI CRM is useful when the agent keeps records current, not when it only summarizes them.
> - Keep deals in one table. The pipeline board and the review deck should read from it.
> - Define what moves a deal to the next stage, or the board will not mean anything.
> - Have a person check values and close dates before a review. Agents copy mistakes as easily as facts.

## What you are building

- **A deal table.** One row per deal: company, stage, value, owner, close date and next step.
- **A pipeline board.** The same deals as cards, in a column per stage. Moving a card changes the deal's stage in the table.
- **A review deck.** The numbers for the weekly or monthly meeting, built from the table.

## Step 1: Put every deal in one table

Start with what you have: a spreadsheet export, your notes, or the email threads your agent can read. Ask for one table of deals and one of companies, linked to each other.

![A sales CRM with 26 deals in a table showing the deal, company, stage, value, owner, close date and next step, with a second table of companies.](/articles/sales-crm.webp)

The column that matters most is **next step**. A deal with no next step is not moving, and it is the first thing a manager should ask about.

**What to ask the agent:**

> Make a CRM from this list. One table of companies and one of deals, linked. For each deal keep stage, value, owner, close date and next step. Flag any deal with no next step.

## Step 2: Agree what each stage means

Salesforce describes a typical order running from prospecting through qualification, a meeting or demo, proposal, negotiation and contract, and says the stages vary by industry. HubSpot's advice is to give each stage exit criteria: if reps cannot agree what it takes to move a deal forward, the stage is not clear enough.

Write yours down. This example uses these:

| Stage | A deal moves here when |
|---|---|
| Lead | You have a name and a reason to talk |
| Qualified | You have confirmed the need and who decides |
| Demo | The buyer has seen the product working |
| Proposal | A price is in the buyer's hands |
| Negotiation | Terms are being discussed |
| Won or Lost | The decision is made |

Give this table to the agent too. It then has a rule to follow when it updates a stage, rather than a guess.

## Step 3: Work from the board

![A pipeline board of deals in columns by stage, from Lead to Negotiation. Each card shows the deal, its value, owner and close date, and one card has a comment.](/articles/sales-pipeline.webp)

People move cards, and the agent moves them too when it learns something new. Both change the same record, so nobody has to update two places. The board shows at a glance where deals are piling up.

## Step 4: Build the review deck from the same data

Salesforce describes pipeline reviews as usually weekly or twice a month, focused on what is blocking deals and what can be done about it. HubSpot suggests a short snapshot of what changed before going deal by deal. A good deck does those two things and little else.

![A pipeline review deck open on a slide titled Open pipeline by stage, with a bar chart. The slide says $655k is open across 19 deals, and Proposal and Negotiation hold 56% of it. A comment asks whether won deals are in the bars.](/articles/sales-review.webp)

In this example, $655,000 is open across 19 deals, and Proposal and Negotiation hold 56% of it. A teammate asked on the chart whether the three deals just won were in those bars. They were not: the bars show open deals only, and the $52,800 won since October 28 sits on the previous slide. That is exactly the kind of detail worth settling before the meeting.

**What to ask the agent:**

> Build the Q4 pipeline review from the CRM: where we are, open pipeline by stage, and the next two weeks. Say what each chart counts. Keep it to five slides.

## What to check

- **Values and close dates.** Check the largest deals by hand before a review.
- **Stale deals.** Ask the agent to list deals whose close date has passed or that have not changed for two weeks.
- **What a total includes.** Open pipeline and won revenue are different numbers. Label them.
- **Where the agent got a fact.** If a stage changed because of an email, you want to know which one.
- **Contact data.** Know what your company allows an AI tool to read.

## Do you need an AI CRM or just AI in your CRM?

| Your situation | What works |
|---|---|
| Large team, many integrations, reporting rules | Stay on your current CRM and use its AI features |
| A small team living in a spreadsheet | A shared table your agent can keep current |
| An early startup with a short list of deals | A table and a board are enough; add more later |
| You want an agent to prepare reviews from CRM data | Connect the agent to the CRM and build the review separately |

## Frequently asked questions

### What is an AI CRM?

A customer relationship tool in which AI does part of the record keeping: logging activity, updating stages, drafting next steps and summarizing accounts. Some are existing CRMs with AI added. Others are built around an agent from the start.

### Can an AI agent update my CRM by itself?

Yes, if it has access. Start by having it propose changes for a person to review, then let it make routine updates once you trust the results.

### Can I use a spreadsheet as a CRM?

Yes, for a small team. It stops working when several people edit at once or when you need a board view. A linked table with a board on top solves both.

### What should a pipeline review cover?

What changed since the last review, the deals that can close soon or are stuck, and one next step with an owner and a date for each.

### What is the difference between a pipeline and a forecast?

A pipeline shows every open deal by stage. A forecast is your estimate of what will close in a period. HubSpot suggests reviewing them separately.

## Try it with your own deals

[Artifacts](https://tryartifacts.com) gives your agent a shared space to do this. Claude Code, Codex or any other agent that connects over MCP can build the deal table, the board and the deck, and your team works in them on one link. For a look at agents working next to spreadsheets, see [AI for finance teams](/blog/ai-for-finance-teams).
