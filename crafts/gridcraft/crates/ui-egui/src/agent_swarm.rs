//! A crew of cursor agents builds what an agent just wrote: when a command from the control
//! channel fills cells, a cursor flies in and drags a frame over them and an I-beam fills them in
//! cell by cell, in reading order; then they leave. A command that writes nothing (formatting,
//! sorting, a selection) gets a pointer on the cells it acted on, named after the command.
//!
//! The effect follows agent-swarm-effect by Zade (MIT, <https://github.com/zadescoxp/agent-swarm-effect>):
//! its timings, the critically damped spring the cursors move on, and the frame, caret and cursor
//! drawings are that library's, redrawn here with egui.

use std::collections::HashMap;
use std::time::Duration;

use egui::{Color32, FontId, Pos2, Rect, Stroke, StrokeKind, pos2, vec2};
use gridcraft_engine::core::{CellRef, RangeRef};

/// The crew's colour.
const INK: Color32 = Color32::from_rgb(0x12, 0x9A, 0x4B);
/// How long after a control-channel command a change to the sheet counts as the agent's.
const AGENT_S: f64 = 4.0;
/// The most cells looked at for what changed, and the most built at once.
const MAX_SEEN: u64 = 60_000;
const MAX_BUILT: usize = 1_500;
const MAX_JOBS: usize = 12;
const HIRE_S: f64 = 0.3;
const FADE_S: f64 = 0.35;
const LEAVE_S: f64 = 0.4;
const TOUCH_S: f64 = 0.9;
/// The next block starts when the one before is this far through its frame.
const NEXT_AT: f64 = 0.6;

fn smooth(x: f64) -> f32 {
    let x = x.clamp(0.0, 1.0);
    (x * x * (3.0 - 2.0 * x)) as f32
}

/// A cursor: an arrow that drags frames, or an I-beam that fills cells in.
#[derive(Clone, Debug)]
struct Cursor {
    pos: Pos2,
    vel: egui::Vec2,
    target: Pos2,
    k: f32,
    typist: bool,
    name: String,
    born: f64,
    left: f64,
}

/// A block of cells being built.
#[derive(Clone, Debug)]
struct Job {
    range: RangeRef,
    /// The cells that changed in it, in reading order.
    cells: Vec<CellRef>,
    start: f64,
    drag: f64,
    fill_at: f64,
    fill_for: f64,
    ends: f64,
    boxer: Option<usize>,
    typist: Option<usize>,
}

/// A pointer on cells a command changed without writing them.
#[derive(Clone, Debug)]
struct Touch {
    range: RangeRef,
    label: String,
    start: f64,
    cursor: Option<usize>,
}

#[derive(Clone, Default)]
struct State {
    place: Option<(u64, usize)>,
    revision: u64,
    seen: HashMap<(u32, u32), String>,
    jobs: Vec<Job>,
    cursors: Vec<Cursor>,
    touches: Vec<Touch>,
    serial: u32,
    last: f64,
    /// When the control channel last ran a command, and what the command is called.
    agent_at: Option<f64>,
    agent_did: String,
    /// Since when the next command of an agent on another copy has been kept waiting ([`hold`]).
    hold_since: Option<f64>,
    /// The cells that command acted on, when the agent works on another copy of the workbook (a
    /// host page replaying its steps): the selection here is the person's own.
    agent_range: Option<RangeRef>,
    /// Where that agent's command landed, for the view to go to when it is off screen.
    go_to: Option<RangeRef>,
}

fn state_id() -> egui::Id {
    egui::Id::unique("agent_swarm_state")
}

fn now() -> f64 {
    crate::now_ms() / 1000.0
}

/// The control channel ran a command: what changes in the sheet next is an agent's work.
pub fn note_agent(ctx: &egui::Context, did: &str) {
    ctx.data_mut(|d| {
        let st = d.get_temp_mut_or_default::<State>(state_id());
        st.agent_at = Some(now());
        st.agent_did = did.chars().take(40).collect();
    });
    ctx.request_repaint();
}

/// How long a replayed command may wait for what the one before it wrote to be built.
const HOLD_S: f64 = 1.2;

/// Whether the next command of an agent working on another copy should wait a frame: what its
/// last command wrote is still being built, so a watcher sees one thing land after another, as
/// they would reach this window from the agent itself. Never longer than [`HOLD_S`] a command.
pub fn hold(ctx: &egui::Context) -> bool {
    let t = now();
    let held = ctx.data_mut(|d| {
        let st = d.get_temp_mut_or_default::<State>(state_id());
        if !st.jobs.iter().any(|j| t - j.start < j.ends) {
            st.hold_since = None;
            return false;
        }
        let since = *st.hold_since.get_or_insert(t);
        if t - since > HOLD_S {
            st.hold_since = None;
            return false;
        }
        true
    });
    if held {
        ctx.request_repaint();
    }
    held
}

/// As [`note_agent`], for an agent working on another copy of the workbook whose steps are
/// replayed here: `range` is what its command acted on, so an edit is pointed at there.
pub fn note_agent_at(ctx: &egui::Context, did: &str, range: RangeRef) {
    note_agent(ctx, did);
    ctx.data_mut(|d| d.get_temp_mut_or_default::<State>(state_id()).agent_range = Some(range));
}

/// What a sheet holds, noted before an agent's command runs on it: the cells the command then
/// fills are told from these even when the sheet was not on screen until now.
pub fn note_before(ctx: &egui::Context, place: (u64, usize), revision: u64, sheet: &gridcraft_engine::model::Sheet) {
    let seen = cells_of(sheet.used_range(), &|c| sheet.value(c).display());
    ctx.data_mut(|d| {
        let st = d.get_temp_mut_or_default::<State>(state_id());
        if st.place != Some(place) {
            st.jobs.clear();
            st.touches.clear();
        }
        (st.place, st.revision, st.seen) = (Some(place), revision, seen);
    });
}

/// The text of every cell that holds any, within the cap.
fn cells_of(used: Option<RangeRef>, text: &dyn Fn(CellRef) -> String) -> HashMap<(u32, u32), String> {
    let mut seen = HashMap::new();
    if let Some(u) = used.filter(|u| u.count() <= MAX_SEEN) {
        for row in u.start.row..=u.end.row {
            for col in u.start.col..=u.end.col {
                let t = text(CellRef { row, col });
                if !t.is_empty() {
                    seen.insert((row, col), t);
                }
            }
        }
    }
    seen
}

/// The sheet on screen, as the grid has it this frame.
pub struct View<'a> {
    /// The workbook (its uid) and sheet.
    pub place: (u64, usize),
    pub revision: u64,
    /// The cells that hold anything.
    pub used: Option<RangeRef>,
    /// The selection's current area.
    pub selection: RangeRef,
    /// A cell's value as text ("" when empty).
    pub text: &'a dyn Fn(CellRef) -> String,
    /// Where a range's cells are on screen.
    pub rect: &'a dyn Fn(RangeRef) -> Rect,
    /// A cell's background.
    pub fill: &'a dyn Fn(CellRef) -> Color32,
    /// The grid's cell area on screen.
    pub cells: Rect,
}

/// Blocks of neighbouring cells among `changed` (in reading order): a cell joins a block it
/// touches, so a written range is one block and a formula that recalculated far away is its own.
fn blocks(changed: &[CellRef]) -> Vec<(RangeRef, Vec<CellRef>)> {
    let mut out: Vec<(RangeRef, Vec<CellRef>)> = Vec::new();
    for &c in changed {
        let near = out.iter_mut().find(|(r, _)| {
            c.row + 1 >= r.start.row && c.row <= r.end.row.saturating_add(1) && c.col + 1 >= r.start.col && c.col <= r.end.col.saturating_add(1)
        });
        match near {
            Some((r, cells)) => {
                r.start = CellRef { row: r.start.row.min(c.row), col: r.start.col.min(c.col) };
                r.end = CellRef { row: r.end.row.max(c.row), col: r.end.col.max(c.col) };
                cells.push(c);
            }
            None => out.push((RangeRef::cell(c), vec![c])),
        }
    }
    out
}

impl State {
    fn spawn(&mut self, at: Pos2, typist: bool, t: f64) -> usize {
        // A direction and distance that vary from cursor to cursor without a random source.
        self.serial = self.serial % 48 + 1;
        let angle = self.serial as f32 * 2.399_963;
        let reach = 110.0 + (self.serial as f32 * 37.0) % 170.0;
        self.cursors.push(Cursor {
            pos: at + vec2(angle.cos(), angle.sin()) * reach,
            vel: egui::Vec2::ZERO,
            target: at,
            k: 70.0,
            typist,
            name: format!("agent-{:02}", self.serial),
            born: t,
            left: -1.0,
        });
        self.cursors.len() - 1
    }

    fn dismiss(&mut self, i: Option<usize>, t: f64) {
        let Some(a) = i.and_then(|i| self.cursors.get_mut(i)) else { return };
        if a.left >= 0.0 {
            return;
        }
        let angle = a.pos.x * 0.37 + a.pos.y * 0.11;
        a.left = t;
        a.target = a.pos + vec2(angle.cos(), angle.sin()) * 170.0;
        a.k = 18.0;
    }

    /// A cursor whose job is gone leaves.
    fn dismiss_idle(&mut self, t: f64) {
        for i in 0..self.cursors.len() {
            if !self.jobs.iter().any(|j| j.boxer == Some(i) || j.typist == Some(i)) && !self.touches.iter().any(|x| x.cursor == Some(i)) {
                self.dismiss(Some(i), t);
            }
        }
    }

    /// Queue the blocks that landed, each starting as the one before nears the end of its frame.
    fn enqueue(&mut self, landed: Vec<(RangeRef, Vec<CellRef>)>, t: f64) {
        let mut start = self.jobs.iter().map(|j| j.start + j.drag * NEXT_AT).fold(t + 0.05, f64::max);
        for (range, cells) in landed.into_iter().take(MAX_JOBS) {
            let drag = if range.height() > 12 { 0.6 } else { 0.4 };
            let fill_at = drag * 0.85;
            let fill_for = (cells.len() as f64 * 0.035).clamp(0.2, 2.2);
            self.jobs.push(Job { range, cells, start, drag, fill_at, fill_for, ends: fill_at + fill_for + 0.15, boxer: None, typist: None });
            start += drag * NEXT_AT;
        }
    }
}

/// Keep what was seen in step with the sheet: when a control-channel command changed it, the
/// cells it filled get built, and a change that wrote nothing gets a pointer.
fn follow(st: &mut State, v: &View, t: f64) {
    if st.place == Some(v.place) && st.revision == v.revision {
        return;
    }
    let seen = cells_of(v.used, v.text);
    let by_agent = st.agent_at.is_some_and(|at| t - at < AGENT_S);
    if by_agent && st.place == Some(v.place) {
        let mut changed: Vec<CellRef> =
            seen.iter().filter(|(k, text)| st.seen.get(*k) != Some(*text)).map(|((row, col), _)| CellRef { row: *row, col: *col }).collect();
        changed.sort_by_key(|c| (c.row, c.col));
        changed.truncate(MAX_BUILT);
        let elsewhere = st.agent_range.is_some();
        let landed = blocks(&changed);
        if landed.is_empty() {
            // Nothing written: the command changed what is there. Point at the cells it acted on.
            let range = st.agent_range.unwrap_or(v.selection);
            st.touches.retain(|x| x.range != range);
            st.touches.push(Touch { range, label: st.agent_did.clone(), start: t, cursor: None });
            if elsewhere {
                st.go_to = Some(range);
            }
        } else if elsewhere {
            st.go_to = landed.first().map(|(r, _)| *r);
        }
        st.enqueue(landed, t);
    } else {
        st.jobs.clear();
        st.touches.clear();
    }
    st.agent_range = None;
    st.place = Some(v.place);
    st.revision = v.revision;
    st.seen = seen;
}

fn frame(painter: &egui::Painter, r: Rect, alpha: f32, label: &str, paper: Color32) {
    if r.width() < 1.0 || r.height() < 1.0 || alpha <= 0.0 {
        return;
    }
    painter.rect_filled(r, 0.0, INK.gamma_multiply(alpha * 0.06));
    painter.rect_stroke(r, 0.0, Stroke::new(1.5, INK.gamma_multiply(alpha)), StrokeKind::Middle);
    for c in [r.left_top(), r.right_top(), r.left_bottom(), r.right_bottom()] {
        painter.circle(c, 2.5, paper.gamma_multiply(alpha), Stroke::new(1.0, INK.gamma_multiply(alpha)));
    }
    if !label.is_empty() {
        let galley = painter.layout_no_wrap(label.to_string(), FontId::proportional(9.5), Color32::WHITE.gamma_multiply(alpha));
        // Above the frame; below it when there is no room above (the first rows).
        let size = galley.size() + vec2(8.0, 3.0);
        let above = r.min.y - 15.5;
        let y = if above < painter.clip_rect().min.y { r.max.y + 1.5 } else { above };
        let chip = Rect::from_min_size(pos2(r.min.x - 0.5, y), size);
        painter.rect_filled(chip, 0.0, INK.gamma_multiply(alpha));
        painter.galley(chip.min + vec2(4.0, 1.5), galley, Color32::WHITE);
    }
}

fn cursor(painter: &egui::Painter, a: &Cursor, t: f64, paper: Color32) {
    let born = ((t - a.born) / 0.14).clamp(0.0, 1.0) as f32;
    let gone = if a.left < 0.0 { 1.0 } else { (1.0 - (t - a.left) / LEAVE_S).clamp(0.0, 1.0) as f32 };
    let alpha = born * gone;
    if alpha <= 0.0 {
        return;
    }
    let ink = INK.gamma_multiply(alpha);
    let label_at = if a.typist {
        // An I-beam, which is what says "this one is typing".
        let (x, y) = (a.pos.x.round() + 3.5, a.pos.y.round());
        let s = Stroke::new(1.0, ink);
        painter.line_segment([pos2(x - 3.0, y - 7.0), pos2(x + 3.0, y - 7.0)], s);
        painter.line_segment([pos2(x, y - 7.0), pos2(x, y + 7.0)], s);
        painter.line_segment([pos2(x - 3.0, y + 7.0), pos2(x + 3.0, y + 7.0)], s);
        a.pos + vec2(6.0, 10.0)
    } else {
        let p = a.pos;
        let arrow = vec![p, p + vec2(9.0, 5.4), p + vec2(5.0, 6.4), p + vec2(2.8, 10.6)];
        painter.add(egui::Shape::convex_polygon(arrow, ink, Stroke::new(1.0, paper.gamma_multiply(alpha))));
        a.pos + vec2(9.0, 11.0)
    };
    let galley = painter.layout_no_wrap(a.name.clone(), FontId::proportional(9.5), Color32::WHITE.gamma_multiply(alpha));
    let chip = Rect::from_min_size(label_at, galley.size() + vec2(10.0, 3.0));
    painter.rect_filled(chip, 6.5, ink);
    painter.galley(chip.min + vec2(5.0, 1.5), galley, Color32::WHITE);
}

/// How many of the job's cells are filled in at job time `jt`.
fn filled(job: &Job, jt: f64) -> usize {
    if jt >= job.fill_at + job.fill_for {
        return job.cells.len();
    }
    if jt <= job.fill_at {
        return 0;
    }
    (((jt - job.fill_at) / job.fill_for) * job.cells.len() as f64) as usize
}

/// Hire, move and retire the cursors of the jobs.
fn crew(st: &mut State, v: &View, t: f64) {
    for ji in 0..st.jobs.len() {
        let Some(job) = st.jobs.get(ji).cloned() else { continue };
        let r = (v.rect)(job.range);
        let jt = t - job.start;
        let (mut boxer, mut typist) = (job.boxer, job.typist);
        if boxer.is_none() && jt >= -HIRE_S && jt < job.drag {
            boxer = Some(st.spawn(r.min, false, t));
        }
        if let Some(a) = boxer.and_then(|i| st.cursors.get_mut(i))
            && a.left < 0.0
            && jt >= 0.0
        {
            a.target = r.min + r.size() * smooth(jt / job.drag);
            a.k = 120.0;
        }
        if jt >= job.drag {
            st.dismiss(boxer, t);
        }
        let at = job.cells.get(filled(&job, jt).min(job.cells.len().saturating_sub(1))).map(|c| (v.rect)(RangeRef::cell(*c)));
        if typist.is_none()
            && jt >= job.fill_at - 0.3
            && jt < job.fill_at + job.fill_for
            && let Some(cr) = at
        {
            typist = Some(st.spawn(cr.left_center(), true, t));
        }
        if let Some(cr) = at
            && let Some(a) = typist.and_then(|i| st.cursors.get_mut(i))
            && a.left < 0.0
        {
            a.target = pos2(cr.min.x + 4.0, cr.center().y);
            a.k = if jt < job.fill_at { 90.0 } else { 400.0 };
        }
        if jt >= job.fill_at + job.fill_for {
            st.dismiss(typist, t);
        }
        if let Some(j) = st.jobs.get_mut(ji) {
            (j.boxer, j.typist) = (boxer, typist);
        }
    }
}

/// The pointers on cells a command changed without writing them.
fn touches(st: &mut State, painter: &egui::Painter, v: &View, t: f64, paper: Color32) {
    for ti in 0..st.touches.len() {
        let Some(touch) = st.touches.get(ti).cloned() else { continue };
        let r = (v.rect)(touch.range).intersect(v.cells.expand(2.0));
        let age = t - touch.start;
        let alpha = (1.0 - (age / TOUCH_S).powi(3)).clamp(0.0, 1.0) as f32;
        frame(painter, r.expand(1.0), alpha, &touch.label, paper);
        let mut who = touch.cursor;
        if who.is_none() && age < TOUCH_S * 0.6 {
            who = Some(st.spawn(r.right_bottom(), false, t));
        }
        if let Some(a) = who.and_then(|i| st.cursors.get_mut(i))
            && a.left < 0.0
        {
            a.target = r.right_bottom() - vec2(6.0, 6.0);
            a.k = 110.0;
        }
        if let Some(x) = st.touches.get_mut(ti) {
            x.cursor = who;
        }
    }
    st.touches.retain(|x| t - x.start < TOUCH_S);
}

/// Follow the sheet and draw the crew over its cells (`painter` clipped to the cell area).
///
/// Returns the cells an agent working on another copy just wrote, when they are out of view: the
/// caller scrolls there.
pub fn paint(painter: &egui::Painter, v: &View) -> Option<RangeRef> {
    let ctx = painter.ctx();
    let t = now();
    let mut st: State = ctx.data(|d| d.get_temp::<State>(state_id())).unwrap_or_default();
    let dt = ((t - st.last).clamp(0.0, 0.05)) as f32;
    st.last = t;
    let paper = (v.fill)(CellRef { row: 0, col: 0 });

    follow(&mut st, v, t);
    let go_to = st.go_to.take().filter(|r| !v.cells.contains((v.rect)(*r).min));

    crew(&mut st, v, t);
    st.dismiss_idle(t);
    for a in &mut st.cursors {
        // Critically damped spring: arrives without overshooting.
        let c = 2.0 * a.k.sqrt();
        a.vel += ((a.target - a.pos) * a.k - a.vel * c) * dt;
        a.pos += a.vel * dt;
    }

    // Cells not filled in yet stay empty; then the frames and the carets.
    for job in &st.jobs {
        let jt = t - job.start;
        for c in job.cells.iter().skip(filled(job, jt)) {
            painter.rect_filled((v.rect)(RangeRef::cell(*c)).shrink(0.75), 0.0, (v.fill)(*c));
        }
    }
    for job in &st.jobs {
        let jt = t - job.start;
        if jt < 0.0 {
            continue;
        }
        let r = (v.rect)(job.range);
        let fade = if jt > job.ends { (1.0 - (jt - job.ends) / FADE_S).clamp(0.0, 1.0) as f32 } else { 1.0 };
        frame(painter, Rect::from_min_size(r.min, r.size() * smooth(jt / job.drag)).expand(1.0), fade, &job.range.to_string(), paper);
        if jt >= job.fill_at
            && jt < job.fill_at + job.fill_for
            && let Some(c) = job.cells.get(filled(job, jt))
        {
            let cr = (v.rect)(RangeRef::cell(*c));
            painter.rect_stroke(cr.shrink(0.5), 0.0, Stroke::new(1.5, INK), StrokeKind::Middle);
        }
    }
    touches(&mut st, painter, v, t, paper);
    let over = painter.with_clip_rect(painter.ctx().content_rect());
    for a in &st.cursors {
        cursor(&over, a, t, paper);
    }

    st.jobs.retain(|j| t - j.start < j.ends + FADE_S);
    st.cursors.retain(|a| a.left < 0.0 || t - a.left < LEAVE_S);
    if st.jobs.is_empty() && st.touches.is_empty() && st.cursors.iter().all(|a| a.left >= 0.0) && st.cursors.is_empty() {
        st.serial = 0;
    }
    let active = !st.jobs.is_empty() || !st.cursors.is_empty() || !st.touches.is_empty();
    ctx.data_mut(|d| d.insert_temp(state_id(), st));
    if active {
        ctx.request_repaint_after(Duration::from_millis(16));
    }
    go_to
}

#[cfg(test)]
mod tests {
    use super::*;

    fn c(row: u32, col: u32) -> CellRef {
        CellRef { row, col }
    }

    #[test]
    fn neighbouring_cells_are_one_block_and_far_ones_their_own() {
        let got = blocks(&[c(0, 0), c(0, 1), c(1, 0), c(1, 1), c(9, 7)]);
        assert_eq!(got.len(), 2);
        assert_eq!(got[0].0, RangeRef::new(c(0, 0), c(1, 1)));
        assert_eq!(got[0].1.len(), 4);
        assert_eq!(got[1].0, RangeRef::cell(c(9, 7)));
    }

    #[test]
    fn cells_fill_in_over_the_jobs_time() {
        let job = Job {
            range: RangeRef::new(c(0, 0), c(0, 3)),
            cells: vec![c(0, 0), c(0, 1), c(0, 2), c(0, 3)],
            start: 0.0,
            drag: 0.4,
            fill_at: 0.3,
            fill_for: 0.4,
            ends: 0.85,
            boxer: None,
            typist: None,
        };
        assert_eq!(filled(&job, 0.1), 0);
        assert_eq!(filled(&job, 0.5), 2);
        assert_eq!(filled(&job, 0.9), 4);
    }
}
