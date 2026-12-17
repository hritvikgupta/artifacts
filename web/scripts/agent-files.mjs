/**
 * The site in plain text for AI assistants and agents, which mostly read pages without running their
 * script: /llms.txt (what Artifacts is, its key facts and links to every page, as llmstxt.org lays it
 * out, with the docs' Markdown pages), /llms-full.txt (the same with the pricing, the landing page's
 * questions, the docs and every article in full, in one file) and /pricing.md (the plans). Written
 * from the same data the pages use (the plans, the kinds, the examples, the docs and articles'
 * Markdown and the landing page's FAQ as the build rendered it), so they say what the pages say.
 * Runs after docs.mjs and prerender.mjs.
 */
import fs from 'node:fs'
import path from 'node:path'
import { parse as parseYaml } from 'yaml'
import { TYPE_LABEL } from '../src/lib/kinds.ts'
import { TEAMS } from '../src/pages/examples-data.ts'
import { PLANS } from '../src/pages/pricing-data.ts'
import { CATEGORIES } from '../src/lib/roles/list.ts'
import { WORK } from '../src/lib/roles/work/index.ts'
import { INDUSTRIES } from '../src/lib/roles/industries.ts'
import { ENTITY_LINE } from '../src/lib/site.ts'
import { articleSources } from './articles.mjs'
import { fillFacts, siteFacts } from './facts.mjs'

const SITE = 'https://tryartifacts.com'
const WEB = path.resolve(import.meta.dirname, '..')
const DIST = path.join(WEB, 'dist')

const kinds = Object.values(TYPE_LABEL)
// The docs as the docs build listed them (scripts/docs.mjs runs first), each with its Markdown.
const docs = JSON.parse(fs.readFileSync(path.join(DIST, 'docs/pages.json'), 'utf8')).map((d) => {
  const md = d.url === '/docs' ? '/docs/index.md' : `${d.url}.md`
  return { ...d, md, body: fs.readFileSync(path.join(DIST, md.slice(1)), 'utf8') }
})
const guides = docs.filter((d) => d.tab === 'Documentation')
const artifactGuides = docs.filter((d) => d.tab === 'Artifacts')
const reference = docs.filter((d) => d.tab === 'MCP reference')
const examples = TEAMS.flatMap((t) => t.examples.map((e) => ({ ...e, team: t.name })))

// {{kinds}} and {{tools}} filled in, as the blog's pages show them (facts.mjs).
const facts = siteFacts()
const fill = (s, where) => fillFacts(String(s), facts, where)
const articles = articleSources()
  .map(({ file, slug, meta, body }) => ({ ...meta, title: fill(meta.title, file), description: fill(meta.description, file), slug, updated: String(meta.updated), body: fill(body, file) }))
  .sort((a, b) => b.updated.localeCompare(a.updated) || a.title.localeCompare(b.title))

// The site's own article-like pages (web/content/pages: what Artifacts is, the MCP pages), as blog.mjs makes them.
const PAGES = path.join(WEB, 'content/pages')
const sitePages = fs.readdirSync(PAGES).filter((f) => f.endsWith('.md')).map((f) => {
  const [, front, body] = fs.readFileSync(path.join(PAGES, f), 'utf8').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  const meta = parseYaml(front)
  return { title: fill(meta.title, f), description: fill(meta.description, f), path: meta.path, body: fill(body.trim(), f) }
})

// The landing page's questions and answers, as the build rendered them into its structured data.
// When browser prerendering is skipped (Vercel's build image lacks Chromium's NSS libraries), read
// the same FAQ from its source module instead.
const landingPath = path.join(DIST, 'landing.html')
const faq = fs.existsSync(landingPath)
  ? [...fs.readFileSync(landingPath, 'utf8').matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .flatMap((m) => JSON.parse(m[1])['@graph'] ?? [])
      .find((node) => node['@type'] === 'FAQPage')?.mainEntity.map((q) => ({ q: q.name, a: q.acceptedAnswer.text }))
  : (await import('../src/pages/landing-faq.ts')).LANDING_QUESTIONS.map(([q, a]) => ({ q, a }))
if (!faq?.length) throw new Error('landing.html has no FAQ to copy')

const SUMMARY = `${ENTITY_LINE} Claude Code, Codex and any other agent that speaks MCP publish real spreadsheets, documents, slides, dashboards, reports, code and ${kinds.length - 6} more kinds of artifacts to one link, and the team edits, comments and chats in them live with the agent. It is a separate product from Claude's artifacts feature, and not made by Anthropic.`

const FACTS = [
  `Agents connect over MCP (Model Context Protocol) at ${SITE}/mcp with an agent key made in Artifacts settings; Claude Code, Codex and any MCP client work. The server gives an agent ${facts.tools} tools. How to connect: ${SITE}/docs/quickstart`,
  `Each artifact is a real, separate item with its own link, in a space. There are ${kinds.length} kinds: ${kinds.join(', ')}.`,
  'Share a whole space or one item by link, and choose per person who can view, comment or edit.',
  'People comment on an exact cell, tile, line or slide, and @mention the agent in the space chat; it reads the thread and makes the change.',
  'Publish an item as a public web page; the Starter and Team plans add your own logo, colours and fonts.',
  'Download as .xlsx, CSV, Word, PowerPoint, PDF or HTML.',
  `Pricing: ${PLANS.map((p) => `${p.name}, ${p.price ? `$${p.price} a month` : 'free'}, ${p.members.toLowerCase()}${p.live ? '' : ' (coming soon)'}`).join('; ')}.`,
]

const pricingMd = [
  '# Artifacts pricing',
  '',
  `Every plan has all ${kinds.length} artifact types. Prices in US dollars. Details: ${SITE}/pricing`,
  '',
  ...PLANS.flatMap((p) => [
    `## ${p.name}`,
    '',
    `- Price: ${p.price ? `$${p.price} a month` : '$0 (free)'}`,
    `- Availability: ${p.live ? 'open now' : 'coming soon'}`,
    `- Members: ${p.members}`,
    `- Artifacts: ${p.artifacts}`,
    `- ${p.intro}:`,
    ...p.features.map((f) => `  - ${f}`),
    '',
  ]),
].join('\n')

const link = (title, url, note) => `- [${title}](${url})${note ? `: ${note}` : ''}`

const llms = [
  '# Artifacts',
  '',
  `> ${SUMMARY}`,
  '',
  ...FACTS.map((f) => `- ${f}`),
  '',
  '## Product',
  '',
  link('Home', `${SITE}/`, 'what Artifacts is, how agents and teams use it, and common questions'),
  ...sitePages.map((p) => link(p.title, `${SITE}${p.path}`, p.description)),
  link('Pricing', `${SITE}/pricing`, `the plans (also as Markdown: ${SITE}/pricing.md)`),
  link('Examples', `${SITE}/examples`, `${examples.length} real pages agents made and published for a made-up company, Northwind`),
  link('Roles', `${SITE}/roles`, `${CATEGORIES.reduce((n, c) => n + c.roles.length, 0)} roles: what to ask an agent for in each one, what it makes in Artifacts, and the role's tasks (from O*NET) each is for`),
  link('Docs', `${SITE}/docs`, 'how to connect an agent and work in Artifacts, and every MCP tool'),
  link('Blog', `${SITE}/blog`, 'comparisons and guides for teams working with AI agents'),
  '',
  '## Docs',
  '',
  ...guides.map((d) => link(d.title, `${SITE}${d.md}`, d.description)),
  '',
  '## Artifact types and their guides',
  '',
  ...artifactGuides.map((d) => link(d.title, `${SITE}${d.md}`, d.description)),
  '',
  '## MCP reference',
  '',
  ...reference.map((d) => link(d.title, `${SITE}${d.md}`, d.description)),
  '',
  '## Examples',
  '',
  ...examples.map((e) => link(`${e.title} (${TYPE_LABEL[e.type]})`, `${SITE}/p/${e.slug}`, e.line)),
  '',
  '## Industries',
  '',
  ...INDUSTRIES.map((i) => link(i.heading, `${SITE}/industries/${i.slug}`, i.description)),
  '',
  '## Roles',
  '',
  ...CATEGORIES.flatMap((c) => c.roles.map((r) => link(`${r.name} (${c.name})`, `${SITE}/roles/${r.slug}`, WORK[r.slug].lede))),
  '',
  '## Articles',
  '',
  ...articles.map((a) => link(a.title, `${SITE}/blog/${a.slug}`, a.description)),
  '',
  '## Optional',
  '',
  link('Everything in one file', `${SITE}/llms-full.txt`, 'this summary with the pricing, the questions, the docs and every article in full'),
  '',
].join('\n')

const full = [
  llms.split('\n## Optional')[0].trimEnd(),
  '',
  pricingMd.replace(/^# /, '## ').replace(/^## /gm, (m, i) => (i === 0 ? m : '### ')),
  '',
  '## Questions',
  '',
  ...faq.flatMap((f) => [`### ${f.q}`, '', f.a, '']),
  // The site's own pages in full, headings one level down.
  ...sitePages.flatMap((p) => [`## ${p.title}`, '', `${SITE}${p.path}`, '', p.description, '', p.body.replace(/^(#{1,5}) /gm, '#$1 ').replace(/\]\(\//g, `](${SITE}/`), '']),
  // The docs (not the artifact guides or the MCP reference, which llms.txt links page by page), headings one level down.
  ...guides.flatMap((d) => [
    `## Docs: ${d.title}`,
    '',
    `${SITE}${d.url}`,
    '',
    d.body.replace(/^# .*\n+/, '').replace(/^(#{1,5}) /gm, '#$1 ').replace(/\]\(\//g, `](${SITE}/`).trim(),
    '',
  ]),
  ...articles.flatMap((a) => [
    `## ${a.title}`,
    '',
    `${SITE}/blog/${a.slug} · ${a.category} · updated ${a.updated}`,
    '',
    a.description,
    '',
    // The article's own headings one level down, so each stays under its title.
    a.body.replace(/^(#{1,5}) /gm, '#$1 ').replace(/\]\(\//g, `](${SITE}/`),
    '',
    ...(a.sources?.length ? ['Sources:', ...a.sources.map((s) => `- ${s.title}: ${s.url}`), ''] : []),
  ]),
].join('\n')

fs.writeFileSync(path.join(DIST, 'llms.txt'), llms)
fs.writeFileSync(path.join(DIST, 'llms-full.txt'), full)
fs.writeFileSync(path.join(DIST, 'pricing.md'), pricingMd)
console.log(`agent files: llms.txt (${Math.round(llms.length / 1024)} KB), llms-full.txt (${Math.round(full.length / 1024)} KB, ${guides.length} docs pages, ${articles.length} articles), pricing.md`)
