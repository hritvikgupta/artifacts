// From Sim (github.com/simstudioai/sim, apps/sim/tools/athena/create_prepared_statement.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  AthenaCreatePreparedStatementParams,
  AthenaCreatePreparedStatementResponse,
} from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const createPreparedStatementTool: InternalToolConfig<
  AthenaCreatePreparedStatementParams,
  AthenaCreatePreparedStatementResponse
> = {
  id: 'athena_create_prepared_statement',
  name: 'Athena Create Prepared Statement',
  description:
    'Create a parameterized prepared statement in an Athena workgroup for use with EXECUTE or execution parameters',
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
    statementName: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description:
        'Prepared statement name (letters, digits, _ @ : ; must start with a letter or underscore)',
    },
    workGroup: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Workgroup the prepared statement belongs to',
    },
    queryStatement: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'SQL statement with ? placeholders for parameters',
    },
    description: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'Description of the prepared statement',
    },
  },

  operation: {
    input: (params) => ({
      region: params.awsRegion,
      accessKeyId: params.awsAccessKeyId,
      secretAccessKey: params.awsSecretAccessKey,
      statementName: params.statementName,
      workGroup: params.workGroup,
      queryStatement: params.queryStatement,
      ...(params.description && { description: params.description }),
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()
    if (!response.ok) {
      throw new Error(data.error || 'Failed to create Athena prepared statement')
    }
    return {
      success: true,
      output: {
        success: true,
      },
    }
  },

  outputs: {
    success: { type: 'boolean', description: 'Whether the operation succeeded' },
  },
}
