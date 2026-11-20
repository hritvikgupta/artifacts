// From Sim (github.com/simstudioai/sim, apps/sim/tools/databricks/stop_warehouse.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  DatabricksStopWarehouseParams,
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

export const stopWarehouseTool: ToolConfig<
  DatabricksStopWarehouseParams,
  DatabricksSuccessResponse
> = {
  id: 'databricks_stop_warehouse',
  name: 'Databricks Stop Warehouse',
  description: 'Stop a running SQL warehouse.',
  version: '1.0.0',
  oauth: DATABRICKS_CREDENTIAL_OAUTH,
  params: {
    ...DATABRICKS_AUTH_PARAMS,
    warehouseId: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'SQL warehouse identifier',
    },
  },
  request: {
    url: (params) =>
      databricksUrl(
        params.host,
        `/api/2.0/sql/warehouses/${safeUrlPathSegment(params.warehouseId, 'warehouseId')}/stop`
      ),
    method: 'POST',
    headers: (params) => ({
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    }),
    body: () => ({}),
  },
  transformResponse: async (response) => {
    if (!response.ok)
      throw new Error(await readDatabricksError(response, 'Failed to stop warehouse'))
    return { success: true, output: { success: true } }
  },
  outputs: {
    success: { type: 'boolean', description: 'Whether Databricks accepted the request' },
  },
}
