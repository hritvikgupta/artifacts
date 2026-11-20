// From Sim (github.com/simstudioai/sim, apps/sim/tools/lambda/get_account_settings.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  LambdaGetAccountSettingsParams,
  LambdaGetAccountSettingsResponse,
} from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const getAccountSettingsTool: InternalToolConfig<
  LambdaGetAccountSettingsParams,
  LambdaGetAccountSettingsResponse
> = {
  id: 'lambda_get_account_settings',
  name: 'Lambda Get Account Settings',
  description: 'Get the Lambda limits and usage of the current AWS account and region',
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
  },

  operation: {
    input: (params) => ({
      region: params.awsRegion,
      accessKeyId: params.awsAccessKeyId,
      secretAccessKey: params.awsSecretAccessKey,
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    return {
      success: true,
      output: {
        accountLimit: data.output.accountLimit,
        accountUsage: data.output.accountUsage,
      },
    }
  },

  outputs: {
    accountLimit: {
      type: 'json',
      description: 'Account-level storage and concurrency limits',
      nullable: true,
    },
    accountUsage: {
      type: 'json',
      description: 'Current code storage used and number of functions deployed',
      nullable: true,
    },
  },
}
