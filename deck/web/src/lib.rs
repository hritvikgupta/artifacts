//! DeckCraft (https://github.com/storytold/deckcraft) inside a Folio page, without an iframe: the
//! presentation editor runs on a `<canvas>` the page hands over.
//!
//! The page gives it the presentation and other people's steps, and hears every step this person
//! makes (with the content hash after it), what they have selected, and when this copy no longer
//! matches the server's. Viewers and commenters can look, select and comment, but a change they
//! make is taken back at once and never sent.
//!
//! Folio's comments live beside the presentation, not in it: the page says which slides and shapes
//! have one, and they are outlined on the slide the way a commented passage is highlighted in a
//! document. DeckCraft's own New Comment asks the page to start a Folio comment on what is selected.
//!
//! The deck lives on Folio's server, so DeckCraft's File page (New, Open, Save, Print, Recent) and
//! its file buttons are left out: whatever would open the page opens Folio's menu instead, and
//! Folio's deck stays the one open presentation. Folio's own bar holds the deck's name and the
//! comments, so DeckCraft's title bar (quick access, name, Present, Search, Light/Dark) and its status
//! bar's Comments button are hidden. The slide show still starts from the Slide Show tab or F5.
//!
//! The browser services (file pickers, dropped files, downloads) follow DeckCraft's own web shell,
//! `apps/deckcraft-web/src/web.rs`.

use std::cell::RefCell;
use std::collections::VecDeque;
use std::rc::Rc;
use std::sync::Arc;

use deckcraft_engine::Session;
use deckcraft_engine::model::Presentation;
use deckcraft_ui_egui::ribbon::TITLE_H;
use deckcraft_ui_egui::{Inbox, InboxEvent, InboxFile, Services, SlideApp};
use egui::{Color32, CornerRadius, Rect, Stroke, StrokeKind, pos2};
use folio_deck_sync::{self as sync, Step};
use serde::Deserialize;
use wasm_bindgen::JsCast as _;
use wasm_bindgen::prelude::*;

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
    /// The steps that follow are an agent's: the swarm shows them, where the agent worked.
    Agent,
}

/// A Folio comment's place: a slide, one shape on it (ids, which moving slides doesn't change), or
/// words in that shape's text (`quote`, last seen between `from` and `to`).
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Mark {
    slide_id: u32,
    #[serde(default)]
    shape: Option<u32>,
    #[serde(default)]
    quote: Option<String>,
    #[serde(default)]
    from: Option<(usize, usize)>,
    #[serde(default)]
    to: Option<(usize, usize)>,
    /// Table cells, first and last (row, column), 0-based.
    #[serde(default)]
    cells: Option<((usize, usize), (usize, usize))>,
    /// The comment open in the panel.
    #[serde(default)]
    active: bool,
}

struct Goto {
    slide_id: u32,
    shape: Option<u32>,
}

#[derive(Default)]
struct Shared {
    /// A presentation to show instead of the current one (DeckCraft's file), and the server's hash of it.
    load: Option<(Vec<u8>, Option<String>)>,
    /// The deck's name, shown in DeckCraft's title bar.
    title: String,
    incoming: VecDeque<Incoming>,
    read_only: bool,
    goto: Option<Goto>,
    present: Option<usize>,
    fonts_changed: bool,
    author: String,
    marks: Vec<Mark>,
    on_steps: Option<js_sys::Function>,
    on_selection: Option<js_sys::Function>,
    on_mismatch: Option<js_sys::Function>,
    on_comment: Option<js_sys::Function>,
    on_blocked: Option<js_sys::Function>,
    on_show: Option<js_sys::Function>,
    on_comments: Option<js_sys::Function>,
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

/// One presentation on one canvas.
#[wasm_bindgen]
pub struct DeckEditor {
    shared: Rc<RefCell<Shared>>,
    runner: eframe::WebRunner,
}

impl Default for DeckEditor {
    fn default() -> Self {
        Self::new()
    }
}

#[wasm_bindgen]
impl DeckEditor {
    #[wasm_bindgen(constructor)]
    pub fn new() -> DeckEditor {
        DeckEditor { shared: Rc::default(), runner: eframe::WebRunner::new() }
    }

    /// Starts DeckCraft on `canvas`; resolves once it runs.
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
                        deckcraft_ui_egui::install_ime_pass_hooks(&cc.egui_ctx);
                        let inbox = Inbox::default();
                        let mut app = SlideApp::new(Session::new(), services(inbox.clone(), cc.egui_ctx.clone()));
                        // Folio's pages are light; the editor matches them whatever the computer's setting.
                        app.ui.brightness = deckcraft_ui_egui::theme::Brightness::Light;
                        app.ui.qat.retain(|q| !file_command(&q.id));
                        // The slide first: the ribbon is collapsed to its tabs; a tab shows its
                        // groups over the slide, and the row's arrow pins them.
                        app.ui.ribbon_collapsed = true;
                        Ok(Box::new(Shell { app, inbox, shared, doc: None, mark: None, before: None, selection: None, target: None, blocked: false, showing: false, hidden: Vec::new() }))
                    }),
                )
                .await?;
            Ok(JsValue::UNDEFINED)
        })
    }

    /// Shows this presentation (DeckCraft's file) instead of the current one. `hash` is the server's hash of it.
    pub fn load(&self, bytes: Vec<u8>, hash: Option<String>) {
        let mut s = self.shared.borrow_mut();
        s.load = Some((bytes, hash));
        s.incoming.clear();
        s.repaint();
    }

    /// Applies steps someone else made (JSON array), in order after any queued before.
    pub fn agent_step(&self) {
        let mut s = self.shared.borrow_mut();
        s.incoming.push_back(Incoming::Agent);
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

    /// Adds a font (TTF/OTF bytes) that slides are drawn with, for every deck on the page. Returns
    /// the number of faces added.
    #[wasm_bindgen(js_name = addFont)]
    pub fn add_font(bytes: Vec<u8>) -> usize {
        sync::add_font(bytes)
    }

    /// The font families a deck file's text uses (with the metric twin of each Office font), as
    /// JSON: what to add before loading it.
    #[wasm_bindgen(js_name = fontsNeeded)]
    pub fn fonts_needed(bytes: &[u8]) -> String {
        sync::open(bytes, "deck.deckcraft", "")
            .ok()
            .and_then(|s| s.doc().ok().map(|d| sync::fonts_needed(&d.doc)))
            .and_then(|f| serde_json::to_string(&f).ok())
            .unwrap_or_else(|| "[]".into())
    }

    /// Fonts were added after the deck was shown: it is drawn again with them.
    #[wasm_bindgen(js_name = fontsChanged)]
    pub fn fonts_changed(&self) {
        let mut s = self.shared.borrow_mut();
        s.fonts_changed = true;
        s.repaint();
    }

    /// The deck's name, for DeckCraft's title bar.
    #[wasm_bindgen(js_name = setTitle)]
    pub fn set_title(&self, title: String) {
        let mut s = self.shared.borrow_mut();
        s.title = title;
        s.repaint();
    }

    /// `f(showing)` when the slide show starts (`true`) and ends (`false`), so the page can fill the screen with it.
    #[wasm_bindgen(js_name = onShow)]
    pub fn on_show(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_show = Some(f);
    }

    /// `f()` when the person opens DeckCraft's comments pane: the page shows Folio's comments instead.
    #[wasm_bindgen(js_name = onComments)]
    pub fn on_comments(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_comments = Some(f);
    }

    /// `f()` when the person opens DeckCraft's File page (the File tab, Home, Alt+F, Print): the
    /// page opens its own menu (downloads) instead, and DeckCraft's page never shows.
    #[wasm_bindgen(js_name = onFile)]
    pub fn on_file(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_file = Some(f);
    }

    /// The name changes and DeckCraft's own records are signed with.
    #[wasm_bindgen(js_name = setAuthor)]
    pub fn set_author(&self, name: String) {
        self.shared.borrow_mut().author = name;
    }

    /// Goes to the slide `slide_id` and selects the shape `shape` on it, if given.
    pub fn select(&self, slide_id: u32, shape: Option<u32>) {
        let mut s = self.shared.borrow_mut();
        s.goto = Some(Goto { slide_id, shape });
        s.repaint();
    }

    /// Starts the slide show at slide `from` (0-based) on this canvas; Esc ends it.
    pub fn present(&self, from: usize) {
        let mut s = self.shared.borrow_mut();
        s.present = Some(from);
        s.repaint();
    }

    /// The comments to outline (JSON `[{ slideId, shape?, active? }]`), replacing the last set.
    #[wasm_bindgen(js_name = setMarks)]
    pub fn set_marks(&self, marks_json: &str) -> Result<(), JsError> {
        let marks: Vec<Mark> = serde_json::from_str(marks_json).map_err(|e| JsError::new(&format!("marks: {e}")))?;
        let mut s = self.shared.borrow_mut();
        s.marks = marks;
        s.repaint();
        Ok(())
    }

    /// `f(stepsJson, hashAfter)` for every batch of steps this person makes.
    #[wasm_bindgen(js_name = onSteps)]
    pub fn on_steps(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_steps = Some(f);
    }

    /// `f(slideIndex, slideId, shapeId, label, text, cells)` whenever the current slide, the selected
    /// shape or the text selection changes: `shapeId` and `label` are null when no shape is
    /// selected; `text` is `{ from: [para, ch], to: [para, ch], quote }` while text in the shape
    /// is being edited (`quote` empty for a caret), else null; `cells` is `{ from: [row, col], to:
    /// [row, col], text }` (0-based, `text` the first cell's) for selected table cells, else null.
    #[wasm_bindgen(js_name = onSelection)]
    pub fn on_selection(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_selection = Some(f);
    }

    /// `f(rect)` whenever the selected shape moves on the canvas, for the page's ask box: `{ x, y,
    /// w, h }`, the part of the shape in view in CSS pixels from the canvas's top-left; null when no
    /// shape is selected or it is out of view, and while a menu is open, the pointer is held down
    /// (a shape being dragged) or a slide show runs.
    #[wasm_bindgen(js_name = onTarget)]
    pub fn on_target(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_target = Some(f);
    }

    /// `f()` when the person asks DeckCraft for a new comment (Review tab, Insert tab, right-click):
    /// the page starts a Folio comment on the selection instead.
    #[wasm_bindgen(js_name = onComment)]
    pub fn on_comment(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_comment = Some(f);
    }

    /// `f()` when a viewer or commenter tried to change the presentation (it was taken back).
    #[wasm_bindgen(js_name = onBlocked)]
    pub fn on_blocked(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_blocked = Some(f);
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
    app: SlideApp,
    inbox: Inbox,
    shared: Rc<RefCell<Shared>>,
    /// The uid of Folio's presentation in the session.
    doc: Option<u64>,
    /// Where DeckCraft's journal and the selection stood when this frame began.
    mark: Option<sync::Mark>,
    before: Option<Arc<Presentation>>,
    /// The selection last reported: slide id, shape id, text range, table cells.
    selection: Option<(u32, Option<u32>, Option<(sync::TextPos, sync::TextPos)>, Option<((usize, usize), (usize, usize))>)>,
    /// Where the selected shape was last reported on the canvas (see `on_target`).
    target: Option<[f32; 4]>,
    /// A read-only change was taken back and the page told, until the next frame without one.
    blocked: bool,
    /// The slide show was running at the end of the last frame.
    showing: bool,
    /// Where DeckCraft's hidden Comments buttons were in the last frame: the pointer is kept away.
    hidden: Vec<egui::Rect>,
}

impl Shell {
    fn mismatch(&self, why: &str) {
        log::warn!("presentation copy out of step: {why}");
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

    /// Someone is in the middle of something (dragging, typing with an input method) that other
    /// people's steps would cut through: those wait until it is finished.
    fn busy(&self) -> bool {
        self.app.session.active().is_some_and(|d| d.interaction.is_some() || d.composition.is_some())
    }

    /// What the page asked for since the last frame: a presentation, other people's steps, a
    /// check, a place to go. Then the frame's starting point is noted, so what this person does in
    /// it can be told apart.
    fn before_frame(&mut self) {
        let (load, goto, present, fonts_changed) = {
            let mut s = self.shared.borrow_mut();
            (s.load.take(), s.goto.take(), s.present.take(), std::mem::take(&mut s.fonts_changed))
        };
        if fonts_changed && let Some(d) = self.app.session.active_mut() {
            d.missing_fonts = sync::missing_fonts(&d.doc);
            d.revision += 1;
        }
        if let Some((bytes, hash)) = load {
            match sync::open(&bytes, "deck.deckcraft", "Presentation") {
                Ok(fresh) => {
                    // A reload keeps the person where they were: the slide, the selected shapes, the caret.
                    let place = sync::place(&self.app.session);
                    self.replace_session(fresh);
                    if let Some(p) = place {
                        sync::restore(&mut self.app.session, p);
                    }
                    // DeckCraft names every font not loaded by its name; one drawn with its metric
                    // twin (Arial with Liberation Sans) looks and breaks the same, so it isn't news.
                    if let Some(d) = self.app.session.active_mut() {
                        d.missing_fonts = sync::missing_fonts(&d.doc);
                    }
                    let got = sync::session_hash(&self.app.session);
                    if hash.is_some_and(|h| h != got) {
                        self.mismatch("the loaded presentation hashes differently from the server's copy");
                    }
                }
                Err(e) => self.mismatch(&format!("could not open the presentation: {e}")),
            }
        }
        if !self.busy() {
            let mut by_agent = false;
            loop {
                let next = self.shared.borrow_mut().incoming.pop_front();
                match next {
                    None => break,
                    Some(Incoming::Verify(hash)) => {
                        if sync::session_hash(&self.app.session) != hash {
                            self.mismatch("after this person's change");
                        }
                    }
                    Some(Incoming::Agent) => by_agent = true,
                    Some(Incoming::Steps { mut steps, author, mut hash }) => {
                        // What the agent's last command put on the slide is still being built: this
                        // one waits, so the slides are seen made one after another.
                        if by_agent && self.shared.borrow().ctx.as_ref().is_some_and(deckcraft_ui_egui::agent_swarm::hold) {
                            let mut s = self.shared.borrow_mut();
                            s.incoming.push_front(Incoming::Steps { steps, author, hash });
                            s.incoming.push_front(Incoming::Agent);
                            break;
                        }
                        // An agent's tool call can hold several commands: they run one a frame, as
                        // they would reach DeckCraft's own window, so each is seen landing. A
                        // command starts at the step that carries its selection.
                        let mut rest_follows = false;
                        if by_agent && let Some(cut) = steps.iter().skip(1).position(|s| s.selection.is_some()) {
                            let rest = steps.split_off(cut + 1);
                            let mut s = self.shared.borrow_mut();
                            s.incoming.push_front(Incoming::Steps { steps: rest, author: author.clone(), hash: hash.take() });
                            s.incoming.push_front(Incoming::Agent);
                            s.repaint();
                            rest_follows = true;
                        }
                        let agent = std::mem::take(&mut by_agent);
                        let ctx = self.shared.borrow().ctx.clone();
                        // What the agent's slide holds is noted before its command runs, so what
                        // the command puts there is seen landing.
                        if agent
                            && let Some(ctx) = &ctx
                            && let Some(d) = self.app.session.active()
                        {
                            let at = steps.first().and_then(|s| s.selection.as_ref()).map_or(d.selection.slide, |sel| sel.slide);
                            if let Some(slide) = d.doc.slides.get(at) {
                                let shapes = slide.shapes.iter().map(|sh| (sh.id.0 as u64, sh.text.as_ref().map(|b| b.text()).unwrap_or_default())).collect();
                                let slides = d.doc.slides.iter().map(|s| s.id.0 as u64).collect();
                                deckcraft_ui_egui::agent_swarm::note_before(ctx, (d.uid, slide.id.0 as u64), d.revision, slides, shapes);
                            }
                        }
                        let place = sync::place(&self.app.session);
                        let result = sync::replay(&mut self.app.session, &steps, author.as_deref());
                        let got = sync::session_hash(&self.app.session);
                        // Where the agent's command left it: its slide and the shapes it acted on.
                        let landed = self.app.session.active().map(|d| (d.selection.slide, d.selection.shapes.iter().map(|id| id.0 as u64).collect::<Vec<u64>>()));
                        if let Some(p) = place {
                            sync::restore(&mut self.app.session, p);
                        }
                        if agent
                            && let Some(ctx) = &ctx
                            && let Some((slide, shapes)) = landed
                        {
                            // A command that changes the presentation is shown; one that only selects
                            // or goes somewhere is the agent looking.
                            let spec = steps.last().and_then(|s| deckcraft_engine::cmd::find_command(&s.id));
                            if spec.is_some_and(|c| !c.undoable) {
                                deckcraft_ui_egui::agent_swarm::note_quiet(ctx);
                            } else {
                                let did = steps.last().map_or("", |s| spec.map_or(s.id.as_str(), |c| c.label));
                                deckcraft_ui_egui::agent_swarm::note_agent_at(ctx, did, shapes);
                            }
                            // The page goes to the slide the agent is on.
                            if let Some(d) = self.app.session.active_mut()
                                && d.selection.slide != slide
                                && slide < d.doc.slides.len()
                            {
                                d.selection.slide = slide;
                                d.selection.shapes.clear();
                                d.selection.text = None;
                                d.selection.cells = None;
                            }
                        }
                        match result {
                            Err(e) => self.mismatch(&e),
                            Ok(()) if hash.as_ref().is_some_and(|h| *h != got) => self.mismatch("after someone else's change"),
                            Ok(()) => {}
                        }
                        if rest_follows {
                            break;
                        }
                    }
                }
            }
        }
        if let Some(goto) = goto {
            self.go(goto);
        }
        if let Some(from) = present {
            let last = self.app.session.active().map_or(0, |d| d.doc.slides.len().saturating_sub(1));
            self.app.start_show(from.min(last), false);
        }
        let (author, title) = {
            let s = self.shared.borrow();
            (s.author.clone(), s.title.clone())
        };
        if !author.is_empty() {
            self.app.session.prefs.author = author;
        }
        if !title.is_empty()
            && let Some(d) = self.app.session.active_mut()
            && d.title != title
        {
            d.title = title;
        }
        // The toolbar's Customize menu can put them back.
        self.app.ui.qat.retain(|q| !file_command(&q.id));
        self.mark = Some(sync::mark(&self.app.session));
        self.before = self.app.session.active().map(|d| d.doc.clone());
    }

    fn go(&mut self, goto: Goto) {
        let Some(d) = self.app.session.active_mut() else { return };
        let Some(i) = d.doc.slides.iter().position(|s| s.id.0 == goto.slide_id) else { return };
        d.selection.slide = i;
        d.selection.text = None;
        d.selection.cells = None;
        d.selection.shapes = goto.shape.filter(|id| d.doc.slides[i].shape(deckcraft_engine::model::ShapeId(*id)).is_some()).into_iter().map(deckcraft_engine::model::ShapeId).collect();
        d.selection.slides = vec![d.doc.slides[i].id];
    }

    /// Hands the frame's steps to the page when the presentation changed, takes a viewer's change
    /// back, and reports where the selection is.
    fn after_frame(&mut self) {
        let steps = self.mark.take().map(|m| sync::steps_since(&self.app.session, m)).unwrap_or_default();
        self.keep_one_document();
        let before = self.before.take();
        let changed = match (&before, self.app.session.active()) {
            (Some(b), Some(d)) => !Arc::ptr_eq(b, &d.doc),
            _ => false,
        };
        let read_only = self.shared.borrow().read_only;
        if changed && read_only {
            if let (Some(b), Some(d)) = (before, self.app.session.active_mut()) {
                d.doc = b;
                d.revision += 1;
            }
            if !self.blocked
                && let Some(f) = self.shared.borrow().on_blocked.clone()
            {
                let _ = f.call0(&JsValue::NULL);
            }
            self.blocked = true;
        } else {
            self.blocked = false;
            // Dragging a shape, or its size, rotation or yellow handles, changes it without a command:
            // it goes as the shapes it changed.
            let mut steps = steps;
            let mut unsent = false;
            if changed && steps.is_empty() {
                match before.as_deref().zip(self.app.session.active()).and_then(|(b, d)| sync::shape_steps(b, &d.doc)) {
                    Some(shapes) => steps = shapes,
                    None => unsent = true,
                }
            }
            if unsent {
                // Any other change DeckCraft didn't journal can't reach anyone else: start again from the server's copy.
                self.mismatch("a change that was not a command");
            } else if changed && !steps.is_empty() {
                self.outdate_queued_hashes();
                let hash = sync::session_hash(&self.app.session);
                let f = self.shared.borrow().on_steps.clone();
                if let (Some(f), Ok(json)) = (f, serde_json::to_string(&steps)) {
                    let _ = f.call2(&JsValue::NULL, &JsValue::from_str(&json), &JsValue::from_str(&hash));
                }
            }
        }
        // DeckCraft's own comment form would write into the presentation; Folio's comment goes
        // beside it, on whatever is selected.
        if self.app.dialog.as_ref().is_some_and(|d| d.id == "comment") {
            self.app.dialog = None;
            if let Some(f) = self.shared.borrow().on_comment.clone() {
                let _ = f.call0(&JsValue::NULL);
            }
        }
        // DeckCraft's comments pane lists comments stored in the presentation; Folio's live beside it.
        if self.app.ui.pane.as_deref() == Some("comments") {
            self.app.ui.pane = None;
            if let Some(f) = self.shared.borrow().on_comments.clone() {
                let _ = f.call0(&JsValue::NULL);
            }
        }
        let showing = self.app.show.is_some();
        if showing != self.showing {
            self.showing = showing;
            if let Some(f) = self.shared.borrow().on_show.clone() {
                let _ = f.call1(&JsValue::NULL, &JsValue::from_bool(showing));
            }
        }
        // Every change is on its way to the server, which keeps it: DeckCraft's "Edited" in the
        // title and its "save your changes?" on Close don't apply.
        if let Some(d) = self.app.session.active_mut()
            && !Arc::ptr_eq(&d.doc, &d.saved_doc)
        {
            d.saved_doc = d.doc.clone();
        }
        self.report_selection();
    }

    /// DeckCraft's File page is for files on a computer: whatever opened it (the File tab, Home,
    /// Alt+F, Print) opens Folio's menu instead, and the pass that drew it is discarded, so it
    /// never shows (egui runs the pass again without the click).
    fn leave_file_page(&mut self, ctx: &egui::Context) {
        if self.app.backstage.take().is_none() {
            return;
        }
        ctx.request_discard("Folio has no File page");
        if let Some(f) = self.shared.borrow().on_file.clone() {
            let _ = f.call0(&JsValue::NULL);
        }
    }

    fn report_selection(&mut self) {
        let Some(d) = self.app.session.active() else { return };
        let Some(slide) = d.doc.slides.get(d.selection.slide) else { return };
        let shape = d.selection.shapes.first().map(|s| s.0).or_else(|| d.selection.text.as_ref().map(|t| t.shape.0));
        // Text being edited in that shape (not notes or a table cell): where the selection runs.
        let text = d.selection.text.as_ref().filter(|t| !t.notes && t.cell.is_none() && Some(t.shape.0) == shape).map(|t| t.ordered());
        // Table cells: a selected block of them, or the one being typed in.
        let cells = d.selection.cells.filter(|c| Some(c.0.0) == shape).map(|(_, a, b)| ((a.0.min(b.0), a.1.min(b.1)), (a.0.max(b.0), a.1.max(b.1)))).or_else(|| {
            d.selection.text.as_ref().filter(|t| Some(t.shape.0) == shape).and_then(|t| t.cell).map(|c| (c, c))
        });
        let now = (slide.id.0, shape, text, cells);
        if self.selection == Some(now) {
            return;
        }
        self.selection = Some(now);
        let found = shape.and_then(|id| slide.shape(deckcraft_engine::model::ShapeId(id)));
        let label = found.map(shape_label);
        let text = text.and_then(|(a, b)| {
            let body = found?.text.as_ref()?;
            let v = serde_json::json!({"from": [a.0, a.1], "to": [b.0, b.1], "quote": if a == b { String::new() } else { sync::range_text(body, a, b) }});
            js_sys::JSON::parse(&v.to_string()).ok()
        });
        if let Some(f) = self.shared.borrow().on_selection.clone() {
            let args = js_sys::Array::new();
            args.push(&JsValue::from(d.selection.slide as u32));
            args.push(&JsValue::from(now.0));
            args.push(&shape.map_or(JsValue::NULL, JsValue::from));
            args.push(&label.map_or(JsValue::NULL, |l| JsValue::from_str(&l)));
            args.push(&text.unwrap_or(JsValue::NULL));
            let cells = cells.and_then(|(a, b)| {
                let first = match &found?.kind {
                    deckcraft_engine::model::ShapeKind::Table(t) => t.rows.get(a.0).and_then(|r| r.cells.get(a.1)).map(|c| c.text.text()).unwrap_or_default(),
                    _ => return None,
                };
                let v = serde_json::json!({"from": [a.0, a.1], "to": [b.0, b.1], "text": first.split_whitespace().collect::<Vec<_>>().join(" ")});
                js_sys::JSON::parse(&v.to_string()).ok()
            });
            args.push(&cells.unwrap_or(JsValue::NULL));
            let _ = f.apply(&JsValue::NULL, &args);
        }
    }

    /// Reports where the selected shape is on the canvas when that changes (see `on_target`).
    fn report_target(&mut self, ctx: &egui::Context) {
        let now = (|| {
            if self.app.show.is_some() || egui::Popup::is_any_open(ctx) || deckcraft_ui_egui::ribbon::peek_open(ctx) || ctx.input(|i| i.pointer.any_down()) {
                return None;
            }
            let rect = self.app.slide_rect?;
            let d = self.app.session.active()?;
            let slide = d.doc.slides.get(d.selection.slide)?;
            let id = d.selection.shapes.first().copied().or_else(|| d.selection.text.as_ref().map(|t| t.shape))?;
            let sh = slide.shape(id)?;
            let c = deckcraft_engine::model::resolve::Ctx::for_slide(&d.doc, slide);
            let x = c.as_ref().map(|c| deckcraft_engine::model::resolve::xfrm(c, sh)).or(sh.xfrm).unwrap_or_default();
            let scale = self.app.canvas_scale;
            let r = Rect::from_min_max(
                pos2(rect.min.x + x.x as f32 * scale, rect.min.y + x.y as f32 * scale),
                pos2(rect.min.x + (x.x + x.w) as f32 * scale, rect.min.y + (x.y + x.h) as f32 * scale),
            );
            let seen = r.intersect(self.app.canvas_region.unwrap_or(rect));
            if !seen.is_positive() {
                return None;
            }
            // egui points to CSS pixels (eframe draws at the device's pixel ratio times this).
            let z = ctx.zoom_factor();
            Some([seen.min.x, seen.min.y, seen.width(), seen.height()].map(|v| (v * z).round()))
        })();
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

    /// Outlines the slide and the shapes that have a comment, on top of the slide DeckCraft just
    /// painted (in its layer, so its menus and dialogs still cover them).
    fn paint_marks(&self, ui: &egui::Ui) {
        let shared = self.shared.borrow();
        if shared.marks.is_empty() || self.app.show.is_some() {
            return;
        }
        let (Some(rect), Some(d)) = (self.app.slide_rect, self.app.session.active()) else { return };
        let Some(slide) = d.doc.slides.get(d.selection.slide) else { return };
        let scale = self.app.canvas_scale;
        let painter = ui.ctx().layer_painter(ui.layer_id()).with_clip_rect(self.app.canvas_region.unwrap_or(rect));
        let amber = |active: bool| if active { Color32::from_rgb(217, 119, 6) } else { Color32::from_rgb(245, 158, 11) };
        let ctx = deckcraft_engine::model::resolve::Ctx::for_slide(&d.doc, slide);
        // Inactive first, so the open comment's outline is on top where two overlap.
        let mut marks: Vec<&Mark> = shared.marks.iter().filter(|m| m.slide_id == slide.id.0).collect();
        marks.sort_by_key(|m| m.active);
        for m in marks {
            // Words: highlighted where the slide draws them, as selected text is.
            if let (Some(id), Some(quote)) = (m.shape, m.quote.as_deref())
                && let Some(rects) = word_rects(d, id, quote, m.from.zip(m.to))
            {
                for q in rects {
                    let pts: Vec<egui::Pos2> = q.iter().map(|p| pos2(rect.min.x + p.x as f32 * scale, rect.min.y + p.y as f32 * scale)).collect();
                    let fill = Color32::from_rgba_unmultiplied(251, 191, 36, if m.active { 110 } else { 70 });
                    painter.add(egui::Shape::convex_polygon(pts.clone(), fill, Stroke::NONE));
                    if m.active {
                        painter.add(egui::Shape::closed_line(pts, Stroke::new(1.5, amber(true))));
                    }
                }
                continue;
            }
            // Table cells: outlined where the table draws them.
            if let (Some(id), Some((a, b))) = (m.shape, m.cells)
                && let Some(r) = cells_rect(d, id, a, b)
            {
                let r = Rect::from_min_max(
                    pos2(rect.min.x + r.x0 as f32 * scale, rect.min.y + r.y0 as f32 * scale),
                    pos2(rect.min.x + r.x1 as f32 * scale, rect.min.y + r.y1 as f32 * scale),
                );
                painter.rect_filled(r, CornerRadius::same(1), Color32::from_rgba_unmultiplied(251, 191, 36, if m.active { 90 } else { 55 }));
                painter.rect_stroke(r, CornerRadius::same(1), Stroke::new(if m.active { 2.0 } else { 1.0 }, amber(m.active)), StrokeKind::Outside);
                continue;
            }
            match m.shape {
                Some(id) => {
                    let Some(sh) = slide.shape(deckcraft_engine::model::ShapeId(id)) else { continue };
                    let x = ctx.as_ref().map(|c| deckcraft_engine::model::resolve::xfrm(c, sh)).or(sh.xfrm).unwrap_or_default();
                    let r = Rect::from_min_max(
                        pos2(rect.min.x + x.x as f32 * scale, rect.min.y + x.y as f32 * scale),
                        pos2(rect.min.x + (x.x + x.w) as f32 * scale, rect.min.y + (x.y + x.h) as f32 * scale),
                    )
                    .expand(3.0);
                    painter.rect_filled(r, CornerRadius::same(2), Color32::from_rgba_unmultiplied(252, 211, 77, if m.active { 46 } else { 26 }));
                    painter.rect_stroke(r, CornerRadius::same(2), Stroke::new(if m.active { 2.5 } else { 1.5 }, amber(m.active)), StrokeKind::Outside);
                }
                None => {
                    painter.rect_stroke(rect.expand(2.0), CornerRadius::same(2), Stroke::new(if m.active { 3.0 } else { 2.0 }, amber(m.active)), StrokeKind::Outside);
                }
            }
        }
    }

    /// Swaps in a freshly loaded presentation, closing the one shown before.
    fn replace_session(&mut self, fresh: Session) {
        let Ok(doc) = fresh.doc().cloned() else { return };
        let uid = doc.uid;
        let old: Vec<u64> = self.app.session.documents().iter().map(|d| d.uid).collect();
        self.app.session.add_document(doc);
        for uid in old {
            if let Some(i) = self.app.session.documents().iter().position(|d| d.uid == uid) {
                self.app.session.close_document(i);
            }
        }
        self.doc = Some(uid);
        self.selection = None;
    }

    /// File › New or Open (or a shortcut) made another presentation: Folio's stays on screen.
    fn keep_one_document(&mut self) {
        let Some(ours) = self.doc else { return };
        let others: Vec<u64> = self.app.session.documents().iter().map(|d| d.uid).filter(|u| *u != ours).collect();
        for uid in others {
            if let Some(i) = self.app.session.documents().iter().position(|d| d.uid == uid) {
                self.app.session.close_document(i);
            }
        }
        if let Some(i) = self.app.session.documents().iter().position(|d| d.uid == ours) {
            self.app.session.set_active(i);
        } else {
            // Closed (Close in the command search): the page loads it again from the server.
            self.doc = None;
            self.mismatch("the presentation was closed");
        }
    }

    /// DeckCraft's Comments button in its status bar (by Notes). Folio's own bar holds the
    /// comments. DeckCraft has no setting for it, so once it has laid the frame out it is found,
    /// what it painted is taken back, keyboard focus is moved off it, and `raw_input_hook` keeps
    /// the pointer away from where it is. It is the second-to-last control of the group at the
    /// right end of the bar: … Normal, Comments, Notes.
    fn hide_comments_buttons(&mut self, ctx: &egui::Context) {
        let widgets: Vec<egui::WidgetRect> =
            ctx.viewport(|v| v.this_pass.widgets.layers().flat_map(|(_, w)| w.iter().copied()).filter(|w| w.sense.senses_click()).collect());
        let mut groups: Vec<Vec<egui::WidgetRect>> = Vec::new();
        for w in widgets {
            match groups.iter_mut().find(|g| g[0].parent_id == w.parent_id) {
                Some(g) => g.push(w),
                None => groups.push(vec![w]),
            }
        }
        let sized = |w: &egui::WidgetRect, size: egui::Vec2| (w.rect.size() - size).length() < 0.5;
        let mut found: Vec<egui::WidgetRect> = Vec::new();
        for g in &groups {
            let n = g.len();
            // The status bar's: icon buttons (26 × 20), ending with Comments and Notes, labelled (20 high, wider).
            if n >= 10 && g[n - 2..].iter().all(|w| (w.rect.height() - 20.0).abs() < 0.5 && w.rect.width() > 30.0) && sized(&g[n - 3], egui::vec2(26.0, 20.0)) {
                found.push(g[n - 2]);
            }
        }
        if found.is_empty() {
            if !self.hidden.is_empty() {
                log::warn!("DeckCraft's Comments button not found");
            }
            self.hidden.clear();
            return;
        }
        let rects: Vec<egui::Rect> = found.iter().map(|w| w.rect.union(w.interact_rect)).collect();
        for w in &found {
            unpaint(ctx, w.layer_id, &[w.rect.union(w.interact_rect)]);
        }
        ctx.memory_mut(|m| {
            for w in &found {
                if m.focused() == Some(w.id) {
                    m.surrender_focus(w.id);
                }
            }
        });
        self.hidden = rects;
    }
}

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

impl eframe::App for Shell {
    fn logic(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        self.before_frame();
        self.app.logic(ctx);
    }

    /// Dropped files are read asynchronously (browsers can't read them at once) and arrive through
    /// the inbox, as in DeckCraft's own web shell.
    fn raw_input_hook(&mut self, ctx: &egui::Context, raw: &mut egui::RawInput) {
        keep_pointer_away(raw, &self.hidden);
        for f in std::mem::take(&mut raw.dropped_files) {
            let id = self.app.begin_external_file("drop");
            let inbox = self.inbox.clone();
            let ctx = ctx.clone();
            wasm_bindgen_futures::spawn_local(async move {
                let name = f.path().file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "dropped".into());
                match f.bytes_async().await {
                    Ok(bytes) => push_inbox(&inbox, InboxEvent::File(InboxFile { id, name, bytes })),
                    Err(e) => {
                        log::error!("couldn't read dropped file {name}: {e}");
                        push_inbox(&inbox, InboxEvent::Cancelled { id });
                    }
                }
                ctx.request_repaint();
            });
        }
        self.app.raw_input_hook(ctx, raw);
    }

    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        // Before Folio's deck arrives (or while a closed one is loaded again) DeckCraft would show
        // its start screen, with New, Open and Recent.
        if self.app.session.active().is_none() {
            egui::CentralPanel::default().frame(egui::Frame::NONE.fill(Color32::WHITE)).show(ui, |_| {});
            return;
        }
        if self.app.show.is_some() {
            // A slide show fills the canvas.
            self.app.ui(ui);
        } else {
            // DeckCraft always draws its title bar first, at the top of the space it is given, and
            // has no setting for it: it is given the canvas plus one title bar's height above it,
            // so the bar falls outside the canvas, where nothing sees or reaches it.
            let r = ui.max_rect();
            let mut app_ui = ui.new_child(egui::UiBuilder::new().max_rect(Rect::from_min_max(pos2(r.min.x, r.min.y - TITLE_H), r.max)));
            self.app.ui(&mut app_ui);
            // Nor can Tab reach its buttons.
            let ctx = ui.ctx();
            let focused = ctx.memory(|m| m.focused());
            if let Some(id) = focused
                && ctx.viewport(|v| v.this_pass.widgets.get(id).is_some_and(|w| w.rect.max.y <= r.min.y))
            {
                ctx.memory_mut(|m| m.surrender_focus(id));
            }
        }
        self.hide_comments_buttons(ui.ctx());
        self.leave_file_page(ui.ctx());
        self.paint_marks(ui);
        self.after_frame();
        self.report_target(ui.ctx());
    }
}

/// The quads (slide points) of `quote` in shape `id` on the current slide, found near `hint`, as
/// DeckCraft draws a text selection there; `None` when the words are no longer in it.
fn word_rects(d: &deckcraft_engine::DocState, id: u32, quote: &str, hint: Option<(sync::TextPos, sync::TextPos)>) -> Option<Vec<[deckcraft_engine::geom::Point; 4]>> {
    use deckcraft_engine::geom::Point;
    let shape = deckcraft_engine::model::ShapeId(id);
    let body = d.doc.slides.get(d.selection.slide)?.shape(shape)?.text.as_ref()?;
    let (a, b) = sync::find_text(body, quote, hint)?;
    let ts = deckcraft_engine::TextSel { shape, anchor: a, caret: b, ..Default::default() };
    let (layout, m) = deckcraft_engine::cmd::text::text_frame(d, &ts)?;
    let pos = |p: sync::TextPos| deckcraft_text::Pos { para: p.0, ch: p.1 };
    Some(
        layout
            .selection_rects(pos(a), pos(b))
            .into_iter()
            .map(|r| [Point::new(r.x0, r.y0), Point::new(r.x1, r.y0), Point::new(r.x1, r.y1), Point::new(r.x0, r.y1)].map(|q| m * q))
            .collect(),
    )
}

/// The box (slide points) around table cells `a` to `b` of shape `id` on the current slide: each
/// cell's text frame as the table lays it out, with the cell margins added back.
fn cells_rect(d: &deckcraft_engine::DocState, id: u32, a: (usize, usize), b: (usize, usize)) -> Option<deckcraft_engine::geom::Rect> {
    let shape = deckcraft_engine::model::ShapeId(id);
    let mut out: Option<deckcraft_engine::geom::Rect> = None;
    for r in a.0..=b.0 {
        for c in a.1..=b.1 {
            let ts = deckcraft_engine::TextSel { shape, cell: Some((r, c)), ..Default::default() };
            let Some((layout, m)) = deckcraft_engine::cmd::text::text_frame(d, &ts) else { continue };
            let box_ = m.transform_rect_bbox(layout.inner).inflate(7.2, 3.6);
            out = Some(out.map_or(box_, |o| o.union(box_)));
        }
    }
    out
}

/// Commands of DeckCraft's File page and file dialogs, which Folio's page doesn't offer.
fn file_command(id: &str) -> bool {
    id.starts_with("file.")
        || matches!(id, "app.home" | "app.backstage" | "app.openDialog" | "app.saveAsDialog" | "app.print" | "app.exportDialog" | "app.closePresentation")
}

/// What a person reads for a shape: its kind and the start of its text, or its name.
fn shape_label(sh: &deckcraft_engine::model::Shape) -> String {
    let text = sh.text.as_ref().map(|t| t.text().replace('\u{b}', " ")).unwrap_or_default();
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.is_empty() { sh.name.clone() } else { format!("“{}”", text.chars().take(40).collect::<String>().trim_end()) }
}

// ---- browser services (after DeckCraft's apps/deckcraft-web/src/web.rs) ----

const PICTURE_EXTS: &[&str] = &["png", "jpg", "jpeg", "gif", "webp", "bmp", "tif", "tiff"];
const AUDIO_EXTS: &[&str] = &["wav", "mp3", "m4a", "aac", "flac", "ogg", "opus", "aif", "aiff"];
const VIDEO_EXTS: &[&str] = &["mp4", "m4v", "mov", "webm"];
const PRESENTATION_EXTS: &[&str] = &["deckcraft", "pptx", "potx", "ppsx", "txt", "md"];

fn services(inbox: Inbox, ctx: egui::Context) -> Services {
    let open_inbox = inbox.clone();
    Services {
        open_async: Some(Box::new(move |purpose: &str, request: u64| {
            let inbox = open_inbox.clone();
            let ctx = ctx.clone();
            // A presentation from the computer (Open, Compare): Folio's deck stays the only one
            // open, and Folio makes a new deck from a .pptx with its own upload.
            if purpose == "open" {
                push_inbox(&inbox, InboxEvent::Cancelled { id: request });
                ctx.request_repaint();
                return;
            }
            let dialog = match purpose {
                "picture" => rfd::AsyncFileDialog::new().add_filter("Pictures", PICTURE_EXTS),
                "audio" => rfd::AsyncFileDialog::new().add_filter("Audio", AUDIO_EXTS),
                "video" => rfd::AsyncFileDialog::new().add_filter("Video", VIDEO_EXTS),
                _ => rfd::AsyncFileDialog::new().add_filter("Presentations", PRESENTATION_EXTS),
            };
            wasm_bindgen_futures::spawn_local(async move {
                let Some(file) = dialog.pick_file().await else {
                    push_inbox(&inbox, InboxEvent::Cancelled { id: request });
                    ctx.request_repaint();
                    return;
                };
                let bytes = file.read().await;
                push_inbox(&inbox, InboxEvent::File(InboxFile { id: request, name: file.file_name(), bytes }));
                ctx.request_repaint();
            });
        })),
        write: Some(Box::new(|name: &str, bytes: &[u8]| download(name, bytes))),
        download: Some(Box::new(|name: &str, bytes: &[u8]| {
            // Save and Save As hand over DeckCraft's own file, which only DeckCraft opens; the
            // server already keeps every change, and Folio's menu downloads PowerPoint and PDF.
            if name.ends_with(".deckcraft") {
                return;
            }
            if let Err(e) = download(name, bytes) {
                log::error!("download of {name} failed: {e}");
            }
        })),
        inbox: Some(inbox),
        ..Default::default()
    }
}

fn push_inbox(inbox: &Inbox, event: InboxEvent) {
    inbox.lock().unwrap_or_else(|e| e.into_inner()).push(event);
}

/// Hands bytes to the browser as a file download named after the last part of `path`.
fn download(path: &str, bytes: &[u8]) -> Result<(), String> {
    let js = |e: JsValue| format!("{e:?}");
    let name = std::path::Path::new(path).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "presentation".into());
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
