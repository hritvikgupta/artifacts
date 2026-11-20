// From Sim (github.com/simstudioai/sim, apps/sim/tools/lambda/put_function_recursion_config.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  LambdaPutFunctionRecursionConfigParams,
  LambdaPutFunctionRecursionConfigResponse,
} from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const putFunctionRecursionConfigTool: InternalToolConfig<
  LambdaPutFunctionRecursionConfigParams,
  LambdaPutFunctionRecursionConfigResponse
> = {
  id: 'lambda_put_function_recursion_config',
  name: 'Lambda Set Recursion Config',
  description: 'Set whether Lambda stops a function that invokes itself recursively',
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
    recursiveLoop: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description:
        'Terminate stops the function after 16 recursive invocations, Allow permits recursion',
    },
  },

  operation: {
    input: (params) => ({
      region: params.awsRegion,
      accessKeyId: params.awsAccessKeyId,
      secretAccessKey: params.awsSecretAccessKey,
      functionName: params.functionName,
      recursiveLoop: params.recursiveLoop,
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    return {
      success: true,
      output: {
        recursiveLoop: data.output.recursiveLoop,
      },
    }
  },

  outputs: {
    recursiveLoop: {
      type: 'string',
      description: 'The recursion setting now in effect for the function',
      nullable: true,
    },
  },
}
