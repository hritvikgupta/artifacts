// From Sim (github.com/simstudioai/sim, apps/sim/tools/databricks/delete_run.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { filterUndefined } from '../../kit/utils/object.ts'
import type { DatabricksDeleteRunParams, DatabricksSuccessResponse } from './types.ts'
import {
  DATABRICKS_AUTH_PARAMS,
  databricksUrl,
  readDatabricksError,
} from './utils.ts'
import { DATABRICKS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { ToolConfig } from '../../kit/types.ts'

export const deleteRunTool: ToolConfig<DatabricksDeleteRunParams, DatabricksSuccessResponse> = {
  id: 'databricks_delete_run',
  name: 'Databricks Delete Run',
  description: 'Delete a completed Databricks job run.',
  version: '1.0.0',
  oauth: DATABRICKS_CREDENTIAL_OAUTH,
  params: {
    ...DATABRICKS_AUTH_PARAMS,
    runId: {
      type: 'number',
      required: true,
      visibility: 'user-or-llm',
      description: 'Run identifier',
    },
  },
  request: {
    url: (params) => databricksUrl(params.host, `/api/2.2/jobs/runs/delete`),
    method: 'POST',
    headers: (params) => ({
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    }),
    body: (params) => {
      return filterUndefined({
        run_id: params.runId,
      })
    },
  },
  transformResponse: async (response) => {
    if (!response.ok) throw new Error(await readDatabricksError(response, 'Failed to delete run'))
    return { success: true, output: { success: true } }
  },
  outputs: {
    success: { type: 'boolean', description: 'Whether Databricks accepted the request' },
  },
}
