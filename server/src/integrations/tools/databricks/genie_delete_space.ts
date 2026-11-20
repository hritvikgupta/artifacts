// From Sim (github.com/simstudioai/sim, apps/sim/tools/databricks/genie_delete_space.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  DatabricksGenieDeleteSpaceParams,
  DatabricksSuccessResponse,
} from './types.ts'
import {
  DATABRICKS_AUTH_PARAMS,
  databricksUrl,
  readDatabricksError,
} from './utils.ts'
import { DATABRICKS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { ToolConfig } from '../../kit/types.ts'
import { safeUrlPathSegment } from '../../kit/url-path.ts'

export const genieDeleteSpaceTool: ToolConfig<
  DatabricksGenieDeleteSpaceParams,
  DatabricksSuccessResponse
> = {
  id: 'databricks_genie_delete_space',
  name: 'Databricks Trash Genie Space',
  description: 'Move a Genie space to the trash.',
  version: '1.0.0',
  oauth: DATABRICKS_CREDENTIAL_OAUTH,
  params: {
    ...DATABRICKS_AUTH_PARAMS,
    spaceId: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Genie space identifier',
    },
  },
  request: {
    url: (params) =>
      databricksUrl(
        params.host,
        `/api/2.0/genie/spaces/${safeUrlPathSegment(params.spaceId, 'spaceId')}`
      ),
    method: 'DELETE',
    headers: (params) => ({
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    }),
  },
  transformResponse: async (response) => {
    if (!response.ok)
      throw new Error(await readDatabricksError(response, 'Failed to trash genie space'))
    return { success: true, output: { success: true } }
  },
  outputs: {
    success: { type: 'boolean', description: 'Whether Databricks accepted the request' },
  },
}
