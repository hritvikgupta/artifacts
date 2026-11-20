// From Sim (github.com/simstudioai/sim, apps/sim/tools/redis/persist.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations/kit.
import type { RedisPersistParams, RedisPersistResponse } from './types.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const redisPersistTool: InternalToolConfig<RedisPersistParams, RedisPersistResponse> = {
  id: 'redis_persist',
  name: 'Redis PERSIST',
  description: 'Remove the expiration from a key in Redis, making it persist indefinitely.',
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
      description: 'The key to persist',
    },
  },

  operation: {
    input: (params) => ({
      url: params.url,
      command: 'PERSIST',
      args: [params.key],
    }),
  },

  transformResponse: async (response: Response, params?: RedisPersistParams) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'Failed to persist key in Redis')
    }

    return {
      success: true,
      output: {
        key: params?.key ?? '',
        result: data.result ?? 0,
      },
    }
  },

  outputs: {
    key: { type: 'string', description: 'The key that was persisted' },
    result: {
      type: 'number',
      description:
        '1 if the expiration was removed, 0 if the key does not exist or has no expiration',
    },
  },
}
