---
name: data-visualization
description: "Comprehensive data visualization skill covering visual execution and dashboards in Artifacts. Includes perceptual foundations, chart selection, and the dashboard tools you fill in place of writing code. Triggers on: charts, graphs, dashboards, reports, KPIs, 'visualize', 'plot', data presentation."
version: 1.0.0
source: NTCoding/claude-skillz, data-visualization/SKILL.md — updated for Artifacts, where you fill the dashboard tools and write no code.
---

# Data Visualization

Visualization is communication. Every visual element must serve understanding.

## Critical Rules

🚨 **Write no code.** In Artifacts a dashboard is built by filling the dashboard tools — `create_dashboard`,
`update_dashboard` — with tiles: which kind, which numbers, what title, how wide. Artifacts draws every tile
(ECharts) and keeps it live from the space's sheets. Never write HTML, JavaScript or a chart library call
for a dashboard, and never make one as a `page` item. Section 5 is how.

🚨 **Use established algorithms.** Graph layout, tree layout, spatial indexing—these problems are solved. Check dagre, d3-force, ELK.js before implementing anything custom. *(In Artifacts the tools already do: histogram bins, box-plot quartiles, treemap and sankey layout, and the grid are established algorithms run for you.)*

🚨 **Choose encodings by perceptual accuracy.** Position beats length beats angle beats area beats color. Prefer bar charts over pie charts over bubble charts.

🚨 **Never rely on color alone.** 8% of men are colorblind. Use shape, pattern, or labels as backup encoding.

🚨 **Match rendering to scale.** SVG for <1000 elements, Canvas for 1000-10000, WebGL for >10000. *(In Artifacts the tile picks it; past 10,000 points, aggregate in the sheet.)*

---

## 1. Visual Encoding

### Marks & Channels

**Marks** are geometric primitives representing data:
- Points (scatter plots, dot plots)
- Lines (line charts, network edges)
- Areas (bar charts, area charts, maps)

**Channels** are visual properties applied to marks:
- Position (x, y coordinates)
- Size (length, area, volume)
- Color (hue, saturation, lightness)
- Shape (circle, square, triangle)
- Orientation (angle, slope)

### Cleveland & McGill Hierarchy (1984)

Visual encodings ranked by perceptual accuracy:

1. **Position along common scale** (most accurate)
2. Position on non-aligned scales
3. Length
4. Angle/slope
5. Area
6. Volume
7. **Color saturation/hue** (least accurate)

**Implication:** Bar charts (position) > pie charts (angle) > bubble charts (area)

### Preattentive Attributes

Properties processed in <250ms without conscious effort:
- Color (hue, saturation)
- Form (orientation, length, width, size, shape)
- Spatial position
- Motion

Use preattentive attributes for the most important data—they "pop out" automatically.

### Channel Effectiveness by Data Type

| Data Type | Best Channels |
|-----------|---------------|
| Quantitative | Position, length, angle, area |
| Ordinal | Position, density, saturation |
| Categorical | Shape, hue, spatial region |

---

## 2. Interaction Design

### Shneiderman's Mantra (1996)

"Overview first, zoom and filter, then details on demand"

1. **Overview** — Show entire dataset, establish context
2. **Zoom & Filter** — Reduce complexity, focus on subset
3. **Details on Demand** — Tooltips, click-to-expand, drill-down

### Interaction Patterns

| Pattern | Use Case |
|---------|----------|
| Brushing & linking | Cross-highlighting across coordinated views |
| Focus + context | Fisheye lens, detail-on-demand panels |
| Direct manipulation | Drag nodes, resize elements, reorder |
| Animated transitions | Help users track changes between states |
| Pan & zoom | Navigate large visualizations |
| Filtering | Reduce data to relevant subset |
| Selection | Highlight specific data points |

*(In Artifacts every chart has tooltips with the sheet's own figures; hovering a series or a sankey
stage highlights it; a treemap or sunburst drills down on click; people drag and resize tiles. Overview
first is your order of tiles: headline numbers, then charts, then the detail table.)*

---

## 3. Chart Selection

### By Question Type

| Question | Chart Type | Why | Tile kind |
|----------|------------|-----|-----------|
| How do values compare? | Bar chart | Position encoding is most accurate | `bar` (`horizontal` for long labels and rankings) |
| How has this changed over time? | Line chart | Shows trends, handles many points | `line` |
| What's the distribution? | Histogram, box plot | Shows spread, outliers, shape | `histogram` (one measure), `boxplot` (one per group) |
| What's the relationship? | Scatter plot | Reveals correlation, clusters | `scatter` |
| What's the part-to-whole? | Stacked bar, treemap | Shows composition | `bar` or `area` with `stacked`; `treemap`; `pie` for five parts or fewer |
| What are the connections? | Network graph, Sankey | Shows relationships, flows | `sankey` for flows; a network is a `diagram` item |
| What's the hierarchy? | Tree, sunburst, treemap | Shows parent-child structure | `treemap`, `sunburst` |
| Where is it? | Choropleth, symbol map | Geographic context | a `map` item, not a tile |

Two more tiles a dashboard needs: `number` — one headline figure (a KPI) with its change against a
period or target and its recent trend; `table` — the exact values people look up. A `heatmap` shows one
value across two categories (day × hour, region × product): position for both categories, sequential color
for the value, with the value written in each cell.

### By Data Volume

| Volume | Approach |
|--------|----------|
| <20 points | Simple charts, direct labeling |
| 20-500 | Standard visualization |
| 500-5000 | Consider aggregation, filtering |
| 5000+ | Aggregation mandatory, or Canvas/WebGL |

*(In Artifacts: aggregate in the sheet — months, not days; a tile reads the block you give it.)*

### Common Anti-Patterns

- ❌ Pie charts with >5 slices (use bar chart)
- ❌ 3D charts without strong justification
- ❌ Dual-axis with unrelated scales (misleading)
- ❌ Non-zero baselines for bar charts (distorts perception)
- ❌ Truncated axes without clear indication

---

## 4. Color

### Palette Types

| Type | Use Case | Examples |
|------|----------|----------|
| Sequential | Low to high values | Blues, Greens, Viridis |
| Diverging | Values diverge from midpoint | RdBu, BrBG, Spectral |
| Categorical | Distinct categories | Set2, Tableau10, Category10 |

### Colorblind Safety

- 8% of men, 0.5% of women have color vision deficiency
- **Never rely on color alone**—use shape, pattern, labels
- Safe sequential: viridis, cividis, plasma
- Safe categorical: ColorBrewer's colorblind-safe options
- Test with: Coblis, Sim Daltonism, Chrome DevTools

### Perceptual Uniformity

- **Avoid rainbow colormaps** (jet)—perceptual steps are uneven
- Use viridis, parula, cividis for sequential data
- These ensure equal perceptual distance between values

### Color Guidelines

- 4.5:1 contrast ratio for text (WCAG AA)
- 3:1 contrast for UI components
- Max 7-10 distinct categorical colors
- Use saturation/lightness variation for emphasis

*(In Artifacts the colors are drawn for you: a validated categorical palette of eight in a fixed order,
one sequential hue for heatmaps, each line and scatter group with its own shape too, pie slices named on
the chart. Your part: at most eight series or groups — fold the smallest into "Other" in the sheet — and a
name for every series in its header cell, which the legend shows.)*

---

## 5. Building It in Artifacts: Tiles, Not Code

A dashboard is tiles on a 12-column grid. Every number on it is read from a range of a spreadsheet in the
same space each time it opens, so when someone changes the sheet the dashboard shows it. Artifacts draws
the title, the subtitle and links to the sheets above the tiles.

### The Tools

| Tool | What it does |
|------|--------------|
| `create_dashboard` | title, subtitle, tiles — makes it; returns where each tile went and checks |
| `read_dashboard` | each tile's id, ranges, place, what it shows now, problems |
| `update_dashboard` | add, change (by id), move, resize, remove, reorder, `tidy` |
| `render_dashboard` | screenshots as people see it, and checks |
| sheet tools | `create_sheet`, `sheet_inspect_workbook`, `sheet_read_range`, `sheet_write_range`, `sheet_format_range`, `check_sheet` — where the numbers are made |

### Order of Work

1. The numbers go in a sheet, as blocks the tiles read (section 6).
2. Decide what the reader asks, and one tile per question (section 3).
3. Lay the tiles out in rows, overview first (section 8).
4. `create_dashboard`, then `render_dashboard`; fix what the checks name and what looks wrong.
5. Give the person the URL and name the sheet behind it.

### A Tile's Fields

- `kind` — from the Tile kind column of section 3.
- `title` — sentence case; what it shows ("Revenue by month") or, on a chart, the finding ("Revenue up 24%
  since January").
- `note` — the unit and period ("USD, Jan–Jun 2026").
- `sheet` — the spreadsheet's item id; `range` — its block ("Dashboard!A6:C12"; no tab = the first).
- `number`: `compare_range`, `compare_label` ("vs Q1"), `better` (`higher` or `lower`), `trend_range`.
- `line`, `bar`, `area`: `series_in` (`rows` when each series is a row), `stacked`; `bar`: `horizontal`.
- `histogram`: `bins` (left out, Sturges' rule picks it).
- `text`: `text` in Markdown (reports only).
- `w` (columns of 12), `h` (rows of 44 px), and `x`, `y` only to place a tile exactly.

### The Look

`look` on `create_dashboard` and `update_dashboard` — the same choices people make in the dashboard's
Customize panel. Each part given replaces that part; `""` sets it back to the default.

| Part | Choices |
|------|---------|
| `palette` | the series' color scheme: `artifacts` (default), `tableau10`, `category10`, `set2`, `okabe-ito` (most colorblind-safe) |
| `scale` | the heatmaps' sequential scale: `scheme` (default), `blues`, `greens`, `viridis`, `cividis` |
| `font` | a Google Fonts family for all its text; default Inter |
| `trends` | `false` hides the trend line on every headline number, and those tiles shrink to fit |
| `search` | `true` puts a search bar on every table — for tables people look things up in |

Leave the look at its defaults unless the person asks for a look, or their brand calls for it.

An example (`sheet` is the sheet's item id):

```json
{
  "title": "Sales, Q2 2026",
  "subtitle": "April to June 2026, from the Sales sheet",
  "tiles": [
    { "kind": "number", "title": "Revenue", "sheet": "s_…", "range": "Dashboard!B2", "compare_range": "Dashboard!C2", "compare_label": "vs Q1", "better": "higher", "trend_range": "Dashboard!B7:B12" },
    { "kind": "number", "title": "New customers", "sheet": "s_…", "range": "Dashboard!B3", "compare_range": "Dashboard!C3", "compare_label": "vs Q1", "better": "higher", "trend_range": "Dashboard!C7:C12" },
    { "kind": "number", "title": "Churn", "sheet": "s_…", "range": "Dashboard!B4", "compare_range": "Dashboard!C4", "compare_label": "vs Q1", "better": "lower", "trend_range": "Dashboard!D7:D12" },
    { "kind": "number", "title": "Average deal", "sheet": "s_…", "range": "Dashboard!B5", "compare_range": "Dashboard!C5", "compare_label": "vs Q1", "better": "higher", "trend_range": "Dashboard!E7:E12" },
    { "kind": "line", "title": "Revenue up 18% since April", "note": "USD", "sheet": "s_…", "range": "Dashboard!A6:C12", "w": 8 },
    { "kind": "bar", "title": "Revenue by channel", "note": "USD, Q2", "sheet": "s_…", "range": "Dashboard!A14:B19", "horizontal": true, "w": 4 },
    { "kind": "histogram", "title": "Deal sizes", "note": "USD, every deal in Q2", "sheet": "s_…", "range": "Deals!D1:D400", "w": 6 },
    { "kind": "sankey", "title": "Where leads go", "note": "Leads, Q2", "sheet": "s_…", "range": "Dashboard!A22:C30", "w": 6 },
    { "kind": "table", "title": "Monthly detail", "sheet": "s_…", "range": "Dashboard!A6:E12", "w": 12 }
  ]
}
```

---

## 6. The Numbers: A Sheet First

No sheet, no dashboard: every tile but text points at a `sheet` and a `range`.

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
Histograms, box plots and scatters read the raw rows themselves — one row per thing measured.

**One block per tile**, each with its own header row:

| Tile | Block |
|---|---|
| `number` | one cell; beside it the cell it is compared with (last period, target); a row or column of its last 6–12 values for the trend |
| `line`, `area`, `bar` | first row: a label header, then one header per series ("Month", "Revenue", "Costs"); first column: the points in order (oldest month first); numbers below |
| `bar` ranking | label and value, sorted largest first in the sheet (`SORT`) |
| `pie` | label and one value column, five rows or fewer: fold the rest into an "Other" row with a formula |
| `histogram` | one column of raw values under its header ("Deal size"), twenty rows or more |
| `boxplot` | one column of raw values per group, the group's name in the header ("North", "South") |
| `scatter` | two columns of numbers, x then y, named in the header; a column of names before them labels the points; a column after them groups them (up to eight groups) |
| `heatmap` | a cross table: the header row names the columns, the first column names the rows, numbers inside |
| `treemap`, `sunburst` | columns of names, outermost level first ("Region", "Country"), then a column of sizes; one row per leaf |
| `sankey` | one row per flow: from, to, how much ("Stage", "Next stage", "Leads"); flows run one way, never back |
| `table` | a header row and up to fifteen rows, the columns people look up |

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

**Format the cells in the sheet.** A tile shows a cell as the sheet shows it, and chart axes and
tooltips follow the format: money as currency (`$#,##0`), rates as percent (`0.0%`), counts with thousands
separators. Set them with `sheet_format_range` (`numberFormat: "$#,##0"`) on every block. An unformatted
0.031 shows as "0.031", not "3.1%".

**Check the sheet before pointing tiles at it.** `check_sheet` (no `#REF!`, `#DIV/0!`, `#VALUE!`), then
`sheet_read_range` with `formatted: true` on each block: what it returns is what the tile will show.

---

## 7. Rendering & Libraries: Done for You

Artifacts draws every tile with ECharts ("Feature-rich dashboards; great mobile, large dataset support" in
the skill's library table): SVG under 1,000 marks, canvas above. Graph layouts (dagre, ELK, d3-force) are
the `diagram` item's work, not a tile's. There is no library to choose and no code to write: when a
question needs a form no tile kind draws, say so and use the nearest tile, a `diagram` or a `map` item.

---

## 8. Composition & Layout

### Project Composition (Dashboard Level)

- **Visual hierarchy** — Guide eye to most important first
- **Grid systems** — Align elements for coherence
- **Grouping** — Related visualizations together
- **White space** — Breathing room, not wasted space
- **Reading flow** — Z-pattern or F-pattern for Western audiences

In Artifacts, the grid is 12 columns; rows are read top left to bottom right, overview first:

| Row | Tiles | Size |
|---|---|---|
| 1 | the headline numbers, three or four | `number`, `w` 3 (four) or 4 (three); no `h` |
| 2 | the main trend, with the breakdown that explains it | `line` `w` 8 + `bar` or `pie` `w` 4, `h` 8 |
| 3 | distributions, relationships, comparisons | two `w` 6, or three `w` 4, `h` 8 |
| last | the detail people look up | `table` `w` 12; no `h` |

- Tiles go in rows in the order you give them. A row takes tiles while they fit in 12 columns; a row that
  ends short is widened to fill the 12, and every tile in it takes the tallest one's height. Plan each row
  to add up to 12 with tiles of one height; `create_dashboard` returns where each tile went (`at`).
- No empty space in a tile. Charts fill whatever size they get. A `number` sizes itself: 3 rows for the
  figure and its change, 4 with a trend line — give every number in a row a `trend_range`, or none. A
  `table` without `h` is as tall as its rows. Headline numbers get a row of their own, before the charts.
- No heading tiles: the title and subtitle are drawn above the tiles; the subtitle says what it covers and
  how fresh ("Q4 2026 to date, from the Finance sheet").
- Related tiles share a row: a KPI's trend chart under it, a breakdown beside its total.

### Chart Composition (Single Chart)

| Element | Guidelines |
|---------|------------|
| Title | Clear, descriptive; top-left or centered above |
| Subtitle | Additional context; smaller, below title |
| Axes | Labeled with units; tick marks at meaningful intervals |
| Legend | Embedded when possible; external if complex |
| Aspect ratio | Affects slope perception; 45° banking for trends |
| Margins | Enough for labels; consistent across charts |

*(In Artifacts: the title is the tile's `title`, the subtitle its `note`; units go in the note and in the
sheet's number format, which the axes follow; a scatter's axes are named by its header cells; margins and
legends are drawn for you.)*

### Aspect Ratio Guidelines

- **Line charts:** ~16:9 for trends (banking to 45°) — `w` 8 at `h` 8
- **Bar charts:** Depends on number of bars
- **Scatter plots:** Often square (1:1) for correlation — `w` 4 or 6 at `h` 8
- **Maps:** Preserve geographic proportions

---

## 9. Annotation

### Annotation Types

| Type | Purpose |
|------|---------|
| Title | The "what" — identifies the visualization |
| Subtitle | Additional context, data source |
| Caption | The "so what" — key insight or takeaway |
| Axis labels | Variable names and units |
| Legend | Decode color/shape/size mappings |
| Callouts | Highlight specific data points |
| Reference lines | Benchmarks, targets, averages |
| Source citation | Data provenance |

### Best Practices

- **Annotate the insight, not just the data** — "Sales peaked in Q3" not just "Sales over time"
- **Use callouts sparingly** — Highlight 1-3 key points maximum
- **Direct labeling** — Embed labels in chart when possible (vs separate legend)
- **Provide context** — Benchmarks, historical reference, targets
- **Layer information** — Overview visible, details on interaction

*(In Artifacts: the insight can be the chart's title; context is a number tile's `compare_range` (last
period, target); the source is shown for you — "Data from" and the sheet's name, above the tiles.)*

### Text Hierarchy

1. Title (largest, boldest)
2. Subtitle/caption
3. Axis titles
4. Tick labels
5. Annotations
6. Source (smallest)

### Reports

When the person asks for a report — the numbers with words — add `text` tiles (Markdown, finding first,
short) beside or under the chart they explain: a `w` 4 text tile next to a `w` 8 chart. Every number in
the words is the sheet's. A text tile is never the first row.

---

## 10. Accessibility

### WCAG Requirements

- **AA minimum** (AAA preferred)
- 4.5:1 contrast ratio for normal text
- 3:1 contrast for large text and UI components
- No information conveyed by color alone

### Keyboard Navigation

- Tab through interactive elements
- Arrow keys for traversing data points
- Enter/Space for selection
- Escape to cancel/close

### Screen Reader Support

Every chart Artifacts draws carries a generated description for screen readers. Your part is the
words it is built from: a clear `title`, a `note` with the unit, and series, groups and stages named in
the sheet's header cells.

### Alternative Representations

- **Data tables** — Provide as fallback for all charts
- **Text summaries** — Describe key insights
- **Sonification** — Audio representation for time-series
- **Tactile graphics** — For physical accessibility

*(In Artifacts: a `table` tile of the block behind the main chart; `text` tiles in a report.)*

---

## 11. Anti-Patterns Summary

### Design Anti-Patterns

| Anti-Pattern | Why It's Wrong | What to Do |
|--------------|----------------|------------|
| 3D charts | Distorts perception | Use 2D |
| Pie >5 slices | Hard to compare | Use bar chart |
| Dual unrelated axes | Misleading correlation | Separate charts |
| Non-zero baseline | Exaggerates differences | Start at zero |
| Rainbow colormap | Perceptually uneven | Use viridis |
| Color-only encoding | Excludes colorblind | Add shape/pattern |
| Chart junk | Distracts from data | Remove decoration |
| Overplotting | Hides data density | Aggregate or jitter |

### Implementation Anti-Patterns

| Anti-Pattern | Why It's Wrong | What to Do |
|--------------|----------------|------------|
| Writing chart code or a `page` for a dashboard | Not live, not checked, not editable by people | Fill `create_dashboard` |
| Typing numbers into a tile's words | Goes stale when the sheet changes | Point a tile at the cell |
| A summary where the raw rows are needed | A histogram, box plot or scatter of five numbers shows nothing | Point them at the raw rows |
| Thousands of points or days | Unreadable, slow | Aggregate in the sheet |
| Invented numbers | Misleads | Leave the tile out and say so |

---

## 12. Check It

`render_dashboard` shows it as people see it at 1280 px and lists: tiles with errors (a sheet or range
that no longer reads), cells that are not numbers, pies past five slices, charts past eight series or
groups, histograms and box plots with too few values, sankey flows that loop, number tiles stretched wide
or tall, rows with trend lines on some numbers only, tables taller than their rows, a text tile as the
first row, and empty grid space. Fix each, then look at the screenshot: every number readable (no "—"),
labels and legends readable, nothing cut off. Render again until both are clean. `read_dashboard` gives
what each tile shows now in a few values.

### Changing It

- Numbers wrong → fix the sheet; the tiles follow. The dashboard holds no numbers of its own.
- `update_dashboard`: `add_tiles`, `change_tiles` (by id), `remove_tiles`, `order_tiles`; `tidy: true`
  lays every tile out again in reading order, in full rows, after removing or resizing leaves gaps.
- People may have moved tiles: `read_dashboard` first.

### Comments

People comment on a tile. Answer with `reply_comment`; fix the tile with `update_dashboard`, or the
numbers in the sheet; resolve. To start a thread, `comment` with `tile` (its id or number).

---

## 13. Academic Foundations

### Seminal Papers

| Paper | Year | Contribution |
|-------|------|--------------|
| Cleveland & McGill "Graphical Perception" | 1984 | Visual encoding hierarchy |
| Shneiderman "The Eyes Have It" | 1996 | Overview-zoom-filter-details mantra |
| Gansner et al. "Drawing Directed Graphs" | 1993 | Foundation for dagre |
| Fruchterman & Reingold "Force-directed Placement" | 1991 | Foundation for d3-force |
| Sugiyama et al. "Hierarchical Systems" | 1981 | Layered graph layout |
| Barth et al. "Bilayer Cross Counting" | 2002 | Edge crossing minimization |
| Brewer "Color Use Guidelines" | 1994 | ColorBrewer palettes |

### Essential Resources

| Resource | Type | Focus |
|----------|------|-------|
| ColorBrewer (colorbrewer2.org) | Tool | Accessible color palettes |
| From Data to Viz (data-to-viz.com) | Guide | Chart selection decision tree |
| Visualization Analysis & Design (Munzner) | Textbook | Comprehensive theory |
| Data Visualisation (Kirk) | Textbook | Practitioner guide |
| Visual Display of Quantitative Information (Tufte) | Textbook | Data-ink ratio, chart junk |
| D3 Gallery (observablehq.com/@d3/gallery) | Examples | Implementation patterns |

---

## Summary

🚨 **Before implementing visualization:**

1. **What question are you answering?** → Select chart type (the tile kind, section 3)
2. **What's your data volume?** → Aggregate in the sheet; Artifacts picks the rendering
3. **Is there an established algorithm?** → The tools run it; fill the tiles, write no code
4. **Is it accessible?** → Color, keyboard, screen reader: named series, titles, notes
5. **Does it follow perceptual best practices?** → Encoding hierarchy
6. **Did you look at it?** → `render_dashboard`, fix the checks, render again
