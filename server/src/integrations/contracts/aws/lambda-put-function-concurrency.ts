// From Sim (github.com/simstudioai/sim, apps/sim/lib/api/contracts/tools/aws/lambda-put-function-concurrency.ts, commit 50dd74c0, Apache-2.0); imports point at Artifacts' integrations.
import { z } from 'zod'
import { lambdaConnectionFields } from './lambda-shared.ts'
import type {
  ContractBody,
  ContractBodyInput,
  ContractJsonResponse,
} from '../../kit/contracts.ts'
import { defineRouteContract } from '../../kit/contracts.ts'

const PutFunctionConcurrencySchema = z.object({
  ...lambdaConnectionFields,
  functionName: z
    .string()
    .min(1, 'functionName is required')
    .max(256, 'functionName cannot exceed 256 characters'),
  reservedConcurrentExecutions: z
    .number()
    .int()
    .min(0, 'reservedConcurrentExecutions cannot be negative'),
})

const PutFunctionConcurrencyResponseSchema = z.object({
  success: z.literal(true),
  output: z.object({
    reservedConcurrentExecutions: z.number().nullable(),
  }),
})

export const awsLambdaPutFunctionConcurrencyContract = defineRouteContract({
  method: 'POST',
  path: '/api/tools/lambda/put-function-concurrency',
  body: PutFunctionConcurrencySchema,
  response: { mode: 'json', schema: PutFunctionConcurrencyResponseSchema },
})
export type AwsLambdaPutFunctionConcurrencyRequest = ContractBodyInput<
  typeof awsLambdaPutFunctionConcurrencyContract
>
export type AwsLambdaPutFunctionConcurrencyBody = ContractBody<
  typeof awsLambdaPutFunctionConcurrencyContract
>
export type AwsLambdaPutFunctionConcurrencyResponse = ContractJsonResponse<
  typeof awsLambdaPutFunctionConcurrencyContract
>
