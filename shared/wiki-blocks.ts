/**
 * A wiki page's own blocks, beside BlockNote's: what they hold, the same in the browser (which draws
 * them, web/src/components/space/wiki) and on the server (which reads and changes them, server/src/wiki).
 */

/** Where a page's blocks are kept in its Yjs document. */
export const WIKI_FRAGMENT = 'document-store'

/**
 * Whether an address may be on a page: the web's, mail, or a file kept by this app (/api/uploads/…).
 * Never one that runs code when it is opened, such as javascript:.
 */
export function safeAddress(address: string) {
  const a = address.trim()
  if (a.startsWith('/')) return true
  try {
    return ['http:', 'https:', 'mailto:'].includes(new URL(a).protocol)
  } catch {
    return false
  }
}

/** A note set apart from the text, with a mark at its start. */
export const calloutConfig = {
  type: 'callout',
  content: 'inline',
  propSchema: { emoji: { default: '💡' } },
} as const

/** A page inside this page: a link to another wiki item. */
export const subpageConfig = {
  type: 'subpage',
  content: 'none',
  propSchema: { itemId: { default: '' } },
} as const

/**
 * Another item shown in the page (a database, a board, a calendar) or, with `link`, a row that opens
 * it. An item of another space is always a link.
 */
export const artifactConfig = {
  type: 'artifact',
  content: 'none',
  propSchema: { itemId: { default: '' }, link: { default: false } },
} as const
