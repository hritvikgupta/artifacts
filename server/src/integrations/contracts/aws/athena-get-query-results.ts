// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/athena-get-query-results.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { athenaConnectionSchema } from './athena-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const GetQueryResultsSchema = athenaConnectionSchema.extend({
  queryExecutionId: z.string().trim().min(1, 'Query execution ID is required'),
  maxResults: z.preprocess(
    (v) => (v === '' || v === undefined || v === null ? undefined : v),
    z.coerce.number().int().positive().max(999).optional()
  ),
  nextToken: z.string().optional(),
})

const GetQueryResultsResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    columns: z.array(
      z.object({
        name: z.string(),
        type: z.string(),
        label: z.string().nullable(),
        precision: z.number().nullable(),
        scale: z.number().nullable(),
        nullable: z.string().nullable(),
        caseSensitive: z.boolean().nullable(),
      })
    ),
    rows: z.array(z.record(z.string(), z.string())),
    nextToken: z.string().nullable(),
    updateCount: z.number().nullable(),
  }),
})

export const awsAthenaGetQueryResultsContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/athena/get-query-results',
  body: GetQueryResultsSchema,
  response: { mode: 'json', schema: GetQueryResultsResponseSchema },
})
export type AwsAthenaGetQueryResultsRequest = ContractBodyInput<
  typeof awsAthenaGetQueryResultsContract
>
export type AwsAthenaGetQueryResultsBody = ContractBody<typeof awsAthenaGetQueryResultsContract>
export type AwsAthenaGetQueryResultsResponse = ContractJsonResponse<
  typeof awsAthenaGetQueryResultsContract
>
