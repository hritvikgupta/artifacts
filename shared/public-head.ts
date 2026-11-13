/**
 * A published page's link preview. Slack, LinkedIn, X and messages read the page's HTML and do not
 * run its script, so /p/<slug> gets its title, description, picture and icon in the HTML itself,
 * from the API (GET /api/public/p/<slug>/head). The Vite dev server and the production server both
 * put them in with this.
 */
import { ENTITY_LINE, kindDocsPathOf } from './site.ts'

export type PublicHead = { title: string; site_name: string; description: string; image: string; icon: string | null; url: string | null; kind?: string; updated?: string }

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
  // Search engines and AI assistants: the page's own address, and what it is as structured data.
  const page = head.url
    ? {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: head.title,
        description: head.description,
        url: head.url,
        ...(head.updated ? { dateModified: head.updated } : {}),
        ...(head.kind ? { genre: head.kind } : {}),
        author: { '@type': 'Organization', name: head.site_name },
        isPartOf: { '@type': 'WebSite', name: 'Artifacts', url: new URL(head.url).origin },
      }
    : null
  const seo = page ? `<link rel="canonical" href="${esc(head.url!)}" />\n    <script type="application/ld+json">${JSON.stringify(page).replace(/</g, '\\u003c')}</script>` : ''
  let out = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(`${head.title} · ${head.site_name}`)}</title>`)
  if (head.icon) out = out.replace(/<link rel="icon"[^>]*>/, `<link rel="icon" href="${esc(head.icon)}" />`)
  // One description: the page's, in place of the app's own.
  out = out.replace(/\s*<meta name="description"[^>]*>/, '')
  // What the page is, as text, for readers that don't run its script (search engines, AI assistants);
  // the app draws over it: its title and line, what kind of artifact it is and who published it where,
  // and the docs page on that kind.
  const made = `${head.kind ? `${head.kind} published by ${head.site_name}` : `Published by ${head.site_name}`} in ${ENTITY_LINE.replace(/\.$/, '')}, where AI agents such as Claude Code and Codex make real files a team edits.`
  const more = head.kind ? `<p><a href="${kindDocsPathOf(head.kind)}">${esc(`How agents make a ${head.kind.toLowerCase()} in Artifacts`)}</a></p>` : ''
  const text = `<main><h1>${esc(head.title)}</h1><p>${esc(head.description)}</p><p>${esc(made)}</p>${more}</main>`
  out = out.replace('<div id="root"></div>', `<div id="root">${text}</div>`)
  return out.replace('</head>', `    ${tags}${seo ? `\n    ${seo}` : ''}\n  </head>`)
}
