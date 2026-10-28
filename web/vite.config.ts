import path from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { type PublicHead, publicSlug, withPublicHead } from '../shared/public-head.ts'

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

export default defineConfig({
  plugins: [react(), tailwindcss(), publicPageHead()],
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
