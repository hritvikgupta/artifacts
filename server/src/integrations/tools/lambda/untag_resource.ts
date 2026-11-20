// From Sim (github.com/simstudioai/sim, apps/sim/tools/lambda/untag_resource.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type { LambdaUntagResourceParams, LambdaUntagResourceResponse } from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const untagResourceTool: InternalToolConfig<
  LambdaUntagResourceParams,
  LambdaUntagResourceResponse
> = {
  id: 'lambda_untag_resource',
  name: 'Lambda Untag Resource',
  description: 'Remove tags from a Lambda function',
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
    resourceArn: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: "The function's Amazon Resource Name (ARN)",
    },
    tagKeys: {
      type: 'array',
      required: true,
      visibility: 'user-or-llm',
      items: { type: 'string' },
      description: 'Tag keys to remove',
    },
  },

  operation: {
    input: (params) => ({
      region: params.awsRegion,
      accessKeyId: params.awsAccessKeyId,
      secretAccessKey: params.awsSecretAccessKey,
      resourceArn: params.resourceArn,
      tagKeys: params.tagKeys,
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    return {
      success: true,
      output: {
        message: data.output.message,
      },
    }
  },

  outputs: {
    message: { type: 'string', description: 'Operation status message' },
  },
}
