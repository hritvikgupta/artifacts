// From Sim (github.com/simstudioai/sim, apps/sim/tools/supabase/storage_update_bucket.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { createInternalToolOperationInput } from '../../kit/operation-input.ts'
import { SUPABASE_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import {
  STORAGE_MESSAGE_OUTPUT_PROPERTIES,
  type SupabaseStorageUpdateBucketParams,
  type SupabaseStorageUpdateBucketResponse,
} from './types.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const storageUpdateBucketTool: InternalToolConfig<
  SupabaseStorageUpdateBucketParams,
  SupabaseStorageUpdateBucketResponse
> = {
  id: 'supabase_storage_update_bucket',
  name: 'Supabase Storage Update Bucket',
  description: 'Update the configuration of an existing Supabase storage bucket',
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
      description: 'The name of the bucket to update',
    },
    isPublic: {
      type: 'boolean',
      required: false,
      visibility: 'user-or-llm',
      description:
        'Whether the bucket should be publicly accessible (leave unset to keep the current value)',
    },
    fileSizeLimit: {
      type: 'number',
      required: false,
      visibility: 'user-or-llm',
      description: 'Maximum file size in bytes (leave unset to keep the current value)',
    },
    allowedMimeTypes: {
      type: 'array',
      required: false,
      visibility: 'user-or-llm',
      description:
        'Array of allowed MIME types (e.g., ["image/png", "image/jpeg"]) — leave unset to keep the current value',
    },
    apiKey: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'Your Supabase service role secret key',
    },
  },

  operation: {
    input: createInternalToolOperationInput,
  },

  outputs: {
    message: { type: 'string', description: 'Operation status message' },
    results: {
      type: 'object',
      description: 'Update operation result',
      properties: STORAGE_MESSAGE_OUTPUT_PROPERTIES,
    },
  },
}
