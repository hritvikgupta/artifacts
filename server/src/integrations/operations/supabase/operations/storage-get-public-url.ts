// From Sim (github.com/simstudioai/sim, apps/sim/lib/internal/supabase/operations/storage-get-public-url.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type { InternalToolOperationImplementation } from '../../../kit/tool-operations.ts'
import type { SupabaseStorageGetPublicUrlParams } from '../../../tools/supabase/types.ts'
import { encodeStoragePath, encodeStorageSegment, supabaseBaseUrl } from '../../../tools/supabase/utils.ts'

export const executeStorageGetPublicUrlOperation: InternalToolOperationImplementation<
  SupabaseStorageGetPublicUrlParams
> = async (params: SupabaseStorageGetPublicUrlParams) => {
  const bucket = encodeStorageSegment(params.bucket)
  const path = encodeStoragePath(params.path)
  let publicUrl = `${supabaseBaseUrl(params.projectId)}/storage/v1/object/public/${bucket}/${path}`

  if (params.download) {
    // Supabase's `download` query param is a filename override, not a
    // boolean flag — an empty value forces a download while preserving
    // the original filename. Sending the literal string "true" would
    // instead rename the downloaded file to "true".
    publicUrl += '?download='
  }

  return {
    success: true,
    output: {
      message: 'Successfully generated public URL',
      publicUrl,
    },
    error: undefined,
  }
}
