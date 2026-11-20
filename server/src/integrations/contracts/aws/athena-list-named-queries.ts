// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/athena-list-named-queries.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { athenaConnectionSchema } from './athena-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const ListNamedQueriesSchema = athenaConnectionSchema.extend({
  workGroup: z.string().optional(),
  maxResults: z.preprocess(
    (v) => (v === '' || v === undefined || v === null ? undefined : v),
    z.coerce.number().int().min(0).max(50).optional()
  ),
  nextToken: z.string().optional(),
})

const ListNamedQueriesResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    namedQueryIds: z.array(z.string()),
    nextToken: z.string().nullable(),
  }),
})

export const awsAthenaListNamedQueriesContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/athena/list-named-queries',
  body: ListNamedQueriesSchema,
  response: { mode: 'json', schema: ListNamedQueriesResponseSchema },
})
export type AwsAthenaListNamedQueriesRequest = ContractBodyInput<
  typeof awsAthenaListNamedQueriesContract
>
export type AwsAthenaListNamedQueriesBody = ContractBody<typeof awsAthenaListNamedQueriesContract>
export type AwsAthenaListNamedQueriesResponse = ContractJsonResponse<
  typeof awsAthenaListNamedQueriesContract
>
