// From Sim (github.com/simstudioai/sim, apps/sim/tools/ses/delete_suppressed_destination.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  SESDeleteSuppressedDestinationParams,
  SESDeleteSuppressedDestinationResponse,
} from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const deleteSuppressedDestinationTool: InternalToolConfig<
  SESDeleteSuppressedDestinationParams,
  SESDeleteSuppressedDestinationResponse
> = {
  id: 'ses_delete_suppressed_destination',
  name: 'SES Delete Suppressed Destination',
  description: 'Remove an email address from the account-level SES suppression list',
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
      description: 'The email address to remove from the suppression list',
    },
  },

  operation: {
    input: (params) => ({
      region: params.region,
      accessKeyId: params.accessKeyId,
      secretAccessKey: params.secretAccessKey,
      emailAddress: params.emailAddress,
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'Failed to remove suppressed destination')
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
