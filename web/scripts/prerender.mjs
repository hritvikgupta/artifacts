/**
 * The landing page as static HTML (web/dist/landing.html): the built app opened once in headless
 * Chromium, its markup put into index.html, with the landing page's own head (canonical address,
 * link preview, structured data). The server answers / with it, so search engines and AI crawlers
 * that don't run JavaScript read the whole page; in a browser the app then renders over it as usual.
 * Runs after `vite build`.
 */
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { TYPE_LABEL } from '../src/lib/kinds.ts'
import { TEAMS } from '../src/pages/examples-data.ts'
import { PLANS } from '../src/pages/pricing-data.ts'
import { CATEGORIES } from '../src/lib/roles/list.ts'
import { WORK } from '../src/lib/roles/work/index.ts'
import { areaOf, industryOf, INDUSTRIES } from '../src/lib/roles/industries.ts'
import { ROLE_SEO } from '../src/lib/roles/seo.ts'
import { APP_ALTERNATE_NAMES, ENTITY_LINE, HOME_TITLE, ORGANIZATION } from '../src/lib/site.ts'

// Vercel's build image does not ship Chromium's NSS system libraries. The static site works without
// the prerendered landing HTML, so skip this optional step there and keep it in local/self-host builds.
if (process.env.VERCEL) {
  console.log('prerender: skipped on Vercel (Chromium system libraries unavailable)')
  process.exit(0)
}

const SITE = 'https://tryartifacts.com'
const DIST = path.resolve(import.meta.dirname, '../dist')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.wasm': 'application/wasm' }

const indexHtml = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8')

// The built files as the server gives them: a file when there is one, the app for any other page,
// and nothing from the API (so the page renders as it does for someone signed out).
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname.startsWith('/api/')) return res.writeHead(401, { 'content-type': 'application/json' }).end('{"error":"Not signed in"}')
  const file = path.join(DIST, decodeURIComponent(url.pathname))
  if (file.startsWith(DIST) && fs.existsSync(file) && fs.statSync(file).isFile()) {
    return res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(fs.readFileSync(file))
  }
  res.writeHead(200, { 'content-type': 'text/html' }).end(indexHtml)
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const origin = `http://127.0.0.1:${server.address().port}`

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  // The build opening the page is not a visit: the Google tag's script never loads here.
  await page.route('https://www.googletagmanager.com/**', (route) => route.abort())
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.goto(`${origin}/`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1500)
  if (errors.length) throw new Error(`the landing page threw while rendering:\n${errors.join('\n')}`)

  const { html, faq } = await page.evaluate(() => {
    const root = document.getElementById('root').cloneNode(true)
    // Inert parts are pictures of other pages (the brand previews): their headings and links are
    // not the landing page's, so they become plain text in the copy crawlers read.
    for (const picture of root.querySelectorAll('[inert]')) {
      for (const el of picture.querySelectorAll('h1, h2, h3, h4, h5, h6, a')) {
        const plain = document.createElement(el.tagName === 'A' ? 'span' : 'div')
        for (const { name, value } of el.attributes) if (!['href', 'target', 'rel'].includes(name)) plain.setAttribute(name, value)
        plain.append(...el.childNodes)
        el.replaceWith(plain)
      }
    }
    const faq = [...document.querySelectorAll('#faq [data-slot=accordion-item]')].map((item) => ({
      q: item.querySelector('[data-slot=accordion-trigger]')?.textContent.trim(),
      a: item.querySelector('[data-slot=accordion-content]')?.textContent.trim(),
    }))
    return { html: root.innerHTML, faq }
  })
  if (!html.includes('<h1')) throw new Error('the rendered landing page has no heading')
  if (!faq.length || faq.some((f) => !f.q || !f.a)) throw new Error(`the FAQ did not render with its answers: ${JSON.stringify(faq)}`)

  const title = await page.title()
  // index.html's title is what crawlers see first; the landing page sets the same one once it runs.
  if (title !== HOME_TITLE || !indexHtml.includes(`<title>${HOME_TITLE}</title>`)) throw new Error(`the home page's title is "${title}"; index.html and LandingPage.tsx must both use HOME_TITLE (web/src/lib/site.ts)`)
  const application = {
    '@type': 'SoftwareApplication',
    '@id': `${SITE}/#app`,
    name: 'Artifacts',
    alternateName: APP_ALTERNATE_NAMES,
    url: SITE,
    applicationCategory: 'BusinessApplication',
    applicationSubCategory: 'MCP server',
    operatingSystem: 'Web',
    softwareHelp: { '@type': 'CreativeWork', name: 'Artifacts documentation', url: `${SITE}/docs` },
    description: 'An office for AI agents: Claude Code, Codex and other MCP agents publish spreadsheets, documents, slides, dashboards, reports and more to one link, where people and agents edit, comment and chat live.',
    featureList: Object.values(TYPE_LABEL),
    // Only the plan anyone can start on today; the paid plans are not on sale yet.
    offers: PLANS.filter((p) => p.live).map((p) => ({ '@type': 'Offer', name: p.name, price: String(p.price), priceCurrency: 'USD', url: `${SITE}/pricing` })),
    publisher: { '@id': `${SITE}/#organization` },
  }
  const description = indexHtml.match(/<meta name="description" content="([^"]*)"/)?.[1]
  if (!description) throw new Error('index.html has no description')
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${SITE}/#organization`,
        name: ORGANIZATION.name,
        alternateName: ORGANIZATION.alternateName,
        description: ENTITY_LINE,
        url: SITE,
        logo: `${SITE}/logo.png`,
        email: ORGANIZATION.email,
        founder: { '@type': 'Person', name: ORGANIZATION.founder },
      },
      { '@type': 'WebSite', '@id': `${SITE}/#website`, name: 'Artifacts', url: SITE, publisher: { '@id': `${SITE}/#organization` } },
      application,
      { '@type': 'FAQPage', mainEntity: faq.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
    ],
  }
  const head = [
    `<link rel="canonical" href="${SITE}/" />`,
    '<meta property="og:site_name" content="Artifacts" />',
    '<meta property="og:type" content="website" />',
    `<meta property="og:url" content="${SITE}/" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:image" content="${SITE}/og.png" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`,
  ].join('\n    ')

  if (!indexHtml.includes('<div id="root"></div>') || !indexHtml.includes('</head>')) throw new Error('index.html is not the shape prerender expects')
  const landing = indexHtml.replace('</head>', `  ${head}\n  </head>`).replace('<div id="root"></div>', () => `<div id="root">${html}</div>`)
  fs.writeFileSync(path.join(DIST, 'landing.html'), landing)
  console.log(`prerender: landing.html written (${Math.round(landing.length / 1024)} KB, ${faq.length} questions)`)

  // The pricing page the same way (served for /pricing), with its own title, description and address.
  await page.goto(`${origin}/pricing`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1000)
  if (errors.length) throw new Error(`the pricing page threw while rendering:\n${errors.join('\n')}`)
  const pricingBody = await page.evaluate(() => document.getElementById('root').innerHTML)
  if (!pricingBody.includes('<h1')) throw new Error('the rendered pricing page has no heading')
  const pricingTitle = await page.title()
  // Under 160 characters, so search results show all of it; the numbers come from the page's own plans.
  const [free, starter, team] = PLANS
  const pricingDescription = `Artifacts pricing: ${free.name} for ${free.members} with all ${Object.keys(TYPE_LABEL).length} artifact types. ${starter.name} ($${starter.price}/month) and ${team.name} ($${team.price}/month) are coming soon.`
  if (pricingDescription.length > 160) throw new Error(`the pricing description is ${pricingDescription.length} characters`)
  const pricingLd = { '@context': 'https://schema.org', '@graph': [{ '@type': 'WebPage', '@id': `${SITE}/pricing`, url: `${SITE}/pricing`, name: pricingTitle, description: pricingDescription, about: { '@id': `${SITE}/#app` } }, application] }
  const pricingHead = [
    `<link rel="canonical" href="${SITE}/pricing" />`,
    '<meta property="og:site_name" content="Artifacts" />',
    '<meta property="og:type" content="website" />',
    `<meta property="og:url" content="${SITE}/pricing" />`,
    `<meta property="og:title" content="${pricingTitle}" />`,
    `<meta property="og:description" content="${pricingDescription}" />`,
    `<meta property="og:image" content="${SITE}/og.png" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    '<link rel="alternate" type="text/markdown" href="/pricing.md" title="Pricing in Markdown" />',
    `<script type="application/ld+json">${JSON.stringify(pricingLd).replace(/</g, '\\u003c')}</script>`,
  ].join('\n    ')
  const pricing = indexHtml
    .replace(/<title>[^<]*<\/title>/, `<title>${pricingTitle}</title>`)
    .replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${pricingDescription}" />`)
    .replace('</head>', `  ${pricingHead}\n  </head>`)
    .replace('<div id="root"></div>', () => `<div id="root">${pricingBody}</div>`)
  fs.writeFileSync(path.join(DIST, 'pricing.html'), pricing)
  console.log(`prerender: pricing.html written (${Math.round(pricing.length / 1024)} KB)`)

  // The examples page the same way (served for /examples): every card and its link in the HTML, and
  // the list of example pages as structured data.
  await page.goto(`${origin}/examples`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(1000)
  if (errors.length) throw new Error(`the examples page threw while rendering:\n${errors.join('\n')}`)
  const examplesBody = await page.evaluate(() => document.getElementById('root').innerHTML)
  if (!examplesBody.includes('<h1')) throw new Error('the rendered examples page has no heading')
  const examples = TEAMS.flatMap((t) => t.examples)
  for (const e of examples) if (!examplesBody.includes(`/p/${e.slug}`)) throw new Error(`the examples page does not link ${e.slug}`)
  const examplesTitle = `Examples: ${examples.length} Real Pages Made by AI Agents | Artifacts`
  const examplesDescription = `${examples.length} real pages AI agents made and published with Artifacts: a spreadsheet, dashboard, deck, CRM, roadmap, map and more, for a made-up company.`
  if (examplesDescription.length > 160) throw new Error(`the examples description is ${examplesDescription.length} characters`)
  const examplesLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    '@id': `${SITE}/examples`,
    url: `${SITE}/examples`,
    name: examplesTitle,
    description: examplesDescription,
    isPartOf: { '@id': `${SITE}/#website` },
    mainEntity: { '@type': 'ItemList', itemListElement: examples.map((e, i) => ({ '@type': 'ListItem', position: i + 1, name: e.title, description: e.line, url: `${SITE}/p/${e.slug}` })) },
  }
  const examplesHead = [
    `<link rel="canonical" href="${SITE}/examples" />`,
    '<meta property="og:site_name" content="Artifacts" />',
    '<meta property="og:type" content="website" />',
    `<meta property="og:url" content="${SITE}/examples" />`,
    `<meta property="og:title" content="${examplesTitle}" />`,
    `<meta property="og:description" content="${examplesDescription}" />`,
    `<meta property="og:image" content="${SITE}/og.png" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta name="twitter:card" content="summary_large_image" />',
    `<script type="application/ld+json">${JSON.stringify(examplesLd).replace(/</g, '\\u003c')}</script>`,
  ].join('\n    ')
  const examplesHtml = indexHtml
    .replace(/<title>[^<]*<\/title>/, `<title>${examplesTitle}</title>`)
    .replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${examplesDescription}" />`)
    .replace('</head>', `  ${examplesHead}\n  </head>`)
    .replace('<div id="root"></div>', () => `<div id="root">${examplesBody}</div>`)
  fs.writeFileSync(path.join(DIST, 'examples.html'), examplesHtml)
  console.log(`prerender: examples.html written (${Math.round(examplesHtml.length / 1024)} KB, ${examples.length} examples)`)

  // /roles and every role's page the same way (served for /roles and /roles/<slug>). After the first
  // page loads, each role opens in the same page as the app's own links do, which is much quicker.
  const roles = CATEGORIES.flatMap((c) => c.roles.map((r) => ({ ...r, category: c })))
  const staticPage = ({ url, title, description, body, ld }) => {
    if (description.length > 160) throw new Error(`${url}: the description is ${description.length} characters`)
    if (!body.includes('<h1')) throw new Error(`${url}: the rendered page has no heading`)
    const head = [
      `<link rel="canonical" href="${SITE}${url}" />`,
      '<meta property="og:site_name" content="Artifacts" />',
      '<meta property="og:type" content="website" />',
      `<meta property="og:url" content="${SITE}${url}" />`,
      `<meta property="og:title" content="${title}" />`,
      `<meta property="og:description" content="${description}" />`,
      `<meta property="og:image" content="${SITE}/og.png" />`,
      '<meta property="og:image:width" content="1200" />',
      '<meta property="og:image:height" content="630" />',
      '<meta name="twitter:card" content="summary_large_image" />',
      `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
    ].join('\n    ')
    return indexHtml
      .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
      .replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${description}" />`)
      .replace('</head>', `  ${head}\n  </head>`)
      .replace('<div id="root"></div>', () => `<div id="root">${body}</div>`)
  }
  const escape = (text) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

  await page.goto(`${origin}/roles`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  if (errors.length) throw new Error(`the roles page threw while rendering:\n${errors.join('\n')}`)
  const rolesBody = await page.evaluate(() => document.getElementById('root').innerHTML)
  for (const r of roles) if (!rolesBody.includes(`/roles/${r.slug}"`)) throw new Error(`the roles page does not link ${r.slug}`)
  const rolesPageTitle = await page.title()
  const rolesDescription = `${roles.length} roles in ${CATEGORIES.length} areas, from accounting to the public sector: what to ask an AI agent for in each, what it makes, and the tasks it's for.`
  fs.writeFileSync(
    path.join(DIST, 'roles.html'),
    staticPage({
      url: '/roles',
      title: rolesPageTitle,
      description: rolesDescription,
      body: rolesBody,
      ld: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        '@id': `${SITE}/roles`,
        url: `${SITE}/roles`,
        name: rolesPageTitle,
        description: rolesDescription,
        isPartOf: { '@id': `${SITE}/#website` },
        mainEntity: { '@type': 'ItemList', itemListElement: roles.map((r, i) => ({ '@type': 'ListItem', position: i + 1, name: r.name, url: `${SITE}/roles/${r.slug}` })) },
      },
    }),
  )

  fs.mkdirSync(path.join(DIST, 'roles'), { recursive: true })
  for (const [i, r] of roles.entries()) {
    const url = `/roles/${r.slug}`
    if (i === 0) await page.goto(`${origin}${url}`, { waitUntil: 'networkidle' })
    else await page.evaluate((to) => (history.pushState({}, '', to), dispatchEvent(new PopStateEvent('popstate'))), url)
    // The role's own title when it has one (ROLE_SEO), else the general one, which names its people.
    const expected = ROLE_SEO[r.slug]?.title ?? r.plural
    await page.waitForFunction(([slug, words]) => document.querySelector('main [data-role]')?.getAttribute('data-role') === slug && document.title.toLowerCase().includes(words.toLowerCase()), [r.slug, expected], { timeout: 15000 })
    if (errors.length) throw new Error(`${url} threw while rendering:\n${errors.join('\n')}`)
    const body = await page.evaluate(() => document.getElementById('root').innerHTML)
    const title = escape(await page.title())
    // What you give the agent (the first sentence of the page's lede), when it fits; otherwise the general line.
    const give = WORK[r.slug].lede.split('. ')[0]
    const seo = ROLE_SEO[r.slug]
    const description = escape(seo?.description ?? [`AI for ${r.plural} in Artifacts. ${give}.`, `AI for ${r.plural} in Artifacts: what to ask your agent for, and what it makes for the role's tasks.`].find((d) => d.length <= 160))
    if (seo) {
      // The questions the page shows, answered there, as FAQPage data.
      const shown = await page.evaluate(() => [...document.querySelectorAll('#faq [data-slot=accordion-trigger]')].map((t) => t.textContent.trim()))
      if (shown.join('|') !== seo.faq.map(([q]) => q).join('|')) throw new Error(`${url}: the page shows the questions ${JSON.stringify(shown)}, not its FAQ`)
    }
    const hub = industryOf(r.category.id)
    fs.writeFileSync(
      path.join(DIST, 'roles', `${r.slug}.html`),
      staticPage({
        url,
        title,
        description,
        body,
        ld: {
          '@context': 'https://schema.org',
          '@graph': [
            { '@type': 'WebPage', '@id': `${SITE}${url}`, url: `${SITE}${url}`, name: title, description, isPartOf: { '@id': `${SITE}/#website` }, about: { '@type': 'Occupation', name: r.name, occupationalCategory: r.code } },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Roles', item: `${SITE}/roles` },
                { '@type': 'ListItem', position: 2, name: r.category.name, item: `${SITE}/industries/${hub.slug}` },
                { '@type': 'ListItem', position: 3, name: r.name, item: `${SITE}${url}` },
              ],
            },
            ...(seo ? [{ '@type': 'FAQPage', mainEntity: seo.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) }] : []),
          ],
        },
      }),
    )
  }
  console.log(`prerender: roles.html and ${roles.length} role pages written`)

  // Each area of work's industry page the same way (served for /industries/<slug>).
  fs.mkdirSync(path.join(DIST, 'industries'), { recursive: true })
  for (const i of INDUSTRIES) {
    const url = `/industries/${i.slug}`
    const area = areaOf(i)
    if (i.title.length > 60) throw new Error(`${url}: the title is ${i.title.length} characters; search results show about 60`)
    await page.evaluate((to) => (history.pushState({}, '', to), dispatchEvent(new PopStateEvent('popstate'))), url)
    await page.waitForFunction(([slug, title]) => document.querySelector('main [data-industry]')?.getAttribute('data-industry') === slug && document.title === title, [i.slug, i.title], { timeout: 15000 })
    if (errors.length) throw new Error(`${url} threw while rendering:\n${errors.join('\n')}`)
    const body = await page.evaluate(() => document.getElementById('root').innerHTML)
    for (const r of area.roles) if (!body.includes(`/roles/${r.slug}"`)) throw new Error(`${url} does not link the role ${r.slug}`)
    fs.writeFileSync(
      path.join(DIST, 'industries', `${i.slug}.html`),
      staticPage({
        url,
        title: escape(i.title),
        description: escape(i.description),
        body,
        ld: {
          '@context': 'https://schema.org',
          '@graph': [
            { '@type': 'CollectionPage', '@id': `${SITE}${url}`, url: `${SITE}${url}`, name: i.title, description: i.description, isPartOf: { '@id': `${SITE}/#website` }, mainEntity: { '@type': 'ItemList', itemListElement: area.roles.map((r, n) => ({ '@type': 'ListItem', position: n + 1, name: r.name, url: `${SITE}/roles/${r.slug}` })) } },
            { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Roles', item: `${SITE}/roles` }, { '@type': 'ListItem', position: 2, name: area.name, item: `${SITE}${url}` }] },
          ],
        },
      }),
    )
  }
  console.log(`prerender: ${INDUSTRIES.length} industry pages written`)
} finally {
  await browser.close()
  server.close()
}
