// From Sim (github.com/simstudioai/sim, apps/sim/tools/lambda/get_provisioned_concurrency_config.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  LambdaGetProvisionedConcurrencyConfigParams,
  LambdaGetProvisionedConcurrencyConfigResponse,
} from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const getProvisionedConcurrencyConfigTool: InternalToolConfig<
  LambdaGetProvisionedConcurrencyConfigParams,
  LambdaGetProvisionedConcurrencyConfigResponse
> = {
  id: 'lambda_get_provisioned_concurrency_config',
  name: 'Lambda Get Provisioned Concurrency',
  description: 'Get the provisioned concurrency configuration of a function version or alias',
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
    qualifier: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Version number or alias name the configuration applies to',
    },
  },

  operation: {
    input: (params) => ({
      region: params.awsRegion,
      accessKeyId: params.awsAccessKeyId,
      secretAccessKey: params.awsSecretAccessKey,
      functionName: params.functionName,
      qualifier: params.qualifier,
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    return {
      success: true,
      output: {
        provisionedConcurrency: data.output.provisionedConcurrency,
      },
    }
  },

  outputs: {
    provisionedConcurrency: {
      type: 'json',
      description: 'Requested, available, and allocated provisioned concurrency with its status',
    },
  },
}
