// From Sim (github.com/simstudioai/sim, apps/sim/tools/ses/put_suppressed_destination.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  SESPutSuppressedDestinationParams,
  SESPutSuppressedDestinationResponse,
} from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const putSuppressedDestinationTool: InternalToolConfig<
  SESPutSuppressedDestinationParams,
  SESPutSuppressedDestinationResponse
> = {
  id: 'ses_put_suppressed_destination',
  name: 'SES Put Suppressed Destination',
  description: 'Add an email address to the account-level SES suppression list',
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
    emailAddress: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'The email address to add to the suppression list',
    },
    reason: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'The reason the address is suppressed: BOUNCE or COMPLAINT',
    },
  },

  operation: {
    input: (params) => ({
      region: params.region,
      accessKeyId: params.accessKeyId,
      secretAccessKey: params.secretAccessKey,
      emailAddress: params.emailAddress,
      reason: params.reason,
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'Failed to add suppressed destination')
    }

    return {
      success: true,
      output: {
        message: data.message ?? '',
      },
    }
  },

  outputs: {
    message: { type: 'string', description: 'Confirmation message' },
  },
}
