/**
 * The templates, design systems, craft rules and rule texts a prototype and a website are made from:
 * find the one that fits, read its files, and check a page against the anti-slop rules. Their
 * guides (guide topics "prototype", "website", and one per template) say how to use them.
 */
import { z } from 'zod'
import { readFiles } from '../../code/files.ts'
import { entryFile, type Entry, fileSize, findEntry, isTextFile, ours, searchLibrary, SECTIONS, sectionCounts } from '../../code/library.ts'
import { lintArtifact, renderFindingsForAgent } from '../../code/lint.ts'
import { composedPage } from '../../code/page.ts'
import { requireItem } from '../../spaces.ts'
import { itemRef, run, type ToolContext } from '../util.ts'


const brief = (e: Entry) => ({
  id: e.id,
  title: e.title,
  ...(e.scenario ? { for: e.scenario } : {}),
  about: e.description.length > 240 ? `${e.description.slice(0, 237)}…` : e.description,
  files: e.files.length,
})

export function registerTemplateTools({ server, actor }: ToolContext) {
  const counts = sectionCounts()

  server.registerTool(
    'find_templates',
    {
      description:
        `What a prototype and a website are designed from, Artifacts\' design library (a report does not use it: guide topic "reports"): ${counts.prototype} prototype templates (web and mobile apps, dashboards, onboarding, wireframes), ${counts.website} website templates (landing, pricing, waitlist, docs, blog, email), ` +
        `${counts.skills} skills (frontend design, taste, redesign, review, copywriting, charts, 3D, motion), ${counts.examples} finished examples, ${counts['design-systems']} design systems (DESIGN.md, tokens, components), ${counts.craft} craft rules, ${counts.atoms} step guides and the rule texts (charter, visual directions, the prototype and website profile). ` +
        'Give kind, and one or two plain words in query ("pricing", "finance", "mobile") to narrow it; the best matches come first. Design systems are listed by category in guide topic "design-systems". A template\'s own guide: guide with its id as the topic; read_library reads its files.',
      inputSchema: {
        kind: z.enum(SECTIONS).optional().describe('prototype, website (templates), skills, examples, design-systems, craft, atoms (step guides), rules.'),
        query: z.string().optional(),
        limit: z.number().int().min(1).max(200).optional().describe('Default 40.'),
      },
      annotations: { readOnlyHint: true },
    },
    run((a: { kind?: (typeof SECTIONS)[number]; query?: string; limit?: number }) => {
      if (!a.query && !a.kind) return { holds: counts, next: 'find_templates with kind "prototype", "website", "skills", "examples" or "design-systems".' }
      const { total, entries } = searchLibrary({ section: a.kind, query: a.query, limit: a.limit })
      if (!total) {
        const all = searchLibrary({ section: a.kind, limit: 200 }).entries
        return {
          total: 0,
          nothing_matches: `No entry has any of those words. ${a.kind === 'design-systems' ? 'Design systems are named after products, not moods or industries: pick from guide topic "design-systems", which lists them by category.' : 'Pick from the names below, or try one plain word.'}`,
          ...(a.kind === 'design-systems' ? {} : { names: all.map((e) => e.id) }),
        }
      }
      return { total, shown: entries.length, entries: entries.map(brief), next: 'A template: guide with its id as the topic. Anything else: read_library with its id.' }
    }),
  )

  server.registerTool(
    'read_library',
    {
      description:
        'Read one entry by id (from find_templates: prototype/web-prototype, website/saas-landing, design-systems/linear-app, craft/typography, rules/charter, rules/profile-prototype): its main file (SKILL.md, DESIGN.md, the rule text), the list of its files, and any of its files you name in paths ("references/layouts.md", "example.html", "tokens.css"). ' +
        'A template\'s workflow and checklist come from guide with its id; this reads its seed, layouts, example and other files.',
      inputSchema: {
        id: z.string().optional(),
        ids: z.array(z.string()).max(8).optional().describe('Several entries at once, each one\'s main file: the rules a template\'s guide names (rules/design-rules, craft/typography…).'),
        paths: z.array(z.string()).max(20).optional().describe('Files of the entry to read too.'),
        main: z.boolean().optional().describe('Default true: include the main file. false to read only paths.'),
      },
      annotations: { readOnlyHint: true },
    },
    run((a: { id?: string; ids?: string[]; paths?: string[]; main?: boolean }) => {
      if (a.ids?.length) {
        return {
          read: a.ids.map((id) => {
            const e = findEntry(id)
            return { id: e.id, title: e.title, content: ours(entryFile(e, e.main)) }
          }),
        }
      }
      if (!a.id) throw new Error('Give id (one entry) or ids (several).')
      const e = findEntry(a.id)
      const take = (rel: string) => ({ path: rel, content: ours(entryFile(e, rel)) })
      const out: Record<string, unknown> = { ...brief(e), triggers: e.triggers.length ? e.triggers : undefined }
      if (a.main !== false) {
        out.main = take(e.main)
      }
      if (a.paths?.length) out.read = a.paths.map(take)
      out.files = e.files.map((f) => (isTextFile(f) ? f : `${f} (${Math.round(fileSize(e, f) / 1024)} KB, not text)`))
      return out
    }),
  )

  server.registerTool(
    'lint_page',
    {
      description:
        'Check a working page (a prototype or a website) against Artifacts\' anti-slop rules: purple or blue-to-cyan gradients, the default indigo, emoji as icons, sans-serif display type, invented metrics, filler copy, raw hex outside the tokens, an accent used too often, the left-border callout card, hotlinked images, all caps without tracking, sections without an anchor. ' +
        'P0 findings must be fixed; P1 and P2 are advice. Give item_id (a page) or html.',
      inputSchema: { item_id: z.string().optional(), html: z.string().optional() },
      annotations: { readOnlyHint: true },
    },
    run(async (a: { item_id?: string; html?: string }) => {
      let html = a.html
      let ref: Record<string, unknown> = {}
      if (a.item_id) {
        const { item } = requireItem(a.item_id, actor)
        if (item.type === 'page') html = composedPage(await readFiles(item.id), item.space_id)
        else throw new Error(`${item.id} is a ${item.type}; lint_page checks a working page; a report is checked by render_report.`)
        ref = itemRef(item)
      }
      if (!html) throw new Error('Give item_id (a page) or html.')
      const findings = lintArtifact(html)
      const p0 = findings.filter((f) => f.severity === 'P0').length
      return { ...ref, findings, summary: findings.length ? `${p0} must fix (P0), ${findings.length - p0} advice.` : 'No findings.', ...(findings.length ? { for_you: renderFindingsForAgent(findings) } : {}) }
    }),
  )
}
