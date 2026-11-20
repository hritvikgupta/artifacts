// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/athena-batch-get-named-query.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  athenaConnectionSchema,
  athenaNamedQuerySchema,
} from './athena-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const BatchGetNamedQuerySchema = athenaConnectionSchema.extend({
  namedQueryIds: z
    .array(z.string().trim().min(1))
    .min(1, 'At least one named query ID is required')
    .max(50, 'A maximum of 50 named query IDs can be requested at once'),
})

const BatchGetNamedQueryResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    namedQueries: z.array(athenaNamedQuerySchema),
    unprocessedNamedQueryIds: z.array(
      z.object({
        namedQueryId: z.string().nullable(),
        errorCode: z.string().nullable(),
        errorMessage: z.string().nullable(),
      })
    ),
  }),
})

export const awsAthenaBatchGetNamedQueryContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/athena/batch-get-named-query',
  body: BatchGetNamedQuerySchema,
  response: { mode: 'json', schema: BatchGetNamedQueryResponseSchema },
})
export type AwsAthenaBatchGetNamedQueryRequest = ContractBodyInput<
  typeof awsAthenaBatchGetNamedQueryContract
>
export type AwsAthenaBatchGetNamedQueryBody = ContractBody<
  typeof awsAthenaBatchGetNamedQueryContract
>
export type AwsAthenaBatchGetNamedQueryResponse = ContractJsonResponse<
  typeof awsAthenaBatchGetNamedQueryContract
>
