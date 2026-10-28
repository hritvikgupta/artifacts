# Dashboards and reports in Artifacts

A dashboard is tiles on a 12-column grid: headline numbers (KPIs), charts and tables. Every number on it
is read from a range of a spreadsheet in the same space, each time the dashboard opens, so when someone
changes the sheet the dashboard shows it. Artifacts draws the title, the subtitle and links to the sheets it
reads above the tiles; the tiles are only numbers, charts and tables. People drag and resize tiles (edit
access) and comment on a tile.

The tools: `create_dashboard` (title, subtitle, tiles), `read_dashboard` (each tile's id, ranges, place,
what it shows now, problems), `update_dashboard` (add, change, move, resize, remove, reorder, tidy),
`render_dashboard` (screenshots and checks). The numbers are made with the sheet tools: `create_sheet`,
`sheet_inspect_workbook`, `sheet_read_range`, `sheet_write_range`, `sheet_format_range`, `check_sheet`.

## Order of work

1. The numbers go in a sheet, as blocks the tiles read (below).
2. Decide what the reader asks, and one tile per question.
3. Lay the tiles out in rows, overview first.
4. `create_dashboard`, then `render_dashboard`; fix what the checks name and what looks wrong.
5. Give the person the URL and name the sheet behind it.

## 1. The numbers: a sheet first

No sheet, no dashboard: every tile but text points at a `sheet` (its item id) and a `range`.

**Where the numbers come from.**
- The space already has a sheet with them: `get_space` lists its items; `sheet_inspect_workbook` gives the
  tabs and used ranges; `sheet_read_range` shows the cells. Build on that sheet.
- The person gave a file (Excel, CSV): `create_sheet` with `file` opens it as a sheet.
- The numbers come from your own work (research, an export, an API): `create_sheet` with tabs of rows.
- Only real numbers. A tile with an invented figure is worse than no tile; leave it out and say so.

**Raw data and the dashboard's blocks are apart.** Leave the raw rows on their tabs as they came. Add a
tab named `Dashboard` whose cells are formulas over the raw tabs (`SUMIFS`, `COUNTIFS`, `AVERAGEIFS`,
`XLOOKUP`, `SORT`, `TAKE`): the KPI cells, the series by month, the breakdowns. When the raw data
changes, the blocks and every tile follow. Small data typed by hand can go straight into the blocks.

**One block per tile**, each with its own header row:

| Tile | Block |
|---|---|
| number | one cell; beside it the cell it is compared with (last period, target); a row or column of its last 6–12 values for the trend |
| line, area, bar | first row: a label header, then one header per series ("Month", "Revenue", "Costs"); first column: the points in order (oldest month first); numbers below |
| bar ranking | label and value, sorted largest first in the sheet (`SORT`) |
| pie | label and one value column, five rows or fewer: fold the rest into an "Other" row with a formula |
| table | a header row and up to fifteen rows, the columns people look up |

A `Dashboard` tab laid out this way:

```
    A               B              C
1   Metric          This quarter   Last quarter
2   Revenue         =SUMIFS(...)   =SUMIFS(...)
3   New customers   =COUNTIFS(...) =COUNTIFS(...)
4   Churn           =B9/B10        =C9/C10
6   Month           Revenue        Costs
7   Jan             =SUMIFS(...)   =SUMIFS(...)
... one row per month
14  Channel         Revenue
15  Ads             =SUMIFS(...)
... sorted largest first, "Other" last
```

**Format the cells in the sheet.** A tile shows a cell as the sheet shows it, and chart axes follow the
format: money as currency (`$#,##0`), rates as percent (`0.0%`), counts with thousands separators. Set
them with `sheet_format_range` (`numberFormat: "$#,##0"`) on every block. An unformatted 0.031 shows as
"0.031", not "3.1%".

**Check the sheet before pointing tiles at it.** `check_sheet` (no `#REF!`, `#DIV/0!`, `#VALUE!`), then
`sheet_read_range` with `formatted: true` on each block: what it returns is what the tile will show.

## 2. Choose the tiles

Start from the questions the reader comes with — "are we on track?", "what changed?", "where does it
come from?" — and give each one tile. Choose the form by the question:

| The question | Tile |
|---|---|
| What is the figure now, and is it better or worse? | `number` with `compare_range`, `compare_label`, `better`; `trend_range` for its recent path |
| How has it changed over time? | `line`, up to four series |
| What are the parts of a total over time? | `area` with `stacked` |
| How do categories compare, which is biggest? | `bar`; `horizontal` for long labels and rankings |
| What share of one whole? (five parts or fewer) | `pie`; more parts → `bar` |
| Which exact values? | `table` |

Rules that hold for every chart:
- Position reads more accurately than angle or area: prefer a bar to a pie whenever the shares are close.
- One scale per chart. Dollars and percents, or two measures far apart in size, are two charts.
- Bars start at zero (Artifacts draws them so); do not compare bars of different charts' scales.
- Eight series at most, four on a line; fold the smallest into "Other" in the sheet.
- About 30 points or fewer per chart: aggregate in the sheet (months, not days).
- Color is never the only cue: name each series in its header cell; Artifacts draws the legend from it.

## 3. Lay it out

A dashboard is read top left to bottom right, overview first, details after:

| Row | Tiles | Size |
|---|---|---|
| 1 | the headline numbers, three or four | `number`, `w` 3 (four) or 4 (three); no `h` |
| 2 | the main trend, with the breakdown that explains it | `line` `w` 8 + `pie` or `bar` `w` 4, `h` 8 |
| 3 | comparisons and breakdowns | two `w` 6, or three `w` 4, `h` 8 |
| last | the detail people look up | `table` `w` 12; no `h` |

Heights are grid rows of 44 px (a row of 28 px and the 16 px gap): `h` 8 is 336 px, `h` 10 is 424 px.

- Tiles go in rows in the order you give them. A row takes tiles while they fit in 12 columns; a row that
  ends short is widened to fill the 12, and every tile in it takes the tallest one's height. Plan each row
  to add up to 12 with tiles of one height; `create_dashboard` returns where each tile went (`at`).
- No empty space in a tile. A `number` tile sizes itself: 3 rows for the figure and its change, 4 with a
  trend line. Give every number in a row a `trend_range`, or none, so they are all the same height. A
  `table` without `h` is as tall as its rows. Charts fill whatever height they get. The checks name a
  number tile stretched by a chart beside it, a row with trends on some numbers only, and a table taller
  than its rows.
- No heading tiles. Artifacts shows the title and subtitle above the tiles; the subtitle says what it covers
  and how fresh: "Q4 2026 to date, from the Finance sheet".
- Titles in sentence case say what is shown ("Revenue by month") or, on a chart, the finding ("Revenue up
  24% since January"). `note` gives the unit and period ("USD, Jan–Jun 2026").
- Related tiles share a row: a KPI's trend chart under it, a breakdown beside its total.

An example (`sheet` is the sheet's item id):

```json
{
  "title": "Sales, Q2 2026",
  "subtitle": "April to June 2026, from the Sales sheet",
  "tiles": [
    { "kind": "number", "title": "Revenue", "sheet": "s_…", "range": "Dashboard!B2", "compare_range": "Dashboard!C2", "compare_label": "vs Q1", "better": "higher", "trend_range": "Dashboard!B7:B12" },
    { "kind": "number", "title": "New customers", "sheet": "s_…", "range": "Dashboard!B3", "compare_range": "Dashboard!C3", "compare_label": "vs Q1", "better": "higher" },
    { "kind": "number", "title": "Churn", "sheet": "s_…", "range": "Dashboard!B4", "compare_range": "Dashboard!C4", "compare_label": "vs Q1", "better": "lower" },
    { "kind": "number", "title": "Average deal", "sheet": "s_…", "range": "Dashboard!B5", "compare_range": "Dashboard!C5", "compare_label": "vs Q1", "better": "higher" },
    { "kind": "line", "title": "Revenue and costs by month", "note": "USD", "sheet": "s_…", "range": "Dashboard!A6:C12", "w": 8 },
    { "kind": "pie", "title": "Revenue by channel", "note": "Q2", "sheet": "s_…", "range": "Dashboard!A14:B18", "w": 4 },
    { "kind": "table", "title": "Monthly detail", "sheet": "s_…", "range": "Dashboard!A6:D12", "w": 12 }
  ]
}
```

## Visualization principles

Copied from the data-visualization skill (NTCoding/claude-skillz, `data-visualization/SKILL.md`), the
parts that apply to dashboard tiles. Artifacts draws the colors, fonts, axes and legends; the choices below
are yours: which tile, which numbers, in what order, with what title.

> Visualization is communication. Every visual element must serve understanding.

> 🚨 **Choose encodings by perceptual accuracy.** Position beats length beats angle beats area beats
> color. Prefer bar charts over pie charts over bubble charts.
>
> 🚨 **Never rely on color alone.** 8% of men are colorblind. Use shape, pattern, or labels as backup
> encoding.

**Cleveland & McGill Hierarchy (1984).** Visual encodings ranked by perceptual accuracy:

1. **Position along common scale** (most accurate)
2. Position on non-aligned scales
3. Length
4. Angle/slope
5. Area
6. Volume
7. **Color saturation/hue** (least accurate)

**Implication:** Bar charts (position) > pie charts (angle) > bubble charts (area)

**Preattentive attributes.** Properties processed in <250ms without conscious effort: color, form
(orientation, length, width, size, shape), spatial position, motion. Use preattentive attributes for the
most important data — they "pop out" automatically. *(In Artifacts: the headline number tiles in the first
row are that place.)*

**Shneiderman's Mantra (1996).** "Overview first, zoom and filter, then details on demand"

1. **Overview** — Show entire dataset, establish context
2. **Zoom & Filter** — Reduce complexity, focus on subset
3. **Details on Demand** — Tooltips, click-to-expand, drill-down

*(In Artifacts: headline numbers, then charts, then the detail table; every chart has tooltips.)*

**Chart selection by question type**

| Question | Chart Type | Why | In Artifacts |
|----------|------------|-----|----------|
| How do values compare? | Bar chart | Position encoding is most accurate | `bar` |
| How has this changed over time? | Line chart | Shows trends, handles many points | `line` |
| What's the distribution? | Histogram, box plot | Shows spread, outliers, shape | `bar` of bucket counts made in the sheet (`COUNTIFS`) |
| What's the relationship? | Scatter plot | Reveals correlation, clusters | no tile; a `table`, or a chart in the sheet |
| What's the part-to-whole? | Stacked bar, treemap | Shows composition | `bar` or `area` with `stacked`; `pie` for five parts or fewer |
| What are the connections? | Network graph, Sankey | Shows relationships, flows | a diagram item, not a tile |
| What's the hierarchy? | Tree, sunburst, treemap | Shows parent-child structure | a diagram item, not a tile |
| Where is it? | Choropleth, symbol map | Geographic context | a map item, not a tile |

**By data volume**

| Volume | Approach |
|--------|----------|
| <20 points | Simple charts, direct labeling |
| 20-500 | Standard visualization |
| 500-5000 | Consider aggregation, filtering |
| 5000+ | Aggregation mandatory, or Canvas/WebGL |

*(In Artifacts: aggregate in the sheet; a tile reads the block you give it.)*

**Common anti-patterns**

- ❌ Pie charts with >5 slices (use bar chart)
- ❌ 3D charts without strong justification
- ❌ Dual-axis with unrelated scales (misleading)
- ❌ Non-zero baselines for bar charts (distorts perception)
- ❌ Truncated axes without clear indication

**Project composition (dashboard level)**

- **Visual hierarchy** — Guide eye to most important first
- **Grid systems** — Align elements for coherence
- **Grouping** — Related visualizations together
- **White space** — Breathing room, not wasted space
- **Reading flow** — Z-pattern or F-pattern for Western audiences

**Chart composition (single chart)**

| Element | Guidelines |
|---------|------------|
| Title | Clear, descriptive; top-left or centered above |
| Subtitle | Additional context; smaller, below title |
| Axes | Labeled with units; tick marks at meaningful intervals |
| Legend | Embedded when possible; external if complex |

*(In Artifacts: the title is the tile's `title`, the subtitle its `note`; units go in the note and in the
sheet's number format, which the axis follows.)*

**Annotation**

| Type | Purpose |
|------|---------|
| Title | The "what" — identifies the visualization |
| Subtitle | Additional context, data source |
| Caption | The "so what" — key insight or takeaway |
| Axis labels | Variable names and units |
| Legend | Decode color/shape/size mappings |
| Source citation | Data provenance |

- **Annotate the insight, not just the data** — "Sales peaked in Q3" not just "Sales over time"
- **Provide context** — Benchmarks, historical reference, targets
- **Layer information** — Overview visible, details on interaction

*(In Artifacts: the insight can be the chart's title; context is a number tile's `compare_range` (last
period, target); the source is shown for you: "Data from" and the sheet's name, above the tiles.)*

**Alternative representations**

- **Data tables** — Provide as fallback for all charts
- **Text summaries** — Describe key insights

*(In Artifacts: a `table` tile of the block behind the main chart; text tiles in a report.)*

**Design anti-patterns**

| Anti-Pattern | Why It's Wrong | What to Do |
|--------------|----------------|------------|
| 3D charts | Distorts perception | Use 2D |
| Pie >5 slices | Hard to compare | Use bar chart |
| Dual unrelated axes | Misleading correlation | Separate charts |
| Non-zero baseline | Exaggerates differences | Start at zero |
| Color-only encoding | Excludes colorblind | Add shape/pattern |
| Chart junk | Distracts from data | Remove decoration |
| Overplotting | Hides data density | Aggregate or jitter |

**Before you build** (from the skill's summary): What question are you answering? → Select chart type.
What's your data volume? → Aggregate in the sheet. Does it follow perceptual best practices? → Encoding
hierarchy.

## Reports

When the person asks for a report — the numbers with words — add `text` tiles (Markdown, finding first,
short) beside or under the chart they explain: a `w` 4 text tile next to a `w` 8 chart. Every number in
the words is the sheet's. A text tile is never the first row; the checks name one that is.

## 4. Check it

`render_dashboard` shows it as people see it at 1280 px and lists: tiles with errors (a sheet or range
that no longer reads), cells that are not numbers, pies past five slices, charts past eight series, number
tiles stretched wide or tall, rows with trend lines on some numbers only, tables taller than their rows,
a text tile as the first row, and empty grid space. Fix each, then look at the
screenshot: every number readable (no "—"), legends readable, nothing cut off. Render again until both
are clean. `read_dashboard` gives what each tile shows now in a few values.

## Changing it

- Numbers wrong → fix the sheet; the tiles follow. The dashboard holds no numbers of its own.
- `update_dashboard`: `add_tiles`, `change_tiles` (by id), `remove_tiles`, `order_tiles`; `tidy: true`
  lays every tile out again in reading order, in full rows, after removing or resizing leaves gaps.
- People may have moved tiles: `read_dashboard` first.

## Comments

People comment on a tile. Answer with `reply_comment`; fix the tile with `update_dashboard`, or the
numbers in the sheet; resolve. To start a thread, `comment` with `tile` (its id or number).
