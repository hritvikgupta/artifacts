import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { type PublicHead, publicSlug, withPublicHead } from '../shared/public-head.ts'
import { articleSources } from './scripts/articles.mjs'
import { blogSite, sitePagePaths } from './scripts/blog.mjs'
import { docsSite } from './scripts/docs.mjs'
import { withGoogleTag } from './scripts/google-tag.mjs'

const api = 'http://127.0.0.1:4710'

/**
 * Sim's workflow canvas (src/vendor/sim), imported by the names its own files use. Longest names first:
 * the first that matches wins.
 */
const sim = (file: string) => path.resolve(__dirname, './src/vendor/sim', file)
const SIM = {
  '@sim/workflow-renderer/workflow-type': sim('workflow-renderer/workflow-type.tsx'),
  '@sim/workflow-renderer/tile-icon-color': sim('workflow-renderer/lib/tile-icon-color.ts'),
  '@sim/workflow-renderer/formatted-text': sim('workflow-renderer/formatted-text.tsx'),
  '@sim/workflow-renderer': sim('workflow-renderer/index.ts'),
  '@sim/workflow-types': sim('workflow-types'),
  '@sim/emcn/icons': sim('emcn/icons/index.ts'),
  '@sim/emcn': sim('emcn/index.ts'),
  '@sim/utils': sim('utils'),
  '#menu-styles': sim('emcn/components/dropdown-menu/styles.ts'),
  '#chip-chrome': sim('emcn/components/chip/chrome.ts'),
  '#cn': sim('emcn/lib/cn.ts'),
}


/** A published page's link preview in its HTML (shared/public-head.ts), from the API. */
function publicPageHead(): Plugin {
  return {
    name: 'public-page-head',
    transformIndexHtml: {
      order: 'pre',
      async handler(html, ctx) {
        const slug = publicSlug(ctx.originalUrl ?? '')
        if (!slug) return html
        const head = (await fetch(`${api}/api/public/p/${slug}/head`).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as PublicHead | null
        return head ? withPublicHead(html, head) : html
      },
    },
  }
}

/**
 * The blog under /blog while developing, made from its Markdown on each request; the build writes
 * the same pages into dist (scripts/blog.mjs) and the server serves them from there.
 */
function blogPages(): Plugin {
  const TYPES: Record<string, string> = { '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp' }
  return {
    name: 'blog-pages',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const { pathname } = new URL(req.url ?? '/', 'http://localhost')
        if (pathname !== '/blog' && !pathname.startsWith('/blog/')) {
          // The site's own article-like pages (web/content/pages), such as /what-is-artifacts and /mcp/word.
          // /mcp itself goes to the API, as in production, which shows the built page to a browser.
          const own = pathname !== '/mcp' && sitePagePaths().includes(pathname.replace(/\/$/, '')) ? blogSite().sitePages.get(`${pathname.slice(1).replace(/\/$/, '')}/index.html`) : undefined
          return own ? res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(own) : next()
        }
        const site = blogSite()
        const rest = pathname.replace(/^\/blog\/?/, '').replace(/\/$/, '')
        if (rest === 'blog.css') return res.writeHead(200, { 'content-type': 'text/css' }).end(site.css)
        if (rest === 'rss.xml') return res.writeHead(200, { 'content-type': 'application/rss+xml' }).end(site.rss)
        const file = site.files.get(rest)
        if (file) return res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' }).end(fs.readFileSync(file))
        const page = site.pages.get(rest ? `${rest}/index.html` : 'index.html')
        res.writeHead(page ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(page ?? site.pages.get('404.html'))
      })
    },
  }
}

/**
 * The docs under /docs while developing; the build writes the same files into dist (scripts/docs.mjs).
 * Making them takes a third of a second, so they are made once and again only after a page, the
 * stylesheet or the script changes (a change to docs.mjs restarts the dev server, which imports it).
 */
function docsPages(): Plugin {
  const TYPES: Record<string, string> = { '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.md': 'text/markdown; charset=utf-8', '.woff2': 'font/woff2' }
  const content = path.resolve(import.meta.dirname, 'content/docs')
  const scripts = [path.resolve(import.meta.dirname, 'scripts/docs.css'), path.resolve(import.meta.dirname, 'scripts/docs.client.js')]
  /** When each source last changed: a different stamp means the docs must be made again. */
  const stamp = () => {
    const files = [...scripts, ...fs.readdirSync(content, { recursive: true, encoding: 'utf8' }).map((f) => path.join(content, f))]
    return files.map((f) => `${f}:${fs.statSync(f).mtimeMs}`).join('|')
  }
  let made: { stamp: string; site: ReturnType<typeof docsSite> } | null = null
  const docsSiteNow = () => {
    const now = stamp()
    if (made?.stamp !== now) {
      made = { stamp: now, site: docsSite() }
      // A failed make is not kept: the next request tries again.
      const failed = made
      failed.site.catch(() => { if (made === failed) made = null })
    }
    return made.site
  }
  return {
    name: 'docs-pages',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const { pathname } = new URL(req.url ?? '/', 'http://localhost')
        if (pathname !== '/docs' && !pathname.startsWith('/docs/')) return next()
        try {
          const site = await docsSiteNow()
          const rest = pathname.replace(/^\/docs\/?/, '').replace(/\/$/, '')
          const type = TYPES[path.extname(rest)]
          const text = rest === 'docs.css' ? site.css : rest === 'docs.js' ? site.js : rest === 'search.json' ? site.search : site.markdown.get(rest)
          if (text !== undefined) return res.writeHead(200, { 'content-type': type ?? 'text/plain' }).end(text)
          const file = site.files.get(rest)
          if (file) return res.writeHead(200, { 'content-type': type ?? 'application/octet-stream' }).end(fs.readFileSync(file))
          const page = site.pages.get(rest ? `${rest}/index.html` : 'index.html')
          res.writeHead(page ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(page ?? site.pages.get('404.html'))
        } catch (err) {
          next(err)
        }
      })
    },
  }
}

/**
 * The blog's article titles by slug, for the app's pages that link to articles (a role's and an
 * industry's page): `import titles from 'virtual:blog-titles'`. Read from the articles themselves, so
 * a link always shows the article's current title.
 */
function blogTitles(): Plugin {
  const id = 'virtual:blog-titles'
  return {
    name: 'blog-titles',
    resolveId: (source) => (source === id ? `\0${id}` : null),
    load(source) {
      if (source !== `\0${id}`) return null
      const articles = articleSources()
      for (const a of articles) this.addWatchFile(path.resolve(import.meta.dirname, 'content/blog', a.file))
      return `export default ${JSON.stringify(Object.fromEntries(articles.map((a) => [a.slug, a.meta.title])))}`
    },
  }
}

/** The Google tag right after <head> in the built index.html; the dev server goes without it. */
function googleTag(): Plugin {
  return { name: 'google-tag', apply: 'build', transformIndexHtml: (html) => withGoogleTag(html) }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), publicPageHead(), blogPages(), docsPages(), blogTitles(), googleTag()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@shared': path.resolve(__dirname, '../shared'),
      ...SIM,
    },
  },
  server: {
    port: 5710,
    strictPort: true,
    // The IPv4 loopback, which every client reaches (agents too); "localhost" binds only the IPv6
    // one on macOS, and a browser opening localhost falls back to this.
    host: '127.0.0.1',
    fs: { allow: ['..'] },
    proxy: {
      '/api': api,
      '/mcp': api,
      '/ws': { target: api, ws: true },
    },
  },
})
