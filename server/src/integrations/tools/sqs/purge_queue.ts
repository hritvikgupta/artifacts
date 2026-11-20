// From Sim (github.com/simstudioai/sim, apps/sim/tools/sqs/purge_queue.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { SqsMessageResponse, SqsPurgeQueueParams } from './types.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const purgeQueueTool: InternalToolConfig<SqsPurgeQueueParams, SqsMessageResponse> = {
  id: 'sqs_purge_queue',
  name: 'SQS Purge Queue',
  description: 'Delete every message in an Amazon SQS queue while keeping the queue itself',
  version: '1.0.0',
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
    queueUrl: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description:
        'SQS queue URL (e.g., https://sqs.us-east-1.amazonaws.com/123456789012/my-queue)',
    },
  },

  operation: {
    input: (params) => ({
      region: params.region,
      accessKeyId: params.accessKeyId,
      secretAccessKey: params.secretAccessKey,
      queueUrl: params.queueUrl,
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'Failed to purge SQS queue')
    }

    return {
      success: true,
      output: {
        message: data.message || 'SQS queue purged successfully',
      },
      error: undefined,
    }
  },

  outputs: {
    message: { type: 'string', description: 'Operation status message' },
  },
}
