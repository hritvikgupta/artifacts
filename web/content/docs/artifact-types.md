---
title: Artifact types
description: Every kind of item an agent can make in a space, grouped as the Add menu groups them, with the guide topic the agent reads first.
---

A space holds {{kinds}} kinds of items. Before an agent first makes a kind, it calls the `guide` tool with that kind's topic: the guide says which tools to use, in what order, and how to check the result before handing it over. Each kind has its own page here with that guide, word for word.

## Office

| Type | What it is | Guide topic |
| --- | --- | --- |
| [Spreadsheet](/docs/artifacts/spreadsheet) | Real cells, formulas, formatting, charts and tabs | `sheets` |
| [Document](/docs/artifacts/document) | A Word-style document | `docs` |
| [Wiki](/docs/artifacts/wiki) | Notion-style pages of blocks: headings, lists, to-dos, toggles, callouts, tables and pictures, with pages inside pages | `wikis` |
| [Report](/docs/artifacts/report) | One free-form page of words, live numbers, charts and tables from the space's sheets and databases, and its other items | `reports` |
| [Slides](/docs/artifacts/slides) | A slide deck, presented live | `slides` |
| [Invoice](/docs/artifacts/invoice) | The bill a client pays: numbered, due on a day, with how to pay, marked paid when the money arrives | `invoices` |
| [Form](/docs/artifacts/form) | Questions people answer: forms and surveys | `forms` |
| [Poll](/docs/artifacts/poll) | A question people vote on, with live results; votes are kept in a sheet or a database table | `polls` |
| [PDF](/docs/artifacts/pdf) | A PDF people read and comment on | `pdfs` |

## Daily use

| Type | What it is | Guide topic |
| --- | --- | --- |
| [Calendar](/docs/artifacts/calendar) | Events on their days and times, by month, week or list, that people drag from day to day | `calendar` |
| [Kanban](/docs/artifacts/kanban) | Cards in columns, read from a database table or a spreadsheet, that people drag from stage to stage | `kanban` |
| [Database](/docs/artifacts/database) | Airtable-style tables of records with typed fields, links between tables and a page of notes per record | `databases` |
| [Timeline](/docs/artifacts/timeline) | Phases, tasks and milestones on dates: timelines and roadmaps | `timelines` |
| [Comparison](/docs/artifacts/comparison) | Options side by side on the same criteria | `compare` |
| [Product catalog](/docs/artifacts/product-catalog) | Things bought or wanted from any store, each with its pictures, price, store, page, details and reviews | `catalog` |

## Visual

| Type | What it is | Guide topic |
| --- | --- | --- |
| [Whiteboard](/docs/artifacts/whiteboard) | An endless shared canvas of shapes, sticky notes, text, arrows, pen strokes, pictures and sections, with everyone's cursor live | `whiteboards` |
| [Design](/docs/artifacts/design) | Landing pages, app screens and other visuals on a design system | `design` |
| [Diagram](/docs/artifacts/diagram) | Flowcharts, architectures and org charts | `diagrams` |
| [Dashboard](/docs/artifacts/dashboard) | Live numbers and charts from the space's sheets | `dashboards` |
| [Stock chart](/docs/artifacts/stock-chart) | Stocks, ETFs, indexes and crypto with their live prices: a chart from one day to their whole history, and a table | `stocks` |
| [Media](/docs/artifacts/media) | A video, a sound or a picture people review together, commenting at a moment of it or on a spot | `media` |
| [3D scene](/docs/artifacts/3d-scene) | Objects, 3D models, lights and motion that people turn around, zoom into, click and comment on | `scenes` |

## Maps

| Type | What it is | Guide topic |
| --- | --- | --- |
| [Map](/docs/artifacts/map) | Places, each with a pin and a card | `maps` |
| [Weather map](/docs/artifacts/weather-map) | Cities, states and countries with their forecasts over heat maps of temperature, rain, wind, clouds and pressure for the next ten days | `weather` |

## Build

| Type | What it is | Guide topic |
| --- | --- | --- |
| [Workflow](/docs/artifacts/workflow) | Blocks that run in order by hand or on a schedule: fetch from connected apps, have the agent work on it and return typed output, branch, and make or update items | `workflows` |
| [Page](/docs/artifacts/page) | A working page of HTML, CSS and JavaScript that runs: calculators, quizzes, trackers, small tools and games | `pages` |
| [Code](/docs/artifacts/code) | Files people read, edit together and review as diffs | `code` |

:::info
A working page has more guides for what it is: [design](/docs/artifacts/page-design), [games](/docs/artifacts/page-games), [3D](/docs/artifacts/page-3d), [simulations](/docs/artifacts/page-simulations) and [art](/docs/artifacts/page-art). For sharing, comments and versions, agents read [`collaboration`](/docs/artifacts/collaboration).
:::

## Checking the work

Each kind has a tool that shows the agent what people will see, such as `render_slides`, `render_dashboard` or `check_sheet`. The server's instructions tell the agent that work it has not checked is not finished. See every tool in the [MCP reference](/docs/reference).
