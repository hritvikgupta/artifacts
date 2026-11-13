---
title: "Customer Onboarding Plan: Flow, Calendar and Booking Page"
description: "How to build a customer onboarding plan a team can actually run: map the flow and find where customers stall, schedule the sessions, and give them one page to choose a time, with a worked example."
snippet: "Build a customer onboarding plan your team can run: map the flow, find where customers stall, schedule sessions and add a booking page."
category: Use case
published: 2026-11-05
updated: 2026-11-05
related:
  - /docs/artifacts/timeline
  - /docs/artifacts/calendar
  - /roles/customer-service-representative
  - /industries/operations
---

Most customer onboarding plans are a document nobody opens after the kickoff. A plan that works is something the team uses every day: a map of the steps, a calendar of who is meeting whom, and one page customers go to.

This article shows how to build those three with an AI agent, using one worked example: onboarding the first 50 customer teams after a launch. The screenshots were made in [Artifacts](https://tryartifacts.com) with sample data.

> **Key takeaways**
> - Map the steps first. The flow shows where customers stall, and that is where the plan needs work.
> - Measure onboarding by the customer's first real result, not by a finished checklist.
> - Group sessions let a small team onboard many customers. Cap each one so every customer gets attention.
> - Give customers one page with the times and what to prepare.

## What you are building

- **An onboarding flow.** Every step from the invite to the customer's first result, with the decisions in between.
- **A sessions calendar.** Every session and which customer is in it.
- **A customer page.** What the session covers, which times are open, and how to book.

## Step 1: Map the flow and find the stall

Write down each step from the customer's side, not your team's. Then add what happens when a step does not happen.

![A flowchart of the onboarding: invite sent, accepted in three days, a reminder if not, team signs up, agent connected, first space made, onboarding session. A comment on the agent connected step says this is where teams stall.](/landing/uc-onboarding-flow.webp)

Two things in this example are worth copying:

- **A branch for silence.** If an invite is not accepted within three days, a named person sends a reminder. Without that branch, quiet customers simply vanish.
- **A note on the stall.** A teammate marked "Agent connected" as the step where teams get stuck, and suggested putting the setup details in the invite. This is what a flow is for. You find the problem on the map, before it costs you customers.

**What to ask the agent:**

> Draw our onboarding as a flowchart, from the invite to the first onboarding session, for the first 50 teams. Add a decision for teams who do not accept within three days, and name who follows up.

## Step 2: Decide what "onboarded" means

A customer is onboarded when they get their first real result, not when they finish your checklist. Pick one thing you can see, and write it at the end of the flow.

| Product type | A first real result could be |
|---|---|
| Team software | The first shared project, with a second person in it |
| Analytics | The first report built on the customer's own data |
| Payments | The first live transaction |
| Developer tool | The first working call from the customer's own code |

Track how long customers take to reach it. That number tells you more than any satisfaction survey.

## Step 3: Schedule the sessions

For a small team, group sessions are often the only way to reach everyone. In this example, one person runs eight 45-minute sessions in a week, with up to six teams each.

![A month calendar of December showing a launch event on the 4th, an onboarding session for each team from the 9th to the 12th, a check-in for each team the week after, and 50 teams onboarded on the 31st.](/articles/onboarding-calendar.webp)

Put each customer on the calendar by name. It then answers the questions that come up all week: who is on Thursday, and who has not been placed yet?

**What to ask the agent:**

> Make a calendar for December with the launch on the 4th and one entry per team for its onboarding session, from the bookings so far. Add a check-in for each team the week after.

## Step 4: Give customers one page

![A customer page titled Get your team set up in one 45-minute session, showing 50 teams invited, 8 sessions, 45 minutes each, with tabs for each day and session times showing the places left. A teammate's comment asks whether to keep a Friday afternoon slot.](/landing/uc-onboarding-page.webp)

A good page answers four things without a call: what happens, how long it takes, which times are open, and what to prepare. Showing the places left also gives people a reason to choose now.

## A simple onboarding plan template

| Stage | What happens | Who | Done when |
|---|---|---|---|
| Invite | The customer gets the link and setup details | Customer success | Accepted |
| Reminder | A named person follows up after three days | Customer success | Accepted or declined |
| Setup | The customer signs up and connects what they need | Customer | Connected |
| Session | A 45-minute group walkthrough | Onboarding lead | Attended |
| First result | The customer does the real thing, with help | Customer | Result seen |
| Check-in | Weekly, for the first few weeks | Customer success | Using it alone |

## Common mistakes

- **Starting with a product tour.** Start with the customer's goal instead.
- **No owner for each step.** "Someone will follow up" means nobody does.
- **Treating every customer the same.** A one-person team and a 200-person team need different plans.
- **Ending at the kickoff.** Most drop-off comes after the first session, so keep the check-ins.
- **Keeping the plan in a document.** If it is not where the work happens, it goes stale.

## Frequently asked questions

### What is a customer onboarding plan?

The steps that take a new customer from signing up to getting their first real result, with an owner and a date for each.

### How long should customer onboarding take?

It depends on the product. A simple tool may take a day, and enterprise software can take months. Set a target for your own product, then shorten it.

### What is the difference between customer and employee onboarding?

Customer onboarding helps a buyer get value from your product. Employee onboarding helps a new hire get started at your company. The same method works for both: map the steps, assign owners, and define what done means.

### Can AI run customer onboarding?

An agent can build the plan, keep the calendar current, and draft reminders and session notes. People should still run the sessions, because that is where you learn what customers need.

## Try it with your own plan

[Artifacts](https://tryartifacts.com) keeps the flow, the calendar and the customer page in one space. Claude Code, Codex or any other agent that connects over MCP can build them, and your team comments on the exact step. If onboarding follows a launch, see the [product launch plan](/blog/product-launch-plan).
