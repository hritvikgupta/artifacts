// From Sim (github.com/simstudioai/sim, apps/sim/tools/lambda/get_event_source_mapping.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  LambdaGetEventSourceMappingParams,
  LambdaGetEventSourceMappingResponse,
} from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const getEventSourceMappingTool: InternalToolConfig<
  LambdaGetEventSourceMappingParams,
  LambdaGetEventSourceMappingResponse
> = {
  id: 'lambda_get_event_source_mapping',
  name: 'Lambda Get Event Source Mapping',
  description: 'Get details about an event source mapping',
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
    uuid: {
      type: 'string',
      required: true,
      visibility: 'user-or-llm',
      description: 'Identifier of the event source mapping',
    },
  },

  operation: {
    input: (params) => ({
      region: params.awsRegion,
      accessKeyId: params.awsAccessKeyId,
      secretAccessKey: params.awsSecretAccessKey,
      uuid: params.uuid,
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    return {
      success: true,
      output: {
        eventSourceMapping: data.output.eventSourceMapping,
      },
    }
  },

  outputs: {
    eventSourceMapping: {
      type: 'json',
      description: 'The event source mapping with its UUID, state, batching, and filter settings',
    },
  },
}
