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
  const description = indexHtml.match(/<meta name="description" content="([^"]*)"/)?.[1]
  if (!description) throw new Error('index.html has no description')
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', '@id': `${SITE}/#organization`, name: 'Artifacts', url: SITE, logo: `${SITE}/logo.png` },
      { '@type': 'WebSite', '@id': `${SITE}/#website`, name: 'Artifacts', url: SITE, publisher: { '@id': `${SITE}/#organization` } },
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
  const pricingDescription = 'Artifacts pricing: Free, for 1 member with all 23 artifact types; Starter, $10 a month for 2 team members and 50 artifacts a month; Team, $30 a month for up to 10 team members and unlimited artifacts. Starter and Team are coming soon.'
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
  ].join('\n    ')
  const pricing = indexHtml
    .replace(/<title>[^<]*<\/title>/, `<title>${pricingTitle}</title>`)
    .replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${pricingDescription}" />`)
    .replace('</head>', `  ${pricingHead}\n  </head>`)
    .replace('<div id="root"></div>', () => `<div id="root">${pricingBody}</div>`)
  fs.writeFileSync(path.join(DIST, 'pricing.html'), pricing)
  console.log(`prerender: pricing.html written (${Math.round(pricing.length / 1024)} KB)`)
} finally {
  await browser.close()
  server.close()
}
