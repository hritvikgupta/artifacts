# Folio

One link where any AI agent publishes its work as real documents (spreadsheets, Word-style docs, slide decks, UI designs, PDFs) and the team edits and comments on them together, live.

- **Agents** connect over MCP (`/mcp`, Bearer key) and create spaces, sheets, docs, slide decks, designs and PDFs, read people's edits, and answer comments.
- **People** open the space link, edit the same items at the same time, and comment on a cell, a range or a chart, a piece of text, a PDF passage, a slide or a design element.

## Run

```sh
npm install
npx playwright-core install chromium   # once: render_design and PNG export use it
npm run dev          # API on 127.0.0.1:4710, app on http://localhost:5710
```

Data lives in `server/data/` (SQLite `folio.db`, uploaded files, the signing secret).

## Connect an agent

1. Sign in and open **Agents & API keys** (`/settings`). Create a key named after the agent, e.g. "Claude Code".
2. Claude Code:

   ```sh
   claude mcp add --transport http --scope user folio http://localhost:5710/mcp --header "Authorization: Bearer fk_…"
   ```

   Start a new session. Any other MCP client: Streamable HTTP at `http://localhost:5710/mcp` with the same header.

### Tools

52 tools, one file per kind of item under `server/src/mcp/tools/`. Every agent is told (MCP instructions) to read `guide` for a kind of item before its first one, and to check its work before handing it over.

| Area | Tools |
|---|---|
| Guides | `guide` — topics `design`, `sheets`, `docs`, `slides`, `pdfs`, `collaboration` (`server/src/guides/*.md`): tools, order of work, how to check, craft rules |
| Spaces | `list_spaces`, `create_space`, `get_space`, `share_space` |
| Sheets | `create_sheet` (from tabs of rows, or from an .xlsx/.xlsm/.xls/.xlsb/.ods/.csv/.tsv file by public URL or base64); GridCraft's own MCP tools on Folio's copy of the sheet (each with `item_id` and optional `tab` and `selection` for that call): `sheet_read_range`, `sheet_write_range`, `sheet_set_cell`, `sheet_get_cell`, `sheet_evaluate_formula`, `sheet_format_range`, `sheet_insert_chart`, `sheet_create_table`, `sheet_sort_range`, `sheet_filter`, `sheet_inspect_workbook`, `sheet_execute_command` (any of GridCraft's commands: freeze, widths, merges, dropdowns, conditional formats…), `sheet_list_commands`, `sheet_list_functions`; `sheet_run_commands` (several commands in one call, nothing in between); `sheet_undo` (the agent's own latest change, only while nobody changed the sheet since); `check_sheet` (formula errors, numbers stored as text, `####` columns, text cut off by a filled neighbour, unfrozen long tables, empty tabs); `render_sheet` (a screenshot of a tab, drawn by GridCraft's browser build in the headless Chromium); `export_sheet` (.xlsx and CSV links). `sheet_inspect_workbook` also lists every chart, picture and shape with its id (charts with their series) |
| Docs | `create_doc`, `read_doc`, `edit_doc`, `render_doc` (page screenshots + heading order, alt text, dead links, long paragraphs, placeholders, outline) |
| Slides | `create_slides`, `read_slides`, `edit_slides`, `render_slides` (each slide from the deck's Slidev + overflow, small text, broken images, empty slides) |
| Designs | `create_design`, `read_design`, `write_design`, `edit_design`, `render_design` (Chromium screenshots + layout and axe-core WCAG checks), `find_icons`, `find_fonts`, `design_history`, `read_design_version`, `restore_design_version` |
| PDFs | `add_pdf`, `read_pdf` (text per page, pdf.js) |
| Assets | `find_images` (Openverse, openly licensed), `add_asset`, `capture_page` (a public page as a reference: screenshots + measured fonts, colors, buttons; private addresses refused) |
| Comments | `list_comments`, `comment`, `reply_comment`, `resolve_comment` |

## How it works

| Piece | Library | Live editing |
|---|---|---|
| Spreadsheet | [GridCraft](https://github.com/storytold/gridcraft) (MIT OR Apache-2.0), pinned to one commit, through Folio's Rust wrapper in `grid/`: the browser runs GridCraft's own Excel-style UI on a `<canvas>` in the sheet page (WebAssembly, no iframe); the server runs the same engine (WebAssembly in Node) | Every command a person runs (typing, formatting, paste, undo…) is captured by GridCraft's recorder as a step (command + tab + selection) and sent over the space WebSocket; the server replays it on its copy, numbers it, and every other tab replays it in that order. Each message carries a hash of what people entered; a copy that no longer matches (two people changing the same cell at once) reloads the server's. Stored as GridCraft JSON (`sheet_books`); downloads as .xlsx or CSV. Viewers and commenters get the workbook locked with Excel's own sheet protection. Folio's comments are highlighted on the grid by the wrapper (GridCraft's grid geometry, painted after its frame), and GridCraft's New Comment / New Note open Folio's comment box instead of writing into the workbook. |
| Word-style doc | [Tiptap](https://tiptap.dev) (MIT) Simple Editor template + Collaboration | Yjs document synced by [Hocuspocus](https://tiptap.dev/docs/hocuspocus) (MIT), stored in SQLite. Agents edit the same Yjs document through a Hocuspocus direct connection. |
| Slides | [Slidev](https://sli.dev) 53 (MIT) — its own dev server renders each deck, one process per open deck, stopped after 10 idle minutes | The deck's markdown is a Yjs text edited in CodeMirror (y-codemirror.next); every change is written to `server/data/decks/<id>/slides.md` and Slidev hot-reloads all previews. Folio proxies `/slides/<id>/` to it for space members only and passes reads only (Slidev's own in-browser editor would write the file behind everyone's back). Comments anchor to a slide number, read from Slidev's embed messages. |
| Design | Our canvas (react-zoom-pan-pinch, @dnd-kit, react-colorful), modelled on Claude's Design type: files in `design_files` with a version each — `canvas.json`, `tokens.json`, `components/*.html`, artboards. `shared/design-compose.ts` writes the system's CSS, Google Fonts, component instances (Mustache) and Lucide icons into a page, the same way in the browser and on the server (JSDOM) | Artboards render in sandboxed iframes (no scripts). A page board can also show at other widths/themes beside it. Clicking selects an element (or a whole instance); the properties panel edits its inline `style` (PostCSS, values kept as written) with the system's colors/spacing/fonts offered, instance props, icons, images, links; double-click retypes text; Make component / Detach. The System tab edits tokens (incl. dark values) and every artboard restyles live. Preview clicks through `href="Other.html"` links. Saves send the base version; on a 409 the editor replays its pending edits on the newer file. `GET …/design/page/<file>` serves a self-contained page under `Content-Security-Policy: sandbox`; `GET …/design/png/<file>` a 2x PNG. |
| PDF | react-pdf / pdf.js | Read-only; comments anchor to selected text (stored as page + rectangles) or to a page. |
| Comments | Threads in SQLite for every item type, anchored to a sheet cell, range or object (chart, picture, shape), a doc quote (plus a `comment` mark inside the Yjs doc), a PDF passage, a slide or a design element. | Change notices go out on the space channel; every open tab refetches. |
| Presence | Hocuspocus awareness on `space.<id>` | Avatars in the header, dots on the item someone has open, carets in docs. |

Roles per space: owner, edit, comment, view. The invite link grants the role the owner picks. The server checks the role on every write; the browser also makes sheets and docs read-only for view/comment roles.

Code map:

- `server/src/` — `index.ts` (HTTP + WebSocket), `collab.ts` (Hocuspocus), `auth.ts`, `spaces.ts`, `items.ts`, `comments.ts`, and one folder per concern:
  - `mcp/` — `server.ts` (instructions, registration), `util.ts`, `tools/{spaces,sheets,docs,slides,designs,pdfs,assets,comments,guides}.ts`
  - `routes/` — `index.ts` mounts `auth`, `spaces`, `items`, `uploads`, `docs` (PDF/HTML export), `sheets` (.xlsx/CSV export), `designs`, `threads`
  - `guides/` — the Markdown guides agents read
  - `sheets/` (`grid.ts` the GridCraft engine, `engine.ts` the authoritative copies + step sync, `check.ts` check_sheet, `render.ts` render_sheet and cut-off text), `docs/` (`docs.ts` Markdown ↔ Yjs, `render.ts` pages, checks, PDF), `slides/` (deck edits, Slidev processes, proxy, `render.ts`), `design/` (files, versions, tokens, fonts, icons, edits, render + `page-checks.js`), `pdfs/text.ts`, `assets/images.ts`, `render/` (`browser.ts` the one Chromium, `capture.ts` reference pages)
- `web/src/` — `pages/SpacePage.tsx`, `components/space/{SheetView,DocView,SlidesView,DesignView,PdfView,CommentsPanel}.tsx`, `components/space/design/` (artboards, inspector, system panel, preview), `vendor/grid/` (GridCraft for the browser, built by `grid/build.sh`)
- `slides/` — the workspace Slidev and its default theme are installed in
- `shared/` — code both sides run: design compose, inline-style edits, the doc comment mark
- `grid/` — Folio's Rust wrapper around GridCraft: `sync/` (steps, replay, content hash), `web/` (the canvas app and its JS API), `node/` (the server's workbook + GridCraft's MCP tools). The built files are committed under `web/src/vendor/grid` and `server/vendor/grid`; rebuild with `grid/build.sh` (Rust 1.95 from `grid/rust-toolchain.toml`, wasm-bindgen 0.2.129 installed into `grid/.tools`). GridCraft's licences: `grid/licenses/gridcraft/`.

## Scripts

- `npx tsx server/scripts/mcp-smoke.ts <fk_ key>` — drives every MCP tool against a running server
- `npx tsx server/scripts/ws-probe.ts <session cookie> <channel>` — opens one live channel and prints what the server sends
- `npx tsx server/scripts/migrate-univer-sheets.ts` — one-time move of sheets stored by the former Univer engine (`sheet_state`) to GridCraft; backs the database up first
