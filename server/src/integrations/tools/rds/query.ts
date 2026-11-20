// From Sim (github.com/simstudioai/sim, apps/sim/tools/rds/query.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type { RdsQueryParams, RdsQueryResponse } from './types.ts'
import { parseStatementParameters } from './utils.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const queryTool: InternalToolConfig<RdsQueryParams, RdsQueryResponse> = {
  id: 'rds_query',
  name: 'RDS Query',
  description: 'Execute a SELECT query on Amazon RDS using the Data API',
  version: '1.0',
  oauth: AWS_CREDENTIAL_OAUTH,

  params: {
    region: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'AWS region (e.g., us-east-1)',
    },
    accessKeyId: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'AWS access key ID',
    },
    secretAccessKey: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'AWS secret access key',
    },
    resourceArn: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description:
        'ARN of the Aurora DB cluster (e.g., arn:aws:rds:us-east-1:123456789012:cluster:my-cluster)',
    },
    secretArn: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'ARN of the Secrets Manager secret containing DB credentials',
    },
    database: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'Database name to connect to (e.g., mydb, production_db)',
    },
    query: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'SQL SELECT query to execute (e.g., SELECT * FROM users WHERE status = :status)',
    },
    parameters: {
      type: 'json',
      required: false,
      visibility: 'user-or-llm',
      description:
        'Values bound to :name placeholders in the query, so input never needs to be spliced into the SQL. Either an object (e.g., {"status": "active", "id": 5}) or an array of {name, value, typeHint} entries, where typeHint is DATE, DECIMAL, JSON, TIME, TIMESTAMP, or UUID (e.g., [{"name": "id", "value": "6f1c...", "typeHint": "UUID"}])',
    },
  },

  operation: {
    input: (params) => ({
      region: params.region,
      accessKeyId: params.accessKeyId,
      secretAccessKey: params.secretAccessKey,
      resourceArn: params.resourceArn,
      secretArn: params.secretArn,
      ...(params.database && { database: params.database }),
      query: params.query,
      ...(params.parameters && { parameters: parseStatementParameters(params.parameters) }),
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'RDS query failed')
    }

    return {
      success: true,
      output: {
        message: data.message || 'Query executed successfully',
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
