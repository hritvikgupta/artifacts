// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/athena-create-named-query.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { athenaConnectionSchema } from './athena-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const CreateNamedQuerySchema = athenaConnectionSchema.extend({
  name: z.string().min(1, 'Query name is required'),
  database: z.string().min(1, 'Database is required'),
  queryString: z.string().min(1, 'Query string is required'),
  description: z.string().optional(),
  workGroup: z.string().optional(),
})

const CreateNamedQueryResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    namedQueryId: z.string(),
  }),
})

export const awsAthenaCreateNamedQueryContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/athena/create-named-query',
  body: CreateNamedQuerySchema,
  response: { mode: 'json', schema: CreateNamedQueryResponseSchema },
})
export type AwsAthenaCreateNamedQueryRequest = ContractBodyInput<
  typeof awsAthenaCreateNamedQueryContract
>
export type AwsAthenaCreateNamedQueryBody = ContractBody<typeof awsAthenaCreateNamedQueryContract>
export type AwsAthenaCreateNamedQueryResponse = ContractJsonResponse<
  typeof awsAthenaCreateNamedQueryContract
>
