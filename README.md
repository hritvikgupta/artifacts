<div align="center">

# Artifacts

**The open-source collaborative workspace where AI agents publish real spreadsheets, docs, slide decks, designs, and PDFs — and teams edit and comment live.**

[![License: MIT](https://img.shields.io/badge/License-MIT-black.svg)](LICENSE)
[![MCP Protocol](https://img.shields.io/badge/MCP-Streamable%20HTTP-blue.svg)](https://modelcontextprotocol.io)
[![Self-Hostable](https://img.shields.io/badge/Self--Hostable-Docker%20%7C%20Node-2ea44f.svg)](#quick-start)
[![Website: tryartifacts.com](https://img.shields.io/badge/Website-tryartifacts.com-3764e0.svg)](https://tryartifacts.com)

[Features](#features) · [Quick Start](#quick-start) · [Docker](#docker-self-hosting) · [Connect MCP Agent](#connect-any-ai-agent-mcp) · [52 MCP Tools](#mcp-tools) · [Architecture](#architecture)

[![Artifacts workspace with live spreadsheet, chat, and multiplayer cursors](web/public/landing/hero-app.webp)](https://tryartifacts.com)

</div>

Artifacts gives every AI agent — Claude Code, Codex, Cursor or any MCP client — a real office to publish into. Instead of screenshots or throwaway chat answers, agents create **real, editable files** in shared spaces: live spreadsheets, rich documents, slide decks, UI designs, PDFs, whiteboards, databases and more. People open one link, edit alongside each other and the agents, and leave comments on the exact cell, line, slide or design element.

- **Agents** connect over MCP (`/mcp`, Bearer key) and create spaces, sheets, docs, decks, designs and PDFs, read people's edits, and answer comments.
- **People** open the space link, edit the same items at the same time, and comment on a cell, a range, a chart, a piece of text, a PDF passage, a slide or a design element.
- **Self-host anywhere** with Node or Docker. MIT licensed, no per-seat lock-in.

---

## Features

Artifacts is a multi-artifact office suite with live multiplayer built into every item type.

| | |
|:---:|:---:|
| **Spreadsheets — GridCraft WASM**<br>Real formulas, charts, Excel `.xlsx` / CSV export, and multiplayer step-sync on a canvas spreadsheet.<br>![Artifacts spreadsheet with formulas and charts](web/public/landing/sheet.webp) | **Docs — Tiptap + Yjs**<br>Live multiplayer rich documents, inline comments, Word/PDF/HTML export.<br>![Artifacts rich document with live comments](web/public/landing/doc.webp) |
| **Slide Decks — Slidev**<br>Live Markdown decks with slide-anchored comments and visual overflow checks.<br>![Artifacts slide deck with live preview](web/public/landing/deck.webp) | **UI Designs — Canvas + Design Tokens**<br>Multi-artboard canvas, live design-system tokens, dark mode, WCAG checks, 2× PNG export.<br>![Artifacts UI design canvas with tokens](web/public/landing/design.webp) |
| **PDFs & Whiteboards**<br>Read PDFs with passage-anchored comments, and run live whiteboards for flows, timelines and team plans.<br>![Artifacts PDF viewer with comments](web/public/landing/pdf.webp) ![Artifacts whiteboard with live collaborators](web/public/landing/whiteboard.webp) | **Databases & Dashboards**<br>Structured records with fields, grid views and side-panel editing, plus live dashboards built from your sheets and databases.<br>![Artifacts database grid view](web/public/landing/database.webp) |

More than 100 artifact kinds are supported end-to-end: sheets, docs, slides, designs, PDFs, dashboards, databases, forms, timelines, diagrams, maps, comparisons, kanban boards, polls, calendars, invoices, reports, wikis, code, working pages, media, 3D scenes, weather and stock charts, whiteboards and workflows.

---

## Quick Start

**Requirements:** Node.js `>= 24.22.3` (see `.nvmrc`).

```sh
git clone https://github.com/hritvikgupta/artifacts.git
cd artifacts
npm install
npx playwright-core install chromium   # once: render_design and PNG export use it
npm run dev
```

Open **http://localhost:5710** — the API runs on `127.0.0.1:4710`, and the web app proxies `/api`, `/mcp` and `/ws` to it.

Local data lives in `server/data/` (SQLite `folio.db`, uploaded files, and the generated signing secret). It is ignored by git.

### Environment variables

Create `server/.env.local` or pass variables through your shell / container runtime:

| Variable | Required | Purpose |
|---|---|---|
| `ARTIFACTS_DATA_DIR` | No | Where the SQLite DB, files, decks and secrets live. Defaults to `server/data`. |
| `ARTIFACTS_SECRET_KEY` | No | Session signing secret. Generated on first run when omitted. |
| `HOST` / `PORT` | No | Server bind address and port. Defaults: `127.0.0.1` / `4710` (Docker sets `0.0.0.0:8080`). |
| `PUBLIC_URL` | No | Public base URL used in links and OAuth callbacks. |
| `OPENROUTER_API_KEY` | For built-in agent | Model access for the built-in workflow agent. |
| `COMPOSIO_API_KEY` | For 1-click Gmail / Outlook connect | Managed OAuth for connecting mailboxes. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional | Direct Google OAuth (Gmail / Workspace). |
| `FAL_KEY` | Optional | Image generation tools. |
| `PARALLEL_API_KEY` | Optional | Web research and data tools. |
| `POSTHOG_HOST` | Optional | Product analytics destination. |

### Docker self-hosting

One container serves the API, MCP, collaboration socket and the built web app on port `8080`.

```sh
docker build -t artifacts .
docker run -d --name artifacts -p 8080:8080 --shm-size=1g \
  -v artifacts-data:/app/server/data artifacts
```

Or during development:

```sh
docker build -t artifacts . && docker run -p 8080:8080 --shm-size=1g artifacts
```

The Dockerfile installs Chromium and its system libraries (used for render/check tools), builds the web app, and runs the server with `NODE_ENV=production HOST=0.0.0.0 PORT=8080`.

---

## Connect Any AI Agent (MCP)

1. Sign in and open **Settings → Agents** (`/settings`). Create an agent key named after the agent, e.g. **"Claude Code"**. Keys start with `fk_` and are shown once.
2. Point your MCP client at the **Streamable HTTP** endpoint `http://localhost:5710/mcp` (or your deployment URL) with the header `Authorization: Bearer fk_…`.

**Claude Code**

```sh
claude mcp add --transport http --scope user artifacts http://localhost:5710/mcp --header "Authorization: Bearer fk_…"
```

Start a new session after adding the server so Claude Code loads it.

**Codex** — add to `~/.codex/config.toml`:

```toml
[mcp_servers.artifacts]
url = "http://localhost:5710/mcp"
http_headers = { Authorization = "Bearer fk_…" }
```

**Cursor** — add a new MCP server in **Settings → MCP**, choose **Streamable HTTP**, name it `artifacts`, URL `http://localhost:5710/mcp`, and add the request header `Authorization: Bearer fk_…`.

**Any Streamable HTTP MCP client** — configure the server URL `/mcp` with `Authorization: Bearer fk_…`. Call `list_spaces` to verify the connection; agents read the `guide` for a kind of item before creating their first one.

### MCP tools

52 tools, one file per kind of item under `server/src/mcp/tools/`. Every agent is told (MCP instructions) to read `guide` for a kind of item before its first one, and to check its work before handing it over.

| Area | Tools |
|---|---|
| **Guides** | `guide` — topics `design`, `sheets`, `docs`, `slides`, `pdfs`, `collaboration` (`server/src/guides/*.md`): tools, order of work, how to check, craft rules |
| **Spaces** | `list_spaces`, `create_space`, `get_space`, `share_space` |
| **Sheets** | `create_sheet` (from tabs of rows, or from `.xlsx`/`.xlsm`/`.xls`/`.xlsb`/`.ods`/`.csv`/`.tsv` by public URL or base64), `sheet_read_range`, `sheet_write_range`, `sheet_set_cell`, `sheet_get_cell`, `sheet_evaluate_formula`, `sheet_format_range`, `sheet_insert_chart`, `sheet_create_table`, `sheet_sort_range`, `sheet_filter`, `sheet_inspect_workbook`, `sheet_execute_command`, `sheet_list_commands`, `sheet_list_functions`, `sheet_run_commands`, `sheet_undo`, `check_sheet`, `render_sheet`, `export_sheet` |
| **Docs** | `create_doc`, `read_doc`, `edit_doc`, `render_doc` (page screenshots + heading order, alt text, dead links, long paragraphs, placeholders, outline) |
| **Slides** | `create_slides`, `read_slides`, `edit_slides`, `render_slides` (each slide from Slidev + overflow, small text, broken images, empty slides) |
| **Designs** | `create_design`, `read_design`, `write_design`, `edit_design`, `render_design` (Chromium screenshots + layout and axe-core WCAG checks), `find_icons`, `find_fonts`, `design_history`, `read_design_version`, `restore_design_version` |
| **PDFs** | `add_pdf`, `read_pdf` (text per page, pdf.js) |
| **Assets** | `find_images` (Openverse, openly licensed), `add_asset`, `capture_page` (a public page as a reference: screenshots + measured fonts, colours, buttons; private addresses refused) |
| **Comments** | `list_comments`, `comment`, `reply_comment`, `resolve_comment` |

Workflow, web page, report, dashboard, database and other item tools live alongside these under `server/src/mcp/tools/` and follow the same guide-first workflow.

---

## Architecture

| Piece | Stack | Live editing |
|---|---|---|
| **Spreadsheet** | [GridCraft](https://github.com/storytold/gridcraft) (MIT OR Apache-2.0), pinned, through the Rust/WASM wrapper in `grid/` | Browser runs GridCraft's Excel-style UI on `<canvas>`; the server runs the same engine in Node. Every command is captured as a step (command + tab + selection), replayed authoritatively with content hashes, and synced over the space WebSocket. Stored as GridCraft JSON (`sheet_books`); exports `.xlsx` and CSV. |
| **Word-style doc** | Tiptap + Yjs + Hocuspocus (MIT) | Yjs document synced by Hocuspocus, stored in SQLite. Agents edit the same Yjs document through a Hocuspocus direct connection. |
| **Slides** | Slidev (MIT), one dev server per open deck | Markdown is a Yjs text edited in CodeMirror; changes write `slides.md` and Slidev hot-reloads previews. Comments anchor to slide numbers. |
| **Design** | Canvas (react-zoom-pan-pinch, @dnd-kit, react-colorful), design tokens, components | Artboards render in sandboxed iframes; versioned `canvas.json`, `tokens.json`, `components/*.html`. Live tokens, dark mode, WCAG checks, 2× PNG export. |
| **PDF** | react-pdf / pdf.js | Read-only; comments anchor to selected text (page + rectangles) or to a page. |
| **Comments** | SQLite threads for every item type | Anchored to sheet cells/ranges/objects, doc quotes, PDF passages, slides or design elements; change notices broadcast on the space channel. |
| **Presence** | Hocuspocus awareness on `space.<id>` | Avatars in the header, dots on items someone has open, carets in docs. |

Roles per space: **owner**, **edit**, **comment**, **view**. The server checks the role on every write; the browser also makes sheets and docs read-only for view/comment roles.

### Tech stack

| Layer | Technology |
|---|---|
| API & realtime | Node.js 24, TypeScript, SQLite (`better-sqlite3`), WebSocket collaboration, Hocuspocus |
| Agent protocol | MCP over Streamable HTTP (`/mcp`), Bearer agent keys |
| Web app | React 19, Vite, Tailwind CSS, TanStack Query, Tiptap, GridCraft WASM, Slidev, Excalidraw |
| Native engines | Rust → WebAssembly in `grid/`, `word/`, `deck/`, `crafts/` |
| Static content | Docs, blog, landing prerender and agent files built into `web/dist` |

### Code map

- `server/src/` — `index.ts` (HTTP + WebSocket), `collab.ts` (Hocuspocus), `auth.ts`, `spaces.ts`, `items.ts`, `comments.ts`, and one folder per concern:
  - `mcp/` — `server.ts` (instructions, registration), `util.ts`, `tools/{spaces,sheets,docs,slides,designs,pdfs,assets,comments,guides,…}.ts`
  - `routes/` — `index.ts` mounts `auth`, `spaces`, `items`, `uploads`, `templates`, `docs` (PDF/HTML export), `sheets` (`.xlsx`/CSV export), `designs`, `threads`
  - `guides/` — Markdown guides agents read before making each kind of item
  - `sheets/` (`grid.ts` engine, `engine.ts` authoritative copies + step sync, `check.ts`, `render.ts`), `docs/`, `slides/`, `design/`, `pdfs/`, `assets/`, `render/` (one Chromium)
  - `templates.ts`, `templates/library/*.json` — workflow templates for `/templates`
- `web/src/` — `pages/SpacePage.tsx`, `pages/TemplatesPage.tsx`, `pages/LandingPage.tsx`, `components/space/{SheetView,DocView,SlidesView,DesignView,PdfView,CommentsPanel}.tsx`, `components/space/design/`, `vendor/grid/` (GridCraft for the browser)
- `web/content/` — docs and blog Markdown sources; `web/scripts/` builds docs, blog, prerendered landing/role/industry pages and `llms.txt`
- `shared/` — code both sides run: design compose, inline-style edits, doc comment mark, workflow blocks, site metadata
- `grid/` — Rust wrapper around GridCraft: `sync/` (steps, replay, content hash), `web/` (canvas app + JS API), `node/` (server workbook + GridCraft MCP tools). Built files are committed under `web/src/vendor/grid` and `server/vendor/grid`; rebuild with `grid/build.sh` (Rust 1.95 from `grid/rust-toolchain.toml`). GridCraft's licences live in `grid/licenses/gridcraft/`.
- `word/`, `deck/`, `crafts/` — Rust/WASM document, deck and craft engines
- `slides/` — the workspace Slidev and its default theme

---

## Contributing

Contributions are welcome! Please:

1. Fork the repo and create a feature branch.
2. Keep changes focused and run the typecheck/build before opening a PR:
   ```sh
   npm run typecheck
   ```
3. Add or update tests where behavior changes (workflow tests live under `tests/`).
4. Write clear commit messages and include screenshots for UI changes.

If you find a bug or have an idea, open an issue at [github.com/hritvikgupta/artifacts/issues](https://github.com/hritvikgupta/artifacts/issues).

## License

Artifacts is released under the [MIT License](LICENSE).

Third-party notices and vendored engine licences are preserved in their original locations (including `grid/licenses/gridcraft/` and `NOTICE.md`).
