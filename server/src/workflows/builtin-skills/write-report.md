---
name: write-report
description: How to write a report from data (the input, the space's sheets and databases, app data, research) that answers its question with real numbers, on Artifacts' standard report look.
---
# Writing a report from data

## Before

- Call `guide` with topic "reports": it holds the standard look, the blocks (headline numbers, charts, tables,
  cards, panels) and the order of work. Follow it.
- From the task, settle the one question the report answers for its reader, and the three to six points that
  answer it, in the order a reader needs them.

## Numbers

- Compute from the data you have: totals, counts, averages, changes, the top N. Check each against the source
  before it goes in.
- Give each headline number what it is compared with (the last period, a target) when you have it.
- When the numbers live in a sheet or database of the space, name that item as a source so the report draws the
  live data (the guide's "Data" section).

## Shape

- A title with the period; the meta line with the date.
- The opening gives the answer in two or three sentences, with the headline numbers.
- One section per point; its heading states the point. A table for a list (the biggest deals, the overdue
  tasks), a chart for a trend or a breakdown, a card or panel for a highlight.
- Close with what needs attention or what to do next, drawn from the data.

## Build

`create_report` with the head and the opening; then `update_report` one section per call; then `render_report`
once it is whole, and fix every must-fix it reports. Nobody reads your outline during a run: where the guide
says to tell the person, put it in your final answer.

## Never

No invented numbers, names, quotes or logos; no placeholder sections; no filler prose. What you do not have is
left out, and your answer says what was missing.
