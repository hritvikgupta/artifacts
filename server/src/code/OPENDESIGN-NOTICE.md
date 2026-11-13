# OpenDesign material in pages and reports

Copied from OpenDesign (github.com/nexu-io/open-design, commit 1b47e60), Apache-2.0 (see OPENDESIGN-LICENSE).
The templates, skills, design systems and craft rules are unchanged. The rule texts in `code/rules` are
Artifacts editions: the passages that named OpenDesign's own commands and chat markup now name Artifacts' tools. Only what makes three things is here: prototypes, websites and reports.

- `code/templates/prototype`, `code/templates/website`, `reports/templates`: OpenDesign's templates and skills
  for each (from its `design-templates/` and `skills/`), each with its SKILL.md, seed page, layouts and checklist.
- `code/skills/`: its prototype and design skills. `code/examples/`: its finished example pages.
- `code/atoms/`: its step guides. `code/rules/profile-prototype.md` and `code/rules/prototype-frames/`: its
  prototype task profile, phone shells and layout primitives.
- `code/design-systems/`: its design systems, whole (DESIGN.md, tokens.css, USAGE.md, components, previews).
- `code/craft/`: its craft rules (typography, color, accessibility, anti-AI-slop, state coverage…).
- `code/rules/`: its charter, visual directions, platform contracts and device frames, printed from the texts
  its daemon composes into its agent's prompt (`apps/daemon/src/prompts`).
- `code/lint.ts`: its anti-slop linter (`apps/daemon/src/lint-artifact.ts`). `code/publication-guard.ts`: its
  placeholder guard; `code/guards.ts` applies it and its stub-guard rule.
- The guides `guides/prototype.md`, `guides/website.md` and `guides/reports.md` draw on its charter and profile.

Some templates carry their own licence file (MIT); it is kept beside them.
