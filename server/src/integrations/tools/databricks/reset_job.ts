// From Sim (github.com/simstudioai/sim, apps/sim/tools/databricks/reset_job.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { filterUndefined } from '../../kit/utils/object.ts'
import type { DatabricksResetJobParams, DatabricksSuccessResponse } from './types.ts'
import {
  DATABRICKS_AUTH_PARAMS,
  databricksUrl,
  parseDatabricksJson,
  readDatabricksError,
} from './utils.ts'
import { DATABRICKS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { ToolConfig } from '../../kit/types.ts'

export const resetJobTool: ToolConfig<DatabricksResetJobParams, DatabricksSuccessResponse> = {
  id: 'databricks_reset_job',
  name: 'Databricks Reset Job',
  description: 'Replace all settings of a Databricks job.',
  version: '1.0.0',
  oauth: DATABRICKS_CREDENTIAL_OAUTH,
  params: {
    ...DATABRICKS_AUTH_PARAMS,
    jobId: {
      type: 'number',
      required: true,
      visibility: 'user-or-llm',
      description: 'Job identifier',
    },
    newSettings: {
      type: 'json',
      required: true,
      visibility: 'user-or-llm',
      description:
        'Job settings in Databricks API format; Update merges top-level fields and task keys, Reset replaces all settings',
    },
  },
  request: {
    url: (params) => databricksUrl(params.host, `/api/2.2/jobs/reset`),
    method: 'POST',
    headers: (params) => ({
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    }),
    body: (params) => {
      return filterUndefined({
        job_id: params.jobId,
        new_settings: parseDatabricksJson(params.newSettings, 'newSettings', 'object'),
      })
    },
  },
  transformResponse: async (response) => {
    if (!response.ok) throw new Error(await readDatabricksError(response, 'Failed to reset job'))
    return { success: true, output: { success: true } }
  },
  outputs: {
    success: { type: 'boolean', description: 'Whether Databricks accepted the request' },
  },
}
