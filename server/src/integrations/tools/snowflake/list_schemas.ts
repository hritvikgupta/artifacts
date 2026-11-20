// From Sim (github.com/simstudioai/sim, apps/sim/tools/snowflake/list_schemas.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { buildListSchemas } from './sql.ts'
import type {
  SnowflakeListSchemasParams,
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

export const listSchemasTool: ToolConfig<SnowflakeListSchemasParams, SnowflakeStatementResponse> = {
  id: 'snowflake_list_schemas',
  version: '1.0.0',
  oauth: SNOWFLAKE_OAUTH,
  name: 'Snowflake List Schemas',
  description: 'List the schemas in a Snowflake database.',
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
    nameLike: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'Optional SQL LIKE pattern for object names',
    },
    limit: {
      type: 'number',
      required: false,
      visibility: 'user-or-llm',
      description: 'Maximum rows, from 1 to 10000',
    },
  },
  request: snowflakeStatementRequest((params) =>
    buildSnowflakeStatementBody(params, buildListSchemas(params), { maxRows: params.limit })
  ),
  transformResponse: transformSnowflakeResult(),
  outputs: SNOWFLAKE_STATEMENT_OUTPUTS,
}
