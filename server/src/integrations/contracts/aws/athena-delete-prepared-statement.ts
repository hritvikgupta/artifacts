// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/athena-delete-prepared-statement.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import {
  athenaConnectionSchema,
  athenaStatementNameSchema,
  athenaSuccessResponseSchema,
  athenaWorkGroupSchema,
} from './athena-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const DeletePreparedStatementSchema = athenaConnectionSchema.extend({
  statementName: athenaStatementNameSchema,
  workGroup: athenaWorkGroupSchema,
})

const DeletePreparedStatementResponseSchema = athenaSuccessResponseSchema

export const awsAthenaDeletePreparedStatementContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/athena/delete-prepared-statement',
  body: DeletePreparedStatementSchema,
  response: { mode: 'json', schema: DeletePreparedStatementResponseSchema },
})
export type AwsAthenaDeletePreparedStatementRequest = ContractBodyInput<
  typeof awsAthenaDeletePreparedStatementContract
>
export type AwsAthenaDeletePreparedStatementBody = ContractBody<
  typeof awsAthenaDeletePreparedStatementContract
>
export type AwsAthenaDeletePreparedStatementResponse = ContractJsonResponse<
  typeof awsAthenaDeletePreparedStatementContract
>
