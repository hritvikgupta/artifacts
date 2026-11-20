// From Sim (github.com/simstudioai/sim, apps/sim/tools/snowflake/list_warehouses.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { buildListWarehouses } from './sql.ts'
import type {
  SnowflakeListWarehousesParams,
  SnowflakeStatementResponse,
} from './types.ts'
import { SNOWFLAKE_STATEMENT_OUTPUTS } from './types.ts'
import {
  buildSnowflakeStatementBody,
  SNOWFLAKE_OAUTH,
  snowflakeAuthParamFields,
  snowflakeStatementRequest,
  transformSnowflakeResult,
} from './utils.ts'
import type { ToolConfig } from '../../kit/types.ts'

export const listWarehousesTool: ToolConfig<
  SnowflakeListWarehousesParams,
  SnowflakeStatementResponse
> = {
  id: 'snowflake_list_warehouses',
  version: '1.0.0',
  oauth: SNOWFLAKE_OAUTH,
  name: 'Snowflake List Warehouses',
  description: 'List warehouses visible to the active Snowflake role.',
  params: {
    ...snowflakeAuthParamFields,
    role: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'Snowflake role to use for this statement',
    },
    statementTimeoutSeconds: {
      type: 'number',
      required: false,
      visibility: 'user-or-llm',
      description: 'Statement timeout in seconds; 0 uses Snowflake maximum of 604800 seconds',
    },
    maxRows: {
      type: 'number',
      required: false,
      visibility: 'user-or-llm',
      description: 'Maximum result rows; defaults to 1000 with a Sim safety limit of 10000',
    },
    nameLike: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'Optional SQL LIKE pattern for warehouse names',
    },
  },
  request: snowflakeStatementRequest((params) =>
    buildSnowflakeStatementBody(params, buildListWarehouses(params.nameLike), {
      maxRows: params.maxRows,
    })
  ),
  transformResponse: transformSnowflakeResult(),
  outputs: SNOWFLAKE_STATEMENT_OUTPUTS,
}
