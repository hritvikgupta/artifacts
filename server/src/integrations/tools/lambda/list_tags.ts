// From Sim (github.com/simstudioai/sim, apps/sim/tools/lambda/list_tags.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type { LambdaListTagsParams, LambdaListTagsResponse } from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const listTagsTool: InternalToolConfig<LambdaListTagsParams, LambdaListTagsResponse> = {
  id: 'lambda_list_tags',
  name: 'Lambda List Tags',
  description: 'List the tags applied to a Lambda function',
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
  },

  operation: {
    input: (params) => ({
      region: params.awsRegion,
      accessKeyId: params.awsAccessKeyId,
      secretAccessKey: params.awsSecretAccessKey,
      resourceArn: params.resourceArn,
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    return {
      success: true,
      output: {
        tags: data.output.tags,
      },
    }
  },

  outputs: {
    tags: { type: 'json', description: "The resource's tags as a key/value object" },
  },
}
