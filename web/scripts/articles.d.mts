/** The blog's articles as written (see articles.mjs). */
export const BLOG_SOURCE: string
export function articleSources(): Array<{ file: string; slug: string; meta: Record<string, unknown> & { title: string }; body: string }>
