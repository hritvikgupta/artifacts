// From Sim (github.com/simstudioai/sim, apps/sim/tools/databricks/resize_cluster.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { filterUndefined } from '../../kit/utils/object.ts'
import type {
  DatabricksResizeClusterParams,
  DatabricksSuccessResponse,
} from './types.ts'
import {
  DATABRICKS_AUTH_PARAMS,
  databricksUrl,
  parseDatabricksJson,
  readDatabricksError,
} from './utils.ts'
import { DATABRICKS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { ToolConfig } from '../../kit/types.ts'

export const resizeClusterTool: ToolConfig<
  DatabricksResizeClusterParams,
  DatabricksSuccessResponse
> = {
  id: 'databricks_resize_cluster',
  name: 'Databricks Resize Cluster',
  description: 'Change the fixed worker count or autoscaling range of a running cluster.',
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
    numWorkers: {
      type: 'number',
      required: false,
      visibility: 'user-or-llm',
      description: 'Fixed worker count; use this or autoscale',
    },
    autoscale: {
      type: 'json',
      required: false,
      visibility: 'user-or-llm',
      description: 'Worker range as {min_workers, max_workers}; use this or numWorkers',
    },
  },
  request: {
    url: (params) => databricksUrl(params.host, `/api/2.1/clusters/resize`),
    method: 'POST',
    headers: (params) => ({
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    }),
    body: (params) => {
      if ((params.numWorkers != null) === (params.autoscale != null && params.autoscale !== ''))
        throw new Error('Provide exactly one of numWorkers or autoscale')
      return filterUndefined({
        cluster_id: params.clusterId?.trim(),
        num_workers: params.numWorkers,
        autoscale: parseDatabricksJson(params.autoscale, 'autoscale', 'object'),
      })
    },
  },
  transformResponse: async (response) => {
    if (!response.ok)
      throw new Error(await readDatabricksError(response, 'Failed to resize cluster'))
    return { success: true, output: { success: true } }
  },
  outputs: {
    success: { type: 'boolean', description: 'Whether Databricks accepted the request' },
  },
}
