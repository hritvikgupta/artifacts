// From Sim (github.com/simstudioai/sim, apps/sim/tools/databricks/cancel_statement.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { filterUndefined } from '../../kit/utils/object.ts'
import type {
  DatabricksGetStatementParams,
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
import { safeUrlPathSegment } from '../../kit/url-path.ts'

export const cancelStatementTool: ToolConfig<
  DatabricksGetStatementParams,
  DatabricksSuccessResponse
> = {
  id: 'databricks_cancel_statement',
  name: 'Databricks Cancel Statement',
  description:
    'Request cancellation of an executing SQL statement; poll Get Statement to confirm its final status.',
  version: '1.0.0',
  oauth: DATABRICKS_CREDENTIAL_OAUTH,
  params: {
    ...DATABRICKS_AUTH_PARAMS,
    statementId: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'SQL statement identifier',
    },
    warehouseId: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'SQL warehouse identifier, when required by the statement endpoint',
    },
  },
  request: {
    url: (params) =>
      databricksUrl(
        params.host,
        `/api/2.0/sql/statements/${safeUrlPathSegment(params.statementId, 'statementId')}/cancel`
      ),
    method: 'POST',
    headers: (params) => ({
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    }),
    body: (params) =>
      filterUndefined({ warehouse_id: optionalDatabricksString(params.warehouseId) }),
  },
  transformResponse: async (response) => {
    if (!response.ok)
      throw new Error(await readDatabricksError(response, 'Failed to cancel SQL statement'))
    return { success: true, output: { success: true } }
  },
  outputs: {
    success: { type: 'boolean', description: 'Whether the cancellation request was accepted' },
  },
}
