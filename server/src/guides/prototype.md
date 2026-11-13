---
name: prototype
description: "How to make a product or app prototype that works end to end: from a template, on a design system, with every state and the flow real."
source: OpenDesign (Apache-2.0) — its prototype task profile, prototype templates and charter, changed for Artifacts. See server/src/code/OPENDESIGN-NOTICE.md.
---

# Prototypes

A prototype is a working page (HTML, CSS and JavaScript that run) for a product people try: an app screen or flow,
a web app, an onboarding, a checkout, a dashboard, a mobile app. It opens, runs and stays editable: its core flow
works from the first screen, and every button, link, field and tab does what its label says. For a page that sells
or explains (a landing page, a site, pricing, docs) read topic "website"; for a page of the space's numbers, topic
"reports"; for a visual on the design canvas, topic "design".

The tools: `create_page`, `read_page`, `edit_page`, `render_page`, `lint_page`, `find_templates`, `read_library`,
`code_history` and `code_diff` for its versions, `comment`, `publish_item`.

## How it is made: these steps, in this order, every time

A prototype is never designed from your own head. It is designed from three things you read first: a template, the
design rules, and one design system. This holds for every prototype: a long one or a short one, a new item or an
empty one someone already made, a request that sounds simple. Skipping a step because the request is small is the
mistake this guide exists to stop. Write no HTML before step 5.

1. **Pick a template** from the list at the end of this guide: the closest one. Read its guide: `guide` with its
   id (`prototype/mobile-app`). It gives the workflow, the checklist, and the exact calls for steps 2 to 4.
2. **Read its rules**: the one `read_library` call its guide gives (the design rules and the template's craft
   rules). The page is held to every one of them.
3. **Pick one design system and read it whole.** `guide` topic "design-systems" lists them by category;
   `read_library` the one you pick with `paths: ["tokens.css"]` (its DESIGN.md comes with it). Pick for this
   product and its audience, and say why in a sentence. The space's brand (`get_space`) is for work that speaks
   as that organisation (its own product, its own site): there the brand replaces the accent color and the font
   families in the tokens, and nothing else. Work on any other subject keeps the design system's own color and
   typefaces.
4. **Read the template's finished example**, and its seed and layouts when it has them: the `read_library` call
   its guide gives. The page takes its structure, its sections and its components from these files. The words,
   the numbers and the pictures are yours; the design is theirs.
5. **Build it one part at a time.** The first call (`create_page`, or `edit_page` when the item exists) writes the
   page's head, the design system's whole `:root` block pasted as it is, the styles, and the first screen,
   finished. Each next `edit_page` adds one screen. People watch each part appear as it
   is written. Never a placeholder or an empty shell.
6. **Check once**, when it is whole: `render_page` reports JavaScript errors, the layout at desktop and phone
   widths, the anti-slop findings and whether the page wears its design system. Fix every must-fix.

When you start writing, tell the person in one sentence which template and which design system you picked.

Nothing invented: no made-up numbers, names of real companies, quotes, reviews or logos. What the person did not
give you and you did not read is left out or shown as a visible placeholder to fill.

## Where it runs

In a sandbox of its own: no cookies or `localStorage`, and nothing from Artifacts. Libraries load from a CDN by
full, pinned URL. Pictures come from `find_images` and `add_asset`, never a remote hotlink. `index.html` is the
entry; further screens are states of it or files beside it that it links.

## What makes it a prototype, not a picture

- **The flow works.** Navigation swaps screens (hash routes or state), forms validate and submit, lists add,
  remove and filter, toggles toggle. Nothing is decoration.
- **Every state the flow reaches exists:** default, hover, focus, selected, loading (over 300 ms: a skeleton),
  empty (says why and what to do), success, error (next to the field, with the cause and the fix), disabled.
- **Real content.** The person's words and data, or plausible content of the business, consistent across screens
  (the same names, dates and totals). No lorem ipsum, no "Feature one". Real products, books, places and brands use
  their real pictures; never a drawn stand-in.
- **Forms:** a visible label on every field (never the placeholder alone), required fields marked, validation on
  blur, a loading state while submitting, a confirmation step before anything destructive.
- **Navigation:** bottom navigation five items at most, icons with labels; never bottom bar, sidebar and top tabs
  at one level; back restores where the person was; modals and drawers close explicitly.

## Fit the device

- **Phone:** the prototype sits in a phone shell: `read_library` "rules/profile-prototype" with paths
  `prototype-frames/device-frames/iphone.html` (iOS), `android.html` (Android) or `neutral.html` (no platform
  named). Its markup is the page skeleton, the app goes in its content slot, the handset stays fixed and the app
  scrolls inside it, and content keeps clear of the status bar and home indicator. One handset for the whole
  prototype. Tap targets 44×44 at least, 8 px apart.
- **Web app:** works from 375 to 1440 wide; content reflows (no horizontal scroll, never disabled zoom); pointer
  cursor and hover on what is clickable; fixed bars reserve the space they cover.
- **Text that varies in length** (names, addresses, descriptions) truncates in lists and wraps in full on detail
  screens; prices, times, quantities, statuses and the main action label are never cut.
  `prototype-frames/layout.css` has the shapes for it.

## The look

- One accent color, on at most two things per screen. Derive tones with `oklch()` or `color-mix()`; no raw hex
  outside the `:root` tokens.
- Display and body type are different families; Inter, Roboto and Arial are fine for body text, not as display.
- One main button per action; secondary actions are ghost buttons or links.
- Hover and focus never lower contrast; body text 4.5:1 at least, checked in dark mode on its own.
- No purple or blue-to-cyan gradient washes, no emoji as icons, no rounded card with a colored left border, no icon
  beside every heading, no invented metrics.
- Hierarchy from size, weight, space and position, not from borders and cards. Spacing on a 4 or 8 px grid.
- Motion explains a change (150–300 ms, ease-out in, faster out) and respects `prefers-reduced-motion`.
- No designer controls in the product: no viewport switchers, demo panels or "built with" notes.

## Read when a decision needs it

`read_library` with: "rules/profile-prototype" (the full standard: interaction states, variable-length text, the
phone shells), "rules/charter" (the whole design charter), and the craft rules "craft/state-coverage",
"craft/laws-of-ux", "craft/accessibility-baseline", "craft/form-validation", "craft/animation-discipline",
"craft/anti-ai-slop". More skills: `find_templates` kind "skills"; finished examples: kind "examples".
