//! Live co-editing on top of GridCraft (https://github.com/storytold/gridcraft).
//!
//! A step is one GridCraft command with the tab and selection it ran in, exactly as GridCraft's own
//! recorder captures it. The copy where a person (or an agent) ran the command sends its steps; the
//! server replays them on its copy in arrival order and passes them on, and every other copy
//! replays them too. Copy and cut are steps although they change nothing, because the paste that
//! follows reads the clipboard they filled.
//!
//! After a batch, every copy can hash what people entered (formulas, typed values, cell styles,
//! sheet and workbook settings). Computed results are left out: volatile functions such as NOW()
//! change them on their own. A copy whose hash differs from the server's reloads the server's
//! workbook.

use std::hash::{DefaultHasher, Hasher};
use std::sync::Arc;

use gridcraft_engine::model::{Sheet, Workbook};
use gridcraft_engine::record::RecordedStep;
use gridcraft_engine::{DocState, Selection, Session, Trust, io};
use serde::{Deserialize, Serialize};
use serde_json::Value as Json;

/// One command and the place it ran in.
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Step {
    pub sheet_name: String,
    pub selection: Selection,
    pub id: String,
    pub params: Json,
}

impl From<RecordedStep> for Step {
    fn from(r: RecordedStep) -> Self {
        Step { sheet_name: r.sheet_name, selection: r.selection, id: r.id, params: r.params }
    }
}

/// Commands that change no workbook but feed a later one (a paste reads what copy or cut took).
pub fn feeds_later_steps(id: &str) -> bool {
    matches!(id, "edit.copy" | "edit.cut")
}

/// A session holding one workbook read from `bytes` (XLSX, or GridCraft JSON).
pub fn open(bytes: &[u8], title: &str) -> Result<Session, String> {
    // GridCraft's own JSON (an exact copy of the model) starts with `{`; anything else is a file.
    let name = if bytes.first() == Some(&b'{') { "book.json" } else { "book.xlsx" };
    let (wb, _warnings) = io::open_bytes(name, bytes).map_err(|e| e.to_string())?;
    Ok(session_with(wb, title))
}

/// A session holding the workbook in a file someone brought (`name` gives the format by its
/// extension: .xlsx, .xlsm, .xls, .xlsb, .ods, .csv, .tsv, .txt, .json).
pub fn open_file(bytes: &[u8], name: &str, title: &str) -> Result<Session, String> {
    let (wb, _warnings) = io::open_bytes(name, bytes).map_err(|e| e.to_string())?;
    Ok(session_with(wb, title))
}

/// A session holding one empty workbook with a single tab.
pub fn blank(title: &str) -> Session {
    let mut s = Session::new();
    s.prefs.sheets_in_new_workbook = 1;
    s.new_workbook();
    if let Some(d) = s.active_mut() {
        d.title = title.to_string();
    }
    s
}

pub fn session_with(wb: Workbook, title: &str) -> Session {
    let mut s = Session::new();
    s.add_document(DocState::new(wb, None, title.to_string(), Trust::Local));
    s
}

/// The workbook as an XLSX file.
pub fn save(session: &Session) -> Result<Vec<u8>, String> {
    let doc = session.doc().map_err(|e| e.to_string())?;
    io::save_bytes(&doc.wb, "book.xlsx").map_err(|e| e.to_string())
}

/// The workbook as GridCraft's JSON: what a browser loads, so its copy is exactly the server's.
pub fn save_json(session: &Session) -> Result<Vec<u8>, String> {
    let doc = session.doc().map_err(|e| e.to_string())?;
    io::save_bytes(&doc.wb, "book.json").map_err(|e| e.to_string())
}

/// Where a person is in the workbook: kept across replays so other people's edits don't move them.
pub struct Place {
    sheet: String,
    selection: Selection,
    sheet_selections: Vec<Selection>,
}

pub fn place(session: &Session) -> Option<Place> {
    let d = session.active()?;
    Some(Place {
        sheet: d.wb.active().map(|s| s.name.clone()).unwrap_or_default(),
        selection: d.selection.clone(),
        sheet_selections: d.sheet_selections.clone(),
    })
}

pub fn restore(session: &mut Session, p: Place) {
    let Some(d) = session.active_mut() else { return };
    if let Some(i) = d.wb.sheet_index(&p.sheet) {
        d.wb.set_active_sheet(i);
        d.selection = p.selection;
    }
    if p.sheet_selections.len() == d.wb.sheets.len() {
        d.sheet_selections = p.sheet_selections;
    }
}

/// Runs steps from another copy, each in the tab and selection it ran in, signed by `author`.
/// Stops at the first step that fails and says which.
pub fn replay(session: &mut Session, steps: &[Step], author: Option<&str>) -> Result<(), String> {
    let previous_author = author.map(|a| std::mem::replace(&mut session.prefs.user_name, a.to_string()));
    let result = steps.iter().enumerate().try_for_each(|(i, step)| {
        let d = session.doc_mut().map_err(|e| e.to_string())?;
        let sheet = d.wb.sheet_index(&step.sheet_name).ok_or_else(|| format!("step {} ({}): no tab named {:?}", i + 1, step.id, step.sheet_name))?;
        d.wb.set_active_sheet(sheet);
        d.selection = step.selection.clone();
        session.execute_headless(&step.id, step.params.clone()).map(|_| ()).map_err(|e| format!("step {} ({}): {e}", i + 1, step.id))
    });
    if let Some(name) = previous_author {
        session.prefs.user_name = name;
    }
    result
}

/// A chart, picture, shape or slicer on a tab: what a comment can point at besides cells.
#[derive(Clone, Debug, Serialize)]
pub struct Object {
    pub tab: String,
    /// `chart`, `picture`, `shape` or `slicer`.
    pub kind: &'static str,
    /// GridCraft's id for it, unique in the workbook.
    pub id: u32,
    /// What a person reads in a list: the chart's title, a picture's alt text, a shape's text.
    pub label: String,
    /// The cell its top-left corner sits in.
    pub at: String,
    /// A chart's content: type, titles, legend, and each series' name, values and categories.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub chart: Option<Json>,
}

/// Every chart, picture, shape and slicer in the workbook, tab by tab.
pub fn objects(wb: &Workbook) -> Vec<Object> {
    let named = |kind: &str, text: &str| {
        let text = text.trim();
        if text.is_empty() { kind.to_string() } else { format!("{kind}: {}", text.chars().take(60).collect::<String>()) }
    };
    let mut out = Vec::new();
    for sh in &wb.sheets {
        let mut push = |kind: &'static str, id: u32, label: String, at: gridcraft_engine::core::CellRef, chart: Option<Json>| {
            out.push(Object { tab: sh.name.clone(), kind, id, label, at: at.a1(), chart })
        };
        for c in &sh.charts {
            let detail = serde_json::json!({
                "type": format!("{:?}", c.kind),
                "title": c.title,
                "xTitle": c.x_title,
                "yTitle": c.y_title,
                "legend": format!("{:?}", c.legend),
                "dataLabels": c.data_labels,
                "source": c.source,
                "size": {"width": c.anchor.width, "height": c.anchor.height},
                "series": c.series.iter().map(|s| serde_json::json!({
                    "name": s.name,
                    "values": s.values,
                    "categories": s.categories,
                    "color": s.color.and_then(|col| col.hex(&wb.theme)),
                    "type": s.kind.map(|k| format!("{k:?}")),
                    "secondaryAxis": s.secondary,
                })).collect::<Vec<_>>(),
            });
            push("chart", c.id, named("Chart", c.title.as_deref().unwrap_or("")), c.anchor.cell, Some(detail));
        }
        for p in &sh.images {
            push("picture", p.id, named("Picture", &p.alt), p.anchor.cell, None);
        }
        for s in &sh.shapes {
            use gridcraft_engine::model::ShapeKind;
            // Ink keeps its points and an icon its name in `text`: neither is something to read.
            let text = if matches!(s.kind, ShapeKind::Ink | ShapeKind::Icon) { "" } else { s.text.as_str() };
            push("shape", s.id, named("Shape", text), s.anchor.cell, None);
        }
        for s in &sh.slicers {
            push("slicer", s.id, named("Slicer", &s.caption), s.anchor.cell, None);
        }
    }
    out
}

/// Text a reader sees cut off: wider than its column and blocked by a filled neighbour.
#[derive(Clone, Debug, Serialize)]
pub struct Clipped {
    pub tab: String,
    pub cell: String,
    pub text: String,
    /// Width the text needs and the width it has, in pixels at 100% zoom.
    pub need: u32,
    pub have: u32,
    /// The filled cell that stops it running on, if that is what stops it.
    pub blocked_by: Option<String>,
}

/// GridCraft's estimate of a text's width (what AutoFit uses without fonts, as on the server).
pub fn estimated_width(text: &str, font: &gridcraft_engine::model::Font) -> f32 {
    gridcraft_engine::cmd::format::approx_text_width(text, font.size, font.bold)
}

/// Text cells whose text doesn't fit and can't run into empty cells beside it, as GridCraft draws
/// them: left-aligned text runs on to the right, right-aligned to the left, centred both ways, until
/// a cell that isn't empty. `measure` gives a text's width in a font: GridCraft's own measure with
/// its fonts in a browser, [`estimated_width`] without them. Numbers are left out: they show as ####
/// instead, which reading the formatted values finds.
pub fn clipped_text(wb: &Workbook, measure: &dyn Fn(&str, &gridcraft_engine::model::Font) -> f32) -> Vec<Clipped> {
    use gridcraft_engine::core::{CellRef, Value};
    use gridcraft_engine::model::HAlign;
    let mut out = Vec::new();
    for sh in &wb.sheets {
        let empty = |c: CellRef| sh.cells.get(c).is_none_or(|cell| matches!(cell.value, Value::Empty)) && sh.merge_at(c).is_none();
        for (at, cell) in sh.cells.iter() {
            let Value::Text(_) = &cell.value else { continue };
            let merge = sh.merge_at(at);
            if merge.is_some_and(|m| m.start != at) {
                continue;
            }
            let st = wb.styles.get(sh.style_id(at));
            if st.align.wrap || st.align.shrink || st.align.rotation != 0 || matches!(st.align.h, HAlign::Fill | HAlign::Justify | HAlign::Distributed) {
                continue;
            }
            let text = gridcraft_engine::display::cell_text(wb, sh, at);
            let widest = text.lines().map(|l| measure(l, &st.font)).fold(0.0, f32::max);
            let need = widest + 6.0 + st.align.indent as f32 * 9.0 + sh.filter_button_space(at);
            let (first, last) = merge.map_or((at.col, at.col), |m| (m.start.col, m.end.col));
            let have: f32 = (first..=last).map(|c| sh.col_width(c)).sum();
            if have == 0.0 || need <= have + 2.0 {
                continue;
            }
            // Room it can borrow: empty cells to the right, the left, or both (half the excess each way).
            let borrow = |cols: &mut dyn Iterator<Item = u32>, want: f32| -> (f32, Option<CellRef>) {
                let mut got = 0.0;
                for c in cols {
                    if got >= want {
                        break;
                    }
                    let next = CellRef::new(at.row, c);
                    if !empty(next) {
                        return (got, Some(next));
                    }
                    got += sh.col_width(c);
                }
                (got, None)
            };
            let excess = need - have;
            let right = || (last + 1)..(last + 60).min(16384);
            let left = || (first.saturating_sub(60)..first).rev();
            let (room, blocked) = match st.align.h {
                HAlign::Right => borrow(&mut left(), excess),
                HAlign::Center | HAlign::CenterAcross => {
                    let (r, br) = borrow(&mut right(), excess / 2.0);
                    let (l, bl) = borrow(&mut left(), excess / 2.0);
                    (2.0 * r.min(l).min(excess / 2.0), br.or(bl))
                }
                _ => borrow(&mut right(), excess),
            };
            if room + 2.0 >= excess {
                continue;
            }
            out.push(Clipped {
                tab: sh.name.clone(),
                cell: at.a1(),
                text: text.chars().take(60).collect(),
                need: need.ceil() as u32,
                have: have.round() as u32,
                blocked_by: blocked.map(|c| c.a1()),
            });
        }
    }
    out
}

/// Where the object `id` sits on `sheet`: its top-left cell, offset and size (points).
pub fn object_anchor(sheet: &Sheet, id: u32) -> Option<&gridcraft_engine::model::Anchor> {
    (sheet.charts.iter().find(|o| o.id == id).map(|o| &o.anchor))
        .or_else(|| sheet.images.iter().find(|o| o.id == id).map(|o| &o.anchor))
        .or_else(|| sheet.shapes.iter().find(|o| o.id == id).map(|o| &o.anchor))
        .or_else(|| sheet.slicers.iter().find(|o| o.id == id).map(|o| &o.anchor))
}

/// Runs `f` with GridCraft's recorder on and returns what it returned and the steps it made.
pub fn recorded<R>(session: &mut Session, f: impl FnOnce(&mut Session) -> R) -> (R, Vec<Step>) {
    session.start_recording();
    let out = f(session);
    let steps = session.stop_recording().map(|r| r.steps.into_iter().map(Step::from).collect()).unwrap_or_default();
    (out, steps)
}

fn feed<T: Serialize + ?Sized>(h: &mut DefaultHasher, v: &T) {
    if let Ok(bytes) = serde_json::to_vec(v) {
        h.write(&bytes);
    }
    h.write_u8(0xff);
}

/// A hash of what people entered in the workbook (see the module docs). Styles are hashed by their
/// content, not their number, so two copies that numbered the same styles differently agree.
pub fn content_hash(wb: &Workbook) -> String {
    let mut h = DefaultHasher::new();
    let mut top = wb.clone();
    top.sheets.clear();
    top.styles = Default::default();
    // Which tab is showing is each copy's own (a person's, the agent's): not part of what was entered.
    top.set_active_sheet(0);
    feed(&mut h, &top);
    for sheet in &wb.sheets {
        let mut props = Sheet::clone(sheet);
        props.cells = Default::default();
        feed(&mut h, &props);
        for (at, cell) in sheet.cells.iter() {
            feed(&mut h, &at);
            match &cell.formula {
                Some(f) => feed(&mut h, f),
                None => feed(&mut h, &cell.value),
            }
            feed(&mut h, wb.styles.get(cell.style));
        }
    }
    format!("{:016x}", h.finish())
}

pub fn session_hash(session: &Session) -> String {
    session.doc().map(|d| content_hash(&d.wb)).unwrap_or_default()
}

/// Whether the workbook object changed between two moments (GridCraft replaces it on every edit).
pub fn changed(before: &Arc<Workbook>, after: &Arc<Workbook>) -> bool {
    !Arc::ptr_eq(before, after)
}
