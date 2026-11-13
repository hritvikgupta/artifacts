/** The blog's article titles by slug (web/vite.config.ts, blogTitles). */
declare module 'virtual:blog-titles' {
  const titles: Record<string, string>
  export default titles
}
