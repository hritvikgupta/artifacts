/**
 * The docs at /docs, laid out as Mintlify lays out documentation: tabs in the header, the pages in
 * groups down the left, the page in the middle with "On this page" on the right, search on ⌘K, a
 * Copy page button, and steps, cards, callouts and tabbed code blocks in the text. Plain HTML, so
 * search engines and AI assistants read every page without running the app; each page is also at
 * its address plus .md, as Markdown.
 *
 * The pages are the Markdown files in web/content/docs, in the order web/content/docs/nav.yaml
 * gives. The MCP reference tab adds a page for each group of tools, written from the server's own
 * list (server/scripts/mcp-tools.ts), so it names every tool the server registers with the
 * description and parameters an agent sees. In the Markdown:
 *
 *   :::note / :::tip / :::warning / :::info      a callout
 *   ::::steps with :::step{title="…"} inside      numbered steps
 *   ::::cards{cols="2"} with :::card{title="…" icon="lucide-name" href="/docs/…"}
 *   ::::code-group with ```lang title="…" blocks  one code block with a tab each
 *
 * A directive holding another has more colons than the one inside it. {{kinds}}, {{tools}},
 * {{plans}}, {{instructions}} and {{groups}} are filled in from the app's own data.
 *
 * Run after `vite build`: it writes everything into web/dist/docs. The Vite dev server answers
 * /docs from docsSite() (vite.config.ts).
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import remarkDirective from 'remark-directive'
import remarkGfm from 'remark-gfm'
import { createHighlighter } from 'shiki'
import { visit } from 'unist-util-visit'
import { parse as parseYaml } from 'yaml'
import { TYPE_LABEL } from '../src/lib/kinds.ts'
import { ENTITY_LINE, kindDocsPathOf } from '../src/lib/site.ts'
import { CATEGORIES } from '../src/lib/roles/list.ts'
import { WORK } from '../src/lib/roles/work/index.ts'
import { TEAMS } from '../src/pages/examples-data.ts'
import { PLANS } from '../src/pages/pricing-data.ts'
import { articleSources } from './articles.mjs'
import { fillFacts, serverTools, siteFacts } from './facts.mjs'
import { withGoogleTag } from './google-tag.mjs'

const SITE = 'https://tryartifacts.com'
const GITHUB_URL = 'https://github.com/hritvikgupta/artifacts'
const GITHUB_QUICKSTART_URL = `${GITHUB_URL}#quick-start`
const STATIC_SITE = process.env.VITE_STATIC_SITE === '1'
const WEB = path.resolve(import.meta.dirname, '..')
const ROOT = path.resolve(WEB, '..')
const SOURCE = path.join(WEB, 'content/docs')
const DIST = path.join(WEB, 'dist')
const OUT = path.join(DIST, 'docs')
const MODULES = path.join(ROOT, 'node_modules')

const FONTS = {
  'inter.woff2': '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  'rethink-sans.woff2': '@fontsource-variable/rethink-sans/files/rethink-sans-latin-wght-normal.woff2',
}

// ---- small helpers ----

const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const slugOf = (text) => text.toLowerCase().replace(/[^a-z0-9_]+/g, '-').replace(/^-|-$/g, '')
const textOf = (node) => (typeof node === 'string' ? node : Array.isArray(node) ? node.map(textOf).join('') : node?.props ? textOf(node.props.children) : '')
/** Markdown's words without its marks, as they read on the page. */
const plain = (md) => md.replace(/^```.*$/gm, '').replace(/`([^`]*)`/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*/g, '').replace(/^#+\s*/gm, '').replace(/^:{3,}.*$/gm, '').replace(/^>\s?/gm, '')

/** A Lucide icon (lucide-static), inline. */
const iconCache = new Map()
function icon(name, className = 'i') {
  if (!iconCache.has(name)) {
    const file = path.join(MODULES, 'lucide-static/icons', `${name}.svg`)
    if (!fs.existsSync(file)) throw new Error(`docs: no Lucide icon "${name}"`)
    const svg = fs.readFileSync(file, 'utf8')
    const inner = svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.lastIndexOf('</svg>')).replace(/\s*\n\s*/g, '')
    iconCache.set(name, inner)
  }
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconCache.get(name)}</svg>`
}

const MARK = renderToStaticMarkup(
  h('svg', { viewBox: '0 0 32 32', 'aria-hidden': true, className: 'mark' },
    // The same orb as FolioMark, public/favicon.svg and the blog.
    Array.from({ length: 49 }, (_, i) => [(i % 7) - 3, Math.floor(i / 7) - 3])
      .filter(([x, y]) => x * x + y * y <= 10)
      .map(([x, y]) => h('circle', { key: `${x}${y}`, cx: 16 + x * 3.3, cy: 16 + y * 3.3, r: Math.max(0.55, 1.35 * (1 - ((x + 1.5) ** 2 + (y + 1.5) ** 2) / 30) + 0.3), fill: '#3764e0' }))),
)

/**
 * The reference's pages: each group of tools, under the sections the Add menu uses for the kinds.
 * Every group the server has must be here, so a new one can't go missing from the docs. `tools` names
 * them for the page's title in search results ("Spreadsheet tools | Artifacts MCP reference"), so no
 * reference page shares its title with the guide on the same kind.
 */
const kind = (g, title, tools, ...topics) => ({ g, title, tools, topics })
const REFERENCE = [
  { group: 'Workspace', pages: [
    { g: 'spaces', title: 'Spaces', tools: 'Space tools', about: 'Tools for spaces: list them, create one, read one with its items, members and comments, share it, and publish or unpublish its items.' },
    { g: 'guide', title: 'Guides', tools: 'The guide tool', about: 'The guide tool: the method for each kind of item, which agents read before they first make one.' },
    { g: 'comments', title: 'Comments', tools: 'Comment tools', about: 'Tools for comment threads: list them with their anchors, comment, reply and resolve.' },
    { g: 'chat', title: 'Chat', tools: 'Chat tools', about: 'Tools for the chats beside each item and the space: read the conversation and write in it.' },
    { g: 'brands', title: 'Brands', tools: 'Brand tools', about: 'Tools for brands: list, create and change them, and choose the one a space wears.' },
    { g: 'assets', title: 'Pictures and assets', tools: 'Picture and asset tools', about: 'Tools for the pictures and files agents put in items: find pictures, add them, and capture a web page.' },
    { g: 'apps', title: 'Connected apps (Composio)', tools: 'Connected app tools', about: 'The composio_ tools, for the outside apps people connect in Tool kit (Gmail, Google Sheets, Slack, Salesforce and the rest, through Composio): list them, search for the tool for a job, read its schema, and execute it with the person’s own account.' },
    { g: 'integrations', title: 'Integrations', tools: 'Integration tools', about: 'The integration_ tools, for the services in Tool kit that sign in with their own details (databases, data warehouses, AWS, Pinecone, Call any API) or need none (arXiv, Wikipedia, DuckDuckGo): list them, read a tool’s schema, and run it with the saved connection, which the agent never sees.' },
  ] },
  { group: 'Office', pages: [
    kind('sheets', 'Spreadsheets', 'Spreadsheet tools', 'sheets'), kind('docs', 'Documents', 'Document tools', 'docs'), kind('wikis', 'Wiki pages', 'Wiki tools', 'wikis'), kind('reports', 'Reports', 'Report tools', 'reports'),
    kind('slides', 'Slides', 'Slides tools', 'slides'), kind('invoices', 'Invoices', 'Invoice tools', 'invoices'), kind('forms', 'Forms', 'Form tools', 'forms'), kind('polls', 'Polls', 'Poll tools', 'polls'), kind('pdfs', 'PDFs', 'PDF tools', 'pdfs'),
  ] },
  { group: 'Daily use', pages: [
    kind('calendars', 'Calendars', 'Calendar tools', 'calendar'), kind('kanban', 'Kanban boards', 'Kanban tools', 'kanban'), kind('databases', 'Databases', 'Database tools', 'databases'),
    kind('timelines', 'Timelines', 'Timeline tools', 'timelines'), kind('compare', 'Comparisons', 'Comparison tools', 'compare'), kind('products', 'Product catalogs', 'Product catalog tools', 'catalog'),
  ] },
  { group: 'Visual', pages: [
    kind('whiteboards', 'Whiteboards', 'Whiteboard tools', 'whiteboards'), kind('designs', 'Designs', 'Design tools', 'design'), kind('diagrams', 'Diagrams', 'Diagram tools', 'diagrams'), kind('dashboards', 'Dashboards', 'Dashboard tools', 'dashboards'),
    kind('stocks', 'Stock charts', 'Stock chart tools', 'stocks'), kind('media', 'Media', 'Media tools', 'media'), kind('scenes', '3D scenes', '3D scene tools', 'scenes'),
  ] },
  { group: 'Maps', pages: [kind('maps', 'Maps', 'Map tools', 'maps'), kind('weather', 'Weather maps', 'Weather map tools', 'weather')] },
  { group: 'Build', pages: [kind('workflows', 'Workflows', 'Workflow tools', 'workflows'), kind('code', 'Code and working pages', 'Code and page tools', 'code', 'pages'), kind('templates', 'Templates and design systems', 'Template tools', 'prototype', 'website')] },
]

// ---- Markdown ----

/**
 * Mintlify's components from directives, and code blocks with their title: each becomes an element
 * the renderer below draws. Unknown directives stop the build rather than show as text.
 */
function remarkComponents() {
  return (tree, file) => {
    visit(tree, (node) => {
      if (node.type === 'containerDirective') {
        const a = node.attributes ?? {}
        const known = { note: 'x-callout', tip: 'x-callout', warning: 'x-callout', info: 'x-callout', steps: 'x-steps', step: 'x-step', cards: 'x-cards', card: 'x-card', 'code-group': 'x-code-group' }
        if (!known[node.name]) throw new Error(`${file.path}: unknown directive :::${node.name}`)
        node.data = { hName: known[node.name], hProperties: { kind: node.name, ...a } }
      } else if (node.type === 'leafDirective' || node.type === 'textDirective') {
        // "10:30" or a stray colon parses as a text directive: put the words back.
        node.type = 'text'
        node.value = `:${node.name}${node.children?.length ? `[${node.children.map((c) => c.value ?? '').join('')}]` : ''}`
        delete node.children
      } else if (node.type === 'code') {
        const title = node.meta?.match(/title="([^"]*)"/)?.[1] ?? ''
        // A node type of its own, so it becomes this element itself rather than one inside a <pre>.
        node.type = 'xCode'
        node.data = { hName: 'x-code', hProperties: { lang: node.lang ?? 'text', title }, hChildren: [{ type: 'text', value: node.value }] }
      }
    })
  }
}

let highlighter = null
async function getHighlighter() {
  highlighter ??= await createHighlighter({
    themes: ['github-light-default', 'github-dark-default'],
    langs: ['bash', 'toml', 'json', 'text', 'typescript', 'javascript', 'python', 'yaml', 'html', 'css', 'markdown'],
  })
  return highlighter
}

/** One code block's highlighted <pre>, in both themes. */
function highlight(code, lang) {
  const known = highlighter.getLoadedLanguages().includes(lang) ? lang : 'text'
  return highlighter.codeToHtml(code.replace(/\n$/, ''), { lang: known, themes: { light: 'github-light-default', dark: 'github-dark-default' }, defaultColor: 'light' })
}

const copyButton = `<button type="button" class="code-copy" data-copy aria-label="Copy">${icon('copy')}${icon('check', 'i done')}</button>`

function codeBlock(code, lang, title) {
  const head = title ? `<div class="code-head"><span class="code-title">${escape(title)}</span>${copyButton}</div>` : ''
  return `<div class="code-block${title ? '' : ' bare'}">${head}<div class="code-body" data-lang="${escape(lang)}">${title ? '' : copyButton}${highlight(code, lang)}</div></div>`
}

const CALLOUT_ICON = { note: 'info', tip: 'lightbulb', warning: 'triangle-alert', info: 'circle-alert' }

/** HTML written in the text (a guide's "<space_id>", "<button>") shows as the words it is, as an agent reads it. */
function remarkHtmlAsText() {
  return (tree) => visit(tree, 'html', (node) => { node.type = 'text' })
}

/**
 * The page's Markdown as HTML, with the components drawn and its headings for "On this page".
 * `directives: false` reads it as plain Markdown, for text written for agents (the guides).
 */
function renderMarkdown(md, where, { directives = true } = {}) {
  const headings = []
  const used = new Set()
  const heading = (tag) => ({ children }) => {
    const text = textOf(children)
    let id = slugOf(text)
    for (let n = 2; used.has(id); n++) id = `${slugOf(text)}-${n}`
    used.add(id)
    headings.push({ level: tag === 'h2' ? 2 : 3, text, id })
    return h(tag, { id }, h('a', { href: `#${id}`, className: 'anchor', 'aria-label': `Link to ${text}`, dangerouslySetInnerHTML: { __html: icon('link') } }), children)
  }
  const raw = (html, tag = 'div', props = {}) => h(tag, { ...props, dangerouslySetInnerHTML: { __html: html } })
  const html = renderToStaticMarkup(h(Markdown, {
    remarkPlugins: [remarkGfm, ...(directives ? [remarkDirective] : []), remarkComponents, remarkHtmlAsText],
    components: {
      h2: heading('h2'),
      h3: heading('h3'),
      a: ({ href, children }) => (/^https?:/.test(href) && !href.startsWith(SITE) ? h('a', { href, rel: 'noopener' }, children) : h('a', { href: href.replace(SITE, '') || '/' }, children)),
      table: ({ children }) => h('div', { className: 'table' }, h('table', null, children)),
      'x-code': ({ node }) => {
        const p = node.properties
        return raw(codeBlock(node.children.map((c) => c.value).join(''), p.lang, p.title), 'div', { className: 'code-wrap' })
      },
      'x-code-group': ({ node }) => {
        const blocks = node.children.filter((c) => c.tagName === 'x-code')
        if (!blocks.length) throw new Error(`${where}: a code-group without code blocks`)
        const tabs = blocks.map((b, i) => `<button type="button" role="tab" aria-selected="${i === 0}" data-tab="${i}">${escape(b.properties.title || b.properties.lang)}</button>`).join('')
        const panels = blocks.map((b, i) => `<div class="code-body" data-lang="${escape(b.properties.lang)}" data-panel="${i}"${i ? ' hidden' : ''}>${highlight(b.children.map((c) => c.value).join(''), b.properties.lang)}</div>`).join('')
        return raw(`<div class="code-block code-group" data-tabs><div class="code-head"><div class="code-tabs" role="tablist">${tabs}</div>${copyButton}</div>${panels}</div>`, 'div', { className: 'code-wrap' })
      },
      'x-callout': ({ node, children }) => h('div', { className: `callout ${node.properties.kind}` }, raw(icon(CALLOUT_ICON[node.properties.kind]), 'span', { className: 'callout-icon' }), h('div', { className: 'callout-body' }, children)),
      'x-steps': ({ children }) => h('div', { className: 'steps' }, children),
      'x-step': ({ node, children }) => h('div', { className: 'step' }, h('div', { className: 'step-mark' }), h('div', { className: 'step-body' }, h('p', { className: 'step-title' }, node.properties.title), children)),
      'x-cards': ({ node, children }) => h('div', { className: `cards cols-${node.properties.cols ?? 1}` }, children),
      'x-card': ({ node, children }) => {
        const p = node.properties
        if (!p.href || !p.title) throw new Error(`${where}: a card needs a title and an href`)
        return h('a', { className: 'card', href: p.href }, p.icon ? raw(icon(p.icon), 'span', { className: 'card-icon' }) : null, h('span', { className: 'card-text' }, h('span', { className: 'card-title' }, p.title), h('span', { className: 'card-desc' }, textOf(children).trim())))
      },
    },
  }, md))
  return { html, headings }
}

// ---- the pages ----

/** Tool descriptions as Markdown that shows exactly what the server says: angle brackets kept as text. */
const asText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** A parameter's type, as JSON Schema gives it, in a few words. */
function typeOf(s) {
  if (!s || typeof s !== 'object') return 'any'
  if (s.const !== undefined) return JSON.stringify(s.const)
  if (s.enum) return s.enum.every((v) => typeof v === 'string') ? 'string' : s.enum.map((v) => JSON.stringify(v)).join(' | ')
  const alts = s.anyOf ?? s.oneOf
  if (alts) return [...new Set(alts.map(typeOf))].join(' | ')
  if (Array.isArray(s.type)) return s.type.join(' | ')
  if (s.type === 'array') {
    const item = typeOf(s.items)
    return item.includes(' | ') ? `(${item})[]` : `${item}[]`
  }
  return s.type ?? 'any'
}

/** The parameters of one schema, as Mintlify draws them: name, type, required, what it is, and what is inside. */
function paramsHtml(schema, depth = 0) {
  const props = schema?.properties ?? {}
  const required = new Set(schema?.required ?? [])
  return Object.entries(props).map(([name, s]) => {
    const notes = []
    if (s.enum?.every((v) => typeof v === 'string')) notes.push(`One of ${s.enum.map((v) => `\`${v}\``).join(', ')}.`)
    if (s.default !== undefined) notes.push(`Default \`${JSON.stringify(s.default)}\`.`)
    const desc = [s.description ? asText(s.description) : '', ...notes].filter(Boolean).join(' ')
    return `<div class="param"><div class="param-head"><code class="param-name">${escape(name)}</code><span class="param-type">${escape(typeOf(s))}</span>${required.has(name) ? '<span class="param-req">required</span>' : ''}</div>${desc ? `<div class="param-desc">${inlineMarkdown(desc)}</div>` : ''}${childParams(s, depth)}</div>`
  }).join('')
}

/** What an object (or a list of them, or a choice of them) holds, folded as Mintlify's "Show child attributes". */
function childParams(s, depth) {
  if (depth >= 3) return ''
  const objects = []
  const add = (x, label) => {
    if (x?.type === 'object' && x.properties && Object.keys(x.properties).length) objects.push({ x, label })
    else if (x?.type === 'array') add(x.items, label)
    else for (const alt of x?.anyOf ?? x?.oneOf ?? []) {
      // A choice of objects: name each by the value its fixed field holds ("type": "add_row").
      const fixed = alt?.properties && Object.entries(alt.properties).find(([, v]) => v?.const !== undefined)
      add(alt, fixed ? `${fixed[0]}: ${fixed[1].const}` : '')
    }
  }
  add(s, '')
  if (!objects.length) return ''
  return objects.map(({ x, label }) => `<details class="children"><summary>${label ? `Show <code>${escape(label)}</code>` : 'Show child attributes'}</summary><div class="children-body">${paramsHtml(x, depth + 1)}</div></details>`).join('')
}

/** Short Markdown (inline code, emphasis, links) as HTML, for parameter notes. */
function inlineMarkdown(md) {
  return renderToStaticMarkup(h(Markdown, { remarkPlugins: [remarkGfm], components: { p: ({ children }) => h('span', null, children) } }, md))
}

/** A tool group's page: each tool with its description and parameters, in the order the server registers them. */
function referencePage({ g: group, title, tools: toolsName, about, topics }, tools) {
  if (!tools.length) throw new Error(`docs: the server has no tools in group "${group}"`)
  const description = topics
    ? `The ${tools.length} tools for ${title.toLowerCase()}. Before an agent first makes one, it reads guide topic ${topics.map((t) => `\`${t}\``).join(' or ')}.`
    : about
  const sections = tools.map((t) => {
    const params = paramsHtml(t.input)
    const body = renderToStaticMarkup(h(Markdown, { remarkPlugins: [remarkGfm] }, asText(t.description)))
    return `<section class="tool"><h2 id="${t.name}"><a href="#${t.name}" class="anchor" aria-label="Link to ${t.name}">${icon('link')}</a><code>${t.name}</code></h2>${body}${params ? `<p class="params-title">Parameters</p><div class="params">${params}</div>` : '<p class="params-none">No parameters.</p>'}</section>`
  })
  const md = [
    `# ${title}`, '', plain(description), '',
    ...tools.flatMap((t) => [
      `## ${t.name}`, '', t.description, '',
      ...(Object.keys(t.input?.properties ?? {}).length
        ? ['Parameters:', ...Object.entries(t.input.properties).map(([n, s]) => `- \`${n}\` (${typeOf(s)}${(t.input.required ?? []).includes(n) ? ', required' : ''})${s.description ? `: ${s.description}` : ''}`), '']
        : []),
    ]),
  ].join('\n')
  return {
    slug: `reference/${group}`,
    title,
    seoTitle: `${toolsName} | Artifacts MCP reference`,
    files: [toolFileOf(group), 'server/src/mcp/server.ts'],
    description: plain(description).replace(/\s+/g, ' '),
    html: sections.join('\n'),
    headings: tools.map((t) => ({ level: 2, text: t.name, id: t.name, code: true })),
    md,
    search: tools.map((t) => ({ h: t.name, x: t.description, id: t.name })),
  }
}

/**
 * The file a group of tools is registered in (server/src/mcp/tools/…), from the server's own list
 * (TOOL_GROUPS in server/src/mcp/server.ts and its imports), for the page's last-changed date.
 */
let toolFiles = null
function toolFileOf(group) {
  if (!toolFiles) {
    const source = fs.readFileSync(path.join(ROOT, 'server/src/mcp/server.ts'), 'utf8')
    const fileOf = new Map([...source.matchAll(/import \{ (register\w+) \} from '\.\/tools\/([\w-]+\.ts)'/g)].map(([, fn, file]) => [fn, `server/src/mcp/tools/${file}`]))
    const list = source.match(/export const TOOL_GROUPS = \{([\s\S]*?)\n\}/)?.[1] ?? ''
    toolFiles = new Map([...list.matchAll(/(\w+): (register\w+)/g)].map(([, g, fn]) => [g, fileOf.get(fn)]))
  }
  const file = toolFiles.get(group)
  if (!file) throw new Error(`docs: no file registers the tool group "${group}" (server/src/mcp/server.ts)`)
  return file
}

/** The values the pages' {{…}} stand for. */
function fills(tools) {
  const byGroup = new Map(tools.groups.map((g) => [g.group, g.tools]))
  return {
    ...siteFacts(),
    plans: PLANS.map((p) => [
      `## ${p.name}`, '',
      `**${p.price ? `$${p.price} a month` : 'Free'}** · ${p.members} · ${p.artifacts}${p.live ? '' : ' · Coming soon'}`, '',
      `${p.intro}:`, '', ...p.features.map((f) => `- ${f}`), '',
    ].join('\n')).join('\n'),
    instructions: tools.instructions.split(/(?<=[.:])\n/).map((para) => `> ${para.replace(/\n/g, ' ')}`).join('\n>\n'),
    groups: ['| Tools for | Section | Tools |', '| --- | --- | --- |', ...REFERENCE.flatMap((s) => s.pages.map(({ g, title }) => `| [${title}](/docs/reference/${g}) | ${s.group} | ${byGroup.get(g)?.length ?? 0} |`))].join('\n'),
  }
}

function readPage(slug, values) {
  const file = path.join(SOURCE, `${slug}.md`)
  if (!fs.existsSync(file)) throw new Error(`docs: nav.yaml names ${slug}, but ${path.relative(ROOT, file)} does not exist`)
  const match = fs.readFileSync(file, 'utf8').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!match) throw new Error(`${slug}.md: no front matter`)
  const meta = parseYaml(match[1])
  for (const key of ['title', 'description']) if (!meta[key]) throw new Error(`${slug}.md: no ${key}`)
  const fill = (s) => fillFacts(s, values, `${slug}.md`)
  const body = fill(match[2].trim())
  const { html, headings } = renderMarkdown(body, `${slug}.md`)
  return {
    slug,
    title: meta.title,
    // The title in search results, when the page's own title says too little there ("Codex").
    seoTitle: meta.seo_title ? fill(meta.seo_title) : undefined,
    files: [path.relative(ROOT, file)],
    description: fill(meta.description),
    html,
    headings,
    md: `# ${meta.title}\n\n${fill(meta.description)}\n\n${body}\n`,
    search: sectionsOf(body),
  }
}

/** For search: each section of a page's Markdown (the text under each heading), code blocks left out of the headings. */
function sectionsOf(body) {
  const search = []
  for (const part of body.split(/\n(?=#{2,3} )/)) {
    const [first, ...rest] = part.split('\n')
    const isHeading = /^#{2,3} /.test(first)
    const headingText = isHeading ? plain(first).trim() : ''
    search.push({ h: headingText, id: headingText ? slugOf(headingText) : '', x: plain(isHeading ? rest.join('\n') : part).replace(/\s+/g, ' ').trim() })
  }
  return search
}

// ---- a page for each kind of artifact, with the guide agents follow ----

/**
 * The kinds, in the Add menu's tabs and order (web/src/components/space/NewItemMenu.tsx): each with
 * its guide topic and the group of tools it uses in the MCP reference. Every kind the app has must
 * be here, and every guide the server has on one of these pages.
 */
const ARTIFACTS = [
  { group: 'Office', kinds: [['sheet', 'sheets', 'sheets'], ['doc', 'docs', 'docs'], ['wiki', 'wikis', 'wikis'], ['report', 'reports', 'reports'], ['slides', 'slides', 'slides'], ['invoice', 'invoices', 'invoices'], ['form', 'forms', 'forms'], ['poll', 'polls', 'polls'], ['pdf', 'pdfs', 'pdfs']] },
  { group: 'Daily use', kinds: [['calendar', 'calendar', 'calendars'], ['kanban', 'kanban', 'kanban'], ['database', 'databases', 'databases'], ['timeline', 'timelines', 'timelines'], ['compare', 'compare', 'compare'], ['catalog', 'catalog', 'products']] },
  { group: 'Visual', kinds: [['whiteboard', 'whiteboards', 'whiteboards'], ['design', 'design', 'designs'], ['diagram', 'diagrams', 'diagrams'], ['dashboard', 'dashboards', 'dashboards'], ['stock', 'stocks', 'stocks'], ['media', 'media', 'media'], ['scene', 'scenes', 'scenes']] },
  { group: 'Maps', kinds: [['map', 'maps', 'maps'], ['weather', 'weather', 'weather']] },
  { group: 'Build', kinds: [['workflow', 'workflows', 'workflows'], ['page', 'pages', 'code'], ['code', 'code', 'code']] },
]
/** The working page's guides for what it is, each a page after the Page page. */
const PAGE_GUIDES = [['prototype', 'Page: prototype'], ['website', 'Page: website'], ['page-design', 'Page: design'], ['page-games', 'Page: games'], ['page-3d', 'Page: 3D'], ['page-simulations', 'Page: simulations'], ['page-art', 'Page: art']]
/** A kind's own further guides, each a page after the kind's page: the working page's, and the workflow's block reference. */
const SUB_GUIDES = { page: PAGE_GUIDES, workflow: [['workflow-blocks', 'Workflow: blocks']] }
const ALL_SUB_GUIDES = Object.values(SUB_GUIDES).flat()
/**
 * Guides that stay out of the public docs. The dashboards guide says it was adapted from
 * NTCoding/claude-skillz, a repository that states no licence (GitHub lists none, and it has no
 * LICENSE file), and guides/NOTICES.md has no entry for it.
 */
const GUIDES_NOT_SHOWN = new Set(['dashboards'])

/** How the guide pages' lead names one of a kind, where its label alone reads wrong ("a media"). */
const NOUN = { slides: 'a slide deck', pdf: 'a PDF', media: 'a video, sound or picture item', kanban: 'a Kanban board', wiki: 'a wiki page', code: 'a code item', page: 'a working page', scene: 'a 3D scene' }

const kindSlug = (type) => kindDocsPathOf(TYPE_LABEL[type]).replace(/^\/docs\//, '')

/** A guide's own front matter (some carry a name, a description and where they were adapted from) and its text without its title. */
function splitGuide(text) {
  const front = text.match(/^---\n([\s\S]*?)\n---\n/)
  const meta = front ? parseYaml(front[1]) : {}
  const body = (front ? text.slice(front[0].length) : text).trim().replace(/^# .*\n+/, '')
  return { meta, body }
}

/** The notice guides/NOTICES.md gives for a guide adapted from someone else's, with the licence text it quotes. */
function noticeFor(topic) {
  const notices = fs.readFileSync(path.join(ROOT, 'server/src/guides/NOTICES.md'), 'utf8')
  const paragraphs = notices.split(/\n\n+/).map((p) => p.replace(/\n/g, ' ').trim())
  const entry = paragraphs.find((p) => p.includes(`${topic}.md`))
  if (!entry) return ''
  const mit = /MIT License/.test(entry) ? paragraphs.find((p) => p.startsWith('MIT License text:')) : null
  return ['## Notices', '', paragraphs[1] ?? '', '', entry, ...(mit ? ['', mit] : [])].join('\n')
}

/**
 * One kind's page (or a working page's extra guide, or the team guide): what it is for people (`intro`,
 * Markdown), a short header for agents, our own docs on it where the guide is not shown (`extra`),
 * the guide word for word, and where it is used (`related`, Markdown).
 */
function guidePage({ slug, title, seoTitle, description, topic, toolsGroup, toolsCount, guide, what, more = [], intro, extra = '', related = '', files }) {
  const { meta, body } = splitGuide(guide)
  const shown = !GUIDES_NOT_SHOWN.has(topic)
  const rows = [
    ['Guide topic', `\`${topic}\``],
    ...(toolsGroup ? [['Tools', `[${toolsCount} tools](/docs/reference/${toolsGroup})`]] : []),
    ...(more.length ? [['More guides', more.map(([t, label]) => `[${label}](/docs/${t})`).join(', ')]] : []),
    ...(meta.source && shown ? [['Adapted from', meta.source.replace(/ See NOTICES\.md\.$/, '')]] : []),
  ]
  const table = ['| | |', '| --- | --- |', ...rows.map(([k, v]) => `| ${k} | ${v} |`)].join('\n')
  const facts = `<dl class="facts">${rows.map(([k, v]) => `<dt>${escape(k)}</dt><dd>${inlineMarkdown(v)}</dd>`).join('')}</dl>`
  const lead = shown
    ? `Agents read this guide with the \`guide\` tool, topic \`${topic}\`, before they first make ${what}. It is shown here word for word, so people and their agents work from the same method.`
    : `Agents read the method for ${what.replace(/^(a|an) /, '')}s with the \`guide\` tool, topic \`${topic}\`, before they first make one. The tools they use are in the MCP reference.`
  const notice = shown ? noticeFor(topic) : ''
  const guideText = [...(extra ? [extra, ''] : []), ...(shown ? [body] : []), ...(notice ? ['', notice] : []), ...(related ? ['', related] : [])].join('\n')
  const markdown = [table, '', guideText].join('\n')
  const rendered = renderMarkdown(guideText, `guide ${topic}`, { directives: false })
  const introHtml = renderMarkdown(intro, `intro ${topic}`, { directives: false }).html
  const callout = `<div class="callout info"><span class="callout-icon">${icon('book-open')}</span><div class="callout-body"><p>${inlineMarkdown(lead)}</p></div></div>`
  return {
    slug,
    title,
    seoTitle,
    files,
    description,
    html: `<div class="lede">${introHtml}</div>\n${callout}\n${facts}\n${rendered.html}`,
    headings: rendered.headings,
    md: `# ${title}\n\n${description}\n\n${intro}\n\n> ${lead}\n\n${markdown}\n`,
    search: [{ h: '', id: '', x: `${description} ${plain(intro).replace(/\s+/g, ' ')} ${lead}` }, ...sectionsOf([extra, shown ? body : '', related].join('\n\n'))],
  }
}

/** What each kind is, from the artifact types page's tables ("| Spreadsheet | Real cells, … | `sheets` |"). */
function kindLines() {
  const lines = new Map()
  for (const m of fs.readFileSync(path.join(SOURCE, 'artifact-types.md'), 'utf8').matchAll(/^\| \[([^\]]+)\]\([^)]*\) \| (.+?) \| `[^`]+` \|$/gm)) lines.set(m[1], m[2])
  return lines
}

/** What each kind downloads as from the app, from the downloads page's first table ("| Spreadsheet | Excel (`.xlsx`), … |"). */
function downloadLines() {
  const page = fs.readFileSync(path.join(SOURCE, 'downloads.md'), 'utf8')
  const fromApp = page.split(/\n## /).find((part) => part.startsWith('From the app'))
  return new Map([...(fromApp ?? '').matchAll(/^\| ([^|]+?) \| (.+?) \|$/gm)].filter(([, k]) => !/^(Item|-+)$/.test(k.trim())).map(([, k, v]) => [k.trim(), v.trim()]))
}

/**
 * Where a kind is used, for the links at the end of its page: the roles whose agent makes one on
 * their page (web/src/lib/roles/work), one per area of work first, and the blog's articles that list
 * the page under `related`.
 */
function usesOf() {
  const roles = new Map()
  for (const c of CATEGORIES) for (const r of c.roles) {
    const work = WORK[r.slug]
    for (const type of new Set([work.sample.type, ...work.asks.map((a) => a.type)])) {
      if (!roles.has(type)) roles.set(type, [])
      roles.get(type).push({ ...r, area: c.id })
    }
  }
  const posts = new Map()
  for (const a of articleSources()) for (const href of a.meta.related ?? []) {
    if (!posts.has(href)) posts.set(href, [])
    posts.get(href).push({ slug: a.slug, title: a.meta.title })
  }
  /** Up to `n` roles, a different area of work for each before any area repeats. */
  const spread = (list, n) => {
    const out = []
    for (let round = 0; out.length < n && out.length < list.length; round++) {
      const seen = new Map()
      for (const r of list) {
        const k = (seen.get(r.area) ?? 0)
        seen.set(r.area, k + 1)
        if (k === round && out.length < n) out.push(r)
      }
    }
    return out
  }
  return { rolesFor: (type, n = 6) => spread(roles.get(type) ?? [], n), postsFor: (url) => posts.get(url) ?? [] }
}

/** The Artifacts tab's groups of pages: the team guide after the overview, then a page for each kind, as the Add menu groups them. */
function artifactGroups(tools) {
  const lines = kindLines()
  const downloads = downloadLines()
  const words = parseYaml(fs.readFileSync(path.join(SOURCE, 'artifacts.yaml'), 'utf8'))
  const { rolesFor, postsFor } = usesOf()
  const examples = TEAMS.flatMap((t) => t.examples)
  const counts = new Map(tools.groups.map((g) => [g.group, g.tools.length]))
  const guideOf = (topic) => {
    const text = tools.guides?.[topic]
    if (!text) throw new Error(`docs: the server has no guide "${topic}"`)
    return text
  }
  /** The page's own words from artifacts.yaml: its title in search results, the example request, and any page of our own after the intro. */
  const wordsFor = (key) => {
    const w = words[key]
    if (!w?.title || !w?.ask) throw new Error(`docs: web/content/docs/artifacts.yaml has no title and ask for "${key}"`)
    if (w.title.length > 60) throw new Error(`docs: artifacts.yaml's title for "${key}" is ${w.title.length} characters; search results show about 60`)
    const extraFile = w.more ? path.join(SOURCE, 'artifacts', `${w.more}.md`) : null
    if (extraFile && !fs.existsSync(extraFile)) throw new Error(`docs: artifacts.yaml names ${path.relative(ROOT, extraFile)}, which does not exist`)
    return { ...w, extra: extraFile ? fs.readFileSync(extraFile, 'utf8').trim() : '', extraFile }
  }
  /** What a kind is, as the intro's first sentence: what artifact-types.md says, and who makes it where. */
  const madeBy = (line) => `${line.replace(/\.$/, '')}, made by an AI agent such as Claude Code or Codex in ${ENTITY_LINE}`
  /** What it is (a whole sentence), an example request, the files it downloads as, and a real one an agent made. */
  const introFor = (what, w, type) => {
    const example = type && examples.find((e) => e.type === type)
    const files = type
      ? downloads.has(TYPE_LABEL[type])
        ? `From its **More** menu it downloads as ${downloads.get(TYPE_LABEL[type]).replace(/\.$/, '')}.`
        : 'It stays a live item at its own link in the space, and the space’s owner can [publish](/docs/publishing) it as a web page anyone can open.'
      : ''
    const see = example
      ? `See one an agent made: [${example.title}](/p/${example.slug}), ${example.line.charAt(0).toLowerCase()}${example.line.slice(1)}`
      : 'See real pages agents made on [Examples](/examples).'
    return [`**What it is.** ${what}`, `**Ask for it** in plain words: “${w.ask}”`, files, see].filter(Boolean).join(' ')
  }
  /** Where it is used: roles whose agent makes one, the articles that point here, and the examples. */
  const relatedFor = (url, type) => {
    const roles = type ? rolesFor(type) : []
    const posts = postsFor(url)
    return [
      '## See it in use',
      '',
      ...(roles.length ? [`- **Roles:** ${roles.map((r) => `[AI for ${r.plural}](/roles/${r.slug})`).join(', ')}`] : []),
      ...(posts.length ? [`- **Articles:** ${posts.map((p) => `[${p.title}](/blog/${p.slug})`).join(', ')}`] : []),
      `- **Examples:** [${examples.length} pages agents made for a sample company](/examples)`,
    ].join('\n')
  }
  const sourceFiles = (topic, w) => [`server/src/guides/${topic}.md`, 'web/content/docs/artifacts.yaml', 'web/content/docs/artifact-types.md', 'web/content/docs/downloads.md', ...(w.extraFile ? [path.relative(ROOT, w.extraFile)] : [])]
  const article = (label) => (/^[AEIOU]/.test(label) ? 'an' : 'a')
  const groups = ARTIFACTS.map(({ group, kinds }) => ({
    group,
    pages: kinds.flatMap(([type, topic, toolsGroup]) => {
      const label = TYPE_LABEL[type]
      const line = lines.get(label)
      if (!line) throw new Error(`docs: artifact-types.md has no row for ${label}`)
      const noun = NOUN[type] ?? `${article(label)} ${label.toLowerCase()}`
      const w = wordsFor(type)
      const slug = kindSlug(type)
      const page = guidePage({
        slug, title: label, seoTitle: w.title, description: `${line}.`, topic, toolsGroup, toolsCount: counts.get(toolsGroup) ?? 0, guide: guideOf(topic), what: noun,
        more: (SUB_GUIDES[type] ?? []).map(([t, l]) => [`artifacts/${t}`, l]),
        intro: introFor(madeBy(line), w, type), extra: w.extra, related: relatedFor(urlOf(slug), type), files: sourceFiles(topic, w),
      })
      if (!SUB_GUIDES[type]) return [page]
      return [page, ...SUB_GUIDES[type].map(([t, l]) => {
        const { meta } = splitGuide(guideOf(t))
        const pw = wordsFor(t)
        const description = meta.description ?? l
        return guidePage({ slug: `artifacts/${t}`, title: l, seoTitle: pw.title, description, topic: t, guide: guideOf(t), what: type === 'page' ? 'a working page of this kind' : noun, intro: introFor(madeBy(line), pw, type), related: relatedFor(urlOf(`artifacts/${t}`), type), files: sourceFiles(t, pw) })
      })]
    }),
  }))
  const tw = wordsFor('collaboration')
  const teamDescription = 'How agents work with a team: spaces and sharing, publishing, the chat, comments as requests, and editing alongside people.'
  const team = guidePage({ slug: 'artifacts/collaboration', title: 'Team work', seoTitle: tw.title, description: teamDescription, topic: 'collaboration', guide: guideOf('collaboration'), what: 'anything in a shared space', intro: introFor(`Every item in a space is shared work: people and agents edit it, comment on it and ask for changes in the chat beside it, in ${ENTITY_LINE}`, tw, null), related: relatedFor('/docs/artifacts/collaboration', null), files: sourceFiles('collaboration', tw) })
  // Every kind and every guide has its page.
  const kinds = new Set(ARTIFACTS.flatMap((g) => g.kinds.map(([type]) => type)))
  for (const type of Object.keys(TYPE_LABEL)) if (!kinds.has(type)) throw new Error(`docs: the kind "${type}" has no page in ARTIFACTS (web/scripts/docs.mjs)`)
  const topics = new Set([...ARTIFACTS.flatMap((g) => g.kinds.map(([, topic]) => topic)), ...ALL_SUB_GUIDES.map(([t]) => t), 'collaboration'])
  for (const topic of Object.keys(tools.guides ?? {})) if (!topics.has(topic)) throw new Error(`docs: the server's guide "${topic}" has no page (web/scripts/docs.mjs)`)
  return { team, groups }
}

/**
 * Every docs page's address with the name a link to it from elsewhere on the site uses (its title in
 * search results, without the site's name), worked out without making the pages: the blog checks its
 * links to the docs against it.
 */
export function docsUrls() {
  const nav = parseYaml(fs.readFileSync(path.join(SOURCE, 'nav.yaml'), 'utf8'))
  const words = parseYaml(fs.readFileSync(path.join(SOURCE, 'artifacts.yaml'), 'utf8'))
  const facts = siteFacts()
  const out = new Map()
  for (const slug of nav.tabs.flatMap((t) => t.groups.flatMap((g) => g.pages))) {
    const meta = parseYaml(fs.readFileSync(path.join(SOURCE, `${slug}.md`), 'utf8').match(/^---\n([\s\S]*?)\n---/)[1])
    out.set(urlOf(slug), fillFacts(meta.seo_title ?? meta.title, facts, `${slug}.md`))
  }
  for (const { kinds } of ARTIFACTS) for (const [type] of kinds) out.set(urlOf(kindSlug(type)), words[type].title)
  for (const [t] of ALL_SUB_GUIDES) out.set(urlOf(`artifacts/${t}`), words[t].title)
  out.set(urlOf('artifacts/collaboration'), words.collaboration.title)
  for (const s of REFERENCE) for (const p of s.pages) out.set(urlOf(`reference/${p.g}`), `${p.tools}, Artifacts MCP reference`)
  return out
}

const urlOf = (slug) => (slug === 'index' ? '/docs' : `/docs/${slug.replace(/\/index$/, '')}`)
const mdUrlOf = (slug) => (slug === 'index' ? '/docs/index.md' : `${urlOf(slug)}.md`)

// ---- the layout ----

function sidebarHtml(tab, current) {
  return tab.groups.map((g) => `<div class="side-group"><p class="side-title">${escape(g.group)}</p><ul>${g.pages.map((p) => `<li><a href="${urlOf(p.slug)}"${p.slug === current ? ' class="active" aria-current="page"' : ''}>${escape(p.title)}</a></li>`).join('')}</ul></div>`).join('')
}

function tocHtml(headings) {
  if (!headings.length) return ''
  return `<nav class="toc" aria-label="On this page"><p class="toc-title">${icon('text-align-start')}On this page</p><ul>${headings.map((x) => `<li class="l${x.level}"><a href="#${x.id}">${x.code ? `<code>${escape(x.text)}</code>` : escape(x.text)}</a></li>`).join('')}</ul></nav>`
}

function pagerHtml(prev, next) {
  const box = (p, dir) => (p
    ? `<a class="pager-${dir}" href="${urlOf(p.slug)}"><span class="pager-title">${escape(p.title)}</span><span class="pager-dir">${dir === 'prev' ? `${icon('chevron-left')}Previous` : `Next${icon('chevron-right')}`}</span></a>`
    : '<span></span>')
  return prev || next ? `<nav class="pager" aria-label="Previous and next pages">${box(prev, 'prev')}${box(next, 'next')}</nav>` : ''
}

const THEME_SCRIPT = `(function(){var t;try{t=localStorage.getItem('artifacts-docs-theme')}catch(e){}var d=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=d?'dark':'light';document.documentElement.dataset.themePick=t||'system'})()`

function layout({ page, tabs, tabIndex, group, prev, next, assets, missing = false }) {
  const url = urlOf(page.slug)
  const title = page.seoTitle ?? (page.slug === 'index' ? 'Artifacts documentation' : `${page.title} | Artifacts docs`)
  const jsonLd = missing ? null : {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'TechArticle', headline: page.title, description: page.description, url: `${SITE}${url}`, inLanguage: 'en', isPartOf: { '@type': 'WebSite', name: 'Artifacts', url: SITE }, publisher: { '@type': 'Organization', name: 'Artifacts', url: SITE, logo: { '@type': 'ImageObject', url: `${SITE}/logo.png` } } },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Docs', item: `${SITE}/docs` },
        ...(page.slug === 'index' ? [] : [{ '@type': 'ListItem', position: 2, name: page.title, item: `${SITE}${url}` }]),
      ] },
    ],
  }
  const tabLinks = tabs.map((t, i) => `<a class="tab${i === tabIndex ? ' active' : ''}" href="${urlOf(t.groups[0].pages[0].slug)}">${escape(t.tab)}</a>`).join('') + '<a class="tab" href="/blog">Blog</a>'
  const copyPage = missing ? '' : `<div class="copy-page" data-md="${mdUrlOf(page.slug)}">
<button type="button" class="copy-main" data-copy-page>${icon('copy')}<span>Copy page</span></button><button type="button" class="copy-more" aria-label="More ways to read this page" aria-expanded="false" data-copy-menu>${icon('chevron-down')}</button>
<div class="copy-menu" hidden><button type="button" data-copy-page>${icon('copy')}<span><b>Copy page</b><small>Copy page as Markdown for LLMs</small></span></button><a href="${mdUrlOf(page.slug)}">${icon('file-text')}<span><b>View as Markdown</b><small>View this page as plain text</small></span></a></div>
</div>`
  return `<!doctype html>
<html lang="en" data-theme="light">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="${escape(page.description)}">
${missing ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${SITE}${url}">\n<link rel="alternate" type="text/markdown" href="${mdUrlOf(page.slug)}">`}
<link rel="alternate" type="text/plain" title="Artifacts for AI agents (llms.txt)" href="/llms.txt">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<meta property="og:site_name" content="Artifacts">
<meta property="og:type" content="article">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(page.description)}">
${missing ? '' : `<meta property="og:url" content="${SITE}${url}">`}
<meta property="og:image" content="${SITE}/og.png">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#ffffff">
<script>${THEME_SCRIPT}</script>
<link rel="preload" href="/docs/fonts/inter.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/docs/docs.css?v=${assets.css}">
<script src="/docs/docs.js?v=${assets.js}" defer></script>
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body>
<a class="skip" href="#content">Skip to content</a>
<header class="nav">
<div class="nav-left"><button type="button" class="icon-btn menu-btn" data-menu aria-label="Open navigation">${icon('menu')}</button><a class="logo" href="/" aria-label="Artifacts home">${MARK}<span>Artifacts</span></a></div>
<nav class="tabs" aria-label="Docs sections">${tabLinks}</nav>
<div class="nav-right">
<button type="button" class="icon-btn search-btn" data-search aria-label="Search the docs (⌘K)">${icon('search')}</button>
<a class="pill outline" href="${GITHUB_URL}" target="_blank" rel="noreferrer">GitHub</a>
${STATIC_SITE ? `<a class="pill primary" href="${GITHUB_QUICKSTART_URL}" target="_blank" rel="noreferrer">Self-host</a>` : `<a class="pill outline" href="/login">Log in</a>
<a class="pill primary" href="/signup">Get started</a>`}
<button type="button" class="icon-btn theme-btn" data-theme-toggle aria-label="Switch between light and dark">${icon('sun', 'i sun')}${icon('moon', 'i moon')}</button>
</div>
</header>
<div class="scrim" data-scrim></div>
<aside class="sidebar" aria-label="Docs pages">
<nav class="side-tabs" aria-label="Docs sections">${tabLinks}</nav>
${sidebarHtml(tabs[tabIndex], page.slug)}
</aside>
<div class="frame">
<main class="content" id="content">
<header class="page-head">
${group ? `<p class="eyebrow">${escape(group)}</p>` : ''}
<div class="title-row"><h1>${escape(page.title)}</h1>${copyPage}</div>
<p class="description">${escape(page.description)}</p>
</header>
<article class="prose">
${page.html}
</article>
${pagerHtml(prev, next)}
</main>
${tocHtml(page.headings)}
<footer class="foot">
<div class="foot-top">
<div class="foot-brand"><a class="logo" href="/">${MARK}<span>Artifacts</span></a><p>${escape(ENTITY_LINE)}</p></div>
<div class="foot-cols">
<div><p>Product</p><a href="/">Home</a><a href="/pricing">Pricing</a><a href="/examples">Examples</a></div>
<div><p>Resources</p><a href="/docs">Docs</a><a href="/blog">Blog</a><a href="${GITHUB_URL}" target="_blank" rel="noreferrer">GitHub</a><a href="/llms.txt">llms.txt</a></div>
<div><p>Contact</p><a href="mailto:hritvik@tryartifacts.com">hritvik@tryartifacts.com</a></div>
</div>
</div>
<div class="foot-bottom"><span>© 2026 Artifacts</span>
<div class="theme-pick" role="radiogroup" aria-label="Theme"><button type="button" role="radio" data-pick="system" aria-label="System">${icon('monitor')}</button><button type="button" role="radio" data-pick="light" aria-label="Light">${icon('sun')}</button><button type="button" role="radio" data-pick="dark" aria-label="Dark">${icon('moon')}</button></div>
</div>
</footer>
</div>
<div class="search" data-search-dialog hidden>
<div class="search-box" role="dialog" aria-modal="true" aria-label="Search the docs">
<label class="search-input">${icon('search')}<input type="search" placeholder="Search the docs…" autocomplete="off" spellcheck="false" aria-label="Search the docs"><kbd>Esc</kbd></label>
<ul class="search-results" role="listbox"></ul>
</div>
</div>
</body>
</html>
`
}

// ---- the site ----

/**
 * Every file of /docs, read fresh: the pages by their path under /docs ('index.html',
 * '<slug>/index.html', '404.html'), their Markdown ('<slug>.md'), the search index, the stylesheet
 * and script, and the fonts to copy.
 */
export async function docsSite() {
  await getHighlighter()
  const tools = serverTools()
  const values = fills(tools)
  const nav = parseYaml(fs.readFileSync(path.join(SOURCE, 'nav.yaml'), 'utf8'))
  const css = fs.readFileSync(path.join(import.meta.dirname, 'docs.css'), 'utf8')
  const js = fs.readFileSync(path.join(import.meta.dirname, 'docs.client.js'), 'utf8')
  const assets = { css: crypto.createHash('sha1').update(css).digest('hex').slice(0, 10), js: crypto.createHash('sha1').update(js).digest('hex').slice(0, 10) }

  // The reference must name every group of tools the server has.
  const listed = new Set(REFERENCE.flatMap((s) => s.pages.map((p) => p.g)))
  for (const g of tools.groups) if (!listed.has(g.group)) throw new Error(`docs: the server's tool group "${g.group}" has no page in REFERENCE (web/scripts/docs.mjs)`)

  const byGroup = new Map(tools.groups.map((g) => [g.group, g.tools]))
  const tabs = nav.tabs.map((t) => ({
    tab: t.tab,
    groups: t.groups.map((g) => ({ group: g.group, pages: g.pages.map((slug) => readPage(slug, values)) })),
  }))
  const reference = tabs.find((t) => t.tab === 'MCP reference')
  if (!reference) throw new Error('docs: nav.yaml has no "MCP reference" tab')
  for (const s of REFERENCE) reference.groups.push({ group: s.group, pages: s.pages.map((p) => referencePage(p, byGroup.get(p.g) ?? [])) })
  const artifactsTab = tabs.find((t) => t.tab === 'Artifacts')
  if (!artifactsTab) throw new Error('docs: nav.yaml has no "Artifacts" tab')
  const { team, groups } = artifactGroups(tools)
  artifactsTab.groups[0].pages.push(team)
  artifactsTab.groups.push(...groups)

  const pages = new Map()
  const markdown = new Map()
  const search = []
  tabs.forEach((tab, tabIndex) => {
    const order = tab.groups.flatMap((g) => g.pages.map((p) => ({ page: p, group: g.group })))
    order.forEach(({ page, group }, i) => {
      const file = page.slug === 'index' ? 'index.html' : `${page.slug.replace(/\/index$/, '')}/index.html`
      pages.set(file, layout({ page, tabs, tabIndex, group, prev: order[i - 1]?.page, next: order[i + 1]?.page, assets }))
      markdown.set(mdUrlOf(page.slug).replace(/^\/docs\//, ''), page.md)
      for (const s of page.search) if (s.x || s.h) search.push({ p: page.title, g: tab.tab === 'Documentation' ? group : `${tab.tab} · ${group}`, h: s.h, u: `${urlOf(page.slug)}${s.id ? `#${s.id}` : ''}`, x: s.x.slice(0, 600) })
    })
  })
  pages.set('404.html', layout({
    page: { slug: '404', title: 'Page not found', description: 'There is no docs page at this address.', html: '<p>There is no docs page at this address. Start from the <a href="/docs">introduction</a>, or search the docs.</p>', headings: [] },
    tabs, tabIndex: 0, group: null, assets, missing: true,
  }))
  const files = new Map(Object.entries(FONTS).map(([name, from]) => [`fonts/${name}`, path.join(MODULES, from)]))
  const all = tabs.flatMap((t) => t.groups.flatMap((g) => g.pages))
  // Each page's title in search results is its own: two pages under one title compete with each other.
  const titled = new Map()
  for (const p of all) {
    const t = p.seoTitle ?? (p.slug === 'index' ? 'Artifacts documentation' : `${p.title} | Artifacts docs`)
    if (titled.has(t)) throw new Error(`docs: ${urlOf(p.slug)} and ${urlOf(titled.get(t))} have the same title, "${t}"`)
    titled.set(t, p.slug)
  }
  return { pages, markdown, search: JSON.stringify(search), css, js, files, list: all.map((p) => ({ url: urlOf(p.slug), title: p.title, seoTitle: p.seoTitle ?? null, description: p.description, files: p.files ?? [], tab: tabs.find((t) => t.groups.some((g) => g.pages.includes(p))).tab })) }
}

// Run as a script (the web build): write it all into web/dist/docs.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('web/dist has no index.html: run vite build first')
  const site = await docsSite()
  fs.rmSync(OUT, { recursive: true, force: true })
  const write = (file, data) => {
    fs.mkdirSync(path.dirname(path.join(OUT, file)), { recursive: true })
    fs.writeFileSync(path.join(OUT, file), data)
  }
  for (const [file, from] of site.files) write(file, fs.readFileSync(from))
  for (const [file, html] of site.pages) write(file, withGoogleTag(html))
  for (const [file, md] of site.markdown) write(file, md)
  write('search.json', site.search)
  write('docs.css', site.css)
  write('docs.js', site.js)
  // The list of pages, for the sitemap and llms.txt (web/scripts/agent-files.mjs, blog.mjs).
  write('pages.json', JSON.stringify(site.list))
  console.log(`docs: ${site.list.length} pages written to web/dist/docs`)
}
