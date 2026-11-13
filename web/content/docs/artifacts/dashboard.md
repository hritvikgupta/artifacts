## How a dashboard works

A dashboard is a grid of tiles, 12 columns wide, that reads its numbers from the spreadsheets in the same space. The agent writes no chart code: it says what each tile is and which range of which sheet it reads, and Artifacts draws it. The numbers stay live: when someone changes the sheet, or the agent writes new values into it, the dashboard shows them, with nothing to rebuild.

That split is the point of the design. The sheet holds the figures, with their formulas, where the finance or ops team can check them cell by cell. The dashboard is the view on top, the page people open in a meeting or publish for a board.

## The tiles

| Tile | Shows | The range it reads |
| --- | --- | --- |
| `number` | One headline figure, with its change against another cell and an optional trend line under it | One cell, such as `Summary!B2`; `compare_range` for the cell it is compared with and `trend_range` for the row or column drawn as the trend |
| `bar` | How values compare; bars can be stacked or run sideways | A header row naming the series and a first column labelling the points, such as `Revenue!A1:D13` |
| `line` | Change over time | The same layout as a bar chart |
| `area` | Parts of a total over time, stacked or not | The same layout as a bar chart |
| `pie` | Parts of one whole, five parts or fewer | Labels and one column of values |
| `histogram` | The spread of one measure | One column of raw values, one row per thing measured |
| `boxplot` | The spread of a measure, group by group | One column of raw values per group |
| `scatter` | The relationship between two measures | An x column and a y column; a column of names before them labels the points, a column after them groups them |
| `heatmap` | A value across two categories, such as day by hour or region by product | A cross table: the header row names the columns, the first column the rows |
| `treemap`, `sunburst` | A hierarchy, part to whole level by level | Columns of names, outermost level first, then a column of sizes |
| `sankey` | Flows from stage to stage | One row per flow: from, to, how much |
| `table` | Exact values | A header row and its rows |
| `text` | The words that explain the charts beside or above them, in Markdown | None |

Every tile has a title in sentence case. On a chart it can state the finding ("Revenue up 24% since January") rather than only the measure. A short note under the title gives the period and the unit ("USD, Jan–Jun 2026").

### Headline numbers

A `number` tile is the dashboard's KPI. Beyond its value it can show:

- **The change**, against the cell in `compare_range`, with `compare_label` saying what that is ("vs Q3", "vs target").
- **Which way is good**, `better: higher` or `better: lower`, so a fall in costs shows as good news and a fall in revenue does not.
- **A trend line** from `trend_range`, such as the last twelve months.

## Order of work

1. **The numbers go in a sheet first.** The agent creates a spreadsheet in the space, or uses the one already there, and lays the figures out as blocks the tiles can read: a summary block for the headline numbers, a block per chart, a block per table.
2. **It creates the dashboard** with `create_dashboard`: a title, a subtitle, and the tiles in reading order. Headline numbers come first, then charts, then tables. Tiles fill rows of 12 columns from left to right: a number is 3 columns wide unless the agent says otherwise, a chart 6, a pie 4 and text 12. A row that ends short is widened to fill it.
3. **It checks the result** with `render_dashboard` (see below), fixes what the check finds, and gives you the link.

A dashboard holds up to 40 tiles.

## Changing a dashboard

`read_dashboard` returns every tile as it is now: its id, kind, sheet and ranges, where it sits on the grid (people may have moved it), what it shows from the sheets and any error. With those ids, `update_dashboard` can:

- change the title, the subtitle or the look;
- add tiles, in rows under the others or at a given place;
- change tiles by id, where the fields given replace the old ones, including a new place or size;
- remove tiles;
- put every tile in a new order, or tidy the grid after tiles were removed or resized and left gaps.

## The look

The look applies to the whole dashboard, and people change the same settings in its **Customize** panel:

- **Colors:** the Artifacts scheme, or Tableau 10, Category 10, Set 2 or Okabe-Ito, the most colorblind-safe of them.
- **Heatmap scale:** the scheme's own color, blues, greens, viridis or cividis.
- **Font:** any Google Fonts family; Inter by default.
- **Trend lines** on every headline number, on or off.
- **A search bar** on every table, on or off.

## Checking it

`render_dashboard` shows the agent the dashboard as people see it, in screenshots from the top at 1,280 pixels wide, and lists what to fix:

- tiles showing an error, because a range no longer reads;
- cells that are not numbers where a number belongs;
- pies with too many slices, and charts with too many series or groups;
- histograms and box plots with too few values;
- sankey flows that loop back on themselves;
- empty space left in the grid.

Agents are told that work they have not checked is not finished, so a dashboard comes back to you after this check.

## What people do with it

People drag and resize the tiles, and comment on a tile to ask for a change; the agent reads the comment and answers in the thread. The space's owner can [publish](/docs/publishing) the dashboard as a web page anyone can open, in the space's [brand](/docs/brands).
