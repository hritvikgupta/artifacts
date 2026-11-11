//! WordCraft's engine on Folio's server (Node, through wasm-bindgen): the copy of a document every
//! browser syncs to, and the agents' document tools, which are WordCraft's own MCP tools
//! (`wordcraft_mcp::tools::call_tool`) run against this copy.
//!
//! Every change returns the steps it made (the commands WordCraft recorded, with the selection
//! each engine call started from), so the server can pass them to the open document pages, and
//! the content hash after it.

use folio_word_sync::{self as sync, Step};
use serde_json::{Value, json};
use wasm_bindgen::prelude::*;
use wordcraft_mcp::Headless;
use wordcraft_mcp::backend::Backend;
use wordcraft_mcp::tools::{call_tool, tool_definitions};

#[wasm_bindgen(start)]
fn start() {
    console_error_panic_hook::set_once();
}

/// WordCraft's MCP tools that work on Folio's document. The others open, list or save files, or
/// need WordCraft's own window (screenshot, click, key): Folio keeps the document and shows it.
const TOOLS: &[&str] = &["list_commands", "execute", "batch", "type_text", "select_text", "get_text", "inspect_document", "insert_table", "page_layout", "render_page"];

#[wasm_bindgen]
pub struct Doc {
    backend: Headless,
}

fn err(e: impl std::fmt::Display) -> JsError {
    JsError::new(&e.to_string())
}

fn with_session(session: wordcraft_engine::Session) -> Headless {
    let mut h = Headless::default();
    h.session = session;
    h
}

/// Commands that would open, close or switch documents, or write files: Folio's document is the one open.
fn refused(command: &str) -> bool {
    command.starts_with("file.") || command.starts_with("view.switchWindows") || command.starts_with("window.")
}

/// The headless backend, noting the steps every engine call makes. A tool can run several
/// commands (type_text selects, then types); each engine call is noted with the selection it
/// started from, so a click-free sequence replays exactly.
struct Recorder<'a> {
    inner: &'a mut Headless,
    steps: Vec<Step>,
    /// Undo or Redo changed the document: the whole document goes to the other copies.
    replaced: bool,
}

impl Backend for Recorder<'_> {
    fn call(&mut self, method: &str, params: Value) -> Result<Value, String> {
        let command = match method {
            "engine.execute" | "command" => params.get("command").and_then(Value::as_str).unwrap_or_default().to_string(),
            other => other.to_string(),
        };
        if refused(&command) {
            return Err(format!("`{command}` is not available in Folio: the document is Folio's, and Folio saves it as it changes"));
        }
        let mark = sync::mark(&mut self.inner.session);
        let result = self.inner.call(method, params);
        self.steps.extend(sync::steps_since(&mut self.inner.session, mark));
        if matches!(command.as_str(), "edit.undo" | "edit.redo") {
            self.replaced = true;
        }
        result
    }
    fn has_ui(&self) -> bool {
        false
    }
    fn describe(&self) -> String {
        "Folio's copy of the document (headless)".into()
    }
}

#[wasm_bindgen]
impl Doc {
    /// A new blank document.
    pub fn blank() -> Doc {
        Doc { backend: with_session(sync::blank()) }
    }

    /// A document read from a file: a .docx, or what `name`'s extension says (.md, .html, .txt,
    /// .odt, .rtf, .doc).
    #[wasm_bindgen(js_name = fromBytes)]
    pub fn from_bytes(bytes: &[u8], name: &str) -> Result<Doc, JsError> {
        Ok(Doc { backend: with_session(sync::open(bytes, name).map_err(err)?) })
    }

    /// The document as a file: `docx` (what Folio stores and a browser loads), `pdf`, `odt`,
    /// `rtf`, `html`, `md`, `txt`.
    pub fn save(&self, format: &str) -> Result<Vec<u8>, JsError> {
        sync::save(&self.backend.session, format).map_err(err)
    }

    pub fn hash(&self) -> String {
        sync::session_hash(&self.backend.session)
    }

    /// Replays steps a browser sent (JSON array), signed by `author`. Returns the hash after them.
    pub fn apply(&mut self, steps_json: &str, author: &str) -> Result<String, JsError> {
        let steps: Vec<Step> = serde_json::from_str(steps_json).map_err(|e| JsError::new(&format!("steps: {e}")))?;
        // The server's own place stays put, so an agent's next tool call acts where it chose.
        let place = sync::place(&self.backend.session);
        let result = sync::replay(&mut self.backend.session, &steps, Some(author));
        sync::restore(&mut self.backend.session, place);
        result.map_err(err)?;
        Ok(self.hash())
    }

    /// Runs one of WordCraft's MCP tools (`inspect_document`, `get_text`, `select_text`,
    /// `type_text`, `execute`, `batch`, `render_page`, `list_commands`) with JSON arguments,
    /// signed by `author`. Returns `{ result, isError, steps, hash }`; `result` is the MCP content
    /// (text, or an image).
    #[wasm_bindgen(js_name = callTool)]
    pub fn call_tool(&mut self, name: &str, args_json: &str, author: &str) -> Result<String, JsError> {
        if !TOOLS.contains(&name) {
            return Err(JsError::new(&format!("unknown document tool `{name}`")));
        }
        let args: Value = serde_json::from_str(args_json).map_err(|e| JsError::new(&format!("arguments: {e}")))?;
        let previous = std::mem::replace(&mut self.backend.session.author, author.to_string());
        let mut rec = Recorder { inner: &mut self.backend, steps: Vec::new(), replaced: false };
        let result = call_tool(&mut rec, name, &args);
        let mut steps = rec.steps;
        let replaced = rec.replaced;
        self.backend.session.author = previous;
        self.backend.session.ui_requests.clear();
        if replaced {
            steps = vec![sync::replace_step(&self.backend.session).map_err(err)?];
        }
        let value = result.to_value();
        Ok(json!({
            "result": value.get("content").cloned().unwrap_or(Value::Null),
            "isError": value.get("isError").cloned().unwrap_or(json!(false)),
            "steps": steps,
            "hash": self.hash(),
        })
        .to_string())
    }

    /// WordCraft's MCP tool definitions that work in Folio (name, description, inputSchema), as JSON.
    #[wasm_bindgen(js_name = toolDefinitions)]
    pub fn tool_definitions() -> String {
        let all = tool_definitions();
        let kept: Vec<Value> = all
            .as_array()
            .map(|a| a.iter().filter(|t| t.get("name").and_then(Value::as_str).is_some_and(|n| TOOLS.contains(&n))).cloned().collect())
            .unwrap_or_default();
        Value::Array(kept).to_string()
    }

    /// WordCraft's own instructions to agents: what its MCP server answers `initialize` with.
    pub fn instructions() -> String {
        let mut server = wordcraft_mcp::Server::new(Box::new(Headless::default()));
        let reply = server.handle(json!({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}}));
        reply.and_then(|r| r["result"]["instructions"].as_str().map(str::to_string)).unwrap_or_default()
    }

    /// The pictures, charts, diagrams, shapes, text boxes and groups in the body, in reading order
    /// (JSON `[{ index, kind, name, key, n }]`, see `folio_word_sync::Figure`).
    pub fn figures(&self) -> String {
        serde_json::to_string(&sync::figures(&self.backend.session.doc)).unwrap_or_else(|_| "[]".into())
    }

    /// The document's plain text.
    pub fn text(&mut self) -> Result<String, JsError> {
        let v = call_tool(&mut self.backend, "get_text", &json!({})).to_value();
        Ok(v.to_string())
    }
}
