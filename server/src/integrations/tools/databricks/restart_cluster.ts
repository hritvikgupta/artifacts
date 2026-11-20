// From Sim (github.com/simstudioai/sim, apps/sim/tools/databricks/restart_cluster.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { filterUndefined } from '../../kit/utils/object.ts'
import type {
  DatabricksRestartClusterParams,
  DatabricksSuccessResponse,
} from './types.ts'
import {
  DATABRICKS_AUTH_PARAMS,
  databricksUrl,
  optionalDatabricksString,
  readDatabricksError,
} from './utils.ts'
import { DATABRICKS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { ToolConfig } from '../../kit/types.ts'

export const restartClusterTool: ToolConfig<
  DatabricksRestartClusterParams,
  DatabricksSuccessResponse
> = {
  id: 'databricks_restart_cluster',
  name: 'Databricks Restart Cluster',
  description: 'Restart a running compute cluster.',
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
    restartUser: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'User requesting the cluster restart',
    },
  },
  request: {
    url: (params) => databricksUrl(params.host, `/api/2.1/clusters/restart`),
    method: 'POST',
    headers: (params) => ({
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    }),
    body: (params) => {
      return filterUndefined({
        cluster_id: params.clusterId?.trim(),
        restart_user: optionalDatabricksString(params.restartUser),
      })
    },
  },
  transformResponse: async (response) => {
    if (!response.ok)
      throw new Error(await readDatabricksError(response, 'Failed to restart cluster'))
    return { success: true, output: { success: true } }
  },
  outputs: {
    success: { type: 'boolean', description: 'Whether Databricks accepted the request' },
  },
}
