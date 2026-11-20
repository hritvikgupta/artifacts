// From Sim (github.com/simstudioai/sim, apps/sim/tools/oracledb/update.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import {
  buildOracleConnectionInput,
  ORACLE_CONNECTION_PARAMS,
  oracleDatabaseOAuth,
  transformOracleExecutionResponse,
} from './shared.ts'
import type { OracleUpdateParams, OracleUpdateResponse } from './types.ts'
import { ORACLE_EXECUTION_OUTPUTS } from './types.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const oracleUpdateTool: InternalToolConfig<OracleUpdateParams, OracleUpdateResponse> = {
  id: 'oracledb_update',
  name: 'Oracle Database Update',
  description:
    'Update Oracle Database rows selected by a required WHERE expression, using bound values for changed columns',
  version: '1.0.0',
  oauth: oracleDatabaseOAuth,
  params: {
    ...ORACLE_CONNECTION_PARAMS,
    schema: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description:
        'Optional exact, case-sensitive owning schema; omit it to use the connection current schema',
    },
    table: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description:
        'Exact, case-sensitive Oracle table name; use the name returned by introspection',
    },
    data: {
      type: 'json',
      required: true,
      visibility: 'user-or-llm',
      description:
        'JSON object whose keys are exact, case-sensitive column names and whose values are assigned with IN binds',
    },
    where: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Non-empty WHERE expression without the WHERE keyword',
    },
  },
  operation: {
    input: (params) => ({
      ...buildOracleConnectionInput(params),
      ...(params.schema !== undefined ? { schema: params.schema } : {}),
      table: params.table,
      data: params.data,
      where: params.where,
    }),
  },
  transformResponse: (response) =>
    transformOracleExecutionResponse(response, {
      failure: 'Oracle Database update failed',
      success: 'Data updated successfully',
    }),
  outputs: {
    message: ORACLE_EXECUTION_OUTPUTS.message,
    rows: ORACLE_EXECUTION_OUTPUTS.rows,
    rowCount: ORACLE_EXECUTION_OUTPUTS.rowCount,
    truncated: ORACLE_EXECUTION_OUTPUTS.truncated,
    truncationReason: ORACLE_EXECUTION_OUTPUTS.truncationReason,
  },
}
