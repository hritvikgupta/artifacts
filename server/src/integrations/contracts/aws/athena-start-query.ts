// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/athena-start-query.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  athenaConnectionSchema,
  athenaOptionalWorkGroupSchema,
} from './athena-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const StartQuerySchema = athenaConnectionSchema.extend({
  queryString: z.string().min(1, 'Query string is required'),
  database: z.string().optional(),
  catalog: z.string().optional(),
  outputLocation: z.string().optional(),
  workGroup: athenaOptionalWorkGroupSchema,
  executionParameters: z
    .array(z.string().min(1, 'Execution parameters cannot be empty').max(1024))
    .min(1, 'At least one execution parameter is required when provided')
    .optional(),
  resultReuseEnabled: z.boolean().optional(),
  resultReuseMaxAgeInMinutes: z.preprocess(
    (v) => (v === '' || v === undefined || v === null ? undefined : v),
    z.coerce.number().int().min(0).max(10080).optional()
  ),
  encryptionOption: z.enum(['SSE_S3', 'SSE_KMS', 'CSE_KMS']).optional(),
  kmsKey: z.string().optional(),
  expectedBucketOwner: z.string().optional(),
  clientRequestToken: z.string().min(32).max(128).optional(),
})

const StartQueryResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    queryExecutionId: z.string(),
  }),
})

export const awsAthenaStartQueryContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/athena/start-query',
  body: StartQuerySchema,
  response: { mode: 'json', schema: StartQueryResponseSchema },
})
export type AwsAthenaStartQueryRequest = ContractBodyInput<typeof awsAthenaStartQueryContract>
export type AwsAthenaStartQueryBody = ContractBody<typeof awsAthenaStartQueryContract>
export type AwsAthenaStartQueryResponse = ContractJsonResponse<typeof awsAthenaStartQueryContract>
