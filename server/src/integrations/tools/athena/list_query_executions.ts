// From Sim (github.com/simstudioai/sim, apps/sim/tools/athena/list_query_executions.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  AthenaListQueryExecutionsParams,
  AthenaListQueryExecutionsResponse,
} from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const listQueryExecutionsTool: InternalToolConfig<
  AthenaListQueryExecutionsParams,
  AthenaListQueryExecutionsResponse
> = {
  id: 'athena_list_query_executions',
  name: 'Athena List Query Executions',
  description: 'List recent Athena query execution IDs',
  version: '1.0.0',
  oauth: AWS_CREDENTIAL_OAUTH,

  params: {
    awsRegion: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'AWS region (e.g., us-east-1)',
    },
    awsAccessKeyId: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'AWS access key ID',
    },
    awsSecretAccessKey: {
      type: 'string',
      required: true,
      visibility: 'user-only',
      description: 'AWS secret access key',
    },
    workGroup: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'Workgroup to list executions for (default: primary)',
    },
    maxResults: {
      type: 'number',
      required: false,
      visibility: 'user-or-llm',
      description: 'Maximum number of results (0-50)',
    },
    nextToken: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'Pagination token from a previous request',
    },
  },

  operation: {
    input: (params) => ({
      region: params.awsRegion,
      accessKeyId: params.awsAccessKeyId,
      secretAccessKey: params.awsSecretAccessKey,
      ...(params.workGroup && { workGroup: params.workGroup }),
      ...(params.maxResults !== undefined && { maxResults: params.maxResults }),
      ...(params.nextToken && { nextToken: params.nextToken }),
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()
    if (!response.ok) {
      throw new Error(data.error || 'Failed to list Athena query executions')
    }
    return {
      success: true,
      output: {
        queryExecutionIds: data.output.queryExecutionIds ?? [],
        nextToken: data.output.nextToken ?? null,
      },
    }
  },

  outputs: {
    queryExecutionIds: {
      type: 'array',
      description: 'List of query execution IDs',
    },
    nextToken: {
      type: 'string',
      description: 'Pagination token for next page',
      optional: true,
    },
  },
}
