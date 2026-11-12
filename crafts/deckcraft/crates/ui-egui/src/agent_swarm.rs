//! A crew of cursor agents builds what an agent just put on a slide: when a command from the
//! control channel adds a shape or changes its words, a cursor flies in and drags out its frame, a
//! scan line sweeps it, and an I-beam runs through its text; then they leave. A command that
//! writes nothing (moving, resizing, formatting) gets a pointer on the shapes it acted on, named
//! after the command.
//!
//! The effect follows agent-swarm-effect by Zade (MIT, <https://github.com/zadescoxp/agent-swarm-effect>):
//! its timings, the critically damped spring the cursors move on, and the frame, scan line and
//! cursor drawings are that library's, redrawn here with egui.

use std::collections::HashMap;
use std::time::Duration;

use egui::{Color32, FontId, Pos2, Rect, Stroke, StrokeKind, pos2, vec2};

/// The crew's colour.
const INK: Color32 = Color32::from_rgb(0xD9, 0x54, 0x1E);
/// How long after a control-channel command a change to the slide counts as the agent's.
const AGENT_S: f64 = 4.0;
const MAX_JOBS: usize = 24;
const HIRE_S: f64 = 0.3;
const SCAN_S: f64 = 0.45;
const FADE_S: f64 = 0.35;
const LEAVE_S: f64 = 0.4;
const TOUCH_S: f64 = 0.9;
/// The next shape starts when the one before is this far through its frame.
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

/// A shape being built.
#[derive(Clone, Debug)]
struct Job {
    shape: u64,
    label: String,
    /// Lines of its text, for the I-beam to run through.
    lines: usize,
    start: f64,
    drag: f64,
    type_at: f64,
    type_for: f64,
    ends: f64,
    boxer: Option<usize>,
    typist: Option<usize>,
}

/// A pointer on shapes a command changed without writing them.
#[derive(Clone, Debug)]
struct Touch {
    shapes: Vec<u64>,
    label: String,
    start: f64,
    cursor: Option<usize>,
}

#[derive(Clone, Default)]
struct State {
    /// The presentation (its uid) and slide (its id) last seen, at which revision, and what each
    /// shape on it said.
    place: Option<(u64, u64)>,
    revision: u64,
    seen: HashMap<u64, String>,
    /// The slides the presentation had: one that is not among them is new.
    slides: Vec<u64>,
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
    /// The shapes that command acted on, when the agent works on another copy of the presentation
    /// (a host page replaying its steps): the selection here is the person's own.
    agent_shapes: Option<Vec<u64>>,
    /// The next change is an agent only looking (selecting, going to a slide): nothing to show.
    quiet: bool,
}

fn state_id() -> egui::Id {
    egui::Id::unique("agent_swarm_state")
}

fn now() -> f64 {
    crate::clock::now_ms() / 1000.0
}

/// The control channel ran a command: what changes on the slide next is an agent's work.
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

/// As [`note_agent`], for an agent working on another copy of the presentation whose steps are
/// replayed here: `shapes` are what its command acted on, so an edit is pointed at there.
pub fn note_agent_at(ctx: &egui::Context, did: &str, shapes: Vec<u64>) {
    note_agent(ctx, did);
    ctx.data_mut(|d| d.get_temp_mut_or_default::<State>(state_id()).agent_shapes = Some(shapes));
}

/// An agent's command that changes nothing in the presentation (a selection, going to a slide)
/// just ran on another copy and is replayed here: it is not pointed at.
pub fn note_quiet(ctx: &egui::Context) {
    ctx.data_mut(|d| d.get_temp_mut_or_default::<State>(state_id()).quiet = true);
}

/// What a slide holds, noted before an agent's command runs on it: the shapes the command then
/// adds or rewrites are told from these even when the slide was not on screen until now.
pub fn note_before(ctx: &egui::Context, place: (u64, u64), revision: u64, slides: Vec<u64>, shapes: Vec<(u64, String)>) {
    ctx.data_mut(|d| {
        let st = d.get_temp_mut_or_default::<State>(state_id());
        if st.place != Some(place) {
            st.jobs.clear();
            st.touches.clear();
        }
        (st.place, st.revision, st.slides) = (Some(place), revision, slides);
        st.seen = shapes.into_iter().collect();
    });
}

/// A shape on the slide being edited.
pub struct Shape {
    pub id: u64,
    /// Its box on screen.
    pub rect: Rect,
    pub text: String,
    /// What it is called (its name).
    pub label: String,
}

/// The slide on screen, as the canvas has it this frame.
pub struct View<'a> {
    /// The presentation (its uid) and slide (its id).
    pub place: (u64, u64),
    pub revision: u64,
    /// Every slide's id.
    pub slides: &'a [u64],
    pub shapes: &'a [Shape],
    /// The selected shapes.
    pub selected: &'a [u64],
    /// The slide on screen.
    pub slide: Rect,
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

    /// Queue the shapes that landed, each starting as the one before nears the end of its frame.
    fn enqueue(&mut self, landed: Vec<&Shape>, t: f64) {
        let mut start = self.jobs.iter().map(|j| j.start + j.drag * NEXT_AT).fold(t + 0.05, f64::max);
        for s in landed.into_iter().take(MAX_JOBS) {
            let drag = if s.rect.height() > 200.0 { 0.6 } else { 0.42 };
            let chars = s.text.chars().count();
            let type_at = drag * 0.85 + 0.2;
            let type_for = if chars == 0 { 0.0 } else { (chars as f64 * 0.02).clamp(0.2, 1.4) };
            let ends = (drag + SCAN_S).max(type_at + type_for) + 0.12;
            let lines = s.text.lines().filter(|l| !l.trim().is_empty()).count().clamp(1, 8);
            self.jobs.retain(|j| j.shape != s.id);
            self.jobs.push(Job { shape: s.id, label: s.label.clone(), lines, start, drag, type_at, type_for, ends, boxer: None, typist: None });
            start += drag * NEXT_AT;
        }
    }
}

/// Keep what was seen in step with the slide: when a control-channel command changed it, the
/// shapes it added or rewrote get built, and a change that wrote nothing gets a pointer.
fn follow(st: &mut State, v: &View, t: f64) {
    if st.place == Some(v.place) && st.revision == v.revision {
        return;
    }
    if std::mem::take(&mut st.quiet) && st.place == Some(v.place) {
        // What is being built goes on; the slide is as it was.
        st.revision = v.revision;
        return;
    }
    let by_agent = st.agent_at.is_some_and(|at| t - at < AGENT_S);
    let same_deck = st.place.is_some_and(|(uid, _)| uid == v.place.0);
    // A slide the presentation did not have is new: everything on it was just made.
    let fresh = same_deck && st.place != Some(v.place) && !st.slides.contains(&v.place.1);
    if by_agent && same_deck && (st.place == Some(v.place) || fresh) {
        if fresh {
            st.seen.clear();
            st.jobs.clear();
            st.touches.clear();
        }
        let landed: Vec<&Shape> = v.shapes.iter().filter(|s| st.seen.get(&s.id) != Some(&s.text) && s.rect.width() > 1.0).collect();
        if landed.is_empty() {
            // Nothing written: the command changed what is there. Point at what it acted on.
            let shapes = st.agent_shapes.clone().unwrap_or_else(|| v.selected.to_vec());
            st.touches.clear();
            st.touches.push(Touch { shapes, label: st.agent_did.clone(), start: t, cursor: None });
        }
        st.enqueue(landed, t);
    } else {
        st.jobs.clear();
        st.touches.clear();
    }
    st.agent_shapes = None;
    st.place = Some(v.place);
    st.revision = v.revision;
    st.slides = v.slides.to_vec();
    st.seen = v.shapes.iter().map(|s| (s.id, s.text.clone())).collect();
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

/// Where the I-beam is in a shape's box at job time `jt`: it runs through the lines of its text.
fn typing_at(job: &Job, r: Rect, jt: f64) -> Pos2 {
    let p = ((jt - job.type_at) / job.type_for.max(0.01)).clamp(0.0, 1.0) as f32;
    let at = p * job.lines as f32;
    let line = at.floor().min(job.lines as f32 - 1.0);
    let inner = r.shrink2(vec2((r.width() * 0.08).min(14.0), (r.height() * 0.12).min(12.0)));
    let y = inner.min.y + inner.height() * (line + 0.5) / job.lines as f32;
    pos2(inner.min.x + inner.width() * (at - line).clamp(0.0, 1.0), y)
}

/// Hire, move and retire the cursors of the jobs.
fn crew(st: &mut State, v: &View, t: f64) {
    for ji in 0..st.jobs.len() {
        let Some(job) = st.jobs.get(ji).cloned() else { continue };
        let Some(r) = v.shapes.iter().find(|s| s.id == job.shape).map(|s| s.rect) else { continue };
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
        if job.type_for > 0.0 {
            if typist.is_none() && jt >= job.type_at - 0.3 && jt < job.type_at + job.type_for {
                typist = Some(st.spawn(typing_at(&job, r, job.type_at), true, t));
            }
            if let Some(a) = typist.and_then(|i| st.cursors.get_mut(i))
                && a.left < 0.0
            {
                a.target = typing_at(&job, r, jt);
                a.k = if jt < job.type_at { 90.0 } else { 400.0 };
            }
            if jt >= job.type_at + job.type_for {
                st.dismiss(typist, t);
            }
        }
        if let Some(j) = st.jobs.get_mut(ji) {
            (j.boxer, j.typist) = (boxer, typist);
        }
    }
}

/// The pointers on shapes a command changed without writing them.
fn touches(st: &mut State, painter: &egui::Painter, v: &View, t: f64, paper: Color32) {
    for ti in 0..st.touches.len() {
        let Some(touch) = st.touches.get(ti).cloned() else { continue };
        let boxes = v.shapes.iter().filter(|s| touch.shapes.contains(&s.id)).map(|s| s.rect);
        // No shape named: the command acted on the slide itself.
        let r = boxes.reduce(|a, b| a.union(b)).unwrap_or(v.slide);
        let age = t - touch.start;
        let alpha = (1.0 - (age / TOUCH_S).powi(3)).clamp(0.0, 1.0) as f32;
        frame(painter, r.expand(2.0), alpha, &touch.label, paper);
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

/// Follow the slide and draw the crew over it.
pub fn paint(painter: &egui::Painter, v: &View) {
    let ctx = painter.ctx();
    let t = now();
    let mut st: State = ctx.data(|d| d.get_temp::<State>(state_id())).unwrap_or_default();
    let dt = ((t - st.last).clamp(0.0, 0.05)) as f32;
    st.last = t;
    let paper = Color32::WHITE;

    follow(&mut st, v, t);
    crew(&mut st, v, t);
    st.dismiss_idle(t);
    for a in &mut st.cursors {
        // Critically damped spring: arrives without overshooting.
        let c = 2.0 * a.k.sqrt();
        a.vel += ((a.target - a.pos) * a.k - a.vel * c) * dt;
        a.pos += a.vel * dt;
    }
    for job in &st.jobs {
        let jt = t - job.start;
        let Some(r) = v.shapes.iter().find(|s| s.id == job.shape).map(|s| s.rect) else { continue };
        if jt < 0.0 {
            continue;
        }
        let fade = if jt > job.ends { (1.0 - (jt - job.ends) / FADE_S).clamp(0.0, 1.0) as f32 } else { 1.0 };
        frame(painter, Rect::from_min_size(r.min, r.size() * smooth(jt / job.drag)).expand(2.0), fade, &job.label, paper);
        if jt > job.drag && jt < job.drag + SCAN_S {
            let p = ((jt - job.drag) / SCAN_S) as f32;
            let y = r.min.y + r.height() * p;
            let a = (p * std::f32::consts::PI).sin();
            painter.rect_filled(Rect::from_min_max(pos2(r.min.x, y - 3.0), pos2(r.max.x, y + 3.0)), 0.0, INK.gamma_multiply(a * 0.16));
            painter.rect_filled(Rect::from_min_max(pos2(r.min.x, y - 0.5), pos2(r.max.x, y + 0.5)), 0.0, INK.gamma_multiply(a));
        }
    }
    touches(&mut st, painter, v, t, paper);
    for a in &st.cursors {
        cursor(painter, a, t, paper);
    }
    st.jobs.retain(|j| t - j.start < j.ends + FADE_S);
    st.cursors.retain(|a| a.left < 0.0 || t - a.left < LEAVE_S);
    if st.jobs.is_empty() && st.touches.is_empty() && st.cursors.is_empty() {
        st.serial = 0;
    }
    let active = !st.jobs.is_empty() || !st.cursors.is_empty() || !st.touches.is_empty();
    ctx.data_mut(|d| d.insert_temp(state_id(), st));
    if active {
        ctx.request_repaint_after(Duration::from_millis(16));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn shape(id: u64, text: &str) -> Shape {
        Shape { id, rect: Rect::from_min_size(pos2(10.0, 10.0), vec2(200.0, 80.0)), text: text.into(), label: "Title".into() }
    }

    fn view<'a>(slide: u64, revision: u64, slides: &'a [u64], shapes: &'a [Shape]) -> View<'a> {
        View { place: (1, slide), revision, slides, shapes, selected: &[], slide: Rect::from_min_size(pos2(0.0, 0.0), vec2(960.0, 540.0)) }
    }

    #[test]
    fn a_new_shape_and_rewritten_words_are_built_and_a_format_change_is_pointed_at() {
        let mut st = State::default();
        let one = [shape(1, "Hello")];
        follow(&mut st, &view(7, 1, &[7], &one), 0.0);
        assert!(st.jobs.is_empty());
        st.agent_at = Some(1.0);
        let two = [shape(1, "Hello"), shape(2, "World")];
        follow(&mut st, &view(7, 2, &[7], &two), 1.0);
        assert_eq!(st.jobs.iter().map(|j| j.shape).collect::<Vec<_>>(), vec![2]);
        st.agent_at = Some(2.0);
        follow(&mut st, &view(7, 3, &[7], &two), 2.0);
        assert_eq!(st.touches.len(), 1);
    }

    #[test]
    fn everything_on_a_slide_the_agent_just_made_is_built() {
        let mut st = State::default();
        follow(&mut st, &view(7, 1, &[7], &[shape(1, "Hello")]), 0.0);
        st.agent_at = Some(1.0);
        let made = [shape(5, "Agenda"), shape(6, "Points")];
        follow(&mut st, &view(8, 2, &[7, 8], &made), 1.0);
        assert_eq!(st.jobs.len(), 2);
    }
}
