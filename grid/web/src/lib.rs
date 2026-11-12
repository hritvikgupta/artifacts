//! GridCraft (https://github.com/storytold/gridcraft) inside a Folio page, without an iframe: the
//! spreadsheet runs on a `<canvas>` the page hands over.
//!
//! The page gives it the workbook and other people's steps, and hears every step this person makes
//! (with the content hash after it), where their selection is, and when this copy no longer matches
//! the server's. Viewers and commenters get the workbook locked with Excel's own sheet and
//! structure protection, so GridCraft itself refuses their edits.
//!
//! Folio's comments live beside the workbook, not in it: the page says which cells, ranges and
//! objects (charts, pictures, shapes) have one, and they are highlighted on the grid the way a
//! commented passage is in a document. GridCraft's own New Comment and New Note ask the page to
//! start a Folio comment on what is selected.
//!
//! The browser services (clipboard, pictures, downloads, printing, links) follow GridCraft's own
//! web shell, `apps/gridcraft-web/src/web.rs`.

use std::cell::RefCell;
use std::collections::VecDeque;
use std::rc::Rc;
use std::sync::Arc;

use egui::{Color32, Rect, Stroke, StrokeKind, pos2, vec2};
use folio_grid_sync::{self as sync, Step};
use gridcraft_engine::core::RangeRef;
use gridcraft_engine::model::{Sheet, SheetProtection, ShowObjects, Workbook};
use gridcraft_engine::{Mode, Selection, Session};
use gridcraft_ui_egui::grid::Geo;
use gridcraft_ui_egui::{Chrome, Services, SheetApp};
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

/// A Folio comment's place on the grid: a cell or range, or an object, on a tab.
#[derive(Deserialize)]
struct Mark {
    tab: String,
    #[serde(default)]
    range: Option<String>,
    #[serde(default)]
    object: Option<u32>,
    /// The comment open in the panel.
    #[serde(default)]
    active: bool,
}

enum Goto {
    Range(String, String),
    Object(String, u32),
}

#[derive(Default)]
struct Shared {
    /// A workbook to show instead of the current one, and the server's hash of it.
    load: Option<(Vec<u8>, Option<String>)>,
    incoming: VecDeque<Incoming>,
    read_only: bool,
    goto: Option<Goto>,
    author: String,
    marks: Vec<Mark>,
    /// The ribbon folded to its tab names (a picture of the sheet for an agent wants the cells).
    ribbon_collapsed: Option<bool>,
    /// Asked for the cut-off text list; the answer, once GridCraft's fonts could measure it.
    clipped_wanted: bool,
    clipped: Option<String>,
    on_steps: Option<js_sys::Function>,
    on_selection: Option<js_sys::Function>,
    on_mismatch: Option<js_sys::Function>,
    on_comment: Option<js_sys::Function>,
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

/// One spreadsheet on one canvas.
#[wasm_bindgen]
pub struct GridSheet {
    shared: Rc<RefCell<Shared>>,
    runner: eframe::WebRunner,
}

impl Default for GridSheet {
    fn default() -> Self {
        Self::new()
    }
}

#[wasm_bindgen]
impl GridSheet {
    #[wasm_bindgen(constructor)]
    pub fn new() -> GridSheet {
        GridSheet { shared: Rc::default(), runner: eframe::WebRunner::new() }
    }

    /// Gives GridCraft the font file for one of its roles ("ui", "ui-bold", "cell", "cell-bold",
    /// "cell-italic", "cell-bold-italic", "serif", "mono"): a page has no system fonts for it to
    /// find. Call it before `start`. False for another role or a file that is not a font.
    #[wasm_bindgen(js_name = addFont)]
    pub fn add_font(role: &str, bytes: Vec<u8>) -> bool {
        gridcraft_ui_egui::theme::set_host_face(role, bytes)
    }

    /// Starts GridCraft on `canvas`; resolves once it runs.
    pub fn start(&self, canvas: web_sys::HtmlCanvasElement) -> js_sys::Promise {
        let runner = self.runner.clone();
        let shared = self.shared.clone();
        wasm_bindgen_futures::future_to_promise(async move {
            let options = eframe::WebOptions::default();
            runner
                .start(
                    canvas,
                    options,
                    Box::new(move |cc| {
                        shared.borrow_mut().ctx = Some(cc.egui_ctx.clone());
                        // The sheet as a page of Artifacts: warm paper, faint lines, one ink-blue
                        // accent, at the page's own text size.
                        gridcraft_ui_egui::theme::set_quiet_look(true);
                        let mut app = SheetApp::new(sync::blank("Book"), services());
                        // Folio's pages are light; the sheet matches them whatever the computer's setting.
                        app.ui.system_theme = false;
                        app.ui.dark = false;
                        // Folio owns the file: no title bar (name, save, share) and no File tab.
                        app.chrome = Chrome { title_bar: false, file_tab: false };
                        // The sheet first: the ribbon is collapsed to its tabs; a tab shows its
                        // groups over the sheet, and the row's arrow pins them.
                        app.ui.ribbon_collapsed = true;
                        SheetApp::setup_context_for_language(&cc.egui_ctx, false, app.ui.language);
                        Ok(Box::new(Shell { app, shared, doc: None, locked: None, wb_before: None, selection: None, target: None, held: Vec::new(), focus: None, waited: 0 }))
                    }),
                )
                .await?;
            Ok(JsValue::UNDEFINED)
        })
    }

    /// Shows this workbook (XLSX bytes) instead of the current one. `hash` is the server's hash of it.
    pub fn load(&self, bytes: Vec<u8>, hash: Option<String>) {
        let mut s = self.shared.borrow_mut();
        s.load = Some((bytes, hash));
        s.incoming.clear();
        s.repaint();
    }

    /// An agent is about to change the sheet: the steps that follow are shown being built by the
    /// swarm of cursors.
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

    /// Asks for the text cells people see cut off, measured with GridCraft's fonts; [`Self::clipped`]
    /// has the answer after a frame or two.
    #[wasm_bindgen(js_name = requestClipped)]
    pub fn request_clipped(&self) {
        let mut s = self.shared.borrow_mut();
        s.clipped_wanted = true;
        s.clipped = None;
        s.repaint();
    }

    /// The answer to [`Self::request_clipped`] (JSON `[{ tab, cell, text, need, have, blocked_by }]`), once there.
    pub fn clipped(&self) -> Option<String> {
        self.shared.borrow().clipped.clone()
    }

    /// Folds the ribbon to its tab names, or opens it again.
    #[wasm_bindgen(js_name = setRibbonCollapsed)]
    pub fn set_ribbon_collapsed(&self, collapsed: bool) {
        let mut s = self.shared.borrow_mut();
        s.ribbon_collapsed = Some(collapsed);
        s.repaint();
    }

    /// The name notes and comments made here are signed with.
    #[wasm_bindgen(js_name = setAuthor)]
    pub fn set_author(&self, name: String) {
        self.shared.borrow_mut().author = name;
    }

    /// Selects `range` ("B4", "B4:D9") on the tab `sheet` and scrolls to it.
    pub fn select(&self, sheet: String, range: String) {
        let mut s = self.shared.borrow_mut();
        s.goto = Some(Goto::Range(sheet, range));
        s.repaint();
    }

    /// Selects the chart, picture, shape or slicer `id` on the tab `sheet` and scrolls to it.
    #[wasm_bindgen(js_name = selectObject)]
    pub fn select_object(&self, sheet: String, id: u32) {
        let mut s = self.shared.borrow_mut();
        s.goto = Some(Goto::Object(sheet, id));
        s.repaint();
    }

    /// The comments to highlight (JSON `[{ tab, range?, object?, active? }]`), replacing the last set.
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

    /// `f(sheetName, range, object)` whenever the selection changes: `range` is the selected cell or
    /// area ("B4", "B4:D9"), `object` the selected chart, picture, shape or slicer
    /// (`{ kind, id, label }`) or null.
    #[wasm_bindgen(js_name = onSelection)]
    pub fn on_selection(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_selection = Some(f);
    }

    /// `f(rect)` whenever the selected cells (or chart, picture, shape) move on the canvas, for the
    /// page's ask box: `{ x, y, w, h }`, the part in view in CSS pixels from the canvas's top-left;
    /// null while a cell is being typed in, a menu is open or the pointer is held down.
    #[wasm_bindgen(js_name = onTarget)]
    pub fn on_target(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_target = Some(f);
    }

    /// `f()` when the person asks GridCraft for a new comment or note (right-click, Review tab,
    /// shortcut): the page starts a Folio comment on the selection instead.
    #[wasm_bindgen(js_name = onComment)]
    pub fn on_comment(&self, f: js_sys::Function) {
        self.shared.borrow_mut().on_comment = Some(f);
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
    app: SheetApp,
    shared: Rc<RefCell<Shared>>,
    /// The uid of Folio's workbook in the session.
    doc: Option<u64>,
    /// While locked (viewers): each sheet's own protection, and the workbook's structure lock.
    locked: Option<(Vec<Option<SheetProtection>>, bool)>,
    wb_before: Option<Arc<Workbook>>,
    /// The selection last reported: tab, range, object id.
    selection: Option<(String, String, Option<u32>)>,
    /// Where the selection was last reported on the canvas (see `on_target`).
    target: Option<[f32; 4]>,
    /// Input held back for the next frame (see `take_after_state_change`).
    held: Vec<egui::Event>,
    /// The widget with keyboard focus at the last frame's start, and how many frames in a row keys
    /// have waited for a widget that just got focus.
    focus: Option<egui::Id>,
    waited: u8,
}

impl Shell {
    fn mismatch(&self, why: &str) {
        log::warn!("sheet copy out of step: {why}");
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

    fn lock(&mut self) {
        if self.locked.is_some() {
            return;
        }
        let Some(d) = self.app.session.active_mut() else { return };
        let wb = Arc::make_mut(&mut d.wb);
        let own = wb.sheets.iter().map(|s| s.protection.clone()).collect();
        self.locked = Some((own, wb.protected_structure));
        // Excel's protection with everything off except selecting cells: commenters still pick the
        // cell their comment is about.
        let lock = SheetProtection { select_locked: true, select_unlocked: true, ..SheetProtection::default() };
        for sheet in &mut wb.sheets {
            Arc::make_mut(sheet).protection = Some(lock.clone());
        }
        wb.protected_structure = true;
    }

    fn unlock(&mut self) {
        let Some((own, structure)) = self.locked.take() else { return };
        let Some(d) = self.app.session.active_mut() else { return };
        let wb = Arc::make_mut(&mut d.wb);
        for (i, sheet) in wb.sheets.iter_mut().enumerate() {
            Arc::make_mut(sheet).protection = own.get(i).cloned().flatten();
        }
        wb.protected_structure = structure;
    }

    /// What the page asked for since the last frame: a workbook, other people's steps, a check, a
    /// selection. Then recording starts, so what this person does in the frame is captured.
    fn before_frame(&mut self, ctx: &egui::Context) {
        // Files dropped on the canvas would open as separate workbooks; Folio's sheet is one workbook.
        ctx.input_mut(|i| i.raw.dropped_files.clear());
        let (load, read_only, goto, ribbon) = {
            let mut s = self.shared.borrow_mut();
            (s.load.take(), s.read_only, s.goto.take(), s.ribbon_collapsed.take())
        };
        if let Some(collapsed) = ribbon {
            self.app.ui.ribbon_collapsed = collapsed;
        }
        if let Some((bytes, hash)) = load {
            match sync::open(&bytes, "Book") {
                Ok(fresh) => {
                    self.locked = None;
                    // A reload keeps the person where they were: the tab and the selected cells.
                    let place = sync::place(&self.app.session);
                    self.replace_session(fresh);
                    if let Some(p) = place {
                        sync::restore(&mut self.app.session, p);
                    }
                    let got = sync::session_hash(&self.app.session);
                    if hash.is_some_and(|h| h != got) {
                        self.mismatch("the loaded workbook hashes differently from the server's copy");
                    }
                }
                Err(e) => self.mismatch(&format!("could not open the workbook: {e}")),
            }
        }
        // Someone typing in a cell finishes first; others' steps wait until then.
        if self.app.session.mode == Mode::Ready {
            let mut by_agent = false;
            loop {
                let next = self.shared.borrow_mut().incoming.pop_front();
                let Some(next) = next else { break };
                self.unlock();
                match next {
                    Incoming::Verify(hash) => {
                        if sync::session_hash(&self.app.session) != hash {
                            self.mismatch("after this person's change");
                        }
                    }
                    Incoming::Agent => by_agent = true,
                    Incoming::Steps { mut steps, author, mut hash } => {
                        // What the agent's last command wrote is still being built: this one waits,
                        // so its work is seen landing one thing after another.
                        if by_agent && gridcraft_ui_egui::agent_swarm::hold(ctx) {
                            let mut s = self.shared.borrow_mut();
                            s.incoming.push_front(Incoming::Steps { steps, author, hash });
                            s.incoming.push_front(Incoming::Agent);
                            break;
                        }
                        // An agent's tool call can hold several commands: they run one a frame, as
                        // they would reach GridCraft's own window, so each is seen landing.
                        let mut rest_follows = false;
                        if by_agent && steps.len() > 1 {
                            let rest = steps.split_off(1);
                            let mut s = self.shared.borrow_mut();
                            s.incoming.push_front(Incoming::Steps { steps: rest, author: author.clone(), hash: hash.take() });
                            s.incoming.push_front(Incoming::Agent);
                            s.repaint();
                            rest_follows = true;
                        }
                        // The agent works on a tab: the page goes there, and what the tab holds is
                        // noted before the command runs, so what it writes is seen landing.
                        if by_agent
                            && let Some(step) = steps.first()
                            && let Some(d) = self.app.session.active_mut()
                            && let Some(i) = d.wb.sheet_index(&step.sheet_name)
                        {
                            if d.wb.active_sheet() != i {
                                d.wb.set_active_sheet(i);
                                d.selection = d.sheet_selections.get(i).cloned().unwrap_or_default();
                            }
                            if let Some(sh) = d.wb.sheet(i) {
                                gridcraft_ui_egui::agent_swarm::note_before(ctx, (d.uid, i), d.revision, sh);
                            }
                        }
                        let place = sync::place(&self.app.session);
                        let result = sync::replay(&mut self.app.session, &steps, author.as_deref());
                        let got = sync::session_hash(&self.app.session);
                        if std::mem::take(&mut by_agent)
                            && let Some(d) = self.app.session.active()
                        {
                            // What GridCraft calls the command, and the cells it acted on (before
                            // this person's own place is put back).
                            let did = steps.last().map_or(String::new(), |s| gridcraft_engine::cmd::find_command(&s.id).map_or(s.id.clone(), |c| c.label.to_string()));
                            // A command given its cells (`range`) acted there; another acted on the selection.
                            let named = steps.last().and_then(|s| s.params.get("range")).and_then(|r| r.as_str()).and_then(gridcraft_engine::core::RangeRef::parse);
                            gridcraft_ui_egui::agent_swarm::note_agent_at(ctx, &did, named.unwrap_or(d.selection.current()));
                        }
                        if let Some(p) = place {
                            sync::restore(&mut self.app.session, p);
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
        if read_only {
            self.lock();
        } else {
            self.unlock();
        }
        if let Some(goto) = goto {
            self.go(goto);
        }
        let author = self.shared.borrow().author.clone();
        if !author.is_empty() {
            self.app.session.prefs.user_name = author;
        }
        self.wb_before = self.app.session.active().map(|d| d.wb.clone());
        self.app.session.start_recording();
    }

    fn go(&mut self, goto: Goto) {
        let Some(d) = self.app.session.active_mut() else { return };
        let (Goto::Range(sheet, _) | Goto::Object(sheet, _)) = &goto;
        let Some(i) = d.wb.sheet_index(sheet) else { return };
        let selection = match &goto {
            Goto::Range(_, range) => RangeRef::parse(range).map(Selection::range),
            Goto::Object(_, id) => sync::object_anchor(&d.wb.sheets[i], *id).map(|a| Selection::at(a.cell)),
        };
        let Some(selection) = selection else { return };
        d.wb.set_active_sheet(i);
        d.selection = selection;
        self.app.selected_chart = match goto {
            Goto::Object(_, id) => Some(id),
            Goto::Range(..) => None,
        };
        self.app.grid.ensure_visible = true;
    }

    /// Hands the frame's steps to the page when the workbook changed (or a copy or cut fed a later
    /// paste), and reports where the selection is.
    fn after_frame(&mut self) {
        let steps: Vec<Step> = self.app.session.stop_recording().map(|r| r.steps.into_iter().map(Step::from).collect()).unwrap_or_default();
        self.keep_one_workbook();
        let changed = match (&self.wb_before, self.app.session.active()) {
            (Some(before), Some(d)) => sync::changed(before, &d.wb),
            _ => false,
        };
        let read_only = self.shared.borrow().read_only;
        let out: Vec<Step> = if read_only {
            Vec::new()
        } else {
            steps.into_iter().filter(|s| sync::feeds_later_steps(&s.id) || (changed && !s.id.starts_with("selection."))).collect()
        };
        if !out.is_empty() {
            self.outdate_queued_hashes();
            let hash = sync::session_hash(&self.app.session);
            let f = self.shared.borrow().on_steps.clone();
            if let (Some(f), Ok(json)) = (f, serde_json::to_string(&out)) {
                let _ = f.call2(&JsValue::NULL, &JsValue::from_str(&json), &JsValue::from_str(&hash));
            }
        }
        self.report_selection();
        self.answer_clipped();
        // GridCraft's own comment and note forms would write into the workbook; Folio's comment
        // goes beside it, on whatever is selected.
        if self.app.dialog.as_ref().is_some_and(|d| d.name == "comment" || d.name == "note") {
            self.app.dialog = None;
            if let Some(f) = self.shared.borrow().on_comment.clone() {
                let _ = f.call0(&JsValue::NULL);
            }
        }
    }

    fn answer_clipped(&mut self) {
        if !self.shared.borrow().clipped_wanted {
            return;
        }
        // GridCraft hands its measure to the session once its fonts are in.
        let (Some(measure), Some(d)) = (self.app.session.text_width.clone(), self.app.session.active()) else { return };
        let list = sync::clipped_text(&d.wb, &|text, font| measure(text, font, true));
        let mut s = self.shared.borrow_mut();
        s.clipped_wanted = false;
        s.clipped = serde_json::to_string(&list).ok();
    }

    fn report_selection(&mut self) {
        let Some(d) = self.app.session.active() else { return };
        let Some(sh) = d.wb.active() else { return };
        let object = self.app.selected_chart.filter(|id| sync::object_anchor(sh, *id).is_some());
        let now = (sh.name.clone(), d.selection.current().a1(), object);
        if self.selection.as_ref() == Some(&now) {
            return;
        }
        let described = object.and_then(|id| sync::objects(&d.wb).into_iter().find(|o| o.id == id));
        self.selection = Some(now.clone());
        if let Some(f) = self.shared.borrow().on_selection.clone() {
            let object = described.and_then(|o| serde_wasm_json(&o)).unwrap_or(JsValue::NULL);
            let _ = f.call3(&JsValue::NULL, &JsValue::from_str(&now.0), &JsValue::from_str(&now.1), &object);
        }
    }

    /// Reports where the selection is on the canvas when that changes (see `on_target`).
    fn report_target(&mut self, ctx: &egui::Context) {
        let now = (|| {
            if self.app.editor.is_some() || egui::Popup::is_any_open(ctx) || gridcraft_ui_egui::ribbon::peek_open(ctx) || ctx.input(|i| i.pointer.any_down()) {
                return None;
            }
            let (geo, d) = (self.app.grid.geo.as_ref()?, self.app.session.active()?);
            let sh = d.wb.active()?;
            let (rect, start) = match self.app.selected_chart.and_then(|id| sync::object_anchor(sh, id)) {
                Some(a) if d.wb.show_objects != ShowObjects::None => (object_rect(geo, sh, a), a.cell),
                _ => {
                    let r = d.selection.current();
                    (geo.range_rect(sh, r), r.start)
                }
            };
            let seen = geo.mirror_rect(rect).intersect(pane_clip(geo, start));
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

    /// Highlights the cells, ranges and objects that have a comment, on top of the grid GridCraft
    /// just painted (in its layer, so its menus and dialogs still cover them).
    fn paint_marks(&self, ui: &egui::Ui) {
        let shared = self.shared.borrow();
        if shared.marks.is_empty() {
            return;
        }
        let (Some(geo), Some(d)) = (self.app.grid.geo.as_ref(), self.app.session.active()) else { return };
        let Some(sh) = d.wb.active() else { return };
        let painter = ui.ctx().layer_painter(ui.layer_id());
        // Amber, as a commented passage in a document or PDF.
        let fill = |active: bool, object: bool| match (active, object) {
            (true, false) => Color32::from_rgba_unmultiplied(251, 191, 36, 110),
            (false, false) => Color32::from_rgba_unmultiplied(252, 211, 77, 80),
            (true, true) => Color32::from_rgba_unmultiplied(251, 191, 36, 50),
            (false, true) => Color32::from_rgba_unmultiplied(252, 211, 77, 30),
        };
        let line = |active: bool, object: bool| {
            let width = match (active, object) {
                (true, true) => 3.0,
                (true, false) | (false, true) => 2.0,
                (false, false) => 1.0,
            };
            Stroke::new(width, if active { Color32::from_rgb(217, 119, 6) } else { Color32::from_rgb(245, 158, 11) })
        };
        // Inactive first, so the open comment's outline is on top where two overlap.
        let mut marks: Vec<&Mark> = shared.marks.iter().filter(|m| m.tab == sh.name).collect();
        marks.sort_by_key(|m| m.active);
        for m in marks {
            let (rect, start, object) = if let Some(id) = m.object {
                if d.wb.show_objects == ShowObjects::None {
                    continue;
                }
                let Some(a) = sync::object_anchor(sh, id) else { continue };
                (object_rect(geo, sh, a), a.cell, true)
            } else if let Some(r) = m.range.as_deref().and_then(RangeRef::parse) {
                (geo.range_rect(sh, r), r.start, false)
            } else {
                continue;
            };
            let p = painter.with_clip_rect(pane_clip(geo, start));
            let rect = geo.mirror_rect(rect);
            p.rect_filled(rect, 0.0, fill(m.active, object));
            p.rect_stroke(rect, 0.0, line(m.active, object), StrokeKind::Inside);
        }
    }

    /// Swaps in a freshly loaded workbook, closing the one shown before.
    fn replace_session(&mut self, fresh: Session) {
        let Ok(doc) = fresh.doc().cloned() else { return };
        let uid = doc.uid;
        let old: Vec<u64> = self.app.session.documents().iter().map(|d| d.uid).collect();
        self.app.session.add_document(doc);
        for uid in old {
            if let Some(i) = self.app.session.document_index(uid) {
                self.app.session.close_document(i);
            }
        }
        self.doc = Some(uid);
    }

    /// A shortcut that made a new workbook (Ctrl+N) leaves Folio's sheet on screen.
    fn keep_one_workbook(&mut self) {
        let Some(ours) = self.doc else { return };
        let others: Vec<u64> = self.app.session.documents().iter().map(|d| d.uid).filter(|u| *u != ours).collect();
        for uid in others {
            if let Some(i) = self.app.session.document_index(uid) {
                self.app.session.close_document(i);
            }
        }
        if let Some(i) = self.app.session.document_index(ours) {
            self.app.session.set_active(i);
        }
    }
}

impl eframe::App for Shell {
    fn logic(&mut self, ctx: &egui::Context, _frame: &mut eframe::Frame) {
        self.before_frame(ctx);
        self.app.logic(ctx);
    }

    fn raw_input_hook(&mut self, ctx: &egui::Context, raw: &mut egui::RawInput) {
        if !self.held.is_empty() {
            let mut events = std::mem::take(&mut self.held);
            events.append(&mut raw.events);
            raw.events = events;
        }
        // egui reads the focused widget's key filter before the frame, and a widget sets it only
        // from its second frame with focus, so in its first one Tab and the arrows also move focus
        // to another widget (the next cell's letters then go nowhere). Keys wait a frame for a
        // widget that just got focus, at most a few frames in a row.
        let focus = ctx.memory(|m| m.focused());
        let moved = std::mem::replace(&mut self.focus, focus) != focus;
        if moved && self.waited < 3 && raw.events.iter().any(is_key) {
            self.held = std::mem::take(&mut raw.events);
            self.waited += 1;
        } else {
            self.waited = 0;
            self.held = take_after_state_change(&mut raw.events, self.app.editor.is_some());
        }
        self.app.raw_input_hook(ctx, raw);
    }

    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        self.app.ui(ui);
        self.paint_marks(ui);
        self.after_frame();
        self.report_target(ui.ctx());
        if !self.held.is_empty() {
            ui.ctx().request_repaint();
        }
    }
}

/// Cuts a frame's input after the first key that changes what the keys after it do, and returns
/// the rest for the next frame. GridCraft reads a frame's keys out of order: the first letter
/// typed on a cell opens its editor and the frame's other keys are dropped (`keyboard` in its
/// grid.rs), and an open editor takes Enter, Tab and Esc before the letters typed after them, which
/// then land in the cell being left. So a frame ends after a key that acts rather than types and,
/// while no cell is being edited, after the first character typed. Keys that arrive together (a
/// slow frame, a text expander, fast typing) go in as many frames as that takes, in their order.
fn take_after_state_change(events: &mut Vec<egui::Event>, editing: bool) -> Vec<egui::Event> {
    let cut = events.iter().position(|e| match e {
        egui::Event::Key { key, pressed: true, modifiers, .. } => acts(*key, *modifiers),
        egui::Event::Text(_) | egui::Event::Paste(_) | egui::Event::Ime(egui::ImeEvent::Commit(_)) => !editing,
        _ => false,
    });
    cut.map(|i| events.split_off(i + 1)).unwrap_or_default()
}

fn is_key(e: &egui::Event) -> bool {
    matches!(e, egui::Event::Key { .. } | egui::Event::Text(_) | egui::Event::Paste(_) | egui::Event::Ime(_))
}

/// A key press that acts (Enter, Tab, Esc, Delete, arrows, function keys, shortcuts) rather than
/// typing a character (which comes as its own text event) or being a modifier.
fn acts(key: egui::Key, m: egui::Modifiers) -> bool {
    use egui::Key as K;
    if matches!(key, K::ShiftLeft | K::ShiftRight | K::ControlLeft | K::ControlRight | K::AltLeft | K::AltRight | K::SuperLeft | K::SuperRight) {
        return false;
    }
    m.ctrl
        || m.command
        || matches!(
            key,
            K::Enter | K::Tab | K::Escape | K::Backspace | K::Delete | K::Insert | K::Home | K::End | K::PageUp | K::PageDown | K::ArrowUp | K::ArrowDown | K::ArrowLeft | K::ArrowRight
        )
        || key.name().strip_prefix('F').is_some_and(|n| n.parse::<u8>().is_ok())
}

/// Where an object is on screen (GridCraft's `chartview::anchor_rect`, which is private to it).
fn object_rect(geo: &Geo, sh: &Sheet, a: &gridcraft_engine::model::Anchor) -> Rect {
    let x = geo.x(sh, a.cell.col) + a.dx * geo.z;
    let y = geo.y(sh, a.cell.row) + a.dy * geo.z;
    Rect::from_min_size(pos2(x, y), vec2(a.width * geo.z, a.height.max(1.0) * geo.z))
}

/// The part of the grid a mark starting at `start` shows in: cells below and right of frozen
/// panes scroll under them, so they are cut off at the panes' edge.
fn pane_clip(geo: &Geo, start: gridcraft_engine::core::CellRef) -> Rect {
    let mut clip = geo.cells;
    if start.col >= geo.fc {
        clip.min.x += geo.frozen_w;
    }
    if start.row >= geo.fr {
        clip.min.y += geo.frozen_h;
    }
    geo.mirror_rect(clip)
}

fn serde_wasm_json<T: serde::Serialize>(v: &T) -> Option<JsValue> {
    let text = serde_json::to_string(v).ok()?;
    js_sys::JSON::parse(&text).ok()
}

// ---- browser services (after GridCraft's apps/gridcraft-web/src/web.rs) ----

fn services() -> Services {
    Services {
        copy_html: Some(Box::new(copy_html)),
        pick_picture_async: Some(Box::new(|inbox| {
            wasm_bindgen_futures::spawn_local(async move {
                let Some(file) = rfd::AsyncFileDialog::new().add_filter("Pictures (PNG, JPEG)", &["png", "jpg", "jpeg"]).pick_file().await else {
                    return;
                };
                let bytes = file.read().await;
                inbox.lock().unwrap_or_else(std::sync::PoisonError::into_inner).push((file.file_name(), bytes));
            });
        })),
        download: Some(Box::new(|name: &str, bytes: &[u8]| {
            if let Err(e) = download(name, bytes) {
                log::error!("download of {name} failed: {e}");
            }
        })),
        print: Some(Box::new(|bytes: &[u8]| {
            if let Err(e) = download("print.pdf", bytes) {
                log::error!("print failed: {e}");
            }
        })),
        open_url: Some(Box::new(|url: &str| {
            if let Some(w) = web_sys::window()
                && let gridcraft_engine::links::LinkKind::External(url) = gridcraft_engine::links::classify(url)
            {
                let _ = w.open_with_url_and_target(&url, "_blank,noopener");
            }
        })),
        ..Default::default()
    }
}

/// Rich copy (HTML and plain text) inside the copy gesture.
fn copy_html(html: &str, text: &str) -> Result<(), String> {
    let js = |e: JsValue| format!("{e:?}");
    let window = web_sys::window().ok_or("no window")?;
    let clipboard = window.navigator().clipboard();
    if clipboard.is_undefined() || clipboard.is_null() {
        return Err("browser clipboard is unavailable (a secure context is required)".into());
    }
    let data = js_sys::Object::new();
    for (mime, value) in [("text/html", html), ("text/plain", text)] {
        let opts = web_sys::BlobPropertyBag::new();
        opts.set_type(mime);
        let parts = js_sys::Array::of1(&JsValue::from_str(value));
        let blob = web_sys::Blob::new_with_str_sequence_and_options(&parts, &opts).map_err(js)?;
        js_sys::Reflect::set(&data, &mime.into(), &blob).map_err(js)?;
    }
    let item = web_sys::ClipboardItem::new_with_record_from_str_to_blob_promise(&data).map_err(js)?;
    let promise = clipboard.write(&js_sys::Array::of1(&item));
    let text = text.to_owned();
    wasm_bindgen_futures::spawn_local(async move {
        if wasm_bindgen_futures::JsFuture::from(promise).await.is_err() {
            let _ = wasm_bindgen_futures::JsFuture::from(clipboard.write_text(&text)).await;
        }
    });
    Ok(())
}

/// Hands bytes to the browser as a file download.
fn download(name: &str, bytes: &[u8]) -> Result<(), String> {
    let js = |e: JsValue| format!("{e:?}");
    let window = web_sys::window().ok_or("no window")?;
    let document = window.document().ok_or("no document")?;
    let parts = js_sys::Array::of1(&js_sys::Uint8Array::from(bytes));
    let blob = web_sys::Blob::new_with_u8_array_sequence(&parts).map_err(js)?;
    let url = web_sys::Url::create_object_url_with_blob(&blob).map_err(js)?;
    let a: web_sys::HtmlAnchorElement = document.create_element("a").map_err(js)?.dyn_into().map_err(|_| "not an anchor")?;
    a.set_href(&url);
    a.set_download(name);
    a.click();
    web_sys::Url::revoke_object_url(&url).map_err(js)?;
    Ok(())
}
