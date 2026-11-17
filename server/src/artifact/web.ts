/**
 * artifact's web search, on Parallel's Search API (POST https://api.parallel.ai/v1/search), as
 * ~/personal-agent calls it: an objective and a few search queries in, ranked pages with excerpts
 * out. PARALLEL_API_KEY in server/.env.local.
 *
 * The same search two ways: `webSearch`, the AI SDK tool artifact's own agent calls, and its parts (description, input,
 * `searchWeb`), which a workflow Agent's tools on pi are made of (workflows/agent/tools/WebSearchTool.ts).
 */
import { tool } from 'ai'
import { z } from 'zod'

export const WEB_SEARCH_DESCRIPTION =
  'Search the web. Give the objective (what you need to find out, in a sentence) and 1-5 short search queries. Returns pages with their URL, title, publish date when known, and excerpts of the parts that answer the objective. Cite the pages you use.'

export const webSearchInput = z.object({
  objective: z.string().min(3).max(500).describe('What you need to find out, in a sentence.'),
  queries: z.array(z.string().min(2).max(200)).min(1).max(5).describe('Short search queries, like you would type them.'),
  include_domains: z.array(z.string()).max(10).optional().describe('Only these sites, e.g. ["apple.com"].'),
  after_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Only pages published on or after this date (YYYY-MM-DD).'),
})

export async function searchWeb({ objective, queries, include_domains, after_date }: z.infer<typeof webSearchInput>) {
  const key = process.env.PARALLEL_API_KEY
  if (!key) throw new Error('PARALLEL_API_KEY is not set in server/.env.local')
  const source_policy = { ...(include_domains?.length ? { include_domains } : {}), ...(after_date ? { after_date } : {}) }
  const res = await fetch('https://api.parallel.ai/v1/search', {
    method: 'POST',
    headers: { 'x-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({
      objective,
      search_queries: queries,
      mode: 'advanced',
      max_chars_total: 16000,
      ...(Object.keys(source_policy).length ? { advanced_settings: { source_policy } } : {}),
    }),
    signal: AbortSignal.timeout(120_000),
  })
  const data = (await res.json().catch(() => ({}))) as { results?: Array<{ url?: string; title?: string; excerpts?: string[]; publish_date?: string | null }>; error?: unknown }
  if (!res.ok) throw new Error(`Parallel search: HTTP ${res.status} ${JSON.stringify(data.error ?? '').slice(0, 300)}`)
  return {
    results: (data.results ?? [])
      .filter((r) => r.url)
      .map((r) => ({ url: r.url!, title: r.title ?? r.url!, published: r.publish_date?.slice(0, 10) ?? null, excerpts: (r.excerpts ?? []).join('\n…\n').slice(0, 3000) })),
  }
}

export const webSearch = tool({ description: WEB_SEARCH_DESCRIPTION, inputSchema: webSearchInput, execute: searchWeb })
