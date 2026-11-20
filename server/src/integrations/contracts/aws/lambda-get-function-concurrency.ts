// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-get-function-concurrency.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { lambdaConnectionFields } from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const GetFunctionConcurrencySchema = z.object({
  ...lambdaConnectionFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
})

const GetFunctionConcurrencyResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    reservedConcurrentExecutions: z.number().nullable(),
  }),
})

export const awsLambdaGetFunctionConcurrencyContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/get-function-concurrency',
  body: GetFunctionConcurrencySchema,
  response: { mode: 'json', schema: GetFunctionConcurrencyResponseSchema },
})
export type AwsLambdaGetFunctionConcurrencyRequest = ContractBodyInput<
  typeof awsLambdaGetFunctionConcurrencyContract
>
export type AwsLambdaGetFunctionConcurrencyBody = ContractBody<
  typeof awsLambdaGetFunctionConcurrencyContract
>
export type AwsLambdaGetFunctionConcurrencyResponse = ContractJsonResponse<
  typeof awsLambdaGetFunctionConcurrencyContract
>
