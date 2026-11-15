/**
 * Sim's RSS Feed trigger (apps/sim/blocks/blocks/rss.ts, with the fields and outputs of its trigger,
 * apps/sim/triggers/rss/poller.ts). The feed is checked every minute; each new item starts a run, its
 * output the item (server/src/workflows/pollers.ts, as Sim's lib/webhooks/polling/rss.ts).
 *
 * Outputs: Sim's block lists title, link, pubDate, item and feed; its trigger adds timestamp and the
 * fields inside item and feed (written in their descriptions here, as Artifacts' outputs are one level).
 */
import type { BlockConfig } from './types.ts'

export const RssBlock: BlockConfig = {
  type: 'rss',
  name: 'RSS Feed',
  description: 'Monitor RSS feeds and trigger workflows when new items are published',
  longDescription: 'Subscribe to any RSS or Atom feed and automatically trigger your workflow when new content is published. Perfect for monitoring blogs, news sites, podcasts, and any content that publishes an RSS feed.',
  category: 'triggers',
  bgColor: '#F97316',
  icon: 'RssIcon',
  triggerAllowed: true,
  docsLink: 'https://docs.sim.ai/workflows/triggers/rss',
  canvasPresentation: { defaultTitle: 'RSS Feed' },
  subBlocks: [
    { id: 'feedUrl', title: 'Feed URL', type: 'short-input', placeholder: 'https://example.com/feed.xml', description: 'The URL of the RSS or Atom feed to monitor', required: true, mode: 'trigger' },
    {
      id: 'triggerInstructions',
      title: 'Setup Instructions',
      hideFromPreview: true,
      type: 'text',
      defaultValue: [
        'Enter the URL of any RSS or Atom feed you want to monitor',
        'The feed will be checked every minute for new items',
        'When a new item is published, your workflow will be triggered with the item data',
      ]
        .map((instruction, index) => `<div class="mb-3"><strong>${index + 1}.</strong> ${instruction}</div>`)
        .join(''),
      mode: 'trigger',
    },
  ],
  outputs: {
    title: { type: 'string', description: 'Item title' },
    link: { type: 'string', description: 'Item link' },
    pubDate: { type: 'string', description: 'Publication date' },
    item: { type: 'json', description: 'Raw item object with all fields: title, link, pubDate, guid, summary (description), content (content:encoded), contentSnippet (without HTML), author, categories, enclosure (url, type, length), isoDate' },
    feed: { type: 'json', description: 'Raw feed object with all fields: title, link, description' },
    timestamp: { type: 'string', description: 'Event timestamp' },
  },
}
