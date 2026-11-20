// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/cloudwatch-get-metric-statistics.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'
import { validateAwsRegion } from '../../kit/input-validation.ts'

const GetMetricStatisticsSchema = z
  .object({
    region: z
      .string()
      .min(1, 'AWS region is required')
      .refine((v) => validateAwsRegion(v).isValid, {
        message: 'Invalid AWS region format (e.g., us-east-1, eu-west-2)',
      }),
    accessKeyId: z.string().min(1, 'AWS access key ID is required'),
    secretAccessKey: z.string().min(1, 'AWS secret access key is required'),
    namespace: z.string().min(1, 'Namespace is required'),
    metricName: z.string().min(1, 'Metric name is required'),
    startTime: z.coerce.number().int(),
    endTime: z.coerce.number().int(),
    period: z.coerce.number().int().min(1),
    statistics: z
      .array(z.enum(['Average', 'Sum', 'Minimum', 'Maximum', 'SampleCount']))
      .max(5, 'At most 5 statistics are allowed per GetMetricStatistics call')
      .optional(),
    dimensions: z.string().optional(),
    extendedStatistics: z.array(z.string().min(1)).max(10).optional(),
    unit: z.string().optional(),
  })
  .refine((body) => Boolean(body.statistics?.length || body.extendedStatistics?.length), {
    message: 'Provide statistics or extendedStatistics',
    path: ['statistics'],
  })

const GetMetricStatisticsResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    label: z.string(),
    datapoints: z.array(
      z.object({
        timestamp: z.number(),
        average: z.number().optional(),
        sum: z.number().optional(),
        minimum: z.number().optional(),
        maximum: z.number().optional(),
        sampleCount: z.number().optional(),
        unit: z.string().optional(),
        extendedStatistics: z.record(z.string(), z.number()).optional(),
      })
    ),
  }),
})

export const awsCloudwatchGetMetricStatisticsContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/cloudwatch/get-metric-statistics',
  body: GetMetricStatisticsSchema,
  response: { mode: 'json', schema: GetMetricStatisticsResponseSchema },
})
export type AwsCloudwatchGetMetricStatisticsRequest = ContractBodyInput<
  typeof awsCloudwatchGetMetricStatisticsContract
>
export type AwsCloudwatchGetMetricStatisticsBody = ContractBody<
  typeof awsCloudwatchGetMetricStatisticsContract
>
export type AwsCloudwatchGetMetricStatisticsResponse = ContractJsonResponse<
  typeof awsCloudwatchGetMetricStatisticsContract
>
