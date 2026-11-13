/**
 * What the site says about Artifacts itself, in one place: the line that names it on every page (so
 * search engines and AI assistants never take it for Claude's artifacts feature), the home page's
 * title, and who makes it, for the structured data. Plain data: the app's pages, the build scripts
 * (web/scripts) and the server's published pages (public-head.ts) read it alike.
 */
export const SITE = 'https://tryartifacts.com'

/** The name with its address and what it is, word for word wherever Artifacts is first named. */
export const ENTITY_LINE = 'Artifacts (tryartifacts.com), the office for AI agents.'

/** The home page's title (also index.html's, which the build checks against this). */
export const HOME_TITLE = 'Artifacts: office suite and MCP workspace for AI agents'

/** The organization behind it, for schema.org's Organization. */
export const ORGANIZATION = {
  name: 'Artifacts',
  alternateName: ['tryartifacts', 'Artifacts by tryartifacts', 'tryartifacts.com'],
  founder: 'Hritvik Gupta',
  email: 'hritvik@tryartifacts.com',
}

/** The docs page on one kind of artifact, by its label ("Product catalog" is /docs/artifacts/product-catalog), as web/scripts/docs.mjs names it. */
export const kindDocsPathOf = (label: string) => `/docs/artifacts/${label.toLowerCase().replace(/[^a-z0-9_]+/g, '-').replace(/^-|-$/g, '')}`

/** The other names Artifacts goes by, for schema.org's SoftwareApplication. */
export const APP_ALTERNATE_NAMES = ['tryartifacts', 'Artifacts MCP server', 'tryartifacts.com']
