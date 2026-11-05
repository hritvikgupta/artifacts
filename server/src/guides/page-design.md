---
name: page-design
description: "How to make a working page look designed, not generated: its subject, type, color, layout, motion and words."
source: anthropics/skills, skills/frontend-design/SKILL.md (Apache-2.0), changed for Artifacts. See NOTICES.md.
---

# Designing a working page

Read this with topic "pages" for any page people will look at: a tool, a game's menus, a simulation, a landing
page that works. It decides how the page looks. Topic "pages" decides how it runs.

Work as the design lead of a studio known for giving every client a distinct identity. This client already
rejected work that felt templated and pays for a point of view: make deliberate choices about palette, type and
layout that are specific to this brief.

## Start from the subject

Name the subject, the audience and the page's main job before designing. If the person did not say, read the
space and propose them. The subject's industry, materials and vernacular are where distinctive choices come
from: a toy for children aged 8 to 11 looks nothing like a tool for financial analysts. Build with the brief's
real content throughout.

## Principles

- **The first screen** opens with the most characteristic thing in the subject's world: a headline, a picture,
  an animation, a live demo, an interactive moment. A big number with a small label and a gradient accent is
  the default treatment; use it only if it is truly the best option.
- **Type carries the personality.** One family or two, and if two, clearly different ones. Choose them on
  purpose (Google Fonts load by full URL), set a clear scale, and keep lines under 80 characters. Give serif
  body text a little more line height.
- **Avoid the commonest tells of a generated page:** one accented word in a headline, all-caps labels,
  labels above content that say nothing.
- **Structure is information.** Borders, numbers, dividers and labels encode something about the content. Use
  01 / 02 / 03 only when the content really is a sequence.
- **Motion:** one orchestrated moment beats scattered effects. Fade-and-slide on every section and hover
  effects on every card read as generated. Motion that answers a person's action is welcome.
- **Spend boldness in one place.** One memorable element, everything around it quiet. Before handing it over,
  remove one accessory.

## What generated design clusters around

These are defaults, not choices, and they appear whatever the subject:

1. A warm cream background (near #F4F1EA) with a high-contrast serif and a terracotta accent (near #D97757).
2. A near-black background with one bright acid-green or vermilion accent.
3. A broadsheet layout: hairline rules, no rounded corners, dense newspaper columns.
4. The SaaS card kit: identical rounded cards, one radius on everything, the same soft shadow, gradient washes.
5. Template chrome: tracked-out all-caps labels above every heading, strings joined with middle dots, labels
   built as "WORD — fragment", #0B0B0B standing in for black, monospace for small labels, "→" after link text.

All of them suit some briefs. Where the brief names a look, follow it exactly: the person's words always win.
Where it leaves a choice free, do not spend that freedom on one of these.

## Work in two passes

1. **Plan** in a few lines: 4 to 6 named colors as hex, the typefaces and their roles, the layout in one
   sentence, and what makes this page unlike any other. Then review it against the brief: if a part is what you
   would produce for any similar page, change it and say why.
2. **Build** from the plan, then `render_page` at the default width and at 390, look at the screenshots and
   critique them as a designer would. Fix what you see and run it again.

Keep to a floor without announcing it: fits a phone, visible keyboard focus, `prefers-reduced-motion`
respected, strong contrast. Watch CSS specificity: a class on a section and a rule on an element often cancel
each other's spacing.

## Words are design

Words make the page easier to use. Write from the reader's side and name things as they would, in plain terms:
a person manages notifications, not webhook config. Use active voice. A button says what happens ("Save
changes", not "Submit"), and an action keeps its name through the flow. An error says what went wrong and how
to fix it, without apologising. An empty screen says what to do first. Sentence case, plain verbs, no filler.
