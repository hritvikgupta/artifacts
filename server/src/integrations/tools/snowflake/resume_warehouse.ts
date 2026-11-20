// From Sim (github.com/simstudioai/sim, apps/sim/tools/snowflake/resume_warehouse.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { buildResumeWarehouse } from './sql.ts'
import type { SnowflakeStatementResponse, SnowflakeWarehouseParams } from './types.ts'
import { SNOWFLAKE_STATEMENT_OUTPUTS } from './types.ts'
import {
  buildSnowflakeStatementBody,
  SNOWFLAKE_OAUTH,
  snowflakeAuthParamFields,
  snowflakeStatementRequest,
  transformSnowflakeResult,
} from './utils.ts'
import type { ToolConfig } from '../../kit/types.ts'

export const resumeWarehouseTool: ToolConfig<SnowflakeWarehouseParams, SnowflakeStatementResponse> =
  {
    id: 'snowflake_resume_warehouse',
    version: '1.0.0',
    oauth: SNOWFLAKE_OAUTH,
    name: 'Snowflake Resume Warehouse',
    description: 'Resume a Snowflake virtual warehouse if it is suspended.',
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
      warehouseName: {
        type: 'string',
        required: true,
        visibility: 'user-or-llm',
        description: 'Warehouse name',
      },
    },
    request: snowflakeStatementRequest((params) =>
      buildSnowflakeStatementBody(params, buildResumeWarehouse(params))
    ),
    transformResponse: transformSnowflakeResult(),
    outputs: SNOWFLAKE_STATEMENT_OUTPUTS,
  }
