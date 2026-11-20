// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/athena-stop-query.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { athenaConnectionSchema } from './athena-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const StopQuerySchema = athenaConnectionSchema.extend({
  queryExecutionId: z.string().trim().min(1, 'Query execution ID is required'),
})

const StopQueryResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    success: z.literal(true),
  }),
})

export const awsAthenaStopQueryContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/athena/stop-query',
  body: StopQuerySchema,
  response: { mode: 'json', schema: StopQueryResponseSchema },
})
export type AwsAthenaStopQueryRequest = ContractBodyInput<typeof awsAthenaStopQueryContract>
export type AwsAthenaStopQueryBody = ContractBody<typeof awsAthenaStopQueryContract>
export type AwsAthenaStopQueryResponse = ContractJsonResponse<typeof awsAthenaStopQueryContract>
