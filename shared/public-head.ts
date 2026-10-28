/**
 * A published page's link preview. Slack, LinkedIn, X and messages read the page's HTML and do not
 * run its script, so /p/<slug> gets its title, description, picture and icon in the HTML itself,
 * from the API (GET /api/public/p/<slug>/head). The Vite dev server and the production server both
 * put them in with this.
 */
export type PublicHead = { title: string; site_name: string; description: string; image: string; icon: string | null; url: string | null }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** The published page's slug in a path (/p/<slug>…), or null. */
export const publicSlug = (pathname: string) => pathname.match(/^\/p\/([A-Za-z0-9_-]+)/)?.[1] ?? null

/** index.html with the page's title, icon and preview tags. */
export function withPublicHead(html: string, head: PublicHead): string {
  const meta = (attr: 'property' | 'name', key: string, value: string | null) => (value ? `<meta ${attr}="${key}" content="${esc(value)}" />` : '')
  const tags = [
    meta('name', 'description', head.description),
    meta('property', 'og:type', 'website'),
    meta('property', 'og:site_name', head.site_name),
    meta('property', 'og:title', head.title),
    meta('property', 'og:description', head.description),
    meta('property', 'og:image', head.image),
    meta('property', 'og:image:width', '1200'),
    meta('property', 'og:image:height', '630'),
    meta('property', 'og:url', head.url),
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:title', head.title),
    meta('name', 'twitter:description', head.description),
    meta('name', 'twitter:image', head.image),
  ].join('\n    ')
  let out = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(`${head.title} · ${head.site_name}`)}</title>`)
  if (head.icon) out = out.replace(/<link rel="icon"[^>]*>/, `<link rel="icon" href="${esc(head.icon)}" />`)
  return out.replace('</head>', `    ${tags}\n  </head>`)
}
