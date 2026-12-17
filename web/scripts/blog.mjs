/**
 * The blog: each Markdown file in web/content/blog becomes a static page at /blog/<slug> (plain
 * HTML, so search engines and AI crawlers read it without running the app), with the /blog index,
 * a not-found page for /blog and the site's sitemap.xml. Run after `vite build`, it writes them into
 * web/dist, and the server serves those files as they are.
 *
 * An article's front matter: title, seo_title (its title in search results, 60 characters or fewer,
 * when the page's own title with " | Artifacts" would be longer), description (the lead, and the search
 * snippet unless it has a snippet of its own, which it needs when the lead is over 160 characters),
 * category, published and updated (YYYY-MM-DD), sources ({title, url} for each page it relies on,
 * listed at its end) and related (two to four of the site's own pages it leads to: the docs, a role,
 * an industry or another article, listed under "Related in Artifacts" with each page's own name). In
 * the text, {{kinds}} and {{tools}} are the numbers of kinds of artifacts and of MCP tools
 * (facts.mjs). Its cover is web/content/blog/covers/<slug>.png, drawn by `npm run covers -w web`.
 *
 * The site's own pages outside the blog that read as articles (web/content/pages: what Artifacts is,
 * the MCP pages) are made here too, with the same layout, at the address their front matter gives.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement as h } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { parse as parseYaml } from 'yaml'
import { TEAMS } from '../src/pages/examples-data.ts'
import { CATEGORIES } from '../src/lib/roles/list.ts'
import { INDUSTRIES } from '../src/lib/roles/industries.ts'
import { ENTITY_LINE } from '../src/lib/site.ts'
import { articleSources } from './articles.mjs'
import { docsUrls } from './docs.mjs'
import { fillFacts, siteFacts } from './facts.mjs'
import { withGoogleTag } from './google-tag.mjs'
import { lastEdited } from './lastmod.mjs'

const SITE = 'https://tryartifacts.com'
const GITHUB_URL = 'https://github.com/hritvikgupta/artifacts'
const GITHUB_QUICKSTART_URL = `${GITHUB_URL}#quick-start`
const STATIC_SITE = process.env.VITE_STATIC_SITE === '1'
const WEB = path.resolve(import.meta.dirname, '..')
const SOURCE = path.join(WEB, 'content/blog')
const COVERS = path.join(SOURCE, 'covers')
const PAGES = path.join(WEB, 'content/pages')
const DIST = path.join(WEB, 'dist')
const OUT = path.join(DIST, 'blog')
const MODULES = path.resolve(WEB, '../node_modules')
const AUTHOR = 'The Artifacts team'

const FONTS = {
  'rethink-sans.woff2': '@fontsource-variable/rethink-sans/files/rethink-sans-latin-wght-normal.woff2',
  'inter.woff2': '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  'inter-italic.woff2': '@fontsource-variable/inter/files/inter-latin-wght-italic.woff2',
  'instrument-serif-italic.woff2': '@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2',
}

const MARK = renderToStaticMarkup(
  h('svg', { viewBox: '0 0 32 32', 'aria-hidden': true, className: 'mark' },
    // The same orb as FolioMark and public/favicon.svg.
    Array.from({ length: 49 }, (_, i) => [(i % 7) - 3, Math.floor(i / 7) - 3])
      .filter(([x, y]) => x * x + y * y <= 10)
      .map(([x, y]) => h('circle', { key: `${x}${y}`, cx: 16 + x * 3.3, cy: 16 + y * 3.3, r: Math.max(0.55, 1.35 * (1 - ((x + 1.5) ** 2 + (y + 1.5) ** 2) / 30) + 0.3), fill: '#3764e0' }))),
)

const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const slugOf = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const textOf = (node) => (typeof node === 'string' ? node : Array.isArray(node) ? node.map(textOf).join('') : node?.props ? textOf(node.props.children) : '')
/** A heading's words without Markdown marks, as it reads on the page. */
const plain = (md) => md.replace(/`([^`]*)`/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_]/g, '')
const dateText = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const coverUrl = (slug) => `/blog/covers/${slug}.png`

/** A WebP's size from its header (VP8, VP8L or VP8X), so pictures keep their place while they load. */
function webpSize(file) {
  const b = fs.readFileSync(file)
  const kind = b.toString('latin1', 12, 16)
  if (kind === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) }
  if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
  if (kind === 'VP8L') return { width: 1 + (b[21] | ((b[22] & 0x3f) << 8)), height: 1 + ((b[22] >> 6) | (b[23] << 2) | ((b[24] & 0x0f) << 10)) }
  throw new Error(`${file}: not a WebP`)
}

/**
 * An article's "Frequently asked questions" section as questions and answers (each ### heading and
 * the paragraphs under it), for its FAQPage structured data. The same words the page shows.
 */
function faqOf(body) {
  const section = body.split(/\n(?=## )/).find((part) => /^## Frequently asked questions/i.test(part))
  if (!section) return []
  return section.split(/\n(?=### )/).slice(1).map((part) => {
    const [first, ...rest] = part.split('\n')
    const text = rest.join('\n').trim().replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`]/g, '').replace(/\s+/g, ' ')
    return { q: plain(first.slice(4).trim()), a: text }
  }).filter((f) => f.q && f.a)
}

/** A page's title in search results: its own seo_title, or its title with the site's name when that fits; never over 60 characters. */
function searchTitle(file, title, seoTitle) {
  const shown = seoTitle ?? (title.length <= 48 ? `${title} | Artifacts` : title)
  if (shown.length > 60) throw new Error(`${file}: the title in search results is ${shown.length} characters; search results show about 60 (give it a seo_title)`)
  return shown
}

/** A Markdown text with {{kinds}} and {{tools}} filled in, its front matter's text fields too. */
function filled(file, meta, body) {
  const facts = siteFacts()
  const fill = (s) => (typeof s === 'string' ? fillFacts(s, facts, file) : s)
  return { meta: Object.fromEntries(Object.entries(meta).map(([k, v]) => [k, fill(v)])), body: fill(body) }
}

function readArticles() {
  return articleSources().map(({ file, slug, meta: raw, body: rawBody }) => {
    const { meta, body } = filled(file, raw, rawBody)
    for (const key of ['title', 'description', 'category', 'published', 'updated']) if (!meta[key]) throw new Error(`${file}: no ${key}`)
    if (!fs.existsSync(path.join(COVERS, `${slug}.png`))) throw new Error(`${file}: no cover; run npm run covers -w web`)
    // Search results show about 160 characters: a longer lead needs a snippet of its own for them.
    const snippet = meta.snippet ?? meta.description
    if (snippet.length > 160) throw new Error(`${file}: the description is ${meta.description.length} characters; add a snippet of 160 or fewer`)
    const related = meta.related ?? []
    if (related.length < 2 || related.length > 4) throw new Error(`${file}: related lists ${related.length} pages; give two to four of the site's own pages it leads to`)
    // The contents: every H2 outside code blocks.
    const toc = body.replace(/```[\s\S]*?```/g, '').split('\n').filter((l) => l.startsWith('## ')).map((l) => plain(l.slice(3).trim()))
    return { ...meta, file, pageTitle: searchTitle(file, meta.title, meta.seo_title), snippet, published: String(meta.published), updated: String(meta.updated), slug, body, toc, faq: faqOf(body), sources: meta.sources ?? [], related, words: body.split(/\s+/).length }
  }).sort((a, b) => b.updated.localeCompare(a.updated) || a.title.localeCompare(b.title))
}

/**
 * The site's own pages that read as articles (web/content/pages/*.md): front matter with title,
 * seo_title, description, snippet, path (the address, such as /what-is-artifacts), sources and related,
 * as an article has.
 */
function readSitePages() {
  if (!fs.existsSync(PAGES)) return []
  return fs.readdirSync(PAGES).filter((f) => f.endsWith('.md')).map((file) => {
    const match = fs.readFileSync(path.join(PAGES, file), 'utf8').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
    if (!match) throw new Error(`${file}: no front matter`)
    const { meta, body } = filled(file, parseYaml(match[1]), match[2].trim())
    for (const key of ['title', 'description', 'path']) if (!meta[key]) throw new Error(`pages/${file}: no ${key}`)
    if (!/^\/[a-z0-9/-]+$/.test(meta.path)) throw new Error(`pages/${file}: the path "${meta.path}" is not an address on the site`)
    const snippet = meta.snippet ?? meta.description
    if (snippet.length > 160) throw new Error(`pages/${file}: the description is ${meta.description.length} characters; add a snippet of 160 or fewer`)
    const toc = body.replace(/```[\s\S]*?```/g, '').split('\n').filter((l) => l.startsWith('## ')).map((l) => plain(l.slice(3).trim()))
    return { ...meta, file: `pages/${file}`, source: `web/content/pages/${file}`, pageTitle: searchTitle(`pages/${file}`, meta.title, meta.seo_title), snippet, body, toc, faq: faqOf(body), sources: meta.sources ?? [], related: meta.related ?? [] }
  })
}

/** The addresses of the site's own article-like pages, read from their front matter alone (for the dev server). */
export function sitePagePaths() {
  if (!fs.existsSync(PAGES)) return []
  return fs.readdirSync(PAGES).filter((f) => f.endsWith('.md')).map((f) => parseYaml(fs.readFileSync(path.join(PAGES, f), 'utf8').match(/^---\n([\s\S]*?)\n---/)[1]).path)
}

/**
 * The name each of the site's own pages goes by in a link from an article (its title in search
 * results, a role's "AI for …", an industry's heading, an article's title). An article may lead only
 * to pages that exist.
 */
function siteLinks(articles, sitePages) {
  const names = new Map(docsUrls())
  for (const c of CATEGORIES) for (const r of c.roles) names.set(`/roles/${r.slug}`, `AI for ${r.plural}`)
  for (const i of INDUSTRIES) names.set(`/industries/${i.slug}`, i.heading)
  for (const a of articles) names.set(`/blog/${a.slug}`, a.title)
  for (const p of sitePages) names.set(p.path, p.title)
  for (const page of [...articles, ...sitePages]) {
    for (const href of page.related) if (!names.has(href)) throw new Error(`${page.file}: related names ${href}, which is not one of the site's pages`)
  }
  // The articles each industry's page and its roles' pages link (web/src/lib/roles/industries.ts).
  for (const i of INDUSTRIES) for (const post of i.posts) if (!names.has(`/blog/${post}`)) throw new Error(`web/src/lib/roles/industries.ts: ${i.slug} links the article ${post}, which does not exist`)
  return names
}

/** "Related in Artifacts": the site's pages an article leads to, by their own names. */
function relatedHtml(page, names) {
  if (!page.related.length) return ''
  return `<aside class="related"><p class="related-title">Related in Artifacts</p><ul>${page.related.map((href) => `<li><a href="${escape(href)}">${escape(names.get(href))}</a></li>`).join('')}</ul></aside>`
}

/** The article's Markdown as HTML: headings with anchors, outside links opening the source, pictures with their size. */
function renderBody(article) {
  const heading = (tag) => ({ children }) => h(tag, { id: slugOf(textOf(children)) }, children)
  return renderToStaticMarkup(h(Markdown, {
    remarkPlugins: [remarkGfm],
    components: {
      h2: heading('h2'),
      h3: heading('h3'),
      a: ({ href, children }) => (/^https?:/.test(href) ? h('a', { href, rel: 'noopener' }, children) : h('a', { href }, children)),
      img: ({ src, alt }) => {
        if (!alt) throw new Error(`${article.slug}: a picture without alt text (${src})`)
        const size = src.endsWith('.webp') ? webpSize(path.join(WEB, 'public', src)) : {}
        return h('img', { src, alt, ...size, loading: 'lazy', decoding: 'async' })
      },
      table: ({ children }) => h('div', { className: 'table' }, h('table', null, children)),
    },
  }, article.body))
}

function page({ title, description, url, type, image, jsonLd, main }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
${url ? `<link rel="canonical" href="${url}">` : '<meta name="robots" content="noindex">'}
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="alternate" type="application/rss+xml" title="Artifacts blog" href="/blog/rss.xml">
<link rel="alternate" type="text/plain" title="Artifacts for AI agents (llms.txt)" href="/llms.txt">
<meta property="og:site_name" content="Artifacts">
<meta property="og:type" content="${type}">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
${url ? `<meta property="og:url" content="${url}">` : ''}
<meta property="og:image" content="${SITE}${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="preload" href="/blog/fonts/inter.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/blog/fonts/rethink-sans.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/blog/blog.css?v=${CSS_VERSION}">
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body>
<header class="top"><div class="bar">
<a class="brand" href="/" aria-label="Artifacts home">${MARK}Artifacts</a>
<nav aria-label="Main"><a href="/pricing">Pricing</a><a href="/docs">Docs</a><a href="/blog">Blog</a><a href="${GITHUB_URL}" target="_blank" rel="noreferrer">GitHub</a>${STATIC_SITE ? `<a class="button" href="${GITHUB_QUICKSTART_URL}" target="_blank" rel="noreferrer">Self-host</a>` : `<a class="quiet" href="/login">Log in</a><a class="button" href="/signup">Get started</a>`}</nav>
</div></header>
<main>
${main}
</main>
<footer><div class="bar">
<span>© 2026 Artifacts</span>
<span class="line">${escape(ENTITY_LINE)}</span>
<nav aria-label="Footer"><a href="mailto:hritvik@tryartifacts.com">hritvik@tryartifacts.com</a><a href="/">Home</a><a href="/pricing">Pricing</a><a href="/docs">Docs</a><a href="/blog">Blog</a><a href="${GITHUB_URL}" target="_blank" rel="noreferrer">GitHub</a>${STATIC_SITE ? `<a href="${GITHUB_QUICKSTART_URL}" target="_blank" rel="noreferrer">Self-host</a>` : `<a href="/signup">Get started</a>`}</nav>
</div></footer>
</body>
</html>
`
}

const CTA = `<aside class="cta">
<p class="cta-title">Give your agents an <em>office.</em></p>
<p>${escape(ENTITY_LINE.replace(/\.$/, ''))}, is a shared workspace where AI agents such as Claude Code and Codex make spreadsheets, documents and slides your team edits with them.</p>
<p><a class="button" href="${STATIC_SITE ? GITHUB_QUICKSTART_URL : '/signup'}"${STATIC_SITE ? ' target="_blank" rel="noreferrer"' : ''}>${STATIC_SITE ? 'Self-host Artifacts' : 'Try Artifacts'}</a></p>
</aside>`

const card = (a) => `<li><a href="/blog/${a.slug}"><img src="${coverUrl(a.slug)}" alt="" width="1200" height="630" loading="lazy" decoding="async"><span class="card-kicker">${escape(a.category)}</span><span class="card-title">${escape(a.title)}</span><span class="card-text">${escape(a.description)}</span><time datetime="${a.updated}">${dateText(a.updated)}</time></a></li>`

function articlePage(article, all, names) {
  const url = `${SITE}/blog/${article.slug}`
  const minutes = Math.max(1, Math.round(article.words / 230))
  const more = all.filter((a) => a.slug !== article.slug).slice(0, 3)
  const toc = article.toc.length >= 3
    ? `<nav class="toc" aria-label="On this page"><p>On this page</p><ol>${article.toc.map((t) => `<li><a href="#${slugOf(t)}">${escape(t)}</a></li>`).join('')}</ol></nav>`
    : ''
  const sources = article.sources.length
    ? `<section class="sources"><h2 id="sources">Sources</h2><ol>${article.sources.map((s) => `<li><a href="${escape(s.url)}" rel="noopener">${escape(s.title)}</a></li>`).join('')}</ol></section>`
    : ''
  const main = `<div class="post">
<header class="post-head">
<nav class="crumbs" aria-label="Breadcrumb"><a href="/blog">Blog</a><span>/</span><span>${escape(article.category)}</span></nav>
<h1>${escape(article.title)}</h1>
<p class="lead">${escape(article.description)}</p>
<p class="meta"><span>${AUTHOR}</span><span>Updated <time datetime="${article.updated}">${dateText(article.updated)}</time></span><span>${minutes} min read</span></p>
</header>
<div class="post-body">
${toc}
<article class="prose">${renderBody(article)}
${relatedHtml(article, names)}
${sources}
${CTA}
</article>
</div>
</div>
<section class="more"><h2>Keep reading</h2><ul class="cards">${more.map(card).join('')}</ul></section>`
  return page({
    title: article.pageTitle,
    description: article.snippet,
    url,
    type: 'article',
    image: coverUrl(article.slug),
    main,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'BlogPosting',
          headline: article.title,
          description: article.description,
          datePublished: article.published,
          dateModified: article.updated,
          mainEntityOfPage: url,
          image: `${SITE}${coverUrl(article.slug)}`,
          articleSection: article.category,
          wordCount: article.words,
          author: { '@type': 'Organization', name: AUTHOR, url: `${SITE}/blog` },
          publisher: { '@type': 'Organization', name: 'Artifacts', url: SITE, logo: { '@type': 'ImageObject', url: `${SITE}/logo.png` } },
          citation: article.sources.map((s) => s.url),
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Blog', item: `${SITE}/blog` },
            { '@type': 'ListItem', position: 2, name: article.title, item: url },
          ],
        },
        ...(article.faq.length
          ? [{ '@type': 'FAQPage', mainEntity: article.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }]
          : []),
      ],
    },
  })
}

/** One of the site's own pages that reads as an article (web/content/pages): the article's layout without its date, cover or byline. */
function sitePage(p, names) {
  const url = `${SITE}${p.path}`
  const toc = p.toc.length >= 3
    ? `<nav class="toc" aria-label="On this page"><p>On this page</p><ol>${p.toc.map((t) => `<li><a href="#${slugOf(t)}">${escape(t)}</a></li>`).join('')}</ol></nav>`
    : ''
  const sources = p.sources.length
    ? `<section class="sources"><h2 id="sources">Sources</h2><ol>${p.sources.map((s) => `<li><a href="${escape(s.url)}" rel="noopener">${escape(s.title)}</a></li>`).join('')}</ol></section>`
    : ''
  const crumbs = p.path.split('/').filter(Boolean).slice(0, -1)
  const main = `<div class="post">
<header class="post-head">
${crumbs.length ? `<nav class="crumbs" aria-label="Breadcrumb">${crumbs.map((c, i) => `<a href="/${crumbs.slice(0, i + 1).join('/')}">${escape(names.get(`/${crumbs.slice(0, i + 1).join('/')}`) ?? c)}</a><span>/</span>`).join('')}<span>${escape(p.title)}</span></nav>` : ''}
<h1>${escape(p.title)}</h1>
<p class="lead">${escape(p.description)}</p>
</header>
<div class="post-body">
${toc}
<article class="prose">${renderBody(p)}
${relatedHtml(p, names)}
${sources}
${CTA}
</article>
</div>
</div>`
  return page({
    title: p.pageTitle,
    description: p.snippet,
    url,
    type: 'website',
    image: '/og.png',
    main,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebPage', '@id': url, url, name: p.title, description: p.description, isPartOf: { '@id': `${SITE}/#website` }, about: { '@id': `${SITE}/#app` }, publisher: { '@id': `${SITE}/#organization` } },
        ...(p.faq.length ? [{ '@type': 'FAQPage', mainEntity: p.faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }] : []),
      ],
    },
  })
}

function indexPage(all) {
  const main = `<section class="index">
<h1>Blog</h1>
<p class="lead">Comparisons and guides for teams working with AI agents: Claude, Claude Code, Codex and ChatGPT, the tools around them, and how to share what they make.</p>
<ul class="cards">${all.map(card).join('')}</ul>
</section>`
  return page({
    title: 'Blog | Artifacts',
    description: 'Comparisons and guides for teams working with AI agents: Claude, Claude Code, Codex and ChatGPT, the tools around them, and how to share what they make.',
    url: `${SITE}/blog`,
    type: 'website',
    image: '/og.png',
    main,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Blog',
      name: 'Artifacts blog',
      url: `${SITE}/blog`,
      publisher: { '@type': 'Organization', name: 'Artifacts', url: SITE },
      blogPost: all.map((a) => ({ '@type': 'BlogPosting', headline: a.title, url: `${SITE}/blog/${a.slug}`, datePublished: a.published, dateModified: a.updated })),
    },
  })
}

function missingPage() {
  return page({
    title: 'Page not found | Artifacts',
    description: 'This page does not exist.',
    url: null,
    type: 'website',
    image: '/og.png',
    main: `<section class="index"><h1>Page not found</h1><p class="lead">There is no post at this address. <a href="/blog">See every post</a> or go to the <a href="/">home page</a>.</p></section>`,
  })
}

function rss(all) {
  const item = (a) => `<item><title>${escape(a.title)}</title><link>${SITE}/blog/${a.slug}</link><guid>${SITE}/blog/${a.slug}</guid><pubDate>${new Date(`${a.published}T12:00:00Z`).toUTCString()}</pubDate><description>${escape(a.description)}</description></item>`
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Artifacts blog</title><link>${SITE}/blog</link><description>Comparisons and guides for teams working with AI agents.</description>
${all.map(item).join('\n')}
</channel></rss>
`
}

/** The docs' pages as the docs build listed them (web/dist/docs/pages.json), or none before it has run. */
function docsPages() {
  const file = path.join(DIST, 'docs/pages.json')
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []
}

/**
 * The sitemap. Each page's <lastmod> is when it last changed: an article's `updated`, and for every
 * other page the newest commit date among the files it is made from (lastmod.mjs), so it moves only
 * when the page does. A page with no dated file (a published example, whose content lives in the
 * database) has none.
 */
function sitemap(all, sitePages) {
  const at = (...files) => lastEdited(files)
  const roleFiles = ['web/src/pages/RolePage.tsx', 'web/src/lib/roles/onet.json', 'web/src/lib/roles/seo.ts', 'web/src/lib/roles/industries.ts']
  const urls = [
    { loc: `${SITE}/`, lastmod: at('web/src/pages/LandingPage.tsx', 'web/index.html', 'web/src/lib/site.ts') },
    { loc: `${SITE}/pricing`, lastmod: at('web/src/pages/PricingPage.tsx', 'web/src/pages/pricing-data.ts') },
    { loc: `${SITE}/examples`, lastmod: at('web/src/pages/ExamplesPage.tsx', 'web/src/pages/examples-data.ts') },
    // The published page each card on /examples opens.
    ...TEAMS.flatMap((t) => t.examples).map((e) => ({ loc: `${SITE}/p/${e.slug}`, lastmod: null })),
    ...sitePages.map((p) => ({ loc: `${SITE}${p.path}`, lastmod: at(p.source) })),
    { loc: `${SITE}/roles`, lastmod: at('web/src/pages/RolesPage.tsx', 'web/src/lib/roles/list.ts') },
    // Each role's page that /roles links, made from its area's file in roles/work.
    ...CATEGORIES.flatMap((c) => c.roles.map((r) => ({ loc: `${SITE}/roles/${r.slug}`, lastmod: at(...roleFiles, `web/src/lib/roles/work/${c.id}.ts`) }))),
    // Each area's industry page.
    ...INDUSTRIES.map((i) => ({ loc: `${SITE}/industries/${i.slug}`, lastmod: at('web/src/pages/IndustryPage.tsx', 'web/src/lib/roles/industries.ts', 'web/src/lib/roles/list.ts') })),
    // The docs' pages, which web/scripts/docs.mjs lists, with the files each is made from, when it runs before this in the build.
    ...docsPages().map((d) => ({ loc: `${SITE}${d.url}`, lastmod: at(...d.files) })),
    { loc: `${SITE}/blog`, lastmod: all[0]?.updated ?? null },
    ...all.map((a) => ({ loc: `${SITE}/blog/${a.slug}`, lastmod: a.updated })),
  ]
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>\n    <loc>${u.loc}</loc>${u.lastmod ? `\n    <lastmod>${u.lastmod}</lastmod>` : ''}\n  </url>`).join('\n')}
</urlset>
`
}

let CSS_VERSION = ''

/**
 * Every file of /blog, read fresh from web/content/blog: the pages by their path under /blog
 * ('index.html', '<slug>/index.html', '404.html', 'rss.xml'), the stylesheet, the files copied as
 * they are (fonts, covers) and the site's sitemap.xml. The build writes them into web/dist; the
 * Vite dev server answers /blog from them (vite.config.ts).
 */
export function blogSite() {
  const css = fs.readFileSync(path.join(import.meta.dirname, 'blog.css'), 'utf8')
  CSS_VERSION = crypto.createHash('sha1').update(css).digest('hex').slice(0, 10)
  const articles = readArticles()
  const site = readSitePages()
  const names = siteLinks(articles, site)
  const pages = new Map([
    ['index.html', indexPage(articles)],
    ['404.html', missingPage()],
    ...articles.map((a) => [`${a.slug}/index.html`, articlePage(a, articles, names)]),
  ])
  // The site's own article-like pages, by their path under web/dist ('what-is-artifacts/index.html').
  const sitePages = new Map(site.map((p) => [`${p.path.slice(1)}/index.html`, sitePage(p, names)]))
  const files = new Map([
    ...Object.entries(FONTS).map(([name, from]) => [`fonts/${name}`, path.join(MODULES, from)]),
    ...articles.map((a) => [`covers/${a.slug}.png`, path.join(COVERS, `${a.slug}.png`)]),
  ])
  return { pages, sitePages, css, files, rss: rss(articles), sitemap: sitemap(articles, site), count: articles.length }
}

// Run as a script (the web build): write it all into web/dist.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('web/dist has no index.html: run vite build first')
  const site = blogSite()
  fs.rmSync(OUT, { recursive: true, force: true })
  const write = (file, data) => {
    fs.mkdirSync(path.dirname(path.join(OUT, file)), { recursive: true })
    fs.writeFileSync(path.join(OUT, file), data)
  }
  for (const [file, from] of site.files) write(file, fs.readFileSync(from))
  for (const [file, html] of site.pages) write(file, withGoogleTag(html))
  write('blog.css', site.css)
  write('rss.xml', site.rss)
  for (const [file, html] of site.sitePages) {
    fs.mkdirSync(path.dirname(path.join(DIST, file)), { recursive: true })
    fs.writeFileSync(path.join(DIST, file), withGoogleTag(html))
  }
  fs.writeFileSync(path.join(DIST, 'sitemap.xml'), site.sitemap)
  console.log(`blog: ${site.count} posts, index, 404, rss.xml, ${site.sitePages.size} site pages and sitemap.xml written to web/dist`)
}
