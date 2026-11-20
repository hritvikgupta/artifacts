// From Sim (github.com/simstudioai/sim, apps/sim/tools/redis/hdel.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations/kit.
import type { RedisHDelParams, RedisHDelResponse } from './types.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const redisHDelTool: InternalToolConfig<RedisHDelParams, RedisHDelResponse> = {
  id: 'redis_hdel',
  name: 'Redis HDEL',
  description: 'Delete a field from a hash stored at a key in Redis.',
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
      description: 'The field name to delete',
    },
  },

  operation: {
    input: (params) => ({
      url: params.url,
      command: 'HDEL',
      args: [params.key, params.field],
    }),
  },

  transformResponse: async (response: Response, params?: RedisHDelParams) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'Failed to delete hash field from Redis')
    }

    return {
      success: true,
      output: {
        key: params?.key ?? '',
        field: params?.field ?? '',
        deleted: data.result ?? 0,
      },
    }
  },

  outputs: {
    key: { type: 'string', description: 'The hash key' },
    field: { type: 'string', description: 'The field that was deleted' },
    deleted: {
      type: 'number',
      description: 'Number of fields removed (1 if deleted, 0 if field did not exist)',
    },
  },
}
