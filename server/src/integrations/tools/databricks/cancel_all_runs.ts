// From Sim (github.com/simstudioai/sim, apps/sim/tools/databricks/cancel_all_runs.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { filterUndefined } from '../../kit/utils/object.ts'
import { UserFailure } from '../../kit/user-failure.ts'
import type {
  DatabricksCancelAllRunsParams,
  DatabricksSuccessResponse,
} from './types.ts'
import {
  DATABRICKS_AUTH_PARAMS,
  databricksUrl,
  readDatabricksError,
} from './utils.ts'
import { DATABRICKS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { ToolConfig } from '../../kit/types.ts'

export const cancelAllRunsTool: ToolConfig<
  DatabricksCancelAllRunsParams,
  DatabricksSuccessResponse
> = {
  id: 'databricks_cancel_all_runs',
  name: 'Databricks Cancel All Runs',
  description: 'Request cancellation of active runs of a job or queued runs in the workspace.',
  version: '1.0.0',
  oauth: DATABRICKS_CREDENTIAL_OAUTH,
  params: {
    ...DATABRICKS_AUTH_PARAMS,
    jobId: {
      type: 'number',
      required: false,
      visibility: 'user-or-llm',
      description: 'Job identifier; required unless allQueuedRuns is true',
    },
    allQueuedRuns: {
      type: 'boolean',
      required: false,
      visibility: 'user-or-llm',
      description: 'Cancel queued runs; without a job ID this applies to the workspace',
    },
  },
  request: {
    url: (params) => databricksUrl(params.host, `/api/2.2/jobs/runs/cancel-all`),
    method: 'POST',
    headers: (params) => ({
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    }),
    body: (params) => {
      if (params.jobId == null && params.allQueuedRuns !== true) {
        throw new UserFailure(
          'Provide jobId or set allQueuedRuns to true to cancel queued workspace runs'
        )
      }
      return filterUndefined({
        job_id: params.jobId,
        all_queued_runs: params.allQueuedRuns,
      })
    },
  },
  transformResponse: async (response) => {
    if (!response.ok)
      throw new Error(await readDatabricksError(response, 'Failed to cancel all runs'))
    return { success: true, output: { success: true } }
  },
  outputs: {
    success: { type: 'boolean', description: 'Whether Databricks accepted the request' },
  },
}
