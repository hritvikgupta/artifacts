// From Sim (github.com/simstudioai/sim, apps/sim/tools/supabase/storage_delete_bucket.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { SUPABASE_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import {
  STORAGE_MESSAGE_OUTPUT_PROPERTIES,
  type SupabaseStorageDeleteBucketParams,
  type SupabaseStorageDeleteBucketResponse,
} from './types.ts'
import { encodeStorageSegment, supabaseBaseUrl } from './utils.ts'
import type { ToolConfig } from '../../kit/types.ts'

export const storageDeleteBucketTool: ToolConfig<
  SupabaseStorageDeleteBucketParams,
  SupabaseStorageDeleteBucketResponse
> = {
  id: 'supabase_storage_delete_bucket',
  name: 'Supabase Storage Delete Bucket',
  description: 'Delete a storage bucket in Supabase',
  version: '1.0.0',
  oauth: SUPABASE_CREDENTIAL_OAUTH,

  params: {
    projectId: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'Your Supabase project ID (e.g., jdrkgepadsdopsntdlom)',
    },
    bucket: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'The name of the bucket to delete',
    },
    apiKey: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'Your Supabase service role secret key',
    },
  },

  request: {
    url: (params) => {
      return `${supabaseBaseUrl(params.projectId)}/storage/v1/bucket/${encodeStorageSegment(params.bucket)}`
    },
    method: 'DELETE',
    headers: (params) => ({
      apikey: params.apiKey,
      Authorization: `Bearer ${params.apiKey}`,
    }),
  },

  transformResponse: async (response: Response) => {
    let data
    try {
      data = await response.json()
    } catch (parseError) {
      throw new Error(`Failed to parse Supabase storage delete bucket response: ${parseError}`)
    }

    return {
      success: true,
      output: {
        message: 'Successfully deleted storage bucket',
        results: data,
      },
      error: undefined,
    }
  },

  outputs: {
    message: { type: 'string', description: 'Operation status message' },
    results: {
      type: 'object',
      description: 'Delete operation result',
      properties: STORAGE_MESSAGE_OUTPUT_PROPERTIES,
    },
  },
}
