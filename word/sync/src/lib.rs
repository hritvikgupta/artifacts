//! Live co-editing on top of WordCraft (https://github.com/storytold/wordcraft).
//!
//! Every change to a WordCraft document is a command (`text.insert`, `format.bold`,
//! `insert.pageBreak`…) run through `Session::run`, which also records each command (and every
//! caret and selection command) into the session's macro recording. A step is one recorded
//! command; the first step of a batch also carries the selection the batch started from, because a
//! click that places the caret is not itself a command and the commands after it act on it. The
//! copy where a person (or an agent) worked sends its steps; the server replays them on its copy in
//! arrival order and passes them on, and every other copy replays them too.
//!
//! Undo and Redo are not recorded (they undo this copy's own history, which other copies don't
//! share). When the document changed but no recorded command changed it, the copy sends the whole
//! document instead (`folio.replace`, a .docx), and the others put it in place.
//!
//! After a batch, every copy can hash its document. A copy whose hash differs from the server's
//! reloads the server's document.

use std::hash::{DefaultHasher, Hasher};

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use serde::{Deserialize, Serialize};
use serde_json::{Value as Json, json};
use wordcraft_engine::Session;
use wordcraft_engine::doc::para::OBJ;
use wordcraft_engine::doc::{Document, InlineObject, Pos, StoryRef};

pub use wordcraft_engine::Selection;

/// The name of the recording this wrapper keeps open: every command the session runs lands in it.
const RECORDING: &str = "\u{0}folio";
/// The step that puts a whole document in place (what Undo or Redo left), as a .docx in base64.
pub const REPLACE: &str = "folio.replace";
/// The .docx name documents are read and written under.
const DOCX: &str = "document.docx";

/// One command, with the selection it started from when that is not where the step before it left off.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Step {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub selection: Option<Selection>,
    pub id: String,
    #[serde(default)]
    pub params: Json,
}

/// Commands that change what this person sees or their own files, not the document everyone
/// shares: they stay on the copy that ran them.
pub fn local_only(id: &str) -> bool {
    id.starts_with("view.") || id.starts_with("file.") || id.starts_with("window.") || id.starts_with("help.") || id.starts_with("tools.macro")
}

/// Starts (or restarts) the recording every command is journaled into.
pub fn keep_recording(session: &mut Session) {
    if session.recording.as_ref().is_none_or(|(name, _)| name != RECORDING) {
        session.recording = Some((RECORDING.to_string(), Vec::new()));
    }
}

fn settle(session: &mut Session) {
    // Opening is how this copy got the document, not a change anyone else replays.
    session.recording = None;
    keep_recording(session);
    session.ui_requests.clear();
}

/// A session holding the document read from `bytes`: a .docx, or what `name`'s extension says
/// (.md, .html, .txt, .odt, .rtf…).
pub fn open(bytes: &[u8], name: &str) -> Result<Session, String> {
    let doc = wordcraft_engine::io::open_bytes(name, bytes)?;
    let mut s = Session::new(doc);
    settle(&mut s);
    Ok(s)
}

/// A session holding a new blank document (US Letter, WordCraft's default style set).
pub fn blank() -> Session {
    let mut s = Session::new(Document::default());
    let doc = s.blank_document();
    s.set_document(doc);
    settle(&mut s);
    s
}

/// The document as a file: `docx` (what Folio stores), `pdf`, `odt`, `rtf`, `html`, `md`, `txt`.
pub fn save(session: &Session, format: &str) -> Result<Vec<u8>, String> {
    wordcraft_engine::io::save_bytes(&format!("document.{format}"), &session.doc)
}

/// Where a person is in the document: kept across replays so other people's edits don't move them.
pub struct Place(Selection);

pub fn place(session: &Session) -> Place {
    Place(session.sel.clone())
}

pub fn restore(session: &mut Session, p: Place) {
    session.sel = p.0;
}

fn replace(session: &mut Session, params: &Json) -> Result<(), String> {
    let data = params.get("docx").and_then(Json::as_str).ok_or("folio.replace needs docx")?;
    let bytes = decode_base64(data)?;
    let doc = wordcraft_engine::io::open_bytes(DOCX, &bytes)?;
    session.set_document(doc);
    Ok(())
}

/// Runs steps from another copy in order, signed by `author`. Stops at the first step that fails
/// and says which.
pub fn replay(session: &mut Session, steps: &[Step], author: Option<&str>) -> Result<(), String> {
    let previous = author.map(|a| std::mem::replace(&mut session.author, a.to_string()));
    let result = steps.iter().enumerate().try_for_each(|(i, step)| {
        if let Some(sel) = &step.selection {
            session.sel = sel.clone();
        }
        if step.id == REPLACE {
            return replace(session, &step.params).map_err(|e| format!("step {} ({}): {e}", i + 1, step.id));
        }
        session.run(&step.id, &step.params).map(|_| ()).map_err(|e| format!("step {} ({}): {e}", i + 1, step.id))
    });
    // What other copies did is theirs: it isn't this copy's to send again.
    if let Some((_, recorded)) = session.recording.as_mut() {
        recorded.clear();
    }
    // Dialogs, messages and panes a replayed command asks for belong to the person who ran it.
    session.ui_requests.clear();
    if let Some(name) = previous {
        session.author = name;
    }
    result
}

/// Where a batch started: the selection then. Steps recorded after it are the batch.
pub struct Mark {
    selection: Selection,
}

pub fn mark(session: &mut Session) -> Mark {
    keep_recording(session);
    if let Some((_, recorded)) = session.recording.as_mut() {
        recorded.clear();
    }
    Mark { selection: session.sel.clone() }
}

/// The commands recorded since `mark`, the first with the selection they started from; commands
/// that only change this copy's view are left out. Takes them out of the recording.
pub fn steps_since(session: &mut Session, m: Mark) -> Vec<Step> {
    let recorded = session.recording.as_mut().map(|(_, r)| std::mem::take(r)).unwrap_or_default();
    let mut out: Vec<Step> =
        recorded.into_iter().filter(|(id, _)| !local_only(id)).map(|(id, params)| Step { selection: None, id, params }).collect();
    if let Some(first) = out.first_mut() {
        first.selection = Some(m.selection);
    }
    out
}

/// Whether any step changes the document (caret and selection moves don't).
pub fn edits(steps: &[Step]) -> bool {
    steps.iter().any(|s| !s.id.starts_with("caret.") && !s.id.starts_with("select."))
}

/// The step that puts this whole document in place on every copy.
pub fn replace_step(session: &Session) -> Result<Step, String> {
    let bytes = save(session, "docx")?;
    Ok(Step { selection: None, id: REPLACE.into(), params: json!({ "docx": encode_base64(&bytes) }) })
}

/// A hash of the document: the bytes of it saved as a .docx.
pub fn content_hash(doc: &Document) -> String {
    let mut h = DefaultHasher::new();
    if let Ok(bytes) = wordcraft_engine::io::save_bytes(DOCX, doc) {
        h.write(&bytes);
    }
    format!("{:016x}", h.finish())
}

pub fn session_hash(session: &Session) -> String {
    content_hash(&session.doc)
}

/// A picture, chart, SmartArt diagram, shape, text box or group in the body, where WordCraft's
/// Selection Pane lists it: `index` (what `select.objects` takes), `kind` and `name`, and `block`,
/// the body block it is in (`inspect_document`'s block index: a paragraph, or a table), and `label`,
/// what it is in words ("Picture: <alt text>", "Chart: <title>", "Shape: ellipse"). A comment on
/// one keeps `key` and `n`, which find it again wherever it moves: `key` says what it is (a
/// picture's image, a chart's or diagram's content, a shape's kind and text; not its size or
/// place) and `n` which of the figures with that key it is, from 1.
#[derive(Clone, Debug, Serialize)]
pub struct Figure {
    pub index: usize,
    pub kind: &'static str,
    pub name: String,
    pub label: String,
    pub block: u32,
    pub key: String,
    pub n: usize,
    /// Where its object character is.
    #[serde(skip)]
    pub at: Pos,
}

impl Figure {
    /// The selection that is this figure (what clicking it selects).
    pub fn selection(&self) -> Selection {
        Selection { anchor: self.at.clone(), focus: Pos { off: self.at.off + OBJ.len_utf8(), ..self.at.clone() } }
    }
}

/// The figures in the body, in reading order.
pub fn figures(doc: &Document) -> Vec<Figure> {
    let mut out: Vec<Figure> = Vec::new();
    for path in doc.para_paths(StoryRef::Body) {
        let Some(p) = doc.para(StoryRef::Body, &path) else { continue };
        for off in p.object_offsets() {
            let Some(o) = p.object_at(off).filter(|o| o.is_drawing()) else { continue };
            let index = out.len();
            // As the Selection Pane names them (arrange.selectionPane).
            let (kind, name) = match o {
                InlineObject::Image { alt, .. } => ("picture", if alt.is_empty() { format!("Picture {}", index + 1) } else { alt.clone() }),
                InlineObject::Graphic { graphic, .. } => (graphic.kind.noun(), format!("{:?} {}", graphic.kind, index + 1)),
                InlineObject::Shape { kind, story: Some(_), .. } => ("text box", format!("{kind:?} {}", index + 1)),
                InlineObject::Shape { kind, .. } => ("shape", format!("{kind:?} {}", index + 1)),
                _ => ("group", format!("Group {}", index + 1)),
            };
            let label = figure_label(doc, o);
            let mut h = DefaultHasher::new();
            hash_figure(doc, o, &mut h);
            let key = format!("{:016x}", h.finish());
            let n = out.iter().filter(|f| f.key == key).count() + 1;
            let block = path.0.first().copied().unwrap_or_default();
            out.push(Figure { index, kind, name, label, block, key, n, at: Pos { story: StoryRef::Body, path: path.clone(), off } });
        }
    }
    out
}

/// The figure `key` and `n` name, if it is still in the document.
pub fn find_figure(doc: &Document, key: &str, n: usize) -> Option<Figure> {
    figures(doc).into_iter().find(|f| f.key == key && f.n == n)
}

/// The figure that is the selection, when the selection is one figure.
pub fn selected_figure(session: &Session) -> Option<Figure> {
    let (a, b) = session.sel.ordered();
    if a.story != StoryRef::Body || a.path != b.path || b.off != a.off + OBJ.len_utf8() {
        return None;
    }
    session.doc.para_at(&a)?.object_at(a.off).filter(|o| o.is_drawing())?;
    figures(&session.doc).into_iter().find(|f| f.at == a)
}

/// What a figure is, in words, from what it shows rather than where it is.
fn figure_label(doc: &Document, o: &InlineObject) -> String {
    let named = |what: &str, words: &str| {
        let words = words.split_whitespace().collect::<Vec<_>>().join(" ");
        if words.is_empty() {
            what.to_string()
        } else if words.chars().count() > 80 {
            format!("{what}: {}…", words.chars().take(80).collect::<String>())
        } else {
            format!("{what}: {words}")
        }
    };
    match o {
        InlineObject::Image { alt, .. } => named("Picture", alt),
        InlineObject::Graphic { graphic, alt, .. } => match (&graphic.chart, &graphic.smart_art) {
            (Some(chart), _) => named("Chart", chart.title.as_deref().filter(|t| !t.trim().is_empty()).unwrap_or(alt)),
            (_, Some(diagram)) => named("Diagram", &diagram.items.iter().map(|i| i.text.as_str()).collect::<Vec<_>>().join(", ")),
            _ => {
                let noun = graphic.kind.noun();
                named(&format!("{}{}", noun[..1].to_uppercase(), &noun[1..]), alt)
            }
        },
        InlineObject::Shape { story: Some(id), .. } => named("Text box", &doc.plain_text(StoryRef::Part(*id))),
        InlineObject::Shape { kind, .. } => {
            // RoundedRectangle → "rounded rectangle".
            let mut words = String::new();
            for c in format!("{kind:?}").chars() {
                if c.is_uppercase() && !words.is_empty() {
                    words.push(' ');
                }
                words.extend(c.to_lowercase());
            }
            named("Shape", &words)
        }
        _ => "Group".into(),
    }
}

fn hash_figure(doc: &Document, o: &InlineObject, h: &mut DefaultHasher) {
    let json = |v: Result<Vec<u8>, serde_json::Error>| v.unwrap_or_default();
    match o {
        InlineObject::Image { media, .. } => {
            h.write(b"picture");
            h.write(doc.media.get(media).map(|b| b.as_slice()).unwrap_or_default());
        }
        InlineObject::Graphic { graphic, .. } => {
            h.write(b"graphic");
            // What it shows: the chart or diagram WordCraft edits, or the drawing read from a file.
            let what = match (&graphic.chart, &graphic.smart_art, &graphic.source) {
                (Some(chart), _, _) => serde_json::to_vec(chart),
                (_, Some(diagram), _) => serde_json::to_vec(diagram),
                (_, _, Some(source)) => serde_json::to_vec(source),
                _ => serde_json::to_vec(&graphic.items),
            };
            h.write(&json(what));
        }
        InlineObject::Shape { kind, story, freeform, .. } => {
            h.write(b"shape");
            h.write(format!("{kind:?}").as_bytes());
            if let Some(id) = story {
                h.write(doc.plain_text(StoryRef::Part(*id)).as_bytes());
            }
            if let Some(f) = freeform {
                h.write(&json(serde_json::to_vec(f)));
            }
        }
        InlineObject::Group { children, .. } => {
            h.write(b"group");
            for c in children {
                hash_figure(doc, &c.obj, h);
            }
        }
        _ => {}
    }
}

pub fn encode_base64(bytes: &[u8]) -> String {
    BASE64.encode(bytes)
}

pub fn decode_base64(s: &str) -> Result<Vec<u8>, String> {
    BASE64.decode(s.trim()).map_err(|e| format!("not base64: {e}"))
}
