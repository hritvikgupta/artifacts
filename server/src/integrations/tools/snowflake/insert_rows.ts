// From Sim (github.com/simstudioai/sim, apps/sim/tools/snowflake/insert_rows.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { buildInsertRows } from './sql.ts'
import type { SnowflakeInsertRowsParams, SnowflakeStatementResponse } from './types.ts'
import { SNOWFLAKE_STATEMENT_OUTPUTS } from './types.ts'
import {
  buildSnowflakeStatementBody,
  SNOWFLAKE_OAUTH,
  snowflakeAuthParamFields,
  snowflakeStatementRequest,
  transformSnowflakeResult,
} from './utils.ts'
import type { ToolConfig } from '../../kit/types.ts'

/**
 * The block resolves `rows` to JSON before execution, but a direct tool call can still
 * deliver the raw JSON string. Values that already arrive parsed pass straight through
 * to the builder's own shape validation.
 */
function parseRows(value: unknown): Array<Record<string, unknown>> {
  if (typeof value !== 'string') return value as Array<Record<string, unknown>>
  try {
    return JSON.parse(value) as Array<Record<string, unknown>>
  } catch {
    throw new Error('rows must be a JSON array of row objects')
  }
}

export const insertRowsTool: ToolConfig<SnowflakeInsertRowsParams, SnowflakeStatementResponse> = {
  id: 'snowflake_insert_rows',
  version: '1.0.0',
  oauth: SNOWFLAKE_OAUTH,
  name: 'Snowflake Insert Rows',
  description: 'Insert structured JSON rows using bound values.',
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
    table: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Target Snowflake table name within the selected database and schema context',
    },
    rows: {
      type: 'json',
      required: true,
      visibility: 'user-or-llm',
      description:
        'Non-empty JSON array of row objects with matching keys. For bulk loads, stage the files and use Load Data instead.',
    },
  },
  request: snowflakeStatementRequest((params) =>
    buildSnowflakeStatementBody(
      params,
      buildInsertRows({ ...params, rows: parseRows(params.rows) }),
      { warehouse: params.warehouse }
    )
  ),
  transformResponse: transformSnowflakeResult(),
  outputs: SNOWFLAKE_STATEMENT_OUTPUTS,
}
