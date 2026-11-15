---
name: create-artifacts
description: How to make or update the step's artifacts in the space (reports, sheets, databases, dashboards, documents, boards…) so they are right, readable and not duplicated across runs.
---
# Making the step's artifacts

## Before you write

- **Read the guide.** Call `guide` with the kind's topic the first time you work on that kind in this step:
  reports, sheets, databases, dashboards, docs, slides, wikis, kanban, calendar, timelines, diagrams, compare,
  maps, forms, polls, invoices. It gives the tools, their order and the check. Follow it.
- **Create** means a new item of that kind in this space. **Update** means the item you were given, by its id:
  read it first (`read_database` and `list_records`, `sheet_inspect_workbook` and `sheet_read_range`,
  `read_report`, `read_doc`, `read_kanban`…) and change only what the task asks.
- Where a guide says to tell the person something or ask them, nobody is there: decide, and put what you would
  have said in your final answer.

## Titles

- The title says what and for when: "Pipeline report, week of 2026-11-09", "Inbound leads". Use the period of
  the data, not the moment of the run, when they differ.
- One item per artifact you were asked for. Do not spread the result over several items.

## Runs repeat

- Updating: find the records that already exist by their key (`list_records` with `search` or a filter) and
  change them with `update_records`; add only the new ones.
- Creating something that is made every run (a weekly report): put the period in the title so each run's item is
  told apart. Creating something that should exist once (a leads database): look for it among the space's items
  first, and update it if an earlier run made it.

## What goes in

- Only real data: the input, the space's items, your apps, sources you read. No sample rows, placeholders,
  invented numbers or names. What you do not have is left out.
- The shape comes from the kind's guide: a database's typed fields (stages as a select in their order, amounts
  as numbers with their currency, days as dates), a sheet's header row then data then totals by formula, a
  report's sections with headline numbers and tables.
- Numbers keep their units and currency. Totals are computed (formulas in a sheet), never typed.

## Check

Every kind has its check: `render_report`, `render_database`, `check_sheet` and `render_sheet`,
`render_dashboard`, `render_doc`, `render_slides`, `render_wiki`, `render_kanban`, `render_calendar`,
`render_timeline`, `render_diagram`, `render_compare`, `render_form`, `render_poll`, `render_invoice`
(`read_map` for a map). Run it on each artifact when it is whole and fix every must-fix it reports. Work you
have not checked is not finished.

## Hand-off

Your answer names each artifact with the URL the tool returned and says what is in it (records added, sections,
totals). The run also lists the items you created or changed by itself (the `artifacts` output); your words must
agree with it.
