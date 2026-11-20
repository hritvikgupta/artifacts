// From Sim (github.com/simstudioai/sim, apps/sim/tools/snowflake/get_task_run.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { buildGetTaskRun } from './sql.ts'
import type { SnowflakeGetTaskRunParams, SnowflakeStatementResponse } from './types.ts'
import { SNOWFLAKE_STATEMENT_OUTPUTS } from './types.ts'
import {
  buildSnowflakeStatementBody,
  SNOWFLAKE_OAUTH,
  snowflakeAuthParamFields,
  snowflakeStatementRequest,
  transformSnowflakeResult,
} from './utils.ts'
import type { ToolConfig } from '../../kit/types.ts'

export const getTaskRunTool: ToolConfig<SnowflakeGetTaskRunParams, SnowflakeStatementResponse> = {
  id: 'snowflake_get_task_run',
  version: '1.0.0',
  oauth: SNOWFLAKE_OAUTH,
  name: 'Snowflake Get Task Run',
  description:
    'Find one task history record by query ID within Snowflake’s seven-day window and 10000 most recent records after optional filters.',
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
    warehouse: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'Warehouse to use for this statement; defaults to the PAT user setting',
    },
    queryId: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Task run query ID from TASK_HISTORY',
    },
    taskName: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description:
        'Optional task name used to narrow the 10000-record history window. TASK_HISTORY supports only non-qualified task names, so pass DAILY_LOAD rather than DB.SCHEMA.DAILY_LOAD',
    },
    startTime: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description:
        'Optional scheduled-time range start as an ISO timestamp within the last seven days',
    },
    endTime: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description:
        'Optional scheduled-time range end as an ISO timestamp within the last seven days',
    },
  },
  request: snowflakeStatementRequest((params) =>
    buildSnowflakeStatementBody(params, buildGetTaskRun(params), {
      warehouse: params.warehouse,
      maxRows: 1,
    })
  ),
  transformResponse: transformSnowflakeResult(),
  outputs: SNOWFLAKE_STATEMENT_OUTPUTS,
}
