// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/athena-get-named-query.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { athenaConnectionSchema } from './athena-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const GetNamedQuerySchema = athenaConnectionSchema.extend({
  namedQueryId: z.string().trim().min(1, 'Named query ID is required'),
})

const GetNamedQueryResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    namedQueryId: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    database: z.string(),
    queryString: z.string(),
    workGroup: z.string().nullable(),
  }),
})

export const awsAthenaGetNamedQueryContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/athena/get-named-query',
  body: GetNamedQuerySchema,
  response: { mode: 'json', schema: GetNamedQueryResponseSchema },
})
export type AwsAthenaGetNamedQueryRequest = ContractBodyInput<typeof awsAthenaGetNamedQueryContract>
export type AwsAthenaGetNamedQueryBody = ContractBody<typeof awsAthenaGetNamedQueryContract>
export type AwsAthenaGetNamedQueryResponse = ContractJsonResponse<
  typeof awsAthenaGetNamedQueryContract
>
