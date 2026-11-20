// From Sim (github.com/simstudioai/sim, apps/sim/tools/snowflake/get_task.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { buildGetTask } from './sql.ts'
import type { SnowflakeStatementResponse, SnowflakeTaskParams } from './types.ts'
import { SNOWFLAKE_STATEMENT_OUTPUTS } from './types.ts'
import {
  buildSnowflakeStatementBody,
  SNOWFLAKE_OAUTH,
  snowflakeAuthParamFields,
  snowflakeStatementRequest,
  transformSnowflakeResult,
} from './utils.ts'
import type { ToolConfig } from '../../kit/types.ts'

export const getTaskTool: ToolConfig<SnowflakeTaskParams, SnowflakeStatementResponse> = {
  id: 'snowflake_get_task',
  version: '1.0.0',
  oauth: SNOWFLAKE_OAUTH,
  name: 'Snowflake Get Task',
  description: 'Describe a Snowflake task.',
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
    database: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Database name',
    },
    schema: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Schema name',
    },
    taskName: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Task name',
    },
  },
  request: snowflakeStatementRequest((params) =>
    buildSnowflakeStatementBody(params, buildGetTask(params), { maxRows: 1 })
  ),
  transformResponse: transformSnowflakeResult(),
  outputs: SNOWFLAKE_STATEMENT_OUTPUTS,
}
