import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { type PublicHead, publicSlug, withPublicHead } from '../shared/public-head.ts'
import { blogSite } from './scripts/blog.mjs'
import { withGoogleTag } from './scripts/google-tag.mjs'

const api = 'http://127.0.0.1:4710'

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
        if (pathname !== '/blog' && !pathname.startsWith('/blog/')) return next()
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

/** The Google tag right after <head> in the built index.html; the dev server goes without it. */
function googleTag(): Plugin {
  return { name: 'google-tag', apply: 'build', transformIndexHtml: (html) => withGoogleTag(html) }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), publicPageHead(), blogPages(), googleTag()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@shared': path.resolve(__dirname, '../shared'),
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
