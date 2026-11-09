/**
 * Where the live site sends its product analytics: PostHog's US cloud, project 721575. The
 * project token is write-only (it can send events, not read them), so it is meant to sit in the
 * page's code; the browser (web/src/lib/analytics.ts) and the server (server/src/analytics.ts)
 * both send with it.
 */
export const POSTHOG_KEY = 'phc_nBKbQKN7k9zG3uCEv5PbVnM7mLiqyDbMjMBCQLu65F7i'
export const POSTHOG_HOST = 'https://us.i.posthog.com'
