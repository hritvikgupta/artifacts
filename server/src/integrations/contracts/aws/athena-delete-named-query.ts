// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/athena-delete-named-query.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { athenaConnectionSchema } from './athena-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const DeleteNamedQuerySchema = athenaConnectionSchema.extend({
  namedQueryId: z.string().trim().min(1, 'Named query ID is required'),
})

const DeleteNamedQueryResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    success: z.literal(true),
  }),
})

export const awsAthenaDeleteNamedQueryContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/athena/delete-named-query',
  body: DeleteNamedQuerySchema,
  response: { mode: 'json', schema: DeleteNamedQueryResponseSchema },
})
export type AwsAthenaDeleteNamedQueryRequest = ContractBodyInput<
  typeof awsAthenaDeleteNamedQueryContract
>
export type AwsAthenaDeleteNamedQueryBody = ContractBody<typeof awsAthenaDeleteNamedQueryContract>
export type AwsAthenaDeleteNamedQueryResponse = ContractJsonResponse<
  typeof awsAthenaDeleteNamedQueryContract
>
