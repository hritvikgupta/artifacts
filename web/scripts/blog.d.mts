/** The /blog files blog.mjs makes (see its blogSite). */
export function blogSite(): {
  /** Pages by their path under /blog: 'index.html', '<slug>/index.html', '404.html'. */
  pages: Map<string, string>
  css: string
  /** Files copied as they are, by their path under /blog (fonts, covers) → the file on disk. */
  files: Map<string, string>
  rss: string
  sitemap: string
  count: number
}
