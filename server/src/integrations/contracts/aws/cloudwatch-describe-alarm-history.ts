// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/cloudwatch-describe-alarm-history.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'
import { validateAwsRegion } from '../../kit/input-validation.ts'

const DescribeAlarmHistorySchema = z.object({
  region: z
    .string()
    .min(1, 'AWS region is required')
    .refine((v) => validateAwsRegion(v).isValid, {
      message: 'Invalid AWS region format (e.g., us-east-1, eu-west-2)',
    }),
  accessKeyId: z.string().min(1, 'AWS access key ID is required'),
  secretAccessKey: z.string().min(1, 'AWS secret access key is required'),
  alarmName: z.string().optional(),
  historyItemType: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z
      .enum([
        'ConfigurationUpdate',
        'StateUpdate',
        'Action',
        'AlarmContributorStateUpdate',
        'AlarmContributorAction',
      ])
      .optional()
  ),
  startDate: z.coerce.number().int().optional(),
  endDate: z.coerce.number().int().optional(),
  scanBy: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.enum(['TimestampDescending', 'TimestampAscending']).optional()
  ),
  limit: z.preprocess(
    (v) => (v === '' || v === undefined || v === null ? undefined : v),
    z.coerce.number().int().positive().optional()
  ),
})

const DescribeAlarmHistoryResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    alarmHistoryItems: z.array(
      z.object({
        alarmName: z.string().optional(),
        alarmType: z.string().optional(),
        timestamp: z.number().optional(),
        historyItemType: z.string().optional(),
        historySummary: z.string().optional(),
        historyData: z.string().optional(),
        alarmContributorId: z.string().optional(),
      })
    ),
  }),
})

export const awsCloudwatchDescribeAlarmHistoryContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/cloudwatch/describe-alarm-history',
  body: DescribeAlarmHistorySchema,
  response: { mode: 'json', schema: DescribeAlarmHistoryResponseSchema },
})
export type AwsCloudwatchDescribeAlarmHistoryRequest = ContractBodyInput<
  typeof awsCloudwatchDescribeAlarmHistoryContract
>
export type AwsCloudwatchDescribeAlarmHistoryBody = ContractBody<
  typeof awsCloudwatchDescribeAlarmHistoryContract
>
export type AwsCloudwatchDescribeAlarmHistoryResponse = ContractJsonResponse<
  typeof awsCloudwatchDescribeAlarmHistoryContract
>
