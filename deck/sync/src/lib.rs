//! Live co-editing on top of DeckCraft (https://github.com/storytold/deckcraft).
//!
//! Every change to a DeckCraft presentation is a command (`slide.new`, `text.insert`,
//! `shape.move`…) that DeckCraft journals. A step is one journaled command; the first step of a
//! batch also carries the selection the batch started from (the current slide, the selected shapes,
//! the caret), because a click that selects is not itself a command and the commands after it act on
//! what it selected. The copy where a person (or an agent) worked sends its steps; the server
//! replays them on its copy in arrival order and passes them on, and every other copy replays them
//! too. Shape and slide ids come from a counter inside the presentation, so copies that replay the
//! same steps give new shapes the same ids.
//!
//! DeckCraft moves, resizes and turns shapes under the pointer without a command. Those changes
//! travel as a `folio.shapes` step instead: the changed shapes as they now are, which every copy
//! puts in place of its own (`shape_steps`).
//!
//! After a batch, every copy can hash its presentation. A copy whose hash differs from the
//! server's reloads the server's presentation.

use std::hash::{DefaultHasher, Hasher};
use std::sync::Arc;

use deckcraft_engine::model::{Presentation, Shape, Slide, SlideId};
use deckcraft_engine::{Selection, Session};
use serde::{Deserialize, Serialize};
use serde_json::{Value as Json, json};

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

/// Commands that change what this person sees, not the presentation everyone shares: they stay
/// on the copy that ran them (a slide show started here doesn't start on everyone's screen).
pub fn local_only(id: &str) -> bool {
    id.starts_with("show.") || id.starts_with("view.") || id.starts_with("file.") || id.starts_with("media.")
}

/// A session holding one presentation read from `bytes`: DeckCraft's own file, a .pptx, or an
/// outline (.txt, .md); `name`'s extension says which when the bytes don't.
pub fn open(bytes: &[u8], name: &str, title: &str) -> Result<Session, String> {
    let mut s = Session::new();
    s.execute("file.openBytes", &json!({"name": name, "data": deckcraft_engine::cmd::base64_encode(bytes)})).map_err(|e| e.to_string())?;
    settle(&mut s, title);
    Ok(s)
}

/// A session holding a new presentation with one title slide.
pub fn blank(title: &str) -> Session {
    let mut s = Session::with_new();
    settle(&mut s, title);
    s
}

fn settle(s: &mut Session, title: &str) {
    if let Some(d) = s.active_mut() {
        d.title = title.to_string();
    }
    // Opening is how this copy got the presentation, not a change anyone else replays.
    s.journal.clear();
    s.ui_requests.clear();
}

/// The presentation as a file: `deckcraft` (DeckCraft's own, exact), `pptx`, `pdf`, `outline`.
pub fn save(session: &Session, format: &str) -> Result<Vec<u8>, String> {
    let d = session.doc().map_err(|e| e.to_string())?;
    deckcraft_engine::cmd::file::save_bytes(&d.doc, format).map_err(|e| e.to_string())
}

/// Where a person is in the presentation: kept across replays so other people's edits don't move them.
pub struct Place(Selection);

pub fn place(session: &Session) -> Option<Place> {
    session.active().map(|d| Place(d.selection.clone()))
}

/// Puts a person back where they were, adjusted to what is there now (a slide someone deleted, a
/// shape that is gone, a caret past the end of a shorter text).
pub fn restore(session: &mut Session, p: Place) {
    let Some(d) = session.active_mut() else { return };
    d.selection = p.0;
    // DeckCraft fits the selection to the presentation after every command it runs; listing the
    // drawing guides is a command that reads only.
    let _ = session.execute("guide.list", &json!({}));
    session.ui_requests.clear();
}

/// Runs steps from another copy in order, signed by `author`. Stops at the first step that fails
/// and says which.
pub fn replay(session: &mut Session, steps: &[Step], author: Option<&str>) -> Result<(), String> {
    let previous = author.map(|a| std::mem::replace(&mut session.prefs.author, a.to_string()));
    let result = steps.iter().enumerate().try_for_each(|(i, step)| {
        if let Some(sel) = &step.selection {
            session.doc_mut().map_err(|e| e.to_string())?.selection = sel.clone();
        }
        let done = if step.id == SHAPES { put_shapes(session, &step.params) } else { session.execute(&step.id, &step.params).map(|_| ()).map_err(|e| e.to_string()) };
        done.map_err(|e| format!("step {} ({}): {e}", i + 1, step.id))
    });
    // Dialogs, messages and panes a replayed command asks for belong to the person who ran it.
    session.ui_requests.clear();
    if let Some(name) = previous {
        session.prefs.author = name;
    }
    result
}

/// The step that carries shapes changed without a command (`shape_steps`).
const SHAPES: &str = "folio.shapes";

/// The steps for a change DeckCraft made without a command, when all it changed is shapes already on
/// slides (dragging a shape, its size or rotation handles, its yellow handles): one step per slide,
/// with those shapes as they are in `after`. `None` when anything else changed (a slide or shape
/// added, removed or reordered, a slide's own settings, a master, anything outside the slides).
pub fn shape_steps(before: &Presentation, after: &Presentation) -> Option<Vec<Step>> {
    let rest = |d: &Presentation| Presentation { slides: Vec::new(), ..d.clone() };
    if before.slides.len() != after.slides.len() || rest(before) != rest(after) {
        return None;
    }
    let mut out = Vec::new();
    for (b, a) in before.slides.iter().zip(&after.slides) {
        if Arc::ptr_eq(b, a) {
            continue;
        }
        let own = |s: &Slide| Slide { shapes: Vec::new(), ..s.clone() };
        if b.shapes.len() != a.shapes.len() || own(b) != own(a) {
            return None;
        }
        let mut shapes = Vec::new();
        for (bs, s) in b.shapes.iter().zip(&a.shapes) {
            if bs.id != s.id {
                return None;
            }
            if bs != s {
                shapes.push(s);
            }
        }
        if !shapes.is_empty() {
            out.push(Step { selection: None, id: SHAPES.into(), params: json!({ "slide": a.id, "shapes": shapes }) });
        }
    }
    Some(out)
}

/// Puts a `folio.shapes` step's shapes in place of the ones with the same ids on its slide.
fn put_shapes(session: &mut Session, params: &Json) -> Result<(), String> {
    #[derive(Deserialize)]
    struct Params {
        slide: SlideId,
        shapes: Vec<Shape>,
    }
    let p: Params = serde_json::from_value(params.clone()).map_err(|e| e.to_string())?;
    let st = session.doc_mut().map_err(|e| e.to_string())?;
    let mut doc = (*st.doc).clone();
    let slide = doc.slides.iter_mut().find(|s| s.id == p.slide).ok_or_else(|| format!("no slide {}", p.slide))?;
    let slide = Arc::make_mut(slide);
    for shape in p.shapes {
        let at = slide.shapes.iter().position(|s| s.id == shape.id).ok_or_else(|| format!("no shape {} on slide {}", shape.id, p.slide))?;
        slide.shapes[at] = shape;
    }
    st.doc = Arc::new(doc);
    st.revision += 1;
    Ok(())
}

/// What changed the presentation since `mark`: the commands DeckCraft journaled after it, the first
/// with the selection they started from. Commands that only change this copy's view are left out.
pub struct Mark {
    journal: usize,
    selection: Option<Selection>,
}

pub fn mark(session: &Session) -> Mark {
    Mark { journal: session.journal.len(), selection: session.active().map(|d| d.selection.clone()) }
}

pub fn steps_since(session: &Session, m: Mark) -> Vec<Step> {
    // The journal drops its oldest thousand entries when it passes 10,000.
    let from = m.journal.min(session.journal.len());
    let mut out: Vec<Step> = session.journal[from..]
        .iter()
        .filter(|(id, _)| !local_only(id))
        .map(|(id, params)| Step { selection: None, id: id.clone(), params: params.clone() })
        .collect();
    if let Some(first) = out.first_mut() {
        first.selection = m.selection;
    }
    out
}

/// Adds a font (TTF/OTF bytes) to DeckCraft's font database. Returns the number of faces added.
pub fn add_font(bytes: Vec<u8>) -> usize {
    deckcraft_fonts::FontDb::global().add_font(bytes)
}

/// The open font with the same metrics as an Office font (what DeckCraft substitutes for it), so
/// text drawn with it breaks into the same lines.
fn metric_twin(family: &str) -> Option<&'static str> {
    Some(match family.to_ascii_lowercase().as_str() {
        "arial" | "helvetica" => "Liberation Sans",
        "times new roman" | "times" => "Liberation Serif",
        "courier new" | "courier" => "Liberation Mono",
        "calibri" | "calibri light" => "Carlito",
        "cambria" | "cambria math" => "Caladea",
        _ => return None,
    })
}

/// The fonts the deck's text uses that aren't loaded and have no loaded metric twin: text in them
/// is drawn in a font that looks different (DeckCraft's own list also names those with a twin).
pub fn missing_fonts(doc: &Presentation) -> Vec<String> {
    let db = deckcraft_fonts::FontDb::global();
    deckcraft_engine::fonts::missing_fonts(doc).into_iter().filter(|f| !metric_twin(f).is_some_and(|t| db.has_family(t))).collect()
}

/// The font families the deck's text uses, with the metric twin of each Office font among them:
/// what to load before showing it.
pub fn fonts_needed(doc: &Presentation) -> Vec<String> {
    let mut out = deckcraft_engine::fonts::used_fonts(doc);
    let twins: Vec<String> = out.iter().filter_map(|f| metric_twin(f)).map(String::from).collect();
    for t in twins {
        if !out.iter().any(|f| f.eq_ignore_ascii_case(&t)) {
            out.push(t);
        }
    }
    out
}

/// A place in a text: (paragraph, character), as DeckCraft's text selection counts them.
pub type TextPos = (usize, usize);

/// The text between two places, paragraphs joined by `\n` (a line break inside one is `\n` too).
pub fn range_text(body: &deckcraft_engine::model::text::TextBody, a: TextPos, b: TextPos) -> String {
    let (a, b) = if a <= b { (a, b) } else { (b, a) };
    let mut out = String::new();
    for (i, p) in body.paragraphs.iter().enumerate().take(b.0 + 1).skip(a.0) {
        if i > a.0 {
            out.push('\n');
        }
        let chars: Vec<char> = p.text().chars().collect();
        let from = if i == a.0 { a.1.min(chars.len()) } else { 0 };
        let to = if i == b.0 { b.1.min(chars.len()) } else { chars.len() };
        out.extend(chars[from..to.max(from)].iter().map(|c| if *c == '\u{b}' { '\n' } else { *c }));
    }
    out
}

/// Where `quote` is in a text: at `hint` when the words there are still the quote, else its first
/// occurrence, matched exactly, then with any run of spaces and line breaks counting as one space.
pub fn find_text(body: &deckcraft_engine::model::text::TextBody, quote: &str, hint: Option<(TextPos, TextPos)>) -> Option<(TextPos, TextPos)> {
    let squash = |s: &str| s.split_whitespace().collect::<Vec<_>>().join(" ");
    if quote.trim().is_empty() {
        return None;
    }
    if let Some((a, b)) = hint
        && squash(&range_text(body, a, b)) == squash(quote)
    {
        return Some((a, b));
    }
    // Every character of the text with its place; paragraphs end with a `\n` at their end place.
    let mut chars: Vec<(char, TextPos)> = Vec::new();
    for (i, p) in body.paragraphs.iter().enumerate() {
        for (j, c) in p.text().chars().enumerate() {
            chars.push((if c == '\u{b}' { '\n' } else { c }, (i, j)));
        }
        if i + 1 < body.paragraphs.len() {
            chars.push(('\n', (i, p.char_len())));
        }
    }
    let end_of = |k: usize| -> TextPos {
        let (_, (p, c)) = chars[k];
        (p, c + 1)
    };
    let text: Vec<char> = chars.iter().map(|c| c.0).collect();
    let q: Vec<char> = quote.chars().collect();
    if let Some(k) = (0..text.len()).find(|&k| text[k..].starts_with(&q)) {
        return Some((chars[k].1, end_of(k + q.len() - 1)));
    }
    // With whitespace runs as one space: the squashed text, and where each of its characters came from.
    let mut flat: Vec<(char, usize)> = Vec::new();
    for (k, c) in text.iter().enumerate() {
        if c.is_whitespace() {
            if flat.last().is_some_and(|f| f.0 != ' ') {
                flat.push((' ', k));
            }
        } else {
            flat.push((*c, k));
        }
    }
    let fq: Vec<char> = squash(quote).chars().collect();
    let fs: Vec<char> = flat.iter().map(|f| f.0).collect();
    let k = (0..fs.len()).find(|&k| fs[k..].starts_with(&fq))?;
    Some((chars[flat[k].1].1, end_of(flat[k + fq.len() - 1].1)))
}

fn feed(h: &mut DefaultHasher, bytes: &[u8]) {
    h.write(bytes);
    h.write_u8(0xff);
}

/// A hash of the presentation: its content (slides, masters, theme, settings) and every embedded
/// file's bytes.
pub fn content_hash(doc: &Presentation) -> String {
    let mut h = DefaultHasher::new();
    if let Ok(bytes) = serde_json::to_vec(doc) {
        feed(&mut h, &bytes);
    }
    for m in &doc.media {
        feed(&mut h, &m.data);
    }
    format!("{:016x}", h.finish())
}

pub fn session_hash(session: &Session) -> String {
    session.doc().map(|d| content_hash(&d.doc)).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use deckcraft_engine::{Mods, PointerEvent, PointerKind};

    use super::*;

    fn pointer(s: &mut Session, kind: PointerKind, x: f64, y: f64) {
        s.pointer(PointerEvent { kind, x, y, mods: Mods::default(), tol: 4.0, pressure: None }).unwrap();
    }

    #[test]
    fn a_dragged_shape_reaches_another_copy() {
        let mut here = blank("Deck");
        here.execute("shape.insert", &json!({"preset": "rect", "rect": [100, 100, 200, 100]})).unwrap();
        let mut there = open(&save(&here, "deckcraft").unwrap(), "deck.deckcraft", "Deck").unwrap();
        assert_eq!(session_hash(&here), session_hash(&there));

        let before = here.doc().unwrap().doc.clone();
        let m = mark(&here);
        pointer(&mut here, PointerKind::Down, 200.0, 150.0);
        pointer(&mut here, PointerKind::Drag, 300.0, 250.0);
        pointer(&mut here, PointerKind::Up, 300.0, 250.0);
        // DeckCraft journals no command for the move.
        assert!(steps_since(&here, m).is_empty());
        let after = here.doc().unwrap().doc.clone();
        assert!(!Arc::ptr_eq(&before, &after));

        let steps = shape_steps(&before, &after).expect("only a shape changed");
        assert_eq!(steps.len(), 1);
        replay(&mut there, &serde_json::from_str::<Vec<Step>>(&serde_json::to_string(&steps).unwrap()).unwrap(), None).unwrap();
        assert_eq!(session_hash(&here), session_hash(&there));
    }

    #[test]
    fn a_new_shape_is_not_a_shapes_step() {
        let mut s = blank("Deck");
        let before = s.doc().unwrap().doc.clone();
        s.execute("shape.insert", &json!({"preset": "rect", "rect": [100, 100, 200, 100]})).unwrap();
        assert!(shape_steps(&before, &s.doc().unwrap().doc).is_none());
    }
}
