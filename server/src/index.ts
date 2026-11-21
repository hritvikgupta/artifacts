import fs from 'node:fs'
import path from 'node:path'
import { type HttpBindings, serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { resolveActor } from './auth.ts'
import { createWsUpgrade, hocuspocus } from './collab.ts'
import { loadFonts } from './design/fonts.ts'
import { closeBrowser } from './render/browser.ts'
import { handleMcp } from './mcp/server.ts'
import { flushAnalytics } from './analytics.ts'
import { PUBLIC_URL } from './mcp/util.ts'
import { api } from './routes/index.ts'
import { startArtifact, stopArtifact } from './artifact/index.ts'
import { startSchedules } from './workflows/schedules.ts'
import { resumeInterruptedRuns } from './workflows/runs.ts'
import { startWebhooks } from './workflows/webhooks.ts'
import { startPollers } from './workflows/pollers.ts'
import { startAppTriggers } from './workflows/apps.ts'
import { sheets } from './sheets/engine.ts'
import { decks } from './slides/engine.ts'
import { words } from './words/engine.ts'
import { startGrids } from './weather/grids.ts'
import { templateOf } from './templates.ts'
import { type PublicHead, publicSlug, withPublicHead } from '../../shared/public-head.ts'

// The built-in agent's API keys (OPENROUTER_API_KEY, PARALLEL_API_KEY), kept out of the code and of git.
const ENV_FILE = path.resolve(import.meta.dirname, '../.env.local')
if (fs.existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE)

const PORT = Number(process.env.PORT ?? 4710)

const app = new Hono<{ Bindings: HttpBindings }>()
app.use('/api/*', resolveActor)
app.route('/api', api)
/** The page about the MCP server (web/content/pages/mcp.md, built to web/dist/mcp/index.html), when the web app is built. */
let mcpPage: string | null = null
// Agents reach the MCP server here (a POST, or a GET for its event stream, with their key); a browser
// opening the address that every setup guide gives gets the page about it instead.
app.all('/mcp', (c) => {
  const browser = c.req.method === 'GET' && !c.req.header('authorization') && (c.req.header('accept') ?? '').includes('text/html')
  return mcpPage && browser ? c.html(mcpPage) : handleMcp(c.req.raw)
})
app.get('/health', (c) => c.json({ ok: true }))

// In production the built web app (web/dist) is served from here: its files, and index.html for
// every other page, with a published page's link preview in its head as the Vite dev server adds it.
const WEB_DIST = path.resolve(import.meta.dirname, '../../web/dist')
/** The web app's own pages (web/src/App.tsx), besides published pages, the blog and the docs. */
const APP_PAGE = /^\/(login|signup|pricing|examples|roles|home|settings|toolkit|templates)?\/?$|^\/(s|render)\/[^/]+(\/[^/]+)?\/?$/
if (fs.existsSync(WEB_DIST)) {
  const indexHtml = fs.readFileSync(path.join(WEB_DIST, 'index.html'), 'utf8')
  const built = (file: string) => (fs.existsSync(path.join(WEB_DIST, file)) ? fs.readFileSync(path.join(WEB_DIST, file), 'utf8') : null)
  // The landing page as the build rendered it (web/scripts/prerender.mjs), so crawlers that don't run
  // JavaScript read it too, and the blog's not-found page (web/scripts/blog.mjs).
  const landingHtml = built('landing.html')
  const pricingHtml = built('pricing.html')
  const examplesHtml = built('examples.html')
  const rolesHtml = built('roles.html')
  // Each role's and each industry's page as the build rendered it (web/dist/roles/<slug>.html,
  // web/dist/industries/<slug>.html); any other /roles/<slug> or /industries/<slug> is not one.
  const pagesIn = (folder: string) => {
    const pages = new Map<string, string>()
    const dir = path.join(WEB_DIST, folder)
    for (const file of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
      if (file.endsWith('.html')) pages.set(file.slice(0, -'.html'.length), fs.readFileSync(path.join(dir, file), 'utf8'))
    }
    return pages
  }
  const rolePages = pagesIn('roles')
  const industryPages = pagesIn('industries')
  mcpPage = built('mcp/index.html')
  const blogMissing = built('blog/404.html')
  const docsMissing = built('docs/404.html')
  // Each docs page as Markdown (web/scripts/docs.mjs), for Copy page and AI assistants: read once,
  // by its address, since a static file would go out as a download.
  const docsMarkdown = new Map<string, string>()
  const readDocs = (dir: string) => {
    for (const entry of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
      const file = path.join(dir, entry.name)
      if (entry.isDirectory()) readDocs(file)
      else if (entry.name.endsWith('.md')) docsMarkdown.set(`/${path.relative(WEB_DIST, file).split(path.sep).join('/')}`, fs.readFileSync(file, 'utf8'))
    }
  }
  readDocs(path.join(WEB_DIST, 'docs'))
  if (landingHtml) app.get('/', (c) => c.html(landingHtml))
  if (pricingHtml) app.get('/pricing', (c) => c.html(pricingHtml))
  if (examplesHtml) app.get('/examples', (c) => c.html(examplesHtml))
  if (rolesHtml) app.get('/roles', (c) => c.html(rolesHtml))
  app.get('/roles/:slug', async (c, next) => {
    const html = rolePages.get(c.req.param('slug'))
    return html ? c.html(html) : next()
  })
  app.get('/industries/:slug', async (c, next) => {
    const html = industryPages.get(c.req.param('slug'))
    return html ? c.html(html) : next()
  })
  // The plans for AI agents (web/scripts/agent-files.mjs), as Markdown rather than a download.
  const pricingMd = built('pricing.md')
  if (pricingMd) app.get('/pricing.md', (c) => c.body(pricingMd, 200, { 'Content-Type': 'text/markdown; charset=utf-8' }))
  app.get('/docs/*', async (c, next) => {
    const md = docsMarkdown.get(c.req.path)
    return md ? c.body(md, 200, { 'Content-Type': 'text/markdown; charset=utf-8' }) : next()
  })
  // Built scripts and styles carry a hash of their content in their name, so browsers keep them.
  const assets = path.join(WEB_DIST, 'assets') + path.sep
  app.use('/*', serveStatic({ root: WEB_DIST, onFound: (file, c) => { if (file.startsWith(assets)) c.header('Cache-Control', 'public, max-age=31536000, immutable') } }))
  app.get('*', async (c) => {
    if (/^\/(api|mcp|ws)(\/|$)/.test(c.req.path)) return c.json({ error: 'Not found' }, 404)
    if (blogMissing && /^\/blog(\/|$)/.test(c.req.path)) return c.html(blogMissing, 404)
    if (docsMissing && /^\/docs(\/|$)/.test(c.req.path)) return c.html(docsMissing, 404)
    const slug = publicSlug(c.req.path)
    if (slug) {
      const head = (await fetch(`http://127.0.0.1:${PORT}/api/public/p/${slug}/head`).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as PublicHead | null
      // A published page that isn't there (never was, or unpublished) answers 404; the app still loads and says so.
      return head ? c.html(withPublicHead(indexHtml, head)) : c.html(indexHtml, 404)
    }
    // A template's page answers 200 when the template is there, 404 when it isn't.
    const template = /^\/templates\/([^/]+)\/?$/.exec(c.req.path)
    if (template) return c.html(indexHtml, templateOf(decodeURIComponent(template[1])) ? 200 : 404)
    // Any address that is not one of the app's pages answers 404 too (the app then goes to the home
    // page), so search engines and agents don't take a missing page for a real one.
    return c.html(indexHtml, APP_PAGE.test(c.req.path) ? 200 : 404)
  })
}

app.onError((err, c) => {
  if (err instanceof HTTPException) return err.res ? err.getResponse() : c.json({ error: err.message }, err.status)
  console.error(err)
  return c.json({ error: 'Something went wrong on the server.' }, 500)
})

// Locally only this computer reaches it; on a server HOST=0.0.0.0 lets the host's proxy in.
const server = serve({ fetch: app.fetch, port: PORT, hostname: process.env.HOST ?? '127.0.0.1' }, () => {
  console.log(`artifacts api on http://127.0.0.1:${PORT} (app ${PUBLIC_URL}, MCP ${PUBLIC_URL}/mcp)`)
})

void loadFonts()
startArtifact()
resumeInterruptedRuns()
startSchedules()
startWebhooks()
startPollers()
startAppTriggers()
startGrids()

const wsUpgrade = createWsUpgrade()
server.on('upgrade', (req, socket, head) => {
  if (req.url?.startsWith('/ws')) return wsUpgrade(req, socket, head)
  socket.destroy()
})

async function shutdown() {
  sheets.flushAll()
  decks.flushAll()
  words.flushAll()
  hocuspocus.flushPendingStores()
  await closeBrowser()
  await flushAnalytics()
  await stopArtifact()
  await new Promise((r) => setTimeout(r, 300))
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
