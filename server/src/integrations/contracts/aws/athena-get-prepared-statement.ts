// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/athena-get-prepared-statement.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  athenaConnectionSchema,
  athenaPreparedStatementSchema,
  athenaStatementNameSchema,
  athenaWorkGroupSchema,
} from './athena-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const GetPreparedStatementSchema = athenaConnectionSchema.extend({
  statementName: athenaStatementNameSchema,
  workGroup: athenaWorkGroupSchema,
})

const GetPreparedStatementResponseSchema = z.object({
  success: z.literal(true),
  output: athenaPreparedStatementSchema,
})

export const awsAthenaGetPreparedStatementContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/athena/get-prepared-statement',
  body: GetPreparedStatementSchema,
  response: { mode: 'json', schema: GetPreparedStatementResponseSchema },
})
export type AwsAthenaGetPreparedStatementRequest = ContractBodyInput<
  typeof awsAthenaGetPreparedStatementContract
>
export type AwsAthenaGetPreparedStatementBody = ContractBody<
  typeof awsAthenaGetPreparedStatementContract
>
export type AwsAthenaGetPreparedStatementResponse = ContractJsonResponse<
  typeof awsAthenaGetPreparedStatementContract
>
