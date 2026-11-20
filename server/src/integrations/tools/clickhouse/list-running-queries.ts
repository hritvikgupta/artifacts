// From Sim (github.com/simstudioai/sim, apps/sim/tools/clickhouse/list-running-queries.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations/kit.
import type {
  ClickHouseListRunningQueriesParams,
  ClickHouseRowsResponse,
} from './types.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const listRunningQueriesTool: InternalToolConfig<
  ClickHouseListRunningQueriesParams,
  ClickHouseRowsResponse
> = {
  id: 'clickhouse_list_running_queries',
  name: 'ClickHouse List Running Queries',
  description: 'List currently running queries on a ClickHouse server',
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
  },

  operation: {
    input: (params) => ({
      host: params.host,
      port: Number(params.port),
      database: params.database,
      username: params.username,
      password: params.password,
      secure: params.secure,
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'ClickHouse list running queries failed')
    }

    return {
      success: true,
      output: {
        message: data.message || 'Running queries retrieved',
        rows: data.rows || [],
        rowCount: data.rowCount || 0,
      },
      error: undefined,
    }
  },

  outputs: {
    message: { type: 'string', description: 'Operation status message' },
    rows: { type: 'array', description: 'Array of rows returned from the query' },
    rowCount: { type: 'number', description: 'Number of rows returned' },
  },
}
