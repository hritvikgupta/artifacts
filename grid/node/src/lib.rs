//! GridCraft's engine on Folio's server (Node, through wasm-bindgen): the copy of a workbook every
//! browser syncs to, and the agents' spreadsheet tools, which are GridCraft's own MCP tools
//! (`gridcraft_mcp::tools`) run against this copy.
//!
//! Every change returns the steps it made (GridCraft's recorder), so the server can pass them to
//! the open sheet pages, and the content hash after it.

use folio_grid_sync::{self as sync, Step};
use gridcraft_mcp::{Headless, call_tool, tool_definitions};
use serde_json::{Value, json};
use wasm_bindgen::prelude::*;

#[wasm_bindgen(start)]
fn start() {
    console_error_panic_hook::set_once();
}

#[wasm_bindgen]
pub struct Book {
    backend: Headless,
}

fn err(e: impl std::fmt::Display) -> JsError {
    JsError::new(&e.to_string())
}

fn parse<T: serde::de::DeserializeOwned>(json: &str, what: &str) -> Result<T, JsError> {
    serde_json::from_str(json).map_err(|e| JsError::new(&format!("{what}: {e}")))
}

#[wasm_bindgen]
impl Book {
    /// An empty workbook with one tab.
    pub fn blank(title: &str) -> Book {
        Book { backend: Headless::with_session(sync::blank(title)) }
    }

    /// A workbook read from an XLSX file.
    #[wasm_bindgen(js_name = fromXlsx)]
    pub fn from_xlsx(bytes: &[u8], title: &str) -> Result<Book, JsError> {
        Ok(Book { backend: Headless::with_session(sync::open(bytes, title).map_err(err)?) })
    }

    /// A workbook read from a file someone brought: the format follows `name`'s extension (.xlsx,
    /// .xlsm, .xls, .xlsb, .ods, .csv, .tsv, .txt).
    #[wasm_bindgen(js_name = fromFile)]
    pub fn from_file(bytes: &[u8], name: &str, title: &str) -> Result<Book, JsError> {
        Ok(Book { backend: Headless::with_session(sync::open_file(bytes, name, title).map_err(err)?) })
    }

    /// GridCraft's JSON of the workbook, an exact copy for a browser to load.
    #[wasm_bindgen(js_name = toJson)]
    pub fn to_json(&self) -> Result<Vec<u8>, JsError> {
        sync::save_json(&self.backend.session).map_err(err)
    }

    /// A workbook read from GridCraft's JSON or an XLSX file.
    #[wasm_bindgen(js_name = fromBytes)]
    pub fn from_bytes(bytes: &[u8], title: &str) -> Result<Book, JsError> {
        Ok(Book { backend: Headless::with_session(sync::open(bytes, title).map_err(err)?) })
    }

    #[wasm_bindgen(js_name = toXlsx)]
    pub fn to_xlsx(&self) -> Result<Vec<u8>, JsError> {
        sync::save(&self.backend.session).map_err(err)
    }

    /// One tab as CSV, its cells as they are displayed (the first tab when `sheet` is not given).
    #[wasm_bindgen(js_name = toCsv)]
    pub fn to_csv(&self, sheet: Option<String>) -> Result<Vec<u8>, JsError> {
        let doc = self.backend.session.doc().map_err(err)?;
        let wb = (*doc.wb).clone();
        let index = match sheet {
            Some(name) => wb.sheet_index(&name).ok_or_else(|| JsError::new(&format!("no tab named {name:?}")))?,
            None => 0,
        };
        wb.set_active_sheet(index);
        gridcraft_engine::io::save_bytes(&wb, "sheet.csv").map_err(err)
    }

    /// One tab as a web page (GridCraft's Save as Web Page): its cells as displayed, with their
    /// formatting, and its pictures and charts at their anchors.
    #[wasm_bindgen(js_name = toHtml)]
    pub fn to_html(&self, sheet: String) -> Result<String, JsError> {
        let doc = self.backend.session.doc().map_err(err)?;
        let index = doc.wb.sheet_index(&sheet).ok_or_else(|| JsError::new(&format!("no tab named {sheet:?}")))?;
        gridcraft_engine::io::to_html(&doc.wb, index).map_err(err)
    }

    pub fn hash(&self) -> String {
        sync::session_hash(&self.backend.session)
    }

    /// Replays steps a browser sent (JSON array), signed by `author`. Returns the hash after them.
    pub fn apply(&mut self, steps_json: &str, author: &str) -> Result<String, JsError> {
        let steps: Vec<Step> = parse(steps_json, "steps")?;
        // The server's own tab and selection stay put, so an agent's next tool call without a tab
        // in its range acts where it did before, not where a person last edited.
        let place = sync::place(&self.backend.session);
        let result = sync::replay(&mut self.backend.session, &steps, Some(author));
        if let Some(p) = place {
            sync::restore(&mut self.backend.session, p);
        }
        result.map_err(err)?;
        Ok(self.hash())
    }

    /// Runs one of GridCraft's MCP tools (`read_range`, `write_range`, `format_range`,
    /// `insert_chart`, `execute_command`, …) with JSON arguments, signed by `author`, on the tab
    /// `tab` (the first when not given) with `selection` selected ("B2:D9", several areas with
    /// commas): what has no range of its own (a chart, an object, frozen panes, a command on the
    /// selection) acts there. The server's own place comes back afterwards.
    /// Returns `{ result, isError, steps, hash }`.
    #[wasm_bindgen(js_name = callTool)]
    pub fn call_tool(&mut self, name: &str, args_json: &str, author: &str, tab: Option<String>, selection: Option<String>) -> Result<String, JsError> {
        let args: Value = parse(args_json, "arguments")?;
        let place = sync::place(&self.backend.session);
        if let Some(tab) = tab {
            let d = self.backend.session.doc_mut().map_err(err)?;
            let Some(i) = d.wb.sheet_index(&tab) else {
                let names: Vec<&str> = d.wb.sheets.iter().map(|s| s.name.as_str()).collect();
                return Err(JsError::new(&format!("No tab named {tab:?}. Tabs: {}.", names.join(", "))));
            };
            d.wb.set_active_sheet(i);
            d.selection = d.sheet_selections.get(i).cloned().unwrap_or_default();
        }
        let previous = std::mem::replace(&mut self.backend.session.prefs.user_name, author.to_string());
        let (result, steps) = {
            let backend = &mut self.backend;
            backend.session.start_recording();
            // GridCraft's own `select` tool reads the areas, so a selection means what it means there.
            let selected = selection.as_ref().map(|range| call_tool(backend, "select", &json!({ "range": range })));
            let result = match selected {
                Some(failed) if failed.is_error => failed,
                _ => call_tool(backend, name, &args),
            };
            let steps: Vec<Step> = backend.session.stop_recording().map(|r| r.steps.into_iter().map(Step::from).collect()).unwrap_or_default();
            (result, steps)
        };
        // Reads and selections an agent makes are its own; only changes travel.
        let steps = changes_only(steps);
        if let Some(p) = place {
            sync::restore(&mut self.backend.session, p);
        }
        self.backend.session.prefs.user_name = previous;
        let value = result.to_value();
        Ok(json!({
            "result": value.get("content").cloned().unwrap_or(Value::Null),
            "isError": value.get("isError").cloned().unwrap_or(json!(false)),
            "steps": steps,
            "hash": self.hash(),
        })
        .to_string())
    }

    /// GridCraft's MCP tool definitions (name, description, inputSchema), as JSON.
    /// GridCraft's own instructions to agents: what its MCP server answers `initialize` with.
    pub fn instructions() -> String {
        let mut server = gridcraft_mcp::Server::new(Box::new(Headless::with_session(sync::blank("Sheet"))));
        let reply = server.handle(json!({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}}));
        reply.and_then(|r| r["result"]["instructions"].as_str().map(str::to_string)).unwrap_or_default()
    }

    #[wasm_bindgen(js_name = toolDefinitions)]
    pub fn tool_definitions() -> String {
        Value::Array(tool_definitions()).to_string()
    }

    /// The charts, pictures, shapes and slicers: `[{ tab, kind, id, label, at }]`.
    pub fn objects(&self) -> String {
        match self.backend.session.doc() {
            Ok(d) => serde_json::to_string(&sync::objects(&d.wb)).unwrap_or_else(|_| "[]".into()),
            Err(_) => "[]".into(),
        }
    }

    /// Text people see cut off, by GridCraft's width estimate (the server has no fonts; a browser
    /// measures exactly): `[{ tab, cell, text, need, have, blocked_by }]`.
    pub fn clipped(&self) -> String {
        match self.backend.session.doc() {
            Ok(d) => serde_json::to_string(&sync::clipped_text(&d.wb, &sync::estimated_width)).unwrap_or_else(|_| "[]".into()),
            Err(_) => "[]".into(),
        }
    }

    /// The tabs: `[{ name, index }]`.
    pub fn tabs(&self) -> String {
        let names: Vec<Value> = match self.backend.session.doc() {
            Ok(d) => d.wb.sheets.iter().enumerate().map(|(i, s)| json!({"name": s.name, "index": i})).collect(),
            Err(_) => vec![],
        };
        Value::Array(names).to_string()
    }
}

/// Drops the steps an agent's tool made that change nothing anyone else sees (reads, selection),
/// keeping copy and cut, which a later paste needs.
fn changes_only(steps: Vec<Step>) -> Vec<Step> {
    steps
        .into_iter()
        .filter(|s| sync::feeds_later_steps(&s.id) || !gridcraft_engine::find_command(&s.id).is_some_and(|c| !c.journal && !c.undoable))
        .filter(|s| !s.id.starts_with("selection."))
        .collect()
}
