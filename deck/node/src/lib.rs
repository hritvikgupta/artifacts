//! DeckCraft's engine on Folio's server (Node, through wasm-bindgen): the copy of a presentation
//! every browser syncs to, and the agents' slide tools, which are DeckCraft's own MCP tools
//! (`deckcraft_mcp::call_tool`) run against this copy.
//!
//! Every change returns the steps it made (the commands DeckCraft journaled, with the selection
//! each tool call started from), so the server can pass them to the open slide pages, and the
//! content hash after it.

use deckcraft_mcp::{Backend, Headless, call_tool, tool_definitions};
use folio_deck_sync::{self as sync, Step};
use serde_json::{Value, json};
use wasm_bindgen::prelude::*;

#[wasm_bindgen(start)]
fn start() {
    console_error_panic_hook::set_once();
}

#[wasm_bindgen]
pub struct Deck {
    backend: Headless,
}

fn err(e: impl std::fmt::Display) -> JsError {
    JsError::new(&e.to_string())
}

/// The headless backend, noting the steps every engine call makes. A tool can run several
/// commands (Add shape inserts it, then fills it); each engine call is noted with the selection it
/// started from, so a click-free sequence replays exactly.
struct Recorder<'a> {
    inner: &'a mut Headless,
    steps: Vec<Step>,
}

impl Backend for Recorder<'_> {
    fn call(&mut self, method: &str, params: Value) -> Result<Value, String> {
        let mark = sync::mark(&self.inner.session);
        let result = self.inner.call(method, params);
        self.steps.extend(sync::steps_since(&self.inner.session, mark));
        result
    }
    fn has_ui(&self) -> bool {
        false
    }
    fn describe(&self) -> String {
        self.inner.describe()
    }
}

#[wasm_bindgen]
impl Deck {
    /// Adds a font (TTF/OTF bytes) that slides are drawn with. Returns the number of faces added.
    #[wasm_bindgen(js_name = addFont)]
    pub fn add_font(bytes: Vec<u8>) -> usize {
        sync::add_font(bytes)
    }

    /// A new presentation with one title slide.
    pub fn blank(title: &str) -> Deck {
        Deck { backend: with_session(sync::blank(title)) }
    }

    /// A presentation read from a file: DeckCraft's own, a .pptx, or an outline (.txt, .md); the
    /// format follows `name`'s extension when the bytes don't say.
    #[wasm_bindgen(js_name = fromBytes)]
    pub fn from_bytes(bytes: &[u8], name: &str, title: &str) -> Result<Deck, JsError> {
        Ok(Deck { backend: with_session(sync::open(bytes, name, title).map_err(err)?) })
    }

    /// The presentation as a file: `deckcraft` (exact, what a browser loads), `pptx`, `pdf`, `outline`.
    pub fn save(&self, format: &str) -> Result<Vec<u8>, JsError> {
        sync::save(&self.backend.session, format).map_err(err)
    }

    pub fn hash(&self) -> String {
        sync::session_hash(&self.backend.session)
    }

    /// Replays steps a browser sent (JSON array), signed by `author`. Returns the hash after them.
    pub fn apply(&mut self, steps_json: &str, author: &str) -> Result<String, JsError> {
        let steps: Vec<Step> = serde_json::from_str(steps_json).map_err(|e| JsError::new(&format!("steps: {e}")))?;
        // The server's own place stays put, so an agent's next tool call acts on the slide it chose,
        // not on the one a person last edited.
        let place = sync::place(&self.backend.session);
        let result = sync::replay(&mut self.backend.session, &steps, Some(author));
        if let Some(p) = place {
            sync::restore(&mut self.backend.session, p);
        }
        result.map_err(err)?;
        Ok(self.hash())
    }

    /// Runs one of DeckCraft's MCP tools (`inspect_slide`, `add_slide`, `add_shape`, `set_text`,
    /// `run_command`, `render_slide`, …) with JSON arguments, signed by `author`.
    /// Returns `{ result, isError, steps, hash }`; `result` is the MCP content (text, or an image).
    #[wasm_bindgen(js_name = callTool)]
    pub fn call_tool(&mut self, name: &str, args_json: &str, author: &str) -> Result<String, JsError> {
        let args: Value = serde_json::from_str(args_json).map_err(|e| JsError::new(&format!("arguments: {e}")))?;
        let previous = std::mem::replace(&mut self.backend.session.prefs.author, author.to_string());
        // Shape ids are unique in the whole deck; DeckCraft's shape commands look on the current
        // slide only. A call that names a shape works on that shape's slide.
        if let Some(id) = named_shape(name, &args) {
            go_to_shape(&mut self.backend.session, id);
        }
        let mut rec = Recorder { inner: &mut self.backend, steps: Vec::new() };
        let result = call_tool(&mut rec, name, &args);
        let steps = rec.steps;
        self.backend.session.prefs.author = previous;
        self.backend.session.ui_requests.clear();
        let value = result.to_value();
        Ok(json!({
            "result": value.get("content").cloned().unwrap_or(Value::Null),
            "isError": value.get("isError").cloned().unwrap_or(json!(false)),
            "steps": steps,
            "hash": self.hash(),
        })
        .to_string())
    }

    /// DeckCraft's MCP tool definitions (name, description, inputSchema), as JSON.
    /// DeckCraft's own instructions to agents: what its MCP server answers `initialize` with.
    pub fn instructions() -> String {
        let mut server = deckcraft_mcp::Server::new(Box::new(Headless::new()));
        let reply = server.handle(json!({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}}));
        reply.and_then(|r| r["result"]["instructions"].as_str().map(str::to_string)).unwrap_or_default()
    }

    #[wasm_bindgen(js_name = toolDefinitions)]
    pub fn tool_definitions() -> String {
        Value::Array(tool_definitions()).to_string()
    }

    /// Runs a command that only reads (`document.inspect`, `slide.inspect`, `review.accessibility`…)
    /// and returns its answer as JSON. The server's place stays put.
    pub fn query(&mut self, command: &str, params_json: &str) -> Result<String, JsError> {
        let spec = deckcraft_engine::find_command(command).ok_or_else(|| JsError::new(&format!("unknown command `{command}`")))?;
        if spec.journal || spec.undoable {
            return Err(JsError::new(&format!("`{command}` changes the presentation; query runs only commands that read")));
        }
        let params: Value = serde_json::from_str(params_json).map_err(|e| JsError::new(&format!("params: {e}")))?;
        let place = sync::place(&self.backend.session);
        let r = self.backend.session.execute(command, &params);
        if let Some(p) = place {
            sync::restore(&mut self.backend.session, p);
        }
        self.backend.session.ui_requests.clear();
        Ok(r.map_err(err)?.to_string())
    }

    /// One slide as a PNG at `scale` pixels per point (1 = 960×540 for 16:9).
    #[wasm_bindgen(js_name = renderSlide)]
    pub fn render_slide(&self, index: usize, scale: f64) -> Result<Vec<u8>, JsError> {
        let d = self.backend.session.doc().map_err(err)?;
        if index >= d.doc.slides.len() {
            return Err(JsError::new(&format!("no slide {index} (the presentation has {})", d.doc.slides.len())));
        }
        let scale = scale.clamp(0.05, 8.0);
        let img = deckcraft_engine::render::render_slide(&d.doc, index, &deckcraft_engine::render::RenderOpts { scale, ..Default::default() });
        Ok(img.to_png_at(deckcraft_engine::render::dpi_for_scale(scale)))
    }

    /// What would look wrong to an audience, slide by slide: text running out of its box, shapes
    /// off the slide, placeholders left empty, and DeckCraft's accessibility check (a slide without
    /// a title, a picture without alternative text, text too faint against its background).
    /// `[{ slide, shape?, name?, issue }]` with 0-based slide indexes.
    pub fn checks(&mut self) -> Result<String, JsError> {
        let mut out: Vec<Value> = Vec::new();
        let d = self.backend.session.doc().map_err(err)?.clone();
        let (sw, sh_) = (d.doc.slide_size.width, d.doc.slide_size.height);
        for (i, slide) in d.doc.slides.iter().enumerate() {
            if slide.hidden {
                continue;
            }
            let mut st = d.clone();
            st.selection = deckcraft_engine::Selection { slide: i, ..Default::default() };
            let ctx = deckcraft_engine::model::resolve::Ctx::for_slide(&st.doc, slide);
            let mut drawn = 0;
            for shape in &slide.shapes {
                if shape.hidden {
                    continue;
                }
                let name = shape.name.clone();
                let text = shape.text.as_ref().map(|t| t.text().replace('\u{b}', " ")).unwrap_or_default();
                let has_text = !text.trim().is_empty();
                if shape.ph.is_some() && !has_text && !matches!(shape.kind, deckcraft_engine::model::ShapeKind::Picture { .. }) && shape.text.is_some() {
                    out.push(json!({"slide": i, "shape": shape.id, "name": name, "issue": "Empty placeholder: it shows nothing in the slide show (fill it or delete it)"}));
                    continue;
                }
                drawn += 1;
                let x = ctx.as_ref().map(|c| deckcraft_engine::model::resolve::xfrm(c, shape)).or(shape.xfrm).unwrap_or_default();
                if x.x < -1.0 || x.y < -1.0 || x.x + x.w > sw + 1.0 || x.y + x.h > sh_ + 1.0 {
                    out.push(json!({"slide": i, "shape": shape.id, "name": name, "issue": format!("Off the slide: its box is {:.0},{:.0} {:.0}×{:.0} pt on a {:.0}×{:.0} pt slide", x.x, x.y, x.w, x.h, sw, sh_)}));
                }
                if has_text {
                    let sel = deckcraft_engine::TextSel { shape: shape.id, ..Default::default() };
                    if let Some((layout, _)) = deckcraft_engine::cmd::text::text_frame(&st, &sel)
                        && layout.overflow
                    {
                        let start: String = text.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(40).collect();
                        out.push(json!({"slide": i, "shape": shape.id, "name": name, "issue": format!("Text runs out of its box: “{start}…” needs {:.0} pt and has {:.0} pt", layout.content_height, layout.inner.height())}));
                    }
                }
            }
            if drawn == 0 {
                out.push(json!({"slide": i, "issue": "Empty slide: nothing shows on it"}));
            }
        }
        let missing = sync::missing_fonts(&d.doc);
        if !missing.is_empty() {
            out.push(json!({"issue": format!("Fonts Folio doesn't have: {}. Text in them is drawn in a similar font; use the theme's fonts or one of Inter, Liberation Sans, Carlito, Montserrat, Lato, Open Sans, Roboto, Merriweather, Playfair Display, Poppins, Nunito Sans.", missing.join(", "))}));
        }
        let place = sync::place(&self.backend.session);
        if let Ok(Value::Array(found)) = self.backend.session.execute("review.accessibility", &json!({})) {
            out.extend(found);
        }
        if let Some(p) = place {
            sync::restore(&mut self.backend.session, p);
        }
        self.backend.session.ui_requests.clear();
        Ok(Value::Array(out).to_string())
    }

    /// Where `quote` is on slide `index` (0-based): in shape `shape`, or the first shape with text
    /// that has it. `{ shape, from: [para, ch], to: [para, ch], quote }` (the words as they are on
    /// the slide), or null.
    #[wasm_bindgen(js_name = findText)]
    pub fn find_text(&self, index: usize, shape: Option<u32>, quote: &str) -> Option<String> {
        let d = self.backend.session.doc().ok()?;
        let slide = d.doc.slides.get(index)?;
        let candidates: Vec<&deckcraft_engine::model::Shape> = match shape {
            Some(id) => vec![slide.shape(deckcraft_engine::model::ShapeId(id))?],
            None => slide.shapes.iter().collect(),
        };
        candidates.into_iter().find_map(|sh| {
            let body = sh.text.as_ref()?;
            let (a, b) = sync::find_text(body, quote, None)?;
            Some(json!({"shape": sh.id, "from": [a.0, a.1], "to": [b.0, b.1], "quote": sync::range_text(body, a, b)}).to_string())
        })
    }

    /// The slides in order: `[{ index, id, title, hidden }]`.
    pub fn slides(&self) -> String {
        let Ok(d) = self.backend.session.doc() else { return "[]".into() };
        let list: Vec<Value> = d
            .doc
            .slides
            .iter()
            .enumerate()
            .map(|(i, s)| json!({"index": i, "id": s.id, "title": slide_title(s), "hidden": s.hidden}))
            .collect();
        Value::Array(list).to_string()
    }
}

/// The shape a tool call names: `id`, or the first of `ids`, in its arguments or (for
/// `run_command`) in the command's params.
fn named_shape(tool: &str, args: &Value) -> Option<u32> {
    let p = if tool == "run_command" { args.get("params")? } else { args };
    let id = p.get("id").or_else(|| p.get("ids").and_then(|v| v.get(0)))?;
    id.as_u64().and_then(|v| u32::try_from(v).ok())
}

/// Makes the slide holding shape `id` the current one (nothing when it is already, or no slide has it).
fn go_to_shape(session: &mut deckcraft_engine::Session, id: u32) {
    let Some(d) = session.active_mut() else { return };
    if !matches!(d.selection.target, deckcraft_engine::Target::Slides) {
        return;
    }
    let shape = deckcraft_engine::model::ShapeId(id);
    if d.doc.slides.get(d.selection.slide).is_some_and(|s| s.shape(shape).is_some()) {
        return;
    }
    if let Some(i) = d.doc.slides.iter().position(|s| s.shape(shape).is_some()) {
        d.selection = deckcraft_engine::Selection { slide: i, slides: vec![d.doc.slides[i].id], ..Default::default() };
    }
}

fn with_session(session: deckcraft_engine::Session) -> Headless {
    let mut h = Headless::new();
    h.session = session;
    h
}

/// A slide's title: its title placeholder's text (DeckCraft's own), else its first text.
fn slide_title(s: &deckcraft_engine::model::Slide) -> String {
    let title = s.title();
    let text = if title.trim().is_empty() {
        s.shapes.iter().filter_map(|sh| sh.text.as_ref()).map(|t| t.text().replace('\u{b}', " ")).find(|t| !t.trim().is_empty()).unwrap_or_default()
    } else {
        title
    };
    text.trim().chars().take(80).collect()
}
