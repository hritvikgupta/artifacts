// From Sim (github.com/simstudioai/sim, apps/sim/tools/redis/rpop.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations/kit.
import type { RedisRPopParams, RedisRPopResponse } from './types.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const redisRPopTool: InternalToolConfig<RedisRPopParams, RedisRPopResponse> = {
  id: 'redis_rpop',
  name: 'Redis RPOP',
  description: 'Remove and return the last element of a list stored at a key in Redis.',
  version: '1.0.0',

  params: {
    url: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'Redis connection URL (e.g. redis://user:password@host:port)',
    },
    key: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'The list key',
    },
  },

  operation: {
    input: (params) => ({
      url: params.url,
      command: 'RPOP',
      args: [params.key],
    }),
  },

  transformResponse: async (response: Response, params?: RedisRPopParams) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'Failed to pop from list in Redis')
    }

    return {
      success: true,
      output: {
        key: params?.key ?? '',
        value: data.result ?? null,
      },
    }
  },

  outputs: {
    key: { type: 'string', description: 'The list key' },
    value: {
      type: 'string',
      description: 'The removed element, or null if the list is empty',
      optional: true,
    },
  },
}
