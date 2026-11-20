// From Sim (github.com/simstudioai/sim, apps/sim/tools/cloudwatch/list_metrics.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import type {
  CloudWatchListMetricsParams,
  CloudWatchListMetricsResponse,
} from './types.ts'
import { AWS_CREDENTIAL_OAUTH } from '../../kit/saved-credentials.ts'
import type { InternalToolConfig } from '../../kit/types.ts'

export const listMetricsTool: InternalToolConfig<
  CloudWatchListMetricsParams,
  CloudWatchListMetricsResponse
> = {
  id: 'cloudwatch_list_metrics',
  name: 'CloudWatch List Metrics',
  description: 'List available CloudWatch metrics',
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
    namespace: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'Filter by namespace (e.g., AWS/EC2, AWS/Lambda)',
    },
    metricName: {
      type: 'string',
      required: false,
      visibility: 'user-or-llm',
      description: 'Filter by metric name',
    },
    recentlyActive: {
      type: 'boolean',
      required: false,
      visibility: 'user-or-llm',
      description: 'Only show metrics active in the last 3 hours',
    },
    limit: {
      type: 'number',
      required: false,
      visibility: 'user-or-llm',
      description: 'Maximum number of metrics to return',
    },
  },

  operation: {
    input: (params) => ({
      region: params.awsRegion,
      accessKeyId: params.awsAccessKeyId,
      secretAccessKey: params.awsSecretAccessKey,
      ...(params.namespace && { namespace: params.namespace }),
      ...(params.metricName && { metricName: params.metricName }),
      ...(params.recentlyActive && { recentlyActive: params.recentlyActive }),
      ...(params.limit !== undefined && { limit: params.limit }),
    }),
  },

  transformResponse: async (response: Response) => {
    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error || 'Failed to list CloudWatch metrics')
    }

    return {
      success: true,
      output: {
        metrics: data.output.metrics,
      },
    }
  },

  outputs: {
    metrics: {
      type: 'array',
      description: 'List of metrics with namespace, name, and dimensions',
      items: {
        type: 'object',
        properties: {
          namespace: { type: 'string', description: 'Metric namespace (e.g., AWS/EC2)' },
          metricName: { type: 'string', description: 'Metric name (e.g., CPUUtilization)' },
          dimensions: { type: 'array', description: 'Array of name/value dimension pairs' },
        },
      },
    },
  },
}
