/**
 * The blog's articles as written: each Markdown file in web/content/blog with its front matter and
 * body, unchecked. The blog (blog.mjs) checks and renders them; the docs (docs.mjs) read which
 * articles point at each of their pages, to link back.
 */
import fs from 'node:fs'
import path from 'node:path'
import { parse as parseYaml } from 'yaml'

export const BLOG_SOURCE = path.resolve(import.meta.dirname, '../content/blog')

export function articleSources() {
  return fs.readdirSync(BLOG_SOURCE).filter((f) => f.endsWith('.md')).map((file) => {
    const raw = fs.readFileSync(path.join(BLOG_SOURCE, file), 'utf8')
    const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
    if (!match) throw new Error(`${file}: no front matter`)
    return { file, slug: file.replace(/\.md$/, ''), meta: parseYaml(match[1]), body: match[2].trim() }
  })
}
