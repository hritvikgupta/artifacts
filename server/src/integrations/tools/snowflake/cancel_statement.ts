// From Sim (github.com/simstudioai/sim, apps/sim/tools/snowflake/cancel_statement.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  SnowflakeCancelStatementParams,
  SnowflakeStatementResponse,
} from './types.ts'
import { SNOWFLAKE_STATEMENT_OUTPUTS } from './types.ts'
import {
  getSnowflakeBaseUrl,
  getSnowflakeHeaders,
  SNOWFLAKE_OAUTH,
  snowflakeAuthParamFields,
  transformSnowflakeResult,
} from './utils.ts'
import type { ToolConfig } from '../../kit/types.ts'

export const cancelStatementTool: ToolConfig<
  SnowflakeCancelStatementParams,
  SnowflakeStatementResponse
> = {
  id: 'snowflake_cancel_statement',
  name: 'Snowflake Cancel Statement',
  description: 'Cancel a running Snowflake SQL API statement.',
  version: '1.0.0',
  oauth: SNOWFLAKE_OAUTH,
  params: {
    ...snowflakeAuthParamFields,
    statementHandle: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Statement handle returned by Snowflake',
    },
  },
  request: {
    url: (params) =>
      `${getSnowflakeBaseUrl(params)}/api/v2/statements/${encodeURIComponent(params.statementHandle.trim())}/cancel`,
    method: 'POST',
    headers: getSnowflakeHeaders,
  },
  transformResponse: transformSnowflakeResult((params) => ({
    canceled: true,
    fallbackStatementHandle: params?.statementHandle.trim(),
  })),
  outputs: SNOWFLAKE_STATEMENT_OUTPUTS,
}
