// From Sim (github.com/simstudioai/sim, apps/sim/tools/lambda/list_event_source_mappings.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { isSupplied } from './supplied.ts'
import type {
  LambdaListEventSourceMappingsParams,
  LambdaListEventSourceMappingsResponse,
} from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const listEventSourceMappingsTool: InternalToolConfig<
  LambdaListEventSourceMappingsParams,
  LambdaListEventSourceMappingsResponse
> = {
  id: 'lambda_list_event_source_mappings',
  name: 'Lambda List Event Source Mappings',
  description: 'List event source mappings, optionally filtered by function or event source',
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
      required: false,
      visibility: 'user-or-llm',
      description: 'Return only mappings that invoke this function',
    },
    eventSourceArn: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'Return only mappings for this event source ARN',
    },
    marker: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'Pagination token returned by a previous request',
    },
    maxItems: {
      type: 'number',
      required: false,
      visibility: 'user-or-llm',
      description: 'Maximum number of items to return (1-10000)',
    },
  },

  operation: {
    input: (params) => ({
      region: params.awsRegion,
      accessKeyId: params.awsAccessKeyId,
      secretAccessKey: params.awsSecretAccessKey,
      ...(isSupplied(params.functionName) && { functionName: params.functionName }),
      ...(isSupplied(params.eventSourceArn) && { eventSourceArn: params.eventSourceArn }),
      ...(isSupplied(params.marker) && { marker: params.marker }),
      ...(isSupplied(params.maxItems) && { maxItems: params.maxItems }),
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    return {
      success: true,
      output: {
        eventSourceMappings: data.output.eventSourceMappings,
        nextMarker: data.output.nextMarker,
      },
    }
  },

  outputs: {
    eventSourceMappings: {
      type: 'array',
      description: 'Event source mappings with their UUIDs, state, and batching settings',
    },
    nextMarker: {
      type: 'string',
      description: 'Pagination token to pass as marker on the next request',
      nullable: true,
    },
  },
}
