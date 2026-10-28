import fs from 'node:fs'
import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { type PublicHead, publicSlug, withPublicHead } from '../shared/public-head.ts'
import { learnSite } from './scripts/learn.mjs'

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
 * The articles under /learn while developing, made from their Markdown on each request; the build
 * writes the same pages into dist (scripts/learn.mjs) and the server serves them from there.
 */
function learnPages(): Plugin {
  return {
    name: 'learn-pages',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const { pathname } = new URL(req.url ?? '/', 'http://localhost')
        if (pathname !== '/learn' && !pathname.startsWith('/learn/')) return next()
        const site = learnSite()
        const rest = pathname.replace(/^\/learn\/?/, '').replace(/\/$/, '')
        if (rest === 'learn.css') return res.writeHead(200, { 'content-type': 'text/css' }).end(site.css)
        const font = rest.startsWith('fonts/') ? site.fonts[rest.slice('fonts/'.length)] : null
        if (font) return res.writeHead(200, { 'content-type': 'font/woff2' }).end(fs.readFileSync(font))
        const page = site.pages.get(rest ? `${rest}/index.html` : 'index.html')
        res.writeHead(page ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(page ?? site.pages.get('404.html'))
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), publicPageHead(), learnPages()],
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
