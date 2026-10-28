/** The /learn files learn.mjs makes (see its learnSite). */
export function learnSite(): {
  /** Pages by their path under /learn: 'index.html', '<slug>/index.html', '404.html'. */
  pages: Map<string, string>
  css: string
  /** Font file name → the file to copy. */
  fonts: Record<string, string>
  sitemap: string
  count: number
}
