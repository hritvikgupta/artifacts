// From Sim (github.com/simstudioai/sim, apps/sim/tools/wikipedia/content.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations/kit. Changed: its User-Agent is Artifacts' own (kit/user-agent.ts).
import { USER_AGENT } from '../../kit/user-agent.ts'
import type { ToolConfig } from '../../kit/types.ts'
import type {
  WikipediaPageContentParams,
  WikipediaPageContentResponse,
} from './types.ts'
import { WIKIPEDIA_PAGE_CONTENT_OUTPUT_PROPERTIES } from './types.ts'

export const pageContentTool: ToolConfig<WikipediaPageContentParams, WikipediaPageContentResponse> =
  {
    id: 'wikipedia_content',
    name: 'Wikipedia Page Content',
    description: 'Get the full HTML content of a Wikipedia page.',
    version: '1.0.0',

    params: {
      pageTitle: {
        type: 'string',
        required: true,
        visibility: 'user-or-llm',
        description: 'Title of the Wikipedia page to get content for',
      },
    },

    request: {
      url: (params: WikipediaPageContentParams) => {
        const encodedTitle = encodeURIComponent(params.pageTitle.replace(/ /g, '_'))
        return `https://en.wikipedia.org/api/rest_v1/page/html/${encodedTitle}`
      },
      method: 'GET',
      headers: () => ({
        'User-Agent': USER_AGENT,
        Accept:
          'text/html; charset=utf-8; profile="https://www.mediawiki.org/wiki/Specs/HTML/2.1.0"',
      }),
    },

    transformResponse: async (response: Response) => {
      const html = await response.text()

      // Extract metadata from response headers
      const revision = response.headers.get('etag')?.match(/^"(\d+)/)?.[1] || '0'
      const timestamp = response.headers.get('last-modified') || new Date().toISOString()

      return {
        success: true,
        output: {
          content: {
            title: '', // Will be filled by the calling code
            pageid: 0, // Not available from this endpoint
            html: html,
            revision: Number.parseInt(revision, 10),
            tid: response.headers.get('etag') || '',
            timestamp: timestamp,
            content_model: 'wikitext',
            content_format: 'text/html',
          },
        },
      }
    },

    outputs: {
      content: {
        type: 'object',
        description: 'Full HTML content and metadata of the Wikipedia page',
        properties: WIKIPEDIA_PAGE_CONTENT_OUTPUT_PROPERTIES,
      },
    },
  }
