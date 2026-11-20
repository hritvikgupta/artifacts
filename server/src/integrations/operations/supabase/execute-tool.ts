// From Sim (github.com/simstudioai/sim, apps/sim/lib/internal/supabase/execute-tool.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { getValidationErrorMessage } from '../../kit/api-server.ts'
import { executeSupabaseStorageUpload } from './operations.ts'
import { executeStorageGetPublicUrlOperation } from './operations/storage-get-public-url.ts'
import { executeStorageUpdateBucketOperation } from './operations/storage-update-bucket.ts'
import { supabaseStorageUploadInputSchema } from './schema.ts'
import { executeToolOperationImplementation } from '../../kit/tool-operations-execute.ts'
import type { InternalToolOperationHandler } from '../../kit/tool-operations.ts'

export const executeSupabaseTool: InternalToolOperationHandler = async (request) => {
  request.signal?.throwIfAborted()
  if (request.toolId === 'supabase_storage_get_public_url') {
    return executeToolOperationImplementation(executeStorageGetPublicUrlOperation, request)
  }
  if (request.toolId === 'supabase_storage_update_bucket') {
    return executeToolOperationImplementation(executeStorageUpdateBucketOperation, request)
  }
  if (request.toolId !== 'supabase_storage_upload') {
    return Response.json({ error: `Unsupported Supabase tool: ${request.toolId}` }, { status: 500 })
  }
  if (!request.context.userId) {
    return Response.json({ success: false, error: 'Authentication required' }, { status: 401 })
  }

  const parsed = supabaseStorageUploadInputSchema.safeParse(request.input)
  if (!parsed.success) {
    return Response.json(
      {
        success: false,
        error: getValidationErrorMessage(parsed.error, 'Invalid request data'),
        details: parsed.error.issues,
      },
      { status: 400 }
    )
  }

  return executeSupabaseStorageUpload(parsed.data, {
    userId: request.context.userId,
    requestId: request.requestId,
    signal: request.signal,
  })
}
