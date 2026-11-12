//! What `document.layout` says about a page: its size and text area, the columns the page builder
//! ran the text through (with where the text ended in each), and every element on it with the
//! place the layout gave it. Nothing here decides a position: lines come from
//! [`wordcraft_layout::hit::page_lines`], cells and objects from the page's placed items, columns
//! from [`wordcraft_layout::Page::columns`]. Coordinates are points from the page's top-left
//! corner, y down.
//!
//! An element's `path` is its address: `[7]` a body block, `[3, 0, 1, 0]` a block in a table
//! cell (table 3, row 0, cell 1, block 0). With `off` it names the object at that byte of the
//! paragraph. Positions for `caret.set` and `select.range` are `{story: "body", path, off}`.

use serde_json::{Value, json};
use wordcraft_doc::{Block, Path, StoryRef};
use wordcraft_geom::Rect;
use wordcraft_layout::{Page, Placed};

use crate::Session;

fn r1(x: f32) -> f64 {
    (f64::from(x) * 10.0).round() / 10.0
}

fn rect(r: Rect) -> Value {
    json!({"x": r1(r.x), "y": r1(r.y), "w": r1(r.w), "h": r1(r.h)})
}

fn clip(text: &str, n: usize) -> String {
    let t: String = text.chars().filter(|c| *c != wordcraft_doc::para::OBJ).collect();
    let t = t.trim();
    if t.chars().count() <= n { t.to_string() } else { format!("{}…", t.chars().take(n).collect::<String>()) }
}

/// The page's items with a Drawing Canvas's members beside them.
fn flat(items: &[Placed]) -> Vec<&Placed> {
    let mut out = Vec::new();
    for it in items {
        match it {
            Placed::Clip { items, .. } => out.extend(flat(items)),
            other => out.push(other),
        }
    }
    out
}

/// The fonts and sizes a paragraph's text is set in, as its runs resolve: one entry when it is
/// set in one, more when it mixes them.
fn fonts_of(s: &Session, para: &wordcraft_doc::Paragraph, table: Option<&wordcraft_doc::props::CharProps>) -> Vec<(String, f32)> {
    let mut out: Vec<(String, f32)> = Vec::new();
    let mut add = |c: &wordcraft_doc::props::CharProps| {
        let r = s.doc.styles.resolve_char_in(para.props.style.as_deref(), table, c);
        if !out.iter().any(|(f, z)| *f == r.font && (*z - r.size).abs() < 0.01) {
            out.push((r.font, r.size));
        }
    };
    if para.runs.iter().all(|r| r.len == 0) {
        add(&para.mark);
    }
    for r in para.runs.iter().filter(|r| r.len > 0).take(200) {
        add(&r.props);
    }
    out
}

fn fonts_json(fonts: &[(String, f32)]) -> Value {
    json!(fonts.iter().map(|(f, z)| json!({"font": f, "size": z})).collect::<Vec<_>>())
}

/// What the document says a paragraph is: its style, outline level and list, as they resolve.
fn para_facts(s: &Session, path: &Path, text: usize) -> Value {
    let Some(para) = s.doc.para(StoryRef::Body, path) else { return json!({}) };
    let resolved = s.doc.styles.resolve_para(&para.props);
    let mut v = json!({"style": para.props.style.clone().unwrap_or_else(|| "Normal".into())});
    if let Some(l) = resolved.outline_level.filter(|l| *l < 9) {
        v["heading"] = json!(l + 1);
    }
    if let Some(n) = para.props.numbering.or(resolved.numbering).filter(|n| n.num != 0) {
        v["list"] = json!({"level": n.level});
    }
    if resolved.keep_next {
        v["keepNext"] = json!(true);
    }
    if para.section.is_some() {
        v["sectionBreak"] = json!(true);
    }
    // Its formatting as it resolves through the styles: the paragraph's alignment, spacing and
    // indents, and the font of its first character (with the face it is drawn in when that
    // font is not installed).
    if let Ok(Value::Object(rp)) = serde_json::to_value(&resolved) {
        for k in ["align", "spaceBefore", "spaceAfter", "indentLeft", "indentFirst", "lineSpacing"] {
            if let Some(x) = rp.get(k).filter(|x| !x.is_null()) {
                v[k] = x.clone();
            }
        }
    }
    let rc = s.doc.styles.resolve_char(para.props.style.as_deref(), para.props_at(0));
    v["font"] = json!(rc.font);
    v["size"] = json!(rc.size);
    // Set in more than one font or size: each of them.
    let fonts = fonts_of(s, para, None);
    if fonts.len() > 1 {
        v["fonts"] = fonts_json(&fonts);
    }
    if rc.bold {
        v["bold"] = json!(true);
    }
    if rc.italic {
        v["italic"] = json!(true);
    }
    if let Some(shown) = crate::cmd::font::shown_as(&s.doc, &rc.font) {
        v["fontShownAs"] = json!(shown);
    }
    if text > 0 {
        v["text"] = json!(clip(&para.text, text));
    }
    v
}

/// Which of the page's `columns` (1-based, in the order listed) holds the point: the last one
/// whose area starts at or before it.
fn column_index(pg: &Page, x: f32, y: f32) -> Option<usize> {
    pg.columns.iter().rposition(|c| x + 1.0 >= c.x && x < c.x + c.w && y + 1.0 >= c.top).map(|i| i + 1)
}

/// One page as the layout placed it.
pub(crate) fn page(s: &Session, index: usize, pg: &Page, text: usize, cells: bool) -> Value {
    let mut elements: Vec<Value> = Vec::new();
    // Body paragraphs: each run of lines the layout placed together (one per column the paragraph
    // runs through on this page), first line's top to last line's bottom.
    let lines = wordcraft_layout::hit::page_lines(pg, StoryRef::Body);
    let mut i = 0;
    while let Some(first) = lines.get(i) {
        let mut j = i;
        while lines.get(j + 1).is_some_and(|l| l.path == first.path && (l.x - first.x).abs() < 0.01 && l.li == lines[j].li + 1) {
            j += 1;
        }
        let Some(last) = lines.get(j) else { break };
        if first.path.0.len() == 1 {
            let mut v = para_facts(s, first.path, text);
            v["path"] = json!(first.path.0);
            v["kind"] = json!("paragraph");
            v["x"] = json!(r1(first.x));
            v["top"] = json!(r1(first.top));
            v["bottom"] = json!(r1(last.bottom));
            v["lines"] = json!([first.li, last.li]);
            if let Some(c) = column_index(pg, first.x, first.top) {
                v["column"] = json!(c);
            }
            if first.li > 0 || last.li + 1 < first.para.lines.len() {
                v["ofLines"] = json!(first.para.lines.len());
            }
            elements.push(v);
        }
        i = j + 1;
    }
    // Tables: the cells the layout placed on this page.
    let all = flat(&pg.items);
    let mut tables: Vec<(Path, Vec<Value>, usize, usize)> = Vec::new();
    for it in &all {
        let Placed::Cell { rect: r, covered, table, row, cell, story: StoryRef::Body, .. } = it else { continue };
        if *covered {
            continue;
        }
        let entry = match tables.iter().position(|(p, ..)| p == table) {
            Some(k) => tables.get_mut(k),
            None => {
                tables.push((table.clone(), Vec::new(), *row, *row));
                tables.last_mut()
            }
        };
        let Some((_, list, lo, hi)) = entry else { continue };
        *lo = (*lo).min(*row);
        *hi = (*hi).max(*row);
        list.push(json!({"row": row, "cell": cell, "box": rect(*r)}));
    }
    for (path, list, lo, hi) in tables {
        let (rows, cols, style) = match s.doc.block(StoryRef::Body, &path) {
            Some(Block::Table(t)) => (t.rows.len(), t.cols(), t.props.style.clone()),
            _ => (0, 0, None),
        };
        let mut v = json!({"path": path.0, "kind": "table", "style": style, "rows": rows, "cols": cols, "rowsHere": [lo, hi]});
        if let (Some(a), Some(b)) = (list.first(), list.last()) {
            v["firstCell"] = a["box"].clone();
            v["lastCell"] = b["box"].clone();
            // Where the table starts and ends on this page: its first cell's top, its last cell's bottom.
            v["top"] = a["box"]["y"].clone();
            v["bottom"] = json!(b["box"]["y"].as_f64().unwrap_or(0.0) + b["box"]["h"].as_f64().unwrap_or(0.0));
            if let Some(c) = column_index(pg, a["box"]["x"].as_f64().unwrap_or(0.0) as f32, a["box"]["y"].as_f64().unwrap_or(0.0) as f32) {
                v["column"] = json!(c);
            }
        }
        if let Some(Block::Table(t)) = s.doc.block(StoryRef::Body, &path) {
            // The fonts its cells' text is set in: more than one entry means the cells differ.
            let mut fonts: Vec<(String, f32)> = Vec::new();
            for para in t.rows.iter().flat_map(|r| r.cells.iter()).flat_map(|c| c.blocks.iter()).filter_map(|b| b.as_para()).take(2000) {
                for f in fonts_of(s, para, None) {
                    if !fonts.iter().any(|(n, z)| *n == f.0 && (*z - f.1).abs() < 0.01) {
                        fonts.push(f);
                    }
                }
            }
            v["fonts"] = fonts_json(&fonts);
            if let Ok(Value::Object(tp)) = serde_json::to_value(&t.props) {
                for k in ["cellMargins", "align", "width", "indent"] {
                    if let Some(x) = tp.get(k).filter(|x| !x.is_null()) {
                        v[k] = x.clone();
                    }
                }
            }
        }
        if cells {
            v["cells"] = json!(list);
        }
        elements.push(v);
    }
    // Pictures, charts, shapes and text boxes: the frame the layout gave each.
    for it in &all {
        let Placed::Object { rect: r, story: StoryRef::Body, path, off, text_box, wrap, .. } = it else { continue };
        let floating = s.doc.para(StoryRef::Body, path).and_then(|p| p.object_at(*off)).is_some_and(|o| o.is_floating());
        let mut v = json!({"path": path.0, "off": off, "kind": "object", "box": rect(*r), "wrap": wrap, "floating": floating});
        if let Some(obj) = s.doc.para(StoryRef::Body, path).and_then(|p| p.object_at(*off)) {
            v["object"] = serde_json::to_value(obj).ok().and_then(|o| o.get("type").cloned()).unwrap_or(Value::Null);
            let alt = obj.alt_text();
            if !alt.is_empty() && text > 0 {
                v["alt"] = json!(clip(alt, text));
            }
        }
        if let Some(tb) = text_box
            && text > 0
        {
            v["text"] = json!(clip(&s.doc.plain_text(StoryRef::Part(*tb)), text));
        }
        if let Some(c) = column_index(pg, r.x, r.y) {
            v["column"] = json!(c);
        }
        elements.push(v);
    }
    // Top to bottom, as the page reads (a table by its first cell, an object by its box).
    let top_of = |v: &Value| v["top"].as_f64().or(v["firstCell"]["y"].as_f64()).or(v["box"]["y"].as_f64()).unwrap_or(0.0);
    // Which of the page's columns an element starts in: the last one whose area holds its corner.
    let column_of = |v: &Value| v["column"].as_u64().unwrap_or(0);
    elements.sort_by(|a, b| column_of(a).cmp(&column_of(b)).then(top_of(a).total_cmp(&top_of(b))));
    let columns: Vec<Value> = pg
        .columns
        .iter()
        .enumerate()
        .map(|(i, c)| json!({"column": i + 1, "x": r1(c.x), "w": r1(c.w), "top": r1(c.top), "bottom": r1(c.bottom), "textEnds": r1(c.end), "room": r1((c.bottom - c.end).max(0.0))}))
        .collect();
    json!({
        "page": index + 1,
        "number": pg.number,
        "section": pg.section,
        "w": r1(pg.w - pg.markup),
        "h": r1(pg.h),
        "body": rect(pg.body),
        "columns": columns,
        "elements": elements,
    })
}

/// One line of a paragraph as placed on a page.
#[derive(Clone, Debug, PartialEq)]
pub struct LineSpan {
    pub top: f32,
    pub bottom: f32,
    pub left: f32,
    pub right: f32,
    /// Bytes of text on the line.
    pub len: usize,
}

/// An element as the layout placed it on a page, for a front end to show: the frame around it,
/// what the document calls it, and (for text) its lines.
#[derive(Clone, Debug, PartialEq)]
pub struct Element {
    /// The paragraph's style name, `Table`, or the object's type.
    pub label: String,
    pub rect: Rect,
    pub lines: Vec<LineSpan>,
    /// Its text, for telling one element from another.
    pub text: String,
}

/// The elements of a page as the layout placed them: the same lines, cells and objects
/// `document.layout` reports.
pub fn elements(s: &Session, pg: &Page) -> Vec<Element> {
    let mut out = Vec::new();
    let lines = wordcraft_layout::hit::page_lines(pg, StoryRef::Body);
    let mut i = 0;
    while let Some(first) = lines.get(i) {
        let mut j = i;
        while let (Some(next), Some(cur)) = (lines.get(j + 1), lines.get(j)) {
            if next.path != first.path || (next.x - first.x).abs() >= 0.01 || next.li != cur.li + 1 {
                break;
            }
            j += 1;
        }
        let piece = lines.get(i..=j).unwrap_or_default();
        if first.path.0.len() == 1
            && let Some(last) = piece.last()
        {
            let left = piece.iter().map(|l| l.left).fold(f32::MAX, f32::min);
            let right = piece.iter().map(|l| l.right).fold(f32::MIN, f32::max);
            let para = s.doc.para(StoryRef::Body, first.path);
            let spans: Vec<LineSpan> = piece
                .iter()
                .map(|l| {
                    let len = l.para.lines.get(l.li).map_or(0, |x| x.stop.saturating_sub(x.start));
                    LineSpan { top: l.top, bottom: l.bottom, left: l.left, right: l.right, len }
                })
                .collect();
            if spans.iter().any(|l| l.len > 0) {
                out.push(Element {
                    label: para.and_then(|p| p.props.style.clone()).unwrap_or_else(|| "Normal".into()),
                    rect: Rect { x: left, y: first.top, w: (right - left).max(0.0), h: last.bottom - first.top },
                    lines: spans,
                    text: para.map(|p| p.text.clone()).unwrap_or_default(),
                });
            }
        }
        i = j + 1;
    }
    let all = flat(&pg.items);
    let mut tables: Vec<(Path, Rect)> = Vec::new();
    for it in &all {
        let Placed::Cell { rect: r, table, story: StoryRef::Body, .. } = it else { continue };
        if table.0.len() != 1 {
            continue;
        }
        match tables.iter_mut().find(|(p, _)| p == table) {
            Some((_, area)) => {
                let (x0, y0) = (area.x.min(r.x), area.y.min(r.y));
                let (x1, y1) = ((area.x + area.w).max(r.x + r.w), (area.y + area.h).max(r.y + r.h));
                *area = Rect { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
            }
            None => tables.push((table.clone(), *r)),
        }
    }
    for (path, area) in tables {
        let text = match s.doc.block(StoryRef::Body, &path) {
            Some(Block::Table(t)) => format!("{}x{}", t.rows.len(), t.cols()),
            _ => String::new(),
        };
        out.push(Element { label: "Table".into(), rect: area, lines: Vec::new(), text });
    }
    for it in &all {
        let Placed::Object { rect: r, story: StoryRef::Body, path, off, .. } = it else { continue };
        let kind = s
            .doc
            .para(StoryRef::Body, path)
            .and_then(|p| p.object_at(*off))
            .and_then(|o| serde_json::to_value(o).ok())
            .and_then(|o| o.get("type").and_then(Value::as_str).map(str::to_string))
            .unwrap_or_else(|| "object".into());
        out.push(Element { label: kind, rect: *r, lines: Vec::new(), text: format!("{}@{off}", path.0.len()) });
    }
    out
}
