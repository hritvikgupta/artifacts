---
title: "Claude Live Artifacts: What They Are and What Changed"
description: "What Claude live artifacts are, what changed on August 19, 2026, how sharing and data access work, how Claude Dashboards fits in, and use cases to try."
category: Explainer
published: 2026-11-05
updated: 2026-11-05
related:
  - /docs/artifacts/dashboard
  - /blog/claude-cowork-vs-artifacts
sources:
  - title: Use artifacts in Claude Cowork (Claude Help Center)
    url: https://support.claude.com/en/articles/14729249-use-artifacts-in-claude-cowork
  - title: Get started with Claude Dashboards (Claude Help Center)
    url: https://support.claude.com/en/articles/17454700-get-started-with-claude-dashboards
  - title: Claude Artifacts (Claude)
    url: https://claude.com/features/artifacts
  - title: Build live dashboards and animate explainers with Claude (Claude)
    url: https://claude.com/resources/articles/dashboards-and-motion
---

Live artifacts arrived in Claude Cowork in April 2026 as pages that showed fresh data from your connected apps. Then Anthropic changed what the name covers. Its help center now describes live artifacts as artifacts made in Cowork before August 19, 2026. Newer ones work like any other artifact.

This article explains what live artifacts are, what changed, and what to use today if you want a page that stays up to date. Every fact comes from Anthropic's own pages, listed under Sources.

> **Key takeaways**
> - Live artifacts are artifacts made in Claude Cowork before August 19, 2026. They keep working, and you can open and share them, but you cannot edit them in place.
> - Artifacts made on or after that date work like other artifacts.
> - For a page on current data today, Anthropic offers **Claude Dashboards**, in beta on paid plans.
> - A shared live artifact runs on the viewer's own connectors, so someone without access to a source sees an error in that part.

## What live artifacts are

A live artifact is a page Claude built in Cowork that drew on your connected apps and data. Unlike a chat artifact that stays as it was made, it was meant to be opened again and again as a working view.

They are listed under Artifacts in the sidebar, with a Cowork label, and the Filter by menu narrows the list.

## What changed on August 19, 2026

Anthropic is moving chat and Cowork into one Claude experience. It is rolling out to Pro, Max and Ultra, and to Team (in beta) and Enterprise plans where it is turned on. In that change:

- **Old live artifacts** stay in your Artifacts view and keep working. You can open them and share them, but you cannot edit them in place.
- **New artifacts,** made on or after August 19, 2026, work like other artifacts.
- **Organizations using customer-managed encryption keys, zero data retention or a HIPAA-ready configuration** keep using live artifacts.

To change an old live artifact, you republish it as a new artifact. If you have already shared it, people with the link see the new version without needing a new link.

## How sharing works for live artifacts

Sharing stays inside your organization. Anthropic's page says there are no external or public links and no per-person recipient selection, so anyone in your organization with the link can open the artifact.

Two details matter in practice:

- **It runs on the viewer's access, not yours.** When someone opens a shared artifact, it connects to that person's connectors and data sources. If they lack access to a source, that part shows an error.
- **Trust the sender.** Anthropic advises opening shared artifacts only from people you trust.

## What to use today: Claude Dashboards

If you want a page on current data, the product to look at now is Claude Dashboards. It is in beta on Pro, Max, Ultra, Team and Enterprise plans, and off by default on Enterprise until an owner turns it on.

- **Data:** it connects to a data warehouse such as Amazon Redshift, BigQuery, ClickHouse, Databricks or Snowflake, or to apps you have connected to Claude, such as Salesforce.
- **Transparency:** Claude writes a SQL query for each chart, and each chart shows its query and when its data last refreshed.
- **Storage:** every dashboard is saved in the Artifacts tab.
- **Sharing:** dashboards start private. On Team and Enterprise, links stay inside your organization unless an Owner or Primary Owner turns on external sharing.

## Live artifacts vs chat artifacts vs dashboards

| | Live artifact (Cowork, before Aug 19) | Artifact today | Claude Dashboards |
|---|---|---|---|
| **To change one** | Republish it as a new artifact | Ask Claude | Ask Claude |
| **Current data** | From connected apps | Depends on the type | Yes, with refresh time shown |
| **Sharing** | Inside the organization only | Depends on your plan | Private first; links depend on your plan |
| **Availability** | Existing ones keep working | All plans, by type | Paid plans, in beta |

## Use cases to try

These are good first projects for a page that stays current:

- **A weekly sales pipeline.** Open deals by stage from your CRM.
- **A team task view.** Work from your project tools in one place.
- **A morning brief.** The numbers and messages you check every day.
- **A competitor monitor.** Recent changes from sources you choose.
- **A revenue dashboard.** Charts from your warehouse, each with its query.

For any of these, start small: one data source and three charts. Check a number against the source system before you share it.

## What to check before you rely on one

- **Who can open it.** Remember that everyone in the organization with the link can.
- **Whether viewers have access to the sources.** If not, they will see errors.
- **When the data last refreshed.** A chart without a date cannot be trusted.
- **Whether you need outside readers.** Live artifacts cannot go outside your organization.

## Frequently asked questions

### What are Claude live artifacts?

Artifacts made in Claude Cowork before August 19, 2026. They stay in your Artifacts view and keep working, but can't be edited in place.

### Are live artifacts gone?

No. Existing ones keep working, and some organizations keep using them. New artifacts in the combined experience work like other artifacts.

### Can I share a live artifact publicly?

No. Anthropic says there are no external or public links for live artifacts.

### How do I change a live artifact?

Republish it as a new artifact. People who already have the link see the new version.

### What plan do I need for Claude Dashboards?

A paid plan: Pro, Max, Ultra, Team or Enterprise. It is in beta, and on Enterprise an owner has to turn it on.

### Do live artifacts work on mobile?

Anthropic's page does not say, so test on your own device.

## When people outside your company need it

![A cash and runway dashboard in Artifacts that reads a budget spreadsheet, with a comment on the runway figure.](/landing/uc-finance-cash.webp)

Live artifacts stay inside your organization. If an agent's work needs to reach clients or partners, and your team also wants to edit it, [Artifacts](https://tryartifacts.com) gives any agent that connects over MCP a shared space, with a published page for everyone else. For the bigger picture, see [Claude artifacts explained](/blog/claude-artifacts-explained).
