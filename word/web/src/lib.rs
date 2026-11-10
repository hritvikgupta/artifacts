//! WordCraft (https://github.com/storytold/wordcraft) inside a Folio page, without an iframe: the
//! word processor runs on a `<canvas>` the page hands over.
//!
//! The page gives it the document and other people's steps, and hears every step this person makes
//! (with the content hash after it) and when this copy no longer matches the server's. Viewers and
//! commenters can read, select and comment, but a change they make is taken back at once and never
//! sent.
//!
//! Folio's comments live beside the document, not in it: the page says which words have one (their
//! quote) or which figure (a picture, chart, diagram, shape or text box: its key and number, see
//! `folio_word_sync::Figure`), and they are marked with WordCraft's own Reading Highlight.
//! WordCraft's New Comment asks the page to start a Folio comment on the selected words or figure
//! instead of writing one into the file.
//!
//! The document lives on Folio's server, so WordCraft's File page (New, Open, Save, Recent) is left
//! out: whatever would open it opens Folio's menu instead, and Folio's document stays the one open.
//! Folio's own bar shares the document and holds its comments, and a person's role decides whether
//! they edit, so WordCraft's Share, Editing and Comments buttons are hidden.
//!
//! The browser services (file pickers, dropped files, downloads) follow WordCraft's own web shell,
//! `apps/wordcraft-web/src/web.rs`.

use std::cell::RefCell;
use std::collections::VecDeque;
use std::rc::Rc;

use egui::Color32;
use folio_word_sync::{self as sync, Step};
use wasm_bindgen::JsCast as _;
use wasm_bindgen::prelude::*;
use wordcraft_engine::doc::{Document, Pos};
use serde::Deserialize;
use wordcraft_ui_egui::{Inbox, Services, WordApp};

#[wasm_bindgen(start)]
fn start_module() {
    console_error_panic_hook::set_once();
}

/// What the server sent, in its order: someone else's steps (with the hash after them), or the
/// hash after this person's own steps. A hash is compared at its place in the order, before any
/// later steps run.
enum Incoming {
    Steps { steps: Vec<Step>, author: Option<String>, hash: Option<String> },
    Verify(String),
}

/// A Folio comment's words or figure, and whether it is the one open in the panel.
#[derive(Deserialize, Clone, PartialEq)]
struct Mark {
    #[serde(default)]
    quote: String,
    #[serde(default)]
    figure: Option<FigureRef>,
    #[serde(default)]
    active: bool,
}

/// A figure as a comment names it: its key, and which of the figures with that key it is, from 1.
#[derive(Deserialize, Clone, PartialEq)]
struct FigureRef {
    key: String,
    n: usize,
}

/// What to select and scroll to (a comment opened in the panel).
enum Goto {
    Quote(String),
    Figure(FigureRef),
}

#[derive(Default)]
struct Shared {
    /// A document to show instead of the current one (a .docx), and the server's hash of it.
    load: Option<(Vec<u8>, Option<String>)>,
    incoming: VecDeque<Incoming>,
    read_only: bool,
    author: String,
    /// The item's title: the document's name in WordCraft's title bar.
    title: String,
    marks: Vec<Mark>,
    /// What to select (a comment opened in the panel).
    goto: Option<Goto>,
    on_selection: Option<js_sys::Function>,
    on_comment: Option<js_sys::Function>,
    on_steps: Option<js_sys::Function>,
    on_mismatch: Option<js_sys::Function>,
    on_blocked: Option<js_sys::Function>,
    on_file: Option<js_sys::Function>,
    on_target: Option<js_sys::Function>,
    ctx: Option<egui::Context>,
}

impl Shared {
    fn repaint(&self) {
        if let Some(ctx) = &self.ctx {
            ctx.request_repaint();
        }
    }
}

/// One document on one canvas.
#[wasm_bindgen]
pub struct WordEditor {
    shared: Rc<RefCell<Shared>>,
    runner: eframe::WebRunner,
}

impl Default for WordEditor {
    fn default() -> Self {
        Self::new()
    }
}

#[wasm_bindgen]
impl WordEditor {
    #[wasm_bindgen(constructor)]
    pub fn new() -> WordEditor {
        WordEditor { shared: Rc::default(), runner: eframe::WebRunner::new() }
    }

    /// Starts WordCraft on `canvas`; resolves once it runs.
    pub fn start(&self, canvas: web_sys::HtmlCanvasElement) -> js_sys::Promise {
        let runner = self.runner.clone();
        let shared = self.shared.clone();
        wasm_bindgen_futures::future_to_promise(async move {
            runner
                .start(
                    canvas,
                    eframe::WebOptions::default(),
                    Box::new(move |cc| {
                        shared.borrow_mut().ctx = Some(cc.egui_ctx.clone());
                        let inbox = Inbox::default();
                        let mut app = WordApp::new(sync::blank(), services(inbox.clone(), cc.egui_ctx.clone()));
                        app.autosave = false;
                        app.ui.backstage = false;
                        folio_look(&mut app);
                        Ok(Box::new(Shell { app, inbox, shared, loaded: false, doc: None, mark: None, before: None, input: false, blocked: false, marked: None, selection: None, target: None, start: None, hidden: Vec::new() }))
                    }),
                )
                .await?;
            Ok(JsValue::UNDEFINED)
        })
    }

    /// Shows this document (a .docx) instead of the current one. `hash` is the server's hash of it.
    pub fn load(&self, bytes: Vec<u8>, hash: Option<String>) {
        let mut s = self.shared.borrow_mut();
        s.load = Some((bytes, hash));
        s.incoming.clear();
        s.repaint();
    }

    /// Applies steps someone else made (JSON array), in order after any queued before.
    pub fn apply(&self, steps_json: &str, author: Option<String>, hash: Option<String>) -> Result<(), JsError> {
        let steps: Vec<Step> = serde_json::from_str(steps_json).map_err(|e| JsError::new(&format!("steps: {e}")))?;
        let mut s = self.shared.borrow_mut();
        s.incoming.push_back(Incoming::Steps { steps, author, hash });
        s.repaint();
        Ok(())
    }

    /// Checks this copy against the server's hash after this person's own steps, once the steps
    /// queued before it have run (and before any queued after it).
    pub fn verify(&self, hash: String) {
        let mut s = self.shared.borrow_mut();
        s.incoming.push_back(Incoming::Verify(hash));
        s.repaint();
    }

    #[wasm_bindgen(js_name = setReadOnly)]
    pub fn set_read_only(&self, read_only: bool) {
        let mut s = self.shared.borrow_mut();
        s.read_only = read_only;
        s.repaint();
    }

    /// The document's name, shown in WordCraft's title bar.
    #[wasm_bindgen(js_name = setTitle)]
    pub fn set_title(&self, title: String) {
        let mut s = self.shared.borrow_mut();
        s.title = title;
        s.repaint();
    }

    /// The name comments and tracked changes are signed with.
    #[wasm_bindgen(js_name = setAuthor)]
    pub fn set_author(&self, name: String) {
        let mut s = self.shared.borrow_mut();
        s.author = name;
        s.repaint();
    }

    /// The comments to highlight (JSON `[{ quote, active? }]`), replacing the last set.
    #[wasm_bindgen(js_name = setMarks)]
    pub fn set_marks(&self, marks_json: &str) -> Result<(), JsError> {
        let marks: Vec<Mark> = serde_json::from_str(marks_json).map_err(|e| JsError::new(&format!("marks: {e}")))?;
        let mut s = self.shared.borrow_mut();
        s.marks = marks;
        s.repaint();
        Ok(())
    }

    /// Selects these words (the first place they are) and scrolls to them.
    pub fn select(&self, quote: String) {
        let mut s = self.shared.borrow_mut();
        s.goto = Some(Goto::Quote(quote));
        s.repaint();
    }

    /// Selects the figure `key` and `n` name, and scrolls to it.
    #[wasm_bindgen(js_name = selectFigure)]
    pub fn select_figure(&self, key: String, n: usize) {
        let mut s = self.shared.borrow_mut();
        s.goto = Some(Goto::Figure(FigureRef { key, n }));
        s.repaint();
    }

    /// `f(quote, mark, figure)` whenever the selection changes: the selected words (empty for a
    /// caret or a figure), the index in the marks of the comment the caret or selection is in, or
    /// -1, and the selected figure (JSON `{ index, kind, name, key, n }`, or empty).
    #[wasm_bindgen(js_name = onSelection)]
    pub fn on_selection(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_selection = Some(f);
    }

    /// `f(rect)` whenever the selected words (or figure) move on the canvas, for the page's ask box:
    /// `{ x, y, w, h }`, the part of the selection in view (as WordCraft places its mini toolbar) in
    /// CSS pixels from the canvas's top-left; null for a caret, while a menu or dialog is open and
    /// while the pointer is held down (words being selected).
    #[wasm_bindgen(js_name = onTarget)]
    pub fn on_target(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_target = Some(f);
    }

    /// `f(quote, figure)` when the person asks WordCraft for a new comment (Review › New Comment,
    /// the comment button, right-click): the page starts a Folio comment on the selected words, or
    /// on the selected figure (JSON as for `onSelection`, or empty), instead.
    #[wasm_bindgen(js_name = onComment)]
    pub fn on_comment(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_comment = Some(f);
    }

    /// `f(stepsJson, hashAfter)` for every batch of steps this person makes.
    #[wasm_bindgen(js_name = onSteps)]
    pub fn on_steps(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_steps = Some(f);
    }

    /// `f()` when a viewer or commenter tried to change the document (it was taken back).
    #[wasm_bindgen(js_name = onBlocked)]
    pub fn on_blocked(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_blocked = Some(f);
    }

    /// `f()` when the person opens WordCraft's File page (the File tab, Alt+F, Ctrl+O, Ctrl+P):
    /// the page opens its own menu (downloads) instead, and WordCraft's page never shows.
    #[wasm_bindgen(js_name = onFile)]
    pub fn on_file(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_file = Some(f);
    }

    /// `f(reason)` when this copy no longer matches the server's and must be reloaded.
    #[wasm_bindgen(js_name = onMismatch)]
    pub fn on_mismatch(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_mismatch = Some(f);
    }

    pub fn destroy(&self) {
        self.runner.destroy();
    }
}

struct Shell {
    app: WordApp,
    inbox: Inbox,
    shared: Rc<RefCell<Shared>>,
    /// Folio's document has arrived (until then WordCraft would show its start page).
    loaded: bool,
    /// The id WordCraft gives Folio's document while it is open here.
    doc: Option<u64>,
    /// Where the recording and the selection stood when this frame began.
    mark: Option<sync::Mark>,
    /// The document when this frame began, kept when the frame has input that could change it.
    before: Option<Document>,
    /// This frame has keyboard, pointer or file input.
    input: bool,
    /// A read-only change was taken back and the page told, until the next frame without one.
    blocked: bool,
    /// The comment marks as last found: the document revision, the marks, and where each one is.
    marked: Option<(u64, Vec<Mark>, Vec<Option<(Pos, Pos)>>)>,
    /// The selection last reported.
    selection: Option<wordcraft_engine::Selection>,
    /// Where the selection was last reported on the canvas (see `on_target`).
    target: Option<[f32; 4]>,
    /// The selection when this frame began, and whether WordCraft's Comments pane was open.
    start: Option<(wordcraft_engine::Selection, bool)>,
    /// Where WordCraft's hidden buttons were in the last frame: the pointer is kept away from there.
    hidden: Vec<egui::Rect>,
}

impl Shell {
    fn mismatch(&self, why: &str) {
        log::warn!("document copy out of step: {why}");
        if let Some(f) = self.shared.borrow().on_mismatch.clone() {
            let _ = f.call1(&JsValue::NULL, &JsValue::from_str(why));
        }
    }

    /// This person just changed their copy: hashes queued before it describe the server's copy
    /// without that change, so they can't be compared with this one any more. The hash that comes
    /// back with this person's own steps checks everything.
    fn outdate_queued_hashes(&self) {
        let mut s = self.shared.borrow_mut();
        s.incoming.retain(|i| !matches!(i, Incoming::Verify(_)));
        for i in s.incoming.iter_mut() {
            if let Incoming::Steps { hash, .. } = i {
                *hash = None;
            }
        }
    }

    /// What the page asked for since the last frame: a document, other people's steps, a check.
    /// Then the frame's starting point is noted, so what this person does in it can be told apart.
    fn before_frame(&mut self) {
        let load = self.shared.borrow_mut().load.take();
        if let Some((bytes, hash)) = load {
            match sync::open(&bytes, "document.docx") {
                Ok(fresh) => {
                    // A reload keeps the person where they were.
                    let place = sync::place(&self.app.session);
                    self.app.session.set_document(fresh.doc);
                    if self.loaded {
                        sync::restore(&mut self.app.session, place);
                    }
                    self.loaded = true;
                    self.app.session.dirty = false;
                    let got = sync::session_hash(&self.app.session);
                    if hash.is_some_and(|h| h != got) {
                        self.mismatch("the loaded document hashes differently from the server's copy");
                    }
                }
                Err(e) => self.mismatch(&format!("could not open the document: {e}")),
            }
        }
        loop {
            let next = self.shared.borrow_mut().incoming.pop_front();
            match next {
                None => break,
                Some(Incoming::Verify(hash)) => {
                    if sync::session_hash(&self.app.session) != hash {
                        self.mismatch("after this person's change");
                    }
                }
                Some(Incoming::Steps { steps, author, hash }) => {
                    let place = sync::place(&self.app.session);
                    let result = sync::replay(&mut self.app.session, &steps, author.as_deref());
                    let got = sync::session_hash(&self.app.session);
                    sync::restore(&mut self.app.session, place);
                    match result {
                        Err(e) => self.mismatch(&e),
                        Ok(()) if hash.as_ref().is_some_and(|h| *h != got) => self.mismatch("after someone else's change"),
                        Ok(()) => {}
                    }
                }
            }
        }
        if self.loaded {
            self.doc = Some(self.app.session.document_id());
            // Named as the item, as a host page names the file it opens: the title bar shows it,
            // and Save goes to the host (Folio, which has it already).
            let title = self.shared.borrow().title.replace(['/', '\\'], "-");
            let path = std::path::PathBuf::from(format!("{}.docx", if title.trim().is_empty() { "Document" } else { title.trim() }));
            if self.app.session.path.as_ref() != Some(&path) {
                self.app.session.path = Some(path);
            }
        }
        folio_look(&mut self.app);
        let author = self.shared.borrow().author.clone();
        if !author.is_empty() {
            self.app.session.author = author;
        }
        let goto = self.shared.borrow_mut().goto.take();
        match goto {
            Some(Goto::Quote(quote)) if self.find(&quote).is_some() => {
                let _ = self.app.session.run("select.text", &serde_json::json!({ "text": quote }));
                self.app.canvas.scroll_to_caret = true;
            }
            Some(Goto::Figure(f)) => {
                if let Some(found) = sync::find_figure(&self.app.session.doc, &f.key, f.n) {
                    self.app.session.sel = found.selection();
                    self.app.canvas.scroll_to_caret = true;
                }
            }
            _ => {}
        }
        self.highlight();
        // Moving to a comment is this person's own: `mark` starts the recording afresh.
        self.mark = Some(sync::mark(&mut self.app.session));
        self.start = Some((self.app.session.sel.clone(), self.app.session.view.comments_pane));
        let pending_files = !self.inbox.lock().unwrap_or_else(|e| e.into_inner()).is_empty();
        self.before = (self.input || pending_files).then(|| self.app.session.doc.clone());
    }

    /// Hands the frame's steps to the page when the document changed, and takes a viewer's change back.
    fn after_frame(&mut self) {
        let mut steps = self.mark.take().map(|m| sync::steps_since(&mut self.app.session, m)).unwrap_or_default();
        let mut before = self.before.take();
        // File › New (Ctrl+N) and the like open another document: it is closed again, Folio's comes
        // back, and nothing from this frame is sent (it may have been typed into the other one).
        if !self.keep_one_document() {
            self.app.session.dirty = false;
            return;
        }
        // WordCraft's New Comment would write a comment into the file (marks around the selection)
        // and open its Comments pane; Folio's goes beside it, on what was selected when the person
        // asked. The file and the pane are put back as they were.
        let start = self.start.take();
        if steps.iter().any(|s| s.id == "review.newComment") {
            if let Some(b) = before.take() {
                self.app.session.set_document(b);
                if let Some((sel, pane)) = start {
                    self.app.session.sel = sel;
                    self.app.session.view.comments_pane = pane;
                }
            }
            let quote = self.app.session.selected_text();
            let figure = sync::selected_figure(&self.app.session);
            steps.clear();
            if let Some(f) = self.shared.borrow().on_comment.clone() {
                let _ = f.call2(&JsValue::NULL, &JsValue::from_str(&quote), &JsValue::from_str(&figure_json(figure.as_ref())));
            }
        }
        let changed = match &before {
            Some(b) => !b.same_content(&self.app.session.doc),
            None => sync::edits(&steps),
        };
        let read_only = self.shared.borrow().read_only;
        if changed && read_only {
            if let Some(b) = before {
                let place = sync::place(&self.app.session);
                self.app.session.set_document(b);
                sync::restore(&mut self.app.session, place);
            } else {
                self.mismatch("a viewer's change could not be taken back");
            }
            if !self.blocked
                && let Some(f) = self.shared.borrow().on_blocked.clone()
            {
                let _ = f.call0(&JsValue::NULL);
            }
            self.blocked = true;
        } else {
            self.blocked = false;
            if changed {
                // Undo and Redo aren't recorded: the whole document goes instead.
                if !sync::edits(&steps) {
                    match sync::replace_step(&self.app.session) {
                        Ok(step) => steps = vec![step],
                        Err(e) => return self.mismatch(&format!("could not send the document: {e}")),
                    }
                }
                self.outdate_queued_hashes();
                let hash = sync::session_hash(&self.app.session);
                let f = self.shared.borrow().on_steps.clone();
                if let (Some(f), Ok(json)) = (f, serde_json::to_string(&steps)) {
                    let _ = f.call2(&JsValue::NULL, &JsValue::from_str(&json), &JsValue::from_str(&hash));
                }
            }
        }
        // Every change is on its way to the server, which keeps it: nothing is unsaved here.
        self.app.session.dirty = false;
        self.report_selection();
    }

    /// Closes every document but Folio's and shows Folio's. False when another one was open (or
    /// Folio's was closed, and the page loads it again).
    fn keep_one_document(&mut self) -> bool {
        let Some(ours) = self.doc else { return true };
        let s = &mut self.app.session;
        if s.document_id() == ours && s.documents().len() == 1 {
            return true;
        }
        if !s.is_open(ours) {
            self.mismatch("the document was closed");
            return false;
        }
        let _ = s.switch_document(ours);
        for other in s.documents().into_iter().filter(|d| d.id != ours) {
            let _ = s.close_document(other.id);
        }
        s.ui_requests.clear();
        self.selection = None;
        false
    }

    /// Where `quote` first is in the document, as WordCraft's own Select Text finds it. The
    /// selection, the recording and the requests to the UI are left as they were.
    fn find(&mut self, quote: &str) -> Option<(Pos, Pos)> {
        let s = &mut self.app.session;
        let (sel, requests, status) = (s.sel.clone(), s.ui_requests.len(), s.status.clone());
        let found = s.run("select.text", &serde_json::json!({ "text": quote })).ok().map(|_| s.sel.ordered());
        s.sel = sel;
        s.ui_requests.truncate(requests);
        s.status = status;
        found
    }

    /// Marks the commented words and figures with WordCraft's Reading Highlight, found again when
    /// the document or the comments change.
    fn highlight(&mut self) {
        let marks = self.shared.borrow().marks.clone();
        let rev = self.app.session.rev();
        let stale = self.marked.as_ref().is_none_or(|(r, m, _)| *r != rev || *m != marks);
        if stale {
            let figures = if marks.iter().any(|m| m.figure.is_some()) { sync::figures(&self.app.session.doc) } else { Vec::new() };
            let places = marks
                .iter()
                .map(|m| match &m.figure {
                    Some(r) => figures.iter().find(|f| f.key == r.key && f.n == r.n).map(|f| f.selection().ordered()),
                    None => self.find(&m.quote),
                })
                .collect();
            self.marked = Some((rev, marks, places));
        }
        let ranges: Vec<(Pos, Pos)> = self.marked.as_ref().map(|(_, _, p)| p.iter().flatten().cloned().collect()).unwrap_or_default();
        let find = &mut self.app.session.find;
        find.highlight = !ranges.is_empty();
        find.highlights = Some((rev, ranges));
    }

    /// Tells the page what is selected when that changes, and which comment it is in.
    fn report_selection(&mut self) {
        let sel = self.app.session.sel.clone();
        if self.selection.as_ref() == Some(&sel) {
            return;
        }
        self.selection = Some(sel.clone());
        let (a, b) = sel.ordered();
        let inside = self.marked.as_ref().and_then(|(_, _, places)| {
            places.iter().position(|p| p.as_ref().is_some_and(|(s, e)| *s <= a && b <= *e))
        });
        let quote = if sel.is_collapsed() { String::new() } else { self.app.session.selected_text() };
        let figure = sync::selected_figure(&self.app.session);
        if let Some(f) = self.shared.borrow().on_selection.clone() {
            let _ = f.call3(
                &JsValue::NULL,
                &JsValue::from_str(&quote),
                &JsValue::from(inside.map_or(-1, |i| i as i32)),
                &JsValue::from_str(&figure_json(figure.as_ref())),
            );
        }
    }

    /// WordCraft's Share, Editing (mode) and Comments buttons at the right end of its tab strip.
    /// WordCraft has no setting for them, so once it has laid the frame out they are found (the
    /// group of widgets furthest right in the strip), what they painted is taken back, keyboard
    /// focus is moved off them, and `raw_input_hook` keeps the pointer away from where they are.
    fn hide_buttons(&mut self, ctx: &egui::Context, full: egui::Rect) {
        let strip = egui::Rect::from_min_size(full.min, egui::vec2(full.width(), TAB_STRIP));
        let widgets: Vec<egui::WidgetRect> = ctx.viewport(|v| {
            v.this_pass.widgets.layers().flat_map(|(_, w)| w.iter().copied()).filter(|w| w.sense.senses_click() && strip.contains_rect(w.rect)).collect()
        });
        let last = widgets.iter().max_by(|a, b| a.rect.max.x.total_cmp(&b.rect.max.x));
        let group: Vec<egui::WidgetRect> = last.map(|l| widgets.iter().filter(|w| w.parent_id == l.parent_id).copied().collect()).unwrap_or_default();
        if group.len() != 3 {
            // Not the three buttons as WordCraft draws them (another WordCraft, or nothing laid out):
            // nothing is hidden rather than the wrong thing.
            if !self.hidden.is_empty() {
                log::warn!("WordCraft's Share, Editing and Comments buttons not found ({} in the group)", group.len());
            }
            self.hidden.clear();
            return;
        }
        let rects: Vec<egui::Rect> = group.iter().map(|w| w.rect.union(w.interact_rect)).collect();
        unpaint(ctx, group[0].layer_id, &rects);
        ctx.memory_mut(|m| {
            for w in &group {
                if m.focused() == Some(w.id) {
                    m.surrender_focus(w.id);
                }
            }
        });
        self.hidden = rects;
    }

    /// WordCraft's File page is for files on a computer: whatever opened it opens Folio's menu
    /// instead, and the pass that drew it is discarded, so it never shows.
    fn leave_file_page(&mut self, ctx: &egui::Context) {
        if !self.app.ui.backstage {
            return;
        }
        self.app.ui.backstage = false;
        ctx.request_discard("Folio has no File page");
        if let Some(f) = self.shared.borrow().on_file.clone() {
            let _ = f.call0(&JsValue::NULL);
        }
    }
}

impl eframe::App for Shell {
    fn logic(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        self.before_frame();
        self.app.logic(ctx);
    }

    /// Dropped files are read asynchronously (browsers can't read them at once) and arrive through
    /// the inbox, as in WordCraft's own web shell.
    fn raw_input_hook(&mut self, ctx: &egui::Context, raw: &mut egui::RawInput) {
        keep_pointer_away(raw, &self.hidden);
        self.input = !raw.events.is_empty() || !raw.dropped_files.is_empty();
        for f in std::mem::take(&mut raw.dropped_files) {
            let inbox = self.inbox.clone();
            let ctx = ctx.clone();
            wasm_bindgen_futures::spawn_local(async move {
                let name = f.path().file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "dropped".into());
                match f.bytes_async().await {
                    Ok(bytes) => {
                        inbox.lock().unwrap_or_else(|e| e.into_inner()).push((name, bytes));
                        ctx.request_repaint();
                    }
                    Err(e) => log::error!("couldn't read dropped file {name}: {e}"),
                }
            });
        }
        self.app.raw_input_hook(ctx, raw);
    }

    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        // Before Folio's document arrives WordCraft would show a blank document of its own.
        if !self.loaded {
            egui::CentralPanel::default().frame(egui::Frame::NONE.fill(Color32::WHITE)).show(ui, |_| {});
            self.mark = None;
            self.before = None;
            return;
        }
        // WordCraft's title bar (AutoSave, Save, Undo, the document's name, its search) is for a
        // window of its own: WordCraft is laid out from that much higher up, and the strip is cut off.
        let full = ui.max_rect();
        let laid_out = egui::Rect::from_min_max(egui::pos2(full.min.x, full.min.y - TITLE_BAR), full.max);
        let mut inner = ui.new_child(egui::UiBuilder::new().max_rect(laid_out));
        inner.set_clip_rect(full);
        self.app.ui(&mut inner);
        self.hide_buttons(ui.ctx(), full);
        self.leave_file_page(ui.ctx());
        self.after_frame();
        self.report_target(ui.ctx());
    }
}

impl Shell {
    /// Reports where the selection is on the canvas when that changes (see `on_target`).
    fn report_target(&mut self, ctx: &egui::Context) {
        let busy = egui::Popup::is_any_open(ctx) || ctx.input(|i| i.pointer.any_down()) || self.app.dialog.is_some() || self.app.canvas.context_menu_open;
        let now = if busy || self.app.session.sel.is_collapsed() {
            None
        } else {
            // egui points to CSS pixels (eframe draws at the device's pixel ratio times this).
            let z = ctx.zoom_factor();
            self.app.canvas.mini_anchor.filter(|r| r.is_positive()).map(|r| [r.min.x, r.min.y, r.width(), r.height()].map(|v| (v * z).round()))
        };
        if now == self.target {
            return;
        }
        self.target = now;
        if let Some(f) = self.shared.borrow().on_target.clone() {
            let arg = now.map_or(JsValue::NULL, |[x, y, w, h]| {
                let o = js_sys::Object::new();
                for (k, v) in [("x", x), ("y", y), ("w", w), ("h", h)] {
                    let _ = js_sys::Reflect::set(&o, &JsValue::from_str(k), &JsValue::from(v));
                }
                o.into()
            });
            let _ = f.call1(&JsValue::NULL, &arg);
        }
    }
}

/// A figure for the page (JSON), or empty for none.
fn figure_json(figure: Option<&sync::Figure>) -> String {
    figure.and_then(|f| serde_json::to_string(f).ok()).unwrap_or_default()
}

/// The height of WordCraft's title bar in a browser (`chrome::title_bar`, not the macOS one).
const TITLE_BAR: f32 = 38.0;
/// The height of WordCraft's tab strip, below the title bar (`ribbon.rs`).
const TAB_STRIP: f32 = 30.0;

/// Takes back what was painted this frame on `layer` entirely inside one of `rects`.
fn unpaint(ctx: &egui::Context, layer: egui::LayerId, rects: &[egui::Rect]) {
    ctx.graphics_mut(|g| {
        let list = g.entry(layer);
        let inside: Vec<usize> = list
            .all_entries()
            .enumerate()
            .filter(|(_, s)| {
                let b = s.shape.visual_bounding_rect();
                b.is_positive() && rects.iter().any(|r| r.expand(1.0).contains_rect(b))
            })
            .map(|(i, _)| i)
            .collect();
        for i in inside {
            list.mutate_shape(egui::layers::ShapeIdx(i), |s| s.clip_rect = egui::Rect::NOTHING);
        }
    });
}

/// Keeps clicks, touches and hovering off `rects`: a press there is dropped, and the pointer
/// moving there counts as leaving (so nothing there highlights or shows a tooltip).
fn keep_pointer_away(raw: &mut egui::RawInput, rects: &[egui::Rect]) {
    if rects.is_empty() {
        return;
    }
    let hit = |p: egui::Pos2| rects.iter().any(|r| r.contains(p));
    raw.events.retain_mut(|e| match e {
        egui::Event::PointerButton { pos, .. } | egui::Event::Touch { pos, .. } => !hit(*pos),
        egui::Event::PointerMoved(p) if hit(*p) => {
            *e = egui::Event::PointerGone;
            true
        }
        _ => true,
    });
}

/// The ribbon tabs a Folio document shows; WordCraft's others (Draw, Design, Mailings, Developer,
/// Zotero, Help) are hidden. File stays: it opens Folio's menu.
const SHOWN_TABS: [&str; 6] = ["Home", "Insert", "Layout", "References", "Review", "View"];

fn folio_ribbon() -> wordcraft_engine::RibbonLayout {
    let tabs = wordcraft_engine::ribbon::TABS
        .iter()
        .skip(1)
        .map(|name| wordcraft_engine::ribbon::TabEntry { name: name.to_string(), custom: false, hidden: !SHOWN_TABS.contains(name), groups: Vec::new() })
        .collect();
    wordcraft_engine::RibbonLayout { tabs, qat: None }
}

/// Folio's look: light like its pages whatever the computer's setting, white pages, the tabs a
/// document needs, and no link to WordCraft's community chat. Set again every frame, so
/// WordCraft's own options can't change it here.
fn folio_look(app: &mut WordApp) {
    app.ui.theme = wordcraft_ui_egui::theme::Appearance::Light;
    app.ui.dark_page = false;
    app.ui.show_discord = false;
    app.ui.backstage = false;
    let ribbon = folio_ribbon();
    if app.session.ribbon != ribbon {
        app.session.ribbon = ribbon;
    }
}

// ---- browser services (after WordCraft's apps/wordcraft-web/src/web.rs) ----

const PICTURE_EXTS: &[&str] = &["png", "jpg", "jpeg", "gif", "webp", "bmp", "tif", "tiff", "svg"];

fn services(inbox: Inbox, ctx: egui::Context) -> Services {
    let open_inbox = inbox.clone();
    Services {
        open_async: Some(Box::new(move |purpose: &str| {
            // Only pictures come from the computer: Folio's document stays the one open, and
            // Folio makes a new document from a .docx with its own upload.
            if purpose != "picture" {
                return;
            }
            let inbox = open_inbox.clone();
            let ctx = ctx.clone();
            wasm_bindgen_futures::spawn_local(async move {
                let Some(file) = rfd::AsyncFileDialog::new().add_filter("Pictures", PICTURE_EXTS).pick_file().await else { return };
                let bytes = file.read().await;
                inbox.lock().unwrap_or_else(|e| e.into_inner()).push((file.file_name(), bytes));
                ctx.request_repaint();
            });
        })),
        pick_save: Some(Box::new(|name: &str| Some(name.to_string()))),
        download: Some(Box::new(|name: &str, bytes: &[u8]| {
            // Save hands over the .docx: the server already keeps every change, and Folio's menu
            // downloads Word and PDF.
            if name.ends_with(".docx") {
                return Ok(());
            }
            download(name, bytes)
        })),
        // Folio keeps every change as it is made: Save (and AutoSave) has nothing left to do.
        host_save: Some(Box::new(|_name: &str, _bytes: &[u8], _save_as: bool| Ok(()))),
        inbox: Some(inbox),
        ..Default::default()
    }
}

/// Hands bytes to the browser as a file download named after the last part of `path`.
fn download(path: &str, bytes: &[u8]) -> Result<(), String> {
    let js = |e: JsValue| format!("{e:?}");
    let name = std::path::Path::new(path).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "document".into());
    let window = web_sys::window().ok_or("no window")?;
    let document = window.document().ok_or("no document")?;
    let parts = js_sys::Array::of1(&js_sys::Uint8Array::from(bytes));
    let blob = web_sys::Blob::new_with_u8_array_sequence(&parts).map_err(js)?;
    let url = web_sys::Url::create_object_url_with_blob(&blob).map_err(js)?;
    let a: web_sys::HtmlAnchorElement = document.create_element("a").map_err(js)?.dyn_into().map_err(|_| "not an anchor")?;
    a.set_href(&url);
    a.set_download(&name);
    a.click();
    web_sys::Url::revoke_object_url(&url).map_err(js)?;
    Ok(())
}
