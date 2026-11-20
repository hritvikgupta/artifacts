// From Sim (github.com/simstudioai/sim, apps/sim/tools/clickhouse/insert.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations/kit.
import type { ClickHouseInsertParams, ClickHouseInsertResponse } from './types.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const insertTool: InternalToolConfig<ClickHouseInsertParams, ClickHouseInsertResponse> = {
  id: 'clickhouse_insert',
  name: 'ClickHouse Insert',
  description: 'Insert a row into a ClickHouse table',
  version: '1.0.0',

  params: {
    host: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'ClickHouse server hostname (e.g., your-instance.clickhouse.cloud)',
    },
    port: {
      type: 'number',
      required: true,
      visibility: 'user-only',
      description: 'ClickHouse HTTP interface port (8443 for HTTPS, 8123 for HTTP)',
    },
    database: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'Database name to connect to',
    },
    username: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'ClickHouse username',
    },
    password: {
      type: 'string',
      required: false,
      visibility: 'user-only',
      description: 'ClickHouse password',
    },
    secure: {
      type: 'boolean',
      required: false,
      visibility: 'user-only',
      description: 'Use a secure HTTPS connection (default: true)',
    },
    table: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Table name to insert data into',
    },
    data: {
      type: 'object',
      required: true,
      visibility: 'user-or-llm',
      description: 'Data object to insert (key-value pairs mapping column names to values)',
    },
  },

  operation: {
    input: (params) => ({
      host: params.host,
      port: Number(params.port),
      database: params.database,
      username: params.username,
      password: params.password,
      secure: params.secure,
      table: params.table,
      data: params.data,
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'ClickHouse insert failed')
    }

    return {
      success: true,
      output: {
        message: data.message || 'Data inserted successfully',
        rows: data.rows || [],
        rowCount: data.rowCount || 0,
      },
      error: undefined,
    }
  },

  outputs: {
    message: { type: 'string', description: 'Operation status message' },
    rows: { type: 'array', description: 'Inserted rows (empty for ClickHouse inserts)' },
    rowCount: { type: 'number', description: 'Number of rows inserted' },
  },
}
