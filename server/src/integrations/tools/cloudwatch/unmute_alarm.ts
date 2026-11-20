// From Sim (github.com/simstudioai/sim, apps/sim/tools/cloudwatch/unmute_alarm.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  CloudWatchUnmuteAlarmParams,
  CloudWatchUnmuteAlarmResponse,
} from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const unmuteAlarmTool: InternalToolConfig<
  CloudWatchUnmuteAlarmParams,
  CloudWatchUnmuteAlarmResponse
> = {
  id: 'cloudwatch_unmute_alarm',
  name: 'CloudWatch Unmute Alarm',
  description: 'Delete a CloudWatch alarm mute rule, restoring alarm notifications',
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
    muteRuleName: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Name of the mute rule to delete',
    },
  },

  operation: {
    input: (params) => ({
      region: params.awsRegion,
      accessKeyId: params.awsAccessKeyId,
      secretAccessKey: params.awsSecretAccessKey,
      muteRuleName: params.muteRuleName,
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'Failed to delete CloudWatch alarm mute rule')
    }

    return {
      success: true,
      output: data.output,
    }
  },

  outputs: {
    success: { type: 'boolean', description: 'Whether the mute rule was deleted successfully' },
    muteRuleName: { type: 'string', description: 'Name of the mute rule that was deleted' },
  },
}
