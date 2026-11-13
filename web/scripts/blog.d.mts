/** The addresses of the site's own article-like pages (web/content/pages). */
export function sitePagePaths(): string[]

/** The /blog files blog.mjs makes (see its blogSite). */
export function blogSite(): {
  /** Pages by their path under /blog: 'index.html', '<slug>/index.html', '404.html'. */
  pages: Map<string, string>
  /** The site's own article-like pages (web/content/pages), by their path under web/dist: 'what-is-artifacts/index.html'. */
  sitePages: Map<string, string>
  css: string
  /** Files copied as they are, by their path under /blog (fonts, covers) → the file on disk. */
  files: Map<string, string>
  rss: string
  sitemap: string
  count: number
}
