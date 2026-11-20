// From Sim (github.com/simstudioai/sim, apps/sim/tools/lambda/create_alias.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { isSupplied } from './supplied.ts'
import type { LambdaCreateAliasParams, LambdaCreateAliasResponse } from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const createAliasTool: InternalToolConfig<
  LambdaCreateAliasParams,
  LambdaCreateAliasResponse
> = {
  id: 'lambda_create_alias',
  name: 'Lambda Create Alias',
  description: 'Create an alias that points to a published function version',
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
    functionName: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description:
        'Function name, ARN, or partial ARN (e.g. my-function, or arn:aws:lambda:us-east-1:123456789012:function:my-function)',
    },
    aliasName: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Name of the alias, such as prod or staging',
    },
    aliasFunctionVersion: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Function version the alias points to',
    },
    description: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'Description of the alias',
    },
    additionalVersionWeights: {
      type: 'json',
      required: false,
      visibility: 'user-or-llm',
      description:
        'Weighted routing as a JSON object mapping a second version to the fraction of traffic it receives, e.g. {"2": 0.1}',
    },
  },

  operation: {
    input: (params) => ({
      region: params.awsRegion,
      accessKeyId: params.awsAccessKeyId,
      secretAccessKey: params.awsSecretAccessKey,
      functionName: params.functionName,
      aliasName: params.aliasName,
      aliasFunctionVersion: params.aliasFunctionVersion,
      ...(isSupplied(params.description) && { description: params.description }),
      ...(isSupplied(params.additionalVersionWeights) && {
        additionalVersionWeights: params.additionalVersionWeights,
      }),
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    return {
      success: true,
      output: {
        alias: data.output.alias,
      },
    }
  },

  outputs: {
    alias: {
      type: 'json',
      description: 'The alias with its ARN, target version, and routing configuration',
    },
  },
}
