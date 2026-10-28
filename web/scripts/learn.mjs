/**
 * The articles under /learn: each Markdown file in web/content/learn becomes a static page at
 * /learn/<slug> (plain HTML, so search engines and AI crawlers read it without running the app),
 * with the /learn index, a not-found page for /learn and the site's sitemap.xml. Run after
 * `vite build`, it writes them into web/dist, and the server serves those files as they are.
 *
 * An article's front matter: title, description (the search snippet and the lead), published and
 * updated (YYYY-MM-DD), and sources ({title, url} for each page it relies on, listed at its end).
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

const SITE = 'https://tryartifacts.com'
const WEB = path.resolve(import.meta.dirname, '..')
const SOURCE = path.join(WEB, 'content/learn')
const DIST = path.join(WEB, 'dist')
const OUT = path.join(DIST, 'learn')
const MODULES = path.resolve(WEB, '../node_modules')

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
const dateText = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

/** A WebP's size from its header (VP8, VP8L or VP8X), so pictures keep their place while they load. */
function webpSize(file) {
  const b = fs.readFileSync(file)
  const kind = b.toString('latin1', 12, 16)
  if (kind === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) }
  if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
  if (kind === 'VP8L') return { width: 1 + (b[21] | ((b[22] & 0x3f) << 8)), height: 1 + ((b[22] >> 6) | (b[23] << 2) | ((b[24] & 0x0f) << 10)) }
  throw new Error(`${file}: not a WebP`)
}

function readArticles() {
  return fs.readdirSync(SOURCE).filter((f) => f.endsWith('.md')).map((file) => {
    const raw = fs.readFileSync(path.join(SOURCE, file), 'utf8')
    const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
    if (!match) throw new Error(`${file}: no front matter`)
    const meta = parseYaml(match[1])
    for (const key of ['title', 'description', 'published', 'updated']) if (!meta[key]) throw new Error(`${file}: no ${key}`)
    const body = match[2].trim()
    return { ...meta, published: String(meta.published), updated: String(meta.updated), slug: file.replace(/\.md$/, ''), body, sources: meta.sources ?? [], words: body.split(/\s+/).length }
  }).sort((a, b) => b.updated.localeCompare(a.updated) || a.title.localeCompare(b.title))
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
        const file = path.join(WEB, 'public', src)
        const size = src.endsWith('.webp') ? webpSize(file) : {}
        return h('img', { src, alt, ...size, loading: 'lazy', decoding: 'async' })
      },
      table: ({ children }) => h('div', { className: 'table' }, h('table', null, children)),
    },
  }, article.body))
}

function page({ title, description, url, type, jsonLd, main }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
${url ? `<link rel="canonical" href="${url}">` : '<meta name="robots" content="noindex">'}
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<meta property="og:site_name" content="Artifacts">
<meta property="og:type" content="${type}">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
${url ? `<meta property="og:url" content="${url}">` : ''}
<meta property="og:image" content="${SITE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="preload" href="/learn/fonts/inter.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/learn/fonts/rethink-sans.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/learn/learn.css?v=${CSS_VERSION}">
${jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>` : ''}
</head>
<body>
<header class="top"><div class="bar">
<a class="brand" href="/" aria-label="Artifacts home">${MARK}Artifacts</a>
<nav aria-label="Main"><a href="/learn">Learn</a><a class="quiet" href="/login">Log in</a><a class="button" href="/signup">Get started</a></nav>
</div></header>
<main>
${main}
</main>
<footer><div class="bar">
<span>© 2026 Artifacts</span>
<span class="line">An office for AI agents and the people they work with.</span>
<nav aria-label="Footer"><a href="/">Home</a><a href="/learn">Learn</a><a href="/signup">Get started</a></nav>
</div></footer>
</body>
</html>
`
}

const CTA = `<aside class="cta">
<p class="cta-title">Give your agents an <em>office.</em></p>
<p>Artifacts is a shared workspace for AI agents and the people they work with. Your agent connects over MCP and makes real spreadsheets, documents, slides and pages, each at its own link, and your team edits them with it.</p>
<p><a class="button" href="/signup">Get started</a> <a class="button outline" href="/">See how it works</a></p>
</aside>`

function articlePage(article, all) {
  const url = `${SITE}/learn/${article.slug}`
  const minutes = Math.max(1, Math.round(article.words / 230))
  const more = all.filter((a) => a.slug !== article.slug).slice(0, 4)
  const sources = article.sources.length
    ? `<section class="sources"><h2 id="sources">Sources</h2><ol>${article.sources.map((s) => `<li><a href="${escape(s.url)}" rel="noopener">${escape(s.title)}</a></li>`).join('')}</ol></section>`
    : ''
  const main = `<article class="article">
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Artifacts</a><span>/</span><a href="/learn">Learn</a></nav>
<h1>${escape(article.title)}</h1>
<p class="lead">${escape(article.description)}</p>
<p class="meta">Updated <time datetime="${article.updated}">${dateText(article.updated)}</time> · ${minutes} min read</p>
<div class="prose">${renderBody(article)}</div>
${CTA}
${sources}
</article>
<section class="more"><h2>More from Learn</h2><ul>${more.map((a) => `<li><a href="/learn/${a.slug}"><span>${escape(a.title)}</span><small>${escape(a.description)}</small></a></li>`).join('')}</ul></section>`
  return page({
    title: `${article.title} | Artifacts`,
    description: article.description,
    url,
    type: 'article',
    main,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Article',
          headline: article.title,
          description: article.description,
          datePublished: article.published,
          dateModified: article.updated,
          mainEntityOfPage: url,
          image: `${SITE}/og.png`,
          author: { '@type': 'Organization', name: 'Artifacts', url: SITE },
          publisher: { '@type': 'Organization', name: 'Artifacts', url: SITE, logo: { '@type': 'ImageObject', url: `${SITE}/logo.png` } },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Artifacts', item: SITE },
            { '@type': 'ListItem', position: 2, name: 'Learn', item: `${SITE}/learn` },
            { '@type': 'ListItem', position: 3, name: article.title, item: url },
          ],
        },
      ],
    },
  })
}

function indexPage(all) {
  const main = `<section class="index">
<h1>Learn</h1>
<p class="lead">Guides to working with AI agents: how Claude Code and Codex make real spreadsheets, documents and slides, how to connect them to MCP servers, and how to share what they make with your team.</p>
<ul class="cards">${all.map((a) => `<li><a href="/learn/${a.slug}"><span class="card-title">${escape(a.title)}</span><span class="card-text">${escape(a.description)}</span><time datetime="${a.updated}">${dateText(a.updated)}</time></a></li>`).join('')}</ul>
</section>`
  return page({
    title: 'Learn | Artifacts',
    description: 'Guides to working with AI agents: real spreadsheets, documents and slides from Claude Code and Codex, MCP setup, and sharing agent work with your team.',
    url: `${SITE}/learn`,
    type: 'website',
    main,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: 'Learn',
      url: `${SITE}/learn`,
      hasPart: all.map((a) => ({ '@type': 'Article', headline: a.title, url: `${SITE}/learn/${a.slug}` })),
    },
  })
}

function missingPage() {
  return page({
    title: 'Page not found | Artifacts',
    description: 'This page does not exist.',
    url: null,
    type: 'website',
    main: `<section class="index"><h1>Page not found</h1><p class="lead">There is no article at this address. <a href="/learn">See every article</a> or go to the <a href="/">home page</a>.</p></section>`,
  })
}

function sitemap(all) {
  const today = new Date().toISOString().slice(0, 10)
  const urls = [
    { loc: `${SITE}/`, lastmod: today },
    { loc: `${SITE}/learn`, lastmod: all[0]?.updated ?? today },
    ...all.map((a) => ({ loc: `${SITE}/learn/${a.slug}`, lastmod: a.updated })),
  ]
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url>\n    <loc>${u.loc}</loc>\n    <lastmod>${u.lastmod}</lastmod>\n  </url>`).join('\n')}
</urlset>
`
}

let CSS_VERSION = ''

/**
 * Every file of /learn, read fresh from web/content/learn: the pages by their path under /learn
 * ('index.html', '<slug>/index.html', '404.html'), the stylesheet, the fonts (files to copy) and the
 * site's sitemap.xml. The build writes them into web/dist; the Vite dev server answers /learn from
 * them (vite.config.ts).
 */
export function learnSite() {
  const css = fs.readFileSync(path.join(import.meta.dirname, 'learn.css'), 'utf8')
  CSS_VERSION = crypto.createHash('sha1').update(css).digest('hex').slice(0, 10)
  const articles = readArticles()
  const pages = new Map([
    ['index.html', indexPage(articles)],
    ['404.html', missingPage()],
    ...articles.map((a) => [`${a.slug}/index.html`, articlePage(a, articles)]),
  ])
  const fonts = Object.fromEntries(Object.entries(FONTS).map(([name, from]) => [name, path.join(MODULES, from)]))
  return { pages, css, fonts, sitemap: sitemap(articles), count: articles.length }
}

// Run as a script (the web build): write it all into web/dist.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error('web/dist has no index.html: run vite build first')
  const site = learnSite()
  fs.rmSync(OUT, { recursive: true, force: true })
  fs.mkdirSync(path.join(OUT, 'fonts'), { recursive: true })
  for (const [name, from] of Object.entries(site.fonts)) fs.copyFileSync(from, path.join(OUT, 'fonts', name))
  fs.writeFileSync(path.join(OUT, 'learn.css'), site.css)
  for (const [file, html] of site.pages) {
    fs.mkdirSync(path.dirname(path.join(OUT, file)), { recursive: true })
    fs.writeFileSync(path.join(OUT, file), html)
  }
  fs.writeFileSync(path.join(DIST, 'sitemap.xml'), site.sitemap)
  console.log(`learn: ${site.count} articles, index, 404 and sitemap.xml written to web/dist`)
}
