// From Sim (github.com/simstudioai/sim, apps/sim/tools/databricks/get_statement.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  DatabricksExecuteSqlResponse,
  DatabricksGetStatementParams,
} from './types.ts'
import { GENIE_QUERY_RESULT_OUTPUTS } from './types.ts'
import {
  databricksUrl,
  mapStatementResult,
  optionalDatabricksString,
} from './utils.ts'
import { DATABRICKS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { ToolConfig } from '../../kit/types.ts'
import { safeUrlPathSegment } from '../../kit/url-path.ts'

export const getStatementTool: ToolConfig<
  DatabricksGetStatementParams,
  DatabricksExecuteSqlResponse
> = {
  id: 'databricks_get_statement',
  name: 'Databricks Get Statement',
  description:
    'Poll a SQL statement by its ID to retrieve status and results. Use this after Execute SQL when a query runs longer than the wait timeout.',
  version: '1.0.0',
  oauth: DATABRICKS_CREDENTIAL_OAUTH,

  params: {
    host: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'Databricks workspace host (e.g., dbc-abc123.cloud.databricks.com)',
    },
    apiKey: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'Databricks Personal Access Token',
    },
    warehouseId: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'SQL warehouse identifier, when required by the statement endpoint',
    },
    statementId: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'The ID of the statement to fetch (returned by Execute SQL)',
    },
  },

  request: {
    url: (params) => {
      const url = new URL(
        databricksUrl(
          params.host,
          `/api/2.0/sql/statements/${safeUrlPathSegment(params.statementId, 'statementId')}`
        )
      )
      const warehouseId = optionalDatabricksString(params.warehouseId)
      if (warehouseId) url.searchParams.set('warehouse_id', warehouseId)
      return url.toString()
    },
    method: 'GET',
    headers: (params) => ({
      Accept: 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.message || data.error?.message || 'Failed to get statement')
    }

    return { success: true, output: mapStatementResult(data) }
  },

  outputs: GENIE_QUERY_RESULT_OUTPUTS,
}
