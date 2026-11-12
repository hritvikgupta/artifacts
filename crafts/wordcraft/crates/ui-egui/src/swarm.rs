//! A crew of cursor agents builds what an agent just wrote: when a command from the control
//! channel adds or changes an element on a visible page, a cursor flies in and drags out its
//! frame, a scan line sweeps it, and an I-beam types its text in line by line; then they leave.
//! The elements and their places are the layout's own (`wordcraft_engine::cmd::layout_report`).
//!
//! The effect follows agent-swarm-effect by Zade (MIT, <https://github.com/zadescoxp/agent-swarm-effect>):
//! its timings, the critically damped spring the cursors move on, and the frame, scan line,
//! caret and cursor drawings are that library's, redrawn here with egui.

use std::time::Duration;

use egui::{Color32, Pos2, Rect, Stroke, StrokeKind, pos2, vec2};
use wordcraft_engine::cmd::layout_report::{Element, elements};
use wordcraft_layout::DocLayout;

use crate::WordApp;
use crate::theme::medium;

/// How long after a control-channel command a change to the document counts as an agent's, s.
const AGENT_S: f64 = 4.0;
/// A waiting job's cursor is hired this long before its turn.
const HIRE_S: f64 = 0.45;
/// The next element starts when the one before is this far through its frame.
const NEXT_AT: f64 = 0.75;
const SCAN_S: f64 = 0.32;
const FADE_S: f64 = 0.3;
const LEAVE_S: f64 = 0.32;
/// Elements built at once at most: more than this land without the show.
const MAX_JOBS: usize = 40;

/// Pages followed for what an agent writes: a longer document lands without the show beyond them.
const MAX_PAGES: usize = 80;

const INK: Color32 = Color32::from_rgb(27, 61, 255);

fn smooth(x: f64) -> f32 {
    let x = x.clamp(0.0, 1.0);
    (x * x * (3.0 - 2.0 * x)) as f32
}

/// A cursor: an arrow that drags frames, or an I-beam that types.
#[derive(Clone, Debug)]
struct Agent {
    pos: Pos2,
    vel: egui::Vec2,
    target: Pos2,
    k: f32,
    typist: bool,
    name: String,
    born: f64,
    /// Below zero while still working.
    left: f64,
}

/// One element being built.
#[derive(Clone, Debug)]
struct Job {
    page: usize,
    el: Element,
    start: f64,
    drag: f64,
    scan: bool,
    type_at: f64,
    type_for: f64,
    ends: f64,
    boxer: Option<usize>,
    typist: Option<usize>,
}

/// What a page held at a document revision, for telling what a command added or changed.
#[derive(Clone, Debug, Default)]
struct Snapshot {
    doc: u64,
    rev: u64,
    seen: Vec<(usize, Element)>,
}

#[derive(Clone, Debug, Default)]
struct State {
    snapshot: Snapshot,
    jobs: Vec<Job>,
    agents: Vec<Agent>,
    serial: u32,
    last: f64,
    /// When the control channel last ran a command, and what the command is called.
    agent_at: Option<f64>,
    agent_did: String,
    /// Since when the next command of an agent on another copy has been kept waiting ([`hold`]).
    hold_since: Option<f64>,
    /// Where that command left the agent's caret, when the agent works on another copy of the
    /// document (a host page replaying its steps): the caret here is the person's own.
    agent_focus: Option<wordcraft_doc::Pos>,
    /// Where that agent's command landed (page, place on it), for the view to go to when it is
    /// off screen: the person watching is elsewhere in the document.
    go_to: Option<(usize, wordcraft_geom::Rect)>,
    /// Elements an agent is editing (formatting, moving): pointed at, not built again.
    touches: Vec<Touch>,
}

/// A pointer on an element a command changed without writing it: a cursor named after the
/// command flies to it and its frame shows for a moment.
#[derive(Clone, Debug)]
struct Touch {
    page: usize,
    rect: wordcraft_geom::Rect,
    label: String,
    start: f64,
    agent: Option<usize>,
}

/// How long a pointer stays on an edited element, s.
const TOUCH_S: f64 = 0.9;

fn state_id() -> egui::Id {
    egui::Id::unique("swarm_state")
}

fn now() -> f64 {
    crate::clock::now_ms() / 1000.0
}

/// The control channel ran a command: what changes in the document next is an agent's work.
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

/// As [`note_agent`], for an agent working on another copy of the document whose steps are
/// replayed here: `focus` is where its command left its caret, so an edit is pointed at there.
pub fn note_agent_at(ctx: &egui::Context, did: &str, focus: wordcraft_doc::Pos) {
    note_agent(ctx, did);
    ctx.data_mut(|d| d.get_temp_mut_or_default::<State>(state_id()).agent_focus = Some(focus));
}

/// The same element: the same words (or table, or object). Where it sits and how it is formatted
/// don't count: a paragraph that was only justified, moved to the next column or restyled is not
/// written again.
fn same(a: &(usize, Element), b: &(usize, Element)) -> bool {
    a.1.text == b.1.text && a.1.lines.is_empty() == b.1.lines.is_empty()
}

/// The elements of `now` with no match among `before`: what landed.
fn landed(before: &[(usize, Element)], now: &[(usize, Element)]) -> Vec<(usize, Element)> {
    let mut free = vec![true; before.len()];
    let mut out = Vec::new();
    for item in now {
        match before.iter().enumerate().position(|(i, b)| free.get(i).copied().unwrap_or(false) && same(b, item)) {
            Some(i) => {
                if let Some(f) = free.get_mut(i) {
                    *f = false;
                }
            }
            None => out.push(item.clone()),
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
        self.agents.push(Agent {
            pos: at + vec2(angle.cos(), angle.sin()) * reach,
            vel: egui::Vec2::ZERO,
            target: at,
            k: 70.0,
            typist,
            name: format!("agent-{:02}", self.serial),
            born: t,
            left: -1.0,
        });
        self.agents.len() - 1
    }

    fn dismiss(&mut self, i: Option<usize>, t: f64) {
        let Some(a) = i.and_then(|i| self.agents.get_mut(i)) else { return };
        if a.left >= 0.0 {
            return;
        }
        let angle = a.pos.x * 0.37 + a.pos.y * 0.11;
        a.left = t;
        a.target = a.pos + vec2(angle.cos(), angle.sin()) * 170.0;
        a.k = 18.0;
    }

    /// A cursor whose job is gone (finished, or its element was removed) leaves.
    fn dismiss_idle(&mut self, t: f64) {
        for i in 0..self.agents.len() {
            if !self.jobs.iter().any(|j| j.boxer == Some(i) || j.typist == Some(i)) && !self.touches.iter().any(|x| x.agent == Some(i)) {
                self.dismiss(Some(i), t);
            }
        }
    }

    /// Queue the elements that landed, each starting as the one before nears the end of its frame.
    fn enqueue(&mut self, items: Vec<(usize, Element)>, t: f64) {
        let mut start = self.jobs.iter().map(|j| j.start + j.drag * NEXT_AT).fold(t + 0.05, f64::max);
        for (page, el) in items.into_iter().take(MAX_JOBS) {
            let tall = el.rect.h;
            let drag = if tall > 200.0 {
                0.75
            } else if tall > 46.0 {
                0.5
            } else {
                0.4
            };
            let chars: usize = el.lines.iter().map(|l| l.len).sum();
            let type_at = drag * 0.85 + 0.22;
            let cap = if el.lines.len() > 1 { 1.6 } else { 0.85 };
            let type_for = if chars == 0 { 0.0 } else { (chars as f64 * 0.024).clamp(0.14, cap) };
            let scan = tall >= 44.0;
            let ends = (drag + if scan { SCAN_S } else { 0.0 }).max(type_at + type_for) + 0.12;
            self.jobs.push(Job { page, el, start, drag, scan, type_at, type_for, ends, boxer: None, typist: None });
            start += drag * NEXT_AT;
        }
    }
}

fn frame(painter: &egui::Painter, r: Rect, alpha: f32, label: &str, fill: f32, paper: Color32) {
    if r.width() < 1.0 || r.height() < 1.0 || alpha <= 0.0 {
        return;
    }
    if fill > 0.0 {
        painter.rect_filled(r, 0.0, INK.gamma_multiply(alpha * fill));
    }
    painter.rect_stroke(r, 0.0, Stroke::new(1.0, INK.gamma_multiply(alpha)), StrokeKind::Middle);
    for c in [r.left_top(), r.right_top(), r.left_bottom(), r.right_bottom()] {
        painter.circle(c, 2.5, paper.gamma_multiply(alpha), Stroke::new(1.0, INK.gamma_multiply(alpha)));
    }
    if !label.is_empty() {
        let text = format!("{label}  {:.0}×{:.0}", r.width(), r.height());
        let galley = painter.layout_no_wrap(text, medium(9.0), Color32::WHITE.gamma_multiply(alpha));
        let chip = Rect::from_min_size(pos2(r.min.x - 0.5, r.min.y - 15.5), galley.size() + vec2(8.0, 3.0));
        painter.rect_filled(chip, 0.0, INK.gamma_multiply(alpha));
        painter.galley(chip.min + vec2(4.0, 1.5), galley, Color32::WHITE);
    }
}

fn cursor(painter: &egui::Painter, a: &Agent, t: f64, paper: Color32) {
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
    let galley = painter.layout_no_wrap(a.name.clone(), medium(9.0), Color32::WHITE.gamma_multiply(alpha));
    let chip = Rect::from_min_size(label_at, galley.size() + vec2(10.0, 3.0));
    painter.rect_filled(chip, 6.5, ink);
    painter.galley(chip.min + vec2(5.0, 1.5), galley, Color32::WHITE);
}

/// Keep the snapshot in step with the document: when a control-channel command changed it,
/// what landed gets built, and an edit of what was there gets a pointer.
fn follow(st: &mut State, app: &WordApp, layout: &DocLayout, rects: &[Rect], clip: Rect, t: f64) {
    // What the visible pages hold now; when a control-channel command changed the document,
    // what landed gets built.
    let (doc, rev) = (app.session.document_id(), app.session.rev());
    if st.snapshot.doc != doc || st.snapshot.rev != rev {
        // The whole document, not only the pages on screen: text that reflows onto the visible
        // page from another one was written before and is not built again.
        let mut seen = Vec::new();
        for (i, page) in layout.pages.iter().enumerate().take(MAX_PAGES) {
            seen.extend(elements(&app.session, page).into_iter().map(|e| (i, e)));
        }
        let visible = |page: usize| rects.get(page).is_some_and(|pr| pr.intersects(clip));
        let by_agent = st.agent_at.is_some_and(|at| t - at < AGENT_S);
        if by_agent && st.snapshot.doc == doc {
            let mut new = landed(&st.snapshot.seen, &seen);
            // An agent on another copy is followed to where it writes; one driving this window
            // moves the view itself, so only what is on screen is built.
            let elsewhere = st.agent_focus.is_some();
            if !elsewhere {
                new.retain(|(page, _)| visible(*page));
            }
            // An element laid out again while it is being built is followed to its new place;
            // one that is gone drops its job.
            st.jobs.retain_mut(|j| match seen.iter().find(|s| same(s, &(j.page, j.el.clone()))) {
                Some((page, el)) => {
                    (j.page, j.el) = (*page, el.clone());
                    true
                }
                None => false,
            });
            // Nothing written: the command edited what is there. Point at the element the caret
            // is in, so the people watching see where.
            if new.is_empty()
                && let Some(c) = layout.caret_on(st.agent_focus.as_ref().unwrap_or(&app.session.sel.focus), app.session.page_hint)
                && let Some((_, el)) = seen.iter().find(|(pg, e)| {
                    *pg == c.page
                        && c.top + 0.5 >= e.rect.y
                        && c.top < e.rect.y + e.rect.h
                        && c.x + 1.0 >= e.rect.x
                        && c.x <= e.rect.x + e.rect.w + 1.0
                })
            {
                let label = st.agent_did.clone();
                st.touches.retain(|x| x.page != c.page || x.rect != el.rect);
                st.touches.push(Touch { page: c.page, rect: el.rect, label, start: t, agent: None });
                if elsewhere {
                    st.go_to = Some((c.page, el.rect));
                }
            }
            if elsewhere && let Some((page, el)) = new.first() {
                st.go_to = Some((*page, el.rect));
            }
            st.enqueue(new, t);
        } else {
            st.jobs.clear();
        }
        st.agent_focus = None;
        st.snapshot = Snapshot { doc, rev, seen };
    }
}

/// Follow the document and draw the crew over the visible pages (`rects`: each page's screen
/// rect; `paper`: the page colour, which hides text not yet typed).
///
/// Returns where on screen an agent working on another copy just wrote, when that is out of view:
/// the caller scrolls there.
pub fn paint(app: &WordApp, painter: &egui::Painter, layout: &DocLayout, rects: &[Rect], fallback_scale: f32, paper: Color32) -> Option<Rect> {
    let ctx = painter.ctx();
    let t = now();
    let mut st: State = ctx.data(|d| d.get_temp::<State>(state_id())).unwrap_or_default();
    let dt = ((t - st.last).clamp(0.0, 0.05)) as f32;
    st.last = t;

    follow(&mut st, app, layout, rects, painter.clip_rect(), t);

    let to_screen = |page: usize, r: wordcraft_geom::Rect| -> Option<Rect> {
        let pr = rects.get(page)?;
        let pg = layout.pages.get(page)?;
        let s = if pg.w > 0.0 { pr.width() / pg.w } else { fallback_scale };
        Some(Rect::from_min_size(pos2(pr.min.x + r.x * s, pr.min.y + r.y * s), vec2(r.w * s, r.h * s)))
    };
    let clip = painter.clip_rect();
    let go_to = st.go_to.take().and_then(|(page, r)| to_screen(page, r)).filter(|r| r.min.y < clip.min.y || r.min.y > clip.max.y - 60.0);

    // Hire, move and retire the cursors.
    for ji in 0..st.jobs.len() {
        let Some(job) = st.jobs.get(ji).cloned() else { continue };
        let Some(r) = to_screen(job.page, job.el.rect) else { continue };
        let jt = t - job.start;
        let mut boxer = job.boxer;
        let mut typist = job.typist;
        if boxer.is_none() && jt >= -HIRE_S && jt < job.drag {
            boxer = Some(st.spawn(r.min, false, t));
        }
        if let Some(a) = boxer.and_then(|i| st.agents.get_mut(i))
            && a.left < 0.0
            && jt >= 0.0
        {
            let e = smooth(jt / job.drag);
            a.target = r.min + r.size() * e;
            a.k = 120.0;
        }
        if jt >= job.drag {
            st.dismiss(boxer, t);
        }
        if job.type_for > 0.0 {
            if typist.is_none()
                && jt >= job.type_at - 0.3
                && jt < job.type_at + job.type_for
                && let Some(first) = job.el.lines.first()
                && let Some(lr) = to_screen(job.page, wordcraft_geom::Rect { x: first.left, y: first.top, w: 0.0, h: first.bottom - first.top })
            {
                typist = Some(st.spawn(lr.center(), true, t));
            }
            if let Some(at) = caret_at(&job, jt).and_then(|c| to_screen(job.page, c))
                && let Some(a) = typist.and_then(|i| st.agents.get_mut(i))
                && a.left < 0.0
            {
                a.target = pos2(at.min.x + 2.0, at.center().y);
                a.k = if jt < job.type_at { 90.0 } else { 400.0 };
            }
            if jt >= job.type_at + job.type_for {
                st.dismiss(typist, t);
            }
        }
        if let Some(j) = st.jobs.get_mut(ji) {
            j.boxer = boxer;
            j.typist = typist;
        }
    }
    st.dismiss_idle(t);
    for a in &mut st.agents {
        // Critically damped spring: arrives without overshooting.
        let c = 2.0 * a.k.sqrt();
        a.vel += ((a.target - a.pos) * a.k - a.vel * c) * dt;
        a.pos += a.vel * dt;
    }

    // Text not typed yet stays under paper; then the frames, scan lines and carets.
    for job in &st.jobs {
        let jt = t - job.start;
        let shown = typed_chars(job, jt);
        let mut before = 0usize;
        for l in &job.el.lines {
            let done = shown.saturating_sub(before).min(l.len);
            before += l.len;
            if done >= l.len && l.len > 0 {
                continue;
            }
            let part = if l.len == 0 { 0.0 } else { done as f32 / l.len as f32 };
            let x = l.left + (l.right - l.left) * part;
            let cover = wordcraft_geom::Rect { x: x - 0.5, y: l.top, w: l.right - x + 1.5, h: l.bottom - l.top };
            if let Some(c) = to_screen(job.page, cover) {
                painter.rect_filled(c, 0.0, paper);
            }
        }
    }
    for job in &st.jobs {
        let jt = t - job.start;
        if jt < 0.0 {
            continue;
        }
        let Some(r) = to_screen(job.page, job.el.rect) else { continue };
        let fade = if jt > job.ends { (1.0 - (jt - job.ends) / FADE_S).clamp(0.0, 1.0) as f32 } else { 1.0 };
        let e = smooth(jt / job.drag);
        frame(painter, Rect::from_min_size(r.min, r.size() * e).expand(2.0), fade, &job.el.label, 0.035, paper);
        if job.scan && jt > job.drag && jt < job.drag + SCAN_S {
            let p = ((jt - job.drag) / SCAN_S) as f32;
            let y = r.min.y + r.height() * p;
            let a = (p * std::f32::consts::PI).sin();
            painter.rect_filled(Rect::from_min_max(pos2(r.min.x, y - 3.0), pos2(r.max.x, y + 3.0)), 0.0, INK.gamma_multiply(a * 0.16));
            painter.rect_filled(Rect::from_min_max(pos2(r.min.x, y - 0.5), pos2(r.max.x, y + 0.5)), 0.0, INK.gamma_multiply(a));
        }
        if jt >= job.type_at
            && jt < job.type_at + job.type_for
            && let Some(c) = caret_at(job, jt).and_then(|c| to_screen(job.page, c))
        {
            painter.rect_filled(Rect::from_min_size(pos2(c.min.x.round() + 1.0, c.min.y), vec2(1.0, c.height())), 0.0, INK);
        }
    }
    for ti in 0..st.touches.len() {
        let Some(touch) = st.touches.get(ti).cloned() else { continue };
        let Some(r) = to_screen(touch.page, touch.rect) else { continue };
        let age = t - touch.start;
        let alpha = (1.0 - (age / TOUCH_S).powi(3)).clamp(0.0, 1.0) as f32;
        frame(painter, r.expand(2.0), alpha, &touch.label, 0.05, paper);
        let agent = match touch.agent {
            Some(i) => Some(i),
            None => Some(st.spawn(r.min, false, t)),
        };
        if let Some(a) = agent.and_then(|i| st.agents.get_mut(i))
            && a.left < 0.0
        {
            a.target = r.min;
            a.k = 160.0;
        }
        if let Some(x) = st.touches.get_mut(ti) {
            x.agent = agent;
        }
    }
    st.touches.retain(|x| t - x.start < TOUCH_S);
    for a in &st.agents {
        cursor(painter, a, t, paper);
    }

    // Finished jobs and departed cursors go; cursor indices in the jobs are kept valid by
    // clearing the cursors only once no job is left.
    st.jobs.retain(|j| t - j.start < j.ends + FADE_S);
    if st.jobs.is_empty() && st.touches.is_empty() && st.agents.iter().all(|a| a.left >= 0.0 && t - a.left > LEAVE_S) {
        st.agents.clear();
    }
    let active = !st.jobs.is_empty() || !st.agents.is_empty() || !st.touches.is_empty();
    ctx.data_mut(|d| d.insert_temp(state_id(), st));
    if active {
        ctx.request_repaint_after(Duration::from_millis(16));
    }
    go_to
}

/// How many of the element's characters are typed at job time `jt`.
fn typed_chars(job: &Job, jt: f64) -> usize {
    let total: usize = job.el.lines.iter().map(|l| l.len).sum();
    if job.type_for <= 0.0 || jt >= job.type_at + job.type_for {
        return total;
    }
    let p = ((jt - job.type_at) / job.type_for).clamp(0.0, 1.0);
    (p * total as f64).floor() as usize
}

/// Where the caret stands at job time `jt`: a zero-width rect on the line being typed.
fn caret_at(job: &Job, jt: f64) -> Option<wordcraft_geom::Rect> {
    let mut left = typed_chars(job, jt);
    let last = job.el.lines.last()?;
    for l in &job.el.lines {
        if left <= l.len {
            let part = if l.len == 0 { 0.0 } else { left as f32 / l.len as f32 };
            return Some(wordcraft_geom::Rect { x: l.left + (l.right - l.left) * part, y: l.top, w: 0.0, h: l.bottom - l.top });
        }
        left -= l.len;
    }
    Some(wordcraft_geom::Rect { x: last.right, y: last.top, w: 0.0, h: last.bottom - last.top })
}
