/** The /docs files docs.mjs makes (see its docsSite). */
export function docsSite(): Promise<{
  /** Pages by their path under /docs: 'index.html', '<slug>/index.html', '404.html'. */
  pages: Map<string, string>
  /** Each page's Markdown, by its path under /docs: 'index.md', '<slug>.md'. */
  markdown: Map<string, string>
  /** The search index, as JSON. */
  search: string
  css: string
  js: string
  /** Files copied as they are, by their path under /docs (the fonts) → the file on disk. */
  files: Map<string, string>
  list: Array<{ url: string; title: string; description: string; tab: string }>
}>
