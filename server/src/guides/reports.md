# Reports in Artifacts

A report is one page that reads like a published research report or a board memo: a title and a line on what
it finds, then words, headline numbers, charts, tables, pictures and the space's other items, laid out freely —
side by side or full width, in the order the story needs. Nothing in it is a copy. Every number, chart and table
reads a range of one of the space's spreadsheets or a table of one of its databases each time it opens, so it
changes when they do; an artifact block shows that item itself (a database, a Kanban board, a timeline…).

Use a report when the person wants findings to read and share: a quarterly review, a research write-up, a
market or pipeline report, an investor update, a results page. Use a **dashboard** for numbers people watch
every day (tiles only, no story); a **wiki page** for writing a team edits together; a **document** for pages
that get printed, signed or sent as a Word file.

The tools: `create_report`, `read_report`, `update_report`, `render_report`, `comment` with `block`, and
`publish_item` for its public page.

## Order of work

1. **Read the space first** (`get_space`). Find the sheets and databases that hold the numbers, and the items
   the report should show (a CRM, a roadmap, a board). Reuse them; never retype their numbers.
2. **What's missing, make first.** If the numbers aren't anywhere yet, put them in a new sheet (`create_sheet`,
   laid out as blocks the charts read — guide topic "dashboards", section 6) or a new database
   (`create_database`), in the same space, and point the report at it. It then lives in the space like any item.
3. **Write the story before the layout.** Decide the three to five things the reader should take away. Each
   becomes a section: a heading and a few sentences, with the number, chart or table that proves it.
4. **`create_report`** with every block in reading order.
5. **`render_report`.** Fix every check and anything that reads badly, render again until it's right
   (`from_screen` for screens past the third). Then give the person the URL.

## Layout: a 12-column page

Every block has a place on a 12-column grid. Left without one, blocks sit side by side in the order given,
each `w` columns wide, and wrap to the next row (`new_row: true` starts a new row). To place a block exactly,
give `x` (column 0–11) and `y` (row, 8 px each) with its `w`. `h` is its height in px: charts default to 340,
items to 470; words, numbers, tables and pictures are as tall as what they show unless given more.

People drag blocks anywhere and resize them from any edge in the app, so `read_report` returns each block's
`x`, `y`, `w` and `h` as they are now: keep them when you change a block. On a phone every block takes the
full width (headline numbers two to a row).

- **Open strong.** The title, `subtitle` (one or two sentences: what it covers and what it finds) and `byline`
  ("Northwind Research · November 2026") are drawn above the blocks. Start with a short text block of the key
  findings, or a row of three or four headline numbers (`number`, `w: 3` or `4`).
- **A chart with its explanation**: the chart at `w: 7` or `8`, the text that says what it shows at `w: 5` or
  `4` beside it. Two related charts side by side at `w: 6`.
- **Tables full width** (`w: 12`), under the chart they detail. Fifteen rows or fewer read at a glance.
- **Sections** open with a text block whose Markdown starts `## Heading`. A `divider` separates big parts.
- **A `callout`** for the one thing a reader must not miss, or a caveat ("Figures are unaudited").
- **End with sources and method**: a text block naming where the numbers come from and how they were made.

## Blocks

| kind | What it is | Fields |
|---|---|---|
| `text` | Words, in Markdown: headings (`##`, `###`), paragraphs, lists, links, **bold** | `text` |
| `callout` | Markdown set apart | `text` |
| `image` | A picture | `url` (`add_asset`, `find_images`, or https), `caption` |
| `artifact` | Another item of this space in the page, live | `item`; `link: true` for a row that opens it; `h` |
| `divider` | A line across the page | |
| `number` | One headline figure | `title`, `note`, a source; from a sheet also `compare_range`, `compare_label`, `better`, `trend_range` |
| `bar`, `line`, `area`, `pie`, `histogram`, `boxplot`, `scatter`, `heatmap`, `treemap`, `sunburst`, `sankey` | A chart, picked by the question (guide topic "dashboards", section 3) | `title` (the finding), `note` (unit, period), a source, `h`; `stacked`, `horizontal`, `series_in`, `bins` |
| `table` | Exact values; people sort it by clicking a column | `title`, `note`, a source |

Artifact blocks show databases, Kanban boards, calendars, timelines, dashboards, diagrams, polls, comparisons,
maps, stock charts, weather maps and catalogs in the page; other kinds show as a row that opens them.

## Where a data block's numbers come from

**A sheet:** `sheet` (its item id) and `range`, laid out exactly as for a dashboard tile: a number reads one
cell; a chart a header row naming the series and a first column labelling the points; a table a header and rows.

**A database table:** `database` instead —

```json
{ "kind": "bar", "title": "Pipeline by stage", "note": "USD, open deals", "w": 7,
  "database": { "item": "dt_…", "table": "Deals", "fields": ["Stage", "Amount"], "group_by": "Stage", "total": "sum",
                "filters": [{ "field": "Stage", "op": "is_not", "value": "Lost" }] } }
```

- `fields` in order: the first labels the rows, the rest are the values. With `group_by`, one row per value of
  that field (a select field keeps its choices' order), each number field totalled by `total` (`sum`, `avg`,
  `min`, `max`), or `total: "count"` for how many records.
- A `number` block: `fields: ["Amount"], total: "sum"` for the total over every record that passes the filters;
  `total: "count"` with no fields counts them.
- A `table` block without `group_by` lists the records (`sort`, `limit`).
- `filters` use the database's ops: `is`, `is_not`, `contains`, `not_contains`, `gt`, `gte`, `lt`, `lte`,
  `empty`, `not_empty`.

## Changing it

`read_report` first (people may have commented or changed the data), then `update_report`: `add_blocks`
(`after` a block id), `change_blocks` by id (give `x`, `y`, `w`, `h` to move or resize), `remove_blocks`,
`order_blocks` (a new order lays the blocks out again in rows), `tidy: true` (every row filled to the 12
columns, after removing or resizing leaves gaps); `title`, `subtitle`, `byline`, `look`. Render again after
every change.

## Publishing

`publish_item` puts the report on the web as it is now. When its sheets or databases change, its owner sees
"Publish changes" and decides when the public page shows the new numbers. An artifact block shows on the
public page only when that item is published too; `render_report` names the ones that aren't.

## Comments

People comment on a block. Answer with `reply_comment`, fix it with `update_report`, resolve. To start a
thread, `comment` with `block` (its id from `read_report`).
