// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/athena-list-query-executions.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { athenaConnectionSchema } from './athena-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const ListQueryExecutionsSchema = athenaConnectionSchema.extend({
  workGroup: z.string().optional(),
  maxResults: z.preprocess(
    (v) => (v === '' || v === undefined || v === null ? undefined : v),
    z.coerce.number().int().min(0).max(50).optional()
  ),
  nextToken: z.string().optional(),
})

const ListQueryExecutionsResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    queryExecutionIds: z.array(z.string()),
    nextToken: z.string().nullable(),
  }),
})

export const awsAthenaListQueryExecutionsContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/athena/list-query-executions',
  body: ListQueryExecutionsSchema,
  response: { mode: 'json', schema: ListQueryExecutionsResponseSchema },
})
export type AwsAthenaListQueryExecutionsRequest = ContractBodyInput<
  typeof awsAthenaListQueryExecutionsContract
>
export type AwsAthenaListQueryExecutionsBody = ContractBody<
  typeof awsAthenaListQueryExecutionsContract
>
export type AwsAthenaListQueryExecutionsResponse = ContractJsonResponse<
  typeof awsAthenaListQueryExecutionsContract
>
