// From Sim (github.com/simstudioai/sim, apps/sim/tools/databricks/delete_cluster.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { filterUndefined } from '../../kit/utils/object.ts'
import type {
  DatabricksDeleteClusterParams,
  DatabricksSuccessResponse,
} from './types.ts'
import {
  DATABRICKS_AUTH_PARAMS,
  databricksUrl,
  readDatabricksError,
} from './utils.ts'
import { DATABRICKS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { ToolConfig } from '../../kit/types.ts'

export const deleteClusterTool: ToolConfig<
  DatabricksDeleteClusterParams,
  DatabricksSuccessResponse
> = {
  id: 'databricks_delete_cluster',
  name: 'Databricks Delete Cluster',
  description: 'Permanently delete a compute cluster and its configuration.',
  version: '1.0.0',
  oauth: DATABRICKS_CREDENTIAL_OAUTH,
  params: {
    ...DATABRICKS_AUTH_PARAMS,
    clusterId: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Compute cluster identifier',
    },
  },
  request: {
    url: (params) => databricksUrl(params.host, `/api/2.1/clusters/permanent-delete`),
    method: 'POST',
    headers: (params) => ({
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    }),
    body: (params) => {
      return filterUndefined({
        cluster_id: params.clusterId?.trim(),
      })
    },
  },
  transformResponse: async (response) => {
    if (!response.ok)
      throw new Error(await readDatabricksError(response, 'Failed to delete cluster'))
    return { success: true, output: { success: true } }
  },
  outputs: {
    success: { type: 'boolean', description: 'Whether Databricks accepted the request' },
  },
}
