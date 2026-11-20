// From Sim (github.com/simstudioai/sim, apps/sim/tools/redis/hget.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations/kit.
import type { RedisHGetParams, RedisHGetResponse } from './types.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const redisHGetTool: InternalToolConfig<RedisHGetParams, RedisHGetResponse> = {
  id: 'redis_hget',
  name: 'Redis HGET',
  description: 'Get the value of a field in a hash stored at a key in Redis.',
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
      description: 'The hash key',
    },
    field: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'The field name to retrieve',
    },
  },

  operation: {
    input: (params) => ({
      url: params.url,
      command: 'HGET',
      args: [params.key, params.field],
    }),
  },

  transformResponse: async (response: Response, params?: RedisHGetParams) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'Failed to get hash field from Redis')
    }

    return {
      success: true,
      output: {
        key: params?.key ?? '',
        field: params?.field ?? '',
        value: data.result ?? null,
      },
    }
  },

  outputs: {
    key: { type: 'string', description: 'The hash key' },
    field: { type: 'string', description: 'The field that was retrieved' },
    value: {
      type: 'string',
      description: 'The field value, or null if the field or key does not exist',
      optional: true,
    },
  },
}
