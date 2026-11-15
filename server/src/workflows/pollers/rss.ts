/**
 * Sim's RSS polling handler (apps/sim/lib/webhooks/polling/rss.ts): the feed fetched with its last
 * ETag and Last-Modified (a 304 is nothing new), parsed by rss-parser, and each item not seen before
 * (by guid, else link, else title and date; the last 500 kept) and published after the trigger was set
 * up becomes a run, newest first, at most 25 a poll. The run's input is Sim's payload.
 */
import Parser from 'rss-parser'
import { fetchPublic, PollFetchError, type Poller, retryAfterMs } from '../pollers.ts'

const MAX_GUIDS_TO_TRACK = 500
const MAX_RSS_FEED_BYTES = 10 * 1024 * 1024
const MAX_ITEMS_PER_POLL = 25
const HEADERS = { 'User-Agent': 'Artifacts/1.0 RSS Poller', Accept: 'application/rss+xml, application/xml, text/xml, */*' }

type RssItem = { title?: string; link?: string; pubDate?: string; guid?: string; description?: string; content?: string; contentSnippet?: string; author?: string; creator?: string; categories?: string[]; enclosure?: { url: string; type?: string; length?: string | number }; isoDate?: string }
type RssState = { lastCheckedTimestamp?: string; lastSeenGuids?: string[]; etag?: string; lastModified?: string }

const parser = new Parser({ timeout: 30000, headers: { 'User-Agent': HEADERS['User-Agent'] } })

/** Sim's getRssItemGuid. */
const guidOf = (item: RssItem) => item.guid || item.link || (item.title && item.pubDate ? `${item.title}-${item.pubDate}` : '')

export const rssPoller: Poller = {
  async poll(config, rawState, since) {
    const state = rawState as RssState
    const feedUrl = typeof config.feedUrl === 'string' ? config.feedUrl.trim() : ''
    if (!feedUrl) throw new Error('The RSS Feed trigger has no Feed URL.')
    const headers: Record<string, string> = { ...HEADERS }
    if (state.etag) headers['If-None-Match'] = state.etag
    if (state.lastModified) headers['If-Modified-Since'] = state.lastModified
    const res = await fetchPublic(feedUrl, { headers, maxBytes: MAX_RSS_FEED_BYTES, timeoutMs: 30000 })
    const at = new Date().toISOString()
    const keep = (newGuids: string[], etag?: string, lastModified?: string): RssState => ({
      lastCheckedTimestamp: at,
      lastSeenGuids: [...newGuids, ...(state.lastSeenGuids ?? [])].slice(0, MAX_GUIDS_TO_TRACK),
      ...(etag !== undefined ? { etag } : state.etag ? { etag: state.etag } : {}),
      ...(lastModified !== undefined ? { lastModified } : state.lastModified ? { lastModified: state.lastModified } : {}),
    })
    if (res.status === 304) return { events: [], state: keep([], res.headers.get('etag') ?? state.etag, res.headers.get('last-modified') ?? state.lastModified) }
    if (res.status < 200 || res.status >= 300)
      throw new PollFetchError(`Failed to fetch RSS feed: ${res.status}`, res.status, res.status === 429 || res.status === 503 ? retryAfterMs(res.headers.get('retry-after')) : null)

    const feed = await parser.parseString(res.text)
    const etag = res.headers.get('etag') ?? undefined
    const lastModified = res.headers.get('last-modified') ?? undefined
    const seen = new Set(state.lastSeenGuids ?? [])
    const items = ((feed.items ?? []) as RssItem[])
      .filter((item) => {
        const guid = guidOf(item)
        if (guid && seen.has(guid)) return false
        // Sim: only the moment the trigger was set up excludes history, never the last poll.
        if (item.isoDate && new Date(item.isoDate).getTime() <= since) return false
        return true
      })
      .sort((a, b) => (b.isoDate ? Date.parse(b.isoDate) : 0) - (a.isoDate ? Date.parse(a.isoDate) : 0))
      .slice(0, MAX_ITEMS_PER_POLL)
    const events = items
      .filter((item) => guidOf(item))
      .map((item) => ({
        key: guidOf(item),
        payload: {
          title: item.title,
          link: item.link,
          pubDate: item.pubDate,
          item: { title: item.title, link: item.link, pubDate: item.pubDate, guid: item.guid, description: item.description, content: item.content, contentSnippet: item.contentSnippet, author: item.author || item.creator, categories: item.categories, enclosure: item.enclosure, isoDate: item.isoDate },
          feed: { title: feed.title, link: feed.link, description: feed.description },
          timestamp: new Date().toISOString(),
        },
      }))
    return { events, state: keep(items.map(guidOf).filter(Boolean), etag, lastModified) }
  },
}
