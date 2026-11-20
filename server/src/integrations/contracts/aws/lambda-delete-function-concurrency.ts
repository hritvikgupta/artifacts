// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-delete-function-concurrency.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import {
  lambdaConnectionFields,
  lambdaMessageResponseSchema,
} from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const DeleteFunctionConcurrencySchema = z.object({
  ...lambdaConnectionFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
})

const DeleteFunctionConcurrencyResponseSchema = lambdaMessageResponseSchema

export const awsLambdaDeleteFunctionConcurrencyContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/delete-function-concurrency',
  body: DeleteFunctionConcurrencySchema,
  response: { mode: 'json', schema: DeleteFunctionConcurrencyResponseSchema },
})
export type AwsLambdaDeleteFunctionConcurrencyRequest = ContractBodyInput<
  typeof awsLambdaDeleteFunctionConcurrencyContract
>
export type AwsLambdaDeleteFunctionConcurrencyBody = ContractBody<
  typeof awsLambdaDeleteFunctionConcurrencyContract
>
export type AwsLambdaDeleteFunctionConcurrencyResponse = ContractJsonResponse<
  typeof awsLambdaDeleteFunctionConcurrencyContract
>
