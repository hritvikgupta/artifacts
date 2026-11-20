// From Sim (github.com/simstudioai/sim, apps/sim/tools/wikipedia/random.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations/kit. Changed: its User-Agent is Artifacts' own (kit/user-agent.ts).
import { USER_AGENT } from '../../kit/user-agent.ts'
import type { ToolConfig } from '../../kit/types.ts'
import type { WikipediaRandomPageResponse } from './types.ts'
import { WIKIPEDIA_RANDOM_PAGE_OUTPUT_PROPERTIES } from './types.ts'

export const randomPageTool: ToolConfig<Record<string, never>, WikipediaRandomPageResponse> = {
  id: 'wikipedia_random',
  name: 'Wikipedia Random Page',
  description: 'Get a random Wikipedia page.',
  version: '1.0.0',

  params: {},

  request: {
    url: () => {
      return 'https://en.wikipedia.org/api/rest_v1/page/random/summary'
    },
    method: 'GET',
    headers: () => ({
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    return {
      success: true,
      output: {
        randomPage: {
          type: data.type || '',
          title: data.title || '',
          displaytitle: data.displaytitle || data.title || '',
          description: data.description,
          extract: data.extract || '',
          thumbnail: data.thumbnail,
          content_urls: data.content_urls || { desktop: { page: '' }, mobile: { page: '' } },
          lang: data.lang || '',
          timestamp: data.timestamp || '',
          pageid: data.pageid || 0,
        },
      },
    }
  },

  outputs: {
    randomPage: {
      type: 'object',
      description: 'Random Wikipedia page data',
      properties: WIKIPEDIA_RANDOM_PAGE_OUTPUT_PROPERTIES,
    },
  },
}
