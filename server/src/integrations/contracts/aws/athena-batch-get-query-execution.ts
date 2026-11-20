// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/athena-batch-get-query-execution.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  athenaConnectionSchema,
  athenaQueryExecutionDetailsShape,
} from './athena-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const BatchGetQueryExecutionSchema = athenaConnectionSchema.extend({
  queryExecutionIds: z
    .array(z.string().trim().min(1))
    .min(1, 'At least one query execution ID is required')
    .max(50, 'A maximum of 50 query execution IDs can be requested at once'),
})

const BatchGetQueryExecutionResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    queryExecutions: z.array(
      z.object({
        queryExecutionId: z.string(),
        query: z.string().nullable(),
        state: z.string().nullable(),
        stateChangeReason: z.string().nullable(),
        statementType: z.string().nullable(),
        database: z.string().nullable(),
        catalog: z.string().nullable(),
        workGroup: z.string().nullable(),
        submissionDateTime: z.number().nullable(),
        completionDateTime: z.number().nullable(),
        dataScannedInBytes: z.number().nullable(),
        engineExecutionTimeInMillis: z.number().nullable(),
        queryPlanningTimeInMillis: z.number().nullable(),
        queryQueueTimeInMillis: z.number().nullable(),
        totalExecutionTimeInMillis: z.number().nullable(),
        outputLocation: z.string().nullable(),
        ...athenaQueryExecutionDetailsShape,
      })
    ),
    unprocessedQueryExecutionIds: z.array(
      z.object({
        queryExecutionId: z.string().nullable(),
        errorCode: z.string().nullable(),
        errorMessage: z.string().nullable(),
      })
    ),
  }),
})

export const awsAthenaBatchGetQueryExecutionContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/athena/batch-get-query-execution',
  body: BatchGetQueryExecutionSchema,
  response: { mode: 'json', schema: BatchGetQueryExecutionResponseSchema },
})
export type AwsAthenaBatchGetQueryExecutionRequest = ContractBodyInput<
  typeof awsAthenaBatchGetQueryExecutionContract
>
export type AwsAthenaBatchGetQueryExecutionBody = ContractBody<
  typeof awsAthenaBatchGetQueryExecutionContract
>
export type AwsAthenaBatchGetQueryExecutionResponse = ContractJsonResponse<
  typeof awsAthenaBatchGetQueryExecutionContract
>
