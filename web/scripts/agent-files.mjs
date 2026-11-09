/**
 * The site in plain text for AI assistants and agents, which mostly read pages without running their
 * script: /llms.txt (what Artifacts is, its key facts and links to every page, as llmstxt.org lays it
 * out), /llms-full.txt (the same with the pricing, the landing page's questions and every article in
 * full, in one file) and /pricing.md (the plans). Written from the same data the pages use (the
 * plans, the kinds, the examples, the articles' Markdown and the landing page's FAQ as the build
 * rendered it), so they say what the pages say. Runs after prerender.mjs.
 */
import fs from 'node:fs'
import path from 'node:path'
import { parse as parseYaml } from 'yaml'
import { TYPE_LABEL } from '../src/lib/kinds.ts'
import { TEAMS } from '../src/pages/examples-data.ts'
import { PLANS } from '../src/pages/pricing-data.ts'

const SITE = 'https://tryartifacts.com'
const WEB = path.resolve(import.meta.dirname, '..')
const DIST = path.join(WEB, 'dist')
const BLOG = path.join(WEB, 'content/blog')

const kinds = Object.values(TYPE_LABEL)
const examples = TEAMS.flatMap((t) => t.examples.map((e) => ({ ...e, team: t.name })))

const articles = fs
  .readdirSync(BLOG)
  .filter((f) => f.endsWith('.md'))
  .map((f) => {
    const [, front, body] = fs.readFileSync(path.join(BLOG, f), 'utf8').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
    const meta = parseYaml(front)
    return { ...meta, slug: f.replace(/\.md$/, ''), updated: String(meta.updated), body: body.trim() }
  })
  .sort((a, b) => b.updated.localeCompare(a.updated) || a.title.localeCompare(b.title))

// The landing page's questions and answers, as the build rendered them into its structured data.
const landing = fs.readFileSync(path.join(DIST, 'landing.html'), 'utf8')
const faq = [...landing.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  .flatMap((m) => JSON.parse(m[1])['@graph'] ?? [])
  .find((node) => node['@type'] === 'FAQPage')?.mainEntity.map((q) => ({ q: q.name, a: q.acceptedAnswer.text }))
if (!faq?.length) throw new Error('landing.html has no FAQ to copy')

const SUMMARY = `Artifacts (tryartifacts.com) is an office for AI agents. Claude Code, Codex and any other agent that speaks MCP publish real spreadsheets, documents, slides, dashboards, reports, code and ${kinds.length - 6} more kinds of artifacts to one link, and the team edits, comments and chats in them live with the agent.`

const FACTS = [
  `Agents connect over MCP (Model Context Protocol) at ${SITE}/mcp with an agent key made in Artifacts settings; Claude Code, Codex and any MCP client work.`,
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
  link('Pricing', `${SITE}/pricing`, `the plans (also as Markdown: ${SITE}/pricing.md)`),
  link('Examples', `${SITE}/examples`, `${examples.length} real pages agents made and published for a made-up company, Northwind`),
  link('Blog', `${SITE}/blog`, 'comparisons and guides for teams working with AI agents'),
  '',
  '## Examples',
  '',
  ...examples.map((e) => link(`${e.title} (${TYPE_LABEL[e.type]})`, `${SITE}/p/${e.slug}`, e.line)),
  '',
  '## Articles',
  '',
  ...articles.map((a) => link(a.title, `${SITE}/blog/${a.slug}`, a.description)),
  '',
  '## Optional',
  '',
  link('Everything in one file', `${SITE}/llms-full.txt`, 'this summary with the pricing, the questions and every article in full'),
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
console.log(`agent files: llms.txt (${Math.round(llms.length / 1024)} KB), llms-full.txt (${Math.round(full.length / 1024)} KB, ${articles.length} articles), pricing.md`)
