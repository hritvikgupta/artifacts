// From Sim (github.com/simstudioai/sim, apps/sim/tools/redis/exists.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations/kit.
import type { RedisExistsParams, RedisExistsResponse } from './types.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const redisExistsTool: InternalToolConfig<RedisExistsParams, RedisExistsResponse> = {
  id: 'redis_exists',
  name: 'Redis EXISTS',
  description: 'Check if a key exists in Redis.',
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
      description: 'The key to check',
    },
  },

  operation: {
    input: (params) => ({
      url: params.url,
      command: 'EXISTS',
      args: [params.key],
    }),
  },

  transformResponse: async (response: Response, params?: RedisExistsParams) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'Failed to check key existence in Redis')
    }

    return {
      success: true,
      output: {
        key: params?.key ?? '',
        exists: data.result === 1,
      },
    }
  },

  outputs: {
    key: { type: 'string', description: 'The key that was checked' },
    exists: { type: 'boolean', description: 'Whether the key exists (true) or not (false)' },
  },
}
